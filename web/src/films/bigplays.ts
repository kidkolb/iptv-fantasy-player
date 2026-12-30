// Ten short films for big plays. They play over the video, which stays visible around them.
import { MeshStandardMaterial } from 'three';
import { ball, box, buddy, chrome, cone, defender, drawing, group, helmet, hoop, lit, orb, paint, pin, rod, shark, sign, train, truck, turned } from './props.ts';
import { bounce, fast, keys, mix, rand, slow, smooth, span, spring, type Film } from './stage.ts';

const { PI, sin, cos, abs } = Math;
const FIRE = ['#ff8a1f', '#ffd23f', '#ff4f38', '#fff3a8'];

const monster: Film = {
  name: 'Monster truck', hit: 1.5, length: 4.6, intro: 'roll',
  build(s) {
    s.shadows();
    const d = s.dir;
    const car = truck(s.main);
    const rig = s.add(group(car), -20 * d, 0, 0);
    rig.rotation.y = d > 0 ? 0 : PI;
    const star = buddy(); star.scale.setScalar(0.75); star.position.set(-1.4, 2.2, 0); star.rotation.y = d > 0 ? 0.6 : PI - 0.6; car.add(star);
    for (const side of [-1, 1]) s.add(turned(box(3.4, 0.2, 3, paint('#ffd23f'), 0, 0, 0), 0, 0, side * 0.45), -side * 6.2, 0.6, 0);
    const line = [-3, -1.5, 0, 1.5, 3].map((x) => s.add(defender(s.other), x, 0, 0, 0.75));
    s.at(1.5, () => { s.shake(0.6); s.puff(6 * d, 0.3, 0, 16, 1.4, '#d8c9a8'); s.confetti(120); });
    let dust = 0;
    return (t, dt) => {
      const x = keys(t, [[0, -16], [0.55, -7.5], [1.5, 7], [2.5, 22]], (k) => k)[0]!;
      const fly = span(t, 0.6, 1.5);
      rig.position.set(x * d, sin(fly * PI) * 4 + (x < -5 && x > -8 ? (x + 8) * 0.35 : 0), 0);
      car.rotation.z = fly > 0 && fly < 1 ? mix(0.5, -0.4, fly) : 0;
      car.wheels.forEach((w) => { w.rotation.z = -x * 1.4; });
      star.reach(2.7 + sin(t * 22) * 0.3, 2.7 - sin(t * 22) * 0.3);
      if (fly === 0 && (dust += dt) > 0.04) { dust = 0; s.puff((x - 2) * d, 0.3, 0, 3, 1, '#d8c9a8'); }
      line.forEach((g, i) => { g.reach(2.4 + sin(t * 24 + i) * 0.5, 2.4 - sin(t * 24 + i) * 0.5); g.body.rotation.z = sin(t * 13 + i) * 0.12; g.position.y = t > 1.5 ? 0 : abs(sin(t * 12 + i)) * 0.15; g.scale.y = 0.75 * (1 - 0.3 * sin(fly * PI)); });
      s.view(t, [[0, -3 * d, 2.4, 14, -3 * d, 2.6, 0], [1, 0, 1.6, 13, 0, 3.2, 0], [2, 2 * d, 2.4, 13, 0, 2.8, 0], [4.6, 0, 2.6, 13, 0, 2.8, 0]]);
    };
  },
};

const turbo: Film = {
  name: 'Turbo', hit: 1.5, length: 4.6, intro: 'gather',
  build(s) {
    s.shadows();
    const d = s.dir;
    const star = s.add(buddy(), -14 * d, 0, 0, 1.2);
    const carry = ball(); carry.scale.setScalar(0.38); carry.position.set(0.75, 1.35, 0.45); star.add(carry);
    const signs = [-4, 0.4].map((x, i) => s.add(group(rod(0.07, 2, chrome('#dfe5f2'), 0, 1, 0), sign(i ? '30 YDS' : '20 YDS', 2, 0.9, '#1f8a4c', '#ffffff')), x * d, 0, -1.3));
    for (const g of signs) g.children[1]!.position.y = 2.2;
    const left = [s.add(defender(s.other), -7 * d, 0, 1.2, 0.9), s.add(defender(s.other), 3.4 * d, 0, 1, 0.9)];
    s.at(1.5, () => { s.burst(0, 1.5, 2, 90, 10); s.shake(0.4); s.confetti(120); });
    let fire = 0;
    return (t, dt) => {
      // Across, back again, then skids to a stop in front.
      const [x, z] = keys(t, [[0, -14, 0], [0.55, 11, 0], [0.95, 11, -5], [1.4, 0, 2]], (k) => k) as [number, number];
      const moving = t < 1.4;
      star.position.set(x * d, 0, z);
      star.rotation.set(moving ? 0.35 : 0, moving ? (t < 0.6 ? 1.35 * d : t < 0.95 ? PI : -0.9 * d) : smooth(span(t, 2.4, 3)) * PI * 2, 0);
      if (moving) star.run(t * 48); else star.cheer(t);
      if (moving && (fire += dt) > 0.012) { fire = 0; s.puff(x * d, 0.3, z, 2, 0.75, FIRE[Math.floor(rand(0, 4))]!); }
      signs.forEach((g, i) => { const since = t - (0.22 + i * 0.1); if (since > 0) { g.children[1]!.rotation.y = since * 30 * Math.exp(-since); g.rotation.z = -d * 0.3 * sin(since * 14) * Math.exp(-since * 3); } });
      left.forEach((g, i) => { const since = t - (0.16 + i * 0.22); g.rotation.y = since > 0 ? since * 22 * Math.exp(-since * 0.9) : 0; g.reach(1.5, 1.5); });
      s.view(t, [[0, 0, 2.4, 13, 0, 2, 0], [1.3, 0, 2, 12, 0, 2.4, 0], [4.6, 1.5, 2.3, 12, 0, 2.7, 0]]);
    };
  },
};

const sling: Film = {
  name: 'Slingshot', hit: 1.7, length: 4.7, intro: 'zoom',
  build(s) {
    s.shadows();
    const wood = paint('#8a5227', { roughness: 0.7 });
    s.add(group(rod(0.32, 3, wood, 0, 1.5, 0), turned(rod(0.28, 2.4, wood, -0.75, 3.7, 0, 0.22), 0, 0, 0.65), turned(rod(0.28, 2.4, wood, 0.75, 3.7, 0, 0.22), 0, 0, -0.65)), 0, 0, 0);
    const band = paint('#e8272b');
    const bands = [-1, 1].map(() => s.add(rod(0.09, 1, band)));
    const b = s.add(ball(), 0, 4.4, 0, 0.75);
    const star = s.add(buddy(), 0, 0, -3, 1.1);
    s.at(0.95, () => { s.puff(0, 4.2, 0, 6, 0.7); s.shake(0.25); });
    s.at(1.42, () => { s.shake(1.1); s.burst(0, 3.2, 8, 110, 10); });
    s.at(1.7, () => s.confetti(130));
    return (t) => {
      const pull = smooth(span(t, 0.1, 0.8)) * (t < 0.95 ? 1 : 0);
      const fly = span(t, 0.95, 1.42);
      const snap = t > 0.95 ? sin((t - 0.95) * 45) * Math.exp(-(t - 0.95) * 6) * 0.8 : 0;
      const pocket: [number, number, number] = [0, 4.4 - pull * 2, -pull * 3.4 + snap];
      if (t < 0.95) { b.position.set(rand(-1, 1) * 0.04 * pull, pocket[1], pocket[2] + 0.3); b.rotation.x = -0.35 * pull; } else {
        // Into the glass, where it sticks for a moment and slides down.
        const slide = span(t, 1.7, 2.7);
        b.position.set(0, mix(3.6, 3.1, fly) - slow(slide) * 6, mix(0, 8.2, slow(fly)));
        b.rotation.set(fly < 1 ? 0 : 0.1, 0, t < 1.42 ? t * 26 : 1.2);
        b.scale.set(0.75, 0.75, fly < 1 ? 0.75 : 0.42);
        b.visible = slide < 1;
      }
      bands.forEach((o, i) => { const x = (i ? 1 : -1) * 1.42, dy = pocket[1] - 4.6, dz = pocket[2], len = Math.hypot(x, dy, dz); o.position.set(x / 2, 4.6 + dy / 2, dz / 2); o.scale.y = len; o.up.set(0, 1, 0); o.lookAt(x, 4.6, 0); o.rotateX(PI / 2); });
      if (t < 0.95) { star.position.set(0, 0, -0.9 - pull * 3.6); star.arms.forEach((a, i) => { a.rotation.set(-1.9, 0, i ? -0.4 : 0.4); }); star.body.rotation.x = -0.25 * pull; } else { star.body.rotation.x = 0; star.position.set(-3 * s.dir * smooth(span(t, 0.95, 1.6)), abs(sin(t * 7)) * 0.4, mix(-4.5, 0, span(t, 0.95, 1.6))); star.cheer(t); }
      s.view(t, [[0, 4.5, 3.4, 11, 0, 3, -1], [0.9, 3.4, 3, 11, 0, 3, -1.5], [1.35, 0, 3.2, 12, 0, 3.1, 0], [4.7, 0, 3, 12, 0, 3, 0]]);
    };
  },
};

const crash: Film = {
  name: 'Head-on', hit: 1.2, length: 4.4, intro: 'gather',
  build(s) {
    s.shadows();
    const d = s.dir;
    const good = s.add(helmet(s.main), -12 * d, 2, 0, 1.6), bad = s.add(helmet(s.other), 12 * d, 2, 0, 1.6);
    const chips = Array.from({ length: 14 }, () => { const c = s.add(cone(rand(0.25, 0.6), rand(0.3, 0.8), paint(s.other, { roughness: 0.12 })), 1.5 * d, 2, 0); c.visible = false; return c; });
    const stars = s.add(group(...Array.from({ length: 6 }, (_, i) => orb(0.17, lit('#ffd23f'), cos(i * 1.047) * 1.9, 0, sin(i * 1.047) * 1.9))));
    s.at(1.05, () => {
      s.shake(1.1); s.burst(0, 2.2, 0.8, 160, 14); s.puff(0, 2, 0, 14, 1.4);
      s.fling(bad, [9 * d, 9, 3], [3, 5, -9 * d], 1.1);
      for (const c of chips) { c.visible = true; s.fling(c, [rand(1, 11) * d, rand(4, 13), rand(-3, 7)]); }
    });
    s.at(1.2, () => s.confetti(110));
    return (t) => {
      const k = slow(span(t, 0.3, 1.05));
      if (t < 1.05) {
        good.position.set(mix(-7.5, -1.3, k) * d - (0.3 > t ? 0 : 0), 1.7 + abs(sin(t * 15)) * 0.25, 0); good.rotation.set(0.25, 1.2 * d, 0);
        bad.position.set(mix(7.5, 1.3, k) * d, 1.7 + abs(cos(t * 15)) * 0.25, 0); bad.rotation.set(0.25, -1.2 * d, 0);
      } else { const back = fast(span(t, 1.05, 1.6)); good.position.set(mix(-1.3, 0, back) * d, 1.7 + sin(back * PI) * 0.9 + sin(t * 4) * 0.1, 0); good.rotation.set(0, mix(1.2, 0, back) * d + smooth(span(t, 2.3, 3)) * PI * 2, sin(t * 6) * 0.1); }
      stars.visible = t > 1.3;
      stars.position.copy(bad.position); stars.position.y += 1.9; stars.rotation.y = t * 5;
      s.view(t, [[0, 0, 2.6, 15, 0, 2.2, 0], [1.05, 0, 1.6, 9, 0, 2.1, 0], [1.6, 0, 2, 11, 0, 2.6, 0], [4.4, 2 * d, 2.2, 11.5, 0, 2.6, 0]]);
    };
  },
};

const split: Film = {
  name: 'The impossible split', hit: 1.75, length: 4.7, intro: 'drop',
  build(s) {
    s.shadows();
    const d = s.dir;
    s.add(box(9, 0.12, 26, paint('#d9a35c', { roughness: 0.12 }), 0, -0.07, 0));
    const a = s.add(pin(), -3.4 * d, 0, -5, 1.2), b = s.add(pin(), 3.4 * d, 0, -5, 1.2);
    const o = s.add(ball(), 0, 0.75, 10, 1.15);
    o.rotation.order = 'YXZ';
    const star = s.add(buddy(), 0, -20, -4, 1.1);
    s.at(1.05, () => { s.shake(0.4); s.burst(-3.4 * d, 1.3, -5, 60, 9); s.fling(a, [17 * d, 2.6, 0], [2, 0, -9 * d]); });
    s.at(1.45, () => { s.shake(0.8); s.burst(3.4 * d, 1.5, -5, 120, 12); s.fling(b, [7 * d, 13, 3]); });
    s.at(1.75, () => s.confetti(130, 0, 0, -3));
    return (t) => {
      // Hooks into the far pin, which flies across and takes out the other.
      const [x, z] = keys(t, [[0, 0, 10], [0.55, -0.4, 2], [1.05, -3.6, -4.6], [1.6, -7, -14]], (k) => k) as [number, number];
      o.position.set(x * d, 0.75 - 3 * slow(span(t, 1.2, 1.7)), z);
      o.rotation.set(-t * 17, PI / 2 + 0.3 * d, 0);
      o.visible = t < 1.7;
      if (t > 1.8) { star.position.y = mix(7, 0, bounce(span(t, 1.8, 2.5))) + (t > 2.5 ? abs(sin((t - 2.5) * 6)) * 0.4 : 0); star.cheer(t); star.rotation.y = smooth(span(t, 3, 3.7)) * PI * 2; }
      if (t < 1.05) { a.rotation.z = sin(t * 28) * 0.07; b.rotation.z = -d * 0.2 * span(t, 0.7, 1) + sin(t * 28) * 0.05; }
      s.view(t, [[0, 0, 3.4, 13, 0, 0.8, -2], [1, 1.5 * d, 2.2, 5.5, 0, 1.4, -5], [1.6, 1 * d, 2.2, 6.5, 0.6 * d, 2, -5], [4.7, 0, 2.8, 8, 0, 2.6, -5]]);
    };
  },
};

const express: Film = {
  name: 'Runaway train', hit: 1.5, length: 4.7, intro: 'roll',
  build(s) {
    s.shadows();
    const d = s.dir;
    const loco = train(s.main), rig = s.add(group(loco), -22 * d, 0.1, 0, 1.25);
    rig.rotation.y = d > 0 ? -0.12 : PI + 0.12;
    const star = buddy(); star.scale.setScalar(0.62); star.position.set(-1.35, 3.1, 0); star.rotation.y = d > 0 ? 0.5 : PI - 0.5; loco.add(star);
    for (const z of [-1.05, 1.05]) s.add(box(60, 0.12, 0.14, chrome('#c6cede'), 0, 0.06, z));
    for (let i = -18; i < 18; i++) s.add(box(0.4, 0.06, 3.2, paint('#5d3a1e'), i * 1.6, 0.02, 0));
    const wall = [0, 1, 2, 3, 4].map((i) => s.add(defender(s.other), (2 + (i % 2) * 1.3) * d, 0, (i - 2) * 0.95, 0.95));
    s.at(1.05, () => { s.shake(0.9); s.burst(2 * d, 1.5, 0, 120, 13); for (const g of wall) s.fling(g, [rand(5, 13) * d, rand(9, 16), rand(-4, 6)]); });
    s.at(1.5, () => s.confetti(120));
    const hero = s.add(buddy('#3a63d8'), 0, -20, 2, 1.15);
    let steam = 0;
    return (t, dt) => {
      const x = keys(t, [[0, -19], [1.05, -1.5], [2.3, 22]], (k) => k)[0]!;
      rig.position.x = x * d;
      rig.position.y = 0.1 + abs(sin(t * 24)) * 0.09;
      loco.wheels.forEach((w) => { w.rotation.z = -x * 1.7; });
      star.reach(2.7 + sin(t * 20) * 0.35, 2.7 - sin(t * 20) * 0.35);
      if ((steam += dt) > 0.05 && x < 21) { steam = 0; s.puff((x + 2.1) * d, 4.4, 0, 3, 1.1, '#eef1ff', [-3 * d, 3, 0]); }
      if (t > 1.7) { hero.position.y = mix(9, 0, bounce(span(t, 1.7, 2.4))) + (t > 2.4 ? abs(sin((t - 2.4) * 6)) * 0.4 : 0); hero.cheer(t); star.visible = false; }
      if (t < 1.05) wall.forEach((g, i) => { g.rotation.y = -0.9 * d; g.reach(1.5, 1.5); g.arms.forEach((a) => { a.rotation.x = -1.4; }); g.body.rotation.z = sin(t * 26 + i) * 0.05 * span(t, 0.4, 0.9); });
      s.view(t, [[0, 5 * d, 1.6, 12, -5 * d, 2.4, 0], [1.05, 3 * d, 1.6, 11, 0.5 * d, 2.3, 0], [2, 0, 2.4, 13, 0, 2.8, 0], [4.7, 0, 2.6, 13, 0, 2.8, 0]]);
    };
  },
};

const jaws: Film = {
  name: 'Turf shark', hit: 1.75, length: 4.7, intro: 'rise',
  build(s) {
    s.shadows();
    const d = s.dir;
    const turf = drawing(512, 512, (c) => { c.fillStyle = '#26873d'; c.fillRect(0, 0, 512, 512); for (let i = 0; i < 9000; i++) { c.fillStyle = i % 2 ? '#1b6b2e' : '#46b35c'; c.fillRect(Math.random() * 512, Math.random() * 512, 2, 6); } c.fillStyle = '#fff'; for (const x of [90, 250, 410]) c.fillRect(x, 0, 12, 512); });
    s.add(rod(8.5, 0.3, new MeshStandardMaterial({ map: turf, roughness: 0.9 }), 0, -0.15, 0));
    const fish = shark(), rig = s.add(group(fish), 0, -9, 0, 1.15);
    const prey = s.add(defender(s.other), 0, 0, 0, 1.05);
    s.at(1.2, () => { s.shake(0.8); s.puff(0, 0.2, 0, 20, 1.5, '#5fbf6f'); s.burst(0, 0.5, 0, 80, 11, ['#46b35c', '#26873d', '#ffffff']); });
    s.at(1.55, () => { prey.visible = false; s.burst(0, 4.2, 0, 40, 6); s.shake(0.3); });
    s.at(1.75, () => s.confetti(120));
    s.at(2.65, () => s.puff(0, 0.2, 1, 14, 1.2, '#5fbf6f'));
    s.at(2.35, () => { s.shake(0.5); s.puff(3.2 * d, 0.2, 0, 18, 1.4, '#5fbf6f'); });
    let ripple = 0;
    return (t, dt) => {
      if (t < 1.15) {
        const a = t * 6.5 * d, r = 4.6 - t * 1.6;
        rig.position.set(cos(a) * r, -1.15, sin(a) * r); rig.rotation.set(0, -a + (d > 0 ? 0 : PI), 0);
        if ((ripple += dt) > 0.04) { ripple = 0; s.puff(rig.position.x, 0.05, rig.position.z, 2, 0.45, '#5fbf6f'); }
        prey.rotation.y = -a + PI / 2; prey.reach(1.6 + sin(t * 30) * 0.5, 1.6 - sin(t * 30) * 0.5); prey.body.rotation.z = sin(t * 34) * 0.06;
      } else {
        // Straight up through the grass, a flip, and back under.
        const k = span(t, 1.15, 2.35);
        rig.position.set(k * 3.2 * d, -4 + sin(k * PI) * 8.3, 0);
        rig.rotation.set(0, 0, 0);
        fish.rotation.set(-PI / 2 + smooth(span(k, 0.35, 0.9)) * PI, 0, 0);
        rig.rotation.y = smooth(span(k, 0.2, 0.6)) * d * PI / 2;
        if (k >= 1) { rig.position.set(0, mix(-5, 0.45, spring(span(t, 2.6, 3))), 0); rig.rotation.set(0, sin(t * 4) * 0.3, 0); fish.rotation.set(-0.42, 0, 0); } // Back for a bow.
        prey.position.y = Math.max(0, rig.position.y - 0.4 + 2.9);
        if (t > 1.2) prey.rotation.x += dt * 5;
      }
      fish.jaw.rotation.x = t < 1.55 ? 0.75 * span(t, 1.05, 1.2) : t < 1.62 ? 0 : 0.12 + abs(sin(t * 16)) * 0.2;
      s.view(t, [[0, 3 * d, 4.4, 12, 0, 0.9, 0], [1.1, 0, 2, 11, 0, 1.8, 0], [1.6, 0, 1.6, 12.5, 0, 3, 0], [4.7, 0, 2.6, 13, 0, 2.6, 0]]);
    };
  },
};

const bell: Film = {
  name: 'High striker', hit: 1.6, length: 4.6, intro: 'drop',
  build(s) {
    s.shadows();
    const d = s.dir;
    const scale = drawing(128, 1024, (c) => { const g = c.createLinearGradient(0, 0, 0, 1024); g.addColorStop(0, '#e8272b'); g.addColorStop(0.5, '#ffd23f'); g.addColorStop(1, '#2fae5a'); c.fillStyle = g; c.fillRect(0, 0, 128, 1024); c.fillStyle = '#fff'; c.textAlign = 'center'; c.font = '900 52px "Archivo Variable", sans-serif'; ['TD', '60', '50', '40', '30', '20', '10'].forEach((n, i) => { c.fillRect(0, 60 + i * 140, 34, 8); c.fillRect(94, 60 + i * 140, 34, 8); c.fillText(n, 64, 84 + i * 140); }); });
    const x = 2.2 * d;
    s.add(box(1.4, 6.4, 0.4, new MeshStandardMaterial({ map: scale, roughness: 0.3 }), x, 3.4, -0.6));
    const gong = s.add(group(orb(0.75, chrome('#ffc43a'), 0, 0, 0, 1, 0.8, 1), orb(0.2, chrome('#ffc43a'), 0, 0.65, 0)), x, 7, -0.5);
    s.add(box(2.6, 0.4, 2.2, paint('#3a63d8'), x, 0.2, 0.3)); s.add(rod(0.7, 0.3, paint('#e8272b'), x, 0.5, 0.7));
    const puck = s.add(ball(), x, 0.8, -0.1, 0.42);
    puck.rotation.y = PI / 2;
    const star = s.add(buddy(), x - 2.7 * d, 0, 1, 1.25);
    star.rotation.y = 0.9 * d;
    const hammer = s.add(group(rod(0.09, 2.8, paint('#8a5227'), 0, 1.4, 0), turned(rod(0.5, 1.3, paint('#c8283c'), 0, 2.8, 0), 0, 0, PI / 2), ...[-0.55, 0.55].map((o) => turned(rod(0.53, 0.14, chrome('#ffc43a'), o, 2.8, 0), 0, 0, PI / 2))), x - 2.2 * d, 1.5, 1.2);
    s.at(0.85, () => { s.shake(0.7); s.burst(x, 0.8, 0.8, 60, 8); s.puff(x, 0.3, 0.8, 10); });
    s.at(1.35, () => { s.shake(0.6); s.burst(x, 7, 0, 130, 11, ['#ffd23f', '#ffffff', '#ff8a1f']); s.confetti(130); });
    return (t) => {
      const swing = keys(t, [[0, 0.3], [0.55, 1.05], [0.85, -1.45], [1.3, -1.45], [1.7, 0.2]], (k) => k * k)[0]!;
      hammer.rotation.z = swing * d;
      star.arms.forEach((a, i) => { a.rotation.set(-1.4 - swing * 0.9, 0, i ? -0.35 : 0.35); });
      star.position.y = 0.5 * sin(span(t, 0.4, 0.85) * PI);
      if (t > 1.6) { star.cheer(t); star.rotation.y = mix(0.9 * d, 0, span(t, 1.6, 1.9)); star.position.y = abs(sin(t * 7)) * 0.4; }
      puck.position.y = t < 0.85 ? 0.8 : t < 1.35 ? mix(0.8, 6.4, fast(span(t, 0.85, 1.35))) : mix(6.4, 0.8, bounce(span(t, 1.7, 2.6)));
      gong.rotation.z = t > 1.35 ? sin((t - 1.35) * 38) * 0.35 * Math.exp(-(t - 1.35) * 1.8) : 0;
      gong.scale.setScalar(1 + (t > 1.35 ? 0.35 * Math.exp(-(t - 1.35) * 6) : 0));
      s.view(t, [[0, -1 * d, 2.4, 11, 0, 2, 0], [0.85, 1 * d, 2, 10.5, 0.8 * d, 1.9, 0], [1.35, 0.8 * d, 2, 13, 0.6 * d, 4.2, 0], [2.2, 0, 2.6, 14, 0, 3.4, 0], [4.6, 0, 2.6, 14, 0, 3.4, 0]]);
    };
  },
};

const magic: Film = {
  name: 'Magic hat', hit: 1.7, length: 4.7, intro: 'spin',
  build(s) {
    s.shadows();
    const d = s.dir;
    const black = paint('#1b1d2c', { roughness: 0.25, side: 2 });
    const hat = s.add(group(rod(1.15, 2, black, 0, 1, 0, 1.35), turned(hoop(1.7, 0.34, black, 0, 2, 0), PI / 2), rod(1.32, 0.02, paint('#6b1230'), 0, 2.02, 0), rod(1.22, 0.42, paint(s.main), 0, 0.5, 0, 1.27)), 0, 0, 0);
    hat.children[1]!.scale.z = 0.25;
    const star = s.add(buddy(), 0, -20, 0, 1.15);
    const ear = (side: number) => turned(group(orb(0.2, paint('#ffffff'), 0, 0.5, 0, 0.85, 2.6, 0.5), orb(0.12, paint('#ff9ab8'), 0, 0.5, 0.06, 0.8, 2.8, 0.5)), 0, 0, side * -0.25);
    const ears = [ear(-1), ear(1)]; ears.forEach((e, i) => { e.position.set(i ? 0.2 : -0.2, 2.35, 0); star.body.add(e); });
    const wand = s.add(group(rod(0.08, 2.2, paint('#1b1d2c')), rod(0.085, 0.4, paint('#ffffff'), 0, 1.1, 0)), 4 * d, 5, 1.5);
    const loose = Array.from({ length: 6 }, () => { const b = s.add(ball(), 0, -20, 0, 0.45); return b; });
    s.at(0.95, () => { s.burst(0, 2.3, 0.5, 70, 6, ['#b04cff', '#ffffff', '#38e1ff']); });
    s.at(1.3, () => { s.shake(0.5); s.puff(0, 2.4, 0, 24, 1.5, '#cfa8ff'); s.burst(0, 3, 0, 110, 11); });
    loose.forEach((b, i) => s.at(1.35 + i * 0.08, () => { b.position.set(0, 2.4, 0); s.fling(b, [(i - 2.5) * 2.4, rand(12, 16), rand(1, 4)], undefined, 0.3); }));
    s.at(1.7, () => s.confetti(130));
    let trail = 0;
    return (t, dt) => {
      const [x, y, r] = keys(t, [[0, 6, 6, 0.8], [0.4, 2.2, 4.4, 0.4], [0.62, 2.7, 5, 0], [0.92, 1.1, 3.3, 1.1], [1.6, 7, 9, 2]]) as [number, number, number];
      wand.position.set(x * d, y, 1.2); wand.rotation.z = r * d;
      if (t < 1.1 && (trail += dt) > 0.025) { trail = 0; s.burst(x * d - sin(r * d) * 1.1, y + cos(r) * 1.1, 1.2, 4, 1.8, ['#ffffff', '#ffd23f', '#b04cff']); }
      const shiver = span(t, 0.95, 1.3) * (1 - span(t, 1.3, 1.4));
      hat.rotation.z = sin(t * 60) * 0.06 * shiver;
      hat.scale.set(1 + 0.15 * shiver, 1 - 0.25 * shiver, 1 + 0.15 * shiver);
      if (t > 1.3) { star.position.y = mix(-1.5, 1.35, spring(span(t, 1.3, 1.75))) + (t > 1.75 ? abs(sin(t * 6)) * 0.25 : 0); star.cheer(t); star.rotation.y = smooth(span(t, 2.6, 3.3)) * PI * 2; }
      ears.forEach((e, i) => { e.rotation.x = sin(t * 13 + i) * 0.25; });
      s.view(t, [[0, 2 * d, 4.2, 11, 0, 2.4, 0], [1.25, 0, 3.2, 9, 0, 2.2, 0], [1.7, 0, 3, 12.5, 0, 3.2, 0], [4.7, 0, 3, 13, 0, 3.2, 0]]);
    };
  },
};

const slots: Film = {
  name: 'Jackpot', hit: 1.75, length: 4.8, intro: 'rise',
  build(s) {
    s.shadows();
    const d = s.dir;
    const red = paint(s.look.mine ? '#c8283c' : '#3a63d8', { roughness: 0.12 }), gold = chrome('#ffc43a');
    const machine = s.add(group(box(7, 5, 2.4, red, 0, 2.7, -1.5), box(7.4, 0.4, 2.8, gold, 0, 0.2, -1.5), box(6.4, 2.6, 0.14, gold, 0, 3, -0.3), box(6, 2.2, 0.16, paint('#0e1020'), 0, 3, -0.28), box(3.6, 0.7, 0.6, paint('#0e1020'), 0, 0.95, -0.4)));
    const top = sign('BIG PLAY', 5.6, 1.1, '#1b1040', '#ffd23f'); top.position.set(0, 5.8, -1.2); machine.add(top);
    const bulbs = Array.from({ length: 22 }, (_, i) => { const b = orb(0.13, lit('#fff3a8'), (i % 11 - 5) * 0.6, i < 11 ? 4.5 : 1.55, -0.2); machine.add(b); return b; });
    const lever = group(rod(0.1, 2, chrome('#dfe5f2'), 0, 1, 0), orb(0.34, paint('#ffd23f', { roughness: 0.1 }), 0, 2.1, 0)); lever.position.set(3.8 * d, 2.2, -1.3); machine.add(lever);
    // Each reel is a wheel of prizes; what faces the viewer at rest is a football.
    const reels = [-2, 0, 2].map((x) => {
      const r = group(turned(rod(1.45, 1.75, paint('#fffdf5')), 0, 0, PI / 2));
      for (let i = 0; i < 6; i++) { const prize = i % 6 === 0 ? ball() : i % 2 ? pin(false) : orb(0.75, paint('#e8272b', { roughness: 0.1 })); prize.scale.setScalar(i === 0 ? 0.68 : i % 2 ? 0.45 : 0.55); if (i % 2) prize.position.y = -0.5; else if (i === 0) prize.rotation.y = PI / 2; const slot = group(prize); slot.position.set(0, sin(i * 1.047) * 1.45, cos(i * 1.047) * 1.45); slot.rotation.x = -i * 1.047; r.add(slot); }
      r.position.set(x, 3, -1.25); machine.add(r); return r;
    });
    const coins = Array.from({ length: 34 }, () => s.add(turned(rod(0.32, 0.09, gold), PI / 2), 0, -20, 0));
    const stops = [0.95, 1.25, 1.55];
    stops.forEach((at, i) => s.at(at, () => { s.shake(0.15 + i * 0.2); s.burst((i - 1) * 2, 3, 0.8, 24, 5); }));
    s.at(1.6, () => s.burst(0, 3, 1, 120, 12, ['#ffd23f', '#ffffff', '#ff8a1f']));
    s.at(1.75, () => s.confetti(110));
    coins.forEach((c, i) => s.at(1.6 + i * 0.035, () => { c.position.set(rand(-1.4, 1.4), 1, 0.2); s.fling(c, [rand(-5, 5), rand(5, 10), rand(3, 7)], undefined, 0.1); }));
    return (t) => {
      machine.position.y = mix(-7, 0, spring(span(t, 0, 0.4)));
      machine.rotation.y = 0.12 * d;
      lever.rotation.x = 1.9 * sin(span(t, 0.35, 0.75) * PI);
      reels.forEach((r, i) => { const stop = stops[i]!; r.rotation.x = t < 0.5 ? 1.047 : t < stop ? (t - stop) * -28 : -0.22 * sin((t - stop) * 30) * Math.exp(-(t - stop) * 9); });
      bulbs.forEach((b, i) => { b.visible = (Math.floor(t * 12) + i) % (t > 1.6 ? 2 : 4) === 0; });
      if (t > 1.6) machine.scale.setScalar(1 + sin(t * 26) * 0.012);
      s.view(t, [[0, 0, 3, 13, 0, 3, 0], [1.5, 0, 3, 11, 0, 3, 0], [1.9, 0, 3, 14, 0, 3.4, 0], [4.8, 1.5 * d, 3, 14, 0, 3.4, 0]]);
    };
  },
};

export const BIG_PLAYS: Film[] = [monster, turbo, sling, crash, split, express, jaws, bell, magic, slots];
