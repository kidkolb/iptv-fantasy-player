import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, describe, it } from 'node:test';
import { gzipSync } from 'node:zlib';
import { buildApp } from '../server/app.ts';
import { loadConfig } from '../server/config.ts';
import { statsFor } from '../server/fantasy.ts';
import { allowedPoints, change, pointsFor, type FantasyPlayer, type FantasySettings } from '../shared/fantasy.ts';
import { popupFor } from '../web/src/fantasy.ts';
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

  it('reports big plays and scores, not small gains or corrections', () => {
    const at = (stats: object) => ({ stats, points: pointsFor(stats), game: '' });
    const base = at({ rushYds: 40 });
    assert.equal(change(base, at({ rushYds: 44 }), 5), null);
    assert.deepEqual(change(base, at({ rushYds: 45 }), 5), { text: '5 rushing yards', points: 0.5 });
    assert.deepEqual(change(base, at({ rushYds: 42, rushTd: 1 }), 5), { text: 'Rushing touchdown', points: 6.2 });
    assert.equal(change(base, at({ rushYds: 30 }), 5), null);
  });

  it('puts both sides of one play in a single pop-up with the matchup totals', () => {
    const s: FantasySettings = { mine: [QB], theirs: [WR], popups: true, minYards: 5, delay: 0 };
    const look = (qb: object, wr: object) => ({ refresh: 8, players: {
      10: { stats: qb, points: pointsFor(qb), game: '' }, 11: { stats: wr, points: pointsFor(wr), game: '' },
    } });
    const popup = popupFor(look({ passYds: 100 }, {}), look({ passYds: 120 }, { rec: 1, recYds: 20 }), s);
    assert.deepEqual(popup?.items.map((i) => [i.side, i.text, i.points]), [['mine', '20 passing yards', 0.8], ['theirs', '20 receiving yards', 3]]);
    assert.deepEqual([popup?.before, popup?.after], [{ mine: 4, theirs: 0 }, { mine: 4.8, theirs: 3 }]);
    assert.equal(popupFor(look({}, {}), look({}, {}), s), null);
  });
});

describe('fantasy API', () => {
  let down = false;
  const asked: string[] = [];
  const feed = createServer((req, res) => {
    asked.push(req.url!);
    if (down) return res.writeHead(503).end();
    const body = req.url === '/scoreboard' ? { events: [
      { id: '500', date: '2026-01-01T18:00Z', competitions: [{ status: { type: { state: 'in', shortDetail: '5:00 - 2nd' } }, competitors: [{ team: { id: '1' } }, { team: { id: '2' } }] }] },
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

  it('saves a lineup per user, finds players and scores only the games that matter', async () => {
    const config = loadConfig({ APP_SECRET: 'x'.repeat(40), DATA_DIR: ':memory:', ALLOW_PRIVATE_HOSTS: 'true', ALLOW_REGISTRATION: 'true' });
    const app = await buildApp(config, { logStream: { write() {} }, nflUrl: `http://127.0.0.1:${(feed.address() as AddressInfo).port}` });
    try {
      const call = await signedIn(app);
      const search = async (q: string) => (await call('GET', `/api/fantasy/players?q=${q}`)).json().map((p: FantasyPlayer) => p.id);
      assert.deepEqual(await search('oback'), ['10']);
      assert.deepEqual(await search('ants'), ['dst-1']);
      assert.deepEqual(await search('guard'), []);

      const settings = { mine: [QB], theirs: [WR], popups: true, minYards: 5, delay: 30 };
      assert.equal((await call('PUT', '/api/fantasy', settings)).statusCode, 200);
      assert.deepEqual((await call('GET', '/api/fantasy')).json(), settings);
      const scores = (await call('GET', '/api/fantasy/scores')).json();
      assert.deepEqual([scores.players[10].points, scores.players[11].points, scores.players[10].game, scores.refresh], [17.6, 23.1, '5:00 - 2nd', 8]);
      assert.ok(!asked.includes('/summary?event=501'));

      down = true; // The last good answer is kept.
      assert.equal((await call('GET', '/api/fantasy/scores')).json().players[11].points, 23.1);

      const bob = await signedIn(app, 'bob');
      assert.deepEqual((await bob('GET', '/api/fantasy')).json().mine, []);
      assert.equal((await call('PUT', '/api/fantasy', { ...settings, mine: [{ ...QB, id: '../x' }] })).statusCode, 400);
      assert.equal((await app.inject({ url: '/api/fantasy/scores' })).statusCode, 401);
    } finally {
      await app.close();
    }
  });
});
