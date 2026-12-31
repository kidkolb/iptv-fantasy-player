import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, describe, it } from 'node:test';
import { startMockProvider } from '../dev/mock-provider.ts';
import { buildApp } from '../server/app.ts';
import { loadConfig } from '../server/config.ts';
import { gamesOf } from '../server/fantasy.ts';
import { busyWith, guideScore, nameScore, SURE } from '../server/games.ts';
import { pickGames, heading, ordinal, projectedTotal, winOdds, type FantasySide, type Game, type ScoredPlayer } from '../shared/fantasy.ts';
import { due } from '../web/src/fantasy.ts';

const team = (id: string, abbr: string, place: string, name: string) => ({ id, abbr, place, name, score: 0 });
const game = (id: string, a: Game['teams'][0], b: Game['teams'][1], networks: string[], more: Partial<Game> = {}): Game =>
  ({ id, state: 'in', label: '', start: 1_000_000_000_000, teams: [a, b], networks, redZone: null, play: null, ...more });
const TB = game('1', team('27', 'TB', 'Tampa Bay', 'Buccaneers'), team('1', 'ATL', 'Atlanta', 'Falcons'), ['CBS']);
const NE = game('2', team('17', 'NE', 'New England', 'Patriots'), team('20', 'NYJ', 'New York', 'Jets'), ['CBS']);
const SF = game('3', team('25', 'SF', 'San Francisco', '49ers'), team('12', 'KC', 'Kansas City', 'Chiefs'), ['ESPN', 'ABC'], { start: 1_000_100_000_000 });
const WSH = game('4', team('28', 'WSH', 'Washington', 'Commanders'), team('16', 'MIN', 'Minnesota', 'Vikings'), ['Prime Video']);
const all = [TB, NE, SF, WSH];

describe('finding the channel with a game', () => {
  const score = (name: string, g: Game, group = '') => nameScore({ name, group, favorite: false, hidden: false }, g, busyWith(g, all));

  it('is sure of channels that name the game, the team or its city’s station', () => {
    for (const [name, g] of [
      ['NFL 03: Tampa Bay Buccaneers @ Atlanta Falcons', TB], ['NFL | TB vs. ATL', TB], ['FALCONS v BUCCANEERS HD', TB], ['WAS @ MIN (Thu 8:15)', WSH],
      ['NFL: Atlanta Falcons', TB], ['US| CBS 46 ATLANTA', TB], ['USA: ESPN FHD', SF], ['Prime Video 1', WSH], ['CBS Boston WBZ', NE],
    ] as const) assert.ok(score(name, g) >= SURE, `${name}: ${score(name, g)}`);
  });

  it('is not sure of, or drops, anything else', () => {
    for (const [name, g] of [
      ['CBS Denver', TB], ['US: CBS', TB], ['REPLAY: Buccaneers at Falcons', TB], ['ESPN 2', SF], ['ESPN News', SF], ['Fox News', TB], ['NHL: Jets vs Panthers', NE],
      ['No Limit TV', TB], ['New York Giants', NE], ['Atlanta News', TB], ['KC Royals', SF],
    ] as const) assert.ok(score(name, g) < SURE, `${name}: ${score(name, g)}`);
    assert.equal(score('NHL: Jets vs Panthers', NE), 0);
    assert.equal(score('CBS Sports Network', TB), 0);
  });

  it('trusts the guide over the name', () => {
    const on = (title: string) => [{ id: '1', title, description: '', start: TB.start - 1, end: TB.start + 9e6 }];
    assert.ok(guideScore(40, on('NFL Football: Buccaneers at Falcons'), TB, all, TB.start) >= SURE);
    assert.ok(guideScore(76, on('Patriots at Jets'), TB, all, TB.start) < SURE);
    assert.equal(guideScore(76, on('NFL on CBS'), TB, all, TB.start), 76);
  });
});

const p = (id: string, teamId: string, left = 1, projected: number | null = null) =>
  ({ id, name: id, pos: 'WR', team: '', teamId, slot: 'WR', points: 0, calc: 0, stats: {}, game: '', left, projected }) as ScoredPlayer;
const side = (mine: boolean, total: number, players: ScoredPlayer[]): FantasySide => ({ name: '', logo: null, mine, total, players });

it('works out the chance to win from the score and what is left to play', () => {
  assert.equal(winOdds(side(true, 90, []), side(false, 80, [])), 1);
  assert.equal(winOdds(side(true, 0, [p('a', '1')]), side(false, 0, [p('b', '1')])), 0.5);
  const early = winOdds(side(true, 10, [p('a', '1', 0.9)]), side(false, 0, [p('b', '1', 0.9)]));
  const late = winOdds(side(true, 10, [p('a', '1', 0.1)]), side(false, 0, [p('b', '1', 0.1)]));
  assert.ok(early > 0.5 && early < late && late <= 0.99, `${early} ${late}`);
  assert.ok(winOdds(side(true, 0, [p('a', '1', 1, 25)]), side(false, 0, [p('b', '1', 1, 5)])) > 0.9);
});

it('projects where a player and a team are heading', () => {
  const half = { ...p('a', '1', 0.5, 20), points: 12 };
  assert.equal(heading(half), 22);
  assert.equal(heading(p('b', '1')), null);
  assert.equal(projectedTotal(side(true, 30, [half, p('c', '1', 0, 15), p('d', '1', 1, 0)])), 40); // One is done, one is out.
  assert.equal(projectedTotal(side(true, 30, [half, p('b', '1')])), 53); // Without a projection: a usual week.
  assert.equal(projectedTotal(side(true, 30, [p('b', '1')])), null);
  assert.deepEqual([1, 2, 3, 4, 11, 12, 13, 21, 22, 23, 30, 32].map(ordinal), ['1st', '2nd', '3rd', '4th', '11th', '12th', '13th', '21st', '22nd', '23rd', '30th', '32nd']);
});

it('picks the games with the most players and keeps them until they end', () => {
  const scores = { home: side(true, 0, [p('a', '20'), p('b', '17'), p('c', '1')]), away: side(false, 0, [p('d', '25'), p('e', '20')]), games: all };
  assert.deepEqual(pickGames(scores, 2).map((g) => g.id), ['2', '1']);
  assert.deepEqual(pickGames(scores, 4).map((g) => g.id), ['2', '1', '3', '4']);
  assert.deepEqual(pickGames(scores, 2, ['3', '1']).map((g) => g.id), ['3', '1']);
  const over = { ...scores, games: all.map((g) => (g.id === '3' ? { ...g, state: 'post' as const } : g)) };
  assert.deepEqual(pickGames(over, 2, ['3', '1']).map((g) => g.id), ['1', '2']);
});

it('holds scores back by the delay and by what the stream is behind', () => {
  const waiting = [{ at: 0 }, { at: 5_000 }, { at: 10_000 }];
  assert.deepEqual(due(waiting, 30_000, 20, 0), [waiting, []]);
  assert.deepEqual(due(waiting, 30_000, 20, 5), [waiting.slice(0, 2), waiting.slice(2)]);
  assert.deepEqual(due(waiting, 30_000, 20, 60), [[], waiting]); // Paused for a minute.
});

const event = (situation: object | null, state = 'in') => ({ events: [{
  id: '1', date: new Date().toISOString(), competitions: [{
    status: { type: { state, shortDetail: '10:00 - 3rd' }, period: 3, clock: 600 }, situation, broadcasts: [{ names: ['CBS'] }],
    competitors: [{ homeAway: 'home', score: '7', team: { id: '1', abbreviation: 'ATL', location: 'Atlanta', name: 'Falcons' } },
      { homeAway: 'away', score: '14', team: { id: '27', abbreviation: 'TB', location: 'Tampa Bay', name: 'Buccaneers' } }],
  }],
}] });

it('reads the red zone only while the offense is on the field', () => {
  const s = { isRedZone: true, down: 1, possession: '27', downDistanceText: '1st & 10 at ATL 19', lastPlay: { id: '9', text: ' Pass ' } };
  const [g] = gamesOf(event(s));
  assert.deepEqual([g!.redZone, g!.play, g!.teams.map((t) => t.score)], [{ teamId: '27', text: '1st & 10 at ATL 19' }, { id: '9', text: 'Pass' }, [14, 7]]);
  assert.equal(gamesOf(event({ ...s, down: -1 }))[0]!.redZone, null); // A kickoff after the score.
  assert.equal(gamesOf(event(s, 'post'))[0]!.redZone, null);
  assert.deepEqual(gamesOf({}), []);
});

describe('games API', () => {
  const feed = createServer((_req, res) => { res.end(JSON.stringify(event(null))); }).listen(0, '127.0.0.1');
  after(() => { feed.closeAllConnections(); feed.close(); });

  it('offers the channels with a game, in the desktop app only', async () => {
    const mock = await startMockProvider(0, { channels: ['US: CBS Denver', 'US: CBS 5'], guide: { 9002: 'NFL: Buccaneers at Falcons' } });
    const config = loadConfig({ APP_SECRET: 'x'.repeat(40), DATA_DIR: ':memory:', ALLOW_PRIVATE_HOSTS: 'true' });
    const nflUrl = `http://127.0.0.1:${(feed.address() as AddressInfo).port}`;
    for (const desktop of [true, false]) {
      const app = await buildApp(config, { desktop, nflUrl, logStream: { write() {} } });
      let cookie = '';
      if (desktop) { const s = app.localSession(); cookie = `${s.name}=${s.value}`; }
      const headers = { cookie, 'x-requested-with': 'iptv-player' };
      if (desktop) {
        const added = await app.inject({ method: 'POST', url: '/api/accounts', headers, payload: { name: 'A', serverUrl: mock.url, username: 'demo', password: 'demo-pass', authorised: true } });
        const base = `/api/accounts/${added.json().id}/games`;
        const found = (await app.inject({ url: `${base}/1`, headers })).json();
        assert.deepEqual(found.map((f: any) => [f.channel.name, f.sure])[0], ['US: CBS 5', true]);
        assert.equal((await app.inject({ url: `${base}/999`, headers })).statusCode, 404);
        assert.equal((await app.inject({ url: `${base}/1` })).statusCode, 401);
      } else assert.equal((await app.inject({ url: '/api/accounts/x/games/1', headers })).statusCode, 404);
      await app.close();
    }
    mock.server.closeAllConnections();
    mock.server.close();
  });
});
