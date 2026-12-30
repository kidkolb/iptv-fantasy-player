// Everything that appears in the films, built from simple solids. Characters face the viewer (+z) and stand at y = 0.
import {
  BoxGeometry, BufferGeometry, CanvasTexture, CapsuleGeometry, CircleGeometry, ConeGeometry, CylinderGeometry, DoubleSide, ExtrudeGeometry, Group, LatheGeometry, Material, Mesh,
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
function eyes(y: number, z: number, apart: number, r: number, angry = false) {
  const pupils = group(orb(r * 0.48, paint(INK, { roughness: 0.1 }), -apart * 0.9, y, z + r * 0.74), orb(r * 0.48, paint(INK, { roughness: 0.1 }), apart * 0.9, y, z + r * 0.74));
  const tilt = angry ? 0.45 : -0.2;
  return group(orb(r, paint(WHITE), -apart, y, z), orb(r, paint(WHITE), apart, y, z), pupils,
    turned(box(r * 2, r * 0.4, 0.09, paint(INK), -apart, y + r * 1.35, z + r * 0.5), 0, 0, -tilt), turned(box(r * 2, r * 0.4, 0.09, paint(INK), apart, y + r * 1.35, z + r * 0.5), 0, 0, tilt));
}
const grin = (r: number, y: number, z: number) => group(
  part(new CircleGeometry(r, 24, Math.PI, Math.PI), new MeshStandardMaterial({ color: '#5a0d12', side: DoubleSide }), 0, y, z),
  box(r * 1.5, r * 0.24, 0.02, paint(WHITE), 0, y - r * 0.13, z + 0.015),
);

/** Someone with arms and legs. */
export interface Character extends Group { body: Group; arms: [Group, Group]; legs: [Group, Group]; run(phase: number): void; reach(left: number, right: number): void; cheer(t: number): void }
function character(body: Group, hip: number, shoulder: [x: number, y: number], stance: number, color: string, shoe: string): Character {
  const limb = (length: number) => part(new CapsuleGeometry(0.075, length, 6, 12), paint(color), 0, -length / 2, 0);
  const arm = (side: number) => { const g = group(limb(0.55), orb(0.18, paint(WHITE), 0, -0.68, 0)); g.position.set(side * shoulder[0], shoulder[1], 0); return g; };
  const leg = (side: number) => { const g = group(limb(hip - 0.12), orb(0.19, paint(shoe), 0, 0.13 - hip, 0.1, 0.9, 0.68, 1.5)); g.position.set(side * stance, hip, 0); return g; };
  const arms: Character['arms'] = [arm(-1), arm(1)], legs: Character['legs'] = [leg(-1), leg(1)];
  const all = group(body, ...arms, ...legs);
  /** 0 hangs down, π points up. */
  const reach = (l: number, r: number) => { arms[0].rotation.set(0, 0, -l); arms[1].rotation.set(0, 0, r); };
  reach(0.5, 0.5);
  return Object.assign(all, {
    body, arms, legs, reach,
    run(p: number) {
      reach(0.45, 0.45);
      const s = Math.sin(p);
      legs[0].rotation.x = s * 1.05; legs[1].rotation.x = -s * 1.05;
      arms[0].rotation.x = -s * 1.2; arms[1].rotation.x = s * 1.2;
      body.position.y = Math.abs(Math.cos(p)) * 0.13;
      body.rotation.z = Math.sin(p) * 0.07;
    },
    cheer(t: number) {
      const s = Math.sin(t * 11);
      reach(2.5 + s * 0.4, 2.5 - s * 0.4);
      legs[0].rotation.x = legs[1].rotation.x = 0;
      body.rotation.z = Math.sin(t * 5.5) * 0.12;
      body.position.y = Math.abs(s) * 0.05;
    },
  });
}

/** The star of the show: a football with a face. */
export function buddy(shoe = '#e8272b') {
  const b = skin();
  b.scale.set(1.12, 0.98, 1.05);
  b.position.y = 1.5;
  return character(group(b, eyes(1.78, 0.5, 0.2, 0.2), grin(0.24, 1.42, 0.68)), 0.62, [0.6, 1.45], 0.24, '#7d380f', shoe);
}

function shell(color: string, stripe: string) {
  const glossy = paint(color, { roughness: 0.12, side: DoubleSide });
  const bar = chrome('#dfe5f2');
  const mask = group();
  for (const y of [-0.05, -0.28, -0.5]) mask.add(turned(hoop(0.86 - Math.abs(y + 0.2) * 0.1, 0.045, bar, 0, y, 0.12, Math.PI), Math.PI / 2, 0, 0));
  mask.add(turned(hoop(0.44, 0.045, bar, 0, -0.28, 0.55, Math.PI), 0, -Math.PI / 2, -Math.PI / 2));
  return group(
    part(new SphereGeometry(0.84, 36, 24, 0, Math.PI * 2, 0, Math.PI * 0.68), glossy),
    orb(0.7, paint('#12131c', { roughness: 0.9 }), 0, -0.16, 0.2, 1, 0.82, 1),
    turned(part(new TorusGeometry(0.83, 0.07, 6, 40, Math.PI * 0.95), paint(stripe), 0, 0, 0), 0, -Math.PI / 2, 0.35),
    mask,
  );
}
/** A grumpy helmet on legs, who always loses. */
export function defender(color: string, stripe = WHITE) {
  const h = shell(color, stripe);
  h.add(eyes(-0.05, 0.72, 0.21, 0.16, true));
  h.position.y = 1.28;
  return character(group(h), 0.6, [0.78, 1.05], 0.3, color, INK);
}
export const helmet = (color: string, stripe = WHITE) => { const h = shell(color, stripe); h.add(eyes(-0.05, 0.72, 0.21, 0.16, true)); return h; };

export function pin(face = true) {
  const outline = [[0, 0], [0.3, 0], [0.36, 0.1], [0.52, 0.62], [0.5, 0.95], [0.3, 1.45], [0.23, 1.7], [0.27, 1.95], [0.3, 2.1], [0.24, 2.3], [0.1, 2.4], [0, 2.41]].map(([x, y]) => new Vector2(x, y));
  const red = paint('#e0202b');
  const g = group(part(new LatheGeometry(outline, 32), paint('#fffdf5', { roughness: 0.14 })), turned(hoop(0.255, 0.035, red, 0, 1.62, 0), Math.PI / 2), turned(hoop(0.245, 0.035, red, 0, 1.76, 0), Math.PI / 2));
  if (face) g.add(eyes(1.12, 0.38, 0.14, 0.13), orb(0.1, paint('#5a0d12'), 0, 0.76, 0.48, 1, 1.25, 0.5));
  return g;
}

export function goalpost() {
  const y = paint('#ffd21f', { roughness: 0.25 });
  return group(rod(0.16, 3, y, 0, 1.5, 0), turned(rod(0.13, 6, y, 0, 3, 0), 0, 0, Math.PI / 2), rod(0.11, 6, y, -3, 6, 0), rod(0.11, 6, y, 3, 6, 0), rod(0.32, 1.5, paint('#2947d8'), 0, 0.75, 0));
}

export function turkey() {
  const brown = paint('#6f3d1c'), beak = paint('#ffb020');
  const tail = group();
  ['#e2452b', '#f39a21', '#ffd43b', '#3aa655', '#2f7de1', '#f39a21', '#e2452b'].forEach((c, i) => {
    const f = turned(group(orb(0.34, paint(c), 0, 1.25, 0, 0.72, 2.1, 0.2), orb(0.17, paint('#fff3cf'), 0, 1.72, 0.05, 0.8, 1, 0.2)), 0, 0, (i - 3) * 0.42);
    tail.add(f);
  });
  tail.position.set(0, 1.25, -0.55);
  const head = group(orb(0.3, paint('#d98a74'), 0, 0, 0), eyes(0.08, 0.2, 0.12, 0.12), turned(cone(0.11, 0.34, beak, 0, -0.04, 0.42), Math.PI / 2), orb(0.09, paint('#d91e2a'), 0.02, -0.26, 0.32, 0.8, 1.9, 0.8));
  head.position.set(0, 2.45, 0.45);
  return Object.assign(character(group(orb(0.75, brown, 0, 1.3, 0, 1, 0.95, 1.12), turned(rod(0.2, 0.9, paint('#d98a74'), 0, 2, 0.4), 0.15), tail, head), 0.7, [0.66, 1.5], 0.3, '#ffb020', '#ffb020'), { tail });
}

export function dinosaur() {
  const green = paint('#3f9c35', { roughness: 0.5 }), pale = paint('#c9dc7a', { roughness: 0.6 }), tooth = paint('#fffdf0');
  const spikes = group(...Array.from({ length: 6 }, (_, i) => turned(cone(0.22, 0.55, paint('#f08a24'), 0, 4.3 - i * 0.62, -0.72 - i * 0.36), -0.9)));
  const teeth = (y: number, down: boolean) => group(...Array.from({ length: 5 }, (_, i) => turned(cone(0.09, 0.26, tooth, (i - 2) * 0.26, y, 1.42 - Math.abs(i - 2) * 0.13), down ? Math.PI : 0)));
  const jaw = group(box(1.3, 0.25, 1.5, green, 0, -0.12, 0.72), box(1.05, 0.06, 1.25, paint('#c4344a'), 0, 0.02, 0.75), teeth(0.12, false));
  jaw.position.set(0, 4.62, 0.1);
  const head = group(orb(0.9, green, 0, 5.15, 0.15, 0.92, 0.75, 1), box(1.42, 0.62, 1.6, green, 0, 4.98, 0.78), teeth(4.62, true), eyes(5.62, 0.55, 0.36, 0.26, true), jaw,
    orb(0.09, paint(INK), -0.3, 5.22, 1.58), orb(0.09, paint(INK), 0.3, 5.22, 1.58));
  const leg = (s: number) => { const g = group(orb(0.62, green, 0, -0.35, 0, 0.75, 1.45, 1), box(0.75, 0.32, 1.25, green, 0, -1.55, 0.28)); g.position.set(s * 0.85, 1.7, 0); return g; };
  const arm = (s: number) => turned(rod(0.1, 0.6, green, s * 0.75, 3.05, 0.95), 1.1, 0, 0);
  const legs = [leg(-1), leg(1)] as const;
  const tail = group(turned(cone(0.95, 4.2, green, 0, 0, -2.2), -Math.PI / 2 - 0.12));
  tail.position.set(0, 2, -0.4);
  return Object.assign(group(orb(1.15, green, 0, 2.5, 0, 1, 1.35, 1), orb(0.95, pale, 0, 2.45, 0.35, 0.85, 1.35, 0.95), turned(rod(0.8, 1.9, green, 0, 4, 0, 0.6), 0.05), spikes, head, tail, arm(-1), arm(1), ...legs), { jaw, legs, tail, head });
}

export function saucer(color: string) {
  const lights = group(...Array.from({ length: 10 }, (_, i) => { const a = (i / 10) * Math.PI * 2; return orb(0.17, lit(i % 2 ? color : '#7fffd4'), Math.cos(a) * 2, -0.27, Math.sin(a) * 2); }));
  const alien = group(orb(0.42, paint('#7be04a'), 0, 0.55, 0, 1, 1.1, 1), eyes(0.68, 0.32, 0.17, 0.15));
  const glass = new MeshStandardMaterial({ color: '#bfeaff', transparent: true, opacity: 0.28, roughness: 0.03, metalness: 0.2 });
  const dome = orb(1, glass, 0, 0.25, 0);
  dome.castShadow = false;
  return Object.assign(group(orb(2.4, chrome('#c6cede'), 0, 0, 0, 1, 0.22, 1), dome, alien, lights, rod(1, 0.3, paint('#9dffcf', { emissive: '#5dffb0', emissiveIntensity: 0.8 }), 0, -0.48, 0)), { lights });
}

export function rocket(color: string) {
  const b = skin();
  b.scale.set(1.5, 1.7, 1.5);
  const flame = group(turned(cone(0.5, 2, lit('#ff8a1f'), 0, -1, 0), Math.PI), turned(cone(0.28, 1.3, lit('#fff3a8'), 0, -0.6, 0.02), Math.PI));
  flame.position.y = 0.35;
  const g = group(b, flame, orb(0.36, paint('#bfe6ff', { roughness: 0.05 }), 0, 2.6, 0.72, 1, 1, 0.5), hoop(0.36, 0.07, chrome('#ffffff'), 0, 2.6, 0.84));
  b.position.y = 2;
  for (let i = 0; i < 3; i++) {
    const f = new Shape([new Vector2(0.45, 1.3), new Vector2(1.45, 0.1), new Vector2(1.45, -0.2), new Vector2(0.4, 0.4)]);
    g.add(turned(part(new ExtrudeGeometry(f, { depth: 0.12, bevelSize: 0.03, bevelThickness: 0.03 }), paint(color)), 0, (i * Math.PI * 2) / 3 + 0.5, 0));
  }
  return Object.assign(g, { flame });
}

export function truck(color: string) {
  const c = paint(color, { roughness: 0.15 }), dark = paint('#1a1c28');
  const wheels = [[-1.5, 1.05], [1.5, 1.05], [-1.5, -1.05], [1.5, -1.05]].map(([x, z]) => {
    const w = group(turned(rod(0.92, 0.75, dark), Math.PI / 2), turned(rod(0.42, 0.8, chrome('#e8ecf7')), Math.PI / 2));
    for (let i = 0; i < 12; i++) w.add(turned(box(0.26, 0.2, 0.75, dark, Math.cos(i * 0.5236) * 0.95, Math.sin(i * 0.5236) * 0.95), 0, 0, i * 0.5236));
    w.position.set(x!, 0.95, z!);
    return w;
  });
  const flame = (x: number) => turned(cone(0.3, 0.9, paint('#ffb21a'), x, 1.98, 0.92), 0, 0, Math.PI / 2);
  // Drives toward +x.
  return Object.assign(group(box(4.4, 0.75, 1.7, c, 0, 1.95, 0), box(1.6, 0.8, 1.5, paint('#bfe6ff', { roughness: 0.05 }), 0.35, 2.7, 0), box(1.7, 0.14, 1.6, c, 0.35, 3.15, 0), box(3.4, 0.25, 1, dark, 0, 1.35, 0), flame(1.5), flame(0.8),
    orb(0.2, lit('#fff6c4'), 2.2, 2.05, 0.55), orb(0.2, lit('#fff6c4'), 2.2, 2.05, -0.55), rod(0.1, 1.3, chrome('#e8ecf7'), -0.75, 3, 0.7), rod(0.1, 1.3, chrome('#e8ecf7'), -0.75, 3, -0.7), ...wheels), { wheels });
}

export function train(color: string) {
  const c = paint(color, { roughness: 0.2 }), dark = paint('#20222e', { roughness: 0.3 }), brass = chrome('#ffc43a');
  const wheels = [-1.6, -0.5, 0.6, 1.6].flatMap((x) => [0.85, -0.85].map((z) => { const w = group(turned(rod(0.48, 0.16, paint('#d9252b')), Math.PI / 2), box(0.84, 0.09, 0.2, brass), box(0.09, 0.84, 0.2, brass)); w.position.set(x, 0.48, z); return w; }));
  const face = group(eyes(0.15, 0, 0.28, 0.24), grin(0.32, -0.25, 0.12));
  face.position.set(2.45, 1.7, 0);
  face.rotation.y = Math.PI / 2;
  return Object.assign(group(box(4.6, 0.3, 1.5, dark, 0, 0.9, 0), turned(rod(0.8, 3, c, 0.9, 1.75, 0), 0, 0, Math.PI / 2), box(1.5, 2, 1.7, c, -1.35, 2, 0), box(1.8, 0.16, 2, dark, -1.35, 3.05, 0), box(0.7, 0.7, 1.75, paint('#ffe9a0', { emissive: '#ffcf5a', emissiveIntensity: 0.6 }), -1.35, 2.4, 0),
    rod(0.2, 0.9, dark, 1.7, 2.8, 0, 0.34), orb(0.27, brass, 0.6, 2.6, 0), turned(hoop(0.81, 0.05, brass, 1.5, 1.75, 0), 0, Math.PI / 2), turned(hoop(0.81, 0.05, brass, 0.1, 1.75, 0), 0, Math.PI / 2),
    turned(part(new ConeGeometry(0.95, 1, 4), paint('#d9252b'), 2.6, 0.6, 0), 0, Math.PI / 4, -Math.PI / 2 + 0.5), face, ...wheels), { wheels });
}

export function shark() {
  const grey = paint('#6d88a6', { roughness: 0.25 }), white = paint('#f3f8ff');
  const jaw = group(turned(orb(0.62, white, 0, 0, 0.55, 0.85, 0.24, 1.15)), ...Array.from({ length: 7 }, (_, i) => cone(0.08, 0.24, white, Math.sin((i - 3) * 0.36) * 0.52, 0.16, 0.55 + Math.cos((i - 3) * 0.36) * 0.62)));
  jaw.position.set(0, -0.3, 1.25);
  const fin = turned(part(new ConeGeometry(0.6, 1.3, 4), grey, 0, 1.15, -0.2), -0.35, 0, 0);
  fin.scale.set(0.22, 1, 1);
  const tail = turned(part(new ConeGeometry(0.8, 1.9, 4), grey, 0, 0.45, -3), -0.8);
  tail.scale.set(0.18, 1, 1);
  // Swims toward +z.
  return Object.assign(group(orb(0.95, grey, 0, 0.1, 0, 0.9, 0.85, 2.3), orb(0.85, white, 0, -0.2, 0.05, 0.85, 0.7, 2.1), turned(cone(0.62, 2.2, grey, 0, 0.12, -2.2), -Math.PI / 2), fin, tail, orb(0.56, paint('#7b1420'), 0, -0.2, 1.55, 0.9, 0.5, 0.95),
    ...Array.from({ length: 7 }, (_, i) => turned(cone(0.08, 0.26, white, Math.sin((i - 3) * 0.36) * 0.56, -0.02, 1.35 + Math.cos((i - 3) * 0.36) * 0.62), Math.PI)), orb(0.17, paint(WHITE), -0.62, 0.42, 1.2), orb(0.17, paint(WHITE), 0.62, 0.42, 1.2), orb(0.09, paint(INK), -0.72, 0.44, 1.31), orb(0.09, paint(INK), 0.72, 0.44, 1.31), jaw), { jaw });
}

export function cannon(color: string) {
  const barrel = group(rod(0.75, 3.2, paint(color, { roughness: 0.15 }), 0, 1, 0, 0.62), orb(0.75, paint(color, { roughness: 0.15 }), 0, -0.6, 0), ...[-0.4, 1, 2.45].map((y) => turned(hoop(0.72, 0.1, chrome('#ffc43a'), 0, y, 0), Math.PI / 2)), rod(0.5, 0.05, paint('#08090f'), 0, 2.61, 0));
  barrel.position.y = 1.25;
  const wheel = (z: number) => { const w = group(hoop(0.95, 0.12, paint('#d9252b')), ...[0, 1, 2, 3].map((i) => turned(rod(0.06, 1.85, paint('#ffd23f')), 0, 0, (i * Math.PI) / 4)), orb(0.2, chrome('#ffc43a'))); w.position.set(0, 1, z); return w; };
  return Object.assign(group(barrel, wheel(0.95), wheel(-0.95)), { barrel });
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
