// تحميل MediaPipe HandLandmarker (يدان) وربط كل يد بمسار ثابت (id) عبر الإطارات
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
const ctr = l => [0, 5, 9, 13, 17].reduce((s, i) => ({ x: s.x + l[i].x / 5, y: s.y + l[i].y / 5 }), { x: 0, y: 0 });

export class HandTracker {
  constructor() { this.tr = new Map(); this.nid = 1; }
  reset() { this.tr.clear(); }
  update(res, now, mirror, aspect) {
    const L = res.landmarks || [], W = res.worldLandmarks || [], H = res.handedness || res.handednesses || [];
    const dets = L.map((l, i) => ({ lm: l, wl: (W[i] || []).map(P), h: H[i] && H[i][0] ? H[i][0].categoryName : '?', sc: H[i] && H[i][0] ? H[i][0].score : 0, c: ctr(l) }));
    const pairs = []; for (const t of this.tr.values()) dets.forEach((d, i) => pairs.push([Math.hypot(t.c.x - d.c.x, t.c.y - d.c.y), t.id, i]));
    pairs.sort((a, b) => a[0] - b[0]);
    const usedT = new Set(), usedD = new Set();
    for (const [d, id, i] of pairs) { if (d > 0.3 || usedT.has(id) || usedD.has(i)) continue; usedT.add(id); usedD.add(i); this.fill(this.tr.get(id), dets[i], now, mirror, aspect); }
    dets.forEach((d, i) => { if (usedD.has(i)) return; const t = { id: this.nid++, sm: new PoseSmoother(), mo: new MotionTracker(), c: d.c, seen: now, ds: null }; this.tr.set(t.id, t); this.fill(t, d, now, mirror, aspect); });
    for (const [id, t] of this.tr) if (now - t.seen > MOTION.lostMs) this.tr.delete(id);
    const act = [...this.tr.values()].filter(t => t.seen === now).sort((a, b) => a.sx - b.sx);
    act.forEach((t, i) => { t.side = act.length === 2 ? (i ? 'R' : 'L') : (t.sx < 0.5 ? 'L' : 'R'); });
    return act;
  }
  fill(t, d, now, mirror, aspect) {
    t.seen = now; t.lm = d.lm; t.wl = d.wl; t.h = d.h; t.score = d.sc; t.c = d.c; t.sx = mirror ? 1 - d.c.x : d.c.x;
    t.ds = t.ds ? t.ds.map((p, i) => ({ x: p.x + (d.lm[i].x - p.x) * 0.6, y: p.y + (d.lm[i].y - p.y) * 0.6, z: p.z + ((d.lm[i].z || 0) - p.z) * 0.6 })) : d.lm.map(p => ({ x: p.x, y: p.y, z: p.z || 0 }));
    const m = d.wl.length === 21 ? metrics(d.wl) : null;
    const sm = t.sm.push(m ? classify(m) : 'other');
    t.pose = { name: sm.name, conf: sm.conf, m: m || { thumb: 0, index: 0, middle: 0, ring: 0, pinky: 0, pinch: 0, ball: 0, spread: 0, nz: 0 } };
    const sc = Math.hypot((d.lm[0].x - d.lm[9].x) * aspect, d.lm[0].y - d.lm[9].y) || 1e-3;
    t.motion = t.mo.push(now / 1000, t.sx * aspect, d.c.y, sc);
  }
}
