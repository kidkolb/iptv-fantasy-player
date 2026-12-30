// The rules of chess. Squares are numbered 0 to 127 with a1 = 0 and a8 = 112: the unused half of each
// row makes "off the board" a single test (square & 0x88).

export const [PAWN, KNIGHT, BISHOP, ROOK, QUEEN, KING] = [1, 2, 3, 4, 5, 6] as const;
export type Side = 1 | -1; // White and black. A piece is its kind times its side.

/** from, to, and the piece a pawn becomes, packed in one number. */
export type Move = number;
export const move = (from: number, to: number, promotion = 0): Move => from | (to << 7) | (promotion << 14);
export const from = (m: Move) => m & 127;
export const to = (m: Move) => (m >> 7) & 127;
export const promotion = (m: Move) => m >> 14;

const STEPS: Record<number, number[]> = {
  [KNIGHT]: [-33, -31, -18, -14, 14, 18, 31, 33], [BISHOP]: [-17, -15, 15, 17], [ROOK]: [-16, -1, 1, 16],
  [QUEEN]: [-17, -16, -15, -1, 1, 15, 16, 17], [KING]: [-17, -16, -15, -1, 1, 15, 16, 17],
};
const LETTERS = '.PNBRQK';
/** Castling rights lost when something moves from or to a square: 1 and 2 white short and long, 4 and 8 black. */
const RIGHTS = new Uint8Array(128).fill(15);
RIGHTS[4] = 12; RIGHTS[7] = 14; RIGHTS[0] = 13; RIGHTS[116] = 3; RIGHTS[119] = 11; RIGHTS[112] = 7;

// Random numbers for hashing positions: fixed, so a run can be repeated.
let seed = 20261230;
const random = () => { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return seed | 0; };
const table = (n: number) => Int32Array.from({ length: n }, random);
const PIECES: [Int32Array, Int32Array] = [table(13 * 128), table(13 * 128)];
const CASTLES: [Int32Array, Int32Array] = [table(16), table(16)];
const PASSANTS: [Int32Array, Int32Array] = [table(128), table(128)];
const BLACK: [number, number] = [random(), random()];

interface Undo { move: Move; captured: number; rights: number; passant: number; clock: number; a: number; b: number }

export const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
export const nameOf = (sq: number) => 'abcdefgh'[sq & 7]! + ((sq >> 4) + 1);
export const squareOf = (name: string) => name.charCodeAt(0) - 97 + (name.charCodeAt(1) - 49) * 16;

export class Position {
  board = new Int8Array(128);
  side: Side = 1;
  rights = 0;
  /** The square behind a pawn that has just moved two, or -1. */
  passant = -1;
  /** Half moves since a capture or pawn move. */
  clock = 0;
  kings = [0, 0]; // White, black.
  a = 0;
  b = 0;
  past: Undo[] = [];

  constructor(fen = START) {
    const [rows, side, rights, passant, clock] = fen.split(' ') as [string, string, string, string, string];
    rows.split('/').forEach((row, i) => {
      let sq = (7 - i) * 16;
      for (const c of row) {
        if (c >= '1' && c <= '8') { sq += Number(c); continue; }
        const kind = LETTERS.indexOf(c.toUpperCase());
        this.#put(sq, c === c.toUpperCase() ? kind : -kind);
        sq++;
      }
    });
    if (side === 'b') { this.side = -1; this.a ^= BLACK[0]; this.b ^= BLACK[1]; }
    this.rights = [...'KQkq'].reduce((n, c, i) => n | (rights.includes(c) ? 1 << i : 0), 0);
    this.a ^= CASTLES[0][this.rights]!; this.b ^= CASTLES[1][this.rights]!;
    if (passant !== '-') this.#setPassant(squareOf(passant));
    this.clock = Number(clock) || 0;
  }

  #put(sq: number, piece: number) {
    this.board[sq] = piece;
    if (piece === KING) this.kings[0] = sq;
    else if (piece === -KING) this.kings[1] = sq;
    const i = (piece + 6) * 128 + sq;
    this.a ^= PIECES[0][i]!; this.b ^= PIECES[1][i]!;
  }

  #take(sq: number) {
    const i = (this.board[sq]! + 6) * 128 + sq;
    this.a ^= PIECES[0][i]!; this.b ^= PIECES[1][i]!;
    this.board[sq] = 0;
  }

  /** Only counts when a pawn could take, so that repeated positions are recognised. */
  #setPassant(sq: number) {
    const pawn = this.side;
    const back = sq - 16 * this.side;
    if (![back - 1, back + 1].some((s) => !(s & 0x88) && this.board[s] === pawn)) return;
    this.passant = sq;
    this.a ^= PASSANTS[0][sq]!; this.b ^= PASSANTS[1][sq]!;
  }

  attacked(sq: number, by: Side): boolean {
    const { board } = this;
    for (const d of [15, 17]) {
      const s = sq - d * by;
      if (!(s & 0x88) && board[s] === by) return true;
    }
    for (const d of STEPS[KNIGHT]!) if (!((sq + d) & 0x88) && board[sq + d] === KNIGHT * by) return true;
    for (const d of STEPS[QUEEN]!) {
      let s = sq + d;
      if (!(s & 0x88) && board[s] === KING * by) return true;
      while (!(s & 0x88) && board[s] === 0) s += d;
      if (s & 0x88) continue;
      const p = board[s]! * by;
      if (p === QUEEN || p === (d === 1 || d === -1 || d === 16 || d === -16 ? ROOK : BISHOP)) return true;
    }
    return false;
  }

  get inCheck() { return this.attacked(this.kings[this.side === 1 ? 0 : 1]!, -this.side as Side); }

  /** Moves that follow how pieces move but may leave the king in check; `play` refuses those. */
  moves(capturesOnly = false): Move[] {
    const { board, side } = this;
    const out: Move[] = [];
    const pawn = (f: number, t: number) => {
      if ((t >> 4) === (side === 1 ? 7 : 0)) {
        out.push(move(f, t, QUEEN));
        if (!capturesOnly) out.push(move(f, t, KNIGHT), move(f, t, ROOK), move(f, t, BISHOP));
      } else out.push(move(f, t));
    };
    for (let f = 0; f < 120; f++) {
      if (f & 0x88) { f += 7; continue; }
      const kind = board[f]! * side;
      if (kind <= 0) continue;
      if (kind === PAWN) {
        const one = f + 16 * side;
        if (board[one] === 0) {
          if (!capturesOnly || (one >> 4) === (side === 1 ? 7 : 0)) pawn(f, one);
          if (!capturesOnly && (f >> 4) === (side === 1 ? 1 : 6) && board[one + 16 * side] === 0) out.push(move(f, one + 16 * side));
        }
        for (const t of [one - 1, one + 1]) if (!(t & 0x88) && (board[t]! * side < 0 || t === this.passant)) pawn(f, t);
        continue;
      }
      for (const d of STEPS[kind]!) {
        for (let t = f + d; !(t & 0x88); t += d) {
          const there = board[t]! * side;
          if (there < 0 || (there === 0 && !capturesOnly)) out.push(move(f, t));
          if (there !== 0 || kind === KNIGHT || kind === KING) break;
        }
      }
      if (kind === KING && !capturesOnly) {
        const enemy = -side as Side;
        const [short, long] = side === 1 ? [1, 2] : [4, 8];
        if (this.rights & short && !board[f + 1] && !board[f + 2] && !this.attacked(f, enemy) && !this.attacked(f + 1, enemy)) out.push(move(f, f + 2));
        if (this.rights & long && !board[f - 1] && !board[f - 2] && !board[f - 3] && !this.attacked(f, enemy) && !this.attacked(f - 1, enemy)) out.push(move(f, f - 2));
      }
    }
    return out;
  }

  /** Makes a move. False, with nothing changed, when it leaves the own king in check. */
  play(m: Move): boolean {
    const { side } = this;
    const [f, t] = [from(m), to(m)];
    const piece = this.board[f]!;
    const kind = piece * side;
    const victim = kind === PAWN && t === this.passant ? t - 16 * side : t;
    const captured = this.board[victim]!;
    this.past.push({ move: m, captured, rights: this.rights, passant: this.passant, clock: this.clock, a: this.a, b: this.b });
    if (captured) this.#take(victim);
    this.#take(f);
    this.#put(t, promotion(m) ? promotion(m) * side : piece);
    if (kind === KING && Math.abs(t - f) === 2) {
      const [rook, beside] = t > f ? [f + 3, f + 1] : [f - 4, f - 1];
      this.#take(rook);
      this.#put(beside, ROOK * side);
    }
    if (this.passant >= 0) { this.a ^= PASSANTS[0][this.passant]!; this.b ^= PASSANTS[1][this.passant]!; }
    this.passant = -1;
    this.a ^= CASTLES[0][this.rights]!; this.b ^= CASTLES[1][this.rights]!;
    this.rights &= RIGHTS[f]! & RIGHTS[t]!;
    this.a ^= CASTLES[0][this.rights]!; this.b ^= CASTLES[1][this.rights]!;
    this.clock = captured || kind === PAWN ? 0 : this.clock + 1;
    this.side = -side as Side;
    this.a ^= BLACK[0]; this.b ^= BLACK[1];
    if (kind === PAWN && Math.abs(t - f) === 32) this.#setPassant((f + t) / 2);
    if (this.attacked(this.kings[side === 1 ? 0 : 1]!, this.side)) {
      this.undo();
      return false;
    }
    return true;
  }

  undo() {
    const u = this.past.pop()!;
    const side = -this.side as Side;
    const [f, t] = [from(u.move), to(u.move)];
    const piece = promotion(u.move) ? PAWN * side : this.board[t]!;
    this.board[t] = 0;
    this.board[f] = piece;
    const kind = piece * side;
    if (kind === KING) {
      this.kings[side === 1 ? 0 : 1] = f;
      if (Math.abs(t - f) === 2) {
        const [rook, beside] = t > f ? [f + 3, f + 1] : [f - 4, f - 1];
        this.board[rook] = this.board[beside]!;
        this.board[beside] = 0;
      }
    }
    if (u.captured) this.board[kind === PAWN && t === u.passant ? t - 16 * side : t] = u.captured;
    this.side = side;
    this.rights = u.rights; this.passant = u.passant; this.clock = u.clock; this.a = u.a; this.b = u.b;
  }

  /** Gives the turn to the other side, for the computer's search. Undone with `unpass`. */
  pass() {
    this.past.push({ move: 0, captured: 0, rights: this.rights, passant: this.passant, clock: this.clock, a: this.a, b: this.b });
    if (this.passant >= 0) { this.a ^= PASSANTS[0][this.passant]!; this.b ^= PASSANTS[1][this.passant]!; }
    this.passant = -1;
    this.clock = 0;
    this.side = -this.side as Side;
    this.a ^= BLACK[0]; this.b ^= BLACK[1];
  }

  unpass() {
    const u = this.past.pop()!;
    this.side = -this.side as Side;
    this.passant = u.passant; this.clock = u.clock; this.a = u.a; this.b = u.b;
  }

  legal(): Move[] {
    return this.moves().filter((m) => this.play(m) && (this.undo(), true));
  }

  /** How often this position has been on the board before. */
  repeats(): number {
    let n = 0;
    for (let i = this.past.length - 2; i >= 0 && i >= this.past.length - this.clock; i -= 2) {
      if (this.past[i]!.a === this.a && this.past[i]!.b === this.b) n++;
    }
    return n;
  }

  /** Neither side has enough left to give mate. */
  get bare(): boolean {
    let minor = 0;
    const bishops = [0, 0];
    for (let sq = 0; sq < 120; sq++) {
      if (sq & 0x88) { sq += 7; continue; }
      const kind = Math.abs(this.board[sq]!);
      if (kind === 0 || kind === KING) continue;
      if (kind !== KNIGHT && kind !== BISHOP) return false;
      minor++;
      if (kind === BISHOP) bishops[((sq >> 4) + sq) & 1]!++;
    }
    return minor <= 1 || bishops.includes(minor); // All bishops on one colour.
  }

  /** The end of the game, if this is it. */
  result(): { winner: Side | 0; by: string } | null {
    if (this.legal().length === 0) return this.inCheck ? { winner: -this.side as Side, by: 'checkmate' } : { winner: 0, by: 'stalemate' };
    if (this.bare) return { winner: 0, by: 'too few pieces left' };
    if (this.clock >= 100) return { winner: 0, by: 'fifty moves without a capture or pawn move' };
    if (this.repeats() >= 2) return { winner: 0, by: 'the same position three times' };
    return null;
  }

  /** A legal move as players write it, such as "Nbd2" or "exd8=Q#". */
  write(m: Move): string {
    const [f, t] = [from(m), to(m)];
    const kind = Math.abs(this.board[f]!);
    let s: string;
    if (kind === KING && Math.abs(t - f) === 2) s = t > f ? 'O-O' : 'O-O-O';
    else {
      const takes = this.board[t] !== 0 || (kind === PAWN && t === this.passant);
      let who = kind === PAWN ? (takes ? nameOf(f)[0]! : '') : LETTERS[kind]!;
      if (kind !== PAWN) {
        const others = this.legal().filter((o) => to(o) === t && from(o) !== f && this.board[from(o)] === this.board[f]).map(from);
        if (others.length) {
          const file = others.every((o) => (o & 7) !== (f & 7));
          const rank = others.every((o) => (o >> 4) !== (f >> 4));
          who += file ? nameOf(f)[0] : rank ? nameOf(f)[1] : nameOf(f);
        }
      }
      s = who + (takes ? 'x' : '') + nameOf(t) + (promotion(m) ? `=${LETTERS[promotion(m)]}` : '');
    }
    this.play(m);
    if (this.inCheck) s += this.legal().length ? '+' : '#';
    this.undo();
    return s;
  }
}
