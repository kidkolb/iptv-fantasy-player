// The other background: toy soldiers in a very clumsy war. Four scenes, each ending before the next begins.
// Everyone gets up again, and neither side is anyone in particular.
import { BufferAttribute, ConeGeometry, Color, CylinderGeometry, DoubleSide, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, SphereGeometry, AdditiveBlending, type Object3D } from 'three';
import { fast, mix, rand, slow, smooth, span } from '../films/ease.ts';
import { hop, place } from '../films/action.ts';
import { boxers, box, cone, drawing, group, hoop, lit, orb, paint, part, player, rod, turned, type Player } from '../films/props.ts';
import type { Film, Stage } from '../films/stage.ts';

const { PI, sin, cos, abs, max, min } = Math;
export const SCENE = 24; // Seconds.
const GREEN = '#5d7a3a', GREY = '#8a8f9c', MUD = '#7a5c3c', SAND = '#e2c48d', WOOD = '#8a5a30';

/** The same every time, so that what is filmed for the TV can be made again. */
const steady = (seed: number) => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

const cork = () => group(turned(rod(0.07, 0.75, paint('#3a3d46', { roughness: 0.4 }), 0, 0, 0.45), PI / 2), box(0.12, 0.2, 0.62, paint(WOOD), 0, -0.05, -0.12), turned(rod(0.09, 0.12, paint('#d9a55c'), 0, 0, 0.88), PI / 2));
interface Soldier extends Player { gun: Group }
function soldier(s: Stage, color: string, extra: Partial<Parameters<typeof player>[0]> = {}): Soldier {
  const p = s.add(player({ color, pants: color === GREEN ? '#a89766' : '#5c616e', soldier: true, ...extra })), gun = cork();
  gun.position.set(0.12, 0.4, 0.55);
  gun.rotation.set(-0.15, -0.2, 0);
  p.chest.add(gun);
  return Object.assign(p, { gun });
}
const hold = (p: Player) => { p.arm(-1, 1.2, -0.35, 0.5); p.arm(1, 0.9, -0.1, 1); };
const charge = (p: Player, phase: number, effort = 0.9) => { p.run(phase, effort); hold(p); };

function boom(s: Stage, x: number, y: number, z: number, size = 1, dirt = MUD) {
  s.burst(x, y + 0.4, z, Math.round(34 * size), 8 * size, ['#fff2b0', '#ffc23d', '#ff7a1f', '#ff4a1a']);
  s.puff(x, y + 0.3, z, Math.round(7 * size), 1.3 * size, dirt, [0, 5 * size, 0], 1.6);
  s.puff(x, y + 0.8, z, Math.round(5 * size), 1.5 * size, '#5b5a60', [0, 2.6 * size, 0], 2.4);
  s.shake(0.16 * size);
}

/** Uneven land, from a height for every place. */
function land(w: number, d: number, color: string, speck: string, high: (x: number, z: number) => number, fine = 70) {
  const map = drawing(512, 512, (c) => {
    c.fillStyle = color; c.fillRect(0, 0, 512, 512);
    const r = steady(77);
    for (let i = 0; i < 5000; i++) { c.fillStyle = i % 3 ? `${speck}40` : '#ffffff14'; const n = 1 + r() * 5; c.fillRect(r() * 512, r() * 512, n, n); }
  });
  const g = new PlaneGeometry(w, d, fine, fine).rotateX(-PI / 2), p = g.attributes.position!;
  for (let i = 0; i < p.count; i++) p.setY(i, high(p.getX(i), p.getZ(i)));
  g.computeVertexNormals();
  const m = part(g, new MeshStandardMaterial({ map, roughness: 1 }));
  m.castShadow = false;
  return m;
}

/** A sea that moves when stepped. */
function sea(w: number, d: number, color: string) {
  const g = new PlaneGeometry(w, d, 60, 40).rotateX(-PI / 2), m = part(g, new MeshStandardMaterial({ color, roughness: 0.18, metalness: 0.1, flatShading: true }));
  m.castShadow = false;
  const p = g.attributes.position as BufferAttribute, wave = (x: number, z: number, t: number) => sin(x * 0.55 + t * 1.5) * 0.16 + sin(z * 0.9 - t * 1.9) * 0.2 + sin((x + z) * 0.35 + t) * 0.14;
  return Object.assign(m, { wave, step(t: number) { for (let i = 0; i < p.count; i++) p.setY(i, wave(p.getX(i) + m.position.x, p.getZ(i) + m.position.z, t)); p.needsUpdate = true; } });
}

const hedgehog = () => { const iron = paint('#5a4b45', { roughness: 0.7 }); return group(turned(box(0.16, 2.6, 0.16, iron), 0.9, 0, 0.3), turned(box(0.16, 2.6, 0.16, iron), -0.6, 0.4, 0.9), turned(box(0.16, 2.6, 0.16, iron), 0.2, 0.7, -0.95)); };

function sandbags(wide: number, rows = 3) {
  const g = group(), looks = ['#c9b27c', '#b89f6a', '#d6c08c'].map((c) => paint(c, { roughness: 0.95 })), r = steady(5);
  for (let y = 0; y < rows; y++) for (let x = -wide / 2 + (y % 2) * 0.45; x < wide / 2; x += 0.9) g.add(orb(0.5, looks[Math.floor(r() * 3)]!, x, 0.22 + y * 0.36, (r() - 0.5) * 0.12, 1, 0.45, 0.62));
  return g;
}

function wire(wide: number) {
  const g = group(), thin = paint('#8d8f99', { metalness: 0.7, roughness: 0.4 });
  for (let x = -wide / 2; x < wide / 2; x += 0.5) g.add(turned(hoop(0.5, 0.018, thin, x, 0.5, 0), 0.25, PI / 2 + 0.35, 0));
  for (let x = -wide / 2; x <= wide / 2; x += 3) g.add(turned(rod(0.06, 1.5, paint(WOOD), x, 0.6, 0), 0, 0, 0.15));
  return g;
}

function boat() {
  const hull = paint('#6f7f77', { roughness: 0.6 }), dark = paint('#4c5953', { roughness: 0.7 });
  const ramp = group(box(3.1, 0.14, 2.2, dark, 0, 0, 1.1), ...[0.4, 0.9, 1.4, 1.9].map((z) => box(2.8, 0.06, 0.1, hull, 0, 0.1, z)));
  ramp.position.set(0, 0.25, 3);
  ramp.rotation.x = -PI / 2;
  return Object.assign(group(box(3.4, 0.3, 6.4, dark, 0, 0.1, 0), box(0.24, 1.9, 6.4, hull, -1.65, 1, 0), box(0.24, 1.9, 6.4, hull, 1.65, 1, 0), box(3.4, 2.4, 0.3, hull, 0, 1.2, -3.1), box(1.2, 1.3, 1, dark, 0.9, 2, -2.6), ...[-2, -0.7, 0.6, 1.9].map((z) => hoop(0.28, 0.1, paint('#2b2d33'), -1.85, 0.9, z)), ramp), { ramp });
}

function warship() {
  const c = paint('#5e6b80', { roughness: 0.8 });
  return group(box(14, 1.6, 2.2, c, 0, 0.6, 0), box(5, 1.5, 1.6, c, 0, 2, 0), box(2.4, 1.4, 1.2, c, -0.3, 3.4, 0), rod(0.45, 2.2, c, -1.8, 3.8, 0), rod(0.45, 2.2, c, 1.2, 3.8, 0), rod(0.06, 3, c, 0, 5.4, 0), turned(rod(0.12, 2.4, c, 4.6, 2.2, 0), 0, 0, -1.2), turned(rod(0.12, 2.4, c, -4.6, 2.2, 0), 0, 0, 1.2));
}

/** Short, fat and easily surprised. Points along +x. */
function tank(color: string) {
  const c = paint(color, { roughness: 0.55 }), dark = paint(`#${new Color(color).multiplyScalar(0.6).getHexString()}`, { roughness: 0.7 }), rubber = paint('#26272c', { roughness: 0.8 });
  const wheels: Object3D[] = [], hull = group(box(4.6, 1, 2.3, c, 0, 1.15, 0), turned(box(1.1, 0.95, 2.3, c, 2.2, 1, 0), 0, 0, -0.5), box(0.5, 0.7, 2.1, dark, -2.4, 1.2, 0));
  for (const z of [-1.4, 1.4]) {
    hull.add(turned(part(new CylinderGeometry(0.62, 0.62, 0.72, 20), rubber, -1.95, 0.68, z), PI / 2), turned(part(new CylinderGeometry(0.62, 0.62, 0.72, 20), rubber, 1.95, 0.68, z), PI / 2), box(3.9, 1.24, 0.72, rubber, 0, 0.68, z), box(5, 0.14, 0.84, c, 0, 1.4, z));
    for (let i = 0; i < 4; i++) { const w = group(turned(rod(0.42, 0.8, dark), PI / 2), box(0.5, 0.12, 0.86, c)); w.position.set(-1.65 + i * 1.1, 0.56, z); wheels.push(w); hull.add(w); }
  }
  const barrel = group(turned(rod(0.17, 2.6, c, 1.3, 0, 0), 0, 0, PI / 2), turned(rod(0.26, 0.5, dark, 2.6, 0, 0), 0, 0, PI / 2));
  barrel.position.set(0.9, 0.35, 0);
  const lid = group(turned(rod(0.5, 0.12, dark, 0.5, 0, 0)));
  lid.position.set(-0.75, 0.8, 0);
  const turret = group(orb(1.1, c, 0, 0.1, 0, 1.15, 0.72, 0.95), rod(0.52, 0.3, dark, -0.25, 0.72, 0), barrel, lid);
  turret.position.set(-0.1, 1.75, 0);
  const all = group(hull, turret);
  return Object.assign(all, { hull, turret, barrel, lid, roll(x: number) { all.position.x = x; for (const w of wheels) w.rotation.z = -x / 0.56; } });
}

/** A chubby fighter, nose along +x. */
function plane(color: string, belly: string, pilotSkin = '#e9b48c') {
  const c = paint(color, { roughness: 0.4 }), b = paint(belly, { roughness: 0.5 }), dark = paint('#23252c'), glass = paint('#bfe6ff', { roughness: 0.05 });
  const prop = group(box(0.08, 3, 0.26, paint(WOOD)), box(0.08, 0.26, 3, paint(WOOD)), turned(cone(0.26, 0.5, paint('#e23b2e'), 0.2, 0, 0), 0, 0, -PI / 2));
  prop.position.x = 2.15;
  const head = group(orb(0.42, paint(pilotSkin)), orb(0.45, paint('#6b4326'), 0, 0.08, -0.0, 1, 0.95, 1), turned(hoop(0.14, 0.05, dark, 0.38, 0.05, -0.17), 0, PI / 2), turned(hoop(0.14, 0.05, dark, 0.38, 0.05, 0.17), 0, PI / 2), orb(0.11, paint('#ffffff'), 0.36, 0.05, -0.17), orb(0.11, paint('#ffffff'), 0.36, 0.05, 0.17), orb(0.05, dark, 0.46, 0.05, -0.17), orb(0.05, dark, 0.46, 0.05, 0.17), orb(0.1, paint('#d8936a'), 0.45, -0.1, 0));
  head.position.set(-0.15, 1, 0);
  const scarf = box(1.2, 0.2, 0.06, paint('#f4f1e6'), -0.95, 0.85, 0);
  const all = group(orb(1, c, 0.2, 0, 0, 2.1, 0.8, 0.8), orb(0.9, b, 0.2, -0.14, 0, 2.05, 0.75, 0.75), orb(0.62, c, -2, 0.15, 0, 2, 0.6, 0.55), box(1.35, 0.16, 7.2, c, 0.35, -0.1, 0), orb(0.68, c, 0.35, -0.1, 3.6, 1, 0.12, 0.6), orb(0.68, c, 0.35, -0.1, -3.6, 1, 0.12, 0.6),
    box(0.8, 0.12, 2.6, c, -2.95, 0.25, 0), box(0.8, 1.3, 0.12, c, -2.95, 0.85, 0), part(new SphereGeometry(0.5, 20, 10, 0, PI * 2, 0, PI / 2), glass, 0.55, 0.6, 0), head, scarf, prop, ...[-2, 2].map((z) => turned(rod(0.08, 0.8, dark, 1.2, -0.05, z), 0, 0, PI / 2)));
  return Object.assign(all, { prop, head, scarf });
}

function parachute(color: string) {
  const g = group(), r = 1.9;
  for (let i = 0; i < 10; i++) g.add(part(new SphereGeometry(r, 6, 10, (i / 10) * PI * 2, PI / 5, 0, PI * 0.42), paint(i % 2 ? color : '#f4f1e6', { side: DoubleSide, roughness: 0.8 }), 0, 2.2, 0));
  for (let i = 0; i < 6; i++) { const a = (i / 6) * PI * 2, line = rod(0.015, 3.1, paint('#d8d4c4'), cos(a) * 0.9, 1.45, sin(a) * 0.9); line.rotation.set(sin(a) * 0.62, 0, -cos(a) * 0.62); g.add(line); }
  return g;
}

/** What is left of a house, with someone's washing still out. */
function ruin(seed: number, w = 5, h = 5) {
  const r = steady(seed), wall = paint(['#c9b8a0', '#b98f76', '#a9a7a2'][seed % 3]!, { roughness: 0.95 }), dark = paint('#3a2e2a', { roughness: 1 }), g = group();
  for (let x = 0; x < 6; x++) {
    const high = h * (0.45 + r() * 0.6);
    g.add(box(w / 6 + 0.02, high, 0.5, wall, (x + 0.5) * (w / 6) - w / 2, high / 2, 0));
    if (x % 2) g.add(box(w / 9, h * 0.17, 0.56, dark, (x + 0.5) * (w / 6) - w / 2, h * 0.27, 0));
  }
  g.add(box(0.5, h * 0.7, w * 0.6, wall, -w / 2, h * 0.35, -w * 0.3));
  for (let i = 0; i < 9; i++) g.add(turned(box(0.5 + r() * 0.5, 0.35, 0.5, wall, (r() - 0.5) * w, 0.15, 0.6 + r() * 1.4), r(), r() * 3, r()));
  return g;
}

function clouds(s: Stage, count: number, seed: number, spread: [number, number, number], y: number, color = '#ffffff') {
  const r = steady(seed), look = new MeshStandardMaterial({ color, roughness: 1, emissive: color, emissiveIntensity: 0.18 });
  return Array.from({ length: count }, () => {
    const g = group();
    for (let i = 0; i < 6; i++) { const m = orb(1 + r() * 1.2, look, (i - 2.5) * 1.25, r() * 0.7, (r() - 0.5) * 1.6, 1.15, 0.75, 1); m.castShadow = false; g.add(m); }
    s.add(g, (r() - 0.5) * spread[0], y + (r() - 0.5) * spread[1], -8 - r() * spread[2], 1 + r() * 1.6);
    return g;
  });
}
const beam = (color: string) => { const m = new Mesh(new ConeGeometry(3.2, 46, 24, 1, true).translate(0, -23, 0).rotateX(PI), new MeshBasicMaterial({ color, transparent: true, opacity: 0.1, depthWrite: false, side: DoubleSide, blending: AdditiveBlending })); m.renderOrder = 2; return m; };
const wide = (s: Stage, n: number) => { Object.assign(s.sun.shadow.camera, { left: -n, right: n, top: n, bottom: -n, far: 90 }); s.sun.shadow.mapSize.set(2048, 2048); s.sun.shadow.camera.updateProjectionMatrix(); };

const scene = (name: string, build: Film['build']): Film => ({ name, full: true, hit: Infinity, length: SCENE, intro: 'drop', build });

const landing = scene('The landing', (s) => {
  s.backdrop(['#5a7fae', '#ffd9a8']);
  wide(s, 20);
  s.sun.position.set(-12, 16, 8);
  const water = s.add(sea(120, 60, '#3f86a0'), 0, -0.1, -37);
  s.add(land(90, 40, SAND, '#a98450', (x, z) => max(-2.2, min(0.25, (z + 14) * 0.16) + sin(x * 0.8 + z) * 0.07 + (z > 6 ? (z - 6) * 0.12 : 0))), 0, 0, 8);
  const ships = [[-30, -58, 1.2], [4, -62, 1.4], [34, -55, 1]].map(([x, z, k]) => s.add(warship(), x, -0.4, z, k));
  const sky = clouds(s, 7, 21, [100, 6, 45], 19, '#fff0dc');
  for (const [x, z] of [[-9, -3], [-3.5, 1.5], [3.8, -2.5], [9.5, 0.5], [13, -4], [-14, 0]]) s.add(hedgehog(), x, 0.75, z);
  const r = steady(9);
  const boats = [{ x: 0, at: 4 }, { x: -8.8, at: 7 }, { x: 8.8, at: 10.5 }, { x: -4.4, at: 14 }, { x: 4.4, at: 17.5 }].map(({ x, at }, n) => {
    const b = s.add(boat());
    const men = Array.from({ length: 6 }, (_, i) => ({ p: soldier(s, GREEN, { size: (['normal', 'slim', 'big', 'normal', 'slim'] as const)[(i + n) % 5]! }), i, off: (r() - 0.5) * 1.3, to: x + (r() - 0.5) * 7, trips: i === (n + 1) % 4 }));
    s.at(at, () => { s.puff(x, 0.3, -6.5, 12, 1.1, '#eaf6fb', [0, 3, 1]); s.shake(0.1); });
    return { b, x, at, men };
  });
  const planes = [0, 1, 2].map((i) => s.add(plane('#6f8f4e', '#cfd8dc', i ? '#c98f66' : '#8d5a3b'), -60, 0, 0, 0.8));
  for (let i = 0; i < 15; i++) { const x = rand(-16, 16), wet = i % 2 === 0; s.at(1.5 + i * 1.42, () => (wet ? (s.puff(x, 0.2, -16 + (i % 5), 12, 1.3, '#eef9ff', [0, 7, 0], 1.5), s.shake(0.05)) : boom(s, x, 0, 4 + (i % 4), 0.8, '#d9b779'))); }
  s.at(3, () => s.burst(-24, 3, -57, 20, 5, ['#fff', '#ffc23d'])); s.at(9.5, () => s.burst(11, 3.5, -61, 20, 5, ['#fff', '#ffc23d'])); s.at(16, () => s.burst(38, 2.6, -54, 20, 5, ['#fff', '#ffc23d']));
  return (t) => {
    water.step(t);
    ships.forEach((o, i) => { o.rotation.z = sin(t * 0.7 + i * 2) * 0.03; o.position.x += 0.004; });
    sky.forEach((c, i) => { c.position.x += 0.006 + i * 0.001; });
    for (const { b, x, at, men } of boats) {
      const k = span(t, at - 9, at), z = mix(-46, -9.6, 1 - (1 - k) ** 1.6), y = water.wave(x, z, t) * (1 - k * 0.6);
      b.position.set(x, y - 0.1, z);
      b.rotation.set(-0.1 * (1 - k) + sin(t * 2.1 + x) * 0.05 * (1 - k * 0.7), 0, sin(t * 1.6 + x) * 0.07 * (1 - k * 0.7));
      b.ramp.rotation.x = -PI / 2 + fast(span(t, at + 0.2, at + 0.6)) * 1.72;
      if (k < 1 && k > 0 && Math.random() < 0.5) s.puff(x + rand(-1.6, 1.6), 0.1, z + 3.4, 1, 0.55, '#f4fbff', [0, 1.2, 1.5]);
      for (const { p, i, off, to, trips } of men) {
        const go = at + 0.75 + i * 0.42;
        if (t < go) { // Seasick.
          place(p, x + off * 0.7, z + 1.6 - i * 0.95, 0, y + 0.15); p.stand(); hold(p); p.core.rotation.z = sin(t * 1.6 + i) * 0.16; p.head.rotation.z = sin(t * 2.3 + i * 2) * 0.3; p.stare(sin(t * 3 + i) * 0.05, 0.03); p.gape(0.3 + 0.3 * sin(t * 2 + i));
          continue;
        }
        const stumble = trips ? span(t, go + 2.1, go + 3.5) : 0, run = (t - go) * 4.6 - (trips ? min(1.4, max(0, t - go - 2.1)) * 4 : 0), far = -8.5 + run, m = span(run, 2, 14);
        const aside = span(far, 1, 8) * 3.4 * (to < s.camera.position.x ? -1 : 1); // Around the viewer, not over them.
        place(p, mix(x + off, to, m) + aside, far, (to - x) * 0.05 * (1 - m), max(0, (far > 6 ? (far - 6) * 0.12 : 0)) + 0.1);
        p.visible = far < 17;
        if (stumble > 0 && stumble < 1) { p.flail(t * 0.6); p.fall(sin(min(1, stumble * 1.3) * PI) * 1.05); p.dizzy(t, stumble > 0.4); } else { p.dizzy(t, false); charge(p, t * 15 + i * 2); p.gape(0.7); }
        if (Math.random() < 0.05) s.puff(p.position.x, 0.1, far, 1, 0.35, '#e8d2a4');
      }
    }
    planes.forEach((o, i) => { const k = (t - 5 - i * 0.5) * 9; o.position.set(-46 + k + (i === 1 ? 3 : 0), 11 + sin(t * 1.3 + i) * 0.5 + i * 0.6, -14 - i * 4.5); o.rotation.set(sin(t + i) * 0.12, 0, 0.03); o.prop.rotation.x = t * 41; o.scarf.rotation.z = sin(t * 17 + i) * 0.25; });
    s.view(t, [[0, -4, 3.2, 14, 0, 2.2, -20], [9, 1.5, 2.6, 12.5, 0.5, 1.7, -14], [17, 5.5, 3, 13.5, -1, 1.7, -12], [24, 7.5, 4.6, 15.5, -2, 2, -14]]);
  };
});

const duel = scene('The tank duel', (s) => {
  s.backdrop(['#6c7690', '#f2b77c']);
  wide(s, 19);
  s.sun.position.set(-10, 13, 12); s.sun.color.set('#ffdcae');
  const dents = [[-3, 3, 2.4], [6, 5, 2], [11, -2, 1.8], [-11, 4, 2.1], [0, 8, 1.7]];
  s.add(land(90, 60, MUD, '#3f2d1c', (x, z) => dents.reduce((y, [a, b, r]) => { const d = Math.hypot(x - a!, z - b!) / r!; return y + (d < 1 ? -0.5 * (1 - d * d) : d < 1.5 ? 0.16 * (1 - abs(d - 1.25) * 4) : 0); }, sin(x * 0.7) * cos(z * 0.9) * 0.1) - (abs(z) < 2 ? 0.05 : 0)));
  for (const [x, z, a, k, w, h] of [[-15, -9, 0.3, 4, 6, 6], [-6.5, -11, 0, 8, 5, 7], [2, -13, 0.1, 6, 6, 5], [9, -10, -0.2, 11, 5, 6.5], [17, -9, -0.4, 7, 6, 5]]) turned(s.add(ruin(k!, w, h), x, 0, z), 0, a, 0);
  const tower = s.add(group(box(2.2, 7, 2.2, paint('#b9a88f', { roughness: 0.95 }), 0, 3.5, 0), box(1.1, 1.4, 2.3, paint('#3a2e2a'), 0, 5.6, 0)), 5.4, 0, -7.5), roof = s.add(cone(2, 2.6, paint('#8c3b2c', { roughness: 0.8 })), 5.4, 8.3, -7.5);
  const sky = clouds(s, 6, 4, [90, 6, 30], 17, '#ffe6cc');
  const ours = s.add(tank(GREEN)), theirs = s.add(tank('#7d828f'));
  theirs.rotation.y = PI;
  const boss = soldier(s, GREY, { size: 'big' }), pals = [-1, 0, 1].map((i) => soldier(s, GREEN, { size: i ? 'normal' : 'slim' })), foes = [0, 1].map(() => soldier(s, GREY));
  boss.gun.visible = false;
  const shell = s.add(turned(group(turned(rod(0.17, 0.4, paint('#d8b04a')), 0, 0, PI / 2), turned(cone(0.17, 0.35, paint('#c65b2e'), 0.36, 0, 0), 0, 0, -PI / 2))), 0, -9, 0, 1.3);
  const flag = group(rod(0.05, 2, paint(WOOD), 0, 1, 0), part(new PlaneGeometry(1.1, 0.8, 1, 1), Object.assign(boxers(), { side: DoubleSide }), 0.55, 1.6, 0));
  boss.chest.add(flag); flag.position.set(0.75, 0.9, 0.3);
  const fire = (from: Object3D & { barrel: Group }, at: number, dir: 1 | -1) => s.at(at, () => { const x = from.position.x + dir * 4.1; s.burst(x, 2.2, 1, 40, 8, ['#fff2b0', '#ffc23d', '#ff7a1f']); s.puff(x, 2.2, 1, 14, 1.1, '#e8e4dc', [dir * 5, 0.6, 0], 1.8); s.puff(from.position.x, 0.3, 1, 8, 0.9, '#a98a63', [0, 1, 2], 1.4); s.shake(0.3); });
  fire(ours, 5.5, 1); fire(theirs, 9.5, -1); fire(ours, 14, 1);
  s.at(5.85, () => { s.burst(4.4, 2.4, 1.4, 26, 6, ['#ffffff', '#ffd23f']); s.shake(0.15); }); // Off the armor.
  s.at(6.7, () => { boom(s, 5.4, 6.5, -6, 1.2, '#c9b8a0'); s.fling(roof, [2.5, 9, 3.5], [2, 1, 4], 1.2); });
  s.at(10, () => boom(s, -13, 0.2, -4, 1.4));
  s.at(14.35, () => { boom(s, 6.6, 2.4, 1, 1.3, '#6d6a68'); s.fling(theirs.lid, [0.5, 11, 1], [6, 2, 7], -1.55); });
  return (t) => {
    sky.forEach((c) => { c.position.x += 0.008; });
    const kick = (at: number) => (t < at ? 0 : sin(min(1, (t - at) / 0.9) * PI) * Math.exp(-(t - at) * 1.5));
    const ax = mix(-19, -5.8, smooth(span(t, 0, 4))) - kick(5.5) * 1.6 - kick(14) * 1.6 + smooth(span(t, 18, 23)) * 3.4;
    const bx = mix(20, 6.6, smooth(span(t, 0.8, 5))) + kick(9.5) * 1.7 + slow(span(t, 18.5, 24)) * 17;
    ours.roll(ax); theirs.roll(bx);
    const shiver = (k: number) => sin(t * 38) * 0.012 * k, moving = t < 4.6 || t > 18;
    ours.position.set(ax, shiver(1), 1); ours.rotation.z = kick(5.5) * 0.3 + kick(14) * 0.34 + (moving ? sin(t * 5) * 0.02 : 0);
    theirs.position.set(bx, shiver(1) - 0.02, 1); theirs.rotation.z = kick(9.5) * 0.3 + (moving ? sin(t * 6) * 0.02 : 0) + kick(5.85) * 0.12;
    ours.barrel.position.x = 0.9 - kick(5.5) * 1.1 - kick(14) * 1.1; theirs.barrel.position.x = 0.9 - kick(9.5) * 1.1;
    ours.barrel.rotation.z = 0.05 + sin(t * 1.1) * 0.05; theirs.barrel.rotation.z = 0.12 * span(t, 7, 9) - smooth(span(t, 14.4, 15.4)) * 0.85; // It gives up.
    ours.turret.rotation.y = sin(t * 0.7) * 0.1; theirs.turret.rotation.y = sin(t * 0.8 + 1) * 0.12 + (t > 14.35 && t < 16 ? sin(t * 9) * 0.2 : 0);
    if (Math.random() < 0.35) { s.puff(ax - 2.6, 1.3, 1, 1, 0.45, '#55565c', [-1.4, 1.2, 0], 1.6); s.puff(bx + 2.6, 1.3, 1, 1, t > 14.3 ? 1.2 : 0.45, t > 14.3 ? '#34343a' : '#55565c', [1.2, t > 14.3 ? 3 : 1.2, 0], 2); }
    // Shots: one glances off, one goes over, one arrives.
    const shot = (a: number, b: number, from: number[], to: number[], high: number) => { const k = (t - a) / (b - a); if (k < 0 || k >= 1) return false; shell.position.set(mix(from[0]!, to[0]!, k), mix(from[1]!, to[1]!, k) + 4 * high * k * (1 - k), mix(from[2]!, to[2]!, k)); shell.rotation.set(0, to[0]! < from[0]! ? PI : 0, high * (1 - 2 * k) * 0.3 + (high > 2 ? t * 20 : 0)); return true; };
    shell.visible = shot(5.5, 5.85, [-1.6, 2.2, 1], [4.2, 2.3, 1], 0.1) || shot(5.85, 6.7, [4.2, 2.3, 1], [5.4, 6.6, -6.5], 2.6) || shot(9.5, 10, [2.4, 2.3, 1], [-13, 0.4, -4], 1.6) || shot(14, 14.35, [-1.6, 2.2, 1], [4.8, 2.4, 1], 0.1);
    tower.rotation.z = kick(6.7) * 0.08;
    // The commander comes up for air, and thinks again.
    const up = max(sin(span(t, 7, 8.8) * PI) * 0.8, fast(span(t, 15, 15.6)));
    boss.visible = up > 0.02; place(boss, bx + 0.35, 1, -PI / 2 * (1 - span(t, 16, 16.5) * 0.7), 0.55 + up * 1.5); boss.stand(); flag.visible = t > 16;
    if (t > 16) { boss.arm(1, 2.7 + sin(t * 8) * 0.25, 0.4 + sin(t * 8) * 0.35, 0); boss.dizzy(t, t < 18.5); boss.gape(0.3); flag.rotation.z = sin(t * 8) * 0.4; } else if (t > 15) { boss.dizzy(t, true); boss.head.rotation.z = sin(t * 8) * 0.3; } else { boss.dizzy(t, false); boss.arm(-1, 2, 0.2, 2); boss.arm(1, 2, 0.2, 2); boss.gape(1); }
    pals.forEach((p, i) => {
      place(p, mix(-20, -3.6, smooth(span(t, 0.2, 4.2 + i * 0.2))) - i * 1.7 + (t > 18 ? span(t, 18, 23) * 3 : 0), 4.6 + (i % 2) * 0.9, PI / 2);
      const loud = [5.5, 9.5, 14].some((b) => t > b - 0.9 && t < b + 1);
      p.gun.visible = !loud && t < 16.4;
      if (t < 4.4) charge(p, t * 14 + i); else if (loud) { p.stand(); p.arm(-1, 2.2, 0.5, 2.3); p.arm(1, 2.2, 0.5, 2.3); p.core.position.y = 0.72; p.leg(-1, 1.1, 1.7); p.leg(1, 1.1, 1.7); p.head.rotation.x = 0.4; } else if (t > 16.4) { p.rotation.y = 0.5; p.dance(t, i + 2); } else { p.stand(); hold(p); p.head.rotation.y = sin(t * 2 + i) * 0.4; }
    });
    foes.forEach((p, i) => { const away = max(0, t - 14.6 - i * 0.3); place(p, mix(22, 6 + i * 1.6, smooth(span(t, 1, 5.4))) + away * 5, 4.6 + i * 0.7, away > 0 ? PI / 2 : -PI / 2); if (away > 0) { p.run(t * 22 + i); p.arm(-1, 2.8, 0.4); p.arm(1, 2.8, 0.4); p.gun.visible = false; p.gape(1); } else if (t < 5.5) charge(p, t * 14 + i); else { p.stand(); hold(p); p.core.position.y = 0.95 + hop(t + i, 3, 0.05); } });
    s.view(t, [[0, -7, 2.4, 15, -3, 2.4, 0], [5, -2, 3, 17, 0, 2.5, 0], [9, 2, 3.2, 17, 0.6, 2.8, 0], [14, 0.6, 2.8, 16.5, 0.8, 2.6, 0], [18, 1.6, 2.8, 15.5, 1.4, 2.7, 0], [24, -1, 3.6, 17, 1.5, 2.6, 0]]);
  };
});

const dogfight = scene('The dogfight', (s) => {
  s.backdrop(['#3f86c9', '#d7efff']);
  s.sun.castShadow = false;
  s.sky.intensity = 1.7;
  const r = steady(31), sky = clouds(s, 26, 13, [90, 26, 40], -3);
  const fields = s.add(land(260, 200, '#6f9c57', '#3d6b38', () => 0, 1), 0, -34, -60);
  for (let i = 0; i < 26; i++) s.add(box(12 + r() * 16, 0.1, 10 + r() * 12, paint(['#8db565', '#c9b95f', '#5f8f55', '#a9a158'][i % 4]!, { roughness: 1 })), (r() - 0.5) * 200, -33.8 + i * 0.12, -20 - r() * 110).rotation.y = r();
  const red = s.add(plane('#7d828f', '#c9ccd6', '#f0c3a0')), green = s.add(plane('#5f7d3c', '#dfe3c8', '#c98f66')), wing = s.add(plane('#5f7d3c', '#dfe3c8', '#6b4029'));
  const bombers = [0, 1, 2, 3, 4].map((i) => s.add(plane('#6d7a52', '#aab08c'), -70 - abs(i - 2) * 5, 9 - abs(i - 2) * 0.7, -38 - i * 2.5, 1.5));
  const jumper = soldier(s, '#7d828f'), chute = s.add(parachute('#e8583c'));
  jumper.gun.visible = false;
  const bullets = Array.from({ length: 10 }, () => s.add(orb(0.11, lit('#fff0a0'), 0, -90, 0, 3, 1, 1)));
  const crows = [0, 1, 2].map((i) => { const g = s.add(group(orb(0.3, paint('#2b2d36'), 0, 0, 0, 1.6, 0.9, 0.9), cone(0.1, 0.3, paint('#f4a83a'), 0.55, 0, 0), box(0.4, 0.05, 1.2, paint('#2b2d36'), 0, 0.1, 0.7), box(0.4, 0.05, 1.2, paint('#2b2d36'), 0, 0.1, -0.7))); g.children[1]!.rotation.z = -PI / 2; g.position.set(0, -9, 0); return Object.assign(g, { i }); });
  s.at(12, () => { boom(s, red.position.x, red.position.y, red.position.z, 1, '#55565c'); });
  for (let i = 0; i < 12; i++) { const [x, y, z] = [rand(-24, 24), rand(-8, 12), rand(-26, -12)]; s.at(1 + i * 1.9, () => { s.burst(x, y, z, 14, 4, ['#ffb24a', '#fff2b0']); s.puff(x, y, z, 7, 1.2, '#3b3c44', [0, 0.3, 0], 3); }); }
  const path = (t: number, lag: number): [number, number, number] => { const a = t - lag; return [sin(a * 0.55) * 8.5 + sin(a * 1.3) * 1.5, 1.5 + sin(a * 0.9) * 3 + cos(a * 1.7) * 0.8, -4 + cos(a * 0.55) * 5.5]; };
  const fly = (p: ReturnType<typeof plane>, t: number, lag: number) => {
    const [x, y, z] = path(t, lag), [x2, y2, z2] = path(t + 0.06, lag), dx = x2 - x, dy = y2 - y, dz = z2 - z, [x3, , z3] = path(t + 0.3, lag);
    p.position.set(x, y, z);
    const way = Math.atan2(-dz, dx), later = Math.atan2(-(z3 - z), x3 - x);
    p.rotation.set(0, 0, 0); p.rotation.order = 'YZX';
    p.rotation.y = way; p.rotation.z = Math.atan2(dy, Math.hypot(dx, dz)); p.rotation.x = -Math.atan2(sin(later - way), cos(later - way)) * 2.2 + sin(t * 3 + lag) * 0.08;
    p.prop.rotation.x = t * 43 + lag; p.scarf.rotation.z = sin(t * 19 + lag) * 0.3; p.scarf.rotation.y = sin(t * 13) * 0.2;
  };
  return (t) => {
    sky.forEach((c, i) => { c.position.x -= 0.06 + (i % 5) * 0.012; if (c.position.x < -48) c.position.x += 96; });
    fields.position.x = -(t * 2);
    bombers.forEach((b, i) => { b.position.x += 0.12; b.position.y += sin(t + i) * 0.004; b.prop.rotation.x = t * 37 + i; });
    fly(green, t, 1.7); fly(wing, t, 3.5);
    if (t < 13.4) { fly(red, t, 0); red.head.rotation.y = sin(t * 4) > 0.2 ? 2.6 : 0; } else { const k = t - 13.4, [x, y, z] = path(13.4, 0); red.position.set(x + k * 4, y + k * 2 - k * k * 1.6, z - k * 1.5); red.rotation.x += 0.13; red.rotation.z -= 0.012; red.prop.rotation.x += 0.1; red.head.visible = false; }
    if (t > 12) s.puff(red.position.x, red.position.y, red.position.z, 1, 1, '#2f3036', [0, 0.6, 0], 2.6);
    // Out he goes. It takes a while to find the cord.
    const out = t - 13.4, [px, py, pz] = path(13.4, 0);
    jumper.visible = chute.visible = out > 0;
    if (out > 0) {
      const open = span(out, 2, 2.5), y = out < 2 ? py + 5 * out - 3.2 * out * out : py - 2.8 - (out - 2) * 0.55;
      jumper.position.set(px + sin(out * 1.1) * 0.6 * open, y - 1.6, pz + 2.5); jumper.rotation.set(0, out < 2 ? out * 2 : 0.3, 0);
      if (open < 0.5) { jumper.flail(t); jumper.core.rotation.x = out * 5; } else { jumper.stand(); jumper.arm(-1, 2.9, 0.25, 0); jumper.arm(1, 2.9 + sin(t * 9) * 0.3, 0.3 + sin(t * 9) * 0.3, 0); for (const k of [-1, 1] as const) jumper.leg(k, 0.35 + sin(t * 3 + k) * 0.3, 0.5); jumper.core.rotation.x = 0; jumper.core.rotation.z = sin(out * 1.6) * 0.14; jumper.gape(0.4); }
      chute.position.set(jumper.position.x, jumper.position.y + 1.9, jumper.position.z); chute.scale.setScalar(max(0.01, fast(open) * 1.25)); chute.rotation.z = sin(out * 1.6) * 0.1;
    }
    const firing = t < 12 && sin(t * 1.9) > -0.2;
    bullets.forEach((b, i) => { const k = (t * 2.2 + i / 10) % 1, a = path(t - k * 0.35, 1.7), c = path(t - k * 0.35, 0); b.visible = firing; b.position.set(mix(a[0], c[0], k * 1.25), mix(a[1], c[1], k * 1.25) + (i % 2 ? 0.35 : -0.35), mix(a[2], c[2], k * 1.25)); b.rotation.copy(green.rotation); });
    crows.forEach((c) => { c.position.set(-16 + t * 1.5 + c.i * 1.6, 5.5 + sin(t * 2 + c.i) * 0.5, 1 - c.i); c.children[2]!.rotation.x = sin(t * 12 + c.i) * 0.6; c.children[3]!.rotation.x = -sin(t * 12 + c.i) * 0.6; });
    s.view(t, [[0, -2, 1, 15, 0, 1, -4], [6, 3, 3, 16, 0.5, 1.5, -4], [12, -2, 0.5, 15.5, 0.5, 2, -4], [15, px * 0.5, py - 1, 15, px * 0.7, py - 1, -3], [24, px * 0.6, py - 5, 15.5, px * 0.8, py - 5, -3]]);
  };
});

const trenches = scene('The night watch', (s) => {
  s.backdrop(['#070b1d', '#3b3763']);
  wide(s, 17);
  s.sun.color.set('#a9bcff'); s.sun.intensity = 1.5; s.sun.position.set(8, 16, 6); s.sky.intensity = 0.55;
  s.add(land(90, 60, '#4b4038', '#1f1a18', (x, z) => (z > 1.2 && z < 5 ? -1.55 : 0) + sin(x * 0.8 + z * 0.5) * 0.12 + (z < -6 ? sin(x * 1.7) * cos(z) * 0.3 : 0), 110));
  s.add(orb(2.6, lit('#fff6d8')), 17, 19, -46);
  for (let i = 0, r = steady(3); i < 60; i++) s.add(orb(0.06 + r() * 0.08, lit('#dfe6ff')), (r() - 0.5) * 110, 8 + r() * 26, -52);
  s.add(sandbags(26, 3), 0, -0.05, 0.9); s.add(wire(30), 0, 0, -4.2);
  s.add(ruin(8, 6, 6), -14, 0, -15); s.add(ruin(12, 5, 4.5), 13, 0, -17); s.add(ruin(16, 7, 5), 1, 0, -22);
  for (const [x, z] of [[-5, -9], [8, -10]]) s.add(group(rod(0.22, 3.4, paint('#3a2c22'), 0, 1.7, 0), turned(rod(0.1, 1.5, paint('#3a2c22'), 0.5, 2.7, 0), 0, 0, -0.9), turned(rod(0.09, 1.2, paint('#3a2c22'), -0.4, 2.2, 0), 0, 0, 0.8)), x, 0, z);
  const lamps = [[-18, -20], [-3, -30], [19, -24]].map(([x, z]) => s.add(beam('#dfe8ff'), x, 0, z));
  const men = Array.from({ length: 7 }, (_, i) => soldier(s, GREEN, { size: (['normal', 'big', 'slim', 'normal', 'slim', 'big', 'normal'] as const)[i]! }));
  const jumpers = [0, 1, 2, 3].map((i) => { const p = soldier(s, i % 2 ? GREEN : '#6f8f4e', { size: 'slim' }), c = s.add(parachute(['#f4b13d', '#7fb0e8', '#e8583c', '#8fd07a'][i]!)); p.gun.visible = false; return { p, c, x: [-9, 6, -2, 12][i]!, z: -9 - i * 2.4, i }; });
  const tracers = Array.from({ length: 16 }, (_, i) => s.add(orb(0.09, lit(i % 3 ? '#ffd35a' : '#ff7a4a'), 0, -90, 0, 4, 1, 1)));
  const kettle = s.add(group(rod(0.3, 0.45, paint('#8b93a6', { metalness: 0.8 })), turned(hoop(0.22, 0.04, paint('#2b2d33'), 0, 0.28, 0, PI)), turned(rod(0.05, 0.3, paint('#8b93a6'), 0.36, 0.08, 0), 0, 0, -0.8)), 2.1, 1.3, 1);
  for (let i = 0; i < 17; i++) { const x = rand(-13, 13), z = rand(-13, -6); s.at(0.8 + i * 1.33, () => boom(s, x, 0, z, 0.9, '#4d4035')); }
  for (let i = 0; i < 14; i++) { const [x, y] = [rand(-22, 22), rand(9, 17)]; s.at(0.4 + i * 1.65, () => { s.burst(x, y, -26, 24, 6, ['#ffe9a0', '#ffb04a', '#ffffff']); s.puff(x, y, -26, 5, 1.5, '#4b4a63', [0, 0.2, 0], 2.5); }); }
  s.at(9, () => { s.burst(2.1, 1.7, 1, 20, 5, ['#ffffff', '#ffd23f']); s.fling(kettle, [1, 8, 1.5], undefined, -1.3); });
  return (t) => {
    lamps.forEach((l, i) => { l.rotation.set(-0.35 + sin(t * 0.37 + i * 2) * 0.25, 0, sin(t * 0.43 + i * 1.9) * 0.62); });
    const over = 18; // The whistle.
    men.forEach((p, i) => {
      const x = -9 + i * 3, beat = t * 0.62 + i * 0.37, k = beat % 1, up = k < 0.55 ? sin(min(1, k / 0.12) * PI / 2) : max(0, 1 - (k - 0.55) / 0.08);
      if (t < over + i * 0.12) {
        // Up, a pop, and down again before anyone notices.
        place(p, x, 2.05, PI + sin(beat * 2) * 0.35, -1.45 + up * 0.55); p.stand(); hold(p); p.head.rotation.y = sin(t * 3 + i) * 0.5 * (1 - up); p.gape(k < 0.55 ? 0.1 : 0.9); p.gun.position.y = 0.4 + up * 0.25;
        if (up < 0.4) { p.arm(-1, 2.7, 0.2, 1.2); p.arm(1, 2.7, 0.2, 1.2); p.gun.visible = false; } else p.gun.visible = true;
        if (k > 0.24 && k < 0.24 + 0.021) { s.burst(x - 0.1, 1.45, 0.1, 9, 3, ['#fff2b0', '#ffc23d']); s.puff(x, 1.45, 0, 1, 0.4, '#d5d8e8', [0, 0.4, -2]); }
      } else {
        const g = t - over - i * 0.12, slips = i === 4, z = slips ? 2.05 - sin(min(1, g / 1.2) * PI) * 0.9 : 2.05 - g * 3.1;
        place(p, x, z, PI, slips ? mix(-1.45, 0.4, sin(min(1, g / 1.2) * PI)) - (g > 1.2 ? 0.2 : 0) : mix(-1.45, 0.12, fast(span(g, 0, 0.35))) + sin(span(g, 0, 0.7) * PI) * 0.7); p.gun.visible = !slips;
        if (slips && g > 0.6) { p.flail(t); p.fall(-span(g, 0.6, 1.2)); p.dizzy(t, true); } else { charge(p, t * 16 + i); p.gape(1); }
      }
    });
    for (const { p, c, x, z, i } of jumpers) {
      const y = 17 - ((t * 0.85 + i * 4.3) % 22), sway = sin(t * 1.3 + i * 2); p.visible = c.visible = y > -1.4;
      place(p, x + sway * 0.7, z, 0.3 * sway, max(0, y)); p.stand(); p.arm(-1, 2.9, 0.3, 0); p.arm(1, 2.9, 0.3, 0); p.core.rotation.z = -sway * 0.14; for (const k of [-1, 1] as const) p.leg(k, 0.3 + sin(t * 4 + k + i) * 0.35, 0.5);
      c.position.set(p.position.x, max(0, y) + 1.9, z); c.rotation.z = -sway * 0.12; c.scale.set(1.2, y < 0 ? 1.2 + y * 0.8 : 1.2, 1.2);
    }
    tracers.forEach((b, i) => { const k = (t * 0.7 + i * 0.061) % 1, side = Math.floor(i / 4), x0 = [-20, 18, -7, 9][side]!; const x = mix(x0, x0 + [13, -15, 5, -9][side]!, k), y = 1 + k * 21; b.position.set(x, y, -24 + side); b.rotation.z = Math.atan2(21, [13, -15, 5, -9][side]!); b.visible = sin(t * 1.1 + side * 1.7) > -0.3; });
    if (Math.random() < 0.12) s.puff(-14 + rand(-1, 1), 4, -15, 1, 1.6, '#3a3744', [0.6, 2.4, 0], 3);
    s.view(t, [[0, -5, 2.6, 9.5, -1, 1.6, -5], [8, 1, 2.2, 8.8, 1.5, 1.8, -5], [16, 5, 2.8, 9.5, 1, 2, -5], [18, 3.4, 3, 9.8, 0, 1.6, -4], [24, 0, 4.4, 10.5, 0, 1.6, -9]]);
  };
});

export const BATTLE: Film[] = [landing, duel, dogfight, trenches];
