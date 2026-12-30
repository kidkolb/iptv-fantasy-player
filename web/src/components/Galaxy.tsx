import { useEffect, useRef, useState } from 'react';
import { useGalaxy } from '../galaxy.ts';
import back from '../sky/still/back.webp';
import planet from '../sky/still/planet.webp';
import spiral from '../sky/still/spiral.webp';
import { TV } from '../tv/mode.ts';

const FRAME = 1000 / 30;

// The 3D sky needs a graphics card and is too much for a TV.
const deep = TV ? null : () => import('../sky/index.ts');

/** A slow galaxy behind the whole app. It rests while a video plays, so playback gets the whole machine. */
export function Galaxy() {
  const [flat, setFlat] = useState(!deep);
  if (!useGalaxy()) return null;
  return <div className="sky" aria-hidden="true">{flat ? <StillSky /> : <DeepSky failed={() => setFlat(true)} />}</div>;
}

/** Calls back with whether the sky should hold still. */
function watchRest(tell: (rest: boolean) => void) {
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const update = () => {
    const playing = [...document.querySelectorAll('video')].some((v) => !v.paused && !v.ended);
    tell(playing || document.documentElement.classList.contains('tv-watching') || document.hidden || calm.matches);
  };
  const later = () => setTimeout(update); // A removed video stops without an event of its own.
  const abort = new AbortController();
  const on = { signal: abort.signal, capture: true };
  for (const type of ['play', 'playing', 'pause', 'ended', 'emptied']) document.addEventListener(type, update, on);
  document.addEventListener('visibilitychange', update, on);
  document.addEventListener('click', later, on);
  window.addEventListener('popstate', later, on);
  calm.addEventListener('change', update, on);
  const check = setInterval(update, 2_000);
  update();
  return () => { abort.abort(); clearInterval(check); };
}

function DeepSky({ failed }: { failed: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let over = false, close = () => {};
    // A canvas of its own each time: one that lost its graphics cannot be used again.
    const canvas = document.createElement('canvas');
    canvas.className = 'deep';
    box.current!.append(canvas);
    deep!().then((m) => {
      if (over) return;
      const sky = m.deepSky(canvas);
      let frame = 0, last = 0, slow = 0;
      const loop = (now: number) => {
        frame = requestAnimationFrame(loop);
        const dt = (now - last) / 1000;
        if (dt * 1000 < FRAME - 2) return;
        last = now;
        // Slow only counts when nothing else is being drawn.
        slow = dt > 0.055 && !document.querySelector('.visitor, .film') ? slow + 1 : Math.max(0, slow - 0.5);
        if (slow > 20) { slow = 0; if (!sky.coarser()) return failed(); }
        sky.draw(Math.min(0.1, dt));
      };
      const run = (on: boolean) => {
        if (on === (frame !== 0)) return;
        if (on) { last = performance.now(); frame = requestAnimationFrame(loop); } else { cancelAnimationFrame(frame); frame = 0; }
      };
      const resize = () => { sky.resize(); sky.draw(0); };
      const move = (e: PointerEvent) => sky.point(e.clientX / innerWidth - 0.5, e.clientY / innerHeight - 0.5);
      const lost = () => failed();
      addEventListener('resize', resize);
      addEventListener('pointermove', move, { passive: true });
      canvas.addEventListener('webglcontextlost', lost);
      sky.draw(0);
      canvas.classList.add('shown');
      const unwatch = watchRest((rest) => run(!rest));
      close = () => { unwatch(); run(false); removeEventListener('resize', resize); removeEventListener('pointermove', move); canvas.removeEventListener('webglcontextlost', lost); sky.close(); };
    }).catch((err) => { console.warn('No 3D sky:', err); if (!over) failed(); });
    return () => { over = true; close(); canvas.remove(); };
  }, []);
  return <div ref={box} />;
}

const STARS = Array.from({ length: 14 }, (_, i) => ({ left: `${(i * 61.8 + 7) % 97}%`, top: `${(i * 37.7 + 11) % 90}%`, scale: String(0.45 + ((i * 29) % 10) / 13), animationDelay: `${-((i * 3.7) % 10)}s`, animationDuration: `${3.5 + ((i * 1.9) % 5)}s` }));

/** The same sky in pictures, for TVs and for machines without a graphics card. Made by dev/tv-media. */
function StillSky() {
  const box = useRef<HTMLDivElement>(null);
  const comet = useRef<HTMLElement>(null);
  useEffect(() => {
    let resting = false, next: ReturnType<typeof setTimeout>;
    const unwatch = watchRest((rest) => { resting = rest; box.current!.classList.toggle('resting', rest); });
    const pass = () => {
      next = setTimeout(pass, 7_000 + Math.random() * 14_000);
      if (resting) return;
      const left = Math.random() < 0.5, x = innerWidth * (left ? 0.9 - Math.random() * 0.5 : Math.random() * 0.4), y = innerHeight * Math.random() * 0.4, down = 14 + Math.random() * 16;
      const at = (along: number) => `translate(${x}px, ${y}px) rotate(${left ? 180 - down : down}deg) translateX(${along}px)`;
      comet.current!.animate([{ transform: at(0), opacity: 0 }, { opacity: 1, offset: 0.2 }, { transform: at(innerWidth * 0.55), opacity: 0 }], { duration: 1_150, easing: 'ease-out' });
    };
    next = setTimeout(pass, 4_000);
    return () => { clearTimeout(next); unwatch(); };
  }, []);
  return (
    <div className="still" ref={box}>
      <img className="back" src={back} alt="" />
      <div className="spiral"><img src={spiral} alt="" /></div>
      <img className="planet" src={planet} alt="" />
      {STARS.map((s, i) => <i key={i} className="glint" style={s} />)}
      <i className="comet" ref={comet} />
    </div>
  );
}
