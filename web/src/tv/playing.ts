// Which accounts have a stream open, since many subscriptions allow only one at once.
const open = new Map<number, string>();
const listeners = new Set<() => void>();
export function playing(screen: number, path: string | null) {
  const account = path && /^\/accounts\/([^/]+)\/play\//.exec(path)?.[1];
  if (account) { open.set(screen, account); listeners.forEach((l) => l()); } else open.delete(screen);
}
export const playingOf = (account: string) => [...open.values()].filter((a) => a === account).length;
export const onPlaying = (l: () => void) => { listeners.add(l); };
