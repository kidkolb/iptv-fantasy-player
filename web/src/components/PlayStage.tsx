import { useEffect, useRef } from 'react';
import { TV } from '../tv/mode.ts';

export type Scene = 'touchdown' | 'big';
/** When the words and the score card come in, in seconds. */
export const IMPACT: Record<Scene, number> = { touchdown: 1.35, big: 0.85 };
const LENGTH: Record<Scene, number> = { touchdown: 6.5, big: 3.2 };

const GOLD = ['#ffd166', '#f4b13d', '#fff3cf', '#7fd1ff', '#ffffff'];
const CORAL = ['#ff9c8c', '#ff6b57', '#ffe0da', '#ffb199', '#ffffff'];

interface Props { scene: Scene; toRight: boolean; mine: boolean }

/** The film behind a big play or touchdown. Drawn over the video, and gone when it ends. */
export function PlayStage({ scene, toRight, mine }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const canvas = ref.current!;
    const ctx = canvas.getContext('2d')!;
    const w = canvas.width = Math.min(TV ? 960 : 1600, canvas.clientWidth);
    const h = canvas.height = Math.round(w * canvas.clientHeight / Math.max(1, canvas.clientWidth));
    const colors = mine ? GOLD : CORAL;
    const play = scene === 'touchdown' ? touchdown(ctx, w, h, colors) : bigPlay(ctx, w, h, colors, toRight);
    const began = performance.now();
    let last = 0;
    let frame = requestAnimationFrame(function draw(now) {
      const t = Math.max(0, (now - began) / 1000);
      ctx.clearRect(0, 0, w, h);
      if (t > LENGTH[scene]) return;
      play(t, Math.min(0.05, t - last));
      last = t;
      frame = requestAnimationFrame(draw);
    });
    return () => cancelAnimationFrame(frame);
  }, [scene, toRight, mine]);
  return <canvas ref={ref} className="play-stage" aria-hidden="true" />;
}

const clamp = (n: number) => Math.min(1, Math.max(0, n));
const between = (t: number, from: number, to: number) => clamp((t - from) / (to - from));
const rand = (a: number, b: number) => a + Math.random() * (b - a);

interface Bit { x: number; y: number; vx: number; vy: number; born: number; life: number; color: string; size: number; spin: number; paper: boolean }

/** Sparks and confetti. */
function particles(ctx: CanvasRenderingContext2D, h: number) {
  let bits: Bit[] = [];
  return {
    burst(x: number, y: number, count: number, speed: number, colors: string[], t: number) {
      for (let i = 0; i < count; i++) {
        const a = Math.random() * Math.PI * 2, v = speed * Math.sqrt(rand(0.15, 1));
        bits.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, born: t, life: rand(0.7, 1.4), color: colors[i % colors.length]!, size: rand(1.4, 2.8), spin: 0, paper: false });
      }
    },
    cannon(x: number, y: number, dir: number, count: number, colors: string[], t: number) {
      for (let i = 0; i < count; i++) {
        bits.push({ x, y, vx: dir * rand(0.12, 0.95) * h, vy: -rand(0.6, 1.45) * h, born: t, life: rand(2.6, 4.6), color: colors[i % colors.length]!, size: rand(5, 11), spin: rand(4, 13), paper: true });
      }
    },
    draw(t: number, dt: number) {
      bits = bits.filter((b) => t - b.born < b.life && b.y < h + 30);
      for (const b of bits) {
        const drag = Math.exp(-dt * (b.paper ? 1.5 : 2.4));
        b.vx *= drag;
        b.vy = b.vy * drag + dt * h * (b.paper ? 0.62 : 0.3);
        const ox = b.x, oy = b.y;
        b.x += (b.vx + (b.paper ? Math.sin(t * 3 + b.spin * 5) * 45 : 0)) * dt;
        b.y += b.vy * dt;
        const left = 1 - (t - b.born) / b.life;
        ctx.globalAlpha = Math.min(1, left * 2.5);
        if (b.paper) {
          const flip = Math.cos(t * b.spin);
          ctx.save();
          ctx.translate(b.x, b.y);
          ctx.rotate(t * b.spin * 0.35 + b.spin);
          ctx.fillStyle = b.color;
          ctx.fillRect(-b.size / 2, -b.size * 0.3 * Math.abs(flip), b.size, Math.max(1, b.size * 0.6 * Math.abs(flip)));
          ctx.restore();
        } else {
          ctx.strokeStyle = b.color;
          ctx.lineWidth = b.size;
          ctx.beginPath(); ctx.moveTo(ox - b.vx * 0.022, oy - b.vy * 0.022); ctx.lineTo(b.x, b.y); ctx.stroke();
        }
      }
      ctx.globalAlpha = 1;
    },
  };
}

const LEATHER = new Path2D('M-58 0C-38-30-16-34 0-34S38-30 58 0C38 30 16 34 0 34S-38 30-58 0Z');

/** A spinning football, `length` pixels long. */
function football(ctx: CanvasRenderingContext2D, x: number, y: number, length: number, angle: number, spin: number, squash = 1) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.scale(length / 116 * squash, length / 116);
  ctx.shadowColor = 'rgba(0,0,0,0.55)';
  ctx.shadowBlur = length * 0.12;
  ctx.shadowOffsetY = length * 0.05;
  const skin = ctx.createRadialGradient(-10, -16, 4, 0, 0, 62);
  skin.addColorStop(0, '#e2955a'); skin.addColorStop(0.45, '#a4551f'); skin.addColorStop(1, '#45200c');
  ctx.fillStyle = skin;
  ctx.fill(LEATHER);
  ctx.shadowColor = 'transparent';
  ctx.clip(LEATHER);
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = 6;
  for (const side of [-1, 1]) { ctx.beginPath(); ctx.ellipse(side * 27, 0, 7, 34, 0, side < 0 ? Math.PI / 2 : -Math.PI / 2, side < 0 ? Math.PI * 1.5 : Math.PI / 2); ctx.stroke(); }
  // Laces and seams ride around the ball: visible in front, hidden behind.
  for (const [offset, laces] of [[0, true], [Math.PI / 2, false], [Math.PI, false], [Math.PI * 1.5, false]] as const) {
    const a = spin + offset;
    if (Math.cos(a) <= 0.05) continue;
    const py = Math.sin(a) * 31;
    ctx.globalAlpha = Math.min(1, Math.cos(a) * 1.6);
    ctx.strokeStyle = laces ? '#fff' : 'rgba(40,16,4,0.55)';
    ctx.lineWidth = laces ? 3.2 : 1.6;
    ctx.beginPath(); ctx.moveTo(laces ? -17 : -54, laces ? py : py * 0.2);
    ctx.quadraticCurveTo(0, py * (laces ? 1.05 : 1.6), laces ? 17 : 54, laces ? py : py * 0.2);
    ctx.stroke();
    if (laces) for (let i = -2; i <= 2; i++) { ctx.beginPath(); ctx.moveTo(i * 7, py - 6 * Math.cos(a)); ctx.lineTo(i * 7, py + 6 * Math.cos(a)); ctx.stroke(); }
  }
  ctx.restore();
}

/** Racing down a floodlit field as the ball comes spiralling at the viewer, then fireworks. */
function touchdown(ctx: CanvasRenderingContext2D, w: number, h: number, colors: string[]) {
  const bits = particles(ctx, h);
  const hit = IMPACT.touchdown;
  const main = colors[1]!;
  const shows = [[0.2, 0.25, 0.25], [0.8, 0.2, 0.5], [0.5, 0.12, 0.85], [0.12, 0.4, 1.25], [0.88, 0.38, 1.5], [0.34, 0.16, 1.95], [0.68, 0.2, 2.3], [0.5, 0.3, 2.8]].map(([x, y, at]) => ({ x: x! * w, y: y! * h, at: hit + at!, done: false }));
  let fired = false;
  return (t: number, dt: number) => {
    const horizon = h * 0.4;
    const field = between(t, 0, 0.25) * (1 - between(t, hit + 0.1, hit + 0.9));
    const night = between(t, 0, 0.25) * (1 - between(t, 3.4, 5.4));
    ctx.fillStyle = `rgba(3,6,18,${night * 0.62})`;
    ctx.fillRect(0, 0, w, h);

    // Floodlights, which start to sweep after the catch.
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 6; i++) {
      const x = w * (i + 0.5) / 6;
      const sway = Math.sin(t * 1.5 + i * 1.3) * 0.32 * between(t, hit, hit + 0.8);
      const beam = ctx.createLinearGradient(0, h, 0, 0);
      const a = night * (0.05 + 0.13 * between(t, hit, hit + 0.2));
      beam.addColorStop(0, i % 2 ? `rgba(255,255,255,${a})` : hex(main, a));
      beam.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = beam;
      ctx.beginPath();
      ctx.moveTo(x - 8, h); ctx.lineTo(x + 8, h);
      ctx.lineTo(x + 8 + (sway + 0.1) * h, 0); ctx.lineTo(x - 8 + (sway - 0.1) * h, 0);
      ctx.fill();
    }
    ctx.restore();

    if (field > 0) {
      ctx.save();
      ctx.globalAlpha = field;
      const grass = ctx.createLinearGradient(0, horizon, 0, h);
      grass.addColorStop(0, 'rgba(18,70,38,0)'); grass.addColorStop(0.25, 'rgba(24,96,50,0.75)'); grass.addColorStop(1, 'rgba(34,132,66,0.92)');
      ctx.fillStyle = grass;
      ctx.fillRect(0, horizon, w, h - horizon);
      const rush = t * t * 5 + t * 3;
      const ground = (z: number) => horizon + (h - horizon) / z;
      ctx.strokeStyle = '#fff';
      for (let i = 0; i < 16; i++) {
        const z = ((i - rush) % 16 + 16) % 16 * 0.55 + 0.55;
        const y = ground(z);
        if (y > h + 40) continue;
        ctx.globalAlpha = field * clamp(1.3 / z) * 0.9;
        ctx.lineWidth = Math.max(1, 9 / z);
        ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
        for (const side of [-1, 1]) for (let k = 1; k < 4; k++) {
          const y2 = ground(z + k * 0.11);
          const x = (zz: number) => w / 2 + side * w * 0.2 / zz;
          ctx.lineWidth = Math.max(1, 5 / z);
          ctx.beginPath(); ctx.moveTo(x(z + k * 0.11), y2); ctx.lineTo(x(z + k * 0.11) + side * w * 0.03 / z, y2); ctx.stroke();
        }
      }
      // Goalposts, far away and coming closer.
      const near = 0.05 + 0.11 * (t / hit) ** 2;
      ctx.globalAlpha = field;
      ctx.strokeStyle = '#ffd95e';
      ctx.lineWidth = Math.max(2, near * h * 0.05);
      ctx.shadowColor = '#ffd95e'; ctx.shadowBlur = 14;
      const px = w / 2, py = horizon + 4, s = near * h;
      ctx.beginPath();
      ctx.moveTo(px, py); ctx.lineTo(px, py - s * 0.6); ctx.moveTo(px - s, py - s * 0.6); ctx.lineTo(px + s, py - s * 0.6);
      ctx.moveTo(px - s, py - s * 0.6); ctx.lineTo(px - s, py - s * 2.3); ctx.moveTo(px + s, py - s * 0.6); ctx.lineTo(px + s, py - s * 2.3);
      ctx.stroke();
      ctx.restore();
    }

    // The throw: small and high at first, then filling the screen.
    if (t < hit) {
      const k = t / hit;
      const size = h * (0.035 + 1.25 * k ** 4.2);
      const wobble = Math.sin(t * 9) * 0.05;
      for (let i = 4; i > 0; i--) {
        const kk = Math.max(0, k - i * 0.025);
        ctx.globalAlpha = 0.09 * (5 - i);
        glow(ctx, w * (0.5 + 0.13 * Math.sin(kk * 3.1)), horizon - h * 0.3 * Math.sin(kk * Math.PI * 0.92) + h * 0.12 * kk, h * (0.05 + kk ** 4 * 0.5), main);
      }
      ctx.globalAlpha = 1;
      football(ctx, w * (0.5 + 0.13 * Math.sin(k * 3.1)), horizon - h * 0.3 * Math.sin(k * Math.PI * 0.92) + h * 0.12 * k, size, -0.62 + k * 0.5 + wobble, t * 26, 0.82);
    } else if (!fired) {
      fired = true;
      bits.cannon(0, h, 1, 120, colors, t);
      bits.cannon(w, h, -1, 120, colors, t);
      bits.burst(w / 2, h * 0.42, 110, h * 1.3, colors, t);
    }

    const since = t - hit;
    if (since >= 0 && since < 0.9) {
      ctx.fillStyle = `rgba(255,255,255,${0.55 * (1 - between(since, 0, 0.35))})`;
      ctx.fillRect(0, 0, w, h);
      ring(ctx, w / 2, h * 0.42, since * w * 0.95, 26 * (1 - since / 0.9), main, 1 - since / 0.9);
      if (since > 0.12) ring(ctx, w / 2, h * 0.42, (since - 0.12) * w * 0.7, 10, '#ffffff', 0.7 * (1 - since / 0.9));
    }
    for (const s of shows) {
      if (t >= s.at && !s.done) { s.done = true; bits.burst(s.x, s.y, 80, h * 0.62, [colors[Math.floor(Math.random() * colors.length)]!, '#ffffff'], t); }
      const a = t - s.at;
      if (a >= 0 && a < 0.3) { ctx.globalAlpha = 1 - a / 0.3; glow(ctx, s.x, s.y, h * 0.3, main); ctx.globalAlpha = 1; }
    }
    bits.draw(t, dt);
  };
}

/** The ball tears across the screen like a comet, with the yard lines flying by. */
function bigPlay(ctx: CanvasRenderingContext2D, w: number, h: number, colors: string[], toRight: boolean) {
  const bits = particles(ctx, h);
  const main = colors[1]!;
  const y0 = h * 0.36;
  const dir = toRight ? 1 : -1;
  const lines = Array.from({ length: 46 }, () => ({ y: rand(0, h * 0.72), at: rand(0, 1), len: rand(0.12, 0.5), pace: rand(1.3, 3), fat: rand(1, 3.5) }));
  let hit = false;
  return (t: number, dt: number) => {
    const on = between(t, 0, 0.18) * (1 - between(t, 1.5, 2.6));
    const band = ctx.createLinearGradient(0, y0 - h * 0.34, 0, y0 + h * 0.34);
    band.addColorStop(0, 'rgba(3,6,18,0)'); band.addColorStop(0.5, `rgba(3,6,18,${0.72 * on})`); band.addColorStop(1, 'rgba(3,6,18,0)');
    ctx.fillStyle = band;
    ctx.fillRect(0, y0 - h * 0.34, w, h * 0.68);

    const speed = on * (1 - between(t, 0.8, 1.8));
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const l of lines) {
      const x = ((l.at + t * l.pace) % 1.6 - 0.3) * w;
      const head = toRight ? x : w - x;
      const streak = ctx.createLinearGradient(head, 0, head - dir * l.len * w, 0);
      streak.addColorStop(0, `rgba(255,255,255,${0.42 * speed})`); streak.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = streak;
      ctx.fillRect(Math.min(head, head - dir * l.len * w), l.y, l.len * w, l.fat);
    }
    // Slanted yard lines, whipping past the other way.
    for (let i = 0; i < 9; i++) {
      const x = ((i / 9 - dir * t * 1.7) % 1 + 1) % 1 * w * 1.2 - w * 0.1;
      ctx.strokeStyle = `rgba(255,255,255,${0.3 * speed})`;
      ctx.lineWidth = 7;
      ctx.beginPath(); ctx.moveTo(x + 40, y0 + h * 0.11); ctx.lineTo(x - 40, y0 + h * 0.3); ctx.stroke();
    }
    ctx.restore();

    const k = between(t, 0.12, 1.05);
    const ease = k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2;
    const along = -0.2 + ease * 1.4;
    const x = (toRight ? along : 1 - along) * w;
    const y = y0 - Math.sin(k * Math.PI) * h * 0.09;
    if (k > 0 && k < 1) {
      const trail = ctx.createLinearGradient(x, 0, x - dir * w * 0.55, 0);
      trail.addColorStop(0, hex(main, 0.95)); trail.addColorStop(0.35, hex(main, 0.35)); trail.addColorStop(1, hex(main, 0));
      ctx.fillStyle = trail;
      ctx.beginPath(); ctx.moveTo(x, y - h * 0.055); ctx.quadraticCurveTo(x - dir * w * 0.2, y - h * 0.02, x - dir * w * 0.55, y0 + h * 0.01);
      ctx.quadraticCurveTo(x - dir * w * 0.2, y + h * 0.05, x, y + h * 0.055); ctx.fill();
      glow(ctx, x, y, h * 0.24, main);
      bits.burst(x - dir * h * 0.08, y, 4, h * 0.35, colors, t);
      football(ctx, x, y, h * 0.27, dir * (-0.16 + k * 0.32), t * 30);
    }
    if (t >= IMPACT.big && !hit) { hit = true; bits.burst(w / 2, y0, 120, h * 1.05, colors, t); }
    const since = t - IMPACT.big;
    if (since >= 0 && since < 0.7) ring(ctx, w / 2, y0, since * w * 0.8, 16 * (1 - since / 0.7), main, 1 - since / 0.7);
    bits.draw(t, dt);
  };
}

function hex(color: string, alpha: number) {
  const n = parseInt(color.slice(1), 16);
  return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${alpha})`;
}
function glow(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, hex(color, 0.7)); g.addColorStop(0.4, hex(color, 0.18)); g.addColorStop(1, hex(color, 0));
  ctx.fillStyle = g;
  ctx.fillRect(x - r, y - r, r * 2, r * 2);
}
function ring(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, width: number, color: string, alpha: number) {
  ctx.strokeStyle = hex(color, clamp(alpha));
  ctx.lineWidth = Math.max(0.5, width);
  ctx.beginPath(); ctx.arc(x, y, Math.max(0, r), 0, Math.PI * 2); ctx.stroke();
}
