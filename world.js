// world.js — رسم المشهد: الساحة، الأعداء، الكرات، يد القفاز، الدرع. (المنطق في game.js)
import { v3, m4 } from './gl.js';
import { HAND_LINKS } from './config.js';
export class World {
  constructor(R) {
    this.R = R; let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
    this.pillars = []; for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2 + 0.2, r = 13 + rnd() * 3; this.pillars.push({ x: Math.sin(a) * r, z: -Math.cos(a) * r - 4, h: 2.5 + rnd() * 3.5, w: 0.5 + rnd() * 0.35 }); }
    this.rocks = []; for (let i = 0; i < 30; i++) { const a = rnd() * Math.PI * 2, r = 17 + rnd() * 14; this.rocks.push({ x: Math.sin(a) * r, z: -Math.cos(a) * r - 4, s: 0.8 + rnd() * 2.2 }); }
    this.braz = [[-3.8, -5.5], [3.8, -5.5], [-7.5, -11], [7.5, -11]];
  }
  drawArena(t) {
    const R = this.R, m = R.m;
    R.draw(m.plane, m4.fromBasis([150, 0, 0], [0, 1, 0], [0, 0, 150], [0, 0, 0]), { base: [1, 1, 1], mode: 1, spec: 0.05 });
    for (const p of this.pillars) { R.draw(m.cyl, m4.bone([p.x, 0, p.z], [p.x, p.h, p.z], p.w), { base: [0.34, 0.31, 0.33], spec: 0.1 }); R.draw(m.sphere, m4.fromBasis([p.w * 1.4, 0, 0], [0, 0.18, 0], [0, 0, p.w * 1.4], [p.x, p.h, p.z]), { base: [0.28, 0.26, 0.28], spec: 0.1 }); }
    for (const r of this.rocks) R.draw(m.sphere, m4.fromBasis([r.s, 0, 0], [0, r.s * 0.55, 0], [0, 0, r.s], [r.x, 0, r.z]), { base: [0.22, 0.2, 0.22], spec: 0.05 });
    for (const [x, z] of this.braz) { R.draw(m.cyl, m4.bone([x, 0, z], [x, 1.3, z], 0.12), { base: [0.2, 0.17, 0.15], spec: 0.2 }); R.draw(m.sphere, m4.sphere([x, 1.45, z], 0.2 + 0.02 * Math.sin(t * 9 + x)), { base: [0.2, 0.1, 0.05], emis: [1.6, 0.7, 0.2] }); }
  }
  drawEnemy(e, t) {
    const R = this.R, m = R.m, th = Math.atan2(-e.x, -e.z), c = Math.cos(th), s = Math.sin(th), bob = Math.sin(t * 1.8 + e.ph) * 0.08;
    const rx = [c, 0, -s], fz = [s, 0, c], P = (lx, ly, lz) => [e.x + lx * c + lz * s, e.y + ly + bob, e.z - lx * s + lz * c];
    const fl = e.hit > 0 ? [0.7, 0.7, 0.7] : [0, 0, 0], body = { base: [0.17, 0.13, 0.27], spec: 0.5, emis: fl }, pale = { base: [0.75, 0.72, 0.8], spec: 0.4, emis: fl };
    R.draw(m.sphere, m4.fromBasis(v3.mul(rx, 0.3), [0, 0.55, 0], v3.mul(fz, 0.3), P(0, 0.5, 0)), body);
    R.draw(m.sphere, m4.fromBasis(v3.mul(rx, 0.42), [0, 0.6, 0], v3.mul(fz, 0.34), P(0, 1.1, 0)), body);
    R.draw(m.sphere, m4.sphere(P(0, 1.85, 0.04), 0.22), pale);
    for (const sx of [-1, 1]) {
      R.draw(m.sphere, m4.sphere(P(sx * 0.085, 1.88, 0.2), 0.05), { base: [0.1, 0.02, 0.02], emis: [1.8, 0.5, 0.15] });
      const hand = P(sx * 0.58, e.atk > 0 && sx > 0 ? 1.9 : 0.85, 0.28); R.draw(m.cyl, m4.bone(P(sx * 0.42, 1.38, 0), hand, 0.08), body); R.draw(m.sphere, m4.sphere(hand, 0.1), pale);
    }
    const pulse = e.atk > 0 ? 1.8 : 0.7 + 0.3 * Math.sin(t * 3 + e.ph); R.draw(m.sphere, m4.sphere(P(0, 1.15, 0.3), 0.12), { base: [0.2, 0.05, 0.2], emis: [1.0 * pulse, 0.35 * pulse, 1.4 * pulse] });
  }
  drawOrb(p, r, t) { const f = 0.85 + 0.15 * Math.sin(t * 30 + p[0] * 7); this.R.draw(this.R.m.sphere, m4.sphere(p, r), { base: [0.2, 0.02, 0.02], emis: [1.9 * f, 0.35 * f, 0.1] }); }
  drawBall(p, r, t, cold) { const f = 0.85 + 0.15 * Math.sin(t * 33); this.R.draw(this.R.m.sphere, m4.sphere(p, r), { base: [0.3, 0.1, 0.02], emis: cold ? [0.6 * f, 1.0 * f, 1.8 * f] : [2.0 * f, 1.1 * f, 0.3 * f] }); }
  drawHand(J, o) {
    const R = this.R, m = R.m, base = [0.13, 0.13, 0.18], g = o.glow || 0, tipE = [0.9 * g, 0.35 * g, 0.05 * g], root = [0, 1, 5, 9, 13, 17];
    for (const [a, b] of HAND_LINKS) R.draw(m.cyl, m4.bone(J[a], J[b], root.includes(a) ? 0.024 : 0.019), { base, spec: 0.7, rim: 1 });
    J.forEach((p, i) => R.draw(m.sphere, m4.sphere(p, [4, 8, 12, 16, 20].includes(i) ? 0.021 : i === 0 ? 0.03 : 0.023), { base, spec: 0.8, rim: 1, emis: [4, 8, 12, 16, 20].includes(i) ? tipE : [0, 0, 0] }));
    const c = [0, 5, 9, 13, 17].reduce((s, i) => [s[0] + J[i][0] / 5, s[1] + J[i][1] / 5, s[2] + J[i][2] / 5], [0, 0, 0]), xd = v3.sub(J[17], J[5]), zd = v3.sub(J[9], J[0]), yd = v3.norm(v3.cross(zd, xd));
    R.draw(m.sphere, m4.fromBasis(v3.mul(xd, 0.6), v3.mul(yd, 0.032), v3.mul(zd, 0.6), c), { base, spec: 0.6, rim: 1 });
  }
  drawShield(c, r, col, alpha, rips, t) { this.R.shield(m4.sphere(c, r), col, alpha, rips, t); }
}
