import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, describe, it } from 'node:test';
import { gzipSync } from 'node:zlib';
import { buildApp } from '../server/app.ts';
import { loadConfig } from '../server/config.ts';
import { statsFor } from '../server/fantasy.ts';
import { leagueInfo, leagueWeights, matchup, teamLogo } from '../server/league.ts';
import { allowedPoints, assignSlots, change, leading, pairUp, playOf, pointsFor, type FantasyPlayer, type FantasyScores, type FantasySide, type ScoredPlayer, type Stats } from '../shared/fantasy.ts';
import { isBig, popupFor } from '../web/src/fantasy.ts';
import { signedIn } from './helpers.ts';

const player = (id: string, name: string, pos: string, teamId = '1'): FantasyPlayer => ({ id, name, pos, team: 'AAA', teamId });
const QB = player('10', 'Quinn Back', 'QB');
const WR = player('11', 'Will Ryder', 'WR');
const K = player('12', 'Kit Booth', 'K');
const DST = player('dst-2', 'Bees D/ST', 'D/ST', '2');

const row = (id: string, stats: string[]) => ({ athlete: { id }, stats });
const summary = {
  header: { competitions: [{ competitors: [{ team: { id: '1' }, score: '27' }, { team: { id: '2' }, score: '9' }] }] },
  boxscore: {
    teams: [
      { team: { id: '1' }, statistics: [
        { name: 'sacksYardsLost', displayValue: '3-21' }, { name: 'interceptions', displayValue: '1' },
        { name: 'fumblesLost', displayValue: '1' }, { name: 'totalYards', displayValue: '330' },
      ] },
      { team: { id: '2' }, statistics: [] },
    ],
    players: [{ statistics: [
      { name: 'passing', keys: ['completions/passingAttempts', 'passingYards', 'passingTouchdowns', 'interceptions'], athletes: [row('10', ['20/30', '250', '2', '1'])] },
      { name: 'rushing', keys: ['rushingAttempts', 'rushingYards', 'rushingTouchdowns'], athletes: [row('10', ['3', '-4', '0'])] },
      { name: 'receiving', keys: ['receptions', 'receivingYards', 'receivingTouchdowns'], athletes: [row('11', ['7', '101', '1'])] },
      { name: 'fumbles', keys: ['fumbles', 'fumblesLost'], athletes: [row('11', ['1', '1'])] },
      { name: 'kicking', keys: ['fieldGoalsMade/fieldGoalAttempts', 'extraPointsMade/extraPointAttempts'], athletes: [row('12', ['2/3', '3/3'])] },
    ] }],
  },
  scoringPlays: [
    { team: { id: '1' }, type: { text: 'Passing Touchdown' }, text: 'Will Ryder 9 Yd pass from Quinn Back (Quinn Back Pass to Will Ryder for Two-Point Conversion)' },
    { team: { id: '1' }, type: { text: 'Passing Touchdown' }, text: 'Al Other 9 Yd pass from Quinn Back (Two-Point Pass Conversion Failed)' },
    { team: { id: '1' }, type: { text: 'Field Goal Good' }, text: 'Kit Booth 38 Yd Field Goal' },
    { team: { id: '1' }, type: { text: 'Field Goal Good' }, text: 'Kit Booth 61 Yd Field Goal ' },
    { team: { id: '2' }, type: { text: 'Interception Return Touchdown' }, text: 'Dee Fender 32 Yd Interception Return (Two-Point Pass Conversion Failed)' },
    { team: { id: '2' }, type: { text: 'Safety' }, text: 'Team Safety' },
  ],
  drives: { previous: [{ plays: [
    { id: '1', start: { team: { id: '1' } }, text: 'K.Booth 44 yard field goal is BLOCKED (D.Fender)' },
    { id: '2', start: { team: { id: '2' } }, text: 'P.Unter punt is BLOCKED by A.Other' },
  ] }], current: { plays: [{ id: '1', start: { team: { id: '1' } }, text: 'K.Booth 44 yard field goal is BLOCKED (D.Fender)' }] } },
};

describe('fantasy scoring', () => {
  it('scores each position with full PPR', () => {
    assert.equal(pointsFor(statsFor(QB, summary)), 10 + 8 - 2 - 0.4 + 2);
    assert.equal(pointsFor(statsFor(WR, summary)), 23.1); // 7 + 10.1 + 6 - 2 + 2
    assert.equal(pointsFor(statsFor(K, summary)), 3 + 6 + 3 - 1);
    // 3 sacks, interception, fumble, touchdown, safety, block; 27 points and 330 yards allowed score 0.
    assert.equal(pointsFor(statsFor(DST, summary)), 3 + 2 + 2 + 6 + 2 + 2);
    assert.equal(pointsFor(statsFor(player('99', 'No Body', 'RB'), {})), 0);
  });

  it('uses the points and yards allowed tiers', () => {
    assert.equal(allowedPoints(0, 99), 10);
    assert.equal(allowedPoints(14, 300), 1);
    assert.equal(allowedPoints(46, 600), -12);
  });

  it('lines both teams up from quarterback to kicker', () => {
    const team = (...pos: string[]) => assignSlots(pos.map((p, i) => ({ pos: p, id: `${p}${i}` })));
    const rows = pairUp(team('K', 'RB', 'WR', 'RB', 'QB', 'RB', 'D/ST', 'TE'), team('QB', 'WR', 'WR', 'WR'));
    assert.deepEqual(rows.map((r) => [r.slot, r.home?.id, r.away?.id]), [
      ['QB', 'QB4', 'QB0'], ['RB', 'RB1', undefined], ['RB', 'RB3', undefined], ['WR', 'WR2', 'WR1'], ['WR', undefined, 'WR2'],
      ['TE', 'TE7', undefined], ['FLEX', 'RB5', 'WR3'], ['D/ST', 'D/ST6', undefined], ['K', 'K0', undefined],
    ]);
  });

  it('reports big plays and scores, not small gains or corrections', () => {
    const at = (stats: object) => ({ stats, points: 0, calc: pointsFor(stats), game: '', left: 1, versus: null, logo: null, projected: null });
    const base = at({ rushYds: 40 });
    assert.equal(change(base, at({ rushYds: 44 }), 5), null);
    assert.deepEqual(change(base, at({ rushYds: 45 }), 5), { text: '5 rushing yards', points: 0.5 });
    assert.deepEqual(change(base, at({ rushYds: 42, rushTd: 1 }), 5), { text: 'Rushing touchdown', points: 6.2 });
    assert.equal(change(base, at({ rushYds: 30 }), 5), null);
  });

  it('names the most telling play, for the animation', () => {
    const at = (stats: Stats) => ({ stats, points: 0, calc: pointsFor(stats), game: '', left: 1, versus: null, logo: null, projected: null });
    const cases: [Stats, string | null][] = [
      [{ rec: 1, recYds: 30, recTd: 1 }, 'recTd'], [{ passYds: 9, passTd: 1 }, 'passTd'], [{ int: 1, sack: 1 }, 'int'], [{ int: 1, defTd: 1 }, 'returnTd'], [{ sack: 1 }, 'sack'],
      [{ fg4: 1 }, 'fieldGoal'], [{ xp: 1 }, null], [{ fgMiss: 1 }, 'miss'], [{ passInt: 1 }, 'passInt'], [{ fumLost: 1 }, 'fumLost'],
      [{ rec: 1, recYds: 12 }, null], [{ rec: 1, recYds: 45 }, 'bigCatch'], [{ rushYds: 55 }, 'bigRun'],
    ];
    for (const [stats, play] of cases) assert.equal(playOf(at({}), at(stats)), play, JSON.stringify(stats));
    const items = [{ play: 'sack' as const, points: 9 }, { play: null, points: 20 }, { play: 'fieldGoal' as const, points: 3 }, { play: 'passTd' as const, points: 4 }];
    assert.equal(leading(items)?.play, 'passTd');
    assert.equal(leading(items.slice(0, 3))?.play, 'fieldGoal');
    assert.equal(leading(items.slice(1, 2)), null);
  });

  it('puts both sides of one play in a single pop-up with the matchup totals', () => {
    const side = (p: FantasyPlayer, stats: Stats, total = pointsFor(stats)): FantasySide => ({
      name: p.name, logo: null, mine: p === QB, total, players: [{ ...p, stats, points: total, calc: pointsFor(stats), game: '', left: 1, versus: null, logo: null, projected: null, slot: p.pos }],
    });
    const look = (home: FantasySide, away: FantasySide): FantasyScores => ({ home, away, note: null, odds: null, games: [], refresh: 10 });
    const before = look(side(QB, { passYds: 100 }), side(WR, {}));
    const popup = popupFor(before, look(side(QB, { passYds: 120 }), side(WR, { rec: 1, recYds: 20 })), 5);
    assert.deepEqual(popup?.items.map((i) => [i.side, i.mine, i.text, i.points]), [[1, false, '20 receiving yards', 3], [0, true, '20 passing yards', 0.8]]);
    assert.deepEqual([popup.before, popup.after, isBig(popup)], [[4, 0], [4.8, 3], false]);
    assert.equal(popupFor(before, before, 5), null);

    // ESPN's league total has not moved yet, so the play is counted in.
    const late = popupFor(before, look(side(QB, { passYds: 160, passTd: 1 }, 4), side(WR, {})), 5);
    assert.deepEqual([late?.after, late && isBig(late)], [[10.4, 0], true]);
  });
});

const entry = (id: number, name: string, pos: number, team: number, points: number, slot = 0) =>
  ({ playerId: id, lineupSlotId: slot, playerPoolEntry: { appliedStatTotal: points, player: { id, fullName: name, defaultPositionId: pos, proTeamId: team } } });
const UPLOAD = 'https://mystique-api.fantasy.espn.com/apis/v1/domains/lm/images/14b70890-213c-11f1';
const league = {
  status: { currentMatchupPeriod: 3 },
  settings: { name: 'Test League', scoringSettings: { scoringItems: [
    { statId: 3, points: 0.04 }, { statId: 4, points: 6 }, { statId: 20, points: -3 }, { statId: 53, points: 0.5 }, { statId: 42, points: 0.1 }, { statId: 43, points: 6 },
    { statId: 74, points: 5 }, { statId: 99, points: 0, pointsOverrides: { 16: 2 } },
  ] } },
  teams: [{ id: 1, name: 'Aces', logo: UPLOAD, owners: ['{ABC-1}'] }, { id: 2, location: 'Big', nickname: 'Cats', owners: ['{DEF-2}'] }],
  schedule: [
    { matchupPeriodId: 2, home: { teamId: 1 }, away: { teamId: 2 } },
    { matchupPeriodId: 3,
      home: { teamId: 2, totalPointsLive: 31.5, rosterForCurrentScoringPeriod: { entries: [entry(11, 'Will Ryder', 3, 1, 19.6), entry(-16002, 'Bees D/ST', 16, 2, 17)] } },
      away: { teamId: 1, totalPointsLive: 22.25, rosterForCurrentScoringPeriod: { entries: [entry(10, 'Quinn Back', 1, 1, 21), entry(12, 'Kit Booth', 5, 1, 9, 20)] } } },
  ],
};

describe('ESPN leagues', () => {
  it('reads home, away, starters and official points', () => {
    const m = matchup(league, '1')!;
    assert.deepEqual([m.home.name, m.home.mine, m.home.total, m.home.players.map((p) => p.id)], ['Big Cats', false, 31.5, ['11', 'dst-2']]);
    assert.deepEqual([m.away.name, m.away.mine, m.away.total, m.away.players.map((p) => [p.id, p.official])], ['Aces', true, 22.25, [['10', 21]]]);
    assert.equal(matchup(league, '9'), null);
    assert.equal(matchup({}, '1'), null);
  });

  it('takes a team’s picture from the internet only', () => {
    assert.deepEqual([matchup(league, '1')!.away.logo, matchup(league, '1')!.home.logo], [UPLOAD, null]);
    assert.equal(teamLogo({ logo: 'http://a.example/x.png' }), 'http://a.example/x.png');
    for (const logo of ['https://192.168.1.1/x.png', 'https://router.local/x', 'https://a.example:8443/x', 'https://localhost/x', 'nonsense', '']) assert.equal(teamLogo({ logo }), null, logo);
  });

  it('treats missing or zero player points as unknown', () => {
    const points = (e: object) => matchup({ ...league, scoringPeriodId: 16, seasonId: 2026, schedule: [
      { matchupPeriodId: 3, home: { teamId: 2 }, away: { teamId: 1, rosterForCurrentScoringPeriod: { entries: [e] } } },
    ] }, '1')!.away.players[0]!.official;
    const zero = entry(10, 'Quinn Back', 1, 1, 0);
    assert.equal(points(zero), null);
    const stats = [{ statSourceId: 1, statSplitTypeId: 1, scoringPeriodId: 16, seasonId: 2026, appliedTotal: 9 }, { statSourceId: 0, statSplitTypeId: 1, scoringPeriodId: 16, seasonId: 2026, appliedTotal: 14.2 }];
    assert.equal(points({ ...zero, playerPoolEntry: { ...zero.playerPoolEntry, player: { ...zero.playerPoolEntry.player, stats } } }), 14.2);
  });

  it('recognises the visitor’s team by owner, then by the page they opened', () => {
    assert.equal(leagueInfo('5', league, '{def-2}', '1').mine, '2');
    assert.equal(leagueInfo('5', league, null, '1').mine, '1');
    assert.equal(leagueInfo('5', league, '{zzz}', null).mine, null);
  });

  it('uses the league’s own points', () => {
    const w = leagueWeights(league);
    assert.deepEqual([w.passTd, w.passInt, w.rec, w.fg5, w.fg6, w.sack, w.fumLost], [6, -3, 0.5, 5, 5, 2, 0]);
  });
});

describe('fantasy API', () => {
  let down = false;
  const asked: string[] = [];
  const feed = createServer((req, res) => {
    asked.push(req.url!);
    if (down) return res.writeHead(503).end();
    const body = req.url === '/scoreboard' ? { season: { year: 2026, type: 2 }, week: { number: 16 }, events: [
      { id: '500', date: '2026-01-01T18:00Z', competitions: [{ status: { type: { state: 'in', shortDetail: '5:00 - 2nd' } }, competitors: [{ team: { id: '1', logo: 'https://a.espncdn.com/i/ants.png' } }, { team: { id: '2', logo: 'http://elsewhere.example/x.png' } }] }] },
      { id: '501', date: '2026-01-01T18:00Z', competitions: [{ status: { type: { state: 'in' } }, competitors: [{ team: { id: '3' } }, { team: { id: '4' } }] }] },
    ] }
      : req.url === '/teams' ? { sports: [{ leagues: [{ teams: [{ team: { id: 1, name: 'Ants', abbreviation: 'AAA' } }] }] }] }
      : req.url === '/teams/1/roster' ? { athletes: [{ items: [
        { id: '10', displayName: 'Quinn O’Back', position: { abbreviation: 'QB' } }, { id: '13', displayName: 'Gus Guard', position: { abbreviation: 'G' } },
      ] }] }
      : summary;
    res.writeHead(200, { 'content-encoding': 'gzip' }).end(gzipSync(JSON.stringify(body)));
  }).listen(0, '127.0.0.1');
  after(() => { feed.closeAllConnections(); feed.close(); });

  const pictures: string[] = [];
  let leagueStatus = 200;
  const paths: string[] = [];
  const leagues = {
    get: async (path: string, players?: number[]) => {
      if (!path.includes('/leaguedefaults/')) { paths.push(path); return { status: leagueStatus, text: JSON.stringify(league) }; }
      return { status: 200, text: JSON.stringify(path.includes('kona_player_info')
        ? { players: players!.map((id) => ({ id, player: { stats: [{ statSourceId: 1, statSplitTypeId: 1, scoringPeriodId: 16, seasonId: 2026, appliedTotal: 20 }] } })) }
        : { positionAgainstOpponent: { positionalRatings: { 1: { ratingsByOpponent: { 2: { rank: 31 } } }, 16: { ratingsByOpponent: { 1: { rank: 3 } } } } } }) };
    },
    picture: async (url: string) => { pictures.push(url); return Buffer.from('\x89PNG....', 'latin1'); },
    found: async () => ({ leagueId: '77', teamId: null, member: '{ABC-1}' }),
  };

  it('saves a lineup per user, finds players and scores only the games that matter', async () => {
    const config = loadConfig({ APP_SECRET: 'x'.repeat(40), DATA_DIR: ':memory:', ALLOW_PRIVATE_HOSTS: 'true', ALLOW_REGISTRATION: 'true' });
    const app = await buildApp(config, { logStream: { write() {} }, leagues, nflUrl: `http://127.0.0.1:${(feed.address() as AddressInfo).port}` });
    try {
      const call = await signedIn(app);
      const search = async (q: string) => (await call('GET', `/api/fantasy/players?q=${q}`)).json().map((p: FantasyPlayer) => p.id);
      assert.deepEqual(await search('oback'), ['10']);
      assert.deepEqual(await search('ants'), ['dst-1']);
      assert.deepEqual(await search('guard'), []);

      const settings = { mine: [QB], theirs: [WR], popups: true, minYards: 5, delay: 30, board: true, lineups: true, opacity: 80, size: 125, place: 'left', redZone: false, league: null };
      assert.equal((await call('PUT', '/api/fantasy', settings)).statusCode, 200);
      assert.deepEqual((await call('GET', '/api/fantasy')).json(), settings);
      const read = async () => {
        const { home, away, note, refresh } = (await call('GET', '/api/fantasy/scores')).json();
        return { home: [home.name, home.total], away: [away.name, away.total], note, refresh, players: [...home.players, ...away.players] as ScoredPlayer[] };
      };
      const first = await read();
      assert.deepEqual([first.home, first.away, first.refresh, first.players[0]!.game], [['You', 17.6], ['Opponent', 23.1], 5, '5:00 - 2nd']);
      assert.ok(!asked.includes('/summary?event=501'));
      assert.match(first.players[0]!.logo!, /^\/api\/image\//); // Through this server, at the same address each time.
      assert.equal((await read()).players[0]!.logo, first.players[0]!.logo);
      // The standard projections and how the other team does against the position; none is known for receivers here.
      assert.deepEqual(first.players.map((p) => [p.projected, p.versus?.rank]), [[20, 31], [20, null]]);
      await call('PUT', '/api/fantasy', { opacity: 80 }); // Only what is sent changes.
      assert.deepEqual((await read()).home, ['You', 17.6]);

      const { league: found } = (await call('POST', '/api/fantasy/league', {})).json();
      assert.deepEqual([found.leagueId, found.mine], ['77', '1']);
      await call('PUT', '/api/fantasy', { league: { leagueId: '77', teamId: '1', name: found.name } });
      const linked = await read();
      assert.deepEqual([linked.home, linked.away, linked.note], [['Aces', 22.25], ['Big Cats', 31.5], null]); // The user's team first, though it plays away.
      const { home: aces } = (await call('GET', '/api/fantasy/scores')).json();
      const picture = await call('GET', aces.logo);
      assert.deepEqual([picture.statusCode, picture.headers['content-type'], pictures], [200, 'image/png', [UPLOAD]]);
      // Totals are ESPN's. During the game, players are scored from live stats with the league's points.
      assert.deepEqual(linked.players.map((p) => p.projected), [20, 20, 20]);
      assert.deepEqual(linked.players.map((p) => [p.id, p.points, p.calc]), [['10', 19, 19], ['11', 19.6, 19.6], ['dst-2', 6, 6]]);
      assert.match(paths.at(-1)!, /^\/seasons\/2026\/segments\/0\/leagues\/77\?.*scoringPeriodId=16$/);

      leagueStatus = 401;
      assert.equal((await call('POST', '/api/fantasy/league', { leagueId: '5' })).statusCode, 400);
      assert.equal((await call('POST', '/api/fantasy/league', {})).json().league, null); // Still signing in.
      assert.equal((await call('PUT', '/api/fantasy', { league: { leagueId: '../5', teamId: '1', name: '' } })).statusCode, 400);

      await call('PUT', '/api/fantasy', { league: null });
      down = true; // The last good answer is kept.
      assert.deepEqual((await read()).home, ['You', 17.6]);

      const bob = await signedIn(app, 'bob');
      assert.deepEqual((await bob('GET', '/api/fantasy')).json().mine, []);
      assert.equal((await call('PUT', '/api/fantasy', { ...settings, mine: [{ ...QB, id: '../x' }] })).statusCode, 400);
      assert.equal((await app.inject({ url: '/api/fantasy/scores' })).statusCode, 401);
    } finally {
      await app.close();
    }
  });
});
