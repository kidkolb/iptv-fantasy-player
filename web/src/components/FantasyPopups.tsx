import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { FantasyScores } from '../../../shared/fantasy.ts';
import { onPopup, popupFor, showPopup, useFantasy, useScores, type Popup } from '../fantasy.ts';

const SHOWN = 8_000;
const GAP = 90_000; // After sleep or lost connection, catch up quietly instead of replaying it all.

/** Watches the scores on every screen and shows big plays over whatever is on, full screen included. */
export function FantasyPopups() {
  const settings = useFantasy().data;
  const { data, dataUpdatedAt, isPlaceholderData } = useScores(settings);
  const last = useRef<{ data: FantasyScores; at: number } | null>(null);
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>());
  const [queue, setQueue] = useState<Popup[]>([]);
  const [screen, setScreen] = useState<Element | null>(null);

  useEffect(() => {
    if (!data || !settings || isPlaceholderData) return;
    const previous = last.current;
    if (previous?.data === data) return;
    last.current = { data, at: dataUpdatedAt };
    if (!previous || !settings.popups || dataUpdatedAt - previous.at > GAP) return;
    const popup = popupFor(previous.data, data, settings);
    if (!popup) return;
    const timer = setTimeout(() => { timers.current.delete(timer); showPopup(popup); }, settings.delay * 1000);
    timers.current.add(timer);
  }, [data, dataUpdatedAt, isPlaceholderData, settings]);

  useEffect(() => {
    const waiting = timers.current;
    return () => waiting.forEach(clearTimeout);
  }, []);
  useEffect(() => onPopup((p) => setQueue((q) => [...q.slice(-4), p])), []);
  useEffect(() => {
    const update = () => setScreen(document.fullscreenElement);
    document.addEventListener('fullscreenchange', update);
    return () => document.removeEventListener('fullscreenchange', update);
  }, []);

  const popup = queue[0];
  const next = () => setQueue((q) => q.slice(1));
  useEffect(() => {
    if (!popup) return;
    const t = setTimeout(next, SHOWN);
    return () => clearTimeout(t);
  }, [popup]);

  return createPortal(
    <div className="fantasy-popups" role="status">
      {popup && <Card key={`${popup.after.mine}:${popup.after.theirs}:${popup.items[0]?.id}`} popup={popup} close={next} />}
    </div>,
    screen ?? document.body,
  );
}

const points = (n: number) => `${n > 0 ? '+' : ''}${n.toFixed(1)}`;

function Card({ popup, close }: { popup: Popup; close: () => void }) {
  // Show the old score first, so the change is visible.
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setSettled(true), 1_200);
    return () => clearTimeout(t);
  }, []);
  const score = settled ? popup.after : popup.before;
  const moved = (side: 'mine' | 'theirs') => (settled && popup.after[side] !== popup.before[side] ? 'moved' : '');
  return (
    <button type="button" className="fantasy-card" onClick={close} title="Dismiss">
      {popup.items.slice(0, 3).map((i) => (
        <span key={i.id} className={`play ${i.side}`}>
          <strong>{i.name}{i.side === 'theirs' && ' (opponent)'}</strong>
          <b>{points(i.points)}</b>
          <span>{i.text}</span>
        </span>
      ))}
      <span className="matchup">
        <span>You <b className={moved('mine')}>{score.mine.toFixed(1)}</b></span>
        <span>Opponent <b className={moved('theirs')}>{score.theirs.toFixed(1)}</b></span>
      </span>
    </button>
  );
}
