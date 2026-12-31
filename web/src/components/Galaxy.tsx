import { useEffect, useRef, useState } from 'react';
import { useBackdrop } from '../galaxy.ts';
import { GROW, hunger, onFeed, REBIRTH, scenery } from '../sky/hole.ts';
import { SCENES } from '../sky/scenes.ts';
import back from '../sky/still/back.webp';
import hole1 from '../sky/still/hole-1.webp';
import hole2 from '../sky/still/hole-2.webp';
import planet from '../sky/still/planet.webp';
import spiral from '../sky/still/spiral.webp';
import { TV } from '../tv/mode.ts';

const FRAME = 1000 / 30;

// The 3D sky needs a graphics card and is too much for a TV.
const deep = TV ? null : () => import('../sky/index.ts');

/** A slow galaxy, or a battle, behind the whole app. It rests while a video plays, so playback gets the whole machine. */
export function Galaxy() {
  const [flat, setFlat] = useState(!deep);
  const shown = useBackdrop();
  if (shown === 'off') return null;
  return <div className="sky" aria-hidden="true">{shown === 'battle' ? <Battle /> : flat ? <StillSky /> : <DeepSky failed={() => setFlat(true)} />}</div>;
}

/** Calls back with whether the sky should hold still. */
function watchRest(tell: (rest: boolean) => void) {
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const update = () => {
    const playing = [...document.querySelectorAll<HTMLVideoElement>('video:not(.battlefield)')].some((v) => !v.paused && !v.ended);
    tell(playing || document.documentElement.matches('.tv-watching, .tv-picking') || document.hidden || calm.matches);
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

/** Four scenes of a clumsy war, one after another. */
function Battle() {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const video = ref.current!;
    let n = Math.floor(Math.random() * SCENES.length), resting = true, busy = 0, given = 0;
    const go = () => { if (!resting && performance.now() > busy) void video.play().catch(() => {}); };
    // While nobody sees it, it lets go of the decoder and the memory as well.
    let blob = '', turn = 0;
    const drop = () => { if (blob) URL.revokeObjectURL(blob); blob = ''; };
    const load = async () => {
      const mine = ++turn;
      video.classList.remove('shown');
      let url = SCENES[n]!;
      if (TV) { // The app hands out whole files only, and a video asks for pieces.
        const got = await fetch(url).then((r) => r.blob()).catch(() => null);
        if (mine !== turn || !got) return;
        drop();
        url = blob = URL.createObjectURL(new Blob([got], { type: 'video/webm' }));
      }
      video.src = url;
      go();
    };
    const unload = () => { turn++; video.removeAttribute('src'); video.load(); drop(); };
    const next = () => { n = (n + 1) % SCENES.length; void load(); };
    const fade = () => { given = 0; video.classList.toggle('shown', video.currentTime < video.duration - 0.8); };
    // One that cannot be played is passed over; if none can, the dark stays.
    const fail = () => { if (video.getAttribute('src') && ++given < SCENES.length) next(); };
    video.addEventListener('timeupdate', fade); video.addEventListener('ended', next); video.addEventListener('error', fail);
    const unwatch = watchRest((rest) => {
      if (rest === resting) return;
      resting = rest;
      if (!rest) { if (video.getAttribute('src')) go(); else void load(); return; }
      video.pause();
      if (document.documentElement.matches('.tv-watching, .tv-picking')) unload();
    });
    // A TV has little to spare, and moving through a list comes first.
    let later: ReturnType<typeof setTimeout>;
    const moving = () => { busy = performance.now() + 450; video.pause(); clearTimeout(later); later = setTimeout(go, 500); };
    if (TV) addEventListener('remote', moving);
    return () => { unwatch(); clearTimeout(later); removeEventListener('remote', moving); video.removeEventListener('error', fail); unload(); };
  }, []);
  return <video ref={ref} className="battlefield" muted playsInline disableRemotePlayback />;
}

const STARS = Array.from({ length: 14 }, (_, i) => ({ left: `${(i * 61.8 + 7) % 97}%`, top: `${(i * 37.7 + 11) % 90}%`, scale: String(0.45 + ((i * 29) % 10) / 13), animationDelay: `${-((i * 3.7) % 10)}s`, animationDuration: `${3.5 + ((i * 1.9) % 5)}s` }));

/** The same sky in pictures, for TVs and for machines without a graphics card. Made by dev/tv-media. */
function StillSky() {
  const box = useRef<HTMLDivElement>(null);
  const comet = useRef<HTMLElement>(null);
  const resting = useRef(false);
  useEffect(() => {
    let next: ReturnType<typeof setTimeout>;
    const unwatch = watchRest((rest) => { resting.current = rest; box.current?.classList.toggle('resting', rest); });
    const pass = () => {
      next = setTimeout(pass, 7_000 + Math.random() * 14_000);
      if (resting.current) return;
      const left = Math.random() < 0.5, x = innerWidth * (left ? 0.9 - Math.random() * 0.5 : Math.random() * 0.4), y = innerHeight * Math.random() * 0.4, down = 14 + Math.random() * 16;
      const at = (along: number) => `translate(${x}px, ${y}px) rotate(${left ? 180 - down : down}deg) translateX(${along}px)`;
      comet.current!.animate([{ transform: at(0), opacity: 0 }, { opacity: 1, offset: 0.2 }, { transform: at(innerWidth * 0.55), opacity: 0 }], { duration: 1_150, easing: 'ease-out' });
    };
    next = setTimeout(pass, 4_000);
    return () => { clearTimeout(next); unwatch(); };
  }, []);
  // The black hole's whole meal is worked out ahead, so that growing costs nothing either.
  useEffect(() => {
    let acts: Animation[] = [];
    const set = () => {
      acts.forEach((a) => a.cancel());
      const { length, at } = hunger(), sky = box.current!, one = (s: string) => sky.querySelector<HTMLElement>(s)!;
      const grown = length - REBIRTH, steps = [...Array.from({ length: 61 }, (_, i) => ({ s: (i / 60) * grown, v: scenery(i / 60, 0) })), ...Array.from({ length: 41 }, (_, i) => ({ s: grown + 0.02 + (i / 40) * (REBIRTH - 0.02), v: scenery(1, Math.max(0.001, i / 40)) }))];
      const film = (on: HTMLElement, look: (v: ReturnType<typeof scenery>) => Keyframe) => {
        const a = on.animate(steps.map(({ s, v }) => ({ offset: Math.min(1, s / length), ...look(v) })), { duration: length * 1000, iterations: length > GROW ? Infinity : 1, fill: 'both' });
        a.currentTime = at * 1000;
        acts.push(a);
      };
      acts = [];
      const heart = one('.hole'), high = innerHeight, giant = one('.planet'), dx = heart.offsetLeft - giant.offsetLeft - giant.offsetWidth / 2, dy = heart.offsetTop - giant.offsetTop - giant.offsetHeight / 2;
      film(one('.hole i'), (v) => ({ transform: `scale(${v.size * high / (heart.offsetWidth * 0.11) || 0.0001})`, opacity: v.size > 0 ? 1 : 0 }));
      film(one('.swirl'), (v) => ({ transform: `scale(${Math.max(0.001, v.galaxy)})` }));
      film(giant, (v) => { const a = v.pull * 2.6, k = 1 - v.pull, c = Math.cos(a) * k, s = Math.sin(a) * k; return { transform: `translate(${dx - (dx * c - dy * s)}px, ${dy - (dx * s + dy * c)}px) scale(${Math.max(0.001, v.planet * k ** 0.7)})` }; });
      film(one('.night'), (v) => ({ opacity: 1 - v.light }));
      film(one('.dawn'), (v) => ({ opacity: v.flash, transform: `scale(${0.3 + v.flash * 0.7})` }));
      if (length < GROW) acts[0]!.onfinish = set; // Back to the slow one.
    };
    set();
    const unfeed = onFeed(set);
    addEventListener('resize', set);
    return () => { unfeed(); removeEventListener('resize', set); acts.forEach((a) => a.cancel()); };
  }, []);
  return (
    <div className="still" ref={box}>
      <img className="back" src={back} alt="" />
      <div className="swirl"><div className="spiral"><img src={spiral} alt="" /></div></div>
      {STARS.map((s, i) => <i key={i} className="glint" style={s} />)}
      <i className="comet" ref={comet} />
      <div className="planet"><img src={planet} alt="" /></div>
      <div className="hole"><i><img src={hole1} alt="" /><img src={hole2} alt="" /></i></div>
      <i className="night" />
      <i className="dawn" />
    </div>
  );
}
