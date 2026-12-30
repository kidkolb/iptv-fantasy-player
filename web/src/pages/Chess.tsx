import { useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react';
import { LEVELS } from '../chess/levels.ts';
import { BISHOP, from, KING, KNIGHT, move, nameOf, PAWN, Position, QUEEN, ROOK, to, type Move, type Side } from '../chess/rules.ts';
import { ChessPiece } from '../components/ChessPiece.tsx';
import { TV } from '../tv/mode.ts';

const NAMES = ['', 'pawn', 'knight', 'bishop', 'rook', 'queen', 'king'];
const WORTH = [0, 1, 3, 3, 5, 9, 0];
const say = (piece: number) => `${piece > 0 ? 'white' : 'black'} ${NAMES[Math.abs(piece)]}`;

interface Game { moves: Move[]; me: Side; elo: number; resigned: boolean }
const KEY = 'chess';
const NEW: Game = { moves: [], me: 1, elo: 400, resigned: false };
/** A game left halfway is still there next time. */
function load(): Game {
  try {
    const g = { ...NEW, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Game> };
    replay(g.moves);
    return LEVELS.includes(g.elo) ? g : NEW;
  } catch {
    return NEW;
  }
}
function replay(moves: Move[]) {
  const p = new Position();
  const written: string[] = [];
  for (const m of moves) {
    if (!p.legal().includes(m)) throw new Error('not a legal move');
    written.push(p.write(m));
    p.play(m);
  }
  return { p, written };
}

/** Asks the computer for its move whenever it is its turn. */
function useComputer(game: Game, thinking: boolean, answer: (m: Move) => void) {
  const worker = useRef<Worker>(null);
  const id = useRef(0);
  const latest = useRef(answer);
  latest.current = answer;
  useEffect(() => {
    if (!thinking) return;
    worker.current ??= new Worker(new URL('../chess/worker.ts', import.meta.url), { type: 'module' });
    const mine = ++id.current;
    const began = Date.now();
    let wait: ReturnType<typeof setTimeout>;
    worker.current.onmessage = ({ data }: MessageEvent<{ id: number; move: Move }>) => {
      if (data.id !== mine) return;
      wait = setTimeout(() => latest.current(data.move), Math.max(0, 450 - (Date.now() - began))); // Not before the eye has followed the last move.
    };
    worker.current.postMessage({ moves: game.moves, elo: game.elo, id: mine });
    return () => { id.current++; clearTimeout(wait); };
  }, [thinking, game.moves, game.elo]);
  useEffect(() => () => { worker.current?.terminate(); worker.current = null; }, []);
}

export function Chess() {
  const [game, setGame] = useState(load);
  const [picked, setPicked] = useState<number | null>(null);
  const [promoting, setPromoting] = useState<[from: number, to: number] | null>(null);
  const [color, setColor] = useState<'white' | 'black' | 'random'>('white');
  const { p, written } = useMemo(() => replay(game.moves), [game.moves]);
  const legal = useMemo(() => p.legal(), [p]);
  const ended = useMemo(() => (game.resigned ? { winner: -game.me as Side, by: 'resignation' } : p.result()), [p, game.resigned, game.me]);
  const { me } = game;
  const myTurn = !ended && p.side === me;

  useEffect(() => { localStorage.setItem(KEY, JSON.stringify(game)); }, [game]);
  const play = (m: Move) => {
    setPicked(null);
    setPromoting(null);
    setGame((g) => ({ ...g, moves: [...g.moves, m] }));
  };
  useComputer(game, !ended && p.side !== me, play);

  const start = () => {
    setPicked(null);
    setPromoting(null);
    setGame((g) => ({ ...NEW, elo: g.elo, me: color === 'white' || (color === 'random' && Math.random() < 0.5) ? 1 : -1 }));
  };
  const takeBack = () => {
    setPicked(null);
    setPromoting(null);
    // Back to the user's previous turn.
    setGame((g) => ({ ...g, resigned: false, moves: g.moves.slice(0, myTurn || (ended && p.side === me) ? -2 : -1) }));
  };
  const canTakeBack = game.moves.some((_, i) => (i % 2 === 0 ? 1 : -1) === me);

  const targets = picked === null ? [] : legal.filter((m) => from(m) === picked).map(to);
  /** Goes to a square with the picked piece, or picks another. Returns whether a piece moved. */
  const go = (start: number | null, sq: number): boolean => {
    if (!myTurn) return false;
    const options = start === null ? [] : legal.filter((m) => from(m) === start && to(m) === sq);
    if (options.length > 1) setPromoting([start!, sq]);
    else if (options.length === 1) play(options[0]!);
    else setPicked(p.board[sq]! * me > 0 && sq !== picked ? sq : null);
    return options.length > 0;
  };

  const last = game.moves.at(-1);
  const check = p.inCheck ? p.kings[p.side === 1 ? 0 : 1]! : -1;
  const status = ended
    ? ended.winner === 0 ? `Draw: ${ended.by}` : `${ended.winner === me ? 'You win' : 'The computer wins'} by ${ended.by}`
    : myTurn ? (check >= 0 ? 'You are in check' : 'Your move') : 'The computer is thinking…';

  return (
    <main className="chess">
      <h1 className="visually-hidden">Chess</h1>
      <Board p={p} me={me} picked={picked} targets={targets} last={last} check={check} active={myTurn && !promoting} go={go} pick={setPicked} />
      <section className="chess-side" aria-label="Game">
        <p className="chess-status" role="status">{status}</p>
        {promoting && (
          <div className="promote" role="group" aria-label="Turn the pawn into">
            {[QUEEN, ROOK, BISHOP, KNIGHT].map((kind) => (
              <button key={kind} type="button" aria-label={NAMES[kind]} autoFocus={kind === QUEEN} onClick={() => play(move(...promoting, kind))}><ChessPiece piece={kind * me} /></button>
            ))}
            <button type="button" onClick={() => setPromoting(null)}>Cancel</button>
          </div>
        )}
        <Taken p={p} me={me} />
        <Moves written={written} />
        <div className="actions">
          <button type="button" disabled={!canTakeBack} onClick={takeBack}>Take back</button>
          <button type="button" disabled={ended !== null || game.moves.length === 0} onClick={() => { setPicked(null); setPromoting(null); setGame((g) => ({ ...g, resigned: true })); }}>Resign</button>
        </div>
        <div className="new-game">
          <label>
            Computer Elo
            <select value={game.elo} onChange={(e) => setGame((g) => ({ ...g, elo: Number(e.target.value) }))}>
              {LEVELS.map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </label>
          <label>
            Your color
            <select value={color} onChange={(e) => setColor(e.target.value as typeof color)}>
              <option value="white">White</option>
              <option value="black">Black</option>
              <option value="random">Random</option>
            </select>
          </label>
          <button type="button" className={ended ? 'primary' : ''} onClick={start}>New game</button>
        </div>
      </section>
    </main>
  );
}

function Board({ p, me, picked, targets, last, check, active, go, pick }: {
  p: Position; me: Side; picked: number | null; targets: number[]; last: Move | undefined; check: number; active: boolean;
  go: (start: number | null, sq: number) => boolean; pick: (sq: number | null) => void;
}) {
  const [cursor, setCursor] = useState(me === 1 ? 4 : 116);
  const [drag, setDrag] = useState<{ sq: number; x: number; y: number } | null>(null);
  const press = useRef<{ sq: number; x: number; y: number; moved: boolean; was: number | null } | null>(null);
  const board = useRef<HTMLDivElement>(null);
  const squares = Array.from({ length: 64 }, (_, i) => (me === 1 ? (7 - (i >> 3)) * 16 + (i & 7) : (i >> 3) * 16 + 7 - (i & 7)));

  const at = (e: PointerEvent): number | null => {
    const r = board.current!.getBoundingClientRect();
    const [col, row] = [Math.floor(((e.clientX - r.left) / r.width) * 8), Math.floor(((e.clientY - r.top) / r.height) * 8)];
    return col < 0 || col > 7 || row < 0 || row > 7 ? null : squares[row * 8 + col]!;
  };
  // A press picks a piece up; letting go elsewhere moves it. Two clicks work as well.
  const down = (e: PointerEvent) => {
    const sq = at(e);
    if (!active || sq === null || e.button !== 0) return;
    setCursor(sq);
    if (p.board[sq]! * me > 0) {
      press.current = { sq, x: e.clientX, y: e.clientY, moved: false, was: picked };
      board.current!.setPointerCapture(e.pointerId);
      pick(sq);
    } else go(picked, sq);
  };
  const drift = (e: PointerEvent) => {
    const s = press.current;
    if (!s) return;
    if (Math.hypot(e.clientX - s.x, e.clientY - s.y) > 5) s.moved = true;
    if (s.moved) setDrag({ sq: s.sq, x: e.clientX - s.x, y: e.clientY - s.y });
  };
  const up = (e: PointerEvent) => {
    const s = press.current;
    press.current = null;
    setDrag(null);
    if (!s) return;
    const sq = at(e);
    if (s.moved && sq !== null && sq !== s.sq) { if (targets.includes(sq)) go(s.sq, sq); } else if (!s.moved && s.was === s.sq) pick(null);
  };
  const key = (e: KeyboardEvent) => {
    const step = ({ ArrowUp: 16, ArrowDown: -16, ArrowLeft: -1, ArrowRight: 1 } as Record<string, number>)[e.key];
    if (step) {
      const next = cursor + step * me;
      if (!TV || !(next & 0x88)) e.preventDefault(); // On a TV, going past the edge leaves the board.
      if (next & 0x88) return;
      setCursor(next);
      board.current!.querySelector<HTMLElement>(`[data-square="${nameOf(next)}"]`)?.focus();
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (active) go(picked, cursor);
    } else if (e.key === 'Escape' && picked !== null) {
      e.preventDefault();
      pick(null);
    }
  };

  return (
    <div className="board" ref={board} role="group" aria-label="Board" onPointerDown={down} onPointerMove={drift} onPointerUp={up} onPointerCancel={() => { press.current = null; setDrag(null); }} onKeyDown={key}>
      {squares.map((sq, i) => {
        const piece = p.board[sq]!;
        const arrived = last !== undefined && to(last) === sq;
        const cls = ['square', ((sq >> 4) + sq) & 1 ? 'light' : 'dark', last !== undefined && (arrived || from(last) === sq) && 'last', picked === sq && 'picked',
          targets.includes(sq) && (piece ? 'takes' : 'target'), check === sq && 'check'].filter(Boolean).join(' ');
        const held = drag?.sq === sq;
        // The piece that moved last slides in from where it was, unless it was dragged there.
        const slide = arrived && piece * me < 0 ? { '--dx': ((from(last) & 7) - (sq & 7)) * me, '--dy': ((sq >> 4) - (from(last) >> 4)) * me } as CSSProperties : undefined;
        return (
          <button key={sq} type="button" className={cls} data-square={nameOf(sq)} tabIndex={cursor === sq ? 0 : -1} onFocus={() => setCursor(sq)} aria-pressed={picked === sq}
            aria-label={`${nameOf(sq)}${piece ? `, ${say(piece)}` : ''}${targets.includes(sq) ? ', can move here' : ''}`}>
            {(i & 7) === 0 && <span className="rank" aria-hidden="true">{(sq >> 4) + 1}</span>}
            {i >= 56 && <span className="file" aria-hidden="true">{nameOf(sq)[0]}</span>}
            {piece !== 0 && (
              <span key={arrived ? p.past.length : 0} className={`holder ${held ? 'held' : ''} ${slide ? 'slide' : ''}`} style={held ? { translate: `${drag.x}px ${drag.y}px` } : slide}>
                <ChessPiece piece={piece} />
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

/** What each side has taken, and who is ahead. */
function Taken({ p, me }: { p: Position; me: Side }) {
  const full = [0, 8, 2, 2, 2, 1];
  const count = (side: Side, kind: number) => p.board.reduce((n, x) => n + (x === kind * side ? 1 : 0), 0);
  const lost = (side: Side) => [QUEEN, ROOK, BISHOP, KNIGHT, PAWN].flatMap((kind) => Array<number>(Math.max(0, full[kind]! - count(side, kind))).fill(kind * side));
  const worth = (side: Side) => p.board.reduce((n, x) => n + (x * side > 0 && x * side < KING ? WORTH[x * side]! : 0), 0);
  const lead = worth(me) - worth(-me as Side);
  const row = (label: string, pieces: number[], ahead: number) => (
    <p><span>{label}</span><span className="taken-pieces" role="img" aria-label={pieces.map((x) => NAMES[Math.abs(x)]).join(', ') || 'nothing'}>{pieces.map((x, i) => <ChessPiece key={i} piece={x} />)}</span>{ahead > 0 && <b>+{ahead}</b>}</p>
  );
  return <div className="taken">{row('You took', lost(-me as Side), lead)}{row('Computer took', lost(me), -lead)}</div>;
}

function Moves({ written }: { written: string[] }) {
  const list = useRef<HTMLOListElement>(null);
  useEffect(() => { list.current?.scrollTo({ top: list.current.scrollHeight }); }, [written.length]);
  if (!written.length) return <p className="muted moves-empty">Moves are listed here.</p>;
  return (
    <ol className="moves" ref={list} aria-label="Moves" tabIndex={0}>
      {Array.from({ length: Math.ceil(written.length / 2) }, (_, i) => <li key={i}><span>{written[i * 2]}</span><span>{written[i * 2 + 1]}</span></li>)}
    </ol>
  );
}
