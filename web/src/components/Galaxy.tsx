import { useEffect, useRef, useState } from 'react';
import { useGalaxy } from '../galaxy.ts';
import { TV } from '../tv/mode.ts';

const FRAME = 1000 / (TV ? 24 : 30); // TV processors are slow, so the sky is lighter there.
const TINTS = ['255,255,255', '190,212,255', '255,226,190', '222,196,255'];

// The 3D sky needs a graphics card and is too much for a TV.
const deep = TV ? null : () => import('../sky/index.ts');

/** A slow galaxy behind the whole app. It rests while a video plays, so playback gets the whole machine. */
export function Galaxy() {
  const [flat, setFlat] = useState(!deep);
  if (!useGalaxy()) return null;
  return <div className="sky" aria-hidden="true">{flat ? <FlatSky /> : <DeepSky failed={() => setFlat(true)} />}</div>;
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

/** The same idea in flat pictures, for TVs and for machines without a graphics card. */
function FlatSky() {
  const box = useRef<HTMLDivElement>(null);
  const clouds = useRef<HTMLCanvasElement>(null);
  const spiral = useRef<HTMLCanvasElement>(null);
  const stars = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    paintClouds(clouds.current!);
    paintSpiral(spiral.current!);
    let tooSlow = false, resting = false;
    const update = () => { box.current?.classList.toggle('resting', resting || tooSlow); sky.run(!resting && !tooSlow); };
    const sky = animateStars(stars.current!, () => { tooSlow = true; update(); });
    const unwatch = watchRest((rest) => { resting = rest; update(); });
    return () => { unwatch(); sky.stop(); };
  }, []);

  return (
    <div className="flat" ref={box}>
      <canvas className="clouds" ref={clouds} />
      <div className="spiral"><canvas ref={spiral} /></div>
      <canvas className="stars" ref={stars} />
    </div>
  );
}

/** Repeatable random numbers, so the sky looks the same each time. */
function random(seed: number) {
  let s = seed;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Nebula clouds: layered noise, bent by more noise. Painted once, small, and stretched. */
function paintClouds(canvas: HTMLCanvasElement) {
  const w = canvas.width = 384;
  const h = canvas.height = 216;
  const ctx = canvas.getContext('2d')!;
  const rnd = random(11);
  const grid = Float32Array.from({ length: 65536 }, rnd);
  const at = (x: number, y: number) => grid[((y & 255) << 8) | (x & 255)]!;
  const noise = (x: number, y: number) => {
    const xi = Math.floor(x), yi = Math.floor(y);
    const u = (x - xi) ** 2 * (3 - 2 * (x - xi)), v = (y - yi) ** 2 * (3 - 2 * (y - yi));
    return (at(xi, yi) * (1 - u) + at(xi + 1, yi) * u) * (1 - v) + (at(xi, yi + 1) * (1 - u) + at(xi + 1, yi + 1) * u) * v;
  };
  const layered = (x: number, y: number) => noise(x, y) * 0.5 + noise(x * 2.1, y * 2.1) * 0.27 + noise(x * 4.3, y * 4.3) * 0.15 + noise(x * 8.7, y * 8.7) * 0.08;
  const image = ctx.createImageData(w, h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const nx = x / 62, ny = y / 62;
      const bend = layered(nx + 7, ny + 3);
      const cloud = layered(nx + bend * 2.2, ny + bend * 1.6);
      const hue = layered(nx * 0.6 + 40, ny * 0.6 + 20);
      // Densest along a diagonal band, like the Milky Way.
      const band = Math.exp(-(((y / h - 0.5) + (x / w - 0.5) * 0.7) ** 2) / 0.07);
      const light = Math.max(0, cloud - 0.36) * 1.75 * (0.35 + band * 0.9);
      const dust = Math.max(0, layered(nx * 1.7 + 90, ny * 1.7 + 60) - 0.5) * 2 * band;
      const k = Math.max(0, light - dust * 0.5);
      const warm = Math.min(1, Math.max(0, (hue - 0.38) * 4));
      const i = (y * w + x) * 4;
      image.data[i] = 5 + k * (52 + warm * 120);
      image.data[i + 1] = 6 + k * (74 - warm * 34);
      image.data[i + 2] = 18 + k * (168 - warm * 6);
      image.data[i + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);
}

/** A two-armed spiral of a few thousand stars. CSS tilts and turns it. */
function paintSpiral(canvas: HTMLCanvasElement) {
  const size = canvas.width = canvas.height = 900;
  const ctx = canvas.getContext('2d')!;
  const rnd = random(5);
  const spread = () => (rnd() + rnd() + rnd() - 1.5) / 1.5;
  ctx.translate(size / 2, size / 2);
  ctx.globalCompositeOperation = 'lighter';
  const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, size / 2);
  glow.addColorStop(0, 'rgba(255,226,186,0.75)');
  glow.addColorStop(0.07, 'rgba(255,196,150,0.36)');
  glow.addColorStop(0.25, 'rgba(150,110,220,0.13)');
  glow.addColorStop(0.7, 'rgba(70,90,200,0.04)');
  glow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(-size / 2, -size / 2, size, size);
  for (let i = 0; i < 9_000; i++) {
    const r = rnd() ** 0.75;
    const angle = (i % 2) * Math.PI + r * 7.5 + spread() * (0.5 - r * 0.18);
    const d = r * size * 0.46 + spread() * 14;
    const heat = Math.max(0, 1 - r * 2.2);
    const pink = rnd() < 0.05;
    ctx.fillStyle = pink ? 'rgba(255,130,190,0.55)' : `rgba(${170 + heat * 85 | 0},${185 + heat * 30 | 0},${255 - heat * 70 | 0},${(0.14 + rnd() * 0.5) * (1 - r * 0.6)})`;
    const s = rnd() < 0.02 ? 2.4 : 0.6 + rnd() * 1.1;
    ctx.fillRect(Math.cos(angle) * d, Math.sin(angle) * d, s, s);
  }
}

interface Star { x: number; y: number; depth: number; size: number; tint: string; phase: number; pace: number; bright: boolean }

/** Drifting, twinkling stars at different depths, with a shooting star now and then. */
function animateStars(canvas: HTMLCanvasElement, slow: () => void) {
  const ctx = canvas.getContext('2d')!;
  const rnd = random(23);
  let w = 0, h = 0, stars: Star[] = [];
  let frame = 0, last = 0, time = 0;
  let pointer = { x: 0, y: 0 };
  const view = { x: 0, y: 0 };
  let comet: { x: number; y: number; vx: number; vy: number; life: number } | null = null;
  let nextComet = 3;

  const halo = document.createElement('canvas');
  halo.width = halo.height = 64;
  const g = halo.getContext('2d')!;
  const shine = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  shine.addColorStop(0, 'rgba(255,255,255,0.95)');
  shine.addColorStop(0.12, 'rgba(205,220,255,0.5)');
  shine.addColorStop(0.45, 'rgba(140,160,255,0.09)');
  shine.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = shine;
  g.fillRect(0, 0, 64, 64);

  const resize = () => {
    const ratio = TV ? 1 : Math.min(devicePixelRatio, 1.5);
    w = innerWidth; h = innerHeight;
    canvas.width = w * ratio; canvas.height = h * ratio;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    stars = Array.from({ length: Math.min(TV ? 130 : 320, Math.round(w * h / 4_200)) }, () => {
      const depth = 0.15 + rnd() ** 2.2 * 0.85;
      return { x: rnd() * w, y: rnd() * h, depth, size: 0.5 + depth * 1.5, tint: TINTS[Math.floor(rnd() * TINTS.length)]!, phase: rnd() * 7, pace: 0.5 + rnd() * 1.6, bright: depth > 0.72 };
    });
    draw(0);
  };

  function draw(dt: number) {
    time += dt;
    view.x += (pointer.x - view.x) * Math.min(1, dt * 1.8);
    view.y += (pointer.y - view.y) * Math.min(1, dt * 1.8);
    ctx.clearRect(0, 0, w, h);
    for (const s of stars) {
      // Everything drifts one way, near stars faster, each on its own gentle wave.
      s.x -= dt * (3 + s.depth * 15);
      s.y += dt * (1 + s.depth * 3.5);
      if (s.x < -30) { s.x = w + 30; s.y = rnd() * h; }
      if (s.y > h + 30) { s.y = -30; s.x = rnd() * w; }
      const x = s.x + Math.sin(time * 0.35 * s.pace + s.phase) * 9 * s.depth - view.x * 34 * s.depth;
      const y = s.y + Math.cos(time * 0.3 * s.pace + s.phase) * 9 * s.depth - view.y * 24 * s.depth;
      const twinkle = 0.62 + 0.38 * Math.sin(time * s.pace * 1.7 + s.phase * 3);
      if (s.bright) {
        const r = s.size * (6 + twinkle * 4);
        ctx.globalAlpha = 0.45 + twinkle * 0.45;
        ctx.drawImage(halo, x - r, y - r, r * 2, r * 2);
        ctx.globalAlpha *= 0.55;
        ctx.fillStyle = '#dfe8ff';
        ctx.fillRect(x - r * 0.9, y - 0.35, r * 1.8, 0.7);
        ctx.fillRect(x - 0.35, y - r * 0.9, 0.7, r * 1.8);
        ctx.globalAlpha = 1;
      } else {
        ctx.fillStyle = `rgba(${s.tint},${(0.3 + s.depth * 0.7) * twinkle})`;
        ctx.beginPath();
        ctx.arc(x, y, s.size * 0.62, 0, 7);
        ctx.fill();
      }
    }
    if (!comet && time > nextComet) {
      const left = rnd() < 0.5;
      comet = { x: left ? w * rnd() * 0.5 : w * (0.5 + rnd() * 0.5), y: h * rnd() * 0.4, vx: (left ? 1 : -1) * (520 + rnd() * 320), vy: 170 + rnd() * 170, life: 1 };
    }
    if (comet) {
      comet.x += comet.vx * dt; comet.y += comet.vy * dt; comet.life -= dt * 0.95;
      if (comet.life <= 0) { comet = null; nextComet = time + 5 + rnd() * 9; }
      else {
        const tail = 0.24 * Math.min(1, (1 - comet.life) * 5);
        const tx = comet.x - comet.vx * tail, ty = comet.y - comet.vy * tail;
        const streak = ctx.createLinearGradient(comet.x, comet.y, tx, ty);
        streak.addColorStop(0, `rgba(255,255,255,${comet.life})`);
        streak.addColorStop(0.3, `rgba(170,195,255,${comet.life * 0.5})`);
        streak.addColorStop(1, 'rgba(130,120,255,0)');
        ctx.strokeStyle = streak;
        ctx.lineWidth = 2;
        ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(comet.x, comet.y); ctx.lineTo(tx, ty); ctx.stroke();
      }
    }
  }

  let frames = 0, first = 0;
  const loop = (now: number) => {
    // On a TV that cannot keep up, the sky holds still so that the remote stays quick.
    if (TV && ++frames === 1) first = now;
    if (TV && frames === 40 && (now - first) / 39 > 45) return slow();
    frame = requestAnimationFrame(loop);
    if (now - last < FRAME - 2) return;
    draw(Math.min(0.1, (now - last) / 1000));
    last = now;
  };
  const move = (e: PointerEvent) => { pointer = { x: e.clientX / w - 0.5, y: e.clientY / h - 0.5 }; };
  addEventListener('resize', resize);
  addEventListener('pointermove', move, { passive: true });
  resize();
  const run = (on: boolean) => {
    if (on === (frame !== 0)) return;
    if (on) { frames = 0; last = performance.now(); frame = requestAnimationFrame(loop); }
    else { cancelAnimationFrame(frame); frame = 0; }
  };
  return { run, stop: () => { run(false); removeEventListener('resize', resize); removeEventListener('pointermove', move); } };
}
