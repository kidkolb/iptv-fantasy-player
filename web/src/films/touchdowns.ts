// Ten films for touchdowns. Each fills the screen, ends with the letters, and lasts about seven seconds.
import { Mesh, MeshStandardMaterial } from 'three';
import { ball, box, buddy, cannon, chrome, cone, defender, dinosaur, drawing, goalpost, group, hoop, lit, orb, paint, pin, rocket, rod, saucer, sign, turkey, turned } from './props.ts';
import { bounce, fast, keys, mix, rand, slow, smooth, span, spring, type Film } from './stage.ts';

const { PI, sin, cos, abs } = Math;

const strike: Film = {
  name: 'Strike', hit: 2.6, length: 7, intro: 'drop',
  build(s) {
    s.backdrop(['#0a0720', '#3a1460']);
    const wood = drawing(256, 1024, (c) => { for (let i = 0; i < 12; i++) { c.fillStyle = ['#d9a35c', '#cf9650', '#e2b06c'][i % 3]!; c.fillRect(i * 21.4, 0, 21, 1024); } });
    s.add(box(5, 0.2, 60, new MeshStandardMaterial({ map: wood, roughness: 0.14 }), 0, -0.1, -10));
    for (const x of [-3.1, 3.1]) s.add(box(1.1, 0.1, 60, paint('#20243f'), x, -0.35, -10));
    s.add(box(60, 0.1, 60, paint('#1d1238', { roughness: 0.25 }), 0, -0.5, -10));
    const tubes = Array.from({ length: 9 }, (_, i) => [-1, 1].map((x) => s.add(box(0.16, 0.16, 4, lit(['#ff3fa4', '#38e1ff', '#ffd23f'][i % 3]!), x * 4.4, 0.4, 8 - i * 5.2)))).flat();
    s.add(sign('FOOTBOWL', 12, 2.6, '#2a0f52', '#ffd23f'), 0, 7.2, -25);
    s.add(box(9, 5.5, 0.4, paint('#0a0716'), 0, 2.7, -26));
    const pins = [0, 1, 2, 3].flatMap((row) => Array.from({ length: row + 1 }, (_, i) => s.add(pin(), (i - row / 2) * 1.25, 0, -16 - row * 1.1)));
    const b = s.add(ball(), 0, 0.72, 8, 1.15);
    b.rotation.order = 'YXZ';
    const star = s.add(buddy(), 0, -9, -11);
    s.at(2.1, () => {
      s.shake(0.7);
      s.burst(0, 1.4, -16, 90, 12);
      for (const p of pins) s.fling(p, [p.position.x * rand(3, 6) + rand(-2, 2), rand(7, 14), rand(-3, 7)]);
    });
    s.at(2.6, () => s.confetti(300, 0, 0, -10));
    s.fireworks(3.1, 7, 0, 8, -24);
    return (t) => {
      const z = mix(8, -24, span(t, 0.25, 2.55));
      b.position.set(sin(t * 3.2) * 1.1 * (1 - span(t, 1.3, 2.1)), 0.72, z);
      b.rotation.set(-(8 - z) / 0.72, PI / 2, 0);
      pins.forEach((p, i) => { if (t < 2.1) p.rotation.z = sin(t * 26 + i * 2) * 0.09 * span(t, 0.8, 2); });
      tubes.forEach((l, i) => { l.visible = (t * 9 + i) % 6 > 1; });
      star.position.y = mix(-3, 0, bounce(span(t, 2.7, 3.5))) - (t < 2.7 ? 9 : 0);
      star.cheer(t);
      star.rotation.y = smooth(span(t, 4, 4.8)) * PI * 2;
      s.view(t, [[0, 0, 2.6, 14, 0, 0.8, 0], [1.5, 1.8, 1.7, -4.5, 0, 1.2, -16], [2.1, 2.5, 1.1, -9.5, 0, 1.4, -16], [3.2, 0, 2.7, -1.5, 0, 2.7, -12], [7, 1.2, 2.5, -2.5, 0, 2.6, -12]]);
    };
  },
};

const dance: Film = {
  name: 'End zone dance', hit: 1.7, length: 7, intro: 'spin',
  build(s) {
    s.stadium(['#12062e', '#5a1f86']);
    s.sky.intensity = 0.7;
    s.add(goalpost(), 0, 0, -9);
    const star = s.add(buddy(), 0, 0, 0, 1.25);
    const crew = [-4.4, -2.4, 2.4, 4.4].map((x) => s.add(pin(), x, 0, -1.8));
    const spike = s.add(ball(), 0, 4, 0.8, 0.5);
    const disco = s.add(group(orb(1, new MeshStandardMaterial({ color: '#ffffff', metalness: 1, roughness: 0.12, flatShading: true })), rod(0.03, 8, chrome('#fff'), 0, 5, 0)), 0, 12, -3);
    const beams = ['#ff3fa4', '#38e1ff', '#ffd23f', '#7dff6a'].map((c, i) => { const l = s.add(group(turned(cone(1.5, 13, lit(c, 0.17), 0, -6.5, 0))), (i - 1.5) * 4, 13, -2); l.children[0]!.castShadow = false; return l; });
    s.at(0.75, () => { s.shake(0.6); s.burst(0, 0.3, 1, 80, 9); s.puff(0, 0.2, 1, 12, 1.1, '#bfe8a8'); s.fling(spike, [2.5, 13, 3]); });
    s.at(1.7, () => s.confetti(300));
    s.fireworks(2.4, 8);
    return (t) => {
      if (t < 0.75) { star.reach(mix(2.9, 0.5, slow(span(t, 0.45, 0.75))), mix(2.9, 0.5, slow(span(t, 0.45, 0.75)))); spike.position.y = mix(4.6, 0.3, slow(span(t, 0.4, 0.75))); spike.rotation.x = t * 14; } else {
        const beat = t * 8.6, s1 = sin(beat);
        star.position.set(sin(beat / 2) * 0.55, abs(s1) * 0.28, 0);
        star.body.rotation.z = sin(beat / 2) * 0.24;
        // The sprinkler, then the raise-the-roof, then a spin.
        const move = Math.floor((t - 0.75) / 1.7) % 3;
        if (move === 0) star.reach(2.7 + s1 * 0.3, 1.5 + s1 * 0.7); else if (move === 1) star.reach(2.3 + s1 * 0.6, 2.3 + s1 * 0.6); else star.reach(1.6, 1.6);
        star.legs[0].rotation.x = s1 * 0.6; star.legs[1].rotation.x = -s1 * 0.6;
        star.rotation.y = move === 2 ? (t - 0.75) * 7.4 : 0;
        crew.forEach((p, i) => { p.position.y = abs(sin(beat / 2 + i)) * 0.7; p.rotation.z = sin(beat / 2 + i * 1.5) * 0.25; });
      }
      disco.position.y = mix(16, 7.4, fast(span(t, 0.8, 1.6)));
      disco.rotation.y = t * 1.8;
      beams.forEach((b, i) => { b.visible = t > 0.8; b.rotation.z = sin(t * 2.4 + i * 1.7) * 0.5; b.rotation.x = cos(t * 1.9 + i) * 0.25; });
      s.view(t, [[0, 0, 1.4, 5.5, 0, 2.6, 0], [0.75, 0, 1.4, 6.5, 0, 2, 0], [1.6, 0, 2.6, 13, 0, 3.4, 0], [4.2, 5, 2.4, 12, 0, 3.3, 0], [7, -4, 3, 12, 0, 3.3, 0]]);
    };
  },
};

const moon: Film = {
  name: 'Moon landing', hit: 3.5, length: 7.6, intro: 'zoom',
  build(s) {
    s.stadium();
    const earth = [...s.scene.children].slice(-2);
    const night = s.scene.background;
    const r = s.add(rocket(s.main), 0, 0, 0, 1.1);
    const stars = s.add(group(...Array.from({ length: 170 }, () => orb(rand(0.12, 0.34), lit('#ffffff'), rand(-95, 95), rand(-12, 75), rand(-110, -85)))));
    const crater = (x: number, z: number, size: number) => { const h = turned(hoop(size, size * 0.26, paint('#b9bccb', { roughness: 1 }), x, Math.sqrt(3600 - x * x - z * z) - 60.02, z), PI / 2); h.scale.z = 0.5; return h; };
    const land = s.add(group(orb(60, paint('#a3a7b8', { roughness: 1 }), 0, -60, 0), crater(-5, 1, 1.4), crater(6.5, -4, 2), crater(3.8, 3, 0.7), crater(-8, -7, 2.4), crater(-2.6, 4, 0.5)));
    const globe = s.add(group(orb(7, paint('#2f7de1', { roughness: 0.4 })), ...Array.from({ length: 12 }, () => { const a = rand(0, 6), u = rand(-1, 1), q = Math.sqrt(1 - u * u); return orb(rand(1.4, 2.8), paint('#46b04a'), cos(a) * q * 5.4, u * 5.4, sin(a) * q * 5.4); })), -22, 15, -55);
    const star = s.add(buddy('#e8ecf7'), 2.6, 0, 2);
    const bowl = new MeshStandardMaterial({ color: '#d5efff', transparent: true, opacity: 0.22, roughness: 0.02 });
    const glass = orb(1.18, bowl, 0, 1.6, 0); glass.castShadow = false; star.add(glass);
    const flag = s.add(group(rod(0.06, 3.4, chrome('#fff'), 0, 1.7, 0), sign('6', 1.8, 1.1, s.main, '#ffffff')), 4.8, 0, 2.2);
    flag.children[1]!.position.set(0.95, 2.8, 0);
    s.at(0.5, () => s.shake(0.9));
    s.at(1.5, () => { for (const o of earth) o.visible = false; s.scene.background = null; s.backdrop(['#02030c', '#141338']); s.sky.intensity = 0.5; });
    s.at(2.75, () => { s.shake(0.4); s.puff(0, 0.3, 0, 26, 1.9, '#c9ccda'); });
    s.at(3.5, () => { s.confetti(280); s.shake(0.3); });
    s.fireworks(4, 7);
    let smoke = 0;
    return (t, dt) => {
      const space = t >= 1.5;
      if (!space) s.scene.background = night;
      land.visible = globe.visible = stars.visible = space;
      star.visible = flag.visible = t > 3;
      if (!space) {
        const y = 26 * slow(span(t, 0.5, 1.5));
        r.position.set(rand(-1, 1) * 0.05, y, 0);
        if ((smoke += dt) > 0.03 && t > 0.3) { smoke = 0; s.puff(0, Math.max(0.3, y), 0, 5, 1.6); }
        s.view(t, [[0, 3, 1.2, 12, 0, 2.6, 0], [0.7, 3, 1.2, 12, 0, 3, 0], [1.5, 2, 1.6, 15, 0, 25, 0]]);
      } else {
        const y = 15 * (1 - fast(span(t, 1.5, 2.8)));
        r.position.set(-1.6 + 5 * (1 - fast(span(t, 1.5, 2.8))), y, -1);
        r.rotation.z = -0.35 * (1 - span(t, 1.5, 2.6));
        if (y > 0.05 && y < 5 && (smoke += dt) > 0.05) { smoke = 0; s.puff(r.position.x, 0.2, -1, 4, 1.1, '#c9ccda'); }
        s.view(t, [[1.5, 0, 3, 17, 0, 6, 0], [2.8, 0, 2.6, 14, 0, 3, 0], [3.5, 1, 2.6, 11.5, 0.7, 3.2, 0], [7.6, 2.8, 3.2, 12, 0.9, 3.2, 0]]);
      }
      r.flame.visible = t > 0.3 && t < 2.8;
      r.flame.scale.set(1, rand(0.8, 1.4), 1);
      star.position.y = abs(sin((t - 3) * 2.3)) * 1.5; // Weak gravity.
      star.cheer(t * 0.55);
      flag.position.y = mix(5, 0, bounce(span(t, 3, 3.5)));
      globe.rotation.y = t * 0.3;
    };
  },
};

const bird: Film = {
  name: 'Turkey trot', hit: 2.5, length: 7, intro: 'roll',
  build(s) {
    s.stadium(['#3a2a6e', '#f0915a']);
    s.add(goalpost(), 0, 0, -11);
    const hero = s.add(turkey(), 0, 0, 30, 1.15);
    const prize = ball(); prize.scale.setScalar(0.42); prize.position.set(0.72, 1.5, 0.75); hero.add(prize);
    const chase = [-2.6, 0.3, 2.9].map((x, i) => s.add(defender(s.other), x, 0, 34 + i, 1.1));
    s.at(2.3, () => { s.shake(0.5); s.puff(0, 0.2, -3, 18, 1.3, '#bfe8a8'); s.burst(0, 1, -3, 90, 10, ['#6f3d1c', '#ffd43b', '#e2452b', '#fff3cf']); });
    s.at(2.5, () => s.confetti(300, 0, 0, -2));
    s.fireworks(3, 8);
    let dust = 0;
    return (t, dt) => {
      // Seen from the end zone: they come at the viewer, so everyone runs toward +z on a turned field.
      const run = mix(-34, -4.5, span(t, 0, 1.75));
      const dive = span(t, 1.75, 2.3);
      hero.position.set(sin(t * 4.5) * 1.6 * (1 - dive), sin(dive * PI) * 2.6, t < 2.3 ? run + dive * 4.5 : 0);
      if (t < 1.75) hero.run(t * 21);
      hero.rotation.x = dive > 0 && t < 2.3 ? smooth(dive) * 1.35 : 0;
      if (t >= 2.3) { hero.cheer(t); hero.position.y = abs(sin((t - 2.3) * 6)) * 0.6; hero.rotation.y = smooth(span(t, 3.6, 4.6)) * PI * 4; }
      hero.tail.scale.setScalar(1 + 0.14 * sin(t * 14) + (t > 2.3 ? 0.35 * spring(span(t, 2.4, 2.9)) : 0));
      if (t < 1.75 && (dust += dt) > 0.06) { dust = 0; s.puff(hero.position.x, 0.2, hero.position.z - 1, 2, 0.7, '#cfe8b8'); }
      chase.forEach((d, i) => {
        const fall = span(t, 1.7 + i * 0.12, 2.2 + i * 0.12);
        d.position.set((i - 1) * 2.8 + sin(t * 4 + i) * 0.5, sin(fall * PI) * 1.2, mix(-39 - i, -8 - i * 0.4, span(t, 0, 1.8)) + fall * 2.5);
        d.run(t * 23 + i);
        d.rotation.x = fall * 1.6;
        if (fall >= 1) d.position.y = 0.55;
      });
      s.view(t, [[0, 1.5, 1.6, -18, 0, 1.6, -34], [1.7, 2.5, 1.3, 5, 0, 1.6, -5], [2.4, 1.2, 1.7, 9, 0, 1.8, 0], [3.4, 0, 2.6, 12.5, 0, 3.2, 0], [7, -3, 2.6, 12, 0, 3.2, 0]]);
    };
  },
};

const human: Film = {
  name: 'Human cannonball', hit: 2.9, length: 7.2, intro: 'gather',
  build(s) {
    s.backdrop(['#5c0f2a', '#c22c3e']);
    const stripes = drawing(1024, 64, (c) => { for (let i = 0; i < 32; i++) { c.fillStyle = i % 2 ? '#fff4dc' : '#d4263a'; c.fillRect(i * 32, 0, 32, 64); } });
    s.add(box(90, 36, 0.4, new MeshStandardMaterial({ map: stripes, roughness: 1 }), 0, 14, -20));
    s.add(rod(34, 0.2, paint('#e3bd7c', { roughness: 1 }), 0, -0.1, 0));
    s.add(hoop(17, 0.45, paint('#ffd23f'), 0, 0.2, 0)).rotation.x = PI / 2;
    const gun = s.add(cannon('#2f56d8'), -11, 0, 0, 1.25);
    gun.barrel.rotation.z = -0.95;
    const ring = s.add(group(hoop(2.4, 0.16, paint('#ffb21a')), rod(0.14, 4.2, paint('#ffb21a'), 0, -4.3, 0)), 0, 6.4, 0);
    ring.rotation.y = PI / 2;
    s.add(group(rod(2.6, 0.9, paint('#2f56d8'), 0, 0.45, 0), rod(2.35, 0.2, paint('#ffffff'), 0, 0.95, 0)), 10, 0, 0);
    const star = s.add(buddy(), -30, 0, 0);
    const crowd = [-7, -4, 4, 7].map((x) => s.add(pin(), x, 0, -6));
    s.at(0.95, () => { s.shake(0.9); s.puff(-7.5, 4.7, 0, 26, 1.7, '#f1f3ff', [6, 3, 0]); s.burst(-7.5, 4.7, 0, 70, 12); });
    s.at(1.75, () => s.burst(0, 6.4, 0, 70, 8, ['#ff8a1f', '#ffd23f', '#ff4f38']));
    s.at(2.6, () => { s.shake(0.3); s.puff(10, 1.2, 0, 10); });
    s.at(2.9, () => s.confetti(320, 9));
    s.fireworks(3.4, 7, 9);
    let flame = 0;
    return (t, dt) => {
      if ((flame += dt) > 0.04) { flame = 0; const a = rand(0, PI * 2); s.burst(0, 6.4 + sin(a) * 2.4, cos(a) * 2.4, 5, 2.2, ['#ff8a1f', '#ffd23f', '#ff4f38']); if (t < 0.95) s.burst(-12.1, 1.3, 0.6, 3, 3, ['#fff3a8']); }
      gun.barrel.scale.y = 1 - 0.28 * sin(span(t, 0.7, 0.95) * PI) + 0.2 * sin(span(t, 0.95, 1.15) * PI);
      const k = span(t, 0.95, 2.6);
      if (k > 0) {
        star.position.set(mix(-8, 10, k), 4.7 + 15 * k - 18.7 * k * k - (k >= 1 ? 0 : 0), 0);
        star.rotation.set(0, 0, -PI / 2 - 0.9 + k * 1.9);
        star.reach(2.9, 2.9);
      }
      if (t > 2.6) { star.position.set(10, 1 + abs(sin((t - 2.6) * 3.6)) * 1.5, 0); star.rotation.set(0, smooth(span(t, 4, 4.9)) * PI * 2, 0); star.cheer(t); }
      crowd.forEach((p, i) => { p.position.y = abs(sin(t * 7 + i)) * 0.5 * span(t, 0.9, 1.2); });
      s.view(t, [[0, -14, 3, 9, -10, 2.6, 0], [0.95, -11, 3, 11, -8, 3.6, 0], [1.75, 0, 5, 12, 0, 6, 0], [2.6, 10, 2.8, 11, 10, 3, 0], [7.2, 12.5, 2.6, 11, 9.5, 3.2, 0]]);
    };
  },
};

const knockout: Film = {
  name: 'Knockout', hit: 2.5, length: 7, intro: 'zoom',
  build(s) {
    s.backdrop(['#07091c', '#232a63']);
    s.add(box(13, 1, 10, paint('#e9edfb', { roughness: 0.6 }), 0, -0.5, 0));
    s.add(box(13.2, 0.85, 10.2, paint(s.main), 0, -0.62, 0));
    s.add(box(90, 0.2, 90, paint('#141836'), 0, -2.4, 0));
    for (const x of [-6.2, 6.2]) for (const z of [-4.7, 4.7]) s.add(rod(0.17, 3.2, chrome('#dfe5f2'), x, 1.6, z));
    for (const [i, y] of [1, 1.9, 2.8].entries()) { const rope = paint(['#ffffff', s.main, '#3a63d8'][i]!); s.add(turned(rod(0.065, 12.4, rope), 0, 0, PI / 2), 0, y, -4.7); for (const x of [-6.2, 6.2]) s.add(turned(rod(0.065, 9.4, rope), PI / 2), x, y, 0); }
    const crowd = Array.from({ length: 44 }, (_, i) => s.add(pin(i > 21), (i % 22 - 10.5) * 1.6 + (i > 21 ? 0.8 : 0), -2, i > 21 ? -9 : -12, 1.1));
    for (let i = 0; i < 4; i++) { const b = s.add(cone(3, 13, lit('#fff6d8', 0.1), (i - 1.5) * 5, 7, -3)); b.castShadow = false; }
    const star = s.add(buddy(), -3.6, 0, 0, 1.15), foe = s.add(defender(s.other), 2, 0, 0, 1.25);
    for (const a of star.arms) a.add(orb(0.36, paint('#e8272b', { roughness: 0.1 }), 0, -0.72, 0, 1, 1.15, 1));
    for (const a of foe.arms) a.add(orb(0.33, paint('#2b2e45', { roughness: 0.1 }), 0, -0.72, 0, 1, 1.15, 1));
    star.rotation.y = 1.15; foe.rotation.y = -1.15;
    const pow = (at: number, y: number, n: number) => s.at(at, () => { s.burst(1.2, y, 0.8, n, 9); s.shake(n / 130); });
    pow(0.65, 1.8, 40); pow(1.05, 1.8, 40); pow(1.75, 2.2, 120);
    s.at(1.75, () => s.fling(foe, [9, 25, -20], [6, 4, -11], -80));
    s.at(2.35, () => s.burst(8, 11, -17, 60, 6, ['#ffffff']));
    s.at(2.5, () => s.confetti(300));
    s.fireworks(3.3, 7);
    return (t) => {
      const jab = (at: number) => sin(span(t, at - 0.12, at + 0.16) * PI);
      const wind = span(t, 1.2, 1.6) * (1 - span(t, 1.62, 1.75));
      if (t < 2.2) {
        star.position.x = mix(-3.6, -0.5, smooth(span(t, 0, 0.5))) - wind * 0.7 + 0.3 * span(t, 1.6, 1.75);
        star.position.y = abs(sin(t * 14)) * 0.12 + 0.9 * sin(span(t, 1.6, 2.2) * PI);
        star.arms[0].rotation.set(-1.1 - jab(0.65) * 0.6, 0, -0.3); star.arms[1].rotation.set(-1.1 - jab(1.05) * 0.6, 0, 0.3);
        star.arms[0].position.z = jab(0.65) * 0.9; star.arms[1].position.z = jab(1.05) * 0.9;
        if (t > 1.2) star.arms[1].rotation.x = mix(1.6 * wind, -2.9, span(t, 1.6, 1.78)); // From the floor up.
      } else { star.rotation.y = mix(1.15, 0, smooth(span(t, 2.2, 2.6))) + smooth(span(t, 4, 5)) * PI * 2; star.position.set(-0.5 * (1 - span(t, 2.2, 2.6)), abs(sin(t * 7)) * 0.35, 0); star.cheer(t); star.arms.forEach((a) => { a.position.z = 0; }); }
      if (t < 1.75) { foe.rotation.x = -(jab(0.65) + jab(1.05)) * 0.35; foe.body.rotation.z = sin(t * 9) * 0.08; foe.arms.forEach((a) => { a.rotation.x = -1; }); }
      crowd.forEach((p, i) => { p.position.y = -2 + abs(sin(t * 6 + i * 1.7)) * (t > 1.75 ? 0.9 : 0.25); });
      s.view(t, [[0, -4, 3.4, 13, 0, 1.8, 0], [1.1, 1, 2, 8, 0.3, 1.8, 0], [1.75, 0.5, 1.1, 7, 0.6, 2.4, 0], [2.3, 0.5, 1.6, 9.5, 3, 5.5, 0], [2.9, 0, 2.6, 11.5, 0, 3.2, 0], [7, 3, 2.8, 11, 0, 3.2, 0]]);
    };
  },
};

const rex: Film = {
  name: 'T. rex', hit: 2.7, length: 7, intro: 'gather',
  build(s) {
    s.stadium(['#1c2b52', '#e07b4a']);
    const d = s.add(dinosaur(), 0, 0, -24, 1.05);
    const snack = s.add(ball(), 0, 1, 6, 0.75);
    const runners = [-3.6, -1.3, 1.5, 3.8].map((x) => s.add(defender(s.other), x, 0, -12, 0.8));
    for (const at of [0.3, 0.75, 1.2, 1.65]) s.at(at, () => { s.shake(0.45); s.puff(d.position.x, 0.2, d.position.z + 1, 8, 1.3, '#bfe8a8'); });
    s.at(2.25, () => s.burst(0, 5.2, -1, 50, 6));
    s.at(2.7, () => { s.shake(1); s.confetti(300); });
    s.fireworks(3.3, 7, 0, 10);
    let fire = 0;
    return (t, dt) => {
      const walk = span(t, 0, 1.75);
      d.position.z = mix(-24, -2.5, walk);
      const st = sin(t * 7);
      if (walk < 1) { d.legs[0].rotation.x = st * 0.55; d.legs[1].rotation.x = -st * 0.55; d.rotation.z = st * 0.07; d.position.y = abs(st) * 0.2; } else { d.legs[0].rotation.x = d.legs[1].rotation.x = 0; d.position.y = 0; }
      const k = span(t, 1.55, 2.25);
      snack.visible = k > 0 && k < 1;
      snack.position.set(0, mix(0, 5, k) + sin(k * PI) * 2.5, mix(9, -0.8, k));
      snack.rotation.x = t * 15;
      const roar = span(t, 2.6, 2.75) * (1 - span(t, 4.4, 4.8));
      const chew = t > 2.25 && t < 2.6 ? abs(sin(t * 22)) * 0.3 : 0;
      d.jaw.rotation.x = 0.1 + smooth(span(t, 1.6, 1.9)) * (1 - span(t, 2.2, 2.26)) * 0.65 + chew + roar * (0.65 + sin(t * 45) * 0.05);
      d.rotation.x = -roar * 0.13;
      d.rotation.y = sin(t * 1.4) * 0.25 * span(t, 2.7, 3.4);
      d.tail.rotation.y = sin(t * 4) * 0.4;
      if (t > 4.8) { d.rotation.z = sin(t * 9) * 0.13; d.legs[0].position.y = 1.7 + Math.max(0, sin(t * 9)) * 0.35; d.legs[1].position.y = 1.7 + Math.max(0, -sin(t * 9)) * 0.35; } // A little dance.
      if (roar > 0.5 && t < 3.7 && (fire += dt) > 0.02) { fire = 0; for (let i = 0; i < 2; i++) s.puff(sin(d.rotation.y) * 2, 4.8, 0.4, 2, 0.75, ['#ff8a1f', '#ffd23f', '#ff4f38'][Math.floor(rand(0, 3))]!, [sin(d.rotation.y) * 10 + rand(-1, 1), rand(-1.5, 1), 13]); }
      runners.forEach((r, i) => { r.position.set(r.position.x, 0, mix(-13 + i, 16, span(t, 0.1, 1.9 + i * 0.1))); r.run(t * 26 + i); });
      s.view(t, [[0, 0, 1.2, 9, 0, 4, -20], [1.7, 1.5, 1, 9.5, 0, 3.7, -3], [2.6, 0, 2.2, 10, 0, 4.4, -2], [3.4, 0, 2, 14.5, 0, 4.5, -2], [7, 4, 2.2, 13.5, 0, 4.5, -2]]);
    };
  },
};

const ufo: Film = {
  name: 'Flying saucer', hit: 3, length: 7.2, intro: 'spin',
  build(s) {
    s.stadium(['#04130f', '#123a48']);
    s.sky.intensity = 0.65;
    s.add(goalpost(), 0, 0, -10);
    const ship = s.add(saucer(s.main), -30, 12, -10, 1.35);
    const beam = s.add(cone(2.9, 8, lit('#9dffcf', 0.3), 0, 4, 0)); beam.castShadow = false;
    const guard = s.add(defender(s.other), 0, 0, 0, 1.2);
    const b = s.add(ball(), 1.8, 0.42, 1, 0.65);
    const star = s.add(buddy(), 0, -20, 1.5, 1.15);
    s.at(2.05, () => { s.fling(guard, [-18, 20, -34], [9, 7, 5], -80); s.burst(0, 6.5, 0, 60, 9, ['#9dffcf', '#ffffff']); });
    s.at(2.8, () => { s.shake(0.5); s.puff(0, 0.2, 1.5, 16, 1.2, '#bfe8a8'); });
    s.at(3, () => s.confetti(300));
    s.fireworks(3.6, 7);
    return (t) => {
      const [x, y, z] = keys(t, [[0, -26, 12, -22], [0.8, 3, 8.5, -2], [1.1, 0, 8, 0], [2.9, 0, 8, 0], [3.5, 0, 8.3, -5], [7.2, 0, 8.6, -6]]) as [number, number, number];
      ship.position.set(x, y + sin(t * 3.5) * 0.25, z);
      ship.rotation.z = keys(t, [[0, -0.5], [0.8, 0.3], [1.2, 0]])[0]! + sin(t * 2.6) * 0.07;
      ship.lights.rotation.y = t * 3;
      beam.visible = (t > 1.1 && t < 2.9) && (t * 30) % 5 > 0.6;
      beam.scale.set(0.9 + sin(t * 30) * 0.05, 1, 0.9 + sin(t * 30) * 0.05);
      if (t < 2.05) {
        const up = smooth(span(t, 1.15, 2.05));
        guard.position.y = up * 6;
        guard.rotation.set(up * 1.3, up * 5, up * 2);
        guard.reach(1.5 + sin(t * 25) * 0.8, 1.5 - sin(t * 25) * 0.8);
        guard.legs[0].rotation.x = sin(t * 25); guard.legs[1].rotation.x = -sin(t * 25);
        if (t < 1.1) { guard.rotation.set(0, sin(t * 6) * 0.5, 0); }
      }
      b.position.y = 0.42 + abs(sin(t * 5)) * 0.1;
      // The star comes down the beam and lands on its feet.
      const down = slow(span(t, 2.2, 2.8));
      if (t > 2.2) { star.position.y = t < 2.8 ? mix(7, 0, down) : abs(sin((t - 2.8) * 6.5)) * 0.45; star.cheer(t); star.rotation.y = smooth(span(t, 4.2, 5)) * PI * 2; b.visible = t < 2.8; }
      s.view(t, [[0, 0, 2, 13, -4, 5, 0], [1.1, 2.5, 1.3, 12, 0, 4, 0], [2.2, -2, 1.3, 12.5, 0, 4.6, 0], [3, 0, 2, 13, 0, 3.6, 0], [7.2, 3.5, 2.6, 13, 0, 3.6, 0]]);
    };
  },
};

const pinball: Film = {
  name: 'Pinball', hit: 3.1, length: 7.2, intro: 'rise',
  build(s) {
    s.backdrop(['#070416', '#1c0b3d']);
    s.sky.intensity = 0.8;
    // Lies flat: x across, -z up the table.
    const art = drawing(1024, 1536, (c) => {
      const g = c.createLinearGradient(0, 0, 0, 1536); g.addColorStop(0, '#5a18a8'); g.addColorStop(0.5, '#1d2f9e'); g.addColorStop(1, '#0c5b8f'); c.fillStyle = g; c.fillRect(0, 0, 1024, 1536);
      for (let i = 0; i < 18; i++) { c.fillStyle = i % 2 ? '#ffffff12' : '#ffd23f1c'; c.beginPath(); c.moveTo(512, 760); c.arc(512, 760, 1200, i * 0.349, i * 0.349 + 0.349); c.fill(); }
      c.strokeStyle = '#ffd23f'; c.lineWidth = 12; for (const r of [250, 330]) { c.beginPath(); c.arc(512, 760, r, 0, 7); c.stroke(); }
      c.fillStyle = '#ffffff'; c.font = '900 200px "Archivo Variable", sans-serif'; c.textAlign = 'center'; c.fillText('6 PTS', 512, 830, 440);
    });
    s.add(box(12, 0.3, 18, new MeshStandardMaterial({ map: art, roughness: 0.15 }), 0, -0.15, 0));
    for (const x of [-6.2, 6.2]) s.add(box(0.5, 1.3, 18.5, chrome('#dfe5f2'), x, 0.4, 0));
    s.add(box(12.9, 1.3, 0.5, chrome('#dfe5f2'), 0, 0.4, -9.2));
    const spots: [number, number][] = [[-2.7, -4], [2.7, -4.6], [0.2, -1.3], [-3.3, 0.9], [3.3, 0.7]];
    const bumpers = spots.map(([x, z], i) => { const c = ['#ff3fa4', '#38e1ff', '#ffd23f', '#7dff6a', '#ff8a1f'][i]!; const top = orb(0.8, paint(c, { emissive: c, emissiveIntensity: 0.3 }), 0, 0.95, 0, 1, 0.45, 1); return s.add(group(rod(0.75, 0.9, paint('#ffffff'), 0, 0.45, 0), turned(hoop(0.95, 0.14, chrome('#ffffff'), 0, 0.5, 0), PI / 2), top), x, 0, z); });
    const flippers = [-1, 1].map((side) => { const f = s.add(group(turned(rod(0.3, 2, paint('#e8272b'), -side * 1, 0, 0, 0.2), 0, 0, PI / 2)), side * 2.6, 0.5, 6.6); return f; });
    const jackpot = s.add(sign('TD', 3.6, 1.7, s.main, '#ffffff'), 0, 1.4, -8.8);
    const b = s.add(ball(), 0, 0.6, 7, 0.7);
    // Where the ball touches something, and which bumper it is.
    const path: [number, number, number, number][] = [[0, 5.3, 8, -1], [0.55, 5, -6, -1], [0.8, 3.4, -5.3, 1], [1.05, -2, -4.1, 0], [1.25, 0.1, -2.2, 2], [1.45, 3, -0.2, 4], [1.65, -2.5, 0.4, 3], [2.05, -1.4, 5.9, -1], [2.75, 0, -8.2, -1]];
    for (const [at, x, z, n] of path.slice(1)) s.at(at, () => { s.shake(0.1); s.burst(x, 0.9, z, 26, 6); if (n >= 0) bumpers[n]!.userData.hit = at; });
    s.at(2.75, () => { s.shake(0.8); s.burst(0, 1.5, -8, 120, 12); });
    s.at(3.1, () => s.confetti(320, 0, 0, -4));
    s.fireworks(3.3, 8, 0, 5, -13);
    const star = s.add(buddy(), 0, -20, -5, 1.2);
    return (t) => {
      const [x, z] = keys(t, path.map(([a, px, pz]) => [a, px, pz]), (k) => k) as [number, number];
      b.position.set(x, 0.6, z);
      b.rotation.set(t * 17, t * 5, 0);
      b.visible = t < 2.75;
      bumpers.forEach((o) => { const since = t - ((o.userData.hit as number | undefined) ?? -9); const k = since < 0.25 ? 1 - since / 0.25 : 0; o.scale.setScalar(1 + k * 0.35); ((o.children[2] as Mesh).material as MeshStandardMaterial).emissiveIntensity = 0.3 + k * 2 + (t > 2.75 ? abs(sin(t * 12 + o.position.x)) : 0); });
      flippers.forEach((f, i) => { const side = i ? 1 : -1; const up = sin(span(t, 1.98, 2.25) * PI) + (t > 3 ? abs(sin(t * 8)) : 0); f.rotation.y = side * (0.45 - up * 0.95); });
      jackpot.scale.setScalar(1 + 0.12 * abs(sin(t * 10)) * span(t, 2.75, 2.8));
      star.position.y = t > 2.9 ? mix(-3, 0, spring(span(t, 2.9, 3.4))) : -20;
      star.cheer(t);
      star.rotation.y = smooth(span(t, 4.4, 5.2)) * PI * 2;
      s.view(t, [[0, 5, 5, 13, 3, 0, 2], [0.6, 1, 9, 9, 0, 0, -3], [1.6, -1, 8.5, 9.5, 0, 0, -1.5], [2.1, -1, 3.5, 12, 0, 0.5, 0], [2.75, 0, 2.6, 1.5, 0, 1.3, -8], [3.3, 0, 3.6, 6.5, 0, 3, -6], [7.2, 2, 3.8, 6.5, 0, 3, -6]]);
    };
  },
};

const wrecker: Film = {
  name: 'Wrecking ball', hit: 2, length: 6.8, intro: 'drop',
  build(s) {
    s.stadium(['#1a2a6a', '#f2a65a']);
    const brick = [paint('#b5452f', { roughness: 0.9 }), paint('#c5553a', { roughness: 0.9 }), paint('#a03a28', { roughness: 0.9 })];
    const wall = Array.from({ length: 9 }, (_, y) => Array.from({ length: 8 }, (_, x) => s.add(box(1.36, 0.62, 0.8, brick[(x * 5 + y * 3) % 3]!, (x - 3.5) * 1.42 + (y % 2 ? 0.36 : -0.36), 0.33 + y * 0.68, 0)))).flat();
    const notice = s.add(sign('NO TOUCHDOWNS', 6, 1.5, '#ffffff', '#c8283c'), 0, 3.4, 0.55);
    const hook = s.add(group(rod(0.09, 12, chrome('#cfd6e8'), 0, -6, 0)), 0, 14, 0);
    const b = ball(); b.scale.setScalar(1.7); b.position.y = -12.2; b.rotation.y = PI / 2; hook.add(b);
    const star = buddy(); star.scale.setScalar(0.85); star.position.y = -11.2; hook.add(star);
    star.rotation.y = PI / 2;
    const hero = s.add(buddy(), 0, -20, 2.5, 1.25);
    const guards = [-3, 3].map((x) => s.add(defender(s.other), x, 0, 2.2));
    // It swings along z, from behind the wall toward the viewer.
    s.at(1.35, () => {
      s.shake(1);
      s.burst(0, 2.8, 0.5, 90, 13, ['#ffffff', '#ffd23f', '#c5553a']);
      s.puff(0, 2.5, 0, 30, 2, '#d9b9a4');
      for (const w of [...wall, notice]) { const near = 1 / (0.6 + Math.hypot(w.position.x, w.position.y - 2.6) * 0.35); s.fling(w, [w.position.x * rand(1, 3) + rand(-2, 2), rand(1, 8) * near + 2, rand(6, 17) * near], undefined, 0.3); }
      for (const g of guards) s.fling(g, [g.position.x * 3.5, rand(8, 11), rand(4, 8)]);
    });
    s.at(2, () => s.confetti(300, 0, 0, 1));
    s.fireworks(2.6, 8);
    return (t) => {
      const swing = t < 1.35 ? mix(1.15, 0.05, slow(span(t, 0.25, 1.35)) * 0.55 + span(t, 0.25, 1.35) * 0.45) : -0.75 * sin((t - 1.35) * 1.5) * Math.exp(-(t - 1.35) * 0.25);
      hook.rotation.x = swing;
      hook.visible = t < 2.9 || t > 99;
      star.reach(2.7 + sin(t * 20) * 0.3, 2.7 - sin(t * 20) * 0.3);
      star.rotation.y = 0;
      notice.rotation.z = t < 1.35 ? sin(t * 40) * 0.02 : notice.rotation.z;
      guards.forEach((g, i) => { if (t < 1.35) { g.body.rotation.z = sin(t * 5 + i) * 0.1; g.rotation.y = t > 0.9 ? PI * span(t, 0.9, 1.1) : 0; } });
      if (t > 2) { hero.position.y = mix(6, 0, bounce(span(t, 2, 2.7))) + (t > 2.7 ? abs(sin((t - 2.7) * 6)) * 0.4 : 0); hero.cheer(t); hero.rotation.y = smooth(span(t, 4, 4.9)) * PI * 2; hook.visible = false; }
      s.view(t, [[0, -5, 2, 12, 0, 3, 0], [1.3, -1, 1.7, 10, 0, 3, 0], [2, 0, 2.2, 12.5, 0, 3, 0], [6.8, 3.5, 2.6, 13, 0, 3.2, 0]]);
    };
  },
};

export const TOUCHDOWNS: Film[] = [strike, dance, moon, bird, human, knockout, rex, ufo, pinball, wrecker];
