import {
  allowedPoints, assignSlots, DEFAULT_SETTINGS, pointsFor, round, WEIGHTS, winOdds,
  type Game, type GameTeam, type FantasyPlayer, type FantasyScores, type FantasySettings, type FantasySide, type LeagueInfo, type PlayerScore, type Stat, type Stats,
} from '../shared/fantasy.ts';
import { AppError } from './errors.ts';
import { espnId, leagueInfo, leaguePath, LEAGUES, leagueWeights, matchup, playerFilter, projections, projectionsPath, ratings, ratingsPath, type LeagueAccess, type LeagueSide } from './league.ts';

// Live NFL stats from the feed behind ESPN's public scoreboard. It needs no login, but ESPN does not
// document it, so every field is treated as optional and a failure only affects the fantasy screen.
export const ESPN = 'https://site.api.espn.com/apis/site/v2/sports/football/nfl';

const SECOND = 1000;
const LIVE = 4 * SECOND; // As often as ESPN refreshes the feed.
const FINISHED = 10 * 60 * SECOND;
const ROSTERS = 12 * 60 * 60 * SECOND;
const POSITIONS: Record<string, string> = { QB: 'QB', RB: 'RB', FB: 'RB', WR: 'WR', TE: 'TE', PK: 'K', K: 'K' };

/** ESPN's small copy of a team's logo; the pictures themselves are up to 4096 wide. */
function logoOf(url: unknown): string | null {
  const path = /^https:\/\/a\.espncdn\.com(\/i\/[\w./-]+)$/.exec(String(url))?.[1];
  return path ? `https://a.espncdn.com/combiner/i?img=${path}&w=96&h=96` : null;
}

type Json = any; // External data without a schema.
const list = (v: unknown): Json[] => (Array.isArray(v) ? v : []);
const num = (v: unknown) => Number.parseFloat(String(v)) || 0;
const first = (v: unknown) => num(String(v ?? '').split(/[/-]/)[0]);
const second = (v: unknown) => num(String(v ?? '').split(/[/-]/)[1]);
const plain = (s: string) => s.normalize('NFD').replace(/[^\p{L}\p{N} ]/gu, '').toLowerCase();

/** Where each user's settings are kept, as JSON. */
export interface SettingsStore { load(userId: number): string | null; save(userId: number, data: string): void }
export type Open = (url: string, headers?: Record<string, string>) => Promise<{ status: number; text: string }>;

export class Fantasy {
  #store: SettingsStore;
  #open: Open;
  #base: string;
  #boardAge: number;
  #leagues: LeagueAccess;
  #image: (userId: number, url: string) => string | null;
  #cache = new Map<string, { at: number; value?: Json; pending?: Promise<Json>; failed?: boolean }>();

  constructor(store: SettingsStore, open: Open, base = ESPN, leagues?: LeagueAccess, boardAge = 20 * SECOND, image: (userId: number, url: string) => string | null = () => null) {
    this.#image = image;
    this.#boardAge = boardAge;
    this.#leagues = leagues ?? { get: (path, players) => open(LEAGUES + path, players && playerFilter(players)) };
    this.#store = store;
    this.#open = open;
    this.#base = base;
  }

  settings(userId: number): FantasySettings {
    const data = this.#store.load(userId);
    if (!data) return DEFAULT_SETTINGS;
    // 0.6 had a tick box instead of the slider, and up to 1.17 the viewer could be on the right.
    const { seeThrough, away: _away, ...saved } = JSON.parse(data);
    return { ...DEFAULT_SETTINGS, ...(seeThrough && { opacity: 60 }), ...saved };
  }

  save(userId: number, change: Partial<FantasySettings>) {
    this.#store.save(userId, JSON.stringify({ ...this.settings(userId), ...change }));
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
    const nothing: FantasyScores = { home: null, away: null, note: null, odds: null, games: [], refresh: 300 };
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
      sides = found.away.mine ? { home: found.away, away: found.home } : found; // The viewer's own team is always on the left.
      weights = leagueWeights(league);
    } else {
      const manual = (name: string, mine: boolean, players: FantasyPlayer[]): LeagueSide =>
        ({ name, logo: null, mine, total: 0, players: assignSlots(players).map((p) => ({ ...p, official: null, projected: null })) });
      sides = { home: manual('You', true, settings.mine), away: manual('Opponent', false, settings.theirs) };
    }
    const lineup = [...sides.home.players, ...sides.away.players];

    const events = list(board?.events).map((e) => {
      const c = e?.competitions?.[0];
      const status = c?.status ?? e?.status;
      const type = status?.type;
      return {
        id: String(e?.id), state: String(type?.state), label: String(type?.shortDetail ?? ''), start: Date.parse(e?.date), left: timeLeft(status),
        logos: new Map(list(c?.competitors).map((t) => [String(t?.team?.id ?? t?.id), logoOf(t?.team?.logo)])),
        teams: new Map<string, string>(list(c?.competitors).map((t) => [String(t?.team?.id ?? t?.id), String(t?.team?.abbreviation ?? '')])),
      };
    }).filter((g) => /^\d+$/.test(g.id));

    const unknown = lineup.filter((p) => p.projected === null).map((p) => espnId(p.id)).filter(Number.isInteger).sort((a, b) => a - b);
    const [defenses, projected] = await Promise.all([
      this.#extra(`ratings ${season}`, ROSTERS, async () => ratings(await this.#league(ratingsPath(season)))),
      week && unknown.length ? this.#extra(`projections ${week} ${unknown}`, 30 * 60 * SECOND,
        async () => projections(await this.#league(projectionsPath(season, week), unknown), season, week)) : null,
    ]);

    const scored = new Map<string, Omit<PlayerScore, 'points' | 'projected'> & { team: string; final: boolean }>();
    await Promise.all(events.map(async (g) => {
      const here = lineup.filter((p) => g.teams.has(p.teamId));
      if (!here.length) return;
      const path = `/summary?event=${g.id}`;
      // Now and then ESPN answers without the players: that is not kept for long.
      const whole = list(this.#cache.get(path)?.value?.boxscore?.players).length > 0;
      const summary = g.state === 'pre' ? null : await this.#get(path, g.state === 'post' && whole ? FINISHED : LIVE);
      for (const p of here) {
        const stats = summary ? statsFor(p, summary) : {};
        const [rival] = [...g.teams].filter(([id]) => id !== p.teamId);
        const versus = rival ? { team: rival[1], rank: defenses?.[p.pos]?.[rival[0]] ?? null } : null;
        const logo = g.logos.get(p.teamId);
        scored.set(p.id, { stats, calc: pointsFor(stats, weights), game: g.label, left: g.left, versus, logo: logo ? this.#image(userId, logo) : null, team: g.teams.get(p.teamId) || p.team, final: g.state === 'post' });
      }
    }));
    const finish = (side: LeagueSide): FantasySide => {
      const players = side.players.map(({ official, projected: own, ...p }) => {
        const { final, ...s } = scored.get(p.id) ?? { stats: {}, calc: 0, left: 0, versus: null, logo: null, game: '', team: p.team, final: false };
        // During a game the live stats are fresher; afterwards ESPN's figure includes bonuses and corrections.
        return { ...p, ...s, projected: own ?? projected?.[p.id] ?? null, points: final && official !== null ? official : s.calc };
      });
      return { name: side.name, logo: side.logo && this.#image(userId, side.logo), mine: side.mine, players, total: round(settings.league ? side.total : players.reduce((n, p) => n + p.points, 0)) };
    };

    const relevant = events.filter((g) => lineup.some((p) => g.teams.has(p.teamId)));
    const soon = relevant.some((g) => g.state === 'pre' && g.start - Date.now() < 15 * 60 * SECOND);
    const [home, away] = [finish(sides.home), finish(sides.away)];
    return {
      home, away, note, odds: winOdds(home, away), games: gamesOf(board),
      refresh: relevant.some((g) => g.state === 'in') ? 5 : soon ? 30 : 300,
    };
  }

  /** This week's games. */
  async games(): Promise<Game[]> {
    return gamesOf((await this.#week()).board);
  }

  async #week(): Promise<{ board: Json; season: number; week: number | null }> {
    const board = await this.#get('/scoreboard', this.#boardAge);
    const REGULAR = 2;
    return {
      board,
      season: Number(board?.season?.year) || new Date().getFullYear(),
      week: board?.season?.type === REGULAR ? Number(board?.week?.number) || null : null,
    };
  }

  /** Something nice to have: the scores wait for it only briefly, and do without when it fails. */
  async #extra<T>(key: string, maxAge: number, load: () => Promise<T>): Promise<T | null> {
    const old: T | null = this.#cache.get(key)?.value ?? null;
    const loading = this.#cached(key, old === null ? 5 * 60 * SECOND : maxAge, () => load().catch(() => old));
    let timer: ReturnType<typeof setTimeout>;
    const enough = new Promise<T | null>((done) => { timer = setTimeout(done, 2_500, old); });
    return Promise.race([loading, enough]).finally(() => clearTimeout(timer));
  }

  async #league(path: string, players?: number[]): Promise<Json> {
    const res = await this.#leagues.get(path, players).catch(() => null);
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

/** The part of a game still to come. Overtime counts as a little. */
function timeLeft(status: Json): number {
  const state = status?.type?.state;
  if (state === 'post') return 0;
  if (state !== 'in') return 1;
  const period = Number(status?.period) || 1;
  if (period > 4) return 0.04;
  return ((4 - period) * 900 + Math.min(900, Math.max(0, Number(status?.clock) || 0))) / 3600;
}

export function gamesOf(board: Json): Game[] {
  return list(board?.events).flatMap((e): Game[] => {
    const c = e?.competitions?.[0];
    const type = (c?.status ?? e?.status)?.type;
    const team = (side: string): GameTeam | null => {
      const t = list(c?.competitors).find((x) => x?.homeAway === side);
      return t?.team ? { id: String(t.team.id), abbr: String(t.team.abbreviation ?? ''), place: String(t.team.location ?? ''), name: String(t.team.name ?? ''), score: num(t.score) } : null;
    };
    const [away, home] = [team('away'), team('home')];
    if (!away || !home || !/^\d+$/.test(String(e?.id))) return [];
    const state = type?.state === 'in' || type?.state === 'post' ? type.state : 'pre';
    const s = state === 'in' ? c?.situation : null;
    // After a score the feed still says red zone, with no down, until the next kick.
    const close = s?.isRedZone === true && Number(s.down) > 0 && [away.id, home.id].includes(String(s.possession));
    return [{
      id: String(e.id), state, label: String(type?.shortDetail ?? ''), start: Date.parse(e.date) || 0, teams: [away, home],
      networks: list(c?.broadcasts).flatMap((b) => list(b?.names)).map(String),
      redZone: close ? { teamId: String(s.possession), text: String(s.downDistanceText ?? s.possessionText ?? '') } : null,
      play: s?.lastPlay?.id && s.lastPlay.text ? { id: String(s.lastPlay.id), text: String(s.lastPlay.text).trim() } : null,
    }];
  });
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
