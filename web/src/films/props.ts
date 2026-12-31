// Everything that appears in the films, built from simple solids. Characters face the viewer (+z) and stand at y = 0.
import {
  BoxGeometry, BufferGeometry, CanvasTexture, CapsuleGeometry, ConeGeometry, CylinderGeometry, DoubleSide, ExtrudeGeometry, Group, LatheGeometry, Material, Mesh,
  MeshBasicMaterial, MeshStandardMaterial, Object3D, Path, PlaneGeometry, RepeatWrapping, Shape, SphereGeometry, SRGBColorSpace, TorusGeometry, Vector2, type MeshStandardMaterialParameters,
} from 'three';

export const paint = (color: string, more: MeshStandardMaterialParameters = {}) => new MeshStandardMaterial({ color, roughness: 0.32, ...more });
export const chrome = (color: string) => paint(color, { metalness: 1, roughness: 0.16 });
export const lit = (color: string, opacity = 1) => new MeshBasicMaterial({ color, transparent: opacity < 1, opacity, depthWrite: opacity === 1, side: DoubleSide });

export function part(shape: BufferGeometry, look: Material | Material[], x = 0, y = 0, z = 0): Mesh {
  const m = new Mesh(shape, look);
  m.position.set(x, y, z);
  m.castShadow = m.receiveShadow = true;
  return m;
}
export const box = (w: number, h: number, d: number, look: Material, x = 0, y = 0, z = 0) => part(new BoxGeometry(w, h, d), look, x, y, z);
export const orb = (r: number, look: Material, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1) => { const m = part(new SphereGeometry(r, 28, 20), look, x, y, z); m.scale.set(sx, sy, sz); return m; };
export const rod = (r: number, length: number, look: Material, x = 0, y = 0, z = 0, r2 = r) => part(new CylinderGeometry(r2, r, length, 24), look, x, y, z);
export const cone = (r: number, h: number, look: Material, x = 0, y = 0, z = 0) => part(new ConeGeometry(r, h, 20), look, x, y, z);
export const hoop = (r: number, thick: number, look: Material, x = 0, y = 0, z = 0, arc = Math.PI * 2) => part(new TorusGeometry(r, thick, 12, 40, arc), look, x, y, z);
export const group = (...parts: Object3D[]) => { const g = new Group(); if (parts.length) g.add(...parts); return g; };
export const turned = <T extends Object3D>(o: T, x = 0, y = 0, z = 0) => { o.rotation.set(x, y, z); return o; };

export function drawing(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  draw(canvas.getContext('2d')!);
  const t = new CanvasTexture(canvas);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
/** A flat sign with words on it. */
export const sign = (text: string, w: number, h: number, back: string, ink: string) => {
  const map = drawing(512, Math.round((512 * h) / w), (c) => {
    const { width, height } = c.canvas;
    c.fillStyle = back; c.fillRect(0, 0, width, height);
    c.strokeStyle = ink; c.lineWidth = 14; c.strokeRect(14, 14, width - 28, height - 28);
    c.fillStyle = ink; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.font = `900 ${height * 0.6}px "Archivo Variable", sans-serif`;
    c.fillText(text, width / 2, height * 0.54, width - 60);
  });
  return box(w, h, 0.12, new MeshStandardMaterial({ map, roughness: 0.5 }));
};

const leather = () => drawing(1024, 512, (c) => {
  c.fillStyle = '#9c4a1a'; c.fillRect(0, 0, 1024, 512);
  for (let i = 0; i < 5000; i++) { c.fillStyle = i % 2 ? '#7d380f55' : '#b8622d55'; c.fillRect(Math.random() * 1024, Math.random() * 512, 3, 3); }
  c.fillStyle = '#fff';
  c.fillRect(0, 105, 1024, 34); c.fillRect(0, 373, 1024, 34);
  c.fillStyle = '#5b260a';
  for (let i = 0; i < 4; i++) c.fillRect(i * 256 - 2, 0, 5, 512);
  c.fillStyle = '#fff'; // Laces, at the back.
  c.fillRect(505, 170, 14, 172);
  for (let i = 0; i < 7; i++) c.fillRect(478, 176 + i * 25, 68, 11);
});
const profile = Array.from({ length: 33 }, (_, i) => { const a = (i / 32 - 0.5) * Math.PI; return new Vector2(0.62 * Math.max(0, Math.cos(a)) ** 1.2, Math.sin(a) * 1.02); });
const skin = () => part(new LatheGeometry(profile, 40), new MeshStandardMaterial({ map: leather(), roughness: 0.42 }));

/** A football, two long, pointing along z. */
export function ball() {
  const inner = skin();
  inner.rotation.y = Math.PI; // Laces up.
  return Object.assign(group(turned(group(inner), -Math.PI / 2)), { spin: (a: number) => { inner.rotation.y = a; } });
}

const WHITE = '#ffffff', INK = '#11131f';
export type Side = -1 | 1;

export interface Player extends Group {
  /** Everything, turning about the hips. */
  core: Group;
  /** From the hips up. */
  chest: Group;
  head: Group;
  /** What covers the legs' top, for the one who loses it. */
  pants: Group;
  /** The forearm and hand, to put something in. */
  fist(side: Side): Group;
  /** The upper arm. */
  sleeve(side: Side): Group;
  /** Raised forward, held out to the side, and bent at the elbow. */
  arm(side: Side, raise: number, out?: number, bend?: number): void;
  /** Raised forward and bent at the knee. */
  leg(side: Side, lift: number, bend?: number, out?: number): void;
  /** Shows a ball in the right hand. */
  has(ball: boolean): void;
  stand(): void;
  run(phase: number, effort?: number): void;
  flail(t: number): void;
  cheer(t: number): void;
  dance(t: number, move: number): void;
  /** Tips over by `k`: 1 lies on the face, -1 on the back. */
  fall(k: number): void;
  /** Stars around the head, and eyes that roll. */
  dizzy(t: number, on: boolean): void;
  stare(x: number, y: number): void;
  gape(open: number): void;
}
export interface Build { color: string; number?: number; pants?: string; size?: 'normal' | 'big' | 'slim'; referee?: boolean; skin?: string; /** In uniform, with a steel helmet. */ soldier?: boolean; /** A soldier without helmet, straps or pack. */ bare?: boolean }

const SKINS = ['#e9b48c', '#8d5a3b', '#c98f66', '#6b4029', '#f0c3a0'];
let turn = 0;

/** A football player with big pads, thin legs and not much grace. */
export function player({ color, number = 1 + Math.floor(Math.random() * 98), pants = '#f2f3f8', size = 'normal', referee = false, soldier = false, bare = false, skin: tone = SKINS[turn++ % SKINS.length]! }: Build): Player {
  const wide = size === 'big' ? 1.42 : size === 'slim' ? 0.8 : 1;
  const flesh = paint(tone, { roughness: 0.55 }), cloth = paint(referee ? '#f6f6fa' : color, { roughness: 0.45 }), white = paint(WHITE), black = paint(INK, { roughness: 0.15 });
  const legwear = paint(referee ? '#f6f6fa' : pants, { roughness: 0.5 }), sock = paint(referee ? INK : color, { roughness: 0.5 });
  const shirt = new MeshStandardMaterial({ roughness: 0.45, map: drawing(1024, 512, (c) => {
    c.fillStyle = referee ? '#fbfbff' : color; c.fillRect(0, 0, 1024, 512);
    if (soldier) { c.fillStyle = '#4a3a22'; c.fillRect(0, 395, 1024, 44); if (!bare) for (const x of [150, 330, 700, 840]) c.fillRect(x, 0, 26, 420); c.fillStyle = '#d8b04a'; for (let i = 0; i < 4; i++) c.fillRect(248, 130 + i * 62, 18, 18); return; }
    if (referee) { c.fillStyle = INK; for (let i = 0; i < 16; i++) c.fillRect(i * 64, 0, 32, 512); return; }
    c.fillStyle = WHITE; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = '900 190px "Archivo Variable", sans-serif'; c.strokeStyle = INK; c.lineWidth = 12; c.lineJoin = 'round';
    for (const x of [256, 768]) { c.strokeText(String(number), x, 250); c.fillText(String(number), x, 250); }
  }) });

  const googly = group(), pupils: Mesh[] = [];
  for (const x of [-0.17, 0.17]) { const p = orb(0.075, black, x, 0.06, 0.52); pupils.push(p); googly.add(orb(0.155, white, x, 0.05, 0.42), p); }
  const mouth = orb(0.13, paint('#5a0d12'), 0, -0.27, 0.42, 1, 0.35, 0.5);
  const head = group(orb(0.45, flesh), orb(0.1, flesh, 0, -0.09, 0.5, 1, 0.9, 1.2), googly, mouth,
    turned(box(0.22, 0.05, 0.05, black, -0.17, 0.25, 0.47), 0, 0, 0.22), turned(box(0.22, 0.05, 0.05, black, 0.17, 0.25, 0.47), 0, 0, -0.22));
  if (referee) head.add(orb(0.47, black, 0, 0.12, -0.03, 1, 0.82, 1), box(0.6, 0.05, 0.42, black, 0, 0.27, 0.5));
  else if (soldier && !bare) {
    const steel = paint(color, { roughness: 0.6, side: DoubleSide });
    head.add(part(new SphereGeometry(0.62, 28, 12, 0, Math.PI * 2, 0, Math.PI * 0.5), steel, 0, 0.12, -0.02), part(new CylinderGeometry(0.64, 0.76, 0.1, 28, 1, true), steel, 0, 0.09, 0), turned(hoop(0.46, 0.022, black, 0, -0.06, 0.02), 0, Math.PI / 2, 0));
  } else if (!soldier) {
    const glossy = paint(color, { roughness: 0.1, side: DoubleSide }), bar = chrome('#e8ecf7');
    head.add(part(new SphereGeometry(0.56, 32, 14, 0, Math.PI * 2, 0, Math.PI * 0.37), glossy), part(new SphereGeometry(0.56, 32, 14, Math.PI / 2 + 0.98, Math.PI * 2 - 1.96, Math.PI * 0.37, Math.PI * 0.33), glossy),
      turned(part(new TorusGeometry(0.555, 0.055, 6, 32, Math.PI * 0.78), white), 0, -Math.PI / 2, 0.45),
      ...[-0.17, -0.36].map((y) => turned(hoop(0.57, 0.03, bar, 0, y, 0.1, Math.PI), Math.PI / 2)), turned(hoop(0.2, 0.03, bar, 0, -0.26, 0.5, Math.PI), 0, -Math.PI / 2, -Math.PI / 2));
  }
  const stars = group(...Array.from({ length: 5 }, (_, i) => orb(0.09, lit('#ffd23f'), Math.cos(i * 1.257) * 0.75, 0.72, Math.sin(i * 1.257) * 0.75)));
  stars.visible = false;
  head.add(stars);
  head.position.y = 1.42;

  const chest = group(orb(0.52, shirt, 0, 0.5, 0, wide, 1.02, 0.78 * wide), head);
  if (bare) chest.add(rod(0.2, 0.2, flesh, 0, 1.02, 0));
  else if (soldier) chest.add(rod(0.2, 0.2, flesh, 0, 1.02, 0), box(0.62, 0.62, 0.3, legwear, 0, 0.55, -0.55));
  else if (!referee) chest.add(orb(0.46, cloth, 0, 0.86, 0, 1.5 * Math.max(1, wide * 0.85), 0.58, 0.95), rod(0.2, 0.2, flesh, 0, 1.02, 0));
  const reach = (referee || soldier ? 0.52 : 0.66) * Math.max(0.92, wide * 0.86);
  const makeArm = (side: Side) => {
    const hand = orb(0.15, referee || soldier ? flesh : white, 0, -0.44, 0);
    const fore = group(part(new CapsuleGeometry(0.095, 0.28, 6, 12), flesh, 0, -0.2, 0), hand);
    fore.position.y = -0.42;
    const upper = group(part(new CapsuleGeometry(0.16, 0.2, 6, 12), referee ? shirt : cloth, 0, -0.12, 0), part(new CapsuleGeometry(0.1, 0.24, 6, 12), flesh, 0, -0.27, 0), fore);
    upper.position.set(side * reach, 0.86, 0);
    chest.add(upper);
    return { upper, fore };
  };
  const arms = { [-1]: makeArm(-1), 1: makeArm(1) } as Record<Side, ReturnType<typeof makeArm>>;
  const held = ball();
  held.scale.setScalar(0.36);
  held.position.set(0, -0.5, 0.12);
  held.visible = false;
  arms[1].fore.add(held);

  const seat = orb(0.44, legwear, 0, 0.04, 0, wide * 0.98, 0.72, 0.85 * Math.max(1, wide * 0.9));
  const shorts = group(seat);
  const makeLeg = (side: Side) => {
    const shin = group(part(new CapsuleGeometry(0.1, 0.26, 6, 12), sock, 0, -0.2, 0), orb(0.17, paint(referee ? INK : '#22242f'), 0, -0.44, 0.09, 0.85, 0.62, 1.55));
    shin.position.y = -0.44;
    const cover = part(new CapsuleGeometry(0.165, 0.26, 6, 12), legwear, 0, -0.2, 0);
    const thigh = group(cover, shin);
    thigh.position.set(side * 0.22 * Math.max(1, wide * 0.95), 0, 0);
    return { thigh, shin, cover };
  };
  const legs = { [-1]: makeLeg(-1), 1: makeLeg(1) } as Record<Side, ReturnType<typeof makeLeg>>;
  const core = group(chest, shorts, legs[-1].thigh, legs[1].thigh);
  core.position.y = 1;

  const p: Player = Object.assign(group(core), {
    core, chest, head, pants: shorts,
    fist: (side: Side) => arms[side].fore,
    sleeve: (side: Side) => arms[side].upper,
    arm(side: Side, raise: number, out = 0.15, bend = 0.2) { arms[side].upper.rotation.set(-raise, 0, side * out); arms[side].fore.rotation.x = -bend; },
    leg(side: Side, lift: number, bend = 0, out = 0.04) { legs[side].thigh.rotation.set(-lift, 0, side * out); legs[side].shin.rotation.x = bend; },
    has(b: boolean) { held.visible = b; },
    stand() { core.position.set(0, 1, 0); core.rotation.set(0, 0, 0); chest.rotation.set(0, 0, 0); head.rotation.set(0, 0, 0); for (const s of [-1, 1] as const) { p.arm(s, 0.1, 0.25, 0.35); p.leg(s, 0); } },
    run(phase: number, effort = 1) {
      p.stand();
      for (const s of [-1, 1] as const) { const a = phase + (s > 0 ? Math.PI : 0); p.leg(s, 0.2 + Math.sin(a) * 1.05 * effort, 0.25 + Math.max(0, Math.cos(a)) * 1.35 * effort); p.arm(s, -Math.sin(a) * 1.15 * effort, 0.25, 1.5); }
      chest.rotation.set(0.24 * effort, Math.sin(phase) * 0.22, Math.sin(phase) * 0.12);
      head.rotation.set(-0.2 * effort, 0, -Math.sin(phase) * 0.18);
      core.position.y = 0.96 + Math.abs(Math.cos(phase)) * 0.14 * effort;
    },
    flail(t: number) {
      for (const s of [-1, 1] as const) { p.arm(s, 1.6 + Math.sin(t * 19 + s) * 1.5, 0.9 + Math.sin(t * 13 + s * 2) * 0.6, 0.6 + Math.sin(t * 23) * 0.5); p.leg(s, 0.4 + Math.sin(t * 17 + s * 1.6) * 0.95, 0.7 + Math.sin(t * 21 + s) * 0.6, 0.3); }
      head.rotation.z = Math.sin(t * 16) * 0.35;
      p.gape(1);
    },
    cheer(t: number) {
      p.stand();
      const s = Math.sin(t * 11);
      p.arm(-1, 2.75, 0.45 + s * 0.2, 0.2); p.arm(1, 2.75, 0.45 - s * 0.2, 0.2);
      core.rotation.z = Math.sin(t * 5.5) * 0.12;
      core.position.y = 1 + Math.abs(s) * 0.16;
      for (const k of [-1, 1] as const) p.leg(k, Math.abs(s) * 0.25, Math.abs(s) * 0.5, 0.15);
      p.gape(0.9);
    },
    dance(t: number, move: number) {
      p.stand();
      const b = t * 8.5, s = Math.sin(b), c = Math.cos(b);
      p.gape(0.5 + 0.4 * Math.abs(s));
      if (move % 5 === 0) { // The floss.
        const f = Math.sin(b * 1.2);
        core.position.x = f * 0.2; chest.rotation.z = -f * 0.2;
        for (const k of [-1, 1] as const) { arms[k].upper.rotation.set(Math.cos(b * 0.6) > 0 ? -0.35 : 0.35, 0, f * 0.95); arms[k].fore.rotation.x = 0; p.leg(k, 0.15, 0.3, 0.14); }
      } else if (move % 5 === 1) { // The chicken.
        const flap = Math.abs(Math.sin(b * 1.5));
        for (const k of [-1, 1] as const) { p.arm(k, 0.2, 0.5 + flap * 0.95, 2.2); p.leg(k, 0.55 + 0.3 * s * k, 0.95, 0.3); }
        core.position.y = 0.86 + flap * 0.08; head.rotation.x = c * 0.35; chest.rotation.x = 0.35;
      } else if (move % 5 === 2) { // High knees.
        for (const k of [-1, 1] as const) { p.leg(k, Math.max(0, s * k) * 1.7, Math.max(0, s * k) * 1.8, 0.1); p.arm(k, 1.6 + s * k * 0.5, 0.2, 1.4); }
        core.position.y = 1 + Math.abs(c) * 0.12; chest.rotation.y = s * 0.35;
      } else if (move % 5 === 3) { // The sprinkler.
        const sweep = ((t * 1.1) % 1) * 2.2 - 1.1;
        p.arm(1, 1.55, 0.1, 0); p.arm(-1, 2.6, 0.7, 2.1); chest.rotation.y = -sweep + Math.sin(t * 40) * 0.05;
        for (const k of [-1, 1] as const) p.leg(k, 0.25, 0.5, 0.25);
        core.position.y = 0.92;
      } else { // Hips.
        p.arm(1, 2.6 + s * 0.3, 0.6, 0); p.arm(-1, -0.2, 0.75, 1.5);
        core.position.x = s * 0.24; core.rotation.z = -s * 0.14; chest.rotation.z = s * 0.3;
        for (const k of [-1, 1] as const) p.leg(k, 0.1, 0.25 + Math.max(0, s * k) * 0.5, 0.28);
      }
    },
    fall(k: number) { core.rotation.x = k * 1.5; core.position.y = 1 - Math.abs(k) * 0.52; },
    dizzy(t: number, on: boolean) { stars.visible = on; stars.rotation.y = t * 6; if (on) p.stare(Math.cos(t * 13) * 0.06, Math.sin(t * 13) * 0.06); else p.stare(0, 0); },
    stare(x: number, y: number) { pupils.forEach((o, i) => { o.position.x = (i ? 0.17 : -0.17) + x; o.position.y = 0.06 + y; }); },
    gape(open: number) { mouth.scale.set(1 + open * 0.25, 0.35 + open * 1.1, 0.5); },
  });
  if (size === 'big') p.scale.setScalar(1.18); else if (size === 'slim') p.scale.setScalar(0.94);
  p.stand();
  return p;
}
/** A helmet that has lost its head. */
export function helmetOnly(color: string) {
  const glossy = paint(color, { roughness: 0.1, side: DoubleSide }), bar = chrome('#e8ecf7');
  return group(part(new SphereGeometry(0.56, 32, 20, Math.PI / 2 + 0.98, Math.PI * 2 - 1.96, 0, Math.PI * 0.7), glossy), part(new SphereGeometry(0.56, 32, 14, 0, Math.PI * 2, 0, Math.PI * 0.37), glossy),
    turned(part(new TorusGeometry(0.555, 0.055, 6, 32, Math.PI * 0.78), paint(WHITE)), 0, -Math.PI / 2, 0.45), ...[-0.17, -0.36].map((y) => turned(hoop(0.57, 0.03, bar, 0, y, 0.1, Math.PI), Math.PI / 2)));
}
export const cleat = () => group(orb(0.17, paint('#22242f'), 0, 0, 0, 0.85, 0.62, 1.55), ...[-0.12, 0.02, 0.16].map((z) => cone(0.03, 0.08, paint(WHITE), 0, -0.12, z)));
export const boxers = () => { const map = drawing(256, 128, (c) => { c.fillStyle = WHITE; c.fillRect(0, 0, 256, 128); c.fillStyle = '#ff3f6c'; for (let i = 0; i < 40; i++) { c.beginPath(); c.arc((i % 8) * 32 + ((i >> 3) % 2) * 16, (i >> 3) * 28 + 10, 8, 0, 7); c.fill(); } }); return new MeshStandardMaterial({ map, roughness: 0.6 }); };

export function goalpost() {
  const y = paint('#ffd21f', { roughness: 0.25 });
  return group(rod(0.16, 3, y, 0, 1.5, 0), turned(rod(0.13, 6, y, 0, 3, 0), 0, 0, Math.PI / 2), rod(0.11, 6, y, -3, 6, 0), rod(0.11, 6, y, 3, 6, 0), rod(0.32, 1.5, paint('#2947d8'), 0, 0.75, 0));
}

/** Grass with yard lines, 60 wide, ending in a painted end zone behind z = 0. */
export function field(color: string) {
  const map = drawing(1024, 2048, (c) => {
    for (let i = 0; i < 24; i++) { c.fillStyle = i % 2 ? '#2b9444' : '#24803a'; c.fillRect(0, i * 85.4, 1024, 86); }
    for (let i = 0; i < 14000; i++) { c.fillStyle = i % 2 ? '#1b6b2e44' : '#4cba6244'; c.fillRect(Math.random() * 1024, Math.random() * 2048, 2, 5); }
    c.fillStyle = color; c.fillRect(0, 0, 1024, 683); // 40 of 120 long: the end zone and what is behind it.
    c.fillStyle = '#ffffff22';
    for (let i = -8; i < 24; i++) { c.save(); c.translate(i * 80, 0); c.transform(1, 0, -0.6, 1, 0, 0); c.fillRect(0, 0, 32, 683); c.restore(); }
    c.fillStyle = '#fff'; c.fillRect(0, 675, 1024, 18);
    for (let y = 683 + 85.4 * 2; y < 2048; y += 85.4 * 2) { c.fillRect(0, y, 1024, 6); for (let k = 1; k < 5; k++) for (const x of [330, 670]) c.fillRect(x, y - k * 34, 24, 4); }
  });
  const g = part(new PlaneGeometry(60, 120), new MeshStandardMaterial({ map, roughness: 0.85 }), 0, 0, 20);
  g.rotation.x = -Math.PI / 2;
  g.castShadow = false;
  return g;
}

/** Stands full of people, with floodlights. */
export function stands() {
  const map = drawing(2048, 256, (c) => {
    c.fillStyle = '#141a38'; c.fillRect(0, 0, 2048, 256);
    const shirts = ['#f4b13d', '#ff6b57', '#6fb7ff', '#ffffff', '#8b7bff', '#3fc27a'];
    for (let row = 0; row < 15; row++) for (let i = 0; i < 128; i++) {
      const x = i * 16 + (row % 2) * 8 + Math.random() * 3, y = 14 + row * 16;
      c.fillStyle = shirts[Math.floor(Math.random() * shirts.length)]!; c.fillRect(x, y + 6, 11, 9);
      c.fillStyle = ['#e8b48c', '#8c5a3a', '#c98d62'][i % 3]!; c.beginPath(); c.arc(x + 5.5, y + 3, 4.2, 0, 7); c.fill();
    }
  });
  map.wrapS = RepeatWrapping;
  map.repeat.set(3, 1);
  const bowl = part(new CylinderGeometry(56, 44, 15, 64, 1, true), new MeshStandardMaterial({ map, side: DoubleSide, roughness: 1, emissive: '#ffffff', emissiveMap: map, emissiveIntensity: 0.25 }), 0, 7, 0);
  bowl.castShadow = bowl.receiveShadow = false;
  const g = group(bowl);
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + 0.3, x = Math.cos(a) * 54, z = Math.sin(a) * 54;
    const bank = group(rod(0.4, 16, paint('#3a4268'), 0, 19, 0), ...Array.from({ length: 8 }, (_, k) => orb(0.8, lit('#fffbe6'), ((k % 4) - 1.5) * 1.9, 27 + (k >> 2) * 1.9, 0.4)), box(8.5, 4.8, 0.5, paint('#262c4a'), 0, 28, 0));
    bank.position.set(x, 0, z);
    bank.lookAt(0, 0, 0);
    g.add(bank);
  }
  return g;
}

/** Letters drawn for this app, in the style of a team jacket. Each is a list of outlines, with holes after "|". Seven high. */
const LETTERS: Record<string, [width: number, ...outlines: string[]]> = {
  T: [5, '0,7 5,7 5,5.4 3.3,5.4 3.3,0 1.7,0 1.7,5.4 0,5.4'],
  O: [5, '1,0 4,0 5,1 5,6 4,7 1,7 0,6 0,1|1.6,1.9 1.9,1.6 3.1,1.6 3.4,1.9 3.4,5.1 3.1,5.4 1.9,5.4 1.6,5.1'],
  U: [5, '0,7 1.6,7 1.6,1.9 1.9,1.6 3.1,1.6 3.4,1.9 3.4,7 5,7 5,1 4,0 1,0 0,1'],
  C: [5, '5,2.4 5,1 4,0 1,0 0,1 0,6 1,7 4,7 5,6 5,4.6 3.4,4.6 3.4,5.1 3.1,5.4 1.9,5.4 1.6,5.1 1.6,1.9 1.9,1.6 3.1,1.6 3.4,1.9 3.4,2.4'],
  H: [5, '0,0 1.6,0 1.6,2.7 3.4,2.7 3.4,0 5,0 5,7 3.4,7 3.4,4.3 1.6,4.3 1.6,7 0,7'],
  D: [5, '0,0 4,0 5,1 5,6 4,7 0,7|1.6,1.6 3.1,1.6 3.4,1.9 3.4,5.1 3.1,5.4 1.6,5.4'],
  W: [7, '0,7 1.6,7 2.1,2.9 2.8,5.2 4.2,5.2 4.9,2.9 5.4,7 7,7 5.9,0 4.4,0 3.5,2.8 2.6,0 1.1,0'],
  N: [5, '0,0 1.6,0 1.6,3.9 3.4,0 5,0 5,7 3.4,7 3.4,3.1 1.6,7 0,7'],
  B: [5, '0,0 4,0 5,1 5,3 4.5,3.5 5,4 5,6 4,7 0,7|1.6,1.5 3.1,1.5 3.4,1.8 3.4,2.6 3.1,2.9 1.6,2.9|1.6,4.2 3.1,4.2 3.4,4.5 3.4,5.2 3.1,5.5 1.6,5.5'],
  I: [1.7, '0,0 1.7,0 1.7,7 0,7'],
  G: [5, '2.6,3.7 5,3.7 5,1 4,0 1,0 0,1 0,6 1,7 4,7 5,6 5,4.8 3.4,4.8 3.4,5.1 3.1,5.4 1.9,5.4 1.6,5.1 1.6,1.9 1.9,1.6 3.1,1.6 3.4,1.9 3.4,2.3 2.6,2.3'],
  P: [5, '0,0 1.6,0 1.6,2.4 4,2.4 5,3.4 5,6 4,7 0,7|1.6,3.9 3.1,3.9 3.4,4.2 3.4,5.1 3.1,5.4 1.6,5.4'],
  L: [4.6, '0,0 4.6,0 4.6,1.6 1.6,1.6 1.6,7 0,7'],
  A: [5, '0,0 1.6,0 1.6,2 3.4,2 3.4,0 5,0 5,6 4,7 1,7 0,6|1.6,3.6 3.4,3.6 3.4,5.1 3.1,5.4 1.9,5.4 1.6,5.1'],
  Y: [5, '1.7,0 3.3,0 3.3,2.6 5.1,7 3.4,7 2.5,4.4 1.6,7 -0.1,7 1.7,2.6'],
  E: [4.6, '0,0 4.6,0 4.6,1.6 1.6,1.6 1.6,2.8 4,2.8 4,4.3 1.6,4.3 1.6,5.4 4.6,5.4 4.6,7 0,7'],
  F: [4.6, '0,0 1.6,0 1.6,2.6 4,2.6 4,4.1 1.6,4.1 1.6,5.4 4.6,5.4 4.6,7 0,7'],
  K: [5, '0,0 1.6,0 1.6,2.3 2.1,2.9 3.4,0 5.2,0 3.2,4.1 5.1,7 3.3,7 1.6,4.2 1.6,7 0,7'],
  M: [6.4, '0,0 1.6,0 1.6,4 3.2,1.4 4.8,4 4.8,0 6.4,0 6.4,7 4.8,7 3.2,4.2 1.6,7 0,7'],
  R: [5, '0,0 1.6,0 1.6,2.4 2.4,2.4 3.4,0 5.1,0 3.9,2.7 5,3.5 5,6 4,7 0,7|1.6,3.9 3.1,3.9 3.4,4.2 3.4,5.1 3.1,5.4 1.6,5.4'],
  S: [5, '0,1 1,0 4,0 5,1 5,3.2 4,4.2 1.9,4.2 1.6,4.5 1.6,5.1 1.9,5.4 3.1,5.4 3.4,5.1 3.4,4.9 5,4.9 5,6 4,7 1,7 0,6 0,3.7 1,2.7 3.1,2.7 3.4,2.4 3.4,1.9 3.1,1.6 1.9,1.6 1.6,1.9 1.6,2.2 0,2.2'],
  "'": [1.6, '0.4,4.6 1.1,4.6 1.6,7 0,7'],
  '!': [1.8, '0.1,2.3 1.7,2.3 1.9,7 -0.1,7', '0.1,0 1.7,0 1.7,1.6 0.1,1.6'],
};
/** Solid letters in a row, centered on the origin. Returns each letter with its place. */
export function lettering(text: string, face: Material, edge: Material) {
  const points = (s: string) => s.split(' ').map((p) => new Vector2(...(p.split(',').map(Number) as [number, number])));
  const letters: { mesh: Mesh; x: number }[] = [];
  let at = 0;
  for (const ch of text) {
    const letter = LETTERS[ch];
    if (!letter) { at += 3; continue; }
    const [width, ...outlines] = letter;
    const shapes = outlines.map((o) => { const [outer, ...holes] = o.split('|'); const s = new Shape(points(outer!)); s.holes.push(...holes.map((h) => new Path(points(h)))); return s; });
    const solid = new ExtrudeGeometry(shapes, { depth: 1.5, bevelThickness: 0.22, bevelSize: 0.16, bevelSegments: 3 });
    solid.translate(-width / 2, -3.5, -0.75);
    letters.push({ mesh: part(solid, [face, edge]), x: at + width / 2 });
    at += width + 0.75;
  }
  const width = at - 0.75;
  for (const l of letters) l.x -= width / 2;
  return { letters, width };
}
