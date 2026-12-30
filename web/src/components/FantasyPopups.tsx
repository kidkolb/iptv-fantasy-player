import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { IMPACT, PlayStage, type Scene } from './PlayStage.tsx';
import { leading, type Play } from '../../../shared/fantasy.ts';
import { useDesktop } from '../games.ts';
import { TV } from '../tv/mode.ts';
import { isBig, onPopup, useWatchScores, type Popup } from '../fantasy.ts';

const SHOWN = 8_000, SHOWN_AFTER = 6_000;
/** How long the flat animations last after the words come in, in seconds. */
const FLAT = 4.2;
const sceneOf = (p: Popup): Scene | null => (!isBig(p) ? null : /touchdown/i.test(p.items[0]!.text) ? 'touchdown' : 'big');

// The 3D films, for the installed apps. The TV app plays them as clips. Only fetched when they are wanted.
const films = () => import('../films/index.ts');
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
export const useFilms = () => (useDesktop() || TV) && !still();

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
    const t = setTimeout(() => void films().catch(() => {}), 6_000); // So the first one starts at once.
    return () => clearTimeout(t);
  }, [filmed]);

  useEffect(() => {
    let id = 0;
    return onPopup((popup) => setQueue((q) => [...q.slice(-4), { id: ++id, popup }]));
  }, []);

  const current = queue[0];
  return createPortal(
    <div role="status">{current && <Card key={current.id} popup={current.popup} close={() => setQueue((q) => q.slice(1))} />}</div>,
    screen ?? document.body,
  );
}

const points = (n: number) => `${n > 0 ? '+' : ''}${n.toFixed(1)}`;

function Card({ popup, close }: { popup: Popup; close: () => void }) {
  const films = useFilms();
  const lead = leading(popup.items);
  const [flat, setFlat] = useState(!films || !lead);
  // Without films, only the biggest plays get an animation, and there are two.
  const scene = flat ? sceneOf(popup) : null;
  const big = !flat || scene !== null;
  // The card waits for the animation to end. When that is, in seconds, is unknown until a film is ready to start.
  const flatEnd = () => { const s = sceneOf(popup); return s && !still() ? IMPACT[s] + FLAT : 0; };
  const [cue, setCue] = useState(() => (flat ? flatEnd() : null));
  // Show the old score first, so the change is visible.
  const [settled, setSettled] = useState(false);
  const done = useRef(close);
  done.current = close;
  useEffect(() => {
    if (cue === null) return;
    const settle = setTimeout(() => setSettled(true), cue * 1000 + 1_200);
    const end = setTimeout(() => done.current(), cue * 1000 + (big ? SHOWN_AFTER : SHOWN));
    return () => { clearTimeout(settle); clearTimeout(end); };
  }, [cue, big]);
  const score = settled ? popup.after : popup.before;
  const best = popup.items[0]!;
  const giveUp = () => { setFlat(true); setCue(flatEnd()); };
  return (
    <div className={`fantasy-popups ${big ? 'big' : ''} ${scene ?? ''}`}>
      {!flat && <FilmStage play={lead!.play} toRight={lead!.side === 1} mine={lead!.mine} started={setCue} failed={giveUp} />}
      {scene && <><PlayStage scene={scene} toRight={best.side === 1} mine={best.mine} /><Marquee text={WORDS[scene]} mine={best.mine} hit={IMPACT[scene]} /></>}
      <button type="button" className={`fantasy-card ${big ? 'big' : ''}`} style={{ '--cue': `${cue ?? 0}s`, animationPlayState: cue === null ? 'paused' : undefined } as CSSProperties} onClick={close} title="Dismiss">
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
    </div>
  );
}

const WORDS: Record<Scene, string> = { touchdown: 'Touchdown!', big: 'Big play!' };

/** One of the 3D films, over the whole window for a touchdown and over the video for the rest. */
function FilmStage({ play, toRight, mine, started, failed }: { play: Play; toRight: boolean; mine: boolean; started: (length: number) => void; failed: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [film, setFilm] = useState<{ length: number; full?: boolean } | null>(null);
  const tell = useRef({ started, failed });
  tell.current = { started, failed };
  useEffect(() => {
    let over = false;
    let stop = () => {};
    const giveUp = () => { if (over) return; over = true; tell.current.failed(); };
    const patience = setTimeout(giveUp, 4_000);
    films().then((m) => (over ? null : m.show(box.current!, play, { toRight, mine }))).then((showing) => {
      clearTimeout(patience);
      if (!showing) return;
      if (over) return showing.stop();
      stop = showing.stop;
      setFilm(showing.film);
      tell.current.started(showing.film.length);
    }).catch((err) => { clearTimeout(patience); console.warn('No 3D animation:', err); giveUp(); });
    return () => { over = true; clearTimeout(patience); stop(); };
  }, [play, toRight, mine]);
  return <div ref={box} className={`play-stage film ${film ? 'on' : ''} ${film?.full ? 'full' : ''}`} style={{ '--length': `${film?.length ?? 0}s` } as CSSProperties} aria-hidden="true" />;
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
