import type { FantasyPlayer, LeagueInfo, Stat } from '../shared/fantasy.ts';
import { WEIGHTS } from '../shared/fantasy.ts';

// Reads an ESPN fantasy league. This is what ESPN's own fantasy page loads. It is not documented, so
// every field is optional. In the desktop app the request is made with the visitor's own ESPN
// sign-in; elsewhere only public leagues can be read.

export const LEAGUES = 'https://lm-api-reads.fantasy.espn.com/apis/v3/games/ffl';

/** How a request reaches ESPN. The desktop shell supplies one that uses the visitor's sign-in. */
export interface LeagueAccess {
  get(path: string, filter?: string): Promise<{ status: number; text: string }>;
  /** The league last opened in the ESPN window, and the visitor's ESPN id. */
  found?(): Promise<{ leagueId: string; teamId: string | null; member: string | null } | null>;
}

type Json = any; // External data without a schema.
const list = (v: unknown): Json[] => (Array.isArray(v) ? v : []);

const VIEWS = ['mMatchupScore', 'mLiveScoring', 'mTeam', 'mSettings', 'mStatus'].map((v) => `view=${v}`).join('&');
export const leaguePath = (season: number, leagueId: string, week: number | null) =>
  `/seasons/${season}/segments/0/leagues/${leagueId}?${VIEWS}${week ? `&scoringPeriodId=${week}` : ''}`;

const teamName = (t: Json) => String(t?.name || [t?.location, t?.nickname].filter(Boolean).join(' ') || t?.abbrev || 'Team').trim();
const sameMember = (a: unknown, b: string) => String(a).replace(/[{}]/g, '').toLowerCase() === b.replace(/[{}]/g, '').toLowerCase();

export function leagueInfo(leagueId: string, league: Json, member: string | null, teamId: string | null): LeagueInfo {
  const teams = list(league?.teams);
  const own = member ? teams.find((t) => list(t?.owners).some((o) => sameMember(o, member))) : undefined;
  return {
    leagueId,
    name: String(league?.settings?.name ?? 'ESPN league'),
    teams: teams.map((t) => ({ id: String(t?.id), name: teamName(t) })),
    mine: own ? String(own.id) : teams.some((t) => String(t?.id) === teamId) ? teamId : null,
  };
}

const POSITIONS: Record<number, string> = { 1: 'QB', 2: 'RB', 3: 'WR', 4: 'TE', 5: 'K', 16: 'D/ST' };
const SLOTS: Record<number, string> = {
  0: 'QB', 1: 'QB', 2: 'RB', 3: 'RB/WR', 4: 'WR', 5: 'WR/TE', 6: 'TE', 7: 'OP', 16: 'D/ST', 17: 'K', 23: 'FLEX',
};
const NOT_STARTING = new Set([20, 21]); // Bench and injured reserve.

export interface LeagueSide { name: string; mine: boolean; total: number; players: (FantasyPlayer & { official: number | null; projected: number | null; slot: string })[] }

/** This week's matchup of one team, or null in a bye week or before the season. */
export function matchup(league: Json, teamId: string): { home: LeagueSide; away: LeagueSide } | null {
  const period = league?.status?.currentMatchupPeriod;
  const game = list(league?.schedule).find((g) =>
    g?.matchupPeriodId === period && [g?.home?.teamId, g?.away?.teamId].some((id) => String(id) === teamId));
  if (!game?.home || !game?.away) return null;
  // ESPN often leaves a player's points at zero or out while the team totals are right, so zero means unknown.
  const official = (entry: Json): number | null => {
    const week = list(entry?.playerPoolEntry?.player?.stats).find((x) =>
      x?.statSourceId === 0 && x?.statSplitTypeId === 1 && x?.scoringPeriodId === league.scoringPeriodId && x?.seasonId === league.seasonId);
    return Number(week?.appliedTotal) || Number(entry?.playerPoolEntry?.appliedStatTotal) || null;
  };
  const projection = (entry: Json): number | null => {
    const week = list(entry?.playerPoolEntry?.player?.stats).find((x) =>
      x?.statSourceId === 1 && x?.statSplitTypeId === 1 && x?.scoringPeriodId === league.scoringPeriodId && x?.seasonId === league.seasonId);
    return Number(week?.appliedTotal) || null;
  };
  const side = (s: Json): LeagueSide => {
    const roster = s.rosterForCurrentScoringPeriod;
    return {
      name: teamName(list(league.teams).find((t) => t?.id === s.teamId)),
      mine: String(s.teamId) === teamId,
      total: Number(s.totalPointsLive ?? roster?.appliedStatTotal ?? s.totalPoints ?? 0),
      players: list(roster?.entries).filter((e) => !NOT_STARTING.has(e?.lineupSlotId)).flatMap((e) => {
        const p = e?.playerPoolEntry?.player;
        const id = Number(e?.playerId ?? p?.id);
        const pos = POSITIONS[p?.defaultPositionId];
        if (!pos || !Number.isInteger(id)) return [];
        return [{
          id: id < 0 ? `dst-${-id - 16_000}` : String(id), name: String(p.fullName), pos, team: '',
          teamId: String(p.proTeamId), official: official(e), projected: projection(e), slot: SLOTS[e.lineupSlotId] ?? 'FLEX',
        }];
      }),
    };
  };
  return { home: side(game.home), away: side(game.away) };
}

// ESPN's numbers for the statistics this app follows.
const STAT_IDS: Partial<Record<Stat, number>> = {
  passYds: 3, passTd: 4, passInt: 20, rushYds: 24, rushTd: 25, recYds: 42, recTd: 43, rec: 53, twoPt: 44, fumLost: 72,
  returnTd: 101, xp: 86, fg3: 80, fg4: 77, fg5: 198, fg6: 201, fgMiss: 85, int: 95, fumRec: 96, block: 97, safety: 98, sack: 99, defTd: 103,
};

/** The league's own points per statistic, so a play is worth what the league says it is. */
export function leagueWeights(league: Json): Record<Stat, number> {
  const items = list(league?.settings?.scoringSettings?.scoringItems);
  if (!items.length) return WEIGHTS;
  const out: Record<Stat, number> = { ...WEIGHTS };
  for (const [stat, id] of Object.entries(STAT_IDS) as [Stat, number][]) {
    const item = items.find((i) => i?.statId === id) ?? ((id === 198 || id === 201) ? items.find((i) => i?.statId === 74) : undefined);
    const points = item ? (id >= 95 ? item.pointsOverrides?.['16'] ?? item.points : item.points) : 0;
    out[stat] = Number(points) || 0;
  }
  return out;
}
