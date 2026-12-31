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
  /** Of the scoreboard and lineups, in percent. */
  size: number;
  /** Where the scoreboard sits at the top of the video, in the Windows app. */
  place: 'left' | 'middle' | 'right';
  /** Says when one of the user's players is close to scoring, in the Windows app. */
  redZone: boolean;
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

export const DEFAULT_SETTINGS: FantasySettings = { mine: [], theirs: [], popups: true, minYards: 5, delay: 0, board: true, lineups: true, opacity: 100, size: 100, place: 'right', redZone: true, away: false, league: null };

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
  /** How much of the game is still to come, from 1 to 0. Also 0 without a game. */
  left: number;
  /** ESPN's projection for the week, when the league gives one. */
  projected: number | null;
  /** The team they play and its place, from 1, among all teams in stopping this position. 1 is the hardest to score against. */
  versus: { team: string; rank: number | null } | null;
  /** Where this app serves the picture of the player's NFL team. */
  logo: string | null;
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
export interface FantasySide { name: string; logo: string | null; mine: boolean; total: number; players: ScoredPlayer[] }
export interface GameTeam { id: string; abbr: string; place: string; name: string; score: number }
export interface Game {
  id: string;
  state: 'pre' | 'in' | 'post';
  /** Such as "10:43 - 2nd". */
  label: string;
  start: number;
  /** Away first, as games are written. */
  teams: [GameTeam, GameTeam];
  networks: string[];
  /** The team with the ball inside the other's 20, and where. */
  redZone: { teamId: string; text: string } | null;
  /** The latest play, to line the scores up with the stream. */
  play: { id: string; text: string } | null;
}
export const gameName = (g: Game) => `${g.teams[0].abbr} @ ${g.teams[1].abbr}`;

export interface FantasyScores {
  /** Null when there is nothing to show: no lineups yet, or no matchup this week. */
  home: FantasySide | null;
  away: FantasySide | null;
  /** Something the user should know, such as an expired ESPN sign-in. */
  note: string | null;
  /** The home side's chance to win the matchup, from 0 to 1. */
  odds: number | null;
  games: Game[];
  /** Seconds until it is worth asking again. */
  refresh: number;
}

export const round = (n: number) => Math.round(n * 100) / 100;

export const pointsFor = (stats: Stats, weights: Record<Stat, number> = WEIGHTS) =>
  round((Object.keys(stats) as Stat[]).reduce((sum, k) => sum + stats[k]! * weights[k], 0));

// A usual full-PPR week for a starter at each position, and how far weeks stray from it.
const USUAL: Record<string, [mean: number, spread: number]> = { QB: [18, 7.5], RB: [13, 7.5], WR: [13, 8], TE: [10, 6.5], K: [8, 4.5], 'D/ST': [7, 6] };

const usual = (p: { pos: string }) => USUAL[p.pos] ?? USUAL.WR!;
/** Where a player is heading: the points so far and, for what is left of the game, that share of ESPN's projection. */
export const heading = (p: Pick<ScoredPlayer, 'points' | 'projected' | 'left'>): number | null => (p.projected === null ? null : p.points + p.projected * p.left);
/** Where a team is heading. Null when nobody has a projection. */
export const projectedTotal = (side: Pick<FantasySide, 'total' | 'players'>): number | null => (side.players.some((p) => p.projected !== null)
  ? side.total + side.players.reduce((n, p) => n + (p.projected ?? usual(p)[0]) * p.left, 0) : null);
export const ordinal = (n: number) => `${n}${(n % 100 > 10 && n % 100 < 14) ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`;

/** Chance that the home side wins, from the score so far and what is left to play. An estimate, not ESPN's. */
export function winOdds(home: Pick<FantasySide, 'total' | 'players'>, away: Pick<FantasySide, 'total' | 'players'>): number {
  let lead = home.total - away.total;
  let variance = 0;
  for (const [side, sign] of [[home, 1], [away, -1]] as const) {
    for (const p of side.players) {
      const [mean, spread] = usual(p);
      lead += sign * (p.projected ?? mean) * p.left;
      variance += spread ** 2 * p.left;
    }
  }
  if (variance === 0) return lead > 0 ? 1 : lead < 0 ? 0 : 0.5;
  // The normal distribution, by the usual logistic approximation. Never certain while someone plays.
  const chance = 1 / (1 + Math.exp(-1.702 * lead / Math.sqrt(variance)));
  return Math.min(0.99, Math.max(0.01, chance));
}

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

/** A play worth this many points is big, whatever it was. */
export const BIG = 5;
/** What happened, for the animation. The last three went wrong for the player. */
export type Play = 'passTd' | 'recTd' | 'rushTd' | 'returnTd' | 'int' | 'fumble' | 'sack' | 'safety' | 'fieldGoal' | 'block' | 'bigCatch' | 'bigRun' | 'bigPass' | 'passInt' | 'fumLost' | 'miss';
const PLAYS: [Play, ...Stat[]][] = [
  ['returnTd', 'defTd', 'returnTd'], ['recTd', 'recTd'], ['rushTd', 'rushTd'], ['passTd', 'passTd'], ['int', 'int'], ['fumble', 'fumRec'], ['safety', 'safety'], ['block', 'block'],
  ['passInt', 'passInt'], ['fumLost', 'fumLost'], ['fieldGoal', 'fg3', 'fg4', 'fg5', 'fg6'], ['miss', 'fgMiss'], ['sack', 'sack'],
];
export const wentWrong = (p: Play) => p === 'passInt' || p === 'fumLost' || p === 'miss';

/** The most telling thing a player did between two looks. */
export function playOf(before: PlayerScore, after: PlayerScore): Play | null {
  const gained = (k: Stat) => (after.stats[k] ?? 0) - (before.stats[k] ?? 0);
  const play = PLAYS.find(([, ...stats]) => stats.some((k) => gained(k) > 0))?.[0];
  if (play || after.calc - before.calc < BIG) return play ?? null;
  const [rec, rush, pass] = [gained('recYds'), gained('rushYds'), gained('passYds')];
  return pass > rec && pass > rush ? 'bigPass' : rush > rec ? 'bigRun' : 'bigCatch';
}
/** Touchdowns first, then the rest, then by points. */
export const leading = <T extends { play: Play | null; points: number }>(items: T[]): (T & { play: Play }) | null => {
  const rank = (p: Play) => (/Td$/.test(p) ? 0 : p === 'sack' ? 2 : 1);
  return items.filter((i): i is T & { play: Play } => i.play !== null).sort((a, b) => rank(a.play) - rank(b.play) || b.points - a.points)[0] ?? null;
};

const SOON = 30 * 60_000;
export const isOn = (g: Game | undefined): g is Game => g !== undefined && (g.state === 'in' || (g.state === 'pre' && g.start - Date.now() < SOON));
export const gameOf = (games: Game[] | undefined, teamId: string) => games?.find((g) => g.teams.some((t) => t.id === teamId));

export interface Involved { mine: ScoredPlayer[]; theirs: ScoredPlayer[] }
export function playersIn(scores: Pick<FantasyScores, 'home' | 'away'>, game: Game): Involved {
  const of = (mine: boolean) => [scores.home, scores.away].filter((s) => s?.mine === mine)
    .flatMap((s) => s!.players.filter((p) => game.teams.some((t) => t.id === p.teamId)));
  return { mine: of(true), theirs: of(false) };
}

/** The games to show together: those with the most players of both teams. Games already picked stay until they end. */
export function pickGames(scores: Pick<FantasyScores, 'home' | 'away' | 'games'>, count: number, current: string[] = []): Game[] {
  const on = scores.games.filter(isOn);
  const weight = (g: Game) => {
    const { mine, theirs } = playersIn(scores, g);
    return (g.state === 'in' ? 100 : 0) + mine.length + theirs.length + (mine.length > theirs.length ? 0.5 : 0);
  };
  const kept = current.flatMap((id) => on.find((g) => g.id === id) ?? []);
  const rest = on.filter((g) => !kept.includes(g)).sort((a, b) => weight(b) - weight(a) || a.start - b.start);
  return [...kept, ...rest].slice(0, count);
}
