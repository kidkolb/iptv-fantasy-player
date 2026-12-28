import { gunzipSync } from 'node:zlib';
import type { DatabaseSync } from 'node:sqlite';
import {
  allowedPoints, assignSlots, DEFAULT_SETTINGS, pointsFor, round, WEIGHTS,
  type FantasyPlayer, type FantasyScores, type FantasySettings, type FantasySide, type LeagueInfo, type PlayerScore, type Stat, type Stats,
} from '../shared/fantasy.ts';
import { AppError } from './errors.ts';
import { leagueInfo, leaguePath, LEAGUES, leagueWeights, matchup, type LeagueAccess, type LeagueSide } from './league.ts';
import { readAll, type Upstream } from './upstream.ts';

// Live NFL stats from the feed behind ESPN's public scoreboard. It needs no login, but ESPN does not
// document it, so every field is treated as optional and a failure only affects the fantasy screen.
export const ESPN = 'https://site.api.espn.com/apis/site/v2/sports/football/nfl';

const SECOND = 1000;
const LIVE = 4 * SECOND; // As often as ESPN refreshes the feed.;
const FINISHED = 10 * 60 * SECOND;
const ROSTERS = 12 * 60 * 60 * SECOND;
const POSITIONS: Record<string, string> = { QB: 'QB', RB: 'RB', FB: 'RB', WR: 'WR', TE: 'TE', PK: 'K', K: 'K' };

type Json = any; // External data without a schema.
const list = (v: unknown): Json[] => (Array.isArray(v) ? v : []);
const num = (v: unknown) => Number.parseFloat(String(v)) || 0;
const first = (v: unknown) => num(String(v ?? '').split(/[/-]/)[0]);
const second = (v: unknown) => num(String(v ?? '').split(/[/-]/)[1]);
const plain = (s: string) => s.normalize('NFD').replace(/[^\p{L}\p{N} ]/gu, '').toLowerCase();

export class Fantasy {
  #db: DatabaseSync;
  #http: Upstream;
  #base: string;
  #leagues: LeagueAccess;
  #cache = new Map<string, { at: number; value?: Json; pending?: Promise<Json>; failed?: boolean }>();

  constructor(db: DatabaseSync, http: Upstream, base = ESPN, leagues?: LeagueAccess) {
    this.#leagues = leagues ?? { get: (path) => this.#open(LEAGUES + path) };
    this.#db = db;
    this.#http = http;
    this.#base = base;
  }

  settings(userId: number): FantasySettings {
    const row = this.#db.prepare('SELECT data FROM fantasy WHERE user_id = ?').get(userId) as { data: string } | undefined;
    if (!row) return DEFAULT_SETTINGS;
    const { seeThrough, ...saved } = JSON.parse(row.data); // 0.6 had a tick box instead of the slider.
    return { ...DEFAULT_SETTINGS, ...(seeThrough && { opacity: 60 }), ...saved };
  }

  save(userId: number, change: Partial<FantasySettings>) {
    const data = JSON.stringify({ ...this.settings(userId), ...change });
    this.#db.prepare('INSERT INTO fantasy VALUES (?, ?) ON CONFLICT DO UPDATE SET data = excluded.data').run(userId, data);
  }

  /** Looks a league up before linking it. Without an id, uses the one open in the ESPN window. */
  async look(leagueId?: string): Promise<LeagueInfo | null> {
    const found = leagueId ? { leagueId, teamId: null, member: null } : await this.#leagues.found?.();
    if (!found) return null;
    const { season } = await this.#week();
    const res = await this.#leagues.get(leaguePath(season, found.leagueId, null));
    if (res.status === 200) return leagueInfo(found.leagueId, JSON.parse(res.text), found.member, found.teamId);
    if (!leagueId) return null; // Still signing in.
    throw res.status === 401 || res.status === 403
      ? new AppError(400, 'bad_request', 'ESPN says this league is private. Link it from the Windows app, or ask the league manager to make it public.')
      : new AppError(404, 'not_found', 'ESPN does not have this league for the current season.');
  }

  async search(q: string): Promise<FantasyPlayer[]> {
    const words = plain(q).split(' ').filter(Boolean);
    const all = await this.#cached('players', ROSTERS, () => this.#players());
    return (all as FantasyPlayer[]).filter((p) => {
      const text = plain(`${p.name} ${p.team} ${p.pos}`);
      return words.every((w) => text.includes(w));
    }).slice(0, 12);
  }

  async scores(userId: number): Promise<FantasyScores> {
    const settings = this.settings(userId);
    const nothing: FantasyScores = { home: null, away: null, note: null, refresh: 300 };
    if (!settings.league && !settings.mine.length && !settings.theirs.length) return nothing;

    const { board, season, week } = await this.#week();
    let sides: { home: LeagueSide; away: LeagueSide };
    let weights: Record<Stat, number> = WEIGHTS;
    let note: string | null = null;
    if (settings.league) {
      const { leagueId, teamId } = settings.league;
      const key = `league ${userId} ${leagueId}`;
      const league = await this.#cached(key, LIVE, () => this.#league(leaguePath(season, leagueId, week)));
      if (this.#cache.get(key)?.failed) note = 'ESPN is not answering for your league, so totals may be behind. If this lasts, link the league again.';
      const found = matchup(league, teamId);
      if (!found) return { ...nothing, note: 'Your team has no matchup this week.' };
      sides = found;
      weights = leagueWeights(league);
    } else {
      const manual = (name: string, mine: boolean, players: FantasyPlayer[]): LeagueSide =>
        ({ name, mine, total: 0, players: assignSlots(players).map((p) => ({ ...p, official: null })) });
      const you = manual('You', true, settings.mine);
      const them = manual('Opponent', false, settings.theirs);
      sides = settings.away ? { home: them, away: you } : { home: you, away: them };
    }
    const lineup = [...sides.home.players, ...sides.away.players];

    const games = list(board?.events).map((e) => {
      const c = e?.competitions?.[0];
      const type = (c?.status ?? e?.status)?.type;
      return {
        id: String(e?.id), state: String(type?.state), label: String(type?.shortDetail ?? ''), start: Date.parse(e?.date),
        teams: new Map<string, string>(list(c?.competitors).map((t) => [String(t?.team?.id ?? t?.id), String(t?.team?.abbreviation ?? '')])),
      };
    }).filter((g) => /^\d+$/.test(g.id));

    const scored = new Map<string, Omit<PlayerScore, 'points'> & { team: string; final: boolean }>();
    await Promise.all(games.map(async (g) => {
      const here = lineup.filter((p) => g.teams.has(p.teamId));
      if (!here.length) return;
      const summary = g.state === 'pre' ? null : await this.#get(`/summary?event=${g.id}`, g.state === 'in' ? LIVE : FINISHED);
      for (const p of here) {
        const stats = summary ? statsFor(p, summary) : {};
        scored.set(p.id, { stats, calc: pointsFor(stats, weights), game: g.label, team: g.teams.get(p.teamId) || p.team, final: g.state === 'post' });
      }
    }));
    const finish = (side: LeagueSide): FantasySide => {
      const players = side.players.map(({ official, ...p }) => {
        const { final, ...s } = scored.get(p.id) ?? { stats: {}, calc: 0, game: '', team: p.team, final: false };
        // During a game the live stats are fresher; afterwards ESPN's figure includes bonuses and corrections.
        return { ...p, ...s, points: final && official !== null ? official : s.calc };
      });
      return { name: side.name, mine: side.mine, players, total: round(settings.league ? side.total : players.reduce((n, p) => n + p.points, 0)) };
    };

    const relevant = games.filter((g) => lineup.some((p) => g.teams.has(p.teamId)));
    const soon = relevant.some((g) => g.state === 'pre' && g.start - Date.now() < 15 * 60 * SECOND);
    return {
      home: finish(sides.home), away: finish(sides.away), note,
      refresh: relevant.some((g) => g.state === 'in') ? 5 : soon ? 30 : 300,
    };
  }

  async #week(): Promise<{ board: Json; season: number; week: number | null }> {
    const board = await this.#get('/scoreboard', 20 * SECOND);
    const REGULAR = 2;
    return {
      board,
      season: Number(board?.season?.year) || new Date().getFullYear(),
      week: board?.season?.type === REGULAR ? Number(board?.week?.number) || null : null,
    };
  }

  async #league(path: string): Promise<Json> {
    const res = await this.#leagues.get(path).catch(() => null);
    if (res?.status === 200) return JSON.parse(res.text);
    throw new AppError(502, 'scores_unavailable', res?.status === 401 || res?.status === 403
      ? 'ESPN needs you to sign in again. Link your league again on the Fantasy page.'
      : 'ESPN’s league scores are not available right now. Try again in a minute.');
  }

  async #players(): Promise<FantasyPlayer[]> {
    const teams = list((await this.#get('/teams', ROSTERS))?.sports?.[0]?.leagues?.[0]?.teams)
      .map((t) => t?.team).filter((t) => /^\d+$/.test(String(t?.id)));
    const out: FantasyPlayer[] = [];
    const queue = [...teams];
    await Promise.all(Array.from({ length: 6 }, async () => {
      for (let t = queue.pop(); t; t = queue.pop()) {
        const team = String(t.abbreviation);
        const teamId = String(t.id);
        out.push({ id: `dst-${teamId}`, name: `${t.name} D/ST`, pos: 'D/ST', team, teamId });
        const roster = await this.#fetch(`/teams/${teamId}/roster`);
        for (const a of list(roster?.athletes).flatMap((g) => list(g?.items))) {
          const pos = POSITIONS[a?.position?.abbreviation];
          if (pos && a.displayName) out.push({ id: String(a.id), name: String(a.displayName), pos, team, teamId });
        }
      }
    }));
    return out.sort((a, b) => a.name.localeCompare(b.name));
  }

  #get(path: string, maxAge: number): Promise<Json> {
    return this.#cached(path, maxAge, () => this.#fetch(path));
  }

  /** One request at a time per address, shared by everyone; the last good answer covers a failure. */
  #cached(key: string, maxAge: number, load: () => Promise<Json>): Promise<Json> {
    const entry = this.#cache.get(key) ?? { at: 0 };
    this.#cache.set(key, entry);
    if (entry.pending) return entry.pending;
    if (entry.value !== undefined && Date.now() - entry.at < maxAge) return Promise.resolve(entry.value);
    entry.pending = load().then(
      (value) => {
        entry.value = value;
        entry.failed = false;
        entry.at = Date.now();
        // Last week's games are not asked for again.
        for (const [k, e] of this.#cache) if (!e.pending && Date.now() - e.at > ROSTERS) this.#cache.delete(k);
        return value;
      },
      (err: unknown) => {
        entry.failed = true;
        if (entry.value !== undefined) return entry.value;
        throw err;
      },
    ).finally(() => { entry.pending = undefined; });
    return entry.pending;
  }

  async #open(url: string): Promise<{ status: number; text: string }> {
    const res = await this.#http.open(new URL(url), { headers: { 'accept-encoding': 'gzip' }, signal: AbortSignal.timeout(15_000) });
    const body = await readAll(res.body, 8 * 1024 * 1024);
    const text = res.headers['content-encoding'] === 'gzip' ? gunzipSync(body, { maxOutputLength: 32 * 1024 * 1024 }) : body;
    return { status: res.status, text: text.toString('utf8') };
  }

  async #fetch(path: string): Promise<Json> {
    try {
      const res = await this.#open(this.#base + path);
      if (res.status !== 200) throw new Error('bad status');
      return JSON.parse(res.text);
    } catch {
      throw new AppError(502, 'scores_unavailable', 'Live NFL stats are not available right now. Try again in a minute.');
    }
  }
}

/** Reads one player's (or defense's) numbers from a game summary. */
export function statsFor(player: FantasyPlayer, summary: Json): Stats {
  const scoring = list(summary?.scoringPlays);
  const s: Stats = {};
  const add = (k: keyof Stats, n: number) => { if (n) s[k] = (s[k] ?? 0) + n; };

  if (player.pos === 'D/ST') {
    const other = list(summary?.boxscore?.teams).find((t) => String(t?.team?.id) !== player.teamId);
    const stat = (name: string) => list(other?.statistics).find((x) => x?.name === name)?.displayValue;
    const score = list(summary?.header?.competitions?.[0]?.competitors)
      .find((c) => String(c?.team?.id ?? c?.id) !== player.teamId)?.score;
    add('sack', first(stat('sacksYardsLost')));
    add('int', num(stat('interceptions')));
    add('fumRec', num(stat('fumblesLost')));
    let notAllowed = 0; // Points the other team's defense scored are not held against this one.
    for (const p of scoring) {
      const own = String(p?.team?.id) === player.teamId;
      const text = String(p?.text);
      if (/return of blocked/i.test(text) && own) add('block', 1);
      if (p?.type?.text === 'Safety') {
        if (own) add('safety', 1);
        else notAllowed += 2;
      } else if (/(interception|fumble) return|return of blocked/i.test(text)
        || (/fumble recovery in end zone/i.test(text) && !/\(own\)/i.test(p?.type?.text))) {
        if (own) add('defTd', 1);
        else if (!/blocked|kickoff|punt/i.test(`${text} ${p?.type?.text}`)) notAllowed += 6; // Kicking plays do count.
      } else if (own && /(kickoff|punt) return/i.test(text)) add('defTd', 1);
    }
    const drives = [...list(summary?.drives?.previous), summary?.drives?.current];
    // A drive can be listed as both current and previous.
    const plays = new Map(drives.flatMap((d) => list(d?.plays)).map((p) => [p?.id, p]));
    for (const p of plays.values()) {
      if (String(p?.start?.team?.id) !== player.teamId && /(punt|goal|extra point) is blocked/i.test(p?.text) && !/blocked (punt|field goal) touchdown/i.test(p?.type?.text)) add('block', 1);
    }
    if (other && score !== undefined) add('allowed', allowedPoints(num(score) - notAllowed, num(stat('totalYards'))));
    return s;
  }

  const read = (group: string, use: (get: (key: string) => string | undefined) => void) => {
    for (const team of list(summary?.boxscore?.players)) {
      const table = list(team?.statistics).find((t) => t?.name === group);
      const row = list(table?.athletes).find((a) => String(a?.athlete?.id) === player.id);
      if (row) use((key) => row.stats?.[list(table.keys).indexOf(key)]);
    }
  };
  read('passing', (g) => {
    add('passYds', num(g('passingYards')));
    add('passTd', num(g('passingTouchdowns')));
    add('passInt', num(g('interceptions')));
  });
  read('rushing', (g) => {
    add('rushYds', num(g('rushingYards')));
    add('rushTd', num(g('rushingTouchdowns')));
  });
  read('receiving', (g) => {
    add('rec', num(g('receptions')));
    add('recYds', num(g('receivingYards')));
    add('recTd', num(g('receivingTouchdowns')));
  });
  read('fumbles', (g) => add('fumLost', num(g('fumblesLost'))));
  read('kickReturns', (g) => add('returnTd', num(g('kickReturnTouchdowns'))));
  read('puntReturns', (g) => add('returnTd', num(g('puntReturnTouchdowns'))));
  read('kicking', (g) => {
    const fg = g('fieldGoalsMade/fieldGoalAttempts');
    add('xp', first(g('extraPointsMade/extraPointAttempts')));
    add('fgMiss', second(fg) - first(fg));
  });

  // Not in the box score: two-point conversions, field-goal distances and recovered-fumble scores.
  for (const p of scoring) {
    const text = String(p?.text ?? '');
    const conversion = /\(([^()]*) for Two-Point Conversion\)/i.exec(text)?.[1];
    if (conversion && conversion.split(/ Pass to | Run$/i).includes(player.name)) add('twoPt', 1);
    if (!text.startsWith(`${player.name} `)) continue;
    const yards = num(/ (\d+) Yd Field Goal/i.exec(text)?.[1]);
    if (yards) add(yards >= 60 ? 'fg6' : yards >= 50 ? 'fg5' : yards >= 40 ? 'fg4' : 'fg3', 1);
  }
  return s;
}
