import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { focusOn } from './focus.ts';

export type Choice = [label: string, run: () => void, on?: boolean];

/** A list to choose from, over everything. Back closes it: see focus.ts. */
export function Menu({ label, choices, onClose }: { label: string; choices: Choice[]; onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const e = box.current!, before = document.activeElement, shut = () => close.current();
    e.addEventListener('close', shut);
    focusOn(e.querySelector('[aria-pressed="true"]') ?? e.querySelector('button'));
    return () => { e.removeEventListener('close', shut); if (before !== document.body && before?.isConnected) focusOn(before); };
  }, []);
  return createPortal(
    <div className="tv-menu" role="dialog" aria-label={label} ref={box}>
      <div>{choices.map(([name, run, on], i) => <button key={i} type="button" aria-pressed={on} onClick={() => { onClose(); run(); }}>{name}</button>)}</div>
    </div>,
    document.body,
  );
}
