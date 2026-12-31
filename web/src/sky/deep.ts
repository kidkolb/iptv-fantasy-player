// The 3D sky: drifting gas, a spiral galaxy of stars, a ringed planet with a moon, and shooting stars.
import {
  AdditiveBlending, BufferAttribute, BufferGeometry, Color, DoubleSide, Group, LinearFilter, Mesh, MirroredRepeatWrapping, OrthographicCamera, PerspectiveCamera, PlaneGeometry, Points,
  RingGeometry, Scene, ShaderMaterial, SphereGeometry, Vector2, Vector3, WebGLRenderTarget,
} from 'three';
import { cardRenderer } from '../films/card.ts';
import { HOLE, hunger, scenery } from './hole.ts';

const NOISE = /* glsl */ `
  float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
  float fbm(vec2 p) { float v = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { v += a * noise(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p; a *= 0.5; } return v; }`;
const FLAT = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';

/** Gas that folds slowly into itself. Drawn small and stretched, which suits clouds and costs little. */
export const gas = () => new ShaderMaterial({
  depthTest: false, depthWrite: false, uniforms: { time: { value: 0 }, aspect: { value: 1.6 }, look: { value: new Vector2() } }, vertexShader: FLAT,
  fragmentShader: `varying vec2 vUv; uniform float time, aspect; uniform vec2 look; ${NOISE}
  void main() {
    vec2 p = (vUv - 0.5) * vec2(aspect, 1.0) * 2.1 + look * 0.12 + vec2(time * 0.004, 0.0);
    vec2 q = vec2(fbm(p + time * 0.012), fbm(p + vec2(5.2, 1.3) - time * 0.010));
    vec2 r = vec2(fbm(p + 2.6 * q + vec2(1.7, 9.2)), fbm(p + 2.6 * q + vec2(8.3, 2.8) + time * 0.014));
    float f = fbm(p + 2.4 * r);
    float band = exp(-pow(p.y + p.x * 0.42 + (q.x - 0.5) * 0.9, 2.0) / 0.55);
    float thick = smoothstep(0.36, 0.86, f) * (0.42 + band * 0.85);
    vec3 c = mix(vec3(0.05, 0.13, 0.42), vec3(0.42, 0.10, 0.50), smoothstep(0.35, 0.68, r.x));
    c = mix(c, vec3(0.02, 0.42, 0.55), smoothstep(0.52, 0.8, q.y) * 0.75);
    c = mix(c, vec3(1.0, 0.42, 0.36), pow(smoothstep(0.5, 0.92, f), 2.0) * band * 0.65);
    float dust = smoothstep(0.5, 0.78, fbm(p * 2.3 + r * 1.6 + 20.0)) * band;
    gl_FragColor = vec4(vec3(0.012, 0.014, 0.045) + c * thick * (1.0 - dust * 0.8) * 0.95, 1.0);
  }`,
});
export const stretched = (map: WebGLRenderTarget) => new ShaderMaterial({
  depthTest: false, depthWrite: false, uniforms: { map: { value: map.texture }, time: { value: 0 } }, vertexShader: FLAT,
  // A trace of grain, or the dark parts show steps.
  fragmentShader: `varying vec2 vUv; uniform sampler2D map; ${NOISE} void main() { gl_FragColor = vec4(texture2D(map, vUv).rgb + (hash(gl_FragCoord.xy * 0.713) - 0.5) / 170.0, 1.0); }`,
});

/** The sky as the black hole bends it. */
const bent = (map: WebGLRenderTarget) => new ShaderMaterial({
  depthTest: false, depthWrite: false, uniforms: { map: { value: map.texture }, at: { value: new Vector2() }, aspect: { value: 1.6 }, size: { value: 0 }, shine: { value: 1 }, light: { value: 1 }, flash: { value: 0 }, time: { value: 0 } }, vertexShader: FLAT,
  fragmentShader: `varying vec2 vUv; uniform sampler2D map; uniform vec2 at; uniform float aspect, size, shine, light, flash, time; ${NOISE} ${HOLE}
  void main() {
    vec2 wide = vec2(aspect, 1.0), d = (vUv - at) * wide; float r = max(length(d), 1e-5);
    float bend = 3.4 * size * size / (r * r), a = min(bend * 0.55, 2.5), s = sin(a), c = cos(a);
    vec3 sky = texture2D(map, at + mat2(c, -s, s, c) * d * (1.0 - min(bend, 3.0)) / wide).rgb * light;
    if (size > 0.0 && r < size * 9.0) { vec4 h = hole(d, size, time); sky = sky * (1.0 - h.a) + h.rgb * shine; }
    if (flash > 0.0) { float f = flash * flash; sky += vec3(0.78, 0.86, 1.0) * (f * 0.03 / (r * r + 0.004) + flash * exp(-abs(d.y) * 90.0) * exp(-abs(d.x) * 2.0) + f * 0.35); }
    gl_FragColor = vec4(sky, 1.0);
  }`,
});

/** Where the black hole is in its own picture, for the TV. */
export const blackHole = () => new ShaderMaterial({
  transparent: true, depthTest: false, uniforms: { time: { value: 0 } }, vertexShader: FLAT,
  fragmentShader: `varying vec2 vUv; uniform float time; ${NOISE} ${HOLE} void main() { vec2 d = vUv - 0.5; vec4 h = hole(d, 0.11, time); float edge = smoothstep(0.5, 0.36, length(d)); gl_FragColor = vec4(h.rgb * edge, h.a * edge); }`,
});

/** Round soft points. The brightest get a cross of light. */
const dots = (vertex: string, extra = {}) => new ShaderMaterial({
  transparent: true, depthWrite: false, blending: AdditiveBlending, uniforms: { time: { value: 0 }, scale: { value: 1 }, ...extra },
  vertexShader: `attribute vec3 tint; attribute vec4 kind; uniform float time, scale; varying vec4 vColor; varying float vStar; ${vertex}`,
  fragmentShader: `varying vec4 vColor; varying float vStar;
  void main() {
    vec2 p = gl_PointCoord * 2.0 - 1.0; float d = length(p); if (d > 1.0) discard;
    float soft = pow(1.0 - d, 2.0);
    float cross = (exp(-abs(p.x) * 26.0) + exp(-abs(p.y) * 26.0)) * pow(1.0 - d, 1.6) * 0.75 + exp(-d * d * 60.0) * 1.6 + soft * 0.16;
    gl_FragColor = vec4(vColor.rgb, vColor.a * mix(soft, cross, vStar));
  }`,
});

const bell = () => (Math.random() + Math.random() + Math.random() - 1.5) / 1.5;
const TINTS = ['#ffffff', '#bcd2ff', '#ffe0b8', '#d8c2ff', '#a9f0ff'].map((c) => new Color(c));

function points(count: number, material: ShaderMaterial, fill: (i: number) => { at: [number, number, number]; tint: Color; kind: [size: number, light: number, phase: number, star: number] }) {
  const at = new Float32Array(count * 3), tint = new Float32Array(count * 3), kind = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) { const d = fill(i); at.set(d.at, i * 3); d.tint.toArray(tint, i * 3); kind.set(d.kind, i * 4); }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(at, 3)); g.setAttribute('tint', new BufferAttribute(tint, 3)); g.setAttribute('kind', new BufferAttribute(kind, 4));
  const p = new Points(g, material);
  p.frustumCulled = false;
  return p;
}

/** Four arms of stars around a warm bulge, with clouds of gas and pink nurseries along them. */
export function spiral() {
  const see = 'void main() { vec4 p = modelViewMatrix * vec4(position, 1.0); float tw = 0.8 + 0.2 * sin(time * (0.6 + kind.z) + kind.z * 40.0); vColor = vec4(tint, kind.y * tw); vStar = kind.w; gl_PointSize = clamp(kind.x * scale / -p.z, 1.0, 420.0); gl_Position = projectionMatrix * p; }';
  const warm = new Color('#ffd9a0'), blue = new Color('#8fb4ff'), violet = new Color('#a986ff'), pink = new Color('#ff6fae'), teal = new Color('#57d6ff');
  const arm = (r: number, wide: number) => { const main = Math.random() < 0.66; return (main ? Math.floor(Math.random() * 2) * Math.PI : Math.PI / 2 + Math.floor(Math.random() * 2) * Math.PI) + Math.log(1 + r * 9) * 2.35 + bell() * wide * (main ? 1 : 1.5) * (1 - r * 0.45); };
  const stars = points(46_000, dots(see), (i) => {
    if (i < 11_000) { // The bulge.
      const r = Math.abs(bell()) ** 1.5 * 4.6, a = Math.random() * 7, u = bell();
      return { at: [Math.cos(a) * r, u * 1.5 * Math.exp(-r * 0.5), Math.sin(a) * r], tint: warm.clone().lerp(TINTS[0]!, Math.random() * 0.4), kind: [0.1 + Math.random() * 0.08, 0.1 + Math.random() * 0.17, Math.random(), 0] };
    }
    const r = 0.06 + Math.random() ** 0.8 * 0.94, a = arm(r, 0.62), d = r * 15 + bell() * 0.5;
    const tint = warm.clone().lerp(Math.random() < 0.3 ? violet : blue, Math.min(1, r * 1.7)).lerp(TINTS[0]!, Math.random() * 0.45);
    const bright = Math.random() < 0.012;
    return { at: [Math.cos(a) * d, bell() * 0.34, Math.sin(a) * d], tint, kind: [bright ? 0.7 : 0.07 + Math.random() * 0.1, bright ? 0.8 : (0.25 + Math.random() * 0.5) * (1.1 - r * 0.6), Math.random(), bright ? 1 : 0] };
  });
  const clouds = points(620, dots(see), (i) => {
    if (i < 14) return { at: [bell() * 0.6, 0, bell() * 0.6], tint: warm, kind: [5 + Math.random() * 6, 0.055, 0, 0] };
    const nursery = i % 7 === 0, r = 0.12 + Math.random() ** 0.8 * 0.82, a = arm(r, 0.34), d = r * 15;
    return { at: [Math.cos(a) * d, bell() * 0.2, Math.sin(a) * d], tint: nursery ? pink : Math.random() < 0.25 ? teal : blue.clone().lerp(violet, Math.random()), kind: nursery ? [0.5 + Math.random() * 0.7, 0.3, 0, 0] : [2.2 + Math.random() * 3, 0.05 * (1.2 - r * 0.6), 0, 0] };
  });
  return { turning: new Group().add(clouds, stars), looks: [stars.material as ShaderMaterial, clouds.material as ShaderMaterial] };
}

/** A banded giant with rings, lit by the galaxy. */
export function planet() {
  const light = { value: new Vector3(0.75, 0.32, 0.55).normalize() }, time = { value: 0 };
  const see = 'varying vec3 vN, vAt, vEye; void main() { vN = normalize(mat3(modelMatrix) * normal); vAt = position; vec4 w = modelMatrix * vec4(position, 1.0); vEye = normalize(cameraPosition - w.xyz); gl_Position = projectionMatrix * viewMatrix * w; }';
  const globe = new Mesh(new SphereGeometry(1, 64, 48), new ShaderMaterial({
    uniforms: { light, time }, vertexShader: see,
    fragmentShader: `varying vec3 vN, vAt, vEye; uniform vec3 light; uniform float time; ${NOISE}
    void main() {
      float a = atan(vAt.z, vAt.x) / 6.2832;
      vec2 p = vec2((abs(a) * 7.0) + time * 0.02, vAt.y * 5.0);
      float warp = fbm(p * vec2(1.0, 2.2));
      float b = noise(vec2(vAt.y * 9.0 + warp * 1.1, 3.0)) * 0.65 + noise(vec2(vAt.y * 26.0 + warp * 2.0, 9.0)) * 0.35;
      vec3 c = mix(vec3(0.20, 0.16, 0.46), vec3(0.92, 0.62, 0.52), smoothstep(0.2, 0.8, b)); c = mix(c, vec3(0.98, 0.86, 0.70), smoothstep(0.66, 0.95, b));
      float sun = dot(vN, light), rim = pow(1.0 - max(0.0, dot(vN, vEye)), 3.0);
      vec3 lit = c * smoothstep(-0.12, 0.9, sun) + vec3(0.35, 0.5, 1.0) * rim * smoothstep(-0.35, 0.6, sun) * 0.9 + c * vec3(0.03, 0.03, 0.08);
      gl_FragColor = vec4(lit, 1.0);
    }`,
  }));
  const air = new Mesh(new SphereGeometry(1.16, 48, 32), new ShaderMaterial({
    transparent: true, depthWrite: false, blending: AdditiveBlending, uniforms: { light }, vertexShader: see,
    fragmentShader: 'varying vec3 vN, vAt, vEye; uniform vec3 light; void main() { float d = dot(vN, vEye); gl_FragColor = vec4(vec3(0.35, 0.5, 1.0) * pow(smoothstep(0.0, 0.52, d), 2.0) * smoothstep(1.0, 0.5, d) * smoothstep(-0.3, 0.8, dot(vN, light)) * 0.5, 1.0); }',
  }));
  const rings = new Mesh(new RingGeometry(1.4, 2.5, 160, 1), new ShaderMaterial({
    transparent: true, depthWrite: false, side: DoubleSide, uniforms: { light }, vertexShader: 'varying vec3 vAt, vW; void main() { vAt = position; vW = mat3(modelMatrix) * position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec3 vAt, vW; uniform vec3 light; ${NOISE}
    void main() {
      float r = length(vAt.xy), k = (r - 1.4) / 1.1;
      float grain = 0.35 + 0.65 * noise(vec2(r * 34.0, 1.0)) * (0.6 + 0.4 * noise(vec2(r * 120.0, 4.0)));
      float gap = 1.0 - smoothstep(0.03, 0.0, abs(k - 0.63) - 0.015);
      float size = length(vW) / r, along = dot(vW, light), off = length(vW - light * along) / size;
      float shade = along < 0.0 ? smoothstep(0.93, 1.05, off) : 1.0;
      gl_FragColor = vec4(mix(vec3(0.95, 0.80, 0.68), vec3(0.66, 0.68, 0.98), k) * (0.12 + 0.88 * shade), grain * gap * smoothstep(0.0, 0.06, k) * smoothstep(1.0, 0.9, k) * 0.8);
    }`,
  }));
  rings.rotation.x = Math.PI / 2;
  const moon = new Mesh(new SphereGeometry(0.17, 32, 24), new ShaderMaterial({ uniforms: { light }, vertexShader: see, fragmentShader: `varying vec3 vN, vAt, vEye; uniform vec3 light; ${NOISE} void main() { gl_FragColor = vec4(vec3(0.72, 0.76, 0.88) * (0.55 + 0.6 * fbm(vAt.xy * 22.0)) * smoothstep(-0.05, 0.9, dot(vN, light)) + 0.012, 1.0); }` }));
  const tilted = new Group().add(globe, air, rings);
  tilted.rotation.set(-0.3, 0, -0.38);
  return { all: new Group().add(tilted, moon), step(t: number) { time.value = t; const a = t * 0.035 + 0.6; moon.position.set(Math.cos(a) * 3.3, Math.sin(a) * 0.8, Math.sin(a) * 3.3); } };
}

/** Stars all around, streaming slowly past. */
export function field() {
  const near = dots(`uniform vec2 look;
    void main() { vec3 q = position; q.x = mod(q.x - time * (0.25 + kind.z * 0.5) + 60.0, 120.0) - 60.0; q.y = mod(q.y + time * 0.1 + 35.0, 70.0) - 35.0;
      vec4 p = modelViewMatrix * vec4(q, 1.0); float tw = 0.62 + 0.38 * sin(time * (0.7 + kind.z * 2.2) + kind.z * 90.0);
      vColor = vec4(tint, kind.y * tw); vStar = kind.w; gl_PointSize = clamp(kind.x * scale / -p.z * (0.85 + 0.25 * tw), 1.2, 90.0); gl_Position = projectionMatrix * p; }`);
  return { look: near, all: points(2_600, near, () => {
    const star = Math.random() < 0.045;
    return { at: [(Math.random() - 0.5) * 120, (Math.random() - 0.5) * 70, -14 - Math.random() * 50], tint: TINTS[Math.floor(Math.random() * TINTS.length)]!, kind: [star ? 0.9 + Math.random() * 1.1 : 0.1 + Math.random() * 0.13, star ? 0.95 : 0.45 + Math.random() * 0.5, Math.random(), star ? 1 : 0] };
  }) };
}

const TRAIL = new Vector3(1, 0, 0), AXIS = new Vector3(0, 0, 1);

/** Sets the sky up on a canvas. Throws without a graphics card. */
export function deepSky(canvas: HTMLCanvasElement) {
  const renderer = cardRenderer(canvas, { alpha: false, powerPreference: 'default' });
  renderer.autoClear = false;
  const scene = new Scene(), camera = new PerspectiveCamera(46, 1, 0.1, 400), flat = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const whole = new WebGLRenderTarget(1, 1, { minFilter: LinearFilter, magFilter: LinearFilter, samples: 4, wrapS: MirroredRepeatWrapping, wrapT: MirroredRepeatWrapping });
  const small = new WebGLRenderTarget(480, 270, { minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: false });
  const clouds = new Mesh(new PlaneGeometry(2, 2), gas()), back = new Mesh(new PlaneGeometry(2, 2), stretched(small));
  const lens = new Mesh(new PlaneGeometry(2, 2), bent(whole));
  clouds.frustumCulled = back.frustumCulled = lens.frustumCulled = false;
  const gasScene = new Scene().add(clouds), backScene = new Scene().add(back), lensScene = new Scene().add(lens);

  const galaxy = spiral(), giant = planet();
  const disk = new Group().add(galaxy.turning);
  scene.add(disk, giant.all);

  const { look: near, all: around } = field();
  scene.add(around);

  const comet = new Mesh(new PlaneGeometry(1, 1).translate(-0.5, 0, 0), new ShaderMaterial({
    transparent: true, depthWrite: false, depthTest: false, blending: AdditiveBlending, uniforms: { life: { value: 0 } }, vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'varying vec2 vUv; uniform float life; void main() { float w = exp(-pow((vUv.y - 0.5) * 9.0 / (0.25 + vUv.x), 2.0)); gl_FragColor = vec4(mix(vec3(0.45, 0.4, 1.0), vec3(1.0), pow(vUv.x, 3.0)), w * pow(vUv.x, 2.2) * life); }',
  }));
  comet.visible = false;
  scene.add(comet);
  let flight: { from: Vector3; way: Vector3; start: number } | null = null, next = 4;

  let ratio = Math.min(devicePixelRatio, 1.25), time = 0, drawn = 0, w = 1, h = 1;
  const aim = new Vector2(), look = new Vector2(), home = new Vector3(), heart = new Vector3();
  const resize = () => {
    w = Math.max(1, innerWidth); h = Math.max(1, innerHeight);
    renderer.setPixelRatio(ratio); renderer.setSize(w, h, false); whole.setSize(Math.ceil(w * ratio), Math.ceil(h * ratio));
    camera.aspect = w / h; camera.updateProjectionMatrix();
    clouds.material.uniforms.aspect!.value = lens.material.uniforms.aspect!.value = w / h;
    const scale = h * ratio / Math.tan(camera.fov * Math.PI / 360) / 2;
    for (const m of [near, ...galaxy.looks]) m.uniforms.scale!.value = scale;
    // Both stay in view on any window: the galaxy low on the right, the planet high above it.
    const half = Math.tan(camera.fov * Math.PI / 360);
    disk.position.set(30 * half * camera.aspect * 0.36, -30 * half * 0.24, -30);
    home.set(26 * half * camera.aspect * 0.7, 26 * half * 0.58, -26);
  };
  resize();
  return {
    resize,
    point(x: number, y: number) { aim.set(x, y); },
    /** Fewer pixels for a slower machine. False when there is nothing left to give. */
    coarser() { if (ratio <= 0.6) return false; ratio *= 0.75; resize(); return true; },
    draw(dt: number) {
      time += dt;
      look.lerp(aim, Math.min(1, dt * 1.6));
      camera.position.set(look.x * 1.6 + Math.sin(time * 0.05) * 0.9, -look.y * 1.1 + Math.cos(time * 0.041) * 0.6, 0);
      camera.rotation.set(-look.y * 0.02, -look.x * 0.03, Math.sin(time * 0.03) * 0.012);
      disk.rotation.set(0.98 + Math.sin(time * 0.037) * 0.07, 0, -0.34 + Math.sin(time * 0.029) * 0.05);
      galaxy.turning.rotation.y = time * 0.022;
      const { eaten, reborn } = hunger(), now = scenery(eaten, reborn);
      disk.scale.setScalar(Math.max(0.001, now.galaxy));
      // The planet spirals in.
      giant.all.position.copy(home).sub(disk.position).applyAxisAngle(AXIS, -now.pull * 2.6).multiplyScalar(1 - now.pull).add(disk.position);
      giant.all.scale.setScalar(Math.max(0.001, 1.4 * now.planet * (1 - now.pull) ** 0.7));
      camera.updateMatrixWorld();
      heart.copy(disk.position).project(camera);
      const l = lens.material.uniforms;
      (l.at!.value as Vector2).set(heart.x / 2 + 0.5, heart.y / 2 + 0.5);
      l.size!.value = now.size; l.shine!.value = now.shine; l.light!.value = now.light; l.flash!.value = now.flash; l.time!.value = time;
      giant.step(time);
      for (const m of [near, clouds.material, ...galaxy.looks]) m.uniforms.time!.value = time;
      clouds.material.uniforms.look!.value.set(look.x, -look.y);
      if (!flight && time > next) { const left = Math.random() < 0.5 ? 1 : -1; flight = { from: new Vector3(-left * (4 + Math.random() * 12), 5 + Math.random() * 5, -24), way: new Vector3(left * (15 + Math.random() * 8), -4 - Math.random() * 6, 0), start: time }; }
      const k = flight ? (time - flight.start) / 1.15 : 1;
      comet.visible = k < 1;
      if (flight && k < 1) { comet.position.copy(flight.from).addScaledVector(flight.way, k); comet.quaternion.setFromUnitVectors(TRAIL, flight.way.clone().normalize()); comet.scale.set(7 * Math.min(1, k * 4), 0.34, 1); (comet.material as ShaderMaterial).uniforms.life!.value = Math.min(1, k * 8) * (1 - k); } else if (flight) { flight = null; next = time + 5 + Math.random() * 10; }
      if (drawn++ % 3 === 0) { renderer.setRenderTarget(small); renderer.render(gasScene, flat); renderer.setRenderTarget(null); } // Too slow to see, and dear to draw.
      renderer.setRenderTarget(whole); renderer.clear(); renderer.render(backScene, flat); renderer.render(scene, camera);
      renderer.setRenderTarget(null); renderer.render(lensScene, flat);
    },
    close() { small.dispose(); whole.dispose(); renderer.dispose(); renderer.forceContextLoss(); },
  };
}
