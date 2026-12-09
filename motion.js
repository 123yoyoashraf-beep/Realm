// الطبقة 2 من الإيماءات: الحركة عبر الزمن (ثابتة / بطيئة / سريعة) + مقاييس خام للرمي والدوران.
// المرحلة 1 تقيس وتعرض فقط؛ تعريف إيماءات "رمي" و"دوران" النهائية يأتي في المرحلة 2 بعد ضبطها على تسجيلاتك.
import { MOTION as C } from './config.js';
export class MotionTracker {
  constructor() { this.s = []; this.cls = 'static'; this.sp = 0; }
  // t بالثواني، x,y إحداثيات الشاشة بوحدات متساوية الأبعاد، sc حجم الكف بنفس الوحدات
  push(t, x, y, sc) {
    const s = this.s; s.push({ t, x, y, sc }); while (s.length && t - s[0].t > C.window) s.shift();
    const n = s.length, last = s[n - 1], m = { speed: 0, vx: 0, vy: 0, dir: 0, scale: 0, peak: 0, turns: 0, radius: 0, straight: 0, cls: this.cls };
    if (n < 2) return m;
    let i0 = n - 1; while (i0 > 0 && t - s[i0 - 1].t <= 0.15) i0--;
    const a = s[i0], dt = last.t - a.t;
    if (dt > 0) { const ms = (a.sc + last.sc) / 2; m.vx = (last.x - a.x) / dt / ms; m.vy = (last.y - a.y) / dt / ms; m.speed = Math.hypot(m.vx, m.vy); m.dir = Math.atan2(m.vy, m.vx) * 180 / Math.PI; }
    let j = n - 1; while (j > 0 && t - s[j - 1].t <= 0.25) j--;
    if (last.t > s[j].t) m.scale = Math.log(last.sc / s[j].sc) / (last.t - s[j].t) * 100; // % نمو حجم الكف في الثانية (اقتراب من الكاميرا)
    for (let k = 1; k < n; k++) if (t - s[k].t <= 0.5) { const d = s[k].t - s[k - 1].t; if (d > 0) m.peak = Math.max(m.peak, Math.hypot(s[k].x - s[k - 1].x, s[k].y - s[k - 1].y) / d / s[k].sc); }
    if (n >= 8) { // الدوران: مجموع زاوية المسار حول مركزه (موجب = مع عقارب الساعة كما تراها على الشاشة)
      const cx = s.reduce((q, o) => q + o.x, 0) / n, cy = s.reduce((q, o) => q + o.y, 0) / n, ms = s.reduce((q, o) => q + o.sc, 0) / n;
      let tot = 0, pa = null, rs = 0, rc = 0, path = 0;
      for (let k = 0; k < n; k++) {
        const dx = s[k].x - cx, dy = s[k].y - cy, r = Math.hypot(dx, dy);
        if (k) path += Math.hypot(s[k].x - s[k - 1].x, s[k].y - s[k - 1].y);
        if (r < 0.25 * ms) continue;
        const an = Math.atan2(dy, dx); if (pa !== null) { let d = an - pa; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; tot += d; }
        pa = an; rs += r; rc++;
      }
      m.turns = tot / (2 * Math.PI); m.radius = rc ? rs / rc / ms : 0;
      m.straight = path > 0 ? Math.hypot(last.x - s[0].x, last.y - s[0].y) / path : 0; // قريب من 1 = حركة مستقيمة (رمية)
    }
    this.sp = this.sp * 0.5 + m.speed * 0.5; m.speed = this.sp;
    const h = this.cls, sp = this.sp; let c;
    if (sp >= C.fastMin || (h === 'fast' && sp > C.fastMin * 0.6)) c = 'fast';
    else if (sp >= C.staticMax || (h !== 'static' && sp > C.staticMax * 0.7)) c = 'slow'; else c = 'static';
    this.cls = c; m.cls = c; return m;
  }
}
