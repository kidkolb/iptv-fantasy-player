import { useEffect, useRef } from 'react';

// Every picture on its way takes one of the few helpers that Android gives the app, and those are needed for
// everything else too. Providers link to thousands of logos, many of them on servers that are slow or gone, so
// only a few are asked for at once: those on screen, the latest first.
const AT_ONCE = 4, PATIENCE = 10_000;

interface Wanted { img: HTMLImageElement; src: string; state: 'away' | 'waiting' | 'loading' | 'done'; timer?: ReturnType<typeof setTimeout> }
const all = new Map<Element, Wanted>();
const waiting: Wanted[] = [];
let loading = 0;

function next() {
  while (loading < AT_ONCE && waiting.length) {
    const w = waiting.pop()!;
    w.state = 'loading';
    loading++;
    w.timer = setTimeout(() => { leave(w, 'done'); w.img.dispatchEvent(new Event('error')); }, PATIENCE);
    w.img.src = w.src;
  }
}

/** Gives up its place, whether it was waiting or loading. */
function leave(w: Wanted, state: 'away' | 'done') {
  const was = w.state;
  w.state = state;
  if (was === 'waiting') waiting.splice(waiting.indexOf(w), 1);
  if (was !== 'loading') return;
  clearTimeout(w.timer);
  loading--;
  if (!w.img.complete || state === 'away') w.img.removeAttribute('src');
  next();
}

let seen: IntersectionObserver | undefined;
const watcher = () => seen ??= new IntersectionObserver((entries) => {
  for (const e of entries) {
    const w = all.get(e.target);
    if (!w || w.state === 'done') continue;
    if (!e.isIntersecting) leave(w, 'away');
    else if (w.state === 'away') { w.state = 'waiting'; waiting.push(w); }
  }
  next();
});

/** An image that waits for its turn. */
export function Picture({ src, className, failed }: { src: string; className: string; failed: () => void }) {
  const ref = useRef<HTMLImageElement>(null);
  const latest = useRef(failed);
  latest.current = failed;
  useEffect(() => {
    const img = ref.current!, w: Wanted = { img, src, state: 'away' };
    all.set(img, w);
    img.onload = () => leave(w, 'done');
    img.onerror = () => { leave(w, 'done'); latest.current(); };
    watcher().observe(img);
    return () => { img.onload = img.onerror = null; watcher().unobserve(img); all.delete(img); leave(w, 'away'); };
  }, [src]);
  return <img ref={ref} className={className} alt="" decoding="async" />;
}
