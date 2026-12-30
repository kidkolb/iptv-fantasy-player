// The computer player: a normal alpha-beta search that is made to look less far, misjudge and slip
// up at the lower levels.
import { BISHOP, from, KING, KNIGHT, PAWN, Position, promotion, QUEEN, ROOK, to, type Move } from './rules.ts';

const VALUE = [0, 100, 320, 330, 500, 900, 0];
const MATE = 30_000;

// What a piece gains from its square, seen from white with rank 8 first, in hundredths of a pawn.
const PLACES: Record<number, number[]> = {
  [PAWN]: [0, 0, 0, 0, 0, 0, 0, 0, 50, 50, 50, 50, 50, 50, 50, 50, 10, 10, 20, 30, 30, 20, 10, 10, 5, 5, 10, 25, 25, 10, 5, 5,
    0, 0, 0, 20, 20, 0, 0, 0, 5, -5, -10, 0, 0, -10, -5, 5, 5, 10, 10, -20, -20, 10, 10, 5, 0, 0, 0, 0, 0, 0, 0, 0],
  [KNIGHT]: [-50, -40, -30, -30, -30, -30, -40, -50, -40, -20, 0, 0, 0, 0, -20, -40, -30, 0, 10, 15, 15, 10, 0, -30, -30, 5, 15, 20, 20, 15, 5, -30,
    -30, 0, 15, 20, 20, 15, 0, -30, -30, 5, 10, 15, 15, 10, 5, -30, -40, -20, 0, 5, 5, 0, -20, -40, -50, -40, -30, -30, -30, -30, -40, -50],
  [BISHOP]: [-20, -10, -10, -10, -10, -10, -10, -20, -10, 0, 0, 0, 0, 0, 0, -10, -10, 0, 5, 10, 10, 5, 0, -10, -10, 5, 5, 10, 10, 5, 5, -10,
    -10, 0, 10, 10, 10, 10, 0, -10, -10, 10, 10, 10, 10, 10, 10, -10, -10, 5, 0, 0, 0, 0, 5, -10, -20, -10, -10, -10, -10, -10, -10, -20],
  [ROOK]: [0, 0, 0, 0, 0, 0, 0, 0, 5, 10, 10, 10, 10, 10, 10, 5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5,
    -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, 0, 0, 0, 5, 5, 0, 0, 0],
  [QUEEN]: [-20, -10, -10, -5, -5, -10, -10, -20, -10, 0, 0, 0, 0, 0, 0, -10, -10, 0, 5, 5, 5, 5, 0, -10, -5, 0, 5, 5, 5, 5, 0, -5,
    0, 0, 5, 5, 5, 5, 0, -5, -10, 5, 5, 5, 5, 5, 0, -10, -10, 0, 5, 0, 0, 0, 0, -10, -20, -10, -10, -5, -5, -10, -10, -20],
  [KING]: [-30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30,
    -20, -30, -30, -40, -40, -30, -30, -20, -10, -20, -20, -20, -20, -20, -20, -10, 20, 20, 0, 0, 0, 0, 20, 20, 20, 30, 10, 0, 0, 10, 30, 20],
};
const KING_LATE = [-50, -40, -30, -20, -20, -30, -40, -50, -30, -20, -10, 0, 0, -10, -20, -30, -30, -10, 20, 30, 30, 20, -10, -30, -30, -10, 30, 40, 40, 30, -10, -30,
  -30, -10, 30, 40, 40, 30, -10, -30, -30, -10, 20, 30, 30, 20, -10, -30, -30, -30, 0, 0, 0, 0, -30, -30, -50, -30, -30, -30, -30, -30, -30, -50];
/** By side (0 white, 1 black), kind and square. Kind 7 is the king late in the game. */
const PLACED = [1, -1].map((side) => Array.from({ length: 8 }, (_, kind) => {
  const out = new Int16Array(128);
  for (let sq = 0; sq < 128; sq++) {
    if (sq & 0x88 || kind === 0) continue;
    const row = side === 1 ? 7 - (sq >> 4) : sq >> 4;
    out[sq] = (kind === 7 ? KING_LATE : PLACES[kind]!)[row * 8 + (sq & 7)]! + (kind === 7 ? 0 : VALUE[kind]!);
  }
  return out;
}));
const PASSED = [0, 5, 10, 20, 40, 70, 120, 0];

/** How good the position is for the side to move. */
export function evaluate(p: Position): number {
  const { board } = p;
  let score = 0;
  let material = 0; // Without pawns, to tell how late in the game it is.
  const bishops = [0, 0];
  // For each file, with one spare at both ends: how many pawns, and the one furthest back.
  const pawns = [new Int8Array(10), new Int8Array(10)];
  const back = [new Int8Array(10).fill(8), new Int8Array(10).fill(8)];
  for (let sq = 0; sq < 120; sq++) {
    if (sq & 0x88) { sq += 7; continue; }
    const piece = board[sq]!;
    if (piece === 0) continue;
    const s = piece > 0 ? 0 : 1;
    const kind = s === 0 ? piece : -piece;
    if (kind === PAWN) {
      const file = (sq & 7) + 1;
      const rank = s === 0 ? sq >> 4 : 7 - (sq >> 4);
      pawns[s]![file]!++;
      if (rank < back[s]![file]!) back[s]![file] = rank;
    } else if (kind !== KING) material += VALUE[kind]!;
    if (kind === BISHOP) bishops[s]!++;
    if (kind !== KING) score += s === 0 ? PLACED[0]![kind]![sq]! : -PLACED[1]![kind]![sq]!;
  }
  if (bishops[0]! > 1) score += 30;
  if (bishops[1]! > 1) score -= 30;
  const early = Math.min(1, material / 5000);
  for (let sq = 0; sq < 120; sq++) {
    if (sq & 0x88) { sq += 7; continue; }
    const piece = board[sq]!;
    if (piece === 0) continue;
    const s = piece > 0 ? 0 : 1;
    const kind = s === 0 ? piece : -piece;
    const file = (sq & 7) + 1;
    let bonus = 0;
    if (kind === PAWN) {
      const rank = s === 0 ? sq >> 4 : 7 - (sq >> 4);
      const other = back[1 - s]!;
      if (other[file - 1]! >= 7 - rank && other[file]! >= 7 - rank && other[file + 1]! >= 7 - rank) bonus += PASSED[rank]! * (1.3 - early * 0.8);
      if (pawns[s]![file - 1] === 0 && pawns[s]![file + 1] === 0) bonus -= 12;
      if (pawns[s]![file]! > 1) bonus -= 8;
    } else if (kind === ROOK) {
      if (pawns[s]![file] === 0) bonus += pawns[1 - s]![file] === 0 ? 20 : 10;
    } else if (kind === BISHOP || kind === KNIGHT || kind === QUEEN) {
      if (kind !== KNIGHT) {
        for (const d of kind === BISHOP ? [15, 17, -15, -17] : [1, 16, -1, -16]) {
          for (let t = sq + d; !(t & 0x88) && board[t] === 0; t += d) bonus += kind === BISHOP ? 4 : 1;
        }
      }
    } else if (kind === KING) {
      bonus += PLACED[s]![KING]![sq]! * early + PLACED[s]![7]![sq]! * (1 - early);
      for (let i = file - 1; i <= file + 1; i++) if (i > 0 && i < 9 && pawns[s]![i] === 0) bonus -= 14 * early;
    }
    score += s === 0 ? bonus : -bonus;
  }
  return Math.round(p.side * score) + 8;
}

const SIZE = 1 << 18;
const SLOT = SIZE - 1;

export class Engine {
  #keys = new Int32Array(SIZE);
  #moves = new Int32Array(SIZE);
  #scores = new Int16Array(SIZE);
  #kinds = new Uint8Array(SIZE); // Depth times 4, plus 1 exact, 2 at least, 3 at most.
  #killers = new Int32Array(256);
  #history = new Int32Array(2 << 14);
  nodes = 0;
  #limit = Infinity;
  #p = new Position();

  #order(moves: Move[], best: Move, ply: number): Move[] {
    const { board, side } = this.#p;
    const rank = (m: Move) => {
      if (m === best) return 1e9;
      const victim = Math.abs(board[to(m)]!);
      if (victim || promotion(m)) return 1e8 + victim * 1000 + promotion(m) * 900 - Math.abs(board[from(m)]!);
      if (m === this.#killers[ply * 2] || m === this.#killers[ply * 2 + 1]) return 1e7;
      return this.#history[(side === 1 ? 0 : 1 << 14) | (m & 0x3fff)]!;
    };
    const ranks = new Map(moves.map((m) => [m, rank(m)]));
    return moves.sort((x, y) => ranks.get(y)! - ranks.get(x)!);
  }

  /** Follows captures to their end, so that nothing is judged in the middle of an exchange. */
  #quiet(alpha: number, beta: number, ply: number): number {
    const p = this.#p;
    this.nodes++;
    const now = evaluate(p);
    if (now >= beta || ply > 100) return now;
    let best = now;
    if (best > alpha) alpha = best;
    for (const m of this.#order(p.moves(true), 0, 0)) {
      if (now + VALUE[Math.abs(p.board[to(m)]!)]! + (promotion(m) ? 800 : 0) + 200 < alpha) continue;
      if (!p.play(m)) continue;
      const score = -this.#quiet(-beta, -alpha, ply + 1);
      p.undo();
      if (score > best) best = score;
      if (score > alpha) alpha = score;
      if (alpha >= beta) break;
    }
    return best;
  }

  #search(depth: number, alpha: number, beta: number, ply: number, passed: boolean): number {
    const p = this.#p;
    if (p.clock >= 100 || p.repeats() > 0 || p.bare) return 0;
    const check = p.inCheck;
    if (check) depth++;
    if (depth <= 0) return this.#quiet(alpha, beta, ply);
    if (this.nodes >= this.#limit || ply > 100) return evaluate(p);
    this.nodes++;

    const slot = p.a & SLOT;
    let known = 0;
    if (this.#keys[slot] === p.b) {
      known = this.#moves[slot]!;
      const kind = this.#kinds[slot]! & 3;
      let score = this.#scores[slot]!;
      if (score > MATE - 500) score -= ply; else if (score < 500 - MATE) score += ply;
      if ((this.#kinds[slot]! >> 2) >= depth && (kind === 1 || (kind === 2 && score >= beta) || (kind === 3 && score <= alpha))) return score;
    }

    const narrow = beta - alpha === 1;
    if (!check && narrow && !passed && depth >= 3 && this.#pieces() && evaluate(p) >= beta) {
      p.pass();
      const score = -this.#search(depth - 3, -beta, 1 - beta, ply + 1, true);
      p.unpass();
      if (score >= beta) return score > MATE - 500 ? beta : score;
    }

    let best = -MATE * 2;
    let bestMove = 0;
    let played = 0;
    const start = alpha;
    for (const m of this.#order(p.moves(), known, ply)) {
      const loud = p.board[to(m)] !== 0 || promotion(m) !== 0;
      if (!p.play(m)) continue;
      played++;
      let score: number;
      if (played === 1) score = -this.#search(depth - 1, -beta, -alpha, ply + 1, false);
      else {
        const less = !loud && !check && depth >= 3 && played > 4 && !p.inCheck ? (played > 12 && depth > 4 ? 2 : 1) : 0;
        score = -this.#search(depth - 1 - less, -alpha - 1, -alpha, ply + 1, false);
        if (score > alpha && (less || score < beta)) score = -this.#search(depth - 1, -beta, -alpha, ply + 1, false);
      }
      p.undo();
      if (score > best) { best = score; bestMove = m; }
      if (score > alpha) alpha = score;
      if (alpha >= beta) {
        if (!loud) {
          if (this.#killers[ply * 2] !== m) { this.#killers[ply * 2 + 1] = this.#killers[ply * 2]!; this.#killers[ply * 2] = m; }
          this.#history[(p.side === 1 ? 0 : 1 << 14) | (m & 0x3fff)]! += depth * depth;
        }
        break;
      }
    }
    if (played === 0) return check ? ply - MATE : 0;
    if (this.nodes < this.#limit) {
      this.#keys[slot] = p.b;
      this.#moves[slot] = bestMove;
      this.#scores[slot] = best > MATE - 500 ? best + ply : best < 500 - MATE ? best - ply : best;
      this.#kinds[slot] = (Math.min(depth, 60) << 2) | (best >= beta ? 2 : best > start ? 1 : 3);
    }
    return best;
  }

  #pieces() {
    const { board, side } = this.#p;
    for (let sq = 0; sq < 120; sq++) if (!(sq & 0x88) && board[sq]! * side > PAWN && board[sq]! * side < KING) return true;
    return false;
  }

  /** The best move found within so many positions looked at. */
  best(p: Position, nodes: number): Move {
    this.#start(p, nodes);
    let moves = this.#order(p.legal(), 0, 0);
    for (let depth = 1; depth < 40 && moves.length > 1; depth++) {
      let alpha = -MATE * 2;
      let found = 0;
      for (const m of moves) {
        p.play(m);
        let score = found ? -this.#search(depth - 1, -alpha - 1, -alpha, 1, false) : Infinity;
        if (score > alpha) score = -this.#search(depth - 1, -MATE * 2, -alpha, 1, false);
        p.undo();
        if (this.nodes >= this.#limit) break; // Unfinished, so not to be trusted.
        if (score > alpha) { alpha = score; found = m; }
      }
      if (found) moves = [found, ...moves.filter((m) => m !== found)];
      if (this.nodes >= this.#limit || Math.abs(alpha) > MATE - 200) break;
    }
    return moves[0]!;
  }

  /** What each move is worth, looking this many moves ahead. */
  rate(p: Position, depth: number): { move: Move; score: number }[] {
    this.#start(p, Infinity);
    return p.legal().map((m) => {
      p.play(m);
      const score = -this.#search(depth - 1, -MATE * 2, MATE * 2, 1, false);
      p.undo();
      return { move: m, score };
    });
  }

  #start(p: Position, nodes: number) {
    this.#p = p;
    this.nodes = 0;
    this.#limit = nodes;
    this.#killers.fill(0);
    this.#history.fill(0);
    this.#keys.fill(0);
  }
}

export interface Skill {
  /** Positions to look at, for full-strength play. */
  nodes?: number;
  /** Moves to look ahead when every move is rated and then misjudged. */
  depth?: number;
  /** How far off the ratings are, in hundredths of a pawn. */
  error?: number;
  /** How often it moves without thinking. */
  slip?: number;
}

/** A random number around zero that is seldom far from it. */
const wobble = (random: () => number) => Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random());

export function choose(engine: Engine, p: Position, skill: Skill, random = Math.random): Move {
  const { nodes, depth = 1, error = 0, slip = 0 } = skill;
  if (random() < slip) {
    const any = p.legal();
    return any[Math.floor(random() * any.length)]!;
  }
  if (nodes && p.past.length < 8) {
    // Openings vary: any move nearly as good as the best will do.
    const rated = engine.rate(p, 3);
    const top = Math.max(...rated.map((r) => r.score));
    const good = rated.filter((r) => r.score >= top - 25);
    return good[Math.floor(random() * good.length)]!.move;
  }
  if (nodes) return engine.best(p, nodes);
  return engine.rate(p, depth).map(({ move: m, score }) => ({ m, s: score + wobble(random) * error }))
    .reduce((x, y) => (y.s > x.s ? y : x)).m;
}
