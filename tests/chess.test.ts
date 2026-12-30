import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { choose, Engine } from '../web/src/chess/engine.ts';
import { LEVELS, skillFor } from '../web/src/chess/levels.ts';
import { from, nameOf, Position, to } from '../web/src/chess/rules.ts';

const perft = (p: Position, depth: number): number => p.moves().reduce((n, m) => {
  if (!p.play(m)) return n;
  const more = depth === 1 ? 1 : perft(p, depth - 1);
  p.undo();
  return n + more;
}, 0);
/** Plays moves given as "e2e4", queens for pawns. */
function line(p: Position, text: string) {
  for (const s of text.split(' ')) p.play(p.legal().find((m) => nameOf(from(m)) + nameOf(to(m)) === s)!);
  return p;
}
const write = (fen: string, move: string) => {
  const p = new Position(fen);
  return p.write(p.legal().find((m) => nameOf(from(m)) + nameOf(to(m)) === move)!);
};

describe('chess rules', () => {
  it('finds exactly the legal moves in the usual test positions', () => {
    for (const [fen, depth, count] of [
      [undefined, 4, 197_281], ['r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1', 3, 97_862],
      ['8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1', 4, 43_238], ['rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8', 3, 62_379],
    ] as const) {
      const p = new Position(fen);
      const before = [p.a, p.b, p.board.join()];
      assert.equal(perft(p, depth), count);
      assert.deepEqual([p.a, p.b, p.board.join()], before); // Taking moves back restores everything.
    }
  });

  it('writes moves the way players do', () => {
    assert.equal(write('4k3/8/8/8/8/8/8/R3K2R w KQ - 0 1', 'e1c1'), 'O-O-O');
    assert.equal(write('3rk3/2P5/8/8/8/8/8/4K3 w - - 0 1', 'c7d8'), 'cxd8=Q+');
    assert.equal(write('4k3/8/8/8/8/5N2/8/1N2K3 w - - 0 1', 'b1d2'), 'Nbd2');
    assert.equal(write('6k1/5ppp/8/8/8/8/8/R3K3 w - - 0 1', 'a1a8'), 'Ra8#');
  });

  it('knows how games end', () => {
    assert.deepEqual(line(new Position(), 'f2f3 e7e5 g2g4 d8h4').result(), { winner: -1, by: 'checkmate' });
    assert.equal(new Position('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1').result()?.by, 'stalemate');
    assert.equal(new Position('4k3/8/8/8/8/8/8/4KB2 w - - 0 1').result()?.winner, 0);
    assert.equal(new Position('4k3/8/8/8/8/8/8/4KR2 w - - 100 80').result()?.winner, 0);
    const p = line(new Position(), 'g1f3 g8f6 f3g1 f6g8 g1f3 g8f6');
    assert.equal(p.result(), null);
    assert.match(line(p, 'f3g1 f6g8').result()!.by, /three times/);
  });
});

describe('chess computer', () => {
  it('has the levels, and plays a legal move at each', () => {
    assert.deepEqual([LEVELS.length, LEVELS[1], LEVELS[18], ...LEVELS.slice(19)], [23, 150, 1000, 1250, 1500, 1750, 2000]);
    const engine = new Engine();
    for (const elo of LEVELS) {
      const p = line(new Position(), 'e2e4 e7e5 g1f3 b8c6 f1b5 a7a6 b5a4 g8f6 e1g1');
      assert.ok(p.legal().includes(choose(engine, p, skillFor(elo))), String(elo));
    }
  });

  it('finds mate and wins material at the top level', () => {
    const best = (fen: string) => { const p = new Position(fen); return p.write(new Engine().best(p, 20_000)); };
    assert.equal(best('r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5Q2/PPPP1PPP/RNB1K1NR w KQkq - 0 1'), 'Qxf7#');
    assert.equal(best('6k1/5ppp/8/3q4/8/8/5PPP/3RR1K1 w - - 0 1'), 'Re8#');
    assert.equal(best('4k3/8/8/3q4/8/2N5/8/4K3 w - - 0 1'), 'Nxd5');
  });
});
