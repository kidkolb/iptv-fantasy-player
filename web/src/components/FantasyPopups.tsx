import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { IMPACT, PlayStage, type Scene } from './PlayStage.tsx';
import { useDesktop } from '../games.ts';
import { TV } from '../tv/mode.ts';
import { isBig, onPopup, useWatchScores, type Popup } from '../fantasy.ts';

const SHOWN = 8_000;
const sceneOf = (p: Popup): Scene | null => (!isBig(p) ? null : /touchdown/i.test(p.items[0]!.text) ? 'touchdown' : 'big');

// The 3D films, for the Windows app. Their code is only fetched when they are wanted.
const films = TV ? null : () => import('../films/index.ts');
const useFilms = () => useDesktop() && films !== null && !matchMedia('(prefers-reduced-motion: reduce)').matches;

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
  const filmed = useFilms();
  useEffect(() => {
    if (!filmed) return;
    const t = setTimeout(() => void films?.().catch(() => {}), 6_000); // So the first one starts at once.
    return () => clearTimeout(t);
  }, [filmed]);

  useEffect(() => {
    let id = 0;
    return onPopup((popup) => setQueue((q) => [...q.slice(-4), { id: ++id, popup }]));
  }, []);

  const current = queue[0];
  const scene = current ? sceneOf(current.popup) : null;
  const next = () => setQueue((q) => q.slice(1));

  return createPortal(
    <div className={`fantasy-popups ${scene ? `big ${scene}` : ''}`} role="status">
      {current && <Card key={current.id} popup={current.popup} close={next} />}
    </div>,
    screen ?? document.body,
  );
}

const points = (n: number) => `${n > 0 ? '+' : ''}${n.toFixed(1)}`;

function Card({ popup, close }: { popup: Popup; close: () => void }) {
  const scene = sceneOf(popup);
  const big = scene !== null;
  const filmed = useFilms() && big;
  // When the words come in, in seconds. Unknown until a film is ready to start.
  const [hit, setHit] = useState(() => (filmed ? null : scene ? IMPACT[scene] : 0));
  const [flat, setFlat] = useState(!filmed);
  // Show the old score first, so the change is visible.
  const [settled, setSettled] = useState(false);
  const done = useRef(close);
  done.current = close;
  useEffect(() => {
    if (hit === null) return;
    const settle = setTimeout(() => setSettled(true), hit * 1000 + (big ? 1_300 : 1_200));
    const end = setTimeout(() => done.current(), SHOWN);
    return () => { clearTimeout(settle); clearTimeout(end); };
  }, [hit, big]);
  const score = settled ? popup.after : popup.before;
  const best = popup.items[0]!;
  return (
    <>
      {scene && (flat
        ? <><PlayStage scene={scene} toRight={best.side === 1} mine={best.mine} /><Marquee text={WORDS[scene]} mine={best.mine} hit={IMPACT[scene]} /></>
        : <><FilmStage scene={scene} toRight={best.side === 1} mine={best.mine} started={setHit} failed={() => { setFlat(true); setHit(IMPACT[scene]); }} /><span className="visually-hidden">{WORDS[scene]}</span></>)}
      <button type="button" className={`fantasy-card ${big ? 'big' : ''}`} style={{ '--hit': `${hit ?? 0}s`, animationPlayState: hit === null ? 'paused' : undefined } as CSSProperties} onClick={close} title="Dismiss">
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

const WORDS: Record<Scene, string> = { touchdown: 'Touchdown!', big: 'Big play!' };

/** One of the 3D films, over the whole window for a touchdown and over the video for a big play. */
function FilmStage({ scene, toRight, mine, started, failed }: { scene: Scene; toRight: boolean; mine: boolean; started: (hit: number) => void; failed: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [length, setLength] = useState<number | null>(null);
  const tell = useRef({ started, failed });
  tell.current = { started, failed };
  useEffect(() => {
    let over = false;
    let stop = () => {};
    const giveUp = () => { if (over) return; over = true; tell.current.failed(); };
    const patience = setTimeout(giveUp, 4_000);
    films!().then((m) => (over ? null : m.play(canvas.current!, scene, { toRight, mine }))).then((showing) => {
      clearTimeout(patience);
      if (!showing) return;
      if (over) return showing.stop();
      stop = showing.stop;
      setLength(showing.film.length);
      tell.current.started(showing.film.hit);
    }).catch((err) => { clearTimeout(patience); console.warn('No 3D animation:', err); giveUp(); });
    return () => { over = true; clearTimeout(patience); stop(); };
  }, [scene, toRight, mine]);
  return <canvas ref={canvas} className={`play-stage film ${scene} ${length === null ? '' : 'on'}`} style={{ '--length': `${length ?? 0}s` } as CSSProperties} aria-hidden="true" />;
}

/** The words, one letter after another. Screen readers get the word once. */
const Marquee = ({ text, mine, hit }: { text: string; mine: boolean; hit: number }) => (
  <div className={`marquee ${mine ? '' : 'theirs'}`} style={{ '--hit': `${hit}s` } as CSSProperties}>
    <span className="visually-hidden">{text}</span>
    <span aria-hidden="true">
      {text.split(' ').map((word, w) => (
        <span className="word" key={w}>{[...word].map((c, i) => <span className="letter" key={i} style={{ '--i': i + w * 3 } as CSSProperties}>{c}</span>)}</span>
      ))}
    </span>
  </div>
);
