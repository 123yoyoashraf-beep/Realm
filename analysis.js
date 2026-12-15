// تحليل التسجيل داخل الجهاز (نفس منطق التحليل اليدوي). دوال نقية تُختبر آلياً.
import { MOTION as C } from './config.js';
const q = (a, p) => a.length ? a.slice().sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * p))] : 0;
const ctr = h => { const l = h.lm; return [0, 5, 9, 13, 17].reduce((s, i) => [s[0] + l[3 * i] / 5, s[1] + l[3 * i + 1] / 5], [0, 0]); };
const edgeOf = h => { let a = 9, b = -9, c = 9, d = -9; for (let i = 0; i < h.lm.length; i += 3) { a = Math.min(a, h.lm[i]); b = Math.max(b, h.lm[i]); c = Math.min(c, h.lm[i + 1]); d = Math.max(d, h.lm[i + 1]); } return a < .03 || b > .97 || c < .03 || d > .97; };
export function analyze(frames, cam) {
  const asp = cam && cam.w && cam.h ? cam.w / cam.h : 4 / 3, n = frames.length, out = { frames: n };
  if (n < 2) return out;
  const dur = (frames[n - 1].t - frames[0].t) / 1000, dts = []; for (let i = 1; i < n; i++) dts.push(frames[i].t - frames[i - 1].t);
  out.durS = +dur.toFixed(2); out.detRate = +(n / dur).toFixed(1); out.dtMedian = Math.round(q(dts, .5)); out.dtP95 = Math.round(q(dts, .95)); out.dtMax = Math.max(...dts);
  out.gaps100 = dts.filter(x => x > 100).length; out.gaps200 = dts.filter(x => x > 200).length;
  out.handsHist = { 0: 0, 1: 0, 2: 0 }; frames.forEach(f => { out.handsHist[Math.min(2, f.hands.length)]++; });
  // فترات اختفاء اليد
  out.dropouts = []; for (let i = 0; i < n; i++) if (!frames[i].hands.length) { let j = i; while (j + 1 < n && !frames[j + 1].hands.length) j++;
    let pre = null, post = null; for (let k = i - 1; k >= 0; k--) if (frames[k].hands.length) { pre = frames[k].hands[0]; break; } for (let k = j + 1; k < n; k++) if (frames[k].hands.length) { post = frames[k].hands[0]; break; }
    out.dropouts.push({ t0: frames[i].t, t1: frames[j].t, frames: j - i + 1, nearEdge: pre ? edgeOf(pre) : null, lastPose: pre ? pre.pose : null }); i = j; }
  let hf = 0, ef = 0; const pose = {}, cls = {}; const tracks = {};
  frames.forEach(f => f.hands.forEach(h => { hf++; if (edgeOf(h)) ef++; pose[h.pose] = (pose[h.pose] || 0) + 1; cls[h.mo.cls] = (cls[h.mo.cls] || 0) + 1; (tracks[h.id] = tracks[h.id] || []).push([f.t, h]); }));
  out.handFrames = hf; out.edgePct = hf ? Math.round(ef / hf * 100) : 0; out.pose = pose; out.cls = cls; out.tracks = Object.keys(tracks).length;
  // السرعة الخام بين إطارين متتاليين لنفس المسار (كف/ثانية)
  const sp = []; out.peaks = [];
  for (const id in tracks) { const s = tracks[id];
    for (let i = 1; i < s.length; i++) { const dt = (s[i][0] - s[i - 1][0]) / 1000; if (dt <= 0) continue; const c0 = ctr(s[i - 1][1]), c1 = ctr(s[i][1]), l = s[i][1].lm;
      const pw = Math.hypot((l[0] - l[27]) * asp, l[1] - l[28]) || 1e-3, dx = (c1[0] - c0[0]) * asp, dy = c1[1] - c0[1], v = Math.hypot(dx, dy) / dt / pw; sp.push(v); out.peaks.push({ t: s[i][0], id: +id, speed: +v.toFixed(1), dtMs: Math.round(dt * 1000), pose: s[i][1].pose, dirDeg: Math.round(Math.atan2(dy, dx) * 180 / Math.PI) }); } }
  out.speedMedian = +q(sp, .5).toFixed(2); out.speedP95 = +q(sp, .95).toFixed(1); out.speedMax = +Math.max(0, ...sp).toFixed(1); out.fastFrames = sp.filter(v => v >= C.fastMin).length;
  out.peaks = out.peaks.sort((a, b) => b.speed - a.speed).filter((p, i, arr) => arr.findIndex(o => Math.abs(o.t - p.t) < 400) === i).slice(0, 3);
  return out;
}
export const summaryLines = a => a.frames < 2 ? ['تسجيل قصير جداً'] : [
  a.durS + ' ث · ' + a.frames + ' إطار · تتبع ' + a.detRate + '/ث · فاصل وسطي ' + a.dtMedian + 'ms (p95 ' + a.dtP95 + ' · أقصى ' + a.dtMax + ')',
  'ثغرات >100ms: ' + a.gaps100 + ' · >200ms: ' + a.gaps200 + ' · بدون يد: ' + a.handsHist[0] + ' إطار · يد واحدة: ' + a.handsHist[1] + ' · يدان: ' + a.handsHist[2],
  'اختفاء اليد: ' + a.dropouts.length + ' مرة' + (a.dropouts.length ? ' (عند الحافة ' + a.dropouts.filter(d => d.nearEdge).length + '، وسط الصورة ' + a.dropouts.filter(d => !d.nearEdge).length + '، أطولها ' + Math.max(...a.dropouts.map(d => d.frames)) + ' إطار)' : '') + ' · على الحافة: ' + a.edgePct + '% من إطارات اليد',
  'السرعة (كف/ث): وسيط ' + a.speedMedian + ' · p95 ' + a.speedP95 + ' · أقصى ' + a.speedMax + ' · إطارات سريعة: ' + a.fastFrames,
  'أسرع لحظات: ' + (a.peaks.length ? a.peaks.map(p => (p.t / 1000).toFixed(1) + 'ث=' + p.speed).join(' · ') : '—')];
