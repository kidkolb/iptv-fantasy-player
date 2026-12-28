// PPR scoring, shared by the server (points) and the web app (what changed since the last look).

export interface FantasyPlayer { id: string; name: string; pos: string; team: string; teamId: string }

export interface FantasySettings {
  mine: FantasyPlayer[];
  theirs: FantasyPlayer[];
  popups: boolean;
  /** A play counts as big from this many yards. */
  minYards: number;
  /** Holds scores and pop-ups back, because streams run behind the live stats. */
  delay: number;
  /** The scoreboard over the video. */
  board: boolean;
  /** Both lineups down the sides of the video. */
  lineups: boolean;
  /** Of the background of the scoreboard and lineups, in percent. */
  opacity: number;
  /** Without a linked league: whether the user is the away team. */
  away: boolean;
  /** A linked ESPN league replaces the lineups entered by hand. */
  league: { leagueId: string; teamId: string; name: string } | null;
}

export interface LeagueInfo {
  leagueId: string;
  name: string;
  teams: { id: string; name: string }[];
  /** The visitor's own team, when it can be told. */
  mine: string | null;
}

export const DEFAULT_SETTINGS: FantasySettings = { mine: [], theirs: [], popups: true, minYards: 5, delay: 0, board: true, lineups: true, opacity: 100, away: false, league: null };

/** ESPN's default full-PPR values. `allowed` already holds points, worked out from the tiers below. */
export const WEIGHTS = {
  passYds: 0.04, passTd: 4, passInt: -2, rushYds: 0.1, rushTd: 6, rec: 1, recYds: 0.1, recTd: 6,
  returnTd: 6, twoPt: 2, fumLost: -2,
  xp: 1, fg3: 3, fg4: 4, fg5: 5, fg6: 6, fgMiss: -1,
  sack: 1, int: 2, fumRec: 2, defTd: 6, safety: 2, block: 2, allowed: 1,
} as const;
export type Stat = keyof typeof WEIGHTS;
export type Stats = Partial<Record<Stat, number>>;

export interface PlayerScore {
  points: number;
  /** Worked out from `stats`. Differs from `points` when that is ESPN's own figure. */
  calc: number;
  stats: Stats;
  /** Such as "Final" or "10:43 - 2nd"; empty when the team has no game this week. */
  game: string;
}
export type ScoredPlayer = FantasyPlayer & PlayerScore & { slot: string };

/** Lineup places from top to bottom, as ESPN lists them. */
const SLOTS = ['QB', 'RB', 'WR', 'TE', 'RB/WR', 'WR/TE', 'FLEX', 'OP', 'D/ST', 'K'];
const STARTERS: Record<string, number> = { QB: 1, RB: 2, WR: 2, TE: 1, 'D/ST': 1, K: 1 };

/** Gives players picked by hand a place: the usual starters first, the rest as flex. */
export function assignSlots<T extends { pos: string }>(players: T[]): (T & { slot: string })[] {
  const used: Record<string, number> = {};
  return players.map((p) => {
    used[p.pos] = (used[p.pos] ?? 0) + 1;
    return { ...p, slot: used[p.pos]! <= (STARTERS[p.pos] ?? 0) ? p.pos : p.pos === 'QB' ? 'OP' : 'FLEX' };
  });
}

/** Lines both teams up place by place; a side with fewer players in a place gets a gap. */
export function pairUp<T extends { slot: string }>(home: T[], away: T[]): { slot: string; home?: T; away?: T }[] {
  return SLOTS.flatMap((slot) => {
    const [h, a] = [home, away].map((side) => side.filter((p) => p.slot === slot)) as [T[], T[]];
    return Array.from({ length: Math.max(h.length, a.length) }, (_, i) => ({ slot, home: h[i], away: a[i] }));
  });
}
export interface FantasySide { name: string; mine: boolean; total: number; players: ScoredPlayer[] }
export interface FantasyScores {
  /** Null when there is nothing to show: no lineups yet, or no matchup this week. */
  home: FantasySide | null;
  away: FantasySide | null;
  /** Something the user should know, such as an expired ESPN sign-in. */
  note: string | null;
  /** Seconds until it is worth asking again. */
  refresh: number;
}

export const round = (n: number) => Math.round(n * 100) / 100;

export const pointsFor = (stats: Stats, weights: Record<Stat, number> = WEIGHTS) =>
  round((Object.keys(stats) as Stat[]).reduce((sum, k) => sum + stats[k]! * weights[k], 0));

const tier = (n: number, tiers: [number, number][], rest: number) => tiers.find(([max]) => n <= max)?.[1] ?? rest;
export const allowedPoints = (points: number, yards: number) =>
  tier(points, [[0, 5], [6, 4], [13, 3], [17, 1], [27, 0], [34, -1], [45, -3]], -5)
  + tier(yards, [[99, 5], [199, 3], [299, 2], [349, 0], [399, -1], [449, -3], [499, -5], [549, -6]], -7);

const ALWAYS: [Stat, string][] = [
  ['passTd', 'Touchdown pass'], ['rushTd', 'Rushing touchdown'], ['recTd', 'Touchdown catch'], ['returnTd', 'Return touchdown'],
  ['twoPt', 'Two-point conversion'], ['fg3', 'Field goal'], ['fg4', 'Field goal, 40+ yards'], ['fg5', 'Field goal, 50+ yards'],
  ['fg6', 'Field goal, 60+ yards'], ['fgMiss', 'Missed field goal'], ['passInt', 'Interception thrown'], ['fumLost', 'Fumble lost'],
  ['sack', 'Sack'], ['int', 'Interception'], ['fumRec', 'Fumble recovered'], ['defTd', 'Defensive touchdown'],
  ['safety', 'Safety'], ['block', 'Blocked kick'],
];
const YARDS: [Stat, string][] = [['passYds', 'passing'], ['rushYds', 'rushing'], ['recYds', 'receiving']];

/** Describes what a player did between two looks, or null when it is not worth a pop-up. */
export function change(before: PlayerScore, after: PlayerScore, minYards: number): { text: string; points: number } | null {
  const gained = (k: Stat) => (after.stats[k] ?? 0) - (before.stats[k] ?? 0);
  const parts = [
    ...ALWAYS.filter(([k]) => gained(k) > 0).map(([k, label]) => (gained(k) > 1 ? `${label} ×${gained(k)}` : label)),
    ...YARDS.filter(([k]) => gained(k) >= minYards).map(([k, label]) => `${gained(k)} ${label} yards`),
  ];
  return parts.length ? { text: parts.join(', '), points: round(after.calc - before.calc) } : null;
}
