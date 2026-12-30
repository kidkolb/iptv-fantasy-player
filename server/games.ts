// Works out which of a subscription's channels show an NFL game. Providers name channels however they
// like, so this scores the clues it finds: both teams in the name, the guide, the network, the city.
import type { Game, GameTeam } from '../shared/fantasy.ts';
import type { Programme } from '../shared/types.ts';
import { searchable } from './normalise.ts';

/** From here a channel is opened without asking. */
export const SURE = 70;

export interface Named { name: string; group: string; favorite: boolean; hidden: boolean }

/** Local stations are named after cities, which are not always in the team's name. */
const CITIES: Record<string, string[]> = {
  ARI: ['phoenix'], CAR: ['charlotte'], NE: ['boston'], MIN: ['minneapolis'], TEN: ['nashville'], NYG: ['new york', 'nyc'], NYJ: ['new york', 'nyc'],
  LAR: ['los angeles'], LAC: ['los angeles'], TB: ['tampa'], WSH: ['washington'], LV: ['las vegas'], IND: ['indianapolis'], SF: ['san francisco'],
  KC: ['kansas city'], GB: ['green bay', 'milwaukee'], NO: ['new orleans'], JAX: ['jacksonville'],
};
/** Two teams share these, so the place alone does not name a team. */
const SHARED = new Set(['new york', 'los angeles']);
const ALIASES: Record<string, string[]> = { WSH: ['was'], JAX: ['jac'], LAR: ['la'], ARI: ['arz'], CLE: ['clv'], BAL: ['blt'], HOU: ['hst'] };

const NETWORKS: [RegExp, RegExp][] = [
  [/^cbs/i, /\bcbs\b(?! (sports|news|reality|drama|soap))/], [/^fox$/i, /\bfox\b(?! (sports?|news|business|deportes|life|soul|weather|soccer|nation))/],
  [/^nbc/i, /\bnbc\b(?! (sports?|news|universo|golf))/], [/^abc/i, /\babc\b(?! (news|me|family))/], [/^espn$/i, /\bespn\b(?! (\d|u\b|news|deportes|plus|classic))/],
  [/^espn2/i, /\bespn ?2\b/], [/^nfl net/i, /\bnfl (network|net|nw)\b/], [/prime/i, /\b(amazon|prime video|thursday night)\b/], [/netflix/i, /\bnetflix\b/], [/peacock/i, /\bpeacock\b/],
];

export const words = (s: string) => ` ${searchable(s).replace(/&/g, ' ').replace(/@/g, ' at ').replace(/[^\p{L}\p{N}+]+/gu, ' ').trim()} `;
const has = (text: string, phrase: string) => phrase !== '' && text.includes(` ${phrase} `);

const abbrs = (t: GameTeam) => [t.abbr.toLowerCase(), ...ALIASES[t.abbr] ?? []];
const names = (t: GameTeam) => {
  const place = searchable(t.place);
  return [searchable(t.name), ...(SHARED.has(place) ? [] : [place])];
};
const mentions = (text: string, t: GameTeam) => names(t).some((n) => has(text, n));

/** Whether a text names both teams. Short forms such as "TB @ ATL" count only as a pair. */
export function namesBoth(text: string, [a, b]: Game['teams']): boolean {
  if (mentions(text, a) && mentions(text, b)) return true;
  const pair = (x: GameTeam, y: GameTeam) => [...abbrs(x), ...names(x)].some((p) => [...abbrs(y), ...names(y)].some((q) =>
    ['at', 'vs', 'v'].some((mid) => has(text, `${p} ${mid} ${q}`))));
  return pair(a, b) || pair(b, a);
}

const OTHER_SPORT = /\b(nhl|mlb|nba|wnba|ncaa\w*|cfb|milb|mls|college|hockey|baseball|basketball|soccer|cricket|rugby|ufl|xfl|cfl)\b/;
const NOT_LIVE = /\b(replay|replays|classic|classics|condensed|encore|radio|audio|24 7|vod|test)\b/;
const OTHER_LANGUAGE = /\b(spanish|espanol|deportes|latino|es|fr|de|pt|br|ar)\b/;

/** What the name alone says. `busy` is how many games the network has on at that time. */
export function nameScore(c: Named, game: Game, busy: number): number {
  const text = words(c.name);
  const group = words(c.group);
  if (OTHER_SPORT.test(text) || OTHER_SPORT.test(group) && !/\bnfl\b/.test(group)) return 0;
  let score = 0;
  if (namesBoth(text, game.teams)) score = 90;
  else {
    const nfl = /\bnfl\b/.test(text) || /\bnfl\b/.test(group);
    const team = game.teams.some((t) => names(t).some((n, i) => has(text, n) && (i === 0 || nfl)));
    if (team && nfl) score = 72;
    const networks = NETWORKS.filter(([network]) => game.networks.some((n) => network.test(n)));
    if (networks.some(([, channel]) => channel.test(text))) {
      const city = game.teams.some((t) => [searchable(t.place), ...CITIES[t.abbr] ?? []].some((place) => has(text, place)));
      // A station in either team's city carries its team's game; elsewhere it depends on the region.
      score = Math.max(score, city ? 76 : busy <= 1 ? 74 : 40);
    }
  }
  if (score === 0) return 0;
  if (NOT_LIVE.test(text)) score -= 40;
  if (OTHER_LANGUAGE.test(text)) score -= 15;
  if (/\b(4k|uhd|sd|low|raw|backup)\b/.test(text)) score -= 1;
  if (/\b(fhd|1080p?|hd)\b/.test(text)) score += 1;
  if (c.favorite) score += 3;
  if (c.hidden) score -= 4;
  return Math.max(0, score);
}

/** Corrects a score with what the channel's guide says is on during the game. */
export function guideScore(score: number, guide: Programme[], game: Game, others: Game[], now = Date.now()): number {
  const at = Math.max(now, game.start + 10 * 60_000);
  const on = guide.find((p) => p.start <= at && p.end > at);
  if (!on) return score;
  const text = words(`${on.title} ${on.description}`);
  if (namesBoth(text, game.teams)) return 95;
  return others.some((g) => g.id !== game.id && namesBoth(text, g.teams)) ? Math.min(score, 10) : score;
}

/** How many games a network has on at about the same time as this one. */
export const busyWith = (game: Game, all: Game[]) =>
  Math.max(1, ...game.networks.map((n) => all.filter((g) => g.networks.includes(n) && Math.abs(g.start - game.start) < 2.5 * 60 * 60_000).length));
