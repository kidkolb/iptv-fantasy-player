import { useSyncExternalStore } from 'react';

// What is behind the app. Kept in this browser, and applied before the first paint.
const KEY = 'galaxy';
export type Backdrop = 'galaxy' | 'battle' | 'off';
const listeners = new Set<() => void>();
const read = (): Backdrop => { const v = localStorage.getItem(KEY); return v === 'off' || v === 'battle' ? v : 'galaxy'; };
const apply = () => {
  const now = read(), c = document.documentElement.classList;
  c.toggle('galaxy', now !== 'off'); // The dark glass look.
  c.toggle('battle', now === 'battle');
};
apply();

export function setBackdrop(to: Backdrop) {
  localStorage.setItem(KEY, to === 'galaxy' ? 'on' : to);
  apply();
  listeners.forEach((l) => l());
}
export const useBackdrop = () => useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l); }; }, read);
