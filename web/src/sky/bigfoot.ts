// Bigfoot wanders in, tears up the guide, notices he is being watched, and tapes it back together.
import { Color, ConeGeometry, DirectionalLight, Group, HemisphereLight, InstancedMesh, Matrix4, MeshStandardMaterial, Object3D, PerspectiveCamera, Quaternion, Scene, Vector3 } from 'three';
import { cardRenderer } from '../films/card.ts';
import { box, group, orb, paint, rod, turned } from '../films/props.ts';
import { fast, keys, mix, rand, slow, smooth, span, spring, surroundings } from '../films/stage.ts';

const { PI, sin, cos, abs, max, min } = Math;
export const VISIT = 15;
/** When he grabs it, tears it, throws it, eats some, is caught, and has tidied up. */
const GRAB = 3, RIP = 3.7, THROW = 4.9, EAT = 7.2, CAUGHT = 9, FIX = 9.9, DONE = 12.3;
const UP = new Vector3(0, 1, 0);
type Side = -1 | 1;

/** Shaggy hair all over a ball. `bare` leaves gaps. */
function fur(count: number, r: number, [sx, sy, sz]: [number, number, number], long: number, bare?: (n: Vector3) => boolean) {
  const mesh = new InstancedMesh(new ConeGeometry(0.075, 1, 5), new MeshStandardMaterial({ roughness: 0.95 }), count);
  const at = new Matrix4(), q = new Quaternion(), n = new Vector3(), way = new Vector3(), tint = new Color();
  let i = 0;
  for (let tries = 0; i < count && tries < count * 5; tries++) {
    // Evenly spread over the ball.
    const y = 1 - 2 * ((tries * 0.7548777) % 1), a = tries * 0.5698403 * 2 * PI;
    n.set(cos(a) * Math.sqrt(1 - y * y), y, sin(a) * Math.sqrt(1 - y * y));
    if (bare?.(n)) continue;
    // Combed down along the skin, standing off it a little.
    way.set(n.x / sx, n.y / sy, n.z / sz).normalize();
    way.multiplyScalar(0.42 + way.y).add(new Vector3(rand(-0.25, 0.25), -1, rand(-0.25, 0.25))).normalize();
    const l = long * rand(0.7, 1.35);
    at.compose(new Vector3(n.x * r * sx, n.y * r * sy, n.z * r * sz).addScaledVector(way, l * 0.3), q.setFromUnitVectors(UP, way), new Vector3(1, l, 1));
    mesh.setMatrixAt(i, at);
    mesh.setColorAt(i++, tint.set('#7a4a26').lerp(new Color(Math.random() < 0.5 ? '#4b2a14' : '#a56a38'), Math.random() * 0.8));
  }
  mesh.count = i;
  mesh.castShadow = true;
  return mesh;
}

const put = <T extends Object3D>(o: T, y: number, z = 0) => { o.position.set(0, y, z); return o; };

/** An arm or a leg: two hairy lengths that bend by themselves to get the end where it should be. */
function limb(length: number, thick: number, end: Object3D, hair: MeshStandardMaterial) {
  const half = () => group(turned(rod(thick, 1, hair, 0, 0.5, 0, thick * 0.9)), put(fur(150, 0.5, [thick * 2.1, 1.04, thick * 2.1], 0.2), 0.5));
  const [a, b] = [segment(half()), segment(half())];
  const joint = orb(thick * 1.05, hair), all = group(a.all, b.all, joint, end);
  return {
    all, end,
    reach(from: Vector3, to: Vector3, bend: Vector3) {
      const way = to.clone().sub(from), d = max(0.01, way.length()), l = max(length, d / 2);
      const side = bend.clone().addScaledVector(way, -bend.dot(way) / (d * d)).normalize();
      const mid = from.clone().addScaledVector(way, 0.5).addScaledVector(side, Math.sqrt(max(0, l * l - d * d / 4)));
      a.lay(from, mid); b.lay(mid, to);
      joint.position.copy(mid); end.position.copy(to);
    },
  };
}
function segment(all: Group) {
  return { all, lay(from: Vector3, to: Vector3) { const way = to.clone().sub(from), l = way.length(); all.position.copy(from); all.quaternion.setFromUnitVectors(UP, way.divideScalar(l)); all.scale.set(1, l, 1); } };
}

/** About 4 tall, standing at 0, looking at +z. */
function bigfoot() {
  const hair = paint('#6b3f20', { roughness: 0.95 }), hide = paint('#c08a5c', { roughness: 0.6 }), dark = paint('#2a1310', { roughness: 0.5 }), white = paint('#ffffff', { roughness: 0.15 }), ink = paint('#10111a', { roughness: 0.2 });
  const eyes = ([-1, 1] as const).map((s) => { const pupil = orb(0.085, ink, 0, 0, 0.15); return { all: group(orb(0.19, white), pupil), pupil, s }; });
  eyes.forEach((e) => e.all.position.set(e.s * 0.19, 0.1, 0.5));
  const brows = ([-1, 1] as const).map((s) => { const b = orb(0.17, paint('#3a200f', { roughness: 0.9 }), s * 0.2, 0.36, 0.56, 1.35, 0.42, 0.6); return b; });
  const mouth = group(orb(0.24, dark), box(0.13, 0.11, 0.05, white, -0.08, 0.12, 0.2), box(0.13, 0.11, 0.05, white, 0.08, 0.12, 0.2), orb(0.13, paint('#e0607a'), 0, -0.1, 0.12, 1.1, 0.6, 1));
  mouth.position.set(0, -0.3, 0.55);
  const face = group(orb(0.46, hide, 0, 0.02, 0.2, 1, 1.05, 0.85), orb(0.33, hide, 0, -0.26, 0.38, 1.2, 0.86, 0.85), orb(0.13, paint('#7c4a35'), 0, -0.07, 0.68, 1.35, 0.8, 0.8), ...eyes.map((e) => e.all), ...brows, mouth);
  const head = group(orb(0.62, hair, 0, 0.12, 0, 1, 1.12, 0.95), orb(0.36, hair, 0, 0.72, -0.06, 0.9, 1, 0.9), fur(520, 0.62, [1, 1.12, 0.95], 0.34, (n) => n.z > 0.45 && n.y < 0.62), put(fur(130, 0.36, [0.9, 1, 0.9], 0.3), 0.72, -0.06), face,
    ...([-1, 1] as const).map((s) => orb(0.17, hide, s * 0.62, 0.05, 0, 0.5, 1, 0.8)));
  const trunk = group(orb(1, hair, 0, 0, 0, 1.02, 1.12, 0.78), fur(1100, 1, [1.02, 1.12, 0.78], 0.42), orb(0.62, hide, 0, 0.12, 0.42, 1, 1.1, 0.72));
  const hand = (s: Side) => group(orb(0.25, hide, 0, 0, 0, 1, 1, 0.75), ...[-0.15, -0.05, 0.05, 0.15].map((x) => orb(0.085, hide, x, 0.22, 0.04, 1, 1.7, 1)), turned(orb(0.085, hide, -s * 0.25, 0.04, 0.05, 1, 1.6, 1), 0, 0, s * 0.8));
  const foot = () => group(orb(0.3, hide, 0, 0.04, 0.26, 1.15, 0.5, 2.1), orb(0.33, hair, 0, 0.12, -0.02, 1, 0.7, 1), ...[-0.24, -0.12, 0, 0.12, 0.24].map((x, i) => orb(i === 0 ? 0.12 : 0.09, hide, x, 0.03, 0.9 - abs(x) * 0.35, 1, 0.9, 1.2)));
  const arms = { [-1]: limb(1, 0.22, hand(-1), hair), 1: limb(1, 0.22, hand(1), hair) } as Record<Side, ReturnType<typeof limb>>;
  const legs = { [-1]: limb(0.62, 0.3, foot(), hair), 1: limb(0.62, 0.3, foot(), hair) } as Record<Side, ReturnType<typeof limb>>;
  const all = group(trunk, head, arms[-1].all, arms[1].all, legs[-1].all, legs[1].all);
  const body = { x: 0, y: 2, lean: 0, roll: 0 };
  return {
    all, head, arms,
    /** Sets the body, so that arms and legs know where they start. */
    body(y: number, lean = 0, roll = 0) { Object.assign(body, { y, lean, roll }); trunk.position.y = y; trunk.rotation.set(lean, 0, roll); head.position.set(-sin(roll) * 1.4, y + 1.38 * cos(roll), 0.18 + sin(lean) * 1.3); },
    hand(s: Side, x: number, y: number, z: number) { arms[s].reach(new Vector3(s * 0.86 - sin(body.roll) * 0.7, body.y + 0.62 + s * sin(body.roll) * 0.8, sin(body.lean) * 0.7), new Vector3(x, y, z), new Vector3(s * 1, -0.7, -0.5)); },
    foot(s: Side, x: number, y: number, z: number, tip = 0) { legs[s].reach(new Vector3(s * 0.42, body.y - 0.72, 0), new Vector3(x, y + 0.22, z), new Vector3(s * 0.25, 0, 1)); legs[s].end.position.y = y + 0.08; legs[s].end.rotation.x = tip; },
    look(x: number, y: number, wide = 1) { for (const e of eyes) { e.pupil.position.set(x * 0.09, y * 0.09, 0.13); e.pupil.scale.setScalar(1 / wide); e.all.scale.setScalar(wide); } },
    brow(up: number, angry: number) { brows.forEach((b, i) => { const s = i ? 1 : -1; b.position.y = 0.36 + up * 0.14; b.rotation.z = s * angry * 0.45; }); },
    gape(open: number, wide = 1) { mouth.scale.set(wide, 0.12 + open * 1.1, 1); },
  };
}

/** A panel cut into torn pieces. The real one stays in its place, unseen, and still works. */
function shreds(target: HTMLElement, layer: HTMLElement) {
  const seen = target.getBoundingClientRect(), [top, left, right, bottom] = [max(0, seen.top), max(0, seen.left), min(innerWidth, seen.right), min(innerHeight, seen.bottom)];
  const w = right - left, h = bottom - top;
  const copy = (from: HTMLElement): HTMLElement => {
    // Rows out of sight only need their height. Channel lists can be long.
    const r = from.getBoundingClientRect(), c = from.cloneNode(false) as HTMLElement;
    c.removeAttribute('id');
    if (from !== target && (r.bottom < 0 || r.top > innerHeight)) { if (r.height) c.style.height = `${r.height}px`; c.style.visibility = 'hidden'; return c; }
    for (const n of from.childNodes) c.append(n instanceof HTMLElement ? copy(n) : n.cloneNode(true));
    return c;
  };
  const whole = copy(target);
  Object.assign(whole.style, { position: 'absolute', left: `${seen.left - left}px`, top: `${seen.top - top}px`, width: `${seen.width}px`, height: `${seen.height}px`, margin: '0', boxSizing: 'border-box' });
  const rows = max(2, min(4, Math.round(h / 110))), edge = (n: number) => (x: number) => sin(x * 0.13 + n * 9) * 5 + sin(x * 0.41 + n * 5) * 4 + sin(x * 1.07 + n) * 2.5;
  /** The outline of a piece: wavy where torn, straight at the panel's own edges. */
  const outline = (col: number, row: number, inset: number) => {
    const p: string[] = [], mid = w / 2, y0 = h * row / rows, y1 = h * (row + 1) / rows, x0 = col ? mid : 0, x1 = col ? w : mid;
    const across = (y: number, n: number, torn: boolean) => (x: number) => y + (torn ? edge(n)(x) : 0), down = (y: number) => edge(3)(y) * 1.6;
    const topAt = across(y0, row + 10 * col, row > 0), lowAt = across(y1, row + 1 + 10 * col, row < rows - 1);
    const N = 26, put = (x: number, y: number) => p.push(`${x.toFixed(1)}px ${y.toFixed(1)}px`);
    const wall = (x: number, y: number) => (x === mid ? mid + down(y) + (col ? inset : -inset) : x);
    for (let i = 0; i <= N; i++) { const x = mix(x0, x1, i / N); put(i % N ? x : wall(x, y0), topAt(x) + (row ? inset : 0)); }
    for (let i = 1; i <= N / 2; i++) { const y = mix(y0, y1, i / (N / 2)); put(wall(x1, y), y); }
    for (let i = N; i >= 0; i--) { const x = mix(x0, x1, i / N); put(i % N ? x : wall(x, y1), lowAt(x) - (row < rows - 1 ? inset : 0)); }
    for (let i = N / 2 - 1; i > 0; i--) { const y = mix(y0, y1, i / (N / 2)); put(wall(x0, y), y); }
    return `polygon(${p.join(',')})`;
  };
  const pieces = Array.from({ length: rows * 2 }, (_, i) => {
    const col = i % 2, row = Math.floor(i / 2), all = document.createElement('div'), paper = document.createElement('div'), front = document.createElement('div');
    const cx = w * (0.25 + col * 0.5), cy = h * (row + 0.5) / rows;
    all.className = 'shred'; paper.className = 'paper'; front.className = 'front';
    Object.assign(all.style, { left: `${left}px`, top: `${top}px`, width: `${w}px`, height: `${h}px`, transformOrigin: `${cx}px ${cy}px` });
    paper.style.clipPath = outline(col, row, 0); front.style.clipPath = outline(col, row, 3);
    front.append(i ? whole.cloneNode(true) : whole);
    all.append(paper, front); layer.append(all);
    const home = { x: left + cx, y: top + cy };
    return { col, row, home, start: null as { x: number; y: number; turn: number } | null, set(x: number, y: number, turn: number, size = 1) { all.style.transform = `translate(${x - home.x}px, ${y - home.y}px) rotate(${turn}rad) scale(${size})`; }, torn(on: boolean) { paper.style.visibility = on ? '' : 'hidden'; if (!on) front.style.clipPath = outline(col, row, -1); else front.style.clipPath = outline(col, row, 3); } };
  });
  for (const f of layer.querySelectorAll<HTMLElement>('.front > *')) f.scrollTop = target.scrollTop;
  return { pieces, rows, left, top, w, h };
}

/** Sets the visit up over a panel. Throws without a graphics card. */
export function visit(target: HTMLElement) {
  const layer = document.createElement('div'), canvas = document.createElement('canvas');
  layer.className = 'visitor'; layer.setAttribute('aria-hidden', 'true'); layer.inert = true;
  (document.fullscreenElement ?? document.body).append(layer);
  let renderer: ReturnType<typeof cardRenderer>;
  try { renderer = cardRenderer(canvas); } catch (err) { layer.remove(); throw err; }
  const sheet = shreds(target, layer), { pieces } = sheet;
  layer.append(canvas);
  const before = target.style.opacity;
  target.style.opacity = '0';

  const vw = innerWidth, vh = innerHeight, scene = new Scene(), camera = new PerspectiveCamera(28, vw / vh, 0.1, 200), him = bigfoot(), sun = new DirectionalLight('#ffe9c8', 2.7), rim = new DirectionalLight('#7f8cff', 2.4);
  // Tall enough to take hold of the panel, and never most of the window.
  const scale = min(0.66 * vh, max(300, sheet.h * 0.95)) / 4.4, tall = vh / scale;
  camera.position.set(0, tall / 2 - 0.12, tall / 2 / Math.tan(14 * PI / 180)); camera.updateMatrixWorld();
  sun.position.set(4, 8, 9); rim.position.set(-6, 5, -6);
  scene.add(him.all, sun, rim, new HemisphereLight('#ccd6ff', '#4a3a55', 1.1));
  scene.environment = surroundings(renderer); scene.environmentIntensity = 0.35;
  renderer.setPixelRatio(min(devicePixelRatio, 1.5)); renderer.setSize(vw, vh, false);

  const pixels = (v: Vector3) => { const p = v.clone().project(camera); return { x: (p.x + 1) / 2 * vw, y: (1 - p.y) / 2 * vh }; };
  /** The place in front of him that covers a pixel. */
  const world = (x: number, y: number, z: number) => { const v = new Vector3(x / vw * 2 - 1, 1 - y / vh * 2, 0.5).unproject(camera).sub(camera.position); return camera.position.clone().addScaledVector(v, (z - camera.position.z) / v.z); };
  const mid = sheet.left + sheet.w / 2, wx = (mid - vw / 2) / scale, from = mid < vw / 2 ? -1 : 1, away = from * (vw / 2 / scale + 2);
  const grabY = max(1.5, min(3, world(mid, sheet.top + sheet.h * 0.42, 1).y));

  const lands = pieces.map((p, i) => ({ x: max(60, min(vw - 60, p.home.x + (p.col ? 1 : -1) * rand(60, 330))), y: vh - rand(24, 70), turn: rand(-2.4, 2.4), up: rand(0.25, 0.55) * vh, late: i * 0.03, dx: rand(-7, 7), dy: rand(-5, 5), tilt: rand(-0.055, 0.055) }));
  const EATEN = 2, fixAt = (i: number) => FIX + 0.12 + i * 0.21;
  const { rows } = sheet, tapes = Array.from({ length: rows * 2 - 1 }, (_, i) => {
    const el = document.createElement('div'), row = i < rows ? (i + 0.5) / rows : (i - rows + 1) / rows;
    el.className = 'tape'; if (i === 1) el.textContent = 'good as new';
    Object.assign(el.style, { left: `${sheet.left + sheet.w * (i < rows ? 0.5 : i % 2 ? 0.24 : 0.76)}px`, top: `${sheet.top + sheet.h * row}px` });
    layer.insertBefore(el, canvas);
    return { el, at: fixAt(i) + 0.3, turn: rand(-0.35, 0.35) + (i < rows ? 0 : PI / 2) };
  });
  let torn: boolean | null = null;

  function draw(t: number) {
    // Where he is, and which way he faces.
    const [x, face] = keys(t, [[0, away, -from * 1.4], [1.9, wx, -from * 1.4], [2.35, wx, 0], [DONE + 0.75, wx, 0], [DONE + 1, wx, from * 1.4], [VISIT - 0.3, away, from * 1.4]], (k) => k) as [number, number];
    const walking = t < 1.95, leaving = t > DONE + 0.85, stride = walking ? t * 7.2 : t * 19;
    him.all.position.set(x, 0, 0); him.all.rotation.y = face;
    const jumping = t > THROW + 0.35 && t < EAT - 0.3, hop = jumping ? abs(sin((t - THROW - 0.35) * 5.4)) : 0;
    let y = 2 + hop * 0.75, lean = 0.06, roll = 0;
    if (walking) { y = 1.96 + abs(sin(stride)) * 0.1; lean = 0.2; roll = sin(stride) * 0.07; }
    if (leaving) { y = 1.95 + abs(sin(stride)) * 0.18; lean = 0.42; }
    if (t > RIP - 0.55 && t < RIP) { y = 1.86; lean = 0.2; roll = sin(t * 70) * 0.03; }
    if (jumping) roll = sin((t - THROW) * 5.4) * 0.16;
    if (t > FIX && t < DONE) { roll = sin(t * 15) * 0.09; y = 1.95; }
    him.body(y, lean, roll);

    // Feet.
    for (const s of [-1, 1] as const) {
      if (walking || leaving) { const a = stride + (s > 0 ? PI : 0), r = leaving ? 0.75 : 0.62; him.foot(s, s * 0.36, max(0, sin(a)) * (leaving ? 0.6 : 0.42), cos(a) * -r, max(0, sin(a)) * 0.5); } else him.foot(s, s * 0.55, hop * 0.85, 0.05, hop * 0.5);
    }

    // Hands, from one job to the next. In his own space, except where they hold a piece.
    const apart = fast(span(t, RIP, RIP + 0.35)), hold = (s: Side): [number, number, number] => [s * (0.3 + apart * 1.95), grabY + apart * 0.35 + (t > RIP ? 0 : sin(t * 60) * 0.03 * span(t, GRAB, RIP)), 1.05 - apart * 0.35];
    const rest = (s: Side): [number, number, number] => { const a = walking || leaving ? sin(stride + (s > 0 ? 0 : PI)) : 0; return [s * 1.2, 1.35 + abs(a) * 0.15, (walking || leaving ? -a * 0.85 : 0.15)]; };
    const target = (s: Side): [number, number, number] => {
      if (t < 2.3) return rest(s);
      if (t < GRAB) { const k = smooth(span(t, 2.45, GRAB)), a = rest(s), b = hold(s); return [mix(a[0], b[0], k), mix(a[1], b[1], k) + sin(k * PI) * 0.3, mix(a[2], b[2], k)]; }
      if (t < THROW) { const k = smooth(span(t, THROW - 0.45, THROW - 0.1)), a = hold(s); return [mix(a[0], s * 1.5, k), mix(a[1], 3.9, k), mix(a[2], 0.5, k)]; }
      if (t < EAT - 0.3) { const p = (t - THROW) * 13 + (s > 0 ? PI : 0); return t > THROW + 1.3 ? [s * 0.42, y + 0.35 + sin(p) * 0.12, 1.05 + max(0, sin(p)) * 0.45] : [s * (1.5 + sin(p) * 0.25), 3.5 + cos(p) * 0.35, 0.5]; } // Waves them about, then beats his chest.
      if (t < CAUGHT) {
        if (s === -1) { const k = smooth(span(t, EAT, EAT + 0.4)); return [mix(-1.2, -1.3, k), mix(1.4, 1.5, k), 0.4]; }
        const [hx, hy, hz] = keys(t, [[EAT - 0.3, 1.2, 2.4, 0.6], [EAT + 0.2, 1.5, 0.7, 0.9], [EAT + 0.65, 0.12, 3.05, 1.15], [EAT + 1.2, 0.12, 3.05, 1.15], [EAT + 1.45, 1.2, 1.4, 0.4]]) as [number, number, number]; return [hx, hy, hz];
      }
      if (t < FIX) return [s * (1.2 - 0.75 * spring(span(t, CAUGHT + 0.15, CAUGHT + 0.45))), mix(1.4, 2.95, spring(span(t, CAUGHT + 0.15, CAUGHT + 0.45))), 0.95]; // Both hands to his mouth.
      if (t < DONE) {
        // Each hand in turn slaps a piece back on.
        const i = pieces.findIndex((p, n) => (p.col ? 1 : -1) === s && fixAt(n) + 0.24 > t), p = pieces[i < 0 ? pieces.length - (s > 0 ? 1 : 2) : i]!;
        const v = world(p.home.x, p.home.y, 1.1), out = Math.hypot(v.x - x, v.y - 2.6), k = min(1, 2.1 / max(0.1, out)), beat = abs(sin((t - FIX) * PI / 0.42 + (s > 0 ? PI / 2 : 0)));
        return [(v.x - x) * k + s * 0.2, max(0.5, 2.6 + (v.y - 2.6) * k) + sin(t * 31 + s) * 0.12, 0.95 + beat * 0.35];
      }
      if (leaving) return rest(s);
      const k = spring(span(t, DONE, DONE + 0.3)); return s > 0 ? [mix(1.2, 1.35, k), mix(1.6, 3, k), 0.9] : [-1.15, 1.75, 0.35]; // Ta-da.
    };
    for (const s of [-1, 1] as const) { him.hand(s, ...target(s)); him.arms[s].end.rotation.set(t > THROW && t < EAT ? 0 : -0.25, 0, walking || leaving ? PI : t > GRAB && t < THROW ? -s * 0.4 : 0); }

    // Face.
    const caught = t > CAUGHT && t < FIX, angry = t > GRAB && t < EAT - 0.2, chewing = t > EAT + 0.75 && t < CAUGHT - 0.35;
    him.head.rotation.set(angry ? -0.12 + sin(t * 23) * 0.05 : 0.05, walking ? from * (t > 0.75 && t < 1.55 ? smooth(span(t, 0.75, 1)) * (1 - smooth(span(t, 1.35, 1.55))) * 1.25 : 0) : leaving ? 0 : t > 2.3 && t < GRAB ? sin(t * 5) * 0.4 : t > FIX && t < DONE ? sin(t * 9) * 0.35 : 0, caught ? 0.06 : 0);
    him.look(t > FIX && t < DONE ? sin(t * 15) : t > 2.4 && t < GRAB ? 0.5 : 0, t > 2.4 && t < GRAB ? -0.8 : 0, caught ? 1.35 : 1);
    him.brow(caught ? 1.4 : t > DONE ? 0.7 : 0, angry ? 1 : caught ? -0.8 : 0);
    him.gape(t > RIP && t < EAT - 0.3 ? 0.75 + sin(t * 19) * 0.25 : t > GRAB && t < RIP ? 0.25 : t > EAT + 0.35 && t < EAT + 0.75 ? 1 : chewing ? abs(sin(t * 14)) * 0.45 : caught ? 0.5 : t > DONE ? 0.35 : 0.08, caught ? 0.6 : t > DONE || (t > GRAB && t < RIP) ? 1.5 : 1.1);

    // The panel.
    him.all.updateMatrixWorld(true);
    const held = ([-1, 1] as const).map((s) => pixels(him.arms[s].end.getWorldPosition(new Vector3())));
    const grabbed = ([-1, 1] as const).map((s) => pixels(new Vector3(wx + s * 0.3, grabY, 1.05)));
    const now = t > RIP;
    if (now !== torn) { torn = now; for (const p of pieces) p.torn(now); }
    const thud = walking ? max(0, cos(stride * 2)) ** 8 * 3 * span(t, 0.4, 1.9) : t > RIP - 0.55 && t < RIP ? sin(t * 90) * 3 : 0;
    const swung = pieces.map((p) => {
      const s = p.col, h = held[s]!, g = grabbed[s]!, turn = (s ? 1 : -1) * apart * 0.3 + (t > THROW - 0.45 ? (s ? 1 : -1) * smooth(span(t, THROW - 0.45, THROW)) * 0.5 : 0) + (t > RIP ? sin(t * 9 + p.row) * 0.03 : 0);
      const dx = p.home.x - g.x, dy = p.home.y - g.y;
      return { x: h.x + dx * cos(turn) - dy * sin(turn), y: h.y + dx * sin(turn) + dy * cos(turn), turn };
    });
    pieces.forEach((p, i) => {
      const l = lands[i]!, back = smooth(span(t, fixAt(i), fixAt(i) + 0.24));
      if (t < RIP) return p.set(p.home.x, p.home.y + thud, 0);
      if (t < THROW) return p.set(swung[i]!.x, swung[i]!.y, swung[i]!.turn);
      const k = span(t, THROW + l.late, THROW + l.late + 1.15), from = p.start ??= swung[i]!;
      let px = mix(from.x, l.x, k), py = mix(from.y, l.y, k < 0.7 ? slow(k / 0.7) : 1) - sin(min(1, k / 0.7) * PI) * l.up + (k > 0.7 ? -sin((k - 0.7) / 0.3 * PI) * 26 : 0), turn = mix(from.turn, l.turn, fast(k)), size = mix(1, 0.62, k);
      if (jumping && k === 1) py -= max(0, cos((t - THROW - 0.35) * 10.8)) * 9;
      if (i === EATEN && t > EAT + 0.2) { const h = held[1]!, bite = span(t, EAT + 0.65, EAT + 0.95); px = mix(px, h.x, span(t, EAT + 0.2, EAT + 0.3)); py = mix(py, h.y, span(t, EAT + 0.2, EAT + 0.3)); turn = t * 0.8; size = 0.62 * (1 - bite) * mix(1, 0.7, span(t, EAT + 0.2, EAT + 0.6)); }
      p.set(mix(px, p.home.x + l.dx, back), mix(py, p.home.y + l.dy, back) - sin(back * PI) * 60, mix(turn, l.tilt, back), mix(size, 1, back));
    });
    for (const a of tapes) { const k = spring(span(t, a.at, a.at + 0.18)); a.el.style.transform = `translate(-50%, -50%) rotate(${a.turn}rad) scale(${k})`; }
    renderer.render(scene, camera);
  }
  let open = true;
  return {
    draw,
    ready: () => { draw(0); return renderer.compileAsync(scene, camera); },
    /** Puts everything back as it was. */
    close() { if (!open) return; open = false; target.style.opacity = before; layer.remove(); renderer.dispose(); renderer.forceContextLoss(); },
  };
}
