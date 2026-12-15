// game.js — النموذج التجريبي: يربط أحداث الإيماءات بالقدرات، ويشغّل المشهد ثلاثي الأبعاد والمؤثرات. التتبع نفسه لم يتغير.
import { Renderer, v3 } from './gl.js';
import { Particles } from './fx.js';
import { World } from './world.js';
import { GestureEngine } from './gesture-engine.js';
import { GESTURES } from './gestures.js';

const HS = 2.4, EYE = [0, 1.5, 0], COST = 25, rnd = Math.random;
const clamp = (x, a, b) => Math.max(a, Math.min(b, x)), lerp3 = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k], dist3 = (a, b) => v3.len(v3.sub(a, b));
const REASON = { 'hold-short': 'القبض قصير', 'throw-too-slow': 'الرمية بطيئة', preempted: 'تقدمت إيماءة أخرى', 'hand-lost': 'اختفت اليد' };
const GN = { fireball: 'نار', shield: 'درع', gather: 'طاقة' }, EVN = { start: 'بدأ', ready: 'جاهز', fire: 'أُطلق', end: 'انتهى', reject: 'رُفض', cancel: 'أُلغي' };
const GFX = { high: { s: 1, cap: 1500 }, mid: { s: 0.75, cap: 900 }, low: { s: 0.5, cap: 500 } };
const SLOTS = [[-3.2, -8.5], [0.2, -11.5], [3.4, -8], [-6, -12], [6, -12]];
const mkRig = () => ({ vis: false, init: false, Oi: false, id: -1, tSeen: 0, tUpd: 0, C: [0, 1.4, -1], Cd: [0, 1.4, -1], v: [0, 0, 0], size: 0.12, O: Array.from({ length: 21 }, () => [0, 0, 0]), Od: Array.from({ length: 21 }, () => [0, 0, 0]), charging: false, blocked: false, shieldOn: false, rip: [] });

export class Game {
  constructor(canvas) {
    this.R = new Renderer(canvas); this.W = new World(this.R); this.P = new Particles(this.R, 1500); this.eng = new GestureEngine(GESTURES);
    this.el = {}; for (const k of ['gHp', 'gEn', 'gScore', 'gLat', 'gFps', 'gChips', 'gMsg', 'gLog', 'dmg']) this.el[k] = document.getElementById(k);
    this.view = 'world'; this.qmode = 'auto'; this.q = 'high'; this.cap = GFX.high.cap; this.mirror = true; this.paused = true; this.last = performance.now(); this.ms = 16; this.slow = 0; this.qT = 0; this.hudT = 0;
    this.lat = []; this.audio = null; this.evlog = []; this.msg = ''; this.msgT = 0; this.rect = null; this.t0 = performance.now(); this.shieldR = 0.55; this.tanV = Math.tan(this.R.fov / 2); this.tanH = this.tanV * 2; this.reset();
  }
  reset() { this.hp = 100; this.en = 100; this.score = 0; this.enemies = []; this.orbs = []; this.projs = []; this.flashes = []; this.texts = []; this.gather = false; this.dead = false; this.deadT = 0; this.spawnT = 0; this.hurtT = 0; this.rigs = { L: mkRig(), R: mkRig() }; }
  setView(v) { this.view = v; } setMirror(m) { this.mirror = m; } start() { this.paused = false; this.last = performance.now(); } pause() { this.paused = true; }
  setQuality(m) { this.qmode = m; if (m !== 'auto') { this.q = m; this.cap = GFX[m].cap; } this.slow = 0; }
  say(t) { this.msg = t; this.msgT = performance.now() + 1700; }
  tone(f, d, v, f2) { try { this.audio = this.audio || new (window.AudioContext || window.webkitAudioContext)(); const a = this.audio; if (a.state === 'suspended') a.resume(); const o = a.createOscillator(), g = a.createGain(), t = a.currentTime; o.type = 'triangle'; o.frequency.setValueAtTime(f, t); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + d); g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.001, t + d); o.connect(g); g.connect(a.destination); o.start(t); o.stop(t + d + 0.03); } catch (e) {} }

  /* ---------- مدخلات التتبع ---------- */
  ndc(mx, ny) { if (this.view === 'camera' && this.rect) { const r = this.rect; return [((r.x + mx * r.w) / r.W - 0.5) * 2, (0.5 - (r.y + ny * r.h) / r.H) * 2]; } const g = 1.35; return [clamp((mx - 0.5) * 2 * g, -1.15, 1.15), clamp((0.5 - ny) * 2 * g, -1.1, 1.1)]; }
  unproject(nx, ny, d) { return [nx * this.tanH * d, EYE[1] + ny * this.tanV * d, -d]; }
  rigOf(h) { return this.rigs.L.id === h ? this.rigs.L : this.rigs.R.id === h ? this.rigs.R : null; }
  rig(t, now) {
    const r = this.rigs[t.side]; if (r.id !== t.id) { r.id = t.id; r.charging = r.shieldOn = r.blocked = false; }
    r.vis = true; r.tSeen = now; r.size += ((t.size || 0.12) - r.size) * 0.25;
    const [nx, ny] = this.ndc(t.sx, t.c.y), d = this.view === 'world' ? clamp(0.11 / r.size, 0.55, 1.55) : 1.2, C = this.unproject(nx, ny, d), dt = Math.max(0.01, (now - r.tUpd) / 1000);
    if (r.tUpd && now - r.tUpd < 400) { const k = 0.6; r.v = [(C[0] - r.C[0]) / dt * k + r.v[0] * (1 - k), (C[1] - r.C[1]) / dt * k + r.v[1] * (1 - k), (C[2] - r.C[2]) / dt * k + r.v[2] * (1 - k)]; const sp = v3.len(r.v); if (sp > 8) r.v = v3.mul(r.v, 8 / sp); } else r.v = [0, 0, 0];
    r.C = C; r.tUpd = now; if (!r.init) { r.Cd = C.slice(); r.init = true; }
    if (t.wl && t.wl.length === 21) { const w = t.wl, c = [0, 5, 9, 13, 17].reduce((s, i) => [s[0] + w[i][0] / 5, s[1] + w[i][1] / 5, s[2] + w[i][2] / 5], [0, 0, 0]), mx = this.mirror ? -1 : 1;
      r.O = w.map(p => [mx * (p[0] - c[0]) * HS, -(p[1] - c[1]) * HS, -(p[2] - c[2]) * HS]); if (!r.Oi) { r.Od = r.O.map(o => o.slice()); r.Oi = true; } }
  }
  // يُستدعى فور وصول نتيجة التتبع (tc = زمن التقاط الإطار): الإيماءات تُقيَّم هنا مباشرة بدون انتظار الرسم
  onFrame(tracks, tc) {
    if (this.paused) return; const now = performance.now();
    const samples = tracks.map(t => ({ id: t.id, side: t.side, raw: t.pose.raw, pose: t.pose.name, conf: t.pose.conf, mo: t.motion, c: { x: t.sx, y: t.c.y }, m: t.pose.m, edge: t.edge }));
    for (const t of tracks) this.rig(t, now);
    this.handle(this.eng.update(samples, tc), tc, now);
  }

  /* ---------- القدرات ---------- */
  handle(evs, tc, now) {
    for (const e of evs) {
      const k = e.g + '.' + e.ev, rig = Array.isArray(e.hand) ? null : this.rigOf(e.hand);
      if (k === 'fireball.start' && rig) { rig.charging = true; rig.blocked = this.en < COST; if (rig.blocked) this.say('طاقة غير كافية'); }
      else if (k === 'fireball.ready' && rig) this.tone(520, 0.08, 0.05);
      else if (k === 'fireball.fire') this.fire(rig, e, tc);
      else if (k === 'fireball.reject' || k === 'fireball.cancel') { if (rig) { rig.charging = false; this.fizzle(rig); } this.say(REASON[e.reason] || e.reason); }
      else if (k === 'shield.start' && rig) { if (this.en > 3) { rig.shieldOn = true; this.tone(300, 0.15, 0.07, 640); } else this.say('طاقة غير كافية للدرع'); }
      else if ((k === 'shield.end' || k === 'shield.cancel') && rig) rig.shieldOn = false;
      else if (k === 'gather.start') { this.gather = true; this.tone(200, 0.45, 0.07, 720); this.say('تجميع الطاقة'); }
      else if (k === 'gather.end' || k === 'gather.cancel') this.gather = false;
      if (e.ev !== 'arming') { this.evlog.push(((now - this.t0) / 1000).toFixed(1) + 'ث · ' + (GN[e.g] || e.g) + ' ' + (EVN[e.ev] || e.ev) + (e.reason ? ' (' + (REASON[e.reason] || e.reason) + ')' : '')); if (this.evlog.length > 5) this.evlog.shift(); }
    }
  }
  ballPos(r) { return [r.Cd[0], r.Cd[1] + 0.15, r.Cd[2] + 0.06]; }
  shieldC(r) { return [r.Cd[0], r.Cd[1], r.Cd[2] - 0.28]; }
  fire(rig, e, tc) {
    if (!rig) return; rig.charging = false;
    if (this.en < COST) { this.say('طاقة غير كافية'); this.fizzle(rig); return; }
    this.en -= COST; const o = this.ballPos(rig), ray = v3.norm(v3.sub(o, EYE)); let dir = ray, best = 0.22;
    for (const en of this.enemies) { const d = v3.norm(v3.sub([en.x, en.y + 1.2, en.z], o)), ang = Math.acos(clamp(v3.dot(d, ray), -1, 1)); if (ang < best) { best = ang; dir = v3.norm(v3.add(v3.mul(ray, 0.35), v3.mul(d, 0.65))); } }
    const ch = e.data && e.data.charge != null ? e.data.charge : 0.3, spd = 14 + 4 * clamp(((e.data && e.data.peak) || 0) / 8, 0, 1);
    this.projs.push({ p: o.slice(), v: v3.mul(dir, spd), dmg: Math.round(22 + ch * 24), r: 0.2 + ch * 0.12, life: 2.4 });
    this.flashes.push({ p: o.slice(), t: 0, d: 0.25, c: [1, 0.6, 0.2], r: 3 }); this.lat.push(performance.now() - tc); if (this.lat.length > 12) this.lat.shift(); this.tone(480, 0.3, 0.14, 100); this.say('كرة نار!');
  }
  fizzle(rig) { this.burst(this.ballPos(rig), 10, 1.2, [0.6, 0.5, 0.45, 0.8], [0.3, 0.3, 0.3, 0], 0.12, 0.6); }
  hurt(d, now) { this.hp -= d; this.hurtT = now; this.tone(110, 0.3, 0.2, 45); }
  blockFx(r, o, c, now) { r.rip.push({ dir: v3.norm(v3.sub(o.p, c)), t: now }); if (r.rip.length > 3) r.rip.shift(); this.burst(o.p, 22, 3.5, [0.5, 0.85, 1, 1], [0.2, 0.4, 1, 0], 0.09, 0.5); this.flashes.push({ p: o.p.slice(), t: 0, d: 0.25, c: [0.3, 0.7, 1], r: 4 }); this.tone(900, 0.2, 0.12, 300); this.score += 5; this.text('+5', o.p, [0.5, 0.9, 1]); }
  ripArr(r, now) { const a = new Float32Array(12).fill(-1); r.rip.filter(x => now - x.t < 1500).slice(-3).forEach((x, i) => a.set([x.dir[0], x.dir[1], x.dir[2], (now - x.t) / 1000], i * 4)); return a; }
  hitEnemy(e, p, now) { e.hp -= p.dmg; e.hit = 0.18; this.boom(p.p, 1); this.text('-' + p.dmg, [e.x, e.y + 2.2, e.z], [1, 0.8, 0.3]); if (e.hp <= 0) { e.dead = true; this.score += 100; this.burst([e.x, e.y + 1.2, e.z], 70, 5, [0.8, 0.5, 1, 1], [0.4, 0.1, 0.8, 0], 0.16, 0.9); this.spawnT = now + 1200; this.tone(160, 0.5, 0.15, 40); } }
  text(s, p, c) { this.texts.push({ s, p: p.slice(), t: 0, c }); }

  /* ---------- مؤثرات ---------- */
  em(o) { this.P.emit(o, this.cap); }
  burst(p, n, sp, c0, c1, s, life) { for (let i = 0; i < n; i++) { const a = rnd() * 6.283, b = (rnd() - 0.3) * 2, r = Math.sqrt(1 - Math.min(1, b * b)), v = sp * (0.4 + rnd() * 0.8); this.em({ x: p[0], y: p[1], z: p[2], vx: Math.cos(a) * r * v, vy: b * v, vz: Math.sin(a) * r * v, life: life * (0.6 + rnd() * 0.6), s0: s, s1: s * 0.3, c0, c1, drag: 1.6, grav: -2 }); } }
  boom(p, k) { this.burst(p, Math.round(26 * k), 6 * k, [1, 0.7, 0.25, 1], [0.9, 0.2, 0.05, 0], 0.16 * k, 0.6); this.burst(p, Math.round(10 * k), 9 * k, [1, 1, 0.8, 1], [1, 0.6, 0.2, 0], 0.07, 0.35); this.flashes.push({ p: p.slice(), t: 0, d: 0.3, c: [1, 0.6, 0.25], r: 6 }); this.tone(120, 0.25, 0.16, 40); }
  flame(p, n, s, spread) { for (let i = 0; i < n; i++) this.em({ x: p[0] + (rnd() - 0.5) * spread, y: p[1] + (rnd() - 0.5) * spread * 0.6, z: p[2] + (rnd() - 0.5) * spread, vx: (rnd() - 0.5) * 0.25, vy: 0.5 + rnd() * 0.7, vz: (rnd() - 0.5) * 0.25, life: 0.35 + rnd() * 0.3, s0: s, s1: s * 0.25, c0: [1, 0.75, 0.25, 0.9], c1: [0.9, 0.15, 0.02, 0], drag: 1.2, grav: 0.4 }); }
  aura(c, a0, n) { for (let i = 0; i < n; i++) { const a = a0 + i * 2.1, r = 0.22 + 0.1 * rnd(); this.em({ x: c[0] + Math.cos(a) * r, y: c[1] + (rnd() - 0.2) * 0.3, z: c[2] + Math.sin(a) * r, vx: -Math.sin(a) * 0.9, vy: 0.5 + rnd() * 0.5, vz: Math.cos(a) * 0.9, life: 0.6 + rnd() * 0.3, s0: 0.1, s1: 0.03, c0: [0.3, 0.7, 1, 0.9], c1: [0.7, 0.4, 1, 0], drag: 0.8, grav: 0.2 }); } }

  /* ---------- التحديث ---------- */
  update(dt, now) {
    const R = this.R, world = this.view === 'world'; this.tanV = Math.tan(R.fov / 2); this.tanH = this.tanV * R.asp;
    for (const k of ['L', 'R']) {                                                                    // تنعيم تكيفي + تنبؤ قصير بين إطارات التتبع
      const r = this.rigs[k]; if (r.vis && now - r.tSeen > 220) { r.vis = false; r.init = false; r.Oi = false; r.charging = false; r.shieldOn = false; } if (!r.vis) continue;
      const ex = Math.min(0.09, (now - r.tUpd) / 1000), tg = [r.C[0] + r.v[0] * ex, r.C[1] + r.v[1] * ex, r.C[2] + r.v[2] * ex], sp = v3.len(r.v), kk = 1 - Math.exp(-dt * (12 + 40 * Math.min(1, sp / 1.2)));
      r.Cd = lerp3(r.Cd, tg, kk); const ko = 1 - Math.exp(-dt * 30); for (let i = 0; i < 21; i++) r.Od[i] = lerp3(r.Od[i], r.O[i], ko);
    }
    const shN = ['L', 'R'].filter(k => this.rigs[k].vis && this.rigs[k].shieldOn).length;
    this.en = clamp(this.en + ((this.gather ? 36 : shN ? 0 : 8) - 10 * shN) * dt, 0, 100);
    if (this.en <= 0 && shN) { for (const k of ['L', 'R']) { const r = this.rigs[k]; if (r.shieldOn) { r.shieldOn = false; this.burst(this.shieldC(r), 24, 2.5, [0.4, 0.8, 1, 1], [0.2, 0.4, 1, 0], 0.08, 0.5); } } this.say('انكسر الدرع: نفدت الطاقة'); }
    if (this.hp <= 0 && !this.dead) { this.dead = true; this.deadT = now; this.say('سقطت! تبدأ من جديد...'); }
    if (this.dead && now - this.deadT > 2600) { this.hp = 100; this.en = 100; this.score = 0; this.enemies = []; this.orbs = []; this.projs = []; this.dead = false; }
    if (!this.dead) {
      const maxE = this.score > 400 ? 4 : this.score > 150 ? 3 : 2, dif = Math.min(1, this.score / 800);
      if (this.enemies.length < maxE && now > this.spawnT) { const used = this.enemies.map(e => e.slot), free = SLOTS.map((s, i) => i).filter(i => !used.includes(i)); if (free.length) { const i = free[Math.floor(rnd() * free.length)], s = SLOTS[i]; this.enemies.push({ slot: i, x: s[0], y: 0, z: s[1], hp: 60, mhp: 60, ph: rnd() * 6, nt: now + 1600 + rnd() * 2200, hit: 0, atk: 0, pend: 0 }); this.spawnT = now + 1400; } }
      for (const e of this.enemies) {
        e.hit = Math.max(0, e.hit - dt); e.atk = Math.max(0, e.atk - dt);
        if (e.pend && now >= e.pend) { e.pend = 0; const o = [e.x, 1.9, e.z + 0.3], tg = [EYE[0] + (rnd() - 0.5) * 0.7, EYE[1] + (rnd() - 0.5) * 0.4, EYE[2]]; this.orbs.push({ p: o, v: v3.mul(v3.norm(v3.sub(tg, o)), 4.2 + 1.6 * dif), r: 0.22, life: 6 }); }
        else if (!e.pend && now >= e.nt && this.orbs.length < 4) { e.atk = 0.6; e.pend = now + 600; e.nt = now + (3400 - 1500 * dif) * (0.7 + 0.6 * rnd()); }
      }
    }
    for (const o of this.orbs) {
      o.p = v3.add(o.p, v3.mul(o.v, dt)); o.life -= dt; let blocked = false;
      for (const k of ['L', 'R']) { const r = this.rigs[k]; if (!blocked && r.vis && r.shieldOn) { const c = this.shieldC(r); if (dist3(o.p, c) < this.shieldR + o.r) { blocked = true; this.blockFx(r, o, c, now); } } }
      if (blocked) { o.dead = true; continue; }
      if (dist3(o.p, EYE) < 0.5) { o.dead = true; this.hurt(8, now); continue; }
      if (o.p[2] > 1.5 || o.life <= 0) o.dead = true;
      if (rnd() < 0.8) this.em({ x: o.p[0], y: o.p[1], z: o.p[2], vx: 0, vy: 0.1, vz: 0, life: 0.25, s0: 0.22, s1: 0.05, c0: [1, 0.3, 0.1, 0.8], c1: [0.6, 0.05, 0.05, 0] });
    }
    for (const p of this.projs) {
      p.p = v3.add(p.p, v3.mul(p.v, dt)); p.life -= dt; for (let i = 0; i < 2; i++) this.em({ x: p.p[0] + (rnd() - 0.5) * 0.08, y: p.p[1] + (rnd() - 0.5) * 0.08, z: p.p[2], vx: 0, vy: 0.3, vz: 0, life: 0.3, s0: 0.28 * (p.r / 0.3 + 0.5), s1: 0.06, c0: [1, 0.7, 0.2, 0.9], c1: [0.9, 0.2, 0.02, 0], drag: 1 });
      for (const e of this.enemies) if (!p.dead && dist3(p.p, [e.x, e.y + 1.15, e.z]) < 0.85 + p.r) { p.dead = true; this.hitEnemy(e, p, now); }
      for (const o of this.orbs) if (!p.dead && !o.dead && dist3(p.p, o.p) < o.r + p.r + 0.12) { p.dead = true; o.dead = true; this.score += 5; this.boom(o.p, 0.6); this.text('+5', o.p, [1, 0.9, 0.4]); }
      if (p.p[2] < -40 || p.life <= 0) p.dead = true;
    }
    this.enemies = this.enemies.filter(e => !e.dead); this.orbs = this.orbs.filter(o => !o.dead); this.projs = this.projs.filter(p => !p.dead);
    for (const f of this.flashes) f.t += dt; this.flashes = this.flashes.filter(f => f.t < f.d); for (const x of this.texts) x.t += dt; this.texts = this.texts.filter(x => x.t < 0.9);
    if (world) for (const [x, z] of this.W.braz) if (rnd() < 0.6) this.flame([x, 1.5, z], 1, 0.3, 0.1);
    for (const k of ['L', 'R']) { const r = this.rigs[k]; if (!r.vis) continue; if (r.charging && !r.blocked) { const pr = this.eng.prog('fireball', r.id, now), b = this.ballPos(r); this.flame(b, 3, 0.16 + 0.2 * pr, 0.12 + 0.1 * pr); this.em({ x: b[0], y: b[1], z: b[2], life: 0.05, s0: 0.5 + 0.9 * pr, c0: [1, 0.5, 0.15, 0.35 + 0.3 * pr], c1: [1, 0.5, 0.15, 0.3] }); }
      if (this.gather) this.aura(r.Cd, now / 300 + (k === 'L' ? 0 : 3), 2); if (r.shieldOn && rnd() < 0.4) { const c = this.shieldC(r), a = rnd() * 6.283, b = rnd() * 3.1; this.em({ x: c[0] + Math.sin(b) * Math.cos(a) * 0.55, y: c[1] + Math.cos(b) * 0.55, z: c[2] + Math.sin(b) * Math.sin(a) * 0.55, vy: 0.2, life: 0.4, s0: 0.07, s1: 0.02, c0: [0.4, 0.8, 1, 0.8], c1: [0.2, 0.4, 1, 0] }); } }
  }
  lights(now, world) {
    const L = []; if (world) for (const [x, z] of this.W.braz.slice(0, 2)) L.push({ k: 0.6, p: [x, 1.6, z], r: 7, c: [0.9, 0.5, 0.2] });
    for (const k of ['L', 'R']) { const r = this.rigs[k]; if (!r.vis) continue; if (r.charging && !r.blocked) { const pr = this.eng.prog('fireball', r.id, now); L.push({ k: 0.8 + pr, p: this.ballPos(r), r: 5, c: [1, 0.55, 0.2].map(x => x * (0.6 + pr)) }); } if (r.shieldOn) L.push({ k: 0.7, p: this.shieldC(r), r: 3.5, c: [0.25, 0.55, 0.9] }); }
    for (const p of this.projs) L.push({ k: 1.2, p: p.p, r: 6, c: [1, 0.6, 0.25] }); for (const f of this.flashes) { const a = 1 - f.t / f.d; L.push({ k: 1.5 * a, p: f.p, r: f.r + 3, c: f.c.map(x => x * a * 1.4) }); }
    return L.sort((a, b) => b.k - a.k);
  }
  joints(r) { return r.Od.map(o => [r.Cd[0] + o[0], r.Cd[1] + o[1], r.Cd[2] + o[2]]); }

  /* ---------- الرسم ---------- */
  render(now) {
    const R = this.R, t = (now - this.t0) / 1000, world = this.view === 'world';
    R.resize(GFX[this.q].s); R.setLights(this.lights(now, world)); R.begin(world); if (world) R.sky(t); R.lit(t); if (world) this.W.drawArena(t);
    for (const e of this.enemies) this.W.drawEnemy(e, t); for (const o of this.orbs) this.W.drawOrb(o.p, o.r, t); for (const p of this.projs) this.W.drawBall(p.p, p.r, t, false);
    for (const k of ['L', 'R']) { const r = this.rigs[k]; if (!r.vis) continue; const pr = r.charging ? this.eng.prog('fireball', r.id, now) : 0;
      if (world) this.W.drawHand(this.joints(r), { glow: r.charging && !r.blocked ? 0.5 + 0.5 * pr : 0 }); if (r.charging && !r.blocked) this.W.drawBall(this.ballPos(r), 0.05 + 0.12 * pr, t, false); }
    R.additive(true); this.P.draw();
    for (const k of ['L', 'R']) { const r = this.rigs[k]; if (r.vis && r.shieldOn) this.W.drawShield(this.shieldC(r), this.shieldR, [0.35, 0.75, 1.0], 0.9, this.ripArr(r, now), t); }
    R.additive(false);
  }
  overlay(ctx, W, H, now) {
    const R = this.R; ctx.save(); ctx.textAlign = 'center';
    for (const e of this.enemies) { const s = R.project([e.x, e.y + 2.25, e.z], W, H); if (!s) continue; const w = clamp(150 / s.w, 36, 110); ctx.fillStyle = 'rgba(0,0,0,.6)'; ctx.fillRect(s.x - w / 2, s.y, w, 6); ctx.fillStyle = '#ff4d5e'; ctx.fillRect(s.x - w / 2, s.y, w * clamp(e.hp / e.mhp, 0, 1), 6); }
    for (const x of this.texts) { const s = R.project([x.p[0], x.p[1] + x.t * 0.8, x.p[2]], W, H); if (!s) continue; ctx.globalAlpha = 1 - x.t / 0.9; ctx.fillStyle = `rgb(${x.c.map(v => Math.round(v * 255))})`; ctx.font = '800 18px system-ui'; ctx.fillText(x.s, s.x, s.y); }
    ctx.globalAlpha = 1;
    for (const k of ['L', 'R']) { const r = this.rigs[k]; if (!r.vis) continue; const s = R.project(r.Cd, W, H); if (!s) continue; ctx.lineWidth = 4;
      const pf = r.charging ? this.eng.prog('fireball', r.id, now) : 0, ps = this.eng.prog('shield', r.id, now);
      if (pf > 0) { ctx.strokeStyle = r.blocked ? '#888' : '#ff9a3d'; ctx.beginPath(); ctx.arc(s.x, s.y, 46, -1.57, -1.57 + 6.283 * pf); ctx.stroke(); }
      else if (ps > 0 && !r.shieldOn) { ctx.strokeStyle = '#6fd6ff'; ctx.beginPath(); ctx.arc(s.x, s.y, 46, -1.57, -1.57 + 6.283 * ps); ctx.stroke(); } }
    ctx.restore();
  }
  hud(now) {
    if (now - this.hudT < 120) return; this.hudT = now; const e = this.el, shN = ['L', 'R'].filter(k => this.rigs[k].vis && this.rigs[k].shieldOn).length;
    e.gHp.style.width = clamp(this.hp, 0, 100) + '%'; e.gEn.style.width = clamp(this.en, 0, 100) + '%'; e.gScore.textContent = this.score;
    e.gLat.textContent = 'استجابة ' + (this.lat.length ? Math.round(this.lat.reduce((a, b) => a + b, 0) / this.lat.length) + 'ms' : '—'); e.gFps.textContent = Math.round(1000 / Math.max(1, this.ms)) + ' إطار/ث · ' + this.q;
    const fb = ['L', 'R'].map(k => this.rigs[k]).find(r => r.vis && r.charging);
    e.gChips.textContent = 'نار: ' + (fb ? (fb.blocked ? 'لا طاقة' : 'شحن ' + Math.round(this.eng.prog('fireball', fb.id, now) * 100) + '%') : this.en >= COST ? 'جاهزة' : 'لا طاقة') + ' · درع: ' + (shN ? 'فعّال' : 'جاهز') + ' · تجميع: ' + (this.gather ? 'فعّال' : '—');
    e.gMsg.textContent = now < this.msgT ? this.msg : ''; e.gLog.textContent = this.evlog.join('\n');
    e.dmg.style.opacity = String(clamp(1 - (now - this.hurtT) / 350, 0, 1) * 0.8);
  }
  frame(now, ctx, W, H, rect) {
    if (this.paused) return; const dt = Math.min(0.05, (now - this.last) / 1000); this.last = now; this.rect = rect ? { ...rect, W, H } : null; this.ms = this.ms * 0.9 + dt * 1000 * 0.1;
    if (this.qmode === 'auto' && this.q !== 'low') { if (this.ms > 30) this.slow++; else this.slow = 0; if (this.slow > 90 && now > this.qT) { this.q = this.q === 'high' ? 'mid' : 'low'; this.cap = GFX[this.q].cap; this.qT = now + 4000; this.slow = 0; this.say('خُفضت جودة الرسوم تلقائياً: ' + this.q); } }
    this.update(dt, now); this.P.update(dt); this.render(now); ctx.clearRect(0, 0, W, H); this.overlay(ctx, W, H, now); this.hud(now);
  }
}
