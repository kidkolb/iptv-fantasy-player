import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { isBig, onPopup, useWatchScores, type Popup } from '../fantasy.ts';

const SHOWN = 8_000;

/** Shows plays over whatever is on, full screen included. */
export function FantasyPopups() {
  useWatchScores();
  const [queue, setQueue] = useState<{ id: number; popup: Popup }[]>([]);
  const [screen, setScreen] = useState<Element | null>(null);

  useEffect(() => {
    let id = 0;
    return onPopup((popup) => setQueue((q) => [...q.slice(-4), { id: ++id, popup }]));
  }, []);
  useEffect(() => {
    const update = () => setScreen(document.fullscreenElement);
    document.addEventListener('fullscreenchange', update);
    return () => document.removeEventListener('fullscreenchange', update);
  }, []);

  const current = queue[0];
  const next = () => setQueue((q) => q.slice(1));
  useEffect(() => {
    if (!current) return;
    const t = setTimeout(next, SHOWN);
    return () => clearTimeout(t);
  }, [current]);

  return createPortal(
    <div className={`fantasy-popups ${current && isBig(current.popup) ? 'big' : ''}`} role="status">
      {current && <Card key={current.id} popup={current.popup} close={next} />}
    </div>,
    screen ?? document.body,
  );
}

const points = (n: number) => `${n > 0 ? '+' : ''}${n.toFixed(1)}`;

function Card({ popup, close }: { popup: Popup; close: () => void }) {
  const big = isBig(popup);
  // Show the old score first, so the change is visible.
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setSettled(true), big ? 2_400 : 1_200);
    return () => clearTimeout(t);
  }, [big]);
  const score = settled ? popup.after : popup.before;
  const best = popup.items[0]!;
  return (
    <>
      {big && <Football toRight={best.side === 1} />}
      <button type="button" className={`fantasy-card ${big ? 'big' : ''}`} onClick={close} title="Dismiss">
        {big && <span className="headline">{/touchdown/i.test(best.text) ? 'Touchdown!' : 'Big play!'}</span>}
        {popup.items.slice(0, 3).map((i) => (
          <span key={i.id} className={`play ${i.mine ? 'mine' : 'theirs'}`}>
            <strong>{i.name}{!i.mine && ' (opponent)'}</strong>
            <b>{points(i.points)}</b>
            <span>{i.text}</span>
          </span>
        ))}
        <span className="matchup">
          {([0, 1] as const).map((n) => (
            <span key={n}>
              <span>{popup.names[n]}</span>
              <b className={settled && popup.after[n] !== popup.before[n] ? 'moved' : ''}>{score[n].toFixed(1)}</b>
            </span>
          ))}
        </span>
      </button>
    </>
  );
}

/** A spiral thrown across the screen towards the side that scored. */
const Football = ({ toRight }: { toRight: boolean }) => (
  <div className={`throw ${toRight ? 'to-right' : ''}`} aria-hidden="true">
    <div className="arc">
      <svg viewBox="0 0 120 72">
        <defs>
          <linearGradient id="leather" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#c8743a" /><stop offset="0.55" stopColor="#8f4720" /><stop offset="1" stopColor="#54260f" />
          </linearGradient>
          <clipPath id="ball"><path d="M2 36C22 6 44 2 60 2s38 4 58 34C98 66 76 70 60 70S22 66 2 36Z" /></clipPath>
        </defs>
        <g clipPath="url(#ball)">
          <rect width="120" height="72" fill="url(#leather)" />
          <path d="M24 0q-9 36 0 72M96 0q9 36 0 72" fill="none" stroke="#fff" strokeWidth="6" />
          {/* The laces pass over the ball again and again, which reads as a spiral. */}
          <g className="laces" stroke="#fff" strokeWidth="3.5" strokeLinecap="round">
            <path d="M40 36h40M46 29v14M55 29v14M64 29v14M73 29v14" />
          </g>
        </g>
      </svg>
    </div>
  </div>
);
