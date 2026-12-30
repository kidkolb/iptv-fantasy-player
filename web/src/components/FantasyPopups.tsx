import { useEffect, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { IMPACT, PlayStage, type Scene } from './PlayStage.tsx';
import { isBig, onPopup, useWatchScores, type Popup } from '../fantasy.ts';

const SHOWN = 8_000;
const sceneOf = (p: Popup): Scene | null => (!isBig(p) ? null : /touchdown/i.test(p.items[0]!.text) ? 'touchdown' : 'big');

/** The full-screen element, which is the only place anything shows while there is one. */
export function useScreen() {
  const [screen, setScreen] = useState<Element | null>(null);
  useEffect(() => {
    const update = () => setScreen(document.fullscreenElement);
    update();
    document.addEventListener('fullscreenchange', update);
    return () => document.removeEventListener('fullscreenchange', update);
  }, []);
  return screen;
}

/** Shows plays over whatever is on, full screen included. */
export function FantasyPopups() {
  useWatchScores();
  const [queue, setQueue] = useState<{ id: number; popup: Popup }[]>([]);
  const screen = useScreen();

  useEffect(() => {
    let id = 0;
    return onPopup((popup) => setQueue((q) => [...q.slice(-4), { id: ++id, popup }]));
  }, []);

  const current = queue[0];
  const scene = current ? sceneOf(current.popup) : null;
  const next = () => setQueue((q) => q.slice(1));
  useEffect(() => {
    if (!current) return;
    const t = setTimeout(next, SHOWN);
    return () => clearTimeout(t);
  }, [current]);

  return createPortal(
    <div className={`fantasy-popups ${scene ? `big ${scene}` : ''}`} style={scene ? { '--hit': `${IMPACT[scene]}s` } as CSSProperties : undefined} role="status">
      {current && <Card key={current.id} popup={current.popup} close={next} />}
    </div>,
    screen ?? document.body,
  );
}

const points = (n: number) => `${n > 0 ? '+' : ''}${n.toFixed(1)}`;

function Card({ popup, close }: { popup: Popup; close: () => void }) {
  const scene = sceneOf(popup);
  const big = scene !== null;
  // Show the old score first, so the change is visible.
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setSettled(true), scene ? IMPACT[scene] * 1000 + 1_300 : 1_200);
    return () => clearTimeout(t);
  }, [scene]);
  const score = settled ? popup.after : popup.before;
  const best = popup.items[0]!;
  return (
    <>
      {scene && <PlayStage scene={scene} toRight={best.side === 1} mine={best.mine} />}
      {scene && <Marquee text={scene === 'touchdown' ? 'Touchdown!' : 'Big play!'} mine={best.mine} />}
      <button type="button" className={`fantasy-card ${big ? 'big' : ''}`} onClick={close} title="Dismiss">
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

/** The words, one letter after another. Screen readers get the word once. */
const Marquee = ({ text, mine }: { text: string; mine: boolean }) => (
  <div className={`marquee ${mine ? '' : 'theirs'}`}>
    <span className="visually-hidden">{text}</span>
    <span aria-hidden="true">
      {text.split(' ').map((word, w) => (
        <span className="word" key={w}>{[...word].map((c, i) => <span className="letter" key={i} style={{ '--i': i + w * 3 } as CSSProperties}>{c}</span>)}</span>
      ))}
    </span>
  </div>
);
