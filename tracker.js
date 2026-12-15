// تحميل MediaPipe HandLandmarker (يدان) + ربط كل يد بمسارها عبر توقّع الحركة (وليس بتسمية Left/Right) + إبقاء "ظل" عند الفقدان القصير
import { MP, MOTION } from './config.js';
import { P } from './mathutil.js';
import { metrics, classify, PoseSmoother } from './pose.js';
import { MotionTracker } from './motion.js';

export async function loadLandmarker(delegate, minConf, step) {
  let ts = performance.now(); const lap = n => { const t = performance.now(); step && step(n, Math.round(t - ts)); ts = t; };
  const mp = await import(MP.base + '/vision_bundle.mjs'); lap('lib');
  const fs = await mp.FilesetResolver.forVisionTasks(MP.base + '/wasm'); lap('wasm');
  const mk = d => mp.HandLandmarker.createFromOptions(fs, { baseOptions: { modelAssetPath: MP.model, delegate: d }, runningMode: 'VIDEO', numHands: 2, minHandDetectionConfidence: minConf, minHandPresenceConfidence: minConf, minTrackingConfidence: minConf });
  let lm, used = delegate;
  try { lm = await mk(delegate); } catch (e) { if (delegate === 'GPU') { step && step('gpu-fail', 0); used = 'CPU'; lm = await mk('CPU'); } else throw e; }
  lap('model'); return { lm, delegate: used };
}
const EDGE = 0.02;
const ctr = l => [0, 5, 9, 13, 17].reduce((s, i) => ({ x: s.x + l[i].x / 5, y: s.y + l[i].y / 5 }), { x: 0, y: 0 });
const bbox = l => { let a = 9, b = -9, c = 9, d = -9; for (const p of l) { a = Math.min(a, p.x); b = Math.max(b, p.x); c = Math.min(c, p.y); d = Math.max(d, p.y); } return [a, b, c, d]; };
const hyp = Math.hypot;

export class HandTracker {
  constructor() { this.tr = new Map(); this.nid = 1; this.ev = []; this.recent = []; this.ghosts = []; this.st = { lost: 0, lostEdge: 0, ghostSaves: 0, idSwitch: 0, created: 0, maxGapMs: 0 }; }
  reset() { this.tr.clear(); this.ghosts = []; this.recent = []; }
  snapshot() { return { ...this.st }; }
  drain() { const e = this.ev; this.ev = []; return e; }
  predict(t, tc) { const dt = Math.min(0.6, Math.max(0, (tc - t.seen) / 1000)); return { x: t.c.x + t.v.x * dt, y: t.c.y + t.v.y * dt }; }
  // tc = زمن التقاط الإطار بالميلي ثانية
  update(res, tc, mirror, aspect) {
    const L = res.landmarks || [], W = res.worldLandmarks || [], H = res.handedness || res.handednesses || [];
    const dets = L.map((l, i) => ({ lm: l, wl: (W[i] || []).map(P), h: H[i] && H[i][0] ? H[i][0].categoryName : '?', sc: H[i] && H[i][0] ? H[i][0].score : 0, c: ctr(l) }));
    const trs = [...this.tr.values()];
    // مصفوفة التكلفة: المسافة إلى الموضع المتوقع (البوابة تتسع مع سرعة اليد والزمن الضائع). التسمية مجرد ترجيح ضعيف.
    const cost = dets.map(d => trs.map(t => { const p = this.predict(t, tc), dt = Math.max(0, (tc - t.seen) / 1000), sp = Math.min(3, hyp(t.v.x, t.v.y)), gate = Math.min(0.5, 0.12 + sp * dt * 1.5 + (dt > 0.2 ? 0.05 : 0)), dd = hyp(d.c.x - p.x, d.c.y - p.y); return dd > gate ? Infinity : dd + (t.h !== d.h ? 0.03 : 0); }));
    let best = Infinity, bmap = dets.map(() => -1); const map = dets.map(() => -1);
    const rec = (i, used, c) => { if (c >= best) return; if (i === dets.length) { best = c; bmap = map.slice(); return; }
      for (let j = 0; j < trs.length; j++) { if ((used >> j) & 1 || cost[i][j] === Infinity) continue; map[i] = j; rec(i + 1, used | (1 << j), c + cost[i][j]); }
      map[i] = -1; rec(i + 1, used, c + 0.5); };
    rec(0, 0, 0);
    const matched = new Set();
    dets.forEach((d, i) => {
      const j = bmap[i];
      if (j >= 0) { const t = trs[j], gap = tc - t.seen; matched.add(t.id); if (gap > 220) { this.st.ghostSaves++; this.st.maxGapMs = Math.max(this.st.maxGapMs, Math.round(gap)); this.ev.push({ t: Math.round(tc), type: 'reacq', id: t.id, gapMs: Math.round(gap) }); } this.fill(t, d, tc, mirror, aspect); }
      else {
        const t = { id: this.nid++, sm: new PoseSmoother(), mo: new MotionTracker(), c: d.c, seen: tc, ds: null, v: { x: 0, y: 0 }, h: d.h, side: null }; this.tr.set(t.id, t); matched.add(t.id); this.st.created++;
        const lost = this.recent.find(e => tc - e.t < 700 && hyp(e.c.x - d.c.x, e.c.y - d.c.y) < 0.45);
        if (lost) { this.st.idSwitch++; this.ev.push({ t: Math.round(tc), type: 'idswitch?', id: t.id, from: lost.id }); } else this.ev.push({ t: Math.round(tc), type: 'new', id: t.id });
        this.fill(t, d, tc, mirror, aspect);
      }
    });
    this.ghosts = [];
    for (const t of trs) {
      if (matched.has(t.id)) continue; const age = tc - t.seen;
      if (age > MOTION.lostMs) { this.tr.delete(t.id); this.st.lost++; if (t.edge) this.st.lostEdge++; this.recent.push({ t: tc, c: t.c, id: t.id }); this.ev.push({ t: Math.round(tc), type: 'lost', id: t.id, edge: !!t.edge, pose: t.pose && t.pose.name }); }
      else if (age <= MOTION.ghostMs) { const p = this.predict(t, tc); this.ghosts.push({ id: t.id, side: t.side, x: p.x, y: p.y, age: Math.round(age) }); }
    }
    this.recent = this.recent.filter(e => tc - e.t < 1500);
    const act = [...this.tr.values()].filter(t => t.seen === tc);
    this.sides(act); return act;
  }
  sides(act) { // الجانب "ثابت" لكل يد ولا يتبدل إلا إذا تبادلت اليدان مكانيهما بوضوح
    if (act.length === 2) { const [a, b] = act.sort((p, q) => p.sx - q.sx); if (b.sx - a.sx > 0.08 || !a.side || !b.side) { a.side = 'L'; b.side = 'R'; } }
    else if (act.length === 1) { const t = act[0]; if (!t.side || (t.side === 'L' && t.sx > 0.62) || (t.side === 'R' && t.sx < 0.38)) t.side = t.sx < 0.5 ? 'L' : 'R'; }
  }
  fill(t, d, tc, mirror, aspect) {
    const prev = t.c, pt = t.seen;
    if (tc > pt && prev) { const dt = (tc - pt) / 1000, vx = (d.c.x - prev.x) / dt, vy = (d.c.y - prev.y) / dt, sp = hyp(vx, vy), k = sp > 3 ? 3 / sp : 1; t.v = { x: t.v.x * 0.4 + vx * k * 0.6, y: t.v.y * 0.4 + vy * k * 0.6 }; }
    t.seen = tc; t.lm = d.lm; t.wl = d.wl; t.h = d.h; t.score = d.sc; t.c = d.c; t.sx = mirror ? 1 - d.c.x : d.c.x;
    const bb = bbox(d.lm); t.edge = bb[0] < EDGE || bb[1] > 1 - EDGE || bb[2] < EDGE || bb[3] > 1 - EDGE;
    const al = t.motion && t.motion.cls === 'fast' ? 0.95 : 0.6;               // تنعيم العرض يخف عند الحركة السريعة لتقليل التأخر
    t.ds = t.ds ? t.ds.map((p, i) => ({ x: p.x + (d.lm[i].x - p.x) * al, y: p.y + (d.lm[i].y - p.y) * al, z: p.z + ((d.lm[i].z || 0) - p.z) * al })) : d.lm.map(p => ({ x: p.x, y: p.y, z: p.z || 0 }));
    const m = d.wl.length === 21 ? metrics(d.wl) : null, raw = m ? classify(m) : 'other', sm = t.sm.push(raw);
    t.pose = { name: sm.name, conf: sm.conf, raw, m: m || { thumb: 0, index: 0, middle: 0, ring: 0, pinky: 0, pinch: 0, ball: 0, spread: 0, nz: 0, palm: 0 } };
    const sc = hyp((d.lm[0].x - d.lm[9].x) * aspect, d.lm[0].y - d.lm[9].y) || 1e-3;
    t.size = sc; t.motion = t.mo.push(tc / 1000, t.sx * aspect, d.c.y, sc);
  }
}
