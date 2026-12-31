// Draws what the TV shows as clips and pictures. Driven by render.ts, one frame at a time.
import '@fontsource-variable/archivo';
import { Group, HalfFloatType, LinearFilter, Mesh, OrthographicCamera, PerspectiveCamera, PlaneGeometry, Scene, ShaderMaterial, WebGLRenderTarget, type Object3D } from 'three';
import type { Play } from '../../shared/fantasy.ts';
import { cardRenderer } from '../../web/src/films/card.ts';
import { FILMS } from '../../web/src/films/index.ts';
import { open } from '../../web/src/films/stage.ts';
import { BATTLE } from '../../web/src/sky/battle.ts';
import { visit } from '../../web/src/sky/bigfoot.ts';
import { blackHole, field, gas, planet, spiral, stretched } from '../../web/src/sky/deep.ts';
import { duel, DUEL, DUEL_SIZE } from '../../web/src/sky/duel.ts';
import { intruder } from '../../web/src/sky/intruder.ts';
import { VISIT, type Point } from '../../web/src/sky/tear.ts';

const RATE = 30;
/** The part of the screen that Bigfoot uses: left, top, width, height. */
const CROP = [520, 120, 760, 600];
const slug = (s: string) => s.toLowerCase().replace(/[^a-z]+/g, '-').replace(/^-|-$/g, '');
interface Clip { name: string; /** Pictures a second, if not the usual. */ rate?: number; frames: number; start(): { canvas: HTMLCanvasElement; draw(frame: number): void; /** Goes on by one without drawing. */ skip?(): void; done(): unknown } }

const sheet = (w: number, h: number) => {
  const canvas = document.createElement('canvas');
  Object.assign(canvas.style, { width: `${w}px`, height: `${h}px` });
  document.body.replaceChildren(canvas);
  return canvas;
};

const clips = new Map<string, Clip>();
const films: Partial<Record<Play, { file: string; hit: number; length: number; full: boolean }[]>> = {};
for (const [play, [text, list]] of Object.entries(FILMS) as [Play, (typeof FILMS)[Play]][]) {
  films[play] = list.map((film) => {
    const file = `${slug(text)}-${slug(film.name)}`;
    for (const mine of [true, false]) {
      const name = `${file}-${mine ? 'gold' : 'red'}`;
      clips.set(name, {
        name, frames: Math.round(film.length * RATE),
        start() {
          const canvas = sheet(1280, 720), screen = open(canvas, film, { mine, toRight: true, text, full: !!film.full });
          screen.stage.step(0);
          return { canvas, draw(frame) { if (frame) screen.stage.step(1 / RATE); screen.draw(); }, done() { screen.close(); } };
        },
      });
    }
    return { file, hit: film.hit, length: film.length, full: !!film.full };
  });
}
// The battle, larger for computers than for the TV.
for (const [i, film] of BATTLE.entries()) {
  for (const [name, w, h, rate] of [[`battle-${i + 1}`, 1280, 720, 24], [`large-battle-${i + 1}`, 1920, 1080, 30]] as const) {
    clips.set(name, {
      name, rate, frames: film.length * rate,
      start() {
        const canvas = sheet(w, h), screen = open(canvas, film, { mine: true, toRight: true, text: '', full: true });
        screen.stage.step(0);
        return { canvas, draw(frame) { if (frame) screen.stage.step(1 / rate); screen.draw(); }, skip() { screen.stage.step(1 / rate); }, done() { screen.close(); } };
      },
    });
  }
}
clips.set('intruder', {
  name: 'intruder', frames: intruder.length * RATE,
  start() {
    const canvas = sheet(540, 540), screen = open(canvas, intruder, { mine: true, toRight: true, text: '', full: false });
    // Empty at first: see clip.ts.
    return { canvas, draw(frame) { screen.stage.step(frame ? 1 / RATE : 0); if (!frame) screen.stage.scene.visible = false; screen.draw(); screen.stage.scene.visible = true; }, done() { screen.close(); } };
  },
});
for (const [i, seed] of [0.11, 0.37, 0.62, 0.88].entries()) {
  clips.set(`duel-${i + 1}`, {
    name: `duel-${i + 1}`, frames: DUEL * RATE,
    start() {
      const canvas = sheet(...DUEL_SIZE), pen = canvas.getContext('2d')!, draw = duel(i % 2 ? 1 : 0, seed);
      [canvas.width, canvas.height] = DUEL_SIZE;
      return { canvas, draw: (frame) => draw(pen, frame / RATE), done() {} };
    },
  });
}
clips.set('bigfoot', {
  name: 'bigfoot', frames: VISIT * RATE,
  start() {
    // Where the channel list is on a TV.
    const list = document.createElement('div');
    Object.assign(list.style, { position: 'fixed', left: '342px', top: '63px', width: '920px', height: '657px' });
    document.body.replaceChildren(list);
    const act = visit(list), canvas = document.querySelector<HTMLCanvasElement>('.visitor canvas')!, hands: Point[][] = [];
    let grabbed: Point[] = [];
    const tidy = (p: Point) => ({ x: Math.round(p.x * 10) / 10, y: Math.round(p.y * 10) / 10 });
    return { canvas, draw(frame) { const at = act.draw(frame / RATE); hands.push(at.held.map(tidy)); grabbed = at.grabbed.map(tidy); }, done() { act.close(); return { rate: RATE, middle: 342 + 460, crop: CROP, grabbed, hands }; } };
  },
});

// Pictures of the sky. The galaxy is seen from above; the page lays it down and turns it.
const stills: Record<string, () => HTMLCanvasElement> = {
  back() {
    const canvas = sheet(1440, 810), r = cardRenderer(canvas, { alpha: false }), scene = new Scene(), camera = new PerspectiveCamera(46, 16 / 9, 0.1, 400), flat = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
    r.setSize(1440, 810, false); r.autoClear = false;
    const small = new WebGLRenderTarget(960, 540, { minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: false, type: HalfFloatType });
    const cloud = gas(), full = (m: ShaderMaterial) => { const q = new Mesh(new PlaneGeometry(2, 2), m); q.frustumCulled = false; return new Scene().add(q); };
    cloud.uniforms.time!.value = 30; cloud.uniforms.aspect!.value = 16 / 9;
    const { look, all } = field();
    look.uniforms.scale!.value = 810 / Math.tan(camera.fov * Math.PI / 360) / 2; look.uniforms.time!.value = 30;
    scene.add(all);
    r.setRenderTarget(small); r.render(full(cloud), flat); r.setRenderTarget(null); r.clear(); r.render(full(stretched(small)), flat); r.render(scene, camera);
    return canvas;
  },
  spiral: () => alone(900, (scene, camera) => {
    const g = spiral();
    for (const l of g.looks) { l.uniforms.scale!.value = 900 / Math.tan(camera.fov * Math.PI / 360) / 2; l.uniforms.time!.value = 30; }
    const turned = new Group().add(g.turning);
    turned.rotation.x = Math.PI / 2; // From above.
    scene.add(turned);
    camera.position.z = 17 / Math.tan(camera.fov * Math.PI / 360);
    return () => {};
  }),
  'hole-1': () => dark(2),
  'hole-2': () => dark(6.5),
  planet: () => alone(560, (scene, camera) => {
    const p = planet();
    p.step(30);
    scene.add(p.all);
    camera.position.z = 3.5 / Math.tan(camera.fov * Math.PI / 360);
    return () => {};
  }),
};
const dark = (time: number) => alone(1400, (scene) => { const q = new Mesh(new PlaneGeometry(2, 2), blackHole()); q.material.uniforms.time!.value = time; q.frustumCulled = false; scene.add(q); return () => {}; });
/** Something that glows, cut out of the dark: how bright it is becomes how solid it is. */
function alone(size: number, build: (scene: Object3D, camera: PerspectiveCamera) => void) {
  const canvas = sheet(size, size), r = cardRenderer(canvas, { alpha: false, preserveDrawingBuffer: true }), scene = new Scene(), camera = new PerspectiveCamera(20, 1, 0.1, 400);
  r.setSize(size, size, false);
  build(scene, camera);
  const shot = (color: string) => {
    r.setClearColor(color); r.render(scene, camera);
    const c = document.createElement('canvas'); c.width = c.height = size;
    const pen = c.getContext('2d')!; pen.drawImage(canvas, 0, 0);
    return { c, pen, data: pen.getImageData(0, 0, size, size) };
  };
  const dark = shot('#000000'), light = shot('#202020'), d = dark.data.data, l = light.data.data;
  for (let i = 0; i < d.length; i += 4) {
    // Solid parts look the same on both; glowing ones need at least their own brightness.
    const solid = 1 - Math.max(0, Math.min(1, (l[i]! + l[i + 1]! + l[i + 2]! - d[i]! - d[i + 1]! - d[i + 2]!) / 96)), a = Math.max(solid > 0.12 ? solid : 0, d[i]! / 255, d[i + 1]! / 255, d[i + 2]! / 255);
    for (let k = 0; k < 3; k++) d[i + k] = a ? d[i + k]! / a : 0;
    d[i + 3] = a * 255;
  }
  dark.pen.putImageData(dark.data, 0, 0);
  return dark.c;
}

const picture = (c: HTMLCanvasElement) => new Promise<string>((done) => { c.toBlob((b) => { const r = new FileReader(); r.onload = () => done(String(r.result).split(',')[1]!); r.readAsDataURL(b!); }, 'image/png'); });
let now: ReturnType<Clip['start']> | null = null;
Object.assign(window, {
  studio: {
    films, rate: RATE, clips: [...clips.values()].map((c) => ({ name: c.name, frames: c.frames, rate: c.rate ?? RATE })), stills: Object.keys(stills),
    still: (name: string) => picture(stills[name]!()),
    async start(name: string) { await document.fonts.load('900 40px "Archivo Variable"'); now = clips.get(name)!.start(); },
    async frames(from: number, count: number) { const out: string[] = []; for (let i = 0; i < count; i++) { now!.draw(from + i); out.push(await picture(now!.canvas)); } return out; },
    done: () => now!.done(),
    skip(n: number) { for (let i = 0; i < n; i++) now!.skip?.(); },
  },
});
