// A cameo in the battle: Hitler as the villain in a ghost story. He runs in, stops dead, slowly looks round and points at the viewer.
// He is there to give people the creeps, not to be admired: there is no salute, and the armband has the double cross of Chaplin's
// "The Great Dictator" (1940) in place of the real emblem. Filmed by dev/tv-media; see cameo.ts for how he crosses the page.
import { CircleGeometry, CylinderGeometry, DoubleSide, MeshBasicMaterial, PointLight } from 'three';
import { place } from '../films/action.ts';
import { mix, slow, smooth, span } from '../films/ease.ts';
import { box, drawing, group, lit, orb, paint, part, player, rod, turned } from '../films/props.ts';
import type { Film } from '../films/stage.ts';
import { DREAD } from './dread.ts';

const { sin, max } = Math, PI2 = Math.PI / 2;
const SKIN = '#c9b3a4';

function band() {
  const emblem = drawing(256, 256, (c) => {
    c.fillStyle = '#f4f1ea'; c.fillRect(0, 0, 256, 256);
    c.strokeStyle = '#0c0b0d'; c.lineWidth = 22;
    for (const [x, y] of [[90, 90], [166, 166]] as const) { c.beginPath(); c.moveTo(x - 32, y - 32); c.lineTo(x + 32, y + 32); c.moveTo(x + 32, y - 32); c.lineTo(x - 32, y + 32); c.stroke(); }
  });
  const disc = part(new CircleGeometry(0.155, 32), new MeshBasicMaterial({ map: emblem }), 0.05, 0, 0.225);
  disc.rotation.y = 0.2;
  return group(rod(0.215, 0.36, paint('#d3121b', { roughness: 0.6, emissive: '#7a060b', emissiveIntensity: 0.7 })), disc);
}

function cap() {
  const cloth = paint('#2c2a26', { roughness: 0.8 }), dark = paint('#08080a', { roughness: 0.2 });
  return group(turned(rod(0.5, 0.2, cloth, 0, 0.1, 0, 0.66), -0.14), orb(0.67, cloth, 0, 0.2, 0, 1, 0.16, 1), rod(0.505, 0.12, dark), turned(orb(0.42, dark, 0, -0.05, 0.42, 1, 0.1, 0.8), 0.42));
}

export const intruder: Film = {
  name: 'The intruder', full: false, hit: 99, length: DREAD.length, intro: 'drop',
  build(s) {
    s.shadows();
    const p = s.add(player({ color: '#3a372f', pants: '#23211d', skin: SKIN, soldier: true, bare: true }));
    p.scale.setScalar(1.08);
    const flesh = paint(SKIN, { roughness: 0.6 }), hair = paint('#0f0c0a', { roughness: 0.5 }), coat = paint('#2f2c26', { roughness: 0.85, side: DoubleSide });
    const hat = cap();
    hat.position.set(0, 0.31, 0.02);
    p.head.add(orb(0.47, hair, 0, 0.08, -0.1, 1.02, 0.95, 0.95), hat, box(0.2, 0.13, 0.1, hair, 0, -0.215, 0.56));
    // Heavy lids, and a glint in what is left to see.
    const glints = [-0.17, 0.17].map((x) => { const g = orb(0.035, lit('#ff2a1a'), x, 0.03, 0.592); p.head.add(orb(0.168, flesh, x, 0.13, 0.415), g); return g; });
    p.core.add(part(new CylinderGeometry(0.44, 0.53, 0.6, 28, 1, true), coat, 0, -0.18, 0), rod(0.475, 0.1, paint('#0b0a0a', { roughness: 0.3 }), 0, 0.14, 0));
    const mark = band();
    mark.position.y = -0.22;
    p.sleeve(1).add(mark);
    const finger = group(rod(0.055, 0.34, flesh, 0, -0.17, 0));
    finger.position.y = -0.5;
    p.fist(-1).add(finger);
    for (const side of [-1, 1] as const) p.fist(side).add(rod(0.135, 0.36, coat, 0, -0.17, 0, 0.13));
    const below = new PointLight('#c8d8ff', 0, 12, 1.4);
    below.position.set(0.3, 0.3, 2.6);
    s.scene.add(below);
    const { stop, look, point, gone } = DREAD;
    s.at(gone, () => { s.puff(0, 1.6, 0, 22, 1.3, '#121216', [0, 1.4, 0], 0.8); s.puff(0, 0.6, 0.2, 14, 1.1, '#1b1b21', [0, 0.8, 0], 0.8); });
    return (t) => {
      const night = smooth(span(t, stop, point));
      s.sun.intensity = mix(2.6, 0.55, night); s.sky.intensity = mix(1.1, 0.3, night); s.scene.environmentIntensity = mix(0.55, 0.14, night);
      below.intensity = night * (15 + sin(t * 23) * 1.2);
      for (const g of glints) g.scale.setScalar(max(0.001, smooth(span(t, look + 0.5, point)) * (1 + sin(t * 6) * 0.12)));
      p.visible = t < gone;
      finger.scale.setScalar(max(0.001, span(t, point - 0.1, point + 0.2)));
      p.gape(-0.1);
      if (t < stop) {
        const brake = span(t, stop - 0.3, stop);
        place(p, 0, 0, PI2 - 0.2);
        p.run(t * 16, 0.95 * (1 - brake * 0.85));
        p.gape(-0.1);
        if (Math.random() < 0.3) s.puff(-0.5, 0.1, 0.1, 1, 0.4, '#5d5348', [-1.6, 0.3, 0], 0.7);
      } else { // Perfectly still. Then only the head turns, and after it the rest.
        const head = smooth(span(t, look, look + 1)), body = smooth(span(t, look + 0.7, point)), up = smooth(span(t, point - 0.1, point + 1)), lean = slow(span(t, point + 1, gone));
        const face = mix(PI2 - 0.2, 0, body);
        place(p, 0, 0, face);
        p.stand();
        p.head.rotation.set(0.12 * head, -face * head, 0.13 * smooth(span(t, point + 1.2, point + 2.4)));
        p.arm(1, 0.02, 0.24, 0.1);
        p.arm(-1, 1.36 * up, 0.12 * (1 - up), mix(0.15, 0.22, up)); // The finger, straight at whoever is watching.
        p.leg(-1, 0, 0, 0.08); p.leg(1, 0, 0, 0.08);
        p.core.rotation.x = 0.08 * up + 0.1 * lean;
        p.gape(-0.1);
      }
      const near = smooth(span(t, point, gone));
      s.camera.position.set(0.15, mix(1.9, 2.05, near), mix(6.1, 4.3, near)); s.camera.lookAt(0.05, mix(1.7, 2.02, near), 0);
    };
  },
};
