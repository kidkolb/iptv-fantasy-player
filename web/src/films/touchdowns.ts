// Films for touchdowns, by the way they were scored. The goal line is at z = 0, the end zone behind it.
import { hero, hop, official, party, place, rival, toss } from './action.ts';
import { ball, box, boxers, goalpost, group, orb, paint, rod, turned } from './props.ts';
import { fast, mix, rand, slow, smooth, span } from './ease.ts';
import type { Film, Stage } from './stage.ts';

const { PI, sin, cos, abs } = Math;
const TURF = '#7ccf86';

function home(s: Stage, sky?: string[]) {
  s.stadium(sky);
  s.add(goalpost(), 0, 0, -11);
}

// Passing

const wobbler: Film = {
  name: 'The wobbly bomb', full: true, hit: 3.15, length: 7.4, intro: 'drop',
  build(s) {
    home(s);
    const qb = hero(s, { number: 12, size: 'slim' }), wr = hero(s, { number: 88 }), db = rival(s);
    const b = s.add(ball(), 0, 0, 0, 0.5);
    const ref = official(s, 3.4, -4.6, 13);
    s.at(1.55, () => { s.puff(-0.3, 0.2, 11, 10, 0.9, TURF); s.shake(0.25); });
    s.at(2.45, () => { s.burst(0, 2.7, -3.6, 30, 6); s.shake(0.2); });
    s.at(3.15, () => s.confetti(280, 0, 0, -3));
    s.fireworks(3.7, 7);
    return (t) => {
      // He winds up like a windmill, lets go, and goes with it.
      place(qb, 0, 12, PI);
      qb.stand();
      if (t < 1.25) {
        const wind = slow(span(t, 0.1, 1.25));
        qb.arm(1, 2 + wind * PI * 6, 0.2, 0.1); qb.arm(-1, 1.5, 0.3, 0); qb.leg(-1, 0.5 * span(t, 0.8, 1.2), 0.4);
        qb.chest.rotation.y = sin(wind * PI * 6) * 0.4; qb.core.rotation.z = sin(t * 18) * 0.1 * wind; qb.gape(wind); qb.has(true);
      } else { qb.has(false); const k = slow(span(t, 1.25, 1.55)); qb.arm(1, 1, 0, 0); qb.arm(-1, 2.6, 0.5); qb.leg(1, -1.3 * k, 0.6); qb.fall(k); }
      const flying = toss(b, t, 1.25, 2.45, [0, 2.6, 11], [0, 2.75, -3.7], 5, 0.55) || toss(b, t, 2.45, 3, [0, 2.75, -3.6], [0, 2, -3.2], 2.4, 1.2);
      // He runs in circles under it, and it finds his helmet first.
      wr.has(!flying && t >= 3);
      if (t < 2.45) { const a = t * 8; place(wr, sin(a) * 1.5 * (1 - span(t, 2, 2.4)), -4 + cos(a) * 0.7, t > 2.2 ? 0 : a + PI / 2); wr.run(t * 24); wr.arm(-1, 2.4 + sin(t * 20) * 0.4, 0.4); wr.arm(1, 2.4 - sin(t * 20) * 0.4, 0.4); wr.head.rotation.x = -0.5; wr.stare(0, 0.06); } else if (t < 3) {
        wr.stand(); wr.dizzy(t, true); wr.core.rotation.z = sin(t * 14) * 0.2; wr.head.rotation.z = sin(t * 17) * 0.4; wr.arm(-1, 1.3, 0.2, 0.4); wr.arm(1, 1.3, 0.2, 0.4); wr.rotation.y = 0;
      } else party(wr, t, 3, 0);
      place(db, -2.6 - span(t, 2.3, 2.6) * 0.5, -4.4, 0.8);
      if (t < 2.3) { db.run(t * 24); db.arm(1, 2.6, 0.3); db.position.x += sin(t * 7) * 0.8; } else { db.stand(); db.arm(1, 2.8, 0.3); db.fall(fast(span(t, 2.3, 2.7))); db.gape(1); }
      ref(t, 3.4);
      s.view(t, [[0, 1.6, 1.7, 6.5, 0, 1.7, 12], [1.2, 1, 1.5, 7.2, 0, 1.8, 12], [1.6, 0.8, 2, 8, 0, 2.6, 11], [1.601, 0, 2.2, 6, 0, 3.4, -4], [2.4, 0, 2, 4, 0, 2.8, -4], [3.2, 0, 2.4, 5.5, 0, 2.9, -4], [7.4, -2.5, 2.4, 5.5, 0.4, 2.9, -4]]);
    };
  },
};

const pocket: Film = {
  name: 'Conga line pocket', full: true, hit: 3.2, length: 7.4, intro: 'gather',
  build(s) {
    home(s, ['#142a5e', '#e08a55']);
    const qb = hero(s, { number: 7, size: 'slim' }), chase = [0, 1, 2, 3].map((i) => rival(s, { size: i % 2 ? 'big' : 'normal' }));
    const big = hero(s, { number: 74, size: 'big' });
    const b = s.add(ball(), 0, 0, 0, 0.5);
    s.at(1.75, () => { s.shake(0.6); s.puff(0, 0.6, 9, 24, 1.5, '#f1f3ff'); s.burst(0, 1.5, 9, 60, 8); });
    s.at(2.7, () => { s.shake(0.3); s.burst(0, 1.6, -3, 30, 5); });
    s.at(3.2, () => { s.confetti(280, 0, 0, -3); s.shake(0.5); });
    s.fireworks(3.8, 7);
    return (t) => {
      // Round and round, until the whole line runs into itself.
      const at = (n: number) => { const a = t * 7.5 - n * 0.75; return [sin(a) * 2.7, 9 + cos(a) * 1.6, a + PI / 2] as const; };
      if (t < 1.75) {
        const [x, z, f] = at(0); place(qb, x, z, f); qb.run(t * 30); qb.arm(1, 2.2, 0.4, 1.2); qb.gape(1); qb.has(true);
        chase.forEach((c, i) => { const [cx, cz, cf] = at(i + 1); place(c, cx, cz, cf); c.run(t * 28 + i * 2); c.arm(-1, 1.5, 0.1, 0); c.arm(1, 1.5, 0.1, 0); });
      } else {
        qb.has(false);
        place(qb, 3.2, 8.4, PI + 0.4); qb.stand(); qb.arm(1, 1.2, 0, 0); qb.leg(1, -0.6, 0.6); qb.core.rotation.x = 0.35;
        chase.forEach((c, i) => { place(c, (i - 1.5) * 0.55, 9 + (i % 2) * 0.6, i * 1.7, 0.15 + i * 0.42 - 0.2); c.flail(t + i); c.fall(1); c.core.rotation.z = i * 0.4; c.dizzy(t, true); });
      }
      toss(b, t, 1.85, 2.7, [3.2, 2.5, 8], [0, 1.5, -2.6], 2.6, 0.15) || toss(b, t, 2.7, 3.15, [0, 1.5, -2.5], [0.4, 1.7, -2.6], 1.7, 0.9);
      big.has(t >= 3.15);
      if (t < 3.15) { place(big, 0, -3.4, 0); big.stand(); big.arm(-1, 1.5 + sin(t * 12) * 0.2, 0.7); big.arm(1, 1.5 - sin(t * 12) * 0.2, 0.7); const jelly = t > 2.7 ? sin((t - 2.7) * 40) * Math.exp(-(t - 2.7) * 5) * 0.3 : 0; big.chest.scale.set(1 + jelly, 1 - jelly * 0.4, 1 + jelly); big.gape(t > 2.7 ? 1 : 0.2); big.stare(0, t > 2.7 && t < 3 ? 0.06 : 0); } else { big.chest.scale.setScalar(1); party(big, t, 3.15, 1); }
      s.view(t, [[0, 0, 2.2, 1, 0, 1.6, 9], [1.7, 1, 2, 1.8, 0, 1.6, 9], [2, 1.5, 2, 2.6, 1, 2, 9], [2.001, 0, 1.8, 4, 0, 2.2, -3.4], [3.2, 0, 2.3, 5, 0, 2.8, -3.4], [7.4, 2.5, 2.4, 5.2, 0, 2.8, -3.4]]);
    };
  },
};

const ricochet: Film = {
  name: 'He meant to do that', full: true, hit: 3.3, length: 7.4, intro: 'zoom',
  build(s) {
    home(s, ['#0b1030', '#37307c']);
    const qb = hero(s, { number: 15 }), wr = hero(s, { number: 19, size: 'slim' }), bystander = rival(s);
    const peel = s.add(group(...[0, 1, 2, 3].map((i) => turned(orb(0.13, paint('#ffd92e'), 0, 0.05, 0.22, 0.7, 0.3, 2.1), 0, i * 1.57, 0))), 0.1, 0.05, 6.6);
    const b = s.add(ball(), 0, 0, 0, 0.5);
    s.at(0.95, () => s.fling(peel, [3, 8, -3]));
    s.at(1.35, () => { s.shake(0.5); s.puff(0, 0.2, 6, 14, 1.1, TURF); });
    s.at(1.95, () => { s.shake(0.4); s.burst(3, 7, -11, 50, 8, ['#ffd21f', '#ffffff']); });
    s.at(2.45, () => { s.shake(0.4); s.burst(-2.6, 2.6, -5, 40, 7); });
    s.at(3.3, () => s.confetti(280, 0, 0, -3));
    s.fireworks(3.9, 7);
    return (t) => {
      if (t < 0.95) { place(qb, 0, mix(11, 6.7, span(t, 0, 0.95)), PI); qb.run(t * 22); qb.arm(1, 2.8, 0.3, 0.9); qb.has(true); } else {
        // Feet up, back down, ball gone.
        qb.has(false); qb.flail(t); const k = span(t, 0.95, 1.35);
        place(qb, 0, 6.2, PI, sin(k * PI) * 1.5); qb.fall(-fast(k)); if (k >= 1) { qb.leg(-1, 1.2 + sin(t * 6) * 0.2, 0.6); qb.leg(1, 0.9, 0.9); qb.arm(1, 1.6, 0.2, 0); qb.dizzy(t, true); }
      }
      toss(b, t, 1.05, 1.95, [0, 2.5, 6], [3, 7, -10.9], 3, 1) || toss(b, t, 1.95, 2.45, [3, 7, -10.9], [-2.6, 2.75, -5], 1, 0.9) || toss(b, t, 2.45, 3.15, [-2.6, 2.75, -5], [0.45, 2.4, -3], 2.2, 0.9);
      place(bystander, -2.6, -5.2, 0.4); bystander.stand(); // A defender, minding his own business.
      if (t > 2.45) { bystander.fall(-fast(span(t, 2.6, 3))); bystander.dizzy(t, true); bystander.arm(1, 0.6, 1.2); bystander.arm(-1, 0.6, 1.2); } else { bystander.arm(-1, 0, 0.7, 1.9); bystander.arm(1, 0, 0.7, 1.9); bystander.head.rotation.y = sin(t * 3) * 0.7; }
      wr.has(t >= 3.15);
      if (t < 3.15) { place(wr, 0.4, -3.4, PI); wr.stand(); wr.arm(1, 2.4 + sin(t * 14) * 0.3, 0.7, 0.2); wr.arm(-1, 0, 0.7, 1.8); if (t > 2.5) { wr.rotation.y = PI * (1 - smooth(span(t, 2.6, 3))); wr.arm(1, 1.4, 0.1, 0.8); wr.arm(-1, 1.4, 0.1, 0.8); wr.gape(1); } } else party(wr, t, 3.15, 3);
      s.view(t, [[0, 1.6, 1.4, 1, 0, 1.6, 8], [1.35, 2, 1.3, 0.8, 0, 1.5, 6.4], [1.4, 2, 1.4, 1, 0.5, 2.4, 6], [1.401, -0.5, 1.8, 7, 1, 4.6, -10], [2, -0.6, 1.8, 6, 0.4, 4, -9], [2.5, -0.4, 2, 5, -0.6, 2.7, -4.5], [3.3, 0, 2.4, 5, 0, 2.9, -3.4], [7.4, 2.4, 2.4, 5.2, 0, 2.9, -3.4]]);
    };
  },
};

// Receiving

const juggler: Film = {
  name: 'The juggler', full: true, hit: 3, length: 7.2, intro: 'roll',
  build(s) {
    home(s, ['#241b57', '#f0915a']);
    const wr = hero(s, { number: 81 }), divers = [0, 1, 2, 3].map(() => rival(s));
    const b = s.add(ball(), 0, 0, 0, 0.5);
    divers.forEach((_, i) => s.at(0.62 + i * 0.4, () => { s.puff((i % 2 ? 1 : -1) * -0.8, 0.2, mix(17, 0, (0.62 + i * 0.4) / 2.2) - 0.8, 8, 0.9, TURF); s.shake(0.15); }));
    s.at(2.4, () => { s.shake(0.6); s.puff(0, 0.2, -1.5, 18, 1.2, TURF); });
    s.at(3, () => s.confetti(280, 0, 0, -2));
    s.fireworks(3.6, 7);
    const ref = official(s, -3.4, -3.6, -13);
    return (t) => {
      const z = mix(17, 0, span(t, 0, 2.1));
      const drop = span(t, 2.1, 2.4);
      if (t < 2.1) {
        // Runs with his back to where he is going, eyes on the ball.
        place(wr, sin(t * 5) * 0.6, z, PI); wr.run(t * 25);
        wr.arm(1, 1.7 + sin(t * 15) * 0.8, 0.3, 0.8); wr.arm(-1, 1.7 - sin(t * 15) * 0.8, 0.3, 0.8); wr.gape(1); wr.stare(sin(t * 15) * 0.05, 0.05); wr.head.rotation.y = 0;
        b.visible = true; b.position.set(wr.position.x + sin(t * 7.5) * 0.65, 2 + abs(sin(t * 7.5 + 0.8)) * 1.6, z - 0.9); b.rotation.set(t * 13, t * 9, 0);
      } else if (t < 2.95) {
        place(wr, 0, mix(0, -2.8, fast(span(t, 2.1, 2.8))), PI, sin(drop * PI) * 0.7); wr.flail(drop < 1 ? t : 2.4); wr.fall(drop);
        if (drop >= 1) { wr.leg(-1, -0.5, 1.6 + sin(t * 12) * 0.2); wr.leg(1, -0.4, 1.4); }
        // And it comes down on the softest part of him.
        toss(b, t, 2.1, 2.7, [0, 3, -0.8], [0, 0.98, -2.4], 3, 1.2) || (b.visible = true, b.position.set(0, 0.98 + hop(t, 15, 0.12), -2.6), b.rotation.set(0, 1.2, 0));
      } else { b.visible = false; wr.has(true); wr.position.z = -2.8; party(wr, t, 2.95, 4); }
      divers.forEach((d, i) => { const at = 0.35 + i * 0.4, side = i % 2 ? 1 : -1, k = span(t, at, at + 0.3), zz = mix(17, 0, (at + 0.15) / 2.1) - 0.6; place(d, mix(side * 3.2, -side * 1.1, k) - (k >= 1 ? side * fast(span(t, at + 0.3, at + 0.8)) * 1.2 : 0), zz, -side * PI / 2, sin(k * PI) * 0.9); if (k < 1) d.flail(t + i); d.arm(1, 2.9, 0.1, 0); d.arm(-1, 2.9, 0.1, 0); d.fall(Math.max(0.35, k)); if (k <= 0) { d.run(t * 20 + i); } });
      ref(t, 3.2);
      s.view(t, [[0, 0.8, 2.4, 10, 0, 1.8, 16], [0.01, 0.8, 2.4, 10, 0, 1.8, 16], [2.1, 1, 2, -6.5, 0, 1.6, 0], [2.5, 2.6, 2, -8.4, 0, 1.2, -2.5], [2.93, 2.4, 2, -8, 0, 1.4, -2.5], [2.931, 0, 2.2, 5.6, 0, 2.7, -3], [7.2, 2.6, 2.4, 5.6, -0.3, 2.8, -3]], (k) => k);
    };
  },
};

const ballet: Film = {
  name: 'Toe-tap ballet', full: true, hit: 3.2, length: 7.2, intro: 'spin',
  build(s) {
    home(s);
    const wr = hero(s, { number: 11, size: 'slim' }), db = rival(s), bystander = rival(s, { size: 'big' });
    const line = s.add(box(0.35, 0.02, 40, paint('#ffffff'), 3.6, 0.02, 0));
    line.castShadow = false;
    const cooler = s.add(group(rod(0.55, 1.3, paint('#ff7a1a'), 0, 1.35, 0), rod(0.58, 0.16, paint('#ffffff'), 0, 2.05, 0), box(1.7, 0.14, 1.1, paint('#c6cede'), 0, 0.68, 0), ...[-0.7, 0.7].map((x) => rod(0.05, 0.68, paint('#8a93b0'), x, 0.34, 0))), 6.4, 0, -4);
    const b = s.add(ball(), 0, 0, 0, 0.5);
    s.at(2.75, () => { s.shake(0.8); s.burst(6.2, 1.6, -4, 170, 9, ['#37b6ff', '#8fdcff', '#ffffff']); s.fling(cooler, [4, 7, 2], [2, 3, -6], 0.3); });
    s.at(3.2, () => s.confetti(280, 4.5, 0, -3));
    s.fireworks(3.8, 7, 4);
    const ref = official(s, 1.6, -4, -9);
    return (t) => {
      const jump = span(t, 0.75, 1.5);
      if (t < 0.75) { place(wr, mix(-6.5, -1.5, t / 0.75), -4, PI / 2); wr.run(t * 26); } else if (t < 1.5) {
        // Slow motion, arms like a swan.
        place(wr, mix(-1.5, 2.6, jump), -4, mix(PI / 2, 0.3, jump), sin(jump * PI) * 2.1); wr.stand(); wr.arm(-1, 2.9, 0.2, 0); wr.arm(1, 2.9, 0.2, 0); wr.leg(-1, 1.1, 0.1); wr.leg(1, -1.1, 0.2); wr.gape(0.9);
      } else if (t < 2.45) {
        // Tiptoes along the line, one twirl, nearly over, not over.
        const k = span(t, 1.5, 2.45);
        place(wr, 2.75 + sin(k * PI) * 0.25, -4, k * PI * 4, 0.12); wr.stand(); wr.core.rotation.z = -0.3 * sin(k * 9); wr.arm(-1, 0, 2.6, 0.5); wr.leg(-1, 0, 1.9, 0.5); wr.leg(1, 0, 0); wr.arm(1, 1.2, 0.2, 1.4); wr.gape(0.2);
      } else if (t < 2.75) { const k = span(t, 2.45, 2.75); place(wr, mix(2.8, 5.8, k), -4, PI / 2, sin(k * PI) * 0.6); wr.flail(t); wr.fall(k); } else if (t < 3.1) { place(wr, 5.8, -4, PI / 2); wr.fall(1); wr.leg(1, -0.4, 1.5); } else { place(wr, 4.6, -3, wr.rotation.y); party(wr, t, 3.1, 2); }
      wr.has(t >= 1.2);
      toss(b, t, 0.2, 1.2, [-9, 3, 5], [0.9, 4.6, -4], 3);
      place(db, mix(-8.5, 0.6, fast(span(t, 0, 1.6))), -4.8, PI / 2); if (t < 1.3) db.run(t * 24 + 1); else { db.stand(); db.fall(slow(span(t, 1.3, 1.6))); db.arm(-1, 2.8, 0.2, 0); db.arm(1, 2.8, 0.2, 0); }
      place(bystander, 7.4, -5.4, -0.9); bystander.stand(); if (t > 2.75) { bystander.arm(-1, 0.6, 1, 0.6); bystander.arm(1, 0.6, 1, 0.6); bystander.gape(1); bystander.head.rotation.z = sin(t * 9) * 0.1; } else { bystander.arm(1, 1.4, 0, 1.6); bystander.head.rotation.y = -0.5; }
      ref(t, 2.9);
      s.view(t, [[0, -4.5, 1.8, 4, -4.5, 1.8, -4], [0.75, -1, 1.2, 3.6, -1.2, 2, -4], [1.5, 1.8, 1.1, 2.8, 2, 2.2, -4], [2.4, 3, 1.4, 1.8, 3, 1.7, -4], [3.2, 4, 2.2, 5, 4, 2.6, -3.6], [7.2, 5.4, 2.4, 5.4, 4.2, 2.8, -3.6]]);
    };
  },
};

const ladder: Film = {
  name: 'Human ladder', full: true, hit: 3, length: 7.2, intro: 'rise',
  build(s) {
    home(s, ['#0f2350', '#6a4aa8']);
    const wr = hero(s, { number: 84 }), db = rival(s, { size: 'big' });
    const b = s.add(ball(), 0, 0, 0, 0.5);
    s.at(2.5, () => { s.shake(0.8); s.puff(0, 0.3, -3, 26, 1.5, TURF); });
    s.at(3, () => s.confetti(280, 0, 0, -2));
    s.fireworks(3.6, 7);
    const ref = official(s, 3.6, -3.8, 13);
    return (t) => {
      const tip = slow(span(t, 1.95, 2.5));
      place(db, 0, -3.4, 0.05); db.stand();
      if (t < 1.95) { db.arm(-1, 2.6 + sin(t * 16) * 0.3, 0.5); db.arm(1, 2.6 - sin(t * 16) * 0.3, 0.5); db.stare(0, 0.06); db.core.position.y = 1 - hop(t, 12, 0.08) - (t > 0.75 ? 0.14 : 0); for (const k of [-1, 1] as const) db.leg(k, 0.35, 0.65, 0.2); db.gape(t > 0.7 ? 1 : 0.2); db.core.rotation.z = t > 1 ? sin(t * 9) * 0.1 : 0; } else { db.flail(tip < 1 ? t : 2.5); db.fall(-tip); db.dizzy(t, tip >= 1); }
      // Up the back, onto the shoulders, and one more step onto the helmet.
      if (t < 0.6) { place(wr, 0.4, mix(-10, -4.6, t / 0.6), 0); wr.run(t * 26); } else if (t < 1.95) {
        const up = span(t, 0.6, 1.4) * 3, step = Math.floor(up) + smooth(up % 1);
        place(wr, sin(t * 9) * 0.12, mix(-4.6, -3.5, span(t, 0.6, 0.9)), 0, Math.min(3, step) * 1.03);
        wr.stand(); if (t < 1.4) { wr.leg(-1, 0.9 + sin(t * 24) * 0.8, 1.2); wr.leg(1, 0.9 - sin(t * 24) * 0.8, 1.2); }
        wr.core.rotation.z = sin(t * 11) * 0.16; wr.arm(-1, t > 1.3 ? 2.9 : 1.2, 0.4, 0); wr.arm(1, t > 1.3 ? 3 : 1.4, 0.1, 0); wr.gape(0.7);
      } else if (t < 2.5) { place(wr, 0, mix(-3.5, -2, tip), 0, mix(3.1, 0, tip)); wr.flail(t); wr.fall(-tip * 0.4); } else {
        // The big man stays down, so he makes a fine stage.
        place(wr, 0, -3.6, 0); party(wr, t, 2.5, 0); wr.position.y = 0.95 - hop(t, 9, 0.08);
      }
      wr.has(t >= 1.7);
      toss(b, t, 0.7, 1.7, [-6, 4, 9], [0.4, 5.9, -3.4], 3, 0.15);
      ref(t, 3.2);
      s.view(t, [[0, 3, 1.6, 4, 0, 1.9, -4], [0.8, 2, 1.4, 4.6, 0, 2.4, -3.6], [1.7, 0.6, 1.4, 6.5, 0, 3.8, -3.4], [2.5, 0, 1.8, 6, 0, 2.6, -3.4], [3.2, 0, 2.6, 6, 0, 3.3, -3.4], [7.2, -2.8, 2.6, 6, 0.4, 3.3, -3.4]]);
    };
  },
};

// Running

const dragger: Film = {
  name: 'Everybody hang on', full: true, hit: 2.9, length: 7.1, intro: 'drop',
  build(s) {
    home(s, ['#30205f', '#e8764f']);
    const rb = hero(s, { number: 44, size: 'big' }), riders = [0, 1, 2, 3, 4].map((i) => rival(s, { size: i % 2 ? 'slim' : 'normal' }));
    s.at(2.45, () => { s.shake(0.9); s.puff(0, 0.6, -2.6, 20, 1.4, '#f1f3ff'); riders.forEach((r, i) => { const a = i * 1.257 + 0.3; s.fling(r, [cos(a) * 8, 8 + i, sin(a) * 5 - 2], [rand(-7, 7), rand(-5, 5), rand(-7, 7)], -0.55, r.core); }); });
    for (let i = 0; i < 5; i++) s.at(0.2 + i * 0.42, () => { s.shake(0.22); s.puff(0, 0.15, mix(9, -2.5, (0.2 + i * 0.42) / 2.2), 7, 0.9, TURF); });
    s.at(2.9, () => s.confetti(280, 0, 0, -2));
    s.fireworks(3.5, 7);
    return (t) => {
      const k = span(t, 0, 2.2), z = mix(9, -2.6, k);
      if (t < 2.45) {
        place(rb, sin(t * 7) * 0.25, z, PI); rb.run(t * 7.5, 0.85); rb.has(true); rb.arm(1, 0.7, 0.1, 1.9); rb.arm(-1, 1.5, 0.1, 0.2); rb.chest.rotation.x = 0.5; rb.gape(0.9); rb.stare(0, -0.03);
        if (t > 2.2) { rb.stand(); rb.core.rotation.y = sin(t * 60) * 0.4; }
      } else { place(rb, 0, -2.6, rb.rotation.y); rb.core.rotation.y = 0; party(rb, t, 2.45, 4); }
      // One on each leg, one on the back, one on the arm, and one being towed.
      if (t < 2.45) riders.forEach((r, i) => {
        const [dx, dy, dz, face, lie] = ([[-0.65, 0, 1.3, PI, 1], [0.65, 0, 1.5, PI, 1], [0, 1.5, 0.85, PI, 0.25], [-1.35, 0.9, -0.5, PI / 2 + 0.6, 0.6], [0.1, 0, 3.2, PI, 1]] as const)[i]!;
        const joined = span(t, 0.1 + i * 0.22, 0.3 + i * 0.22);
        place(r, rb.position.x + dx * mix(4, 1, joined), z + dz + mix(3, 0, joined), face, dy * joined + hop(t + i, 8, 0.08));
        r.flail(t * 0.6 + i); r.fall(lie * joined); r.arm(-1, 2.9, 0.1, 0.2); r.arm(1, 2.9, 0.1, 0.2);
      });
      s.view(t, [[0, 2.4, 1.6, 1, 0, 1.5, 9], [2.2, 2.2, 1.5, -9.6, 0, 1.5, -2], [2.6, 0.6, 1.8, -11, 0, 2, -2.6], [2.85, 0.4, 1.8, -10.6, 0, 2.2, -2.6], [2.851, 0, 2.2, 6.2, 0, 2.8, -2.6], [7.1, 2.8, 2.4, 6, 0, 2.8, -2.6]], (n) => n);
    };
  },
};

const lawnDart: Film = {
  name: 'Lawn dart', full: true, hit: 2.8, length: 7, intro: 'gather',
  build(s) {
    home(s);
    const rb = hero(s, { number: 28 }), pile = [-1.8, -0.6, 0.6, 1.8].map((x) => { const r = rival(s, { size: 'big' }); r.position.x = x; return r; });
    const front = [-1.7, 0, 1.7].map((x) => { const r = hero(s, { size: 'big' }); r.position.x = x; return r; });
    s.at(1.95, () => { s.shake(0.9); s.puff(0, 0.2, -3.2, 26, 1.3, TURF); s.burst(0, 0.5, -3.2, 60, 8, ['#2b9444', '#5a3a1e', '#7ccf86']); });
    s.at(2.8, () => s.confetti(280, 0, 0, -2));
    s.fireworks(3.4, 7);
    const ref = official(s, 3.2, -4.4, 13), pals = [-2.2, 2.0].map((x, i) => { const r = hero(s); place(r, x * 7, -3.6 + i * 0.2, 0); return r; });
    return (t) => {
      pile.forEach((p, i) => { place(p, p.position.x, 0.6, 0); p.stand(); p.core.rotation.x = 0.45; p.arm(-1, 1.5, 0.3, 0.3 + sin(t * 20 + i) * 0.3); p.arm(1, 1.5, 0.3, 0.3); p.core.position.y = 0.85; p.leg(-1, 0.8, 0.9); p.leg(1, -0.3, 0.5); p.position.z += sin(t * 9 + i) * 0.12; if (t > 1) p.head.rotation.x = -0.9; p.gape(t > 1 ? 1 : 0.3); });
      front.forEach((p, i) => { place(p, p.position.x, 2, PI); p.stand(); p.core.rotation.x = 0.45; p.arm(-1, 1.5, 0.3, 0.3); p.arm(1, 1.5, 0.3, 0.3 + sin(t * 18 + i) * 0.3); p.core.position.y = 0.85; p.leg(1, 0.8, 0.9); p.leg(-1, -0.3, 0.5); });
      const k = span(t, 0.95, 1.95);
      if (t < 0.95) { place(rb, 0, mix(12, 4, t / 0.95), PI); rb.run(t * 25); rb.arm(1, 0.7, 0.1, 1.9); } else if (t < 1.95) {
        // Superman, for a while.
        place(rb, 0, mix(4, -3.2, k), PI, sin(k * PI) * 3.6 + k * 0.1); rb.stand(); rb.arm(1, 2.9, 0.1, 0); rb.arm(-1, 2.9, 0.1, 0); rb.core.rotation.x = mix(0.8, 3.0, k); rb.leg(-1, -0.2, 0.2); rb.leg(1, -0.3, 0.4); rb.gape(1);
      } else if (t < 3.1) {
        // Helmet deep in the turf, legs still running.
        place(rb, 0, -3.2, PI, 0.62); rb.stand(); rb.core.rotation.x = PI + sin(t * 20) * 0.05; rb.core.position.y = 0.95; for (const n of [-1, 1] as const) { rb.leg(n, sin(t * 24 + n * 1.57) * 0.9, 0.6 + sin(t * 24) * 0.5, 0.3); rb.arm(n, 0.6, 1.1, 0.3); }
      } else { rb.core.rotation.x = 0; place(rb, 0, -3.2, rb.rotation.y); party(rb, t, 3.1, 3); }
      if (t > 3.1 && t < 3.3) rb.position.y = sin(span(t, 3.1, 3.3) * PI) * 1.6;
      rb.has(true);
      // Two friends come and look.
      pals.forEach((p, i) => { const side = i ? 1 : -1, n = span(t, 2, 2.7); place(p, mix(side * 11, side * 1.7, n), -3.4, n < 1 ? -side * PI / 2 : -side * 0.8); if (n < 1) p.run(t * 24 + i); else if (t < 3.1) { p.stand(); p.arm(side > 0 ? -1 : 1, 0.6, 0.7, 2.3); p.head.rotation.x = 0.4; } else party(p, t, 3.1, i + 1); });
      ref(t, 3.5);
      s.view(t, [[0, 4.4, 2, -5, 0, 1.6, 6], [0.95, 4.6, 1.8, -5, 0, 1.8, 2], [1.5, 4, 1.8, -8, 0, 2.8, 0], [1.95, 1.6, 1.5, -9.5, 0, 1.6, -3], [2.05, 1.6, 1.5, -9.5, 0, 1.6, -3], [2.051, 0, 1.7, 3.8, 0, 1.7, -3.3], [2.9, 0, 2, 5, 0, 2.7, -3.3], [7, -2.6, 2.4, 5.4, 0.2, 2.8, -3.3]], (n) => n);
      pile.forEach((p) => { p.visible = t < 2.05; }); front.forEach((p) => { p.visible = t < 2.05; });
    };
  },
};

const pantsed: Film = {
  name: 'Caught with his pants down', full: true, hit: 2.8, length: 7, intro: 'zoom',
  build(s) {
    home(s, ['#0c1c44', '#3f7fc4']);
    const rb = hero(s, { number: 22, size: 'slim' }), db = rival(s);
    const shorts = orb(0.5, boxers(), 0, 0.02, 0, 0.92, 0.74, 0.9); shorts.visible = false; rb.core.add(shorts);
    const loot = group(orb(0.4, paint('#f2f3f8'), 0, -0.2, 0, 1, 0.6, 0.6), ...[-0.18, 0.18].map((x) => rod(0.15, 0.6, paint('#f2f3f8'), x, -0.55, 0))); loot.visible = false; loot.position.set(0, -0.5, 0.1); db.chest.add(loot);
    s.at(1.15, () => { s.burst(0, 1, 3.4, 30, 5, ['#ffffff']); });
    s.at(1.5, () => { s.shake(0.4); s.puff(0, 0.2, 4, 12, 1, TURF); });
    s.at(2.8, () => s.confetti(280, 0, 0, -2));
    s.fireworks(3.4, 7);
    const ref = official(s, 3.4, -3.8, 13);
    return (t) => {
      const got = t > 1.15;
      shorts.visible = got; rb.pants.visible = !got; loot.visible = got;
      if (t < 2.45) {
        // The pants go, he holds on to what is left, and keeps running.
        place(rb, sin(t * 6) * 0.4, mix(12, -2.8, t < 1.15 ? t * 0.55 / 1.15 : 0.55 + 0.45 * span(t, 1.15, 2.45)), PI); rb.run(t * 27); rb.arm(1, 0.7, 0.1, 1.9); rb.gape(got ? 1 : 0.3); if (got) { rb.arm(-1, -0.5, 0.35, 0.5); rb.leg(-1, 0.2 + sin(t * 34) * 0.7, 0.9, 0.1); rb.leg(1, 0.2 - sin(t * 34) * 0.7, 0.9, 0.1); }
      } else { rb.position.set(0, 0, -2.8); party(rb, t, 2.45, 4); }
      rb.has(true);
      const dive = span(t, 0.9, 1.5);
      if (t < 0.9) { place(db, -0.4, mix(15.5, 8, t / 0.9), PI); db.run(t * 27 + 1); db.arm(-1, 1.6, 0.1, 0); db.arm(1, 1.6, 0.1, 0); } else if (t < 2.6) { place(db, 0, mix(8, 3.6, fast(dive)), PI, sin(dive * PI) * 0.4); db.stand(); db.fall(dive); db.arm(-1, 2.8, 0.2, 0); db.arm(1, 2.8, 0.2, 0); } else { place(db, -3, -3.6, 0.5); db.stand(); db.arm(1, 1.5, 0.1, 0.4); db.arm(-1, 1.5, 0.1, 0.4); loot.position.set(0, 0.35, 0.85); db.head.rotation.z = sin(t * 5) * 0.2; db.gape(0.6); }
      ref(t, 3.1);
      s.view(t, [[0, 1.4, 1.8, 3, 0, 1.6, 12], [1.1, 2.4, 1.5, -1.8, 0, 1.5, 5], [1.7, 2, 1.5, -5.6, 0, 1.5, 1.6], [2.45, 1, 1.7, -9.6, 0, 1.7, -2.8], [2.6, 1, 1.7, -9.6, 0, 1.8, -2.8], [2.601, 0, 2.1, 5, 0, 2.6, -3], [7, 2.4, 2.4, 5.4, 0, 2.8, -3]], (n) => n);
    };
  },
};

// Defense and returns

const lumber: Film = {
  name: 'Big man, long run', full: true, hit: 3.3, length: 7.4, intro: 'drop',
  build(s) {
    home(s, ['#1b2a5e', '#f2a65a']);
    const big = hero(s, { number: 99, size: 'big' }); big.scale.multiplyScalar(1.12);
    const helpers = [-1, 1].map((side) => { const h = hero(s, { size: 'slim' }); h.position.x = side * 2; return h; });
    const chase = [0, 1].map(() => rival(s));
    for (let i = 0; i < 6; i++) s.at(0.25 + i * 0.4, () => { s.shake(0.4); s.puff(big.position.x, 0.2, big.position.z, 8, 1.1, TURF); });
    s.at(3, () => { s.shake(1.1); s.puff(0, 0.3, -2.4, 30, 1.8, TURF); });
    s.at(3.3, () => s.confetti(300, 0, 0, -2));
    s.fireworks(3.9, 7);
    let sweat = 0;
    return (t, dt) => {
      const z = mix(11, -0.4, span(t, 0, 2.6)), drop = slow(span(t, 2.6, 3));
      place(big, sin(t * 3.9) * 0.45, t < 2.6 ? z : mix(-0.4, -1.6, drop), PI);
      if (t < 2.6) { big.run(t * 7.8, 0.62); big.arm(1, 0.6, 0.1, 1.9); big.arm(-1, 0.4 + sin(t * 8) * 0.5, 0.6, 0.7); big.core.rotation.z = sin(t * 7.8) * 0.17; big.gape(0.6 + 0.4 * sin(t * 12)); big.chest.scale.setScalar(1 + sin(t * 12) * 0.035); if ((sweat += dt) > 0.05) { sweat = 0; s.burst(big.position.x, 3.2, z, 3, 3, ['#8fdcff', '#ffffff']); } } else {
        big.chest.scale.setScalar(1); if (drop < 1) big.flail(t); big.fall(drop); big.position.y = t > 3 ? abs(sin((t - 3) * 9)) * 0.7 * Math.exp(-(t - 3) * 3) : 0;
        if (t > 3.2) { big.arm(1, 2.9, 0.4, 0); big.arm(-1, 2.6, 0.9 + sin(t * 2) * 0.1, 0); big.leg(-1, -0.1, 0.4 + 0.4 * sin(t * 4)); big.leg(1, -0.1, 0.4 - 0.4 * sin(t * 4)); big.chest.scale.setScalar(1 + sin(t * 5) * 0.05); }
      }
      big.has(true);
      // Two teammates jog along and fan him.
      helpers.forEach((h, i) => { const side = i ? 1 : -1; if (t < 2.9) { place(h, big.position.x + side * 1.9, z + 0.3, PI + side * 0.7); h.run(t * 15 + i); h.arm(-1, 1.7 + sin(t * 30) * 0.4, 0, 0.2); h.arm(1, 1.7 + sin(t * 30) * 0.4, 0, 0.2); } else { h.position.set(side * 2.4, 0, -2.6); party(h, t, 2.9, i * 2); } });
      chase.forEach((c, i) => { place(c, i ? 1.6 : -1.7, z + 4.6 + i, PI); c.run(t * 9 + i, 0.4); if (t > 1.6) { c.stand(); c.core.rotation.x = 0.5; c.arm(-1, 0.5, 0.2, 0.3); c.arm(1, 0.5, 0.2, 0.3); c.position.z = mix(11, -0.4, 1.6 / 2.6) + 4.6 + i; } }); // They cannot either.
      s.view(t, [[0, 2, 1.5, 3.8, 0, 1.8, 11], [2.6, 1.8, 1.4, -8.4, 0, 1.8, -0.6], [3.1, 3.4, 1.6, -8, 0, 1.4, -2], [3.25, 3.4, 1.6, -8, 0, 1.4, -2], [3.251, 0, 2.6, 6, 0, 2.6, -2], [7.4, 2.8, 2.8, 6, 0, 2.6, -2]], (n) => n);
    };
  },
};

const top: Film = {
  name: 'Spinning top', full: true, hit: 3.1, length: 7.2, intro: 'spin',
  build(s) {
    home(s, ['#160d3a', '#a0478e']);
    const kr = hero(s, { number: 5, size: 'slim' });
    const pairs = [0, 1, 2].map((i) => [rival(s, { size: i % 2 ? 'big' : 'normal' }), rival(s)] as const);
    const crash = pairs.map((_, i) => 0.55 + i * 0.55), spot = (at: number) => mix(13, -1.5, at / 2.3);
    crash.forEach((at) => s.at(at + 0.12, () => { s.shake(0.5); s.burst(0, 2, spot(at) + 1, 40, 8); s.puff(0, 1, spot(at) + 1, 8, 1); }));
    s.at(3.05, () => { s.shake(0.4); s.puff(0, 0.2, -2.8, 12, 1, TURF); });
    s.at(3.1, () => s.confetti(280, 0, 0, -2));
    s.fireworks(3.7, 7);
    const ref = official(s, -3.4, -4, -13);
    return (t) => {
      if (t < 2.3) { place(kr, sin(t * 5.7) * 1.1, spot(t), PI); kr.run(t * 27); const near = crash.some((c) => abs(t - c) < 0.2); if (near) { kr.rotation.y = PI + t * 32; kr.arm(-1, 0.1, 1.5, 0); kr.arm(1, 0.7, 0.2, 1.9); kr.leg(1, 0.4, 1.3); } kr.gape(near ? 1 : 0.3); } else if (t < 3.05) {
        // Now the field spins.
        const k = span(t, 2.3, 3.05); place(kr, sin(t * 8) * 0.9, mix(-1.5, -2.8, k), t * 5); kr.stand(); kr.dizzy(t, true); kr.core.rotation.z = sin(t * 9) * 0.35; kr.leg(-1, 0.3 + sin(t * 12) * 0.4, 0.4, 0.2); kr.leg(1, 0.3 - sin(t * 12) * 0.4, 0.4, 0.2); kr.arm(1, 0.7, 0.2, 1.8); kr.arm(-1, 0.6, 1.4, 0.4);
      } else { kr.position.set(0, 0, -2.8); party(kr, t, 3.05, 3); }
      kr.has(true);
      pairs.forEach((two, i) => two.forEach((p, n) => {
        const side = n ? 1 : -1, at = crash[i]!, z = spot(at) + 0.9, k = span(t, at - 0.55, at + 0.12), back = fast(span(t, at + 0.12, at + 0.5));
        place(p, side * (mix(6.5, 0.55, k) + back * 1), z, -side * PI / 2, sin(back * PI) * 0.7);
        if (k < 1) { p.run(t * 25 + n); p.arm(-1, 1.6, 0.2, 0.1); p.arm(1, 1.6, 0.2, 0.1); } else { p.stand(); p.fall(-back); p.arm(-1, 0.3, 1.3); p.arm(1, 0.3, 1.3); p.leg(1, 0.7, 0.5); p.dizzy(t, true); }
      }));
      ref(t, 3.3);
      s.view(t, [[0, 1.5, 2.6, 4, 0, 1.5, 13], [2.3, 1.2, 2.2, -8.6, 0, 1.6, -1.2], [2.9, 0.8, 1.9, -9, 0, 1.8, -2.6], [2.901, 0, 1.9, 4.4, 0, 2.2, -3], [3.4, 0, 2.2, 5.2, 0, 2.7, -3], [7.2, 2.6, 2.4, 5.4, -0.2, 2.8, -3]], (n) => n);
    };
  },
};

export const PASS_TD = [wobbler, pocket, ricochet];
export const CATCH_TD = [juggler, ballet, ladder];
export const RUN_TD = [dragger, lawnDart, pantsed];
export const RETURN_TD = [lumber, top];
