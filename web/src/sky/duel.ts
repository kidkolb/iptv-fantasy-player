// Two little figures with glowing swords, fighting on an asteroid far away.
const { PI, sin, cos, min, max } = Math;
const span = (t: number, a: number, b: number) => min(1, max(0, (t - a) / (b - a)));
const smooth = (k: number) => k * k * (3 - 2 * k);
const mix = (a: number, b: number, k: number) => a + (b - a) * k;

export const DUEL = 17;
export const DUEL_SIZE = [560, 400] as const;
const BLADES = [['#4db8ff', '#5dff7a', '#c07bff', '#ffd84d'], ['#ff3b30']] as const;
const [START, FLIP, LAST, BEAT] = [2.2, 6.6, 11.55, 0.55];
/** Where the blades meet: high, level or low. */
const MEET = [1.05, 0.45, -0.3];

interface Fighter { x: number; y: number; face: 1 | -1; turn: number; blade: number; lean: number; step: number; color: string; on: number; free: number }

/** Draws the duel at time `t`. How it ends: 0, one of them swings too hard; 1, the asteroid takes the last blow. */
export function duel(ending: 0 | 1, seed = Math.random()) {
  const any = (n: number) => { const v = sin(n * 127.1 + seed * 311.7) * 43758.5453; return v - Math.floor(v); };
  const colors = [BLADES[0][Math.floor(any(1) * 4)]!, BLADES[1][0]] as const;
  const blows = Array.from({ length: 40 }, (_, i) => MEET[Math.floor(any(i + 3) * 3)]!);
  const rock = Array.from({ length: 26 }, (_, i) => { const a = i / 26 * 2 * PI; return [cos(a) * (152 + any(i + 60) * 16), sin(a) * (sin(a) < 0 ? 15 + any(i + 90) * 3 : 52 + any(i + 90) * 24)] as const; });
  const craters = Array.from({ length: 9 }, (_, i) => [(any(i + 130) - 0.5) * 220, 14 + any(i + 140) * 26, 4 + any(i + 150) * 9] as const);

  return (c: CanvasRenderingContext2D, t: number) => {
    const [w, h] = DUEL_SIZE;
    c.clearRect(0, 0, w, h);
    c.save();
    // Comes out of the distance and goes back into it.
    c.globalAlpha = smooth(span(t, 0, 1.6)) * (1 - smooth(span(t, DUEL - 1.8, DUEL)));
    const near = mix(0.5, 1, smooth(span(t, 0, 2))) * mix(1, 0.55, smooth(span(t, DUEL - 2.2, DUEL)));
    c.translate(w / 2 + sin(t * 0.4) * 8, 250 + cos(t * 0.6) * 7); c.scale(near, near); c.rotate(sin(t * 0.33) * 0.05);

    const n = Math.floor((t - START) / BEAT), into = (t - START) / BEAT - n, fighting = t > START && t < LAST, split = ending === 1 && t > LAST ? smooth(span(t, LAST, DUEL)) : 0;
    const jump = span(t, FLIP, FLIP + 0.95), crossed = jump > 0.5;
    const swing = (i: number) => {
      if (!fighting) return t <= START ? mix(-1.1, blows[0]! + 0.5, smooth(span(t, 1.4, START))) : 0.5;
      const from = blows[max(0, n)]!, to = blows[n + 1]!, back = 1.25 + any(n + i * 50 + 200) * 0.6;
      return into < 0.55 ? mix(from, to + back, smooth(into / 0.55)) : mix(to + back, to, ((into - 0.55) / 0.45) ** 2);
    };
    const press = sin(t * 0.9) * 16, gap = 37 - (fighting ? cos(into * 2 * PI) * 5 : 0);
    const men = ([0, 1] as const).map((i): Fighter => {
      const side = i ? 1 : -1, k = smooth(jump);
      return { x: mix(side * gap, -side * gap, i ? smooth(span(t, FLIP + 0.1, FLIP + 0.8)) : k) + press, y: i ? 0 : -sin(jump * PI) * 74, face: ((i ? -1 : 1) * (crossed ? -1 : 1)) as 1 | -1, turn: i ? 0 : k * 2 * PI, blade: swing(i), lean: fighting ? 0.14 + sin(into * PI) * -0.16 : 0.05, step: t * 5 + i * 2, color: colors[i]!, on: span(t, 1 + i * 0.35, 1.35 + i * 0.35), free: 0 };
    });
    const [a, b] = men as [Fighter, Fighter];
    if (t > LAST) {
      const k = t - LAST;
      if (ending === 0) {
        // One last mighty swing meets nothing, and off he goes, still swinging.
        b.x += (b.x > press ? 1 : -1) * (k * 26 + k * k * 9); b.y = -k * 34 - k * k * 2; b.turn = k * 3.1; b.blade = 0.5 + sin(k * 9) * 1.4; b.free = 1;
        a.blade = mix(0.5, -1.2, smooth(span(k, 0.5, 1))); a.on = 1 - span(k, 2.4, 2.7); if (k > 1.2) a.free = 2;
      } else for (const m of men) { m.x += (m.x > press ? 1 : -1) * split * 62; m.y -= split * 10; m.blade = 0.4 + sin(t * 9 + m.x) * 1.1; m.lean = 0.22; }
    }

    for (const half of split ? [-1, 1] : [0]) {
      c.save();
      if (half) { c.translate(half * split * 64, -split * 10); c.rotate(half * split * 0.16); c.beginPath(); c.moveTo(0, -60); for (let i = 0; i <= 8; i++) c.lineTo((i % 2 ? 7 : -7), -60 + i * 22); c.lineTo(half * 260, 120); c.lineTo(half * 260, -60); c.closePath(); c.clip(); }
      const shade = c.createLinearGradient(-60, -30, 40, 80);
      shade.addColorStop(0, '#5d567d'); shade.addColorStop(0.35, '#332e4e'); shade.addColorStop(1, '#14122a');
      c.beginPath(); rock.forEach(([x, y], i) => (i ? c.lineTo(x, y + 8) : c.moveTo(x, y + 8))); c.closePath(); c.fillStyle = shade; c.fill();
      c.fillStyle = 'rgba(12,10,30,0.4)'; for (const [x, y, r] of craters) { c.beginPath(); c.ellipse(x, y, r * 1.5, r * 0.7, 0, 0, 7); c.fill(); }
      c.globalCompositeOperation = 'lighter';
      for (const m of men) if (m.free !== 1) { const g = c.createRadialGradient(m.x, 0, 0, m.x, 0, 90); g.addColorStop(0, m.color + '55'); g.addColorStop(1, m.color + '00'); c.globalAlpha *= max(0.05, m.on); c.fillStyle = g; c.save(); c.beginPath(); rock.forEach(([x, y], i) => (i ? c.lineTo(x, y + 8) : c.moveTo(x, y + 8))); c.clip(); c.fillRect(-260, -60, 520, 200); c.restore(); c.globalAlpha /= max(0.05, m.on); }
      c.restore();
    }
    for (const m of men) figure(c, m, t);

    // Sparks where the blades meet.
    const since = fighting && n >= 0 && (jump === 0 || jump === 1) ? into * BEAT : t >= LAST && ending === 1 ? t - LAST : 9;
    if (since < 0.22) {
      const k = 1 - since / 0.22, x = t >= LAST ? 0 : (a.x + b.x) / 2, y = t >= LAST ? 0 : -48 - sin(blows[max(0, n)]!) * 22, r = (t >= LAST ? 90 : 34) * (0.5 + k);
      c.globalCompositeOperation = 'lighter';
      const g = c.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, `rgba(255,255,255,${k})`); g.addColorStop(0.3, `rgba(255,230,190,${k * 0.6})`); g.addColorStop(1, 'rgba(255,190,140,0)');
      c.fillStyle = g; c.fillRect(x - r, y - r, r * 2, r * 2);
      c.strokeStyle = `rgba(255,240,200,${k})`; c.lineWidth = 1.4; c.beginPath();
      for (let i = 0; i < 9; i++) { const d = any(n * 9 + i) * 2 * PI, q = (1 - k) * (24 + any(n + i) * 30); c.moveTo(x + cos(d) * q, y + sin(d) * q); c.lineTo(x + cos(d) * (q + 7), y + sin(d) * (q + 7)); }
      c.stroke();
    }
    c.restore();
  };
}

/** One hooded fighter, about 66 pixels tall, drawn facing right. */
function figure(c: CanvasRenderingContext2D, m: Fighter, t: number) {
  c.save();
  c.translate(m.x, m.y); c.translate(0, -34); c.rotate(m.turn * m.face); c.translate(0, 34); c.scale(m.face, 1); c.rotate(m.lean);
  const flap = sin(t * 6 + m.x) * 3, dark = m.color === '#ff3b30' ? '#0c0a14' : '#3b2a1e', light = m.color === '#ff3b30' ? '#2b2438' : '#7a5b3e';
  c.lineCap = 'round'; c.lineJoin = 'round';
  // Legs, cloak, hood.
  const stride = m.free === 1 ? sin(t * 14) * 9 : sin(m.step) * 4 + 7;
  c.strokeStyle = dark; c.lineWidth = 7; c.beginPath(); c.moveTo(-1, -26); c.lineTo(-stride, -1); c.moveTo(1, -26); c.lineTo(stride, -1); c.stroke();
  const cloth = c.createLinearGradient(-14, 0, 14, 0); cloth.addColorStop(0, dark); cloth.addColorStop(1, light);
  c.fillStyle = cloth; c.beginPath(); c.moveTo(-6, -53); c.quadraticCurveTo(-13, -30, -17 - flap, -9); c.lineTo(-7, -12 + flap * 0.5); c.lineTo(1, -8); c.lineTo(9, -12); c.quadraticCurveTo(9, -34, 6, -53); c.closePath(); c.fill();
  c.beginPath(); c.arc(0, -58, 9.5, 0, 7); c.fill();
  c.fillStyle = m.color === '#ff3b30' ? '#a33' : '#e9b48c'; c.beginPath(); c.ellipse(4, -57, 4.6, 6, 0, 0, 7); c.fill();
  c.fillStyle = '#fff'; c.beginPath(); c.arc(4.4, -59, 2, 0, 7); c.arc(8, -59, 1.8, 0, 7); c.fill();
  c.fillStyle = '#000'; c.beginPath(); c.arc(5.2, -59, 0.9, 0, 7); c.arc(8.6, -59, 0.9, 0, 7); c.fill();
  // Arms and sword.
  const hx = 8 + cos(m.blade) * 9, hy = -44 - sin(m.blade) * 9;
  c.strokeStyle = light; c.lineWidth = 6; c.beginPath(); c.moveTo(-2, -47); c.lineTo(hx, hy); if (m.free) { const wave = m.free === 2 ? sin(t * 11) * 0.5 : sin(t * 15) * 1.2; c.moveTo(-3, -47); c.lineTo(-13 - sin(wave) * 7, -58 - cos(wave) * 7); } c.stroke();
  const long = 46 * m.on, tx = hx + cos(m.blade) * long, ty = hy - sin(m.blade) * long;
  c.strokeStyle = '#aab'; c.lineWidth = 3.5; c.beginPath(); c.moveTo(hx - cos(m.blade) * 5, hy + sin(m.blade) * 5); c.lineTo(hx + cos(m.blade) * 4, hy - sin(m.blade) * 4); c.stroke();
  if (long > 1) {
    c.globalCompositeOperation = 'lighter';
    const alpha = c.globalAlpha, hum = 1 + sin(t * 47) * 0.12;
    for (const [wide, strength, color] of [[26 * hum, 0.05, m.color], [19 * hum, 0.08, m.color], [13 * hum, 0.13, m.color], [8.5, 0.28, m.color], [5, 0.85, m.color], [2.4, 1, '#ffffff']] as const) { c.globalAlpha = alpha * strength; c.strokeStyle = color; c.lineWidth = wide; c.beginPath(); c.moveTo(hx + cos(m.blade) * 6, hy - sin(m.blade) * 6); c.lineTo(tx, ty); c.stroke(); }
  }
  c.restore();
}
