// الطبقة 1 من الإيماءات: الأوضاع الثابتة (إطار واحد). مبنية على زوايا المفاصل من إحداثيات العالم (بالمتر)
// فلا تتأثر بحجم اليد أو بُعدها عن الكاميرا ولا بدورانها.
import { sub, dist, cross, len, angle, clamp } from './mathutil.js';
const FING = { index: [5,6,7,8], middle: [9,10,11,12], ring: [13,14,15,16], pinky: [17,18,19,20] };
export const POSE_NAMES = { open: 'كف مفتوحة', fist: 'قبضة', point: 'إشارة بالسبابة', peace: 'علامة V', pinch: 'قرصة', other: 'غير محددة', none: '—' };
const bend = (a, b, c) => angle(sub(b, a), sub(c, b)); // 0 = مستقيم، يزيد مع الانحناء

// w = 21 نقطة [x,y,z] (worldLandmarks). يرجع قيم 0..1 لتمدد كل إصبع ومقاييس مساعدة
export function metrics(w) {
  const palm = dist(w[0], w[9]) || 1e-6, m = { palm };
  for (const k in FING) { const [a, b, c, d] = FING[k]; m[k] = clamp(1 - (bend(w[a], w[b], w[c]) + 0.6 * bend(w[b], w[c], w[d]) - 15) / 115, 0, 1); }
  m.thumb = clamp(1 - (bend(w[1], w[2], w[3]) + bend(w[2], w[3], w[4]) - 20) / 80, 0, 1);
  m.pinch = dist(w[4], w[8]) / palm;                       // المسافة بين رأس الإبهام والسبابة / حجم الكف
  const tips = [4, 8, 12, 16, 20], c = [0, 1, 2].map(i => tips.reduce((s, t) => s + w[t][i], 0) / 5);
  m.ball = tips.reduce((s, t) => s + dist(w[t], c), 0) / 5 / palm; // تقارب رؤوس الأصابع (للمرحلة 2: شكل الكرة)
  m.spread = angle(sub(w[5], w[0]), sub(w[17], w[0]));     // انفراج الأصابع
  const n = cross(sub(w[5], w[0]), sub(w[17], w[0])); m.nz = n[2] / (len(n) || 1); // اتجاه الكف (للمرحلة 2)
  return m;
}
export function classify(m) {
  const { index: i, middle: d, ring: r, pinky: p } = m;
  if (m.pinch < 0.3 && i > 0.15 && i < 0.95 && d > 0.3) return 'pinch';
  if (i > 0.7 && d > 0.7 && r > 0.7 && p > 0.7) return 'open';
  if (i < 0.35 && d < 0.35 && r < 0.35 && p < 0.35) return 'fist';
  if (i > 0.7 && d < 0.4 && r < 0.4 && p < 0.4) return 'point';
  if (i > 0.7 && d > 0.7 && r < 0.4 && p < 0.4) return 'peace';
  return 'other';
}
// تثبيت التسمية عبر عدة إطارات (تصويت + تأخير التبديل) لمنع الوميض
export class PoseSmoother {
  constructor(n = 7) { this.n = n; this.q = []; this.cur = 'none'; }
  push(raw) {
    this.q.push(raw); if (this.q.length > this.n) this.q.shift();
    const c = {}; for (const x of this.q) c[x] = (c[x] || 0) + 1;
    let best = 'other', bc = 0; for (const k in c) if (c[k] > bc) { bc = c[k]; best = k; }
    if (best !== this.cur && (bc >= 4 || this.cur === 'none')) this.cur = best;
    return { name: this.cur, conf: (c[this.cur] || 0) / this.q.length };
  }
}
