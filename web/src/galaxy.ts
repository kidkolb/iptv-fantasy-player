import { useSyncExternalStore } from 'react';

// Whether the galaxy is on. Kept in this browser, and applied before the first paint.
const KEY = 'galaxy';
const listeners = new Set<() => void>();
const read = () => localStorage.getItem(KEY) !== 'off';
const apply = () => document.documentElement.classList.toggle('galaxy', read());
apply();

export function setGalaxy(on: boolean) {
  localStorage.setItem(KEY, on ? 'on' : 'off');
  apply();
  listeners.forEach((l) => l());
}
export const useGalaxy = () => useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l); }; }, read);
