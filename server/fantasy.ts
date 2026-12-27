import { gunzipSync } from 'node:zlib';
import type { DatabaseSync } from 'node:sqlite';
import { allowedPoints, DEFAULT_SETTINGS, pointsFor, type FantasyPlayer, type FantasyScores, type FantasySettings, type Stats } from '../shared/fantasy.ts';
import { AppError } from './errors.ts';
import { readAll, type Upstream } from './upstream.ts';

// Live NFL stats from the feed behind ESPN's public scoreboard. It needs no login, but ESPN does not
// document it, so every field is treated as optional and a failure only affects the fantasy screen.
export const ESPN = 'https://site.api.espn.com/apis/site/v2/sports/football/nfl';

const SECOND = 1000;
const LIVE = 7 * SECOND;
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
  #cache = new Map<string, { at: number; value?: Json; pending?: Promise<Json> }>();

  constructor(db: DatabaseSync, http: Upstream, base = ESPN) {
    this.#db = db;
    this.#http = http;
    this.#base = base;
  }

  settings(userId: number): FantasySettings {
    const row = this.#db.prepare('SELECT data FROM fantasy WHERE user_id = ?').get(userId) as { data: string } | undefined;
    return row ? { ...DEFAULT_SETTINGS, ...JSON.parse(row.data) } : DEFAULT_SETTINGS;
  }

  save(userId: number, settings: FantasySettings) {
    this.#db.prepare('INSERT INTO fantasy VALUES (?, ?) ON CONFLICT DO UPDATE SET data = excluded.data').run(userId, JSON.stringify(settings));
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
    const { mine, theirs } = this.settings(userId);
    const lineup = [...mine, ...theirs];
    if (!lineup.length) return { players: {}, refresh: 300 };

    const board = await this.#get('/scoreboard', 20 * SECOND);
    const games = list(board?.events).map((e) => {
      const c = e?.competitions?.[0];
      const type = (c?.status ?? e?.status)?.type;
      return {
        id: String(e?.id), state: String(type?.state), label: String(type?.shortDetail ?? ''), start: Date.parse(e?.date),
        teams: list(c?.competitors).map((t) => String(t?.team?.id ?? t?.id)),
      };
    }).filter((g) => /^\d+$/.test(g.id));

    const players: FantasyScores['players'] = {};
    await Promise.all(games.map(async (g) => {
      const here = lineup.filter((p) => g.teams.includes(p.teamId));
      if (!here.length) return;
      const summary = g.state === 'pre' ? null : await this.#get(`/summary?event=${g.id}`, g.state === 'in' ? LIVE : FINISHED);
      for (const p of here) {
        const stats = summary ? statsFor(p, summary) : {};
        players[p.id] = { stats, points: pointsFor(stats), game: g.label };
      }
    }));
    for (const p of lineup) players[p.id] ??= { stats: {}, points: 0, game: '' };

    const relevant = games.filter((g) => lineup.some((p) => g.teams.includes(p.teamId)));
    const soon = relevant.some((g) => g.state === 'pre' && g.start - Date.now() < 15 * 60 * SECOND);
    return { players, refresh: relevant.some((g) => g.state === 'in') ? 8 : soon ? 30 : 300 };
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
        entry.at = Date.now();
        // Last week's games are not asked for again.
        for (const [k, e] of this.#cache) if (!e.pending && Date.now() - e.at > ROSTERS) this.#cache.delete(k);
        return value;
      },
      (err: unknown) => {
        if (entry.value !== undefined) return entry.value;
        throw err;
      },
    ).finally(() => { entry.pending = undefined; });
    return entry.pending;
  }

  async #fetch(path: string): Promise<Json> {
    try {
      const res = await this.#http.open(new URL(this.#base + path), {
        headers: { 'accept-encoding': 'gzip' }, signal: AbortSignal.timeout(15_000),
      });
      const body = await readAll(res.body, 8 * 1024 * 1024);
      if (res.status !== 200) throw new Error('bad status');
      const text = res.headers['content-encoding'] === 'gzip' ? gunzipSync(body, { maxOutputLength: 16 * 1024 * 1024 }) : body;
      return JSON.parse(text.toString('utf8'));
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
    for (const p of scoring) {
      if (String(p?.team?.id) !== player.teamId) continue;
      if (p?.type?.text === 'Safety') add('safety', 1);
      else if (/(interception|fumble|kickoff|punt) return|return of blocked/i.test(p?.text)
        || (/fumble recovery in end zone/i.test(p?.text) && !/\(own\)/i.test(p?.type?.text))) add('defTd', 1);
    }
    const drives = [...list(summary?.drives?.previous), summary?.drives?.current];
    // A drive can be listed as both current and previous.
    const plays = new Map(drives.flatMap((d) => list(d?.plays)).map((p) => [p?.id, p]));
    for (const p of plays.values()) {
      if (String(p?.start?.team?.id) !== player.teamId && /(punt|goal|extra point) is blocked/i.test(p?.text)) add('block', 1);
    }
    if (other && score !== undefined) add('allowed', allowedPoints(num(score), num(stat('totalYards'))));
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
