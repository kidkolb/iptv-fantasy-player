// Films for everything that is not a touchdown. Short, and played over the video, which stays visible around them.
// The side that made the play is always the hero: for a missed kick, that is the defense.
import { CylinderGeometry, MeshStandardMaterial } from 'three';
import { hero, hop, official, party, place, rival, toss } from './action.ts';
import { ball, cleat, drawing, goalpost, helmetOnly, paint, part } from './props.ts';
import { bounce, fast, keys, mix, slow, smooth, span } from './ease.ts';
import type { Film, Stage } from './stage.ts';

const { PI, sin, cos, abs } = Math;
const TURF = '#7ccf86';

/** A piece of field to stand on, no deeper than it needs to be, so the video shows around it. */
function patch(s: Stage, size = 8.5, depth = 3.4, z = 0.5) {
  const map = drawing(512, 512, (c) => {
    c.fillStyle = '#26873d'; c.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 9000; i++) { c.fillStyle = i % 2 ? '#1b6b2e' : '#46b35c'; c.fillRect(Math.random() * 512, Math.random() * 512, 2, 6); }
    c.fillStyle = '#fff'; for (const x of [90, 250, 410]) c.fillRect(0, x, 512, 10);
  });
  s.shadows();
  const top = new MeshStandardMaterial({ map, roughness: 0.9 }), dirt = paint('#6b4526', { roughness: 1 });
  const land = part(new CylinderGeometry(1, 0.93, 0.7, 72), [dirt, top, dirt], 0, -0.36, z);
  land.scale.set(size, 1, depth);
  s.scene.add(land);
}

// Interceptions

const thief: Film = {
  name: 'Thank you very much', hit: 1.75, length: 5, intro: 'gather',
  build(s) {
    patch(s);
    const d = s.dir, wr = rival(s, { size: 'slim' }), db = hero(s), b = s.add(ball(), 0, 0, 0, 0.5);
    s.at(1.3, () => { s.burst(0.4 * d, 2.8, 1.4, 40, 6); s.shake(0.25); });
    s.at(1.75, () => s.confetti(130));
    s.at(2.15, () => { s.puff(1.6 * d, 0.2, 0, 10, 0.9, TURF); s.shake(0.25); });
    return (t) => {
      const flying = toss(b, t, 0.1, 1.3, [-13 * d, 3, 1], [0.1 * d, 2.9, 1.5], 2.4, 0.12);
      // Arms open, eyes closed, sure of himself.
      place(wr, 1.6 * d, 0, -0.9 * d); wr.stand();
      if (t < 1.7) { wr.arm(-1, 1.5, 0.5 - span(t, 1.35, 1.5) * 0.7, 0.2); wr.arm(1, 1.5, 0.5 - span(t, 1.35, 1.5) * 0.7, 0.2); wr.gape(0.6); wr.core.position.y = 1 + hop(t, 9, 0.08); } else { wr.fall(slow(span(t, 1.7, 2.15))); wr.arm(-1, 1.6, 0, 1.2); wr.arm(1, 1.6, 0, 1.2); wr.gape(1); if (t > 2.6) { wr.leg(-1, 0, 0.8 + sin(t * 15) * 0.7); wr.leg(1, 0, 0.8 - sin(t * 15) * 0.7); } }
      if (t < 0.85) { place(db, mix(7, 3.2, t / 0.85) * d, -1.6, -PI / 2 * d); db.run(t * 24); db.leg(-1, 0.6 + sin(t * 14) * 0.5, 0.9); db.head.rotation.y = 0.6 * d; } else if (t < 1.75) {
        const k = span(t, 0.85, 1.6); place(db, mix(3.2, -1.7, k) * d, 1.4, -PI / 2 * d, sin(k * PI) * 1.1); db.stand(); db.arm(-1, 2.6, 0.1, 0.1); db.arm(1, 2.6, 0.1, 0.1); db.leg(-1, 0.9, 0.7); db.leg(1, -0.8, 0.9); db.gape(1);
      } else { db.position.set(-1.7 * d, 0, 1.4); party(db, t, 1.75, 0); }
      db.has(!flying && t > 1.2);
      s.view(t, [[0, 0, 2.4, 11, 0, 2.2, 0], [1.3, 0, 1.9, 9, 0, 2.2, 0], [2, 0, 2.4, 10.5, 0, 2.7, 0], [5, -1.5 * d, 2.4, 10.5, 0, 2.7, 0]]);
    };
  },
};

const helmets: Film = {
  name: 'Bonk, bonk, mine', hit: 2.3, length: 5.4, intro: 'zoom',
  build(s) {
    patch(s);
    const d = s.dir, qb = rival(s, { number: 10 }), a = rival(s, { size: 'big' }), c = rival(s), lucky = hero(s, { size: 'big' }), b = s.add(ball(), 0, 0, 0, 0.5);
    const spots = [[-1.9 * d, 3.15, 0.2], [1.2 * d, 2.75, 0.2], [4.3 * d, 1.9, 0.9]] as [number, number, number][];
    s.at(0.85, () => { s.burst(...spots[0]!, 26, 6); s.shake(0.3); });
    s.at(1.35, () => { s.burst(...spots[1]!, 26, 6); s.shake(0.3); });
    s.at(2.3, () => s.confetti(130, 2 * d));
    return (t) => {
      place(qb, -5.2 * d, 0, 1.2 * d); qb.stand(); const th = span(t, 0.3, 0.5);
      qb.has(t < 0.45); if (t < 0.9) { qb.arm(1, mix(3.6, 1, th), 0.2, mix(1.4, 0, th)); qb.arm(-1, 1.4, 0.1); } else { qb.arm(-1, 2.4, 0.5, 2.3); qb.arm(1, 2.4, 0.5, 2.3); qb.head.rotation.z = sin(t * 8) * 0.25; qb.gape(1); }
      toss(b, t, 0.45, 0.85, [-4.5 * d, 2.6, 0.5], spots[0]!, 0.3) || toss(b, t, 0.85, 1.35, spots[0]!, spots[1]!, 1.7, 1) || toss(b, t, 1.35, 1.9, spots[1]!, spots[2]!, 1.9, 1);
      [a, c].forEach((p, i) => { const hitAt = i ? 1.35 : 0.85; place(p, (i ? 1.2 : -1.9) * d, 0, 0.35 * d); p.stand(); if (t < hitAt) { p.arm(-1, 1.4 + sin(t * 9 + i) * 0.2, 0.1, 0.5); p.arm(1, 1.4 - sin(t * 9 + i) * 0.2, 0.1, 0.5); p.core.position.y = 0.9; p.leg(-1, 0.4, 0.7); p.leg(1, 0.4, 0.7); } else { const k = span(t, hitAt + 0.35, hitAt + 0.75); p.dizzy(t, true); p.core.rotation.z = sin(t * 11) * 0.25 * (1 - k); p.fall(-bounce(k)); p.arm(-1, 0.4, 1.2 * k); p.arm(1, 0.4, 1.2 * k); } });
      // The one who catches it was looking the other way.
      lucky.position.set(4.3 * d, 0, 0.4);
      if (t < 1.9) { lucky.rotation.y = 0.5 * d; lucky.stand(); lucky.arm(-1, 1.1, 0.05, 1.1); lucky.arm(1, 1.1, 0.05, 1.1); lucky.head.rotation.y = sin(t * 2.5) * 0.7; lucky.stare(sin(t * 4) * 0.05, 0.04); } else if (t < 2.5) { lucky.stand(); lucky.arm(1, 1.2, 0.05, 1); lucky.arm(-1, 1.2, 0.05, 1); lucky.head.rotation.set(0.35, 0, 0); lucky.stare(0, -0.06); lucky.gape(span(t, 2, 2.2)); } else { party(lucky, t, 2.5, 1); lucky.position.set(mix(4.3, 1.8, smooth(span(t, 2.5, 3.2))) * d, 0, 2); }
      lucky.has(t >= 1.9);
      s.view(t, [[0, -3 * d, 2.2, 10, -2.5 * d, 2.1, 0], [0.9, -1 * d, 2.2, 10, -0.8 * d, 2.3, 0], [1.9, 3 * d, 1.8, 7.5, 3.2 * d, 2, 0], [2.4, 3.4 * d, 2, 7.5, 3.4 * d, 2.3, 0], [3.2, 1 * d, 2.4, 11, 1 * d, 2.7, 0], [5.4, 0, 2.4, 11, 0.8 * d, 2.7, 0]]);
    };
  },
};

const wrongWay: Film = {
  name: 'Wrong way', hit: 1.9, length: 5.2, intro: 'roll',
  build(s) {
    patch(s, 10);
    const d = s.dir, db = hero(s, { number: 24 }), chase = [0, 1].map((i) => rival(s, { size: i ? 'big' : 'normal' })), b = s.add(ball(), 0, 0, 0, 0.5);
    const signal = hero(s, { size: 'slim' });
    s.at(0.6, () => s.burst(0, 2.9, 0.6, 30, 6));
    s.at(1.55, () => { s.shake(0.6); s.burst(-4.2 * d, 1.6, 0.6, 50, 8); s.puff(-4.2 * d, 0.8, 0.6, 12, 1.1); });
    s.at(1.9, () => s.confetti(130));
    let dust = 0;
    return (t, dt) => {
      toss(b, t, 0, 0.6, [8 * d, 3, 2], [0, 2.9, 0.6], 1.2);
      db.has(t >= 0.6);
      // Catches it, runs the wrong way, brakes, and comes back over the two behind him.
      const [x] = keys(t, [[0.6, 0], [1.15, -5.6], [1.35, -6.2], [1.95, 0.6]], (k) => k) as [number];
      if (t < 0.6) { place(db, 0, 0.6, 0.6 * d); db.stand(); db.arm(-1, 2.4, 0.2); db.arm(1, 2.4, 0.2); db.position.y = sin(span(t, 0.35, 0.65) * PI) * 0.7; } else if (t < 1.95) {
        place(db, x * d, 0.6, (t < 1.2 ? -1 : 1) * PI / 2 * d, t > 1.42 ? sin(span(t, 1.42, 1.75) * PI) * 1.9 : 0); db.run(t * 32); db.arm(1, 0.7, 0.1, 1.9); db.gape(t > 1.1 ? 1 : 0.3); if (t > 1.12 && t < 1.38) { db.core.rotation.z = 0; db.chest.rotation.x = -0.5; }
        if ((dust += dt) > 0.05) { dust = 0; s.puff(x * d, 0.15, 0.6, 2, 0.55, TURF); }
      } else { db.position.set(0.6 * d, 0, 0.6); party(db, t, 1.95, 2); }
      signal.position.set(5.2 * d, 0, -1); signal.rotation.y = -0.5 * d; signal.stand();
      if (t < 1.95) { signal.arm(1, 1.5, d > 0 ? 1.4 : 0.2); signal.arm(-1, 2.6 + sin(t * 20) * 0.6, 0.4); signal.core.position.y = 1 + hop(t, 14, 0.25); signal.gape(1); } else party(signal, t, 1.95, 0);
      chase.forEach((c, i) => { const k = span(t, 0.75, 1.5), down = fast(span(t, 1.55, 1.9)); place(c, mix(4.5 + i * 0.3, i ? -3.7 : -4.9, i ? k : k * k) * d, 0.6 + i * 0.1, (i ? -1 : 1) * PI / 2 * d); if (!i) c.position.x = mix(-9.5, -4.8, k) * d; if (k < 1) { c.run(t * 26 + i); c.arm(-1, 1.6, 0.1, 0); c.arm(1, 1.6, 0.1, 0); } else { c.stand(); c.fall(-down); c.dizzy(t, true); c.arm(-1, 0.5, 1); c.arm(1, 0.5, 1); } });
      s.view(t, [[0, 0, 2.2, 10, 0, 2.1, 0], [0.7, -1 * d, 2.2, 10.5, -1.5 * d, 2, 0], [1.3, -4 * d, 2, 10, -3.8 * d, 2, 0], [2, 0, 2.4, 11, 0, 2.7, 0], [5.2, 1.5 * d, 2.4, 11, 0.5 * d, 2.7, 0]]);
    };
  },
};

// Fumbles

const soap: Film = {
  name: 'Like a bar of soap', hit: 2.6, length: 5.6, intro: 'rise',
  build(s) {
    patch(s);
    const d = s.dir, men = [-3.6, -1.2, 1.2, 3.6].map((x, i) => { const p = i % 2 ? hero(s) : rival(s, { size: i ? 'big' : 'normal' }); p.position.x = x * d; return p; });
    const small = hero(s, { size: 'slim', number: 1 }); small.scale.multiplyScalar(0.72);
    const b = s.add(ball(), 0, 0, 0, 0.5), xs = [-3.6, -1.2, 1.2, 3.6, 0];
    for (let i = 0; i < 4; i++) s.at(0.35 + i * 0.32, () => s.burst(xs[i]! * d, 2.2, 1, 14, 4, ['#ffffff', '#bfeaff']));
    s.at(2, () => { s.shake(0.8); s.puff(0, 0.5, 0.6, 34, 1.7, '#e9f5e4'); });
    s.at(2.6, () => s.confetti(130));
    return (t) => {
      let up = false;
      for (let i = 0; i < 4; i++) up = toss(b, t, 0.35 + (i - 1) * 0.32, 0.35 + i * 0.32, [(xs[i - 1] ?? -8) * d, 2, 1], [xs[i]! * d, 2, 1], 1.3, 1.6) || up;
      if (!up) up = toss(b, t, 1.31, 1.9, [3.6 * d, 2, 1], [0, 0.4, 0.8], 2.2, 1.6);
      if (!up && t < 2.35 && t > 1.9) { b.visible = true; b.position.set(sin(t * 20) * 0.3, 0.4, 0.8); }
      if (!up && t >= 2.35) toss(b, t, 2.35, 2.75, [0, 1.6, 0.6], [2.1 * d, 1.6, 2.2], 1.7, 1);
      men.forEach((p, i) => {
        const got = 0.35 + i * 0.32, k = span(t, 1.55, 2), x = xs[i]!;
        place(p, mix(x, x * 0.3, k) * d, (i % 2) * 0.5 * k, mix(0, -Math.sign(x) * d * 1.2, k), sin(k * PI) * 1.2 + (k >= 1 ? [0, 0.35, 0.7, 0.2][i]! : 0));
        if (t < 1.55) { p.stand(); const near = Math.max(0, 1 - abs(t - got) * 4); p.arm(-1, 1.3 + near * sin(t * 40) * 0.8, 0.1, 0.7); p.arm(1, 1.3 - near * sin(t * 40) * 0.8, 0.1, 0.7); p.gape(near); p.core.position.y = 0.95 + near * 0.1; p.head.rotation.y = Math.max(-0.9, Math.min(0.9, (b.position.x - p.position.x) * 0.3)); } else { p.flail(t + i); p.fall(Math.max(0.3, k)); if (t > 2.8) { p.dizzy(t, true); p.arm(1, 0.4, 0.9); p.arm(-1, 0.4, 0.9); p.leg(1, 0.2, 0.3); p.leg(-1, 0, 0.2); } }
      });
      // Everyone dives, and the smallest one walks off with it.
      if (t < 2.75) { place(small, mix(7.5, 2.1, span(t, 1.7, 2.5)) * d, 2.2, t < 2.5 ? -PI / 2 * d : 0); if (t < 2.5) small.run(t * 26); else { small.stand(); small.arm(-1, 1.4, 0.1, 0.6); small.arm(1, 1.4, 0.1, 0.6); small.gape(1); } } else { small.position.set(2.1 * d, 0, 2.2); party(small, t, 2.75, 4); }
      small.has(t >= 2.75);
      s.view(t, [[0, -2.5 * d, 2, 9, -2.2 * d, 2, 0], [1.4, 2 * d, 2, 9.5, 1.8 * d, 2, 0], [2.1, 0, 2, 10, 0, 1.8, 0], [2.7, 1 * d, 2, 9.5, 0.8 * d, 2.2, 0], [5.6, 2 * d, 2, 9, 1 * d, 2.3, 0]]);
    };
  },
};

const scoop: Film = {
  name: 'Kick it, then pick it up', hit: 2.4, length: 5.4, intro: 'drop',
  build(s) {
    patch(s, 10);
    const d = s.dir, rb = rival(s), man = hero(s, { size: 'big' }), b = s.add(ball(), 0, 0, 0, 0.55);
    s.at(0.5, () => { s.burst(-3 * d, 1.6, 0.5, 40, 7); s.shake(0.4); });
    for (const at of [1, 1.4, 1.8]) s.at(at, () => { s.burst(b.position.x, 0.4, 0.8, 10, 4, ['#ffffff', TURF]); });
    s.at(2.15, () => { s.shake(0.7); s.puff(3.2 * d, 0.3, 0.6, 18, 1.4, TURF); });
    s.at(2.4, () => s.confetti(130, 2 * d));
    return (t) => {
      place(rb, -3 * d, 0.2, PI / 2 * d); rb.has(t < 0.5);
      if (t < 0.5) { rb.position.x = mix(-7, -3, t / 0.5) * d; rb.run(t * 28); rb.arm(1, 0.7, 0.1, 1.9); } else { const k = span(t, 0.5, 0.9); rb.stand(); rb.fall(-fast(k)); rb.position.y = sin(k * PI) * 0.8; rb.arm(1, 1.2, 0.5); rb.arm(-1, 1.2, 0.5); rb.dizzy(t, true); }
      // Every time he bends down for it, his own foot gets there first.
      const [x] = keys(t, [[0.5, -3], [1, -1.6], [1.4, 0.4], [1.8, 2.2], [2.15, 3.6]], fast) as [number];
      const phase = t < 1 ? span(t, 0.5, 1) : t < 1.4 ? span(t, 1, 1.4) : t < 1.8 ? span(t, 1.4, 1.8) : span(t, 1.8, 2.15);
      b.visible = t > 0.5 && t < 2.15; b.position.set(x * d, 0.3 + sin(phase * PI) * 0.8, 0.8); b.rotation.set(t * 12, t * 7, 0);
      if (t < 2.15) {
        const mx = t < 0.5 ? mix(1, -2.4, t / 0.5) : mix(-2.4, 2.9, span(t, 0.6, 2.1)); place(man, mx * d, 0.6, (t < 0.55 ? -1 : 1) * PI / 2 * d);
        man.run(t * 16, 0.7); if (t > 0.6) { man.chest.rotation.x = 1.15; man.arm(-1, 1.3, 0.2, 0.1); man.arm(1, 1.3 + sin(t * 20) * 0.3, 0.2, 0.1); man.head.rotation.x = -0.5; man.gape(0.8); }
      } else if (t < 2.6) { place(man, 3.2 * d, 0.6, PI / 2 * d); man.fall(1); man.arm(-1, 2.8, 0.1); man.arm(1, 2.8, 0.1); } else { man.position.set(2.6 * d, 0, 1); party(man, t, 2.6, 0); }
      man.has(t >= 2.15);
      s.view(t, [[0, -3 * d, 2, 9, -2.6 * d, 1.8, 0], [1, -1.4 * d, 1.8, 9, -1 * d, 1.6, 0], [2.1, 2.4 * d, 1.8, 9.5, 2.4 * d, 1.6, 0], [2.8, 1.6 * d, 2.4, 10.5, 1.6 * d, 2.6, 0], [5.4, 0, 2.4, 10.5, 1.4 * d, 2.6, 0]]);
    };
  },
};

// Sacks

const flop: Film = {
  name: 'Belly flop', hit: 1.7, length: 4.8, intro: 'drop',
  build(s) {
    patch(s);
    const d = s.dir, qb = rival(s, { number: 9, size: 'slim' }), big = hero(s, { number: 96, size: 'big' }), b = s.add(ball(), 0, 0, 0, 0.5);
    b.visible = false;
    s.at(1.35, () => { s.shake(1.1); s.puff(0, 0.3, 0.3, 34, 1.7, TURF); s.burst(0, 0.8, 0.6, 50, 9); b.visible = true; b.position.set(0, 0.6, 0.8); s.fling(b, [5 * d, 9, 2], undefined, 0.3); });
    s.at(1.7, () => s.confetti(110));
    return (t) => {
      if (t < 1.35) {
        // Whistling, tapping a foot, looking for someone to throw to. A shadow grows.
        place(qb, 0, 0, 0.25 * d); qb.stand(); qb.has(true); qb.arm(1, 1.3, 0.1, 1.8); qb.arm(-1, 0.9, 0.2, 1.9); qb.head.rotation.y = sin(t * 5) * 0.8; qb.leg(-1, 0.25 + hop(t, 11, 0.2), 0.1); qb.gape(0);
        if (t > 0.9) { qb.head.rotation.set(-0.8, 0, 0); qb.stare(0, 0.07); qb.gape(1); }
      } else { qb.has(false); qb.stand(); qb.position.set(0, 0, 0.2); qb.rotation.y = 0; qb.fall(1); qb.scale.set(1.4, 0.24, 1.3); qb.position.y = -0.08; qb.arm(-1, 2.2, 1.1); qb.arm(1, 2.2, 1.1); qb.leg(-1, 0, 0.1, 0.5); qb.leg(1, 0, 0.1, 0.5); }
      if (t < 1.35) { const k = span(t, 0.55, 1.35); place(big, 0, 0.1, 0, mix(12, 0.3, k * k)); big.flail(t * 0.8); big.fall(1); big.arm(-1, 1.6, 1.4); big.arm(1, 1.6, 1.4); big.visible = t > 0.5; } else if (t < 2.1) {
        const j = (t - 1.35); place(big, 0, 0.1, 0, 0.3 + abs(sin(j * 9)) * Math.exp(-j * 4)); big.stand(); big.fall(1); big.arm(-1, 1.6, 1.4); big.arm(1, 1.6, 1.4); big.chest.scale.set(1 + sin(j * 30) * 0.2 * Math.exp(-j * 4), 1, 1);
      } else { big.chest.scale.setScalar(1); const k = smooth(span(t, 2.1, 2.5)); big.position.set(-2.4 * d * k, sin(k * PI) * 0.9, 0.4); if (k < 1) { big.stand(); big.fall(1 - k); } else { party(big, t, 2.5, 4); big.position.set(-2.4 * d, 0, 0.4); } }
      s.view(t, [[0, 1 * d, 1.8, 8, 0, 1.7, 0], [0.9, 0, 1.4, 8, 0, 2.4, 0], [1.4, 0, 1.6, 9, 0, 1.6, 0], [2.4, 0, 2.4, 10.5, -0.5 * d, 2.5, 0], [4.8, 1.5 * d, 2.4, 10.5, -0.6 * d, 2.5, 0]]);
    };
  },
};

const stampede: Film = {
  name: 'Popped his top', hit: 2, length: 5, intro: 'gather',
  build(s) {
    patch(s, 10);
    const d = s.dir, qb = rival(s, { number: 4 }), rush = [0, 1, 2].map((i) => hero(s, { size: i === 1 ? 'big' : 'normal' }));
    const lid = s.add(helmetOnly(s.other), 0, -9, 0);
    s.at(1.5, () => { s.shake(1); s.burst(2 * d, 2, 0.5, 90, 10); s.puff(2 * d, 0.8, 0.4, 22, 1.4, '#f1f3ff'); lid.position.set(2 * d, 2.6, 0.4); s.fling(lid, [1.4 * d, 15, 1.6], [2, 17, 1], 0.5); });
    s.at(2, () => s.confetti(110));
    return (t) => {
      // His legs go, he does not.
      if (t < 1.5) { place(qb, (2 + sin(t * 30) * 0.05) * d, 0, PI / 2 * d); qb.run(t * 46, 1.15); qb.has(true); qb.arm(1, 0.7, 0.1, 1.9); qb.head.rotation.y = -1.1 * d * span(t, 0.4, 0.7); qb.gape(span(t, 0.5, 0.8)); if (Math.random() < 0.4) s.puff(1.7 * d, 0.1, 0, 1, 0.6, TURF); } else { const k = span(t, 1.5, 1.9); place(qb, 2.9 * d, 0.5, 0.5, sin(k * PI) * 1.1); qb.flail(t); qb.fall(-k); qb.has(false); if (k >= 1) { qb.arm(-1, 0.4, 1.2); qb.arm(1, 0.4, 1.2); qb.leg(-1, 0.4, 0.5); qb.leg(1, 0.2, 0.2); qb.dizzy(t, true); } }
      rush.forEach((r, i) => {
        const k = span(t, 0.1 + i * 0.06, 1.5), side = i - 1;
        if (t < 1.5) { place(r, mix(-11 - i, 1.1 - abs(side) * 0.3, k) * d, side * 1.1, PI / 2 * d); r.run(t * 26 + i * 2); r.arm(-1, 1.7, 0.4, 0.1); r.arm(1, 1.7, 0.4, 0.1); r.gape(1); } else { r.position.set((side * 2.1 - 0.9) * d, 0, i === 1 ? 1.2 : 0.4); party(r, t, 1.5 + 0.2, i * 2); }
      });
      s.view(t, [[0, 0, 2.2, 11, 0, 1.9, 0], [1.4, 1.2 * d, 1.8, 8.5, 1.4 * d, 1.9, 0], [2.1, 0, 2.4, 11, 0.4 * d, 2.7, 0], [5, 0.8 * d, 2.4, 10.5, 0.2 * d, 2.6, 0]]);
    };
  },
};

// Kicks. First the kicker, seen from the posts; then the posts.

const shoe: Film = {
  name: 'There goes the shoe', hit: 2.5, length: 5.6, intro: 'spin',
  build(s) {
    patch(s, 7.5, 7.5, -2.5);
    const k = hero(s, { number: 3, size: 'slim' }), holder = hero(s), post = s.add(goalpost(), 0, 0, -6, 0.8), b = s.add(ball(), 0, 0, 0, 0.5), boot = s.add(cleat(), 0, -9, 0, 1.3);
    const bystander = rival(s); // Stands under the posts, and should not.
    s.at(1.2, () => { s.shake(0.4); s.burst(0, 0.5, 1.4, 40, 7); s.puff(0, 0.2, 1.2, 8, 0.8, TURF); });
    s.at(2.3, () => { s.shake(0.3); s.burst(1.6, 2.8, -4.8, 30, 6); });
    s.at(2.5, () => s.confetti(130, 0, 0, -2));
    s.at(1.5, () => { post.visible = bystander.visible = true; });
    post.visible = bystander.visible = false;
    return (t) => {
      const first = t < 1.5;
      k.visible = holder.visible = first || t > 2.6;
      if (first) {
        // A run-up with far too many steps in it.
        place(holder, 0.75, 0.9, -PI / 2); holder.stand(); holder.core.position.y = 0.62; holder.leg(-1, 1.5, 2.1); holder.leg(1, 0.2, 1.7); holder.chest.rotation.x = 0.5; holder.arm(-1, 1.1, 0.1, 0.1); holder.arm(1, 1.1, 0.1, 0.1);
        if (t < 1.1) { place(k, sin(t * 11) * 1.1 * (1 - span(t, 0.8, 1.1)) - 0.25, mix(-5, 0.7, t / 1.1), 0); k.run(t * 34, 0.7); k.arm(-1, 0.4, 1.3, 0.3); k.arm(1, 0.4, 1.3, 0.3); } else { const n = span(t, 1.1, 1.3); place(k, -0.25, 0.7, 0, 0.7 * sin(span(t, 1.15, 1.5) * PI)); k.stand(); k.leg(1, mix(-1.2, 2.3, n), 0.1); k.arm(-1, 0.6, 1.5, 0); k.arm(1, 0.6, 1.5, 0); k.fall(-0.5 * n); k.gape(1); }
        if (t < 1.2) { b.visible = true; b.position.set(0, 0.52, 1.3); b.rotation.set(PI / 2, 0, 0); } else toss(b, t, 1.2, 1.5, [0, 0.6, 1.4], [0.4, 5.5, 9], 0.5, 1);
        if (t > 1.22) { boot.position.set(0.3, 1 + (t - 1.22) * 17, 1.4 + (t - 1.22) * 14); boot.rotation.set(t * 17, 0, t * 9); }
      } else {
        toss(b, t, 1.5, 2.4, [-0.5, 4, 9], [0.5, 5.4, -7.5], 1.6, 1.3);
        place(bystander, 1.6, -5, 0); bystander.stand(); bystander.stare(0, 0.06); bystander.arm(1, 0, 0.7, 1.9); bystander.arm(-1, 0, 0.7, 1.9);
        const n = span(t, 1.55, 2.3); if (n < 1) { boot.position.set(mix(1, 1.6, n), mix(3, 2.7, n) + sin(n * PI) * 3.4, mix(9, -4.7, n)); boot.rotation.set(t * 17, 0, t * 9); } else { boot.position.set(1.6, 2.72, -4.95); boot.rotation.set(0, 0.6, 0); bystander.dizzy(t, true); bystander.core.rotation.z = sin(t * 8) * 0.12; bystander.arm(1, 0.2, 0.4); bystander.arm(-1, 0.2, 0.4); if (t > 3.2) { const q = bounce(span(t, 3.2, 3.8)); bystander.fall(-q); boot.position.y = 2.72 - q * 2.5; } }
        if (t > 2.6) { k.position.set(-1.7, 0, 0.5 + 6 * (1 - fast(span(t, 2.6, 3)))); party(k, t, 2.6, 2); holder.position.set(-4, 0, 0.2); party(holder, t, 2.6, 0); }
      }
      s.view(t, [[0, -1.6, 1.5, 8, -0.2, 1.6, 0], [1.499, -1.2, 1.2, 7, -0.1, 2, 0], [1.5, 0, 2.4, 9, 0, 3.6, -6], [2.4, 0, 2.4, 8, 0, 3.6, -6], [3, 0, 2.6, 9, 0, 3, -3], [5.6, 1.4, 2.6, 9, 0, 3, -3]]);
    };
  },
};

const teeter: Film = {
  name: 'Blow on it', hit: 3.1, length: 6.2, intro: 'rise',
  build(s) {
    patch(s, 7.5, 7.5, -2.5);
    s.add(goalpost(), 0, 0, -5, 0.8);
    const k = hero(s, { number: 6, size: 'slim' }), pal = hero(s, { size: 'big' }), b = s.add(ball(), 0, 0, 0, 0.55);
    const ref = official(s, 3.6, -2.4, 11), bar = 2.72;
    s.at(0.75, () => { s.shake(0.3); s.puff(-3.4, 0.2, 2.2, 8, 0.8, TURF); });
    s.at(1.25, () => { s.burst(-2.4, 5, -5, 26, 6, ['#ffd21f', '#ffffff']); s.shake(0.3); });
    s.at(1.6, () => { s.burst(2.4, 5.6, -5, 26, 6, ['#ffd21f', '#ffffff']); s.shake(0.3); });
    s.at(3.1, () => s.confetti(140, 0, 0, -1));
    let air = 0;
    return (t, dt) => {
      // Left post, right post, crossbar, and there it stays.
      const low = bar + 0.32;
      if (t < 0.75) { b.visible = true; b.position.set(-3.1, 0.5, 2.4); b.rotation.set(PI / 2, 0, 0); } else if (!(toss(b, t, 0.75, 1.25, [-3.1, 0.6, 2.4], [-2.4, 5, -4.9], 1, 1) || toss(b, t, 1.25, 1.6, [-2.4, 5, -4.9], [2.4, 5.6, -4.9], 0.4, 1) || toss(b, t, 1.6, 2, [2.4, 5.6, -4.9], [0.3, low, -5], 0.5, 1))) {
        b.visible = t < 3.15; const tip = slow(span(t, 2.8, 3.15)); b.position.set(0.3 + sin(t * 6) * 0.12, low - tip * 1.6, -5 - tip * 0.8); b.rotation.set(tip * 3 + sin(t * 9) * 0.35, PI / 2, 0);
      }
      if (t < 0.75) { place(k, -3.35, mix(6.5, 3.1, t / 0.75), PI); k.run(t * 32, 0.8); } else if (t < 1.4) { place(k, -3.35, 3, PI + (t - 0.75) * 22, 0.1); k.stand(); k.leg(1, 1.5, 0); k.arm(-1, 0, 1.5, 0); k.arm(1, 0, 1.5, 0); k.gape(1); } else if (t < 2.95) { place(k, -3.35, 3, 2.4); k.stand(); k.fall(-0.96 * fast(span(t, 1.4, 1.7))); k.leg(1, 0.5, 0.9); k.dizzy(t, true); } else { k.position.set(-3, 0, 2); party(k, t, 2.95, 3); }
      // The big man walks up, takes a breath, and helps a little.
      const w = span(t, 1.5, 2.3);
      if (t < 1.5) { place(pal, 3.2, 1.2, PI + 0.4); pal.stand(); pal.head.rotation.x = -0.5; pal.gape(0.6); } else if (w < 1) { place(pal, mix(3.2, 0.3, w), mix(1.2, -3.9, w), PI + 0.5); pal.run(t * 21, 0.8); } else if (t < 2.95) { place(pal, 0.3, -3.9, PI); pal.stand(); pal.head.rotation.x = -0.6; const breath = smooth(span(t, 2.3, 2.6)) * (1 - span(t, 2.62, 2.9)); pal.chest.scale.setScalar(1 + breath * 0.28); if (t > 2.6 && (air += dt) > 0.03) { air = 0; s.puff(0.3, 2.9, -4.5, 2, 0.35, '#ffffff', [0, 0.6, -4]); } } else { pal.chest.scale.setScalar(1); pal.position.set(0.3, 0, -2.4); party(pal, t, 2.95, 1); }
      ref(t, 3.3);
      s.view(t, [[0, -2, 2, 10, -1.8, 1.8, 2], [0.8, -1, 2, 10, -1, 2.6, 0], [1.3, 0, 2.2, 8, 0, 4, -5], [2, 2.6, 1.7, 3.6, 0.3, 2.9, -5], [2.9, 3, 1.7, 2.6, 0.3, 2.7, -5], [3.6, 0, 2.6, 9, 0, 3, -2], [6.2, -1.2, 2.6, 9, 0, 3, -2]]);
    };
  },
};

const pulled: Film = {
  name: 'Never trust the holder', hit: 2.1, length: 5.2, intro: 'drop',
  build(s) {
    patch(s);
    const d = s.dir, k = rival(s, { number: 2, size: 'slim' }), holder = hero(s), b = s.add(ball(), 0, 0, 0, 0.5);
    s.at(1.95, () => { s.shake(0.8); s.puff(1.6 * d, 0.2, 0.4, 22, 1.3, TURF); });
    s.at(2.1, () => s.confetti(110));
    return (t) => {
      const pull = smooth(span(t, 0.85, 0.98));
      // A run, a mighty swing, and nothing there.
      if (t < 0.95) { place(k, mix(-9, -0.5, t / 0.95) * d, 0.2, PI / 2 * d); k.run(t * 32); } else if (t < 1.95) { const n = span(t, 0.95, 1.95); place(k, mix(-0.5, 1.6, n) * d, 0.2, PI / 2 * d, sin(n * PI) * 3.4); k.flail(t); k.leg(1, 2.2, 0); k.core.rotation.x = -n * (PI * 2 + 1.5); k.core.position.y = 1 - span(n, 0.8, 1) * 0.5; } else { place(k, 1.6 * d, 0.2, PI / 2 * d); k.stand(); k.fall(-1); k.dizzy(t, true); k.arm(-1, 0.3, 1.3); k.arm(1, 0.3, 1.3); k.leg(1, 1.1 + sin(t * 5) * 0.1, 0.2); }
      if (t < 2.4) { place(holder, 0.35 * d, -0.9, 0.15); holder.stand(); holder.core.position.y = 0.62; holder.leg(-1, 1.5, 2.1); holder.leg(1, 0.2, 1.7); holder.chest.rotation.x = 0.45 - pull * 0.5; holder.arm(1, mix(1, 2.7, pull), 0.1, 0.1); holder.arm(-1, 0.6, 0.3, 1.4); holder.gape(pull); holder.has(pull > 0.5); if (t > 1.9) { holder.core.position.y = 0.62 + hop(t, 22, 0.06); } } else { holder.position.set(-1.3 * d, 0, 0.4); party(holder, t, 2.4, 0); }
      b.visible = pull <= 0.5; b.position.set(0.3 * d, 0.5, 0.2); b.rotation.set(PI / 2, 0, 0);
      s.view(t, [[0, -1.6 * d, 1.9, 9, -1.5 * d, 1.6, 0], [0.9, 0, 1.6, 8, 0.2 * d, 1.6, 0], [1.4, 0.6 * d, 1.6, 9.5, 0.5 * d, 2.9, 0], [2, 0.5 * d, 1.8, 9.5, 0.3 * d, 2, 0], [2.8, 0, 2.4, 10, 0, 2.6, 0], [5.2, 1.2 * d, 2.4, 10, 0, 2.6, 0]]);
    };
  },
};

const wall: Film = {
  name: 'Stopped by the belly', hit: 1.8, length: 5, intro: 'zoom',
  build(s) {
    patch(s);
    const d = s.dir, k = rival(s, { number: 8, size: 'slim' }), big = hero(s, { number: 77, size: 'big' }), b = s.add(ball(), 0, 0, 0, 0.5);
    s.at(0.75, () => s.puff(-3 * d, 0.2, 0.3, 7, 0.8, TURF));
    s.at(1.05, () => { s.shake(0.5); s.burst(1.4 * d, 2, 0.6, 40, 7); });
    s.at(1.45, () => { s.shake(0.7); s.burst(-3.1 * d, 2.5, 0.4, 60, 8); s.fling(k, [-6 * d, 10, -2], [0, 0, 11 * d], -0.5, k.core); });
    s.at(1.8, () => s.confetti(120));
    return (t) => {
      if (t < 0.7) { place(k, mix(-8, -3.3, t / 0.7) * d, 0.2, PI / 2 * d); k.run(t * 32); } else if (t < 1.45) { place(k, -3.3 * d, 0.2, PI / 2 * d); k.stand(); k.leg(1, 1.9 * (1 - span(t, 1, 1.3)), 0); k.arm(-1, 0.4, 1.4, 0); k.arm(1, 0.4, 1.4, 0); k.gape(span(t, 1.05, 1.3)); } else { k.flail(Math.min(t, 2.6)); k.dizzy(t, t > 2); }
      if (t < 0.75) { b.visible = true; b.position.set(-2.7 * d, 0.5, 0.4); b.rotation.set(PI / 2, 0, 0); } else toss(b, t, 0.75, 1.05, [-2.7 * d, 0.6, 0.4], [1 * d, 1.9, 0.4], 0.3) || toss(b, t, 1.05, 1.45, [1 * d, 1.9, 0.4], [-3 * d, 2.5, 0.4], 0.5, 1) || toss(b, t, 1.45, 2.3, [-3 * d, 2.6, 0.4], [0.6 * d, 1.8, 0.7], 3, 1);
      const j = t - 1.05, wob = j > 0 ? sin(j * 34) * Math.exp(-j * 4.5) * 0.4 : 0;
      if (t < 2.3) { place(big, 1.6 * d, 0.2, -PI / 2 * d + 0.35 * d); big.stand(); big.chest.scale.set(1 + wob * 0.5, 1 - wob * 0.4, 1 + wob); big.arm(-1, 2.6 + sin(t * 12) * 0.2, 0.6); big.arm(1, 2.6 - sin(t * 12) * 0.2, 0.6); big.position.y = t < 0.95 ? hop(t, 9, 0.35) : 0; big.gape(j > 0 ? 1 : 0.4); big.stare(0, j > 0 ? -0.07 : 0); } else { big.chest.scale.setScalar(1); big.position.set(0.6 * d, 0, 0.3); party(big, t, 2.3, 1); }
      big.has(t >= 2.3);
      s.view(t, [[0, -1.5 * d, 2, 10, -1.6 * d, 1.8, 0], [1, 0.5 * d, 1.7, 8, 0.4 * d, 2, 0], [1.5, -1 * d, 1.9, 10, -1 * d, 2.2, 0], [2.4, 0, 2.4, 10, 0, 2.6, 0], [5, 1.5 * d, 2.4, 10, 0.2 * d, 2.6, 0]]);
    };
  },
};

// Long gains

const pogo: Film = {
  name: 'Going up', hit: 2.1, length: 5.2, intro: 'rise',
  build(s) {
    patch(s);
    const d = s.dir, wr = hero(s, { number: 17 }), db = [rival(s), rival(s, { size: 'big' })], b = s.add(ball(), 0, 0, 0, 0.5);
    for (const at of [0.35, 0.75, 1.15]) s.at(at, () => s.puff(0, 0.15, 0.4, 8, 0.8, TURF));
    s.at(1.55, () => s.burst(0, 6.4, 0.4, 40, 7));
    s.at(2.05, () => { s.shake(0.8); s.puff(0, 0.3, 0.4, 20, 1.3, TURF); });
    s.at(2.1, () => s.confetti(130));
    return (t) => {
      // Every hop higher, until he meets it in the clouds.
      const [y] = t < 0.35 ? [0] : t < 0.75 ? [sin(span(t, 0.35, 0.75) * PI) * 0.7] : t < 1.15 ? [sin(span(t, 0.75, 1.15) * PI) * 1.6] : [sin(span(t, 1.15, 2.05) * PI) * 4];
      if (t < 2.05) { place(wr, 0, 0.4, 0, y); wr.stand(); wr.arm(-1, 2.9, 0.15, 0); wr.arm(1, 2.9, 0.15, 0); const c = y! < 0.25 ? 0.6 : 0; for (const n of [-1, 1] as const) wr.leg(n, t > 1.15 && t < 1.8 ? 0.4 + sin(t * 26 + n * 1.57) * 0.7 : c, c * 1.8 + (t > 1.15 ? 0.6 : 0)); wr.core.position.y = 1 - c * 0.35; wr.gape(0.8); wr.stare(0, 0.06); } else { wr.position.set(0, 0.5, 0.4); party(wr, t, 2.05, 4); wr.position.y = 0.55; }
      wr.has(t >= 1.55);
      toss(b, t, 0.3, 1.55, [-9 * d, 4, 1], [0.2, 6.8, 0.5], 2);
      // The other two arrive just in time to be landed on.
      db.forEach((p, i) => { const side = i ? 1 : -1, n = span(t, 0.7, 1.35), sq = span(t, 2, 2.08); place(p, side * mix(7, 0.55, n), 0.1 + i * 0.4, -side * PI / 2, 0); if (n < 1) { p.run(t * 25 + i); } else { p.stand(); p.head.rotation.x = -0.8; p.arm(-1, 2.7, 0.2); p.arm(1, 2.7, 0.2); p.gape(1); } if (sq > 0) { p.stand(); p.fall(1); p.rotation.y = i ? 0.6 : -0.6; p.position.set(side * 0.7, 0, 0.3); p.arm(-1, 2.5, 0.5); p.arm(1, 2.5, 0.5); p.dizzy(t, true); p.leg(1, 0, 0.6 + sin(t * 9 + i) * 0.4); } });
      s.view(t, [[0, 0, 1.6, 9, 0, 2, 0], [0.8, 0, 1.4, 10, 0, 2.8, 0], [1.55, 0, 1.4, 11.5, 0, 4.4, 0], [2.05, 0, 1.8, 10.5, 0, 2.6, 0], [5.2, -1.6 * d, 2.4, 10.5, 0, 2.7, 0]]);
    };
  },
};

const stretch: Film = {
  name: 'One hand, eyes closed', hit: 1.9, length: 5, intro: 'spin',
  build(s) {
    patch(s, 10);
    const d = s.dir, wr = hero(s, { number: 13, size: 'slim' }), db = rival(s), b = s.add(ball(), 0, 0, 0, 0.5);
    s.at(1.2, () => s.burst(1.2 * d, 2.6, 0.8, 40, 6));
    s.at(1.55, () => { s.shake(0.6); s.puff(3 * d, 0.2, 0.6, 16, 1.1, TURF); });
    s.at(1.9, () => s.confetti(130));
    let trail = 0;
    return (t, dt) => {
      toss(b, t, 0.1, 1.2, [-9 * d, 2.5, 2], [1.6 * d, 2.4, 0.8], 2.6);
      const k = span(t, 0.75, 1.55), slide = span(t, 1.55, 2.3);
      if (t < 0.75) { place(wr, mix(-6, -1.6, t / 0.75) * d, 0.6, PI / 2 * d); wr.run(t * 28); wr.head.rotation.y = -0.8 * d; } else if (t < 1.55) { place(wr, mix(-1.6, 2.8, k) * d, 0.6, PI / 2 * d, sin(k * PI) * 1.4); wr.stand(); wr.fall(0.95); wr.arm(1, 2.9, 0.05, 0); wr.arm(-1, 0.3, 1, 0.5); wr.leg(-1, -0.2, 0.3); wr.leg(1, 0.2, 0.7); wr.gape(1); } else if (t < 2.3) {
        // Slides on the face mask, plowing up the field.
        place(wr, mix(2.8, 4.8, fast(slide)) * d, 0.6, PI / 2 * d); wr.stand(); wr.fall(1.05); wr.arm(1, 2.9, 0.05, 0); wr.arm(-1, 0.3, 0.9); wr.leg(-1, 0, 1.4 * slide); wr.leg(1, 0, 1.1 * slide); if ((trail += dt) > 0.04 && slide < 0.7) { trail = 0; s.puff(wr.position.x + 1.5 * d, 0.2, 0.6, 3, 0.6, TURF); }
      } else { wr.position.set(3.2 * d, 0, 0.8); party(wr, t, 2.3, 3); }
      wr.has(t >= 1.2);
      if (t < 1) { place(db, mix(-7.6, -2.2, t) * d, -0.2, PI / 2 * d); db.run(t * 27 + 1); } else { const f = span(t, 1, 1.5); place(db, mix(-2.2, 0.2, f) * d, -0.2, PI / 2 * d, sin(f * PI) * 0.5); db.stand(); db.fall(f); db.arm(-1, 2.8, 0.1); db.arm(1, 2.8, 0.1); if (t > 2.4) db.arm(1, 1.8 + abs(sin(t * 9)) * 0.9, 0.2); } // Pounds the ground.
      s.view(t, [[0, -2.5 * d, 2, 9.5, -2.2 * d, 2, 0], [1.2, 1 * d, 1.6, 8, 1 * d, 2, 0], [1.8, 2.8 * d, 1.6, 8.5, 2.8 * d, 1.7, 0], [2.5, 1.8 * d, 2.4, 10.5, 1.9 * d, 2.6, 0], [5, 0.6 * d, 2.4, 10.5, 1.6 * d, 2.6, 0]]);
    };
  },
};

const ankles: Film = {
  name: 'Ankle breaker', hit: 2, length: 5, intro: 'gather',
  build(s) {
    patch(s, 10);
    const d = s.dir, rb = hero(s, { number: 26 }), men = [0, 1, 2].map((i) => rival(s, { size: i === 1 ? 'big' : 'normal' }));
    men.forEach((_, i) => s.at(0.55 + i * 0.42, () => { s.puff((-3 + i * 2.6) * d, 0.2, 0, 8, 0.9, TURF); s.shake(0.2); }));
    s.at(2, () => s.confetti(130));
    return (t) => {
      const x = mix(-8, 2.9, span(t, 0, 1.85));
      if (t < 1.85) { place(rb, x * d, 1.1 + sin(t * 15) * 0.75, PI / 2 * d + cos(t * 15) * 0.7); rb.run(t * 36); rb.arm(1, 0.7, 0.1, 1.9); rb.core.rotation.z = cos(t * 15) * 0.28; rb.gape(0.4); } else { rb.position.set(2.9 * d, 0, 1.3); party(rb, t, 1.85, 0); }
      rb.has(true);
      // Each leans one way, then the other, and then the legs give up.
      men.forEach((m, i) => { const at = 0.55 + i * 0.42, k = span(t, at, at + 0.4), lean = sin(t * 15) * (1 - k); place(m, (-3 + i * 2.6) * d, 0, k < 1 ? -PI / 2 * d : -PI / 2 * d + 1.1 * d); m.stand(); if (k <= 0) { m.core.position.y = 0.86; m.leg(-1, 0.6, 1); m.leg(1, 0.6, 1); m.arm(-1, 1.2, 0.8, 0.3); m.arm(1, 1.2, 0.8, 0.3); m.core.rotation.z = lean * 0.4; m.core.position.x = -lean * 0.3; } else { m.leg(-1, k * 1.2, k * 0.4, k * 1.1); m.leg(1, k * 1.1, k * 0.9, k * 1.2); m.core.position.y = mix(1, 0.32, bounce(k)); m.chest.rotation.y = k * 2 * (i % 2 ? 1 : -1); m.arm(-1, 0.6, 1.2); m.arm(1, 0.6, 1.2); m.dizzy(t, true); m.gape(1); } });
      s.view(t, [[0, -4 * d, 1.9, 9, -3.8 * d, 1.8, 0], [1.6, 0.8 * d, 1.9, 9.5, 0.6 * d, 1.8, 0], [2.3, 1 * d, 2.4, 10.5, 1 * d, 2.6, 0], [5, 0, 2.4, 10.5, 0.9 * d, 2.6, 0]]);
    };
  },
};

const hurdles: Film = {
  name: 'Hurdles', hit: 2, length: 5, intro: 'roll',
  build(s) {
    patch(s, 10);
    const d = s.dir, rb = hero(s, { number: 34, size: 'big' }), low = [-3.4, -0.4, 2.4].map(() => rival(s));
    const at = [0.5, 0.95, 1.4], spots = [-3.4, -0.4, 2.4];
    s.at(1.42, () => { s.shake(0.8); s.burst(2.4 * d, 1.2, 0.6, 50, 7); s.puff(3 * d, 0.3, 0.6, 18, 1.3, TURF); });
    s.at(2, () => s.confetti(130));
    return (t) => {
      // Over the first, over the second, and the third is a hurdle that gets up too soon.
      const x = mix(-8, 3.4, span(t, 0, 1.75)), leap = Math.max(...at.slice(0, 2).map((a) => sin(span(t, a - 0.02, a + 0.36) * PI)));
      if (t < 1.42) { place(rb, x * d, 0.6, PI / 2 * d, leap * 1.7); rb.run(t * 24, 0.9); rb.arm(1, 0.7, 0.1, 1.9); if (leap > 0.05) { rb.leg(-1, 1.6, 0.1); rb.leg(1, -1.1, 0.8); rb.arm(-1, 2.8, 0.5, 0); rb.gape(1); } } else if (t < 2.1) { const k = span(t, 1.42, 1.85); place(rb, mix(1.3, 4, k) * d, 0.6, PI / 2 * d, sin(k * PI) * 1.4); rb.stand(); rb.core.rotation.x = k * (PI * 2 + 0.2); rb.leg(-1, 1.2 * (1 - k), 1.2 * (1 - k)); rb.leg(1, 1.2 * (1 - k), 1.2 * (1 - k)); rb.gape(1); } else { rb.position.set(3 * d, 0, 1.2); party(rb, t, 2.1, 4); }
      rb.has(true);
      low.forEach((m, i) => { const go = at[i]! - 0.3, k = span(t, go, go + 0.4); place(m, spots[i]! * d, 0.6 - i * 0.01, -PI / 2 * d, sin(k * PI) * 0.5); m.stand(); if (k < 1 && k > 0) m.flail(t); if (k === 0) { m.run(t * 20 + i, 0.7); m.arm(-1, 1.6, 0.2); m.arm(1, 1.6, 0.2); } m.arm(-1, 2.7, 0.2); m.arm(1, 2.7, 0.2); m.fall(k); if (i === 2 && t > 1.2 && t < 1.42) { m.fall(1 - span(t, 1.2, 1.42) * 0.5); } if (t > 1.9) m.dizzy(t, true); });
      s.view(t, [[0, -4 * d, 1.9, 9.5, -3.8 * d, 2, 0], [1.4, 1.4 * d, 1.9, 9.5, 1.2 * d, 2, 0], [2.3, 1.2 * d, 2.4, 10.5, 1.2 * d, 2.6, 0], [5, 0, 2.4, 10.5, 1 * d, 2.6, 0]]);
    };
  },
};

export const INTERCEPTION = [thief, helmets, wrongWay];
export const FUMBLE = [soap, scoop];
export const SACK = [flop, stampede];
export const FIELD_GOAL = [shoe, teeter];
export const MISSED = [pulled];
export const BLOCKED = [wall];
export const BIG_CATCH = [pogo, stretch];
export const BIG_RUN = [ankles, hurdles];
