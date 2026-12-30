// Runs a film: the camera, light, simple physics, sparks and the big letters.
import {
  ACESFilmicToneMapping, BoxGeometry, Color, DirectionalLight, DynamicDrawUsage, Euler, Group, HemisphereLight, IcosahedronGeometry, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, Object3D, PCFShadowMap, PerspectiveCamera,
  PlaneGeometry, PMREMGenerator, Quaternion, Scene, ShadowMaterial, Vector3, WebGLRenderer, type BufferGeometry, type Material, type Texture,
} from 'three';
import { box, chrome, drawing, field, lettering, lit, paint, stands } from './props.ts';

export const clamp = (n: number) => Math.min(1, Math.max(0, n));
/** How far `t` is from `a` to `b`, 0 to 1. */
export const span = (t: number, a: number, b: number) => clamp((t - a) / (b - a));
export const mix = (a: number, b: number, k: number) => a + (b - a) * k;
export const smooth = (k: number) => k * k * (3 - 2 * k);
export const fast = (k: number) => 1 - (1 - k) ** 3;
export const slow = (k: number) => k * k * k;
/** Overshoots, then settles. */
export const spring = (k: number) => (k <= 0 ? 0 : k >= 1 ? 1 : 1 + 2.7 * (k - 1) ** 3 + 1.7 * (k - 1) ** 2);
export const bounce = (k: number): number => { const n = 7.5625; return k < 1 / 2.75 ? n * k * k : k < 2 / 2.75 ? n * (k -= 1.5 / 2.75) * k + 0.75 : k < 2.5 / 2.75 ? n * (k -= 2.25 / 2.75) * k + 0.9375 : n * (k -= 2.625 / 2.75) * k + 0.984375; };
export const rand = (a: number, b: number) => a + Math.random() * (b - a);
/** Values at a time, eased between keyframes of [time, ...values]. */
export function keys(t: number, frames: number[][], ease = smooth): number[] {
  const i = frames.findIndex((f) => f[0]! > t);
  if (i === 0) return frames[0]!.slice(1);
  if (i < 0) return frames.at(-1)!.slice(1);
  const a = frames[i - 1]!, b = frames[i]!;
  const k = ease(span(t, a[0]!, b[0]!));
  return a.slice(1).map((v, n) => mix(v, b[n + 1]!, k));
}

type V = [x: number, y: number, z: number];
export type Intro = 'drop' | 'spin' | 'zoom' | 'gather' | 'roll' | 'rise';
export interface Film { name: string; /** Fills the window instead of playing over the video. */ full?: boolean; hit: number; length: number; intro: Intro; build(s: Stage): (t: number, dt: number) => void }
export interface Look { mine: boolean; toRight: boolean; text: string; full: boolean }

interface Bit { p: Vector3; v: Vector3; turn: Vector3; angle: Vector3; born: number; life: number; size: number; drag: number; fall: number; grow: boolean }
/** Many small things drawn as one. */
class Swarm {
  readonly mesh: InstancedMesh;
  private bits: (Bit | undefined)[] = [];
  private next = 0;
  private m = new Matrix4(); private q = new Quaternion(); private e = new Euler(); private s = new Vector3();
  readonly count: number;
  constructor(shape: BufferGeometry, look: Material, count: number) {
    this.count = count;
    this.mesh = new InstancedMesh(shape, look, count);
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.m.makeScale(0, 0, 0);
    for (let i = 0; i < count; i++) { this.mesh.setMatrixAt(i, this.m); this.mesh.setColorAt(i, new Color('#fff')); }
  }
  add(bit: Bit, color: string) {
    const i = this.next++ % this.count;
    this.bits[i] = bit;
    this.mesh.setColorAt(i, new Color(color));
    this.mesh.instanceColor!.needsUpdate = true;
  }
  step(t: number, dt: number) {
    for (let i = 0; i < this.bits.length; i++) {
      const b = this.bits[i];
      if (!b) continue;
      const age = (t - b.born) / b.life;
      if (age < 0) continue;
      if (age >= 1) { this.bits[i] = undefined; this.s.setScalar(0); } else {
        b.v.multiplyScalar(Math.exp(-dt * b.drag));
        b.v.y -= b.fall * dt;
        b.p.addScaledVector(b.v, dt);
        b.angle.addScaledVector(b.turn, dt);
        this.s.setScalar(b.size * (b.grow ? Math.sin(Math.min(1, age * 1.15 + 0.12) * Math.PI) : Math.min(1, (1 - age) * 3)));
      }
      this.m.compose(b.p, this.q.setFromEuler(this.e.set(b.angle.x, b.angle.y, b.angle.z)), this.s);
      this.mesh.setMatrixAt(i, this.m);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

interface Body { o: Object3D; v: Vector3; turn: Vector3; floor: number; turning: Object3D }

export class Stage {
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(42, 1, 0.1, 300);
  readonly hud = new Scene();
  readonly hudCamera = new PerspectiveCamera(30, 1, 0.1, 200);
  readonly sun = new DirectionalLight('#fff4dc', 2.6);
  readonly sky = new HemisphereLight('#c9d8ff', '#38406b', 1.1);
  /** The side that made the play, the other side (the user's is always gold), and a mix for confetti. */
  readonly main: string; readonly other: string; readonly party: string[];
  /** 1 when the play went right, -1 when left. */
  readonly dir: 1 | -1;
  time = 0;
  private paper = new Swarm(new BoxGeometry(0.24, 0.14, 0.02), new MeshStandardMaterial({ roughness: 0.4 }), 420);
  private sparks = new Swarm(new IcosahedronGeometry(0.07, 0), new MeshBasicMaterial({ toneMapped: false }), 500);
  private smoke = new Swarm(new IcosahedronGeometry(0.5, 2), new MeshStandardMaterial({ roughness: 1 }), 170);
  private bodies: Body[] = [];
  private events: { at: number; run: () => void }[] = [];
  private tremble = 0;
  private words = new Group();
  private letters: { mesh: Mesh; x: number; from: V; turn: V }[];
  private wordWidth: number;
  private frame: (t: number, dt: number) => void;

  readonly film: Film;
  readonly look: Look;

  constructor(film: Film, look: Look) {
    this.film = film;
    this.look = look;
    this.main = look.mine ? '#f7a81b' : '#e8402c';
    this.other = look.mine ? '#d8322f' : '#f7a81b';
    this.party = look.mine ? ['#ffd166', '#f7a81b', '#fff3cf', '#4db5ff', '#ffffff', '#ff5d8f'] : ['#ff9c8c', '#ff4f38', '#ffd0c7', '#ffb199', '#ffffff', '#b04cff'];
    this.dir = look.toRight ? 1 : -1;
    const { sun, scene, hud } = this;
    sun.position.set(7, 14, 10);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.bias = -0.0008;
    sun.shadow.normalBias = 0.03;
    Object.assign(sun.shadow.camera, { left: -13, right: 13, top: 13, bottom: -13, far: 50 });
    scene.add(sun, sun.target, this.sky, this.paper.mesh, this.sparks.mesh, this.smoke.mesh);

    const gold = look.mine;
    const { letters, width } = lettering(look.text, paint(gold ? '#ffc028' : '#ff5a40', { metalness: 0.3, roughness: 0.18, emissive: gold ? '#ff9d00' : '#ff2a10', emissiveIntensity: 0.28 }), chrome(gold ? '#b3271e' : '#7b86a8'));
    this.wordWidth = width;
    this.letters = letters.map((l) => ({ ...l, from: [rand(-40, 40), rand(-30, 30), rand(10, 40)], turn: [rand(-6, 6), rand(-6, 6), rand(-4, 4)] }));
    this.words.add(...letters.map((l) => l.mesh));
    this.words.visible = false;
    const key = new DirectionalLight('#ffffff', 2.2);
    key.position.set(-10, 20, 30);
    hud.add(this.words, key, new HemisphereLight('#ffffff', '#404a80', 0.9));
    this.frame = film.build(this);
  }

  /** Puts something in the scene, where it already is if no place is given. */
  add<T extends Object3D>(o: T, x?: number, y = 0, z = 0, size = 1): T {
    if (x !== undefined) o.position.set(x, y, z);
    o.scale.multiplyScalar(size);
    this.scene.add(o);
    return o;
  }
  /** Runs something once, when the film gets there. */
  at(time: number, run: () => void) { this.events.push({ at: time, run }); }
  /** Camera keyframes of [time, x, y, z, and the point it looks at]. */
  view(t: number, frames: number[][], ease = smooth) {
    const [x, y, z, a, b, c] = keys(t, frames, ease) as [number, number, number, number, number, number];
    this.camera.position.set(x, y, z);
    this.camera.lookAt(a, b, c);
  }
  shake(n: number) { this.tremble = Math.max(this.tremble, n); }

  private emit(to: Swarm, color: string, p: V, v: V, life: number, size: number, more: Partial<Bit> = {}) {
    to.add({ p: new Vector3(...p), v: new Vector3(...v), turn: new Vector3(rand(-9, 9), rand(-9, 9), rand(-9, 9)), angle: new Vector3(rand(0, 6), rand(0, 6), 0), born: this.time, life, size, drag: 1.4, fall: 5, grow: false, ...more }, color);
  }
  burst(x: number, y: number, z: number, count = 60, speed = 9, colors = this.party) {
    for (let i = 0; i < count; i++) {
      const a = rand(0, Math.PI * 2), u = rand(-1, 1), r = Math.sqrt(1 - u * u), v = speed * rand(0.35, 1);
      this.emit(this.sparks, colors[i % colors.length]!, [x, y, z], [Math.cos(a) * r * v, u * v, Math.sin(a) * r * v], rand(0.5, 1.2), rand(0.8, 2), { drag: 1.8 });
    }
  }
  puff(x: number, y: number, z: number, count = 6, size = 1, color = '#f1f3ff', push: V = [0, 0.8, 0]) {
    for (let i = 0; i < count; i++) this.emit(this.smoke, color, [x + rand(-0.3, 0.3) * size, y, z + rand(-0.3, 0.3) * size], [push[0] + rand(-1.6, 1.6) * size, push[1] + rand(0, 1.2) * size, push[2] + rand(-1.6, 1.6) * size], rand(0.5, 1), size * rand(0.7, 1.4), { fall: -0.6, drag: 2.2, grow: true });
  }
  /** Two cannons of paper from the sides of the view. */
  confetti(count = 260, x = 0, y = 0, z = 0, wide = 8) {
    for (let i = 0; i < count; i++) {
      const side = i % 2 ? 1 : -1;
      this.emit(this.paper, this.party[i % this.party.length]!, [x + side * wide, y, z + rand(-2, 2)], [-side * rand(1, wide * 1.7), rand(7, 17), rand(-3, 4)], rand(2.6, 4.6), rand(0.8, 1.5), { drag: 0.9, fall: 7 });
    }
  }
  fireworks(from: number, count: number, x = 0, y = 9, z = -12) {
    for (let i = 0; i < count; i++) this.at(from + i * 0.42, () => this.burst(x + rand(-11, 11), y + rand(-2, 3), z, 60, 11, [this.party[i % this.party.length]!, '#ffffff']));
  }
  /** Lets go of something, which then flies, falls and bounces. */
  fling(o: Object3D, v: V, turn: V = [rand(-8, 8), rand(-8, 8), rand(-8, 8)], floor = 0, turning = o) { this.bodies.push({ o, v: new Vector3(...v), turn: new Vector3(...turn), floor, turning }); }
  /** Takes hold of it again. */
  catch(o: Object3D) { this.bodies = this.bodies.filter((b) => b.o !== o); }

  /** A stadium at night around the field. */
  stadium(sky = ['#0b1030', '#2b3a86']) {
    this.backdrop(sky);
    this.scene.add(field(this.main), stands());
  }
  backdrop([top, bottom]: string[]) {
    this.scene.background = drawing(16, 256, (c) => { const g = c.createLinearGradient(0, 0, 0, 256); g.addColorStop(0, top!); g.addColorStop(1, bottom!); c.fillStyle = g; c.fillRect(0, 0, 16, 256); });
  }
  /** For films over the video: a floor that only shows shadows. */
  shadows() {
    const floor = new Mesh(new PlaneGeometry(80, 80), new ShadowMaterial({ opacity: 0.5 }));
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.scene.add(floor);
  }

  resize(aspect: number) {
    // Narrow windows still see the width a film is made for.
    this.camera.aspect = aspect;
    this.camera.fov = aspect < 1.6 ? (2 * Math.atan(Math.tan((42 * Math.PI) / 360) * (1.6 / aspect)) * 180) / Math.PI : 42;
    this.camera.updateProjectionMatrix();
    this.hudCamera.aspect = aspect;
    this.hudCamera.updateProjectionMatrix();
    this.hudCamera.position.z = 100;
    const high = 2 * 100 * Math.tan(Math.PI / 12), wide = high * aspect;
    const size = Math.min((wide * (this.look.full ? 0.86 : 0.8)) / this.wordWidth, (high * 0.25) / 7);
    this.words.scale.setScalar(size);
    this.words.position.y = high * 0.25;
  }

  step(dt: number) {
    const t = this.time += dt;
    for (const e of this.events) if (e.at <= t) { e.at = Infinity; e.run(); }
    this.frame(t, dt);
    for (const b of this.bodies) {
      b.v.y -= 19 * dt;
      b.o.position.addScaledVector(b.v, dt);
      b.turning.rotation.x += b.turn.x * dt; b.turning.rotation.y += b.turn.y * dt; b.turning.rotation.z += b.turn.z * dt;
      if (b.o.position.y < b.floor && b.v.y < 0) { b.o.position.y = b.floor; b.v.y *= -0.42; b.v.x *= 0.7; b.v.z *= 0.7; b.turn.multiplyScalar(0.55); }
    }
    for (const s of [this.paper, this.sparks, this.smoke]) s.step(t, dt);
    this.tremble *= Math.exp(-dt * 5);
    if (this.tremble > 0.004) { this.camera.position.x += rand(-1, 1) * this.tremble; this.camera.position.y += rand(-1, 1) * this.tremble; this.camera.rotateZ(rand(-1, 1) * this.tremble * 0.04); }
    this.spell(t);
  }

  private spell(t: number) {
    const { hit, length, intro } = this.film;
    this.words.visible = t >= hit;
    if (t < hit) return;
    this.letters.forEach(({ mesh, x, from, turn }, i) => {
      const k = span(t, hit + i * 0.045, hit + i * 0.045 + 0.55);
      const away = 1 - (intro === 'drop' ? bounce(k) : spring(k));
      mesh.position.set(x, 0, 0);
      mesh.rotation.set(0, 0, 0);
      let size = k > 0 ? 1 : 0;
      if (intro === 'drop') mesh.position.y += away * 30;
      else if (intro === 'rise') { mesh.position.y -= away * 45; size *= 1 + Math.sin(k * Math.PI) * 0.2; }
      else if (intro === 'spin') { mesh.rotation.y = away * Math.PI * 3; size *= clamp(k * 3) * (1 - away); }
      else if (intro === 'zoom') { mesh.position.z += away * 60; mesh.rotation.z = away * 0.8; }
      else if (intro === 'roll') { mesh.position.x += away * -this.dir * 70; mesh.rotation.z = away * this.dir * 7; }
      else { mesh.position.x += from[0] * away; mesh.position.y += from[1] * away; mesh.position.z += from[2] * away; mesh.rotation.set(turn[0] * away, turn[1] * away, turn[2] * away); }
      // A wave runs through the letters, and one full turn halfway.
      const calm = span(t, hit + 0.9, hit + 1.4);
      mesh.position.y += Math.sin(t * 5 - i * 0.6) * 0.55 * calm;
      mesh.rotation.y += Math.sin(t * 2.4 - i * 0.35) * 0.32 * calm + smooth(span(t, hit + 1.5 + i * 0.05, hit + 2.1 + i * 0.05)) * Math.PI * 2;
      const out = slow(span(t, length - 0.6 + i * 0.015, length - 0.1 + i * 0.015));
      mesh.position.x += from[0] * out; mesh.position.y += (from[1] + 30) * out; mesh.rotation.z += turn[2] * out;
      mesh.scale.setScalar(Math.max(0.0001, size * (1 - out)));
    });
    this.words.rotation.set(0.1, Math.sin(t * 1.3) * 0.12, 0);
  }
}

/** Something bright to reflect, for the shiny parts. */
function surroundings(renderer: WebGLRenderer): Texture {
  const room = new Scene();
  room.background = new Color('#28305c');
  room.add(box(30, 0.1, 30, lit('#0d1024'), 0, -9, 0), box(16, 0.1, 5, lit('#ffffff'), 0, 9, 3), box(0.1, 9, 5, lit('#ffb35c'), -11, 2, 3), box(0.1, 9, 5, lit('#74a8ff'), 11, 2, 3), box(12, 2.5, 0.1, lit('#ffffff'), 0, 5, 12), box(18, 1, 0.1, lit('#ffd9a0'), 0, -2, 12));
  const maker = new PMREMGenerator(renderer);
  const map = maker.fromScene(room, 0.03).texture;
  maker.dispose();
  return map;
}

/** Sets up a film on a canvas. Throws where 3D is missing or would be drawn without a graphics card. */
export function open(canvas: HTMLCanvasElement, film: Film, look: Look) {
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'high-performance', failIfMajorPerformanceCaveat: true });
  // Chromium does not always admit that it draws on the processor, which would stutter and starve the video.
  const gl = renderer.getContext();
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  const card = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
  if (/swiftshader|llvmpipe|basic render|software/i.test(card)) { renderer.dispose(); renderer.forceContextLoss(); throw new Error(`no graphics card (${card})`); }
  const stage = new Stage(film, look);
  let fine = Math.min(devicePixelRatio, 1600 / Math.max(1, canvas.clientWidth));
  const fit = () => { renderer.setPixelRatio(fine); renderer.setSize(canvas.clientWidth, canvas.clientHeight, false); stage.resize(canvas.clientWidth / Math.max(1, canvas.clientHeight)); };
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  renderer.autoClear = false;
  stage.scene.environment = stage.hud.environment = surroundings(renderer);
  stage.scene.environmentIntensity = 0.55;
  fit();
  return {
    stage,
    /** Compiles everything first, so the film starts without a hitch. */
    ready: async () => { stage.step(0); await Promise.all([renderer.compileAsync(stage.scene, stage.camera), renderer.compileAsync(stage.hud, stage.hudCamera)]); },
    draw() { renderer.clear(); renderer.render(stage.scene, stage.camera); renderer.clearDepth(); renderer.render(stage.hud, stage.hudCamera); },
    resize: fit,
    /** For slower machines. */
    coarser() { fine *= 0.7; fit(); },
    close() { renderer.dispose(); renderer.forceContextLoss(); },
  };
}
