// The black hole at the heart of the galaxy. It takes a quarter of an hour to eat everything, and then it all begins again.
import { fast, smooth, span } from '../films/ease.ts';

export const GROW = 900, REBIRTH = 14; // Seconds.
let start = 0, grow = GROW;

/** How much is eaten and, after that, how much is back. The hole does not wait for anyone, not even during a video. */
export function hunger(now = performance.now()): { eaten: number; reborn: number; length: number; at: number } {
  let t = (now - start) / 1000;
  if (t >= grow + REBIRTH) {
    t = (t - grow - REBIRTH) % (GROW + REBIRTH);
    start = now - t * 1000;
    grow = GROW;
  }
  return { eaten: Math.min(1, t / grow), reborn: Math.max(0, (t - grow) / REBIRTH), length: grow + REBIRTH, at: t };
}
const listeners = new Set<() => void>();
/** The whole meal in half a minute, for the impatient. */
export function feed(now = performance.now()) { start = now; grow = 26; listeners.forEach((l) => l()); }
export const onFeed = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };

/** What the sky looks like at that point. */
export function scenery(eaten: number, reborn: number) {
  if (reborn > 0) return { size: 0, shine: 0, galaxy: fast(span(reborn, 0.22, 1)), pull: 0, planet: smooth(span(reborn, 0.6, 1)), light: smooth(span(reborn, 0.2, 0.55)), flash: reborn < 0.2 ? smooth(span(reborn, 0.16, 0.2)) : (1 - span(reborn, 0.2, 0.6)) ** 3 };
  return {
    /** Radius of the dark, in heights of the screen. It doubles about every hundred seconds, from a speck to more than the screen. */
    size: 0.0035 * (1.65 / 0.0035) ** eaten,
    shine: (1 - 0.3 * span(eaten, 0.6, 0.85)) * (1 - smooth(span(eaten, 0.88, 1))),
    /** The size of the galaxy, which is drawn in. */
    galaxy: 1 - 0.7 * smooth(span(eaten, 0.4, 0.98)),
    /** How far the planet has fallen. */
    pull: span(eaten, 0.46, 0.72) ** 2, planet: 1,
    light: 1 - smooth(span(eaten, 0.86, 1)), flash: 0,
  };
}

/** The dark, the thin ring of light around it, and the glowing disk, half of it bent over the top. Color, and how much of the sky is hidden. Needs fbm(). */
export const HOLE = /* glsl */ `
  float grain(vec2 q, float rho, float t) { float a = t * 2.4 / pow(rho, 1.5), s = sin(a), c = cos(a); vec2 p = mat2(c, -s, s, c) * q; return fbm(vec2(length(p) * 3.2, 0.0) + p * 1.5 + 7.0); }
  float gasAt(vec2 q, float rho, float t) { float f = fract(t / 9.0), g = fract(f + 0.5); return mix(grain(q, rho, f * 9.0), grain(q + 3.0, rho, g * 9.0), abs(f * 2.0 - 1.0)); }
  vec3 heat(float k) { return mix(mix(vec3(0.85, 0.12, 0.03), vec3(1.0, 0.45, 0.10), smoothstep(0.0, 0.5, k)), vec3(1.0, 0.86, 0.60), smoothstep(0.5, 1.0, k)); }
  vec4 hole(vec2 d, float size, float time) {
    float tilt = -0.32, s = sin(tilt), c = cos(tilt), r = length(d) / size;
    vec2 q = mat2(c, -s, s, c) * d / size;
    float dark = 1.0 - smoothstep(0.97, 1.03, r), side = 1.0 - 0.55 * q.x / max(1.0, length(q));
    // Seen nearly from the side.
    vec2 flat_ = vec2(q.x, q.y / 0.2); float rho = length(flat_), k = 1.0 - smoothstep(1.3, 4.2, rho);
    float disk = k * k * smoothstep(1.25, 1.6, rho) * (0.35 + 1.3 * gasAt(flat_, max(rho, 1.0), time)) * side;
    float front = q.y < 0.0 ? 1.0 : 1.0 - dark;
    // The far side of it, whose light is bent over and under the dark.
    float over = 1.0 + (r - 1.0) * 3.4; float j = (1.0 - smoothstep(1.0, 3.4, over)) * smoothstep(1.0, 1.35, over);
    float arch = j * (0.4 + 1.1 * gasAt(q * 2.2, max(over, 1.0), time * 0.8)) * side * mix(0.45, 1.0, smoothstep(-0.5, 0.5, q.y));
    float ring = exp(-abs(r - 1.05) * 34.0) * 1.1 * side, glow = 0.16 * exp(-max(0.0, r - 1.0) * 0.9) * (1.0 - dark);
    vec3 light = heat(k * 0.9) * disk * front * 1.5 + heat(j * 0.8) * arch * (1.0 - dark) + vec3(1.0, 0.86, 0.68) * ring + vec3(1.0, 0.42, 0.16) * glow;
    float m = max(light.r, 0.001); light *= mix((1.0 - exp(-m * 1.7)) / m, 1.0, 0.12); // Bright, but still the color of fire.
    return vec4(light, max(dark, clamp(disk * front, 0.0, 0.85)));
  }`;
