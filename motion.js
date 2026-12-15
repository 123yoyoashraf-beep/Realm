// الطبقة 2: الحركة عبر الزمن. تعتمد زمن التقاط الإطار الحقيقي (وليس زمن المعالجة) وتلتقط الحركة السريعة حتى مع عيّنات متباعدة.
import { MOTION as C } from './config.js';
export class MotionTracker {
  constructor() { this.s = []; this.cls = 'static'; this.fastT = -1e9; }
  // t بالثواني (زمن التقاط الإطار)، x,y إحداثيات الشاشة بوحدات متساوية، sc حجم الكف بنفس الوحدات. العينات الحقيقية فقط (لا الظل).
  push(t, x, y, sc) {
    const s = this.s; s.push({ t, x, y, sc }); while (s.length > 2 && t - s[0].t > C.window) s.shift();
    const n = s.length, last = s[n - 1], m = { speed: 0, vx: 0, vy: 0, dir: 0, scale: 0, peak: 0, v: 0, turns: 0, radius: 0, straight: 0, cls: this.cls };
    if (n < 2) return m;
    let i0 = n - 2; while (i0 > 0 && t - s[i0 - 1].t <= C.speedWin) i0--;          // نافذة السرعة، وبحد أدنى آخر عينتين
    const a = s[i0], dt = last.t - a.t, ms = (a.sc + last.sc) / 2;
    if (dt > 0) { m.vx = (last.x - a.x) / dt / ms; m.vy = (last.y - a.y) / dt / ms; m.speed = Math.hypot(m.vx, m.vy); m.dir = Math.atan2(m.vy, m.vx) * 180 / Math.PI; }
    for (let k = 1; k < n; k++) if (s[k].t >= t - C.peakWin) { const d = s[k].t - s[k - 1].t; if (d > 0) m.peak = Math.max(m.peak, Math.hypot(s[k].x - s[k - 1].x, s[k].y - s[k - 1].y) / d / ((s[k].sc + s[k - 1].sc) / 2)); }
    // تمدد الحجم (تقدير تقريبي للاقتراب من الكاميرا): وسيط 3 عينات لتقليل الضجيج. تجريبي.
    const med = i => { const a1 = s[Math.max(0, i - 1)].sc, b1 = s[i].sc, c1 = s[Math.min(n - 1, i + 1)].sc; return Math.max(Math.min(a1, b1), Math.min(Math.max(a1, b1), c1)); };
    let j = n - 1; while (j > 0 && t - s[j - 1].t <= 0.25) j--;
    if (last.t > s[j].t) m.scale = Math.log(med(n - 1) / med(j)) / (last.t - s[j].t) * 100;
    if (n >= 6) {                                                                   // دوران المسار (موجب = مع عقارب الساعة كما تراها على الشاشة)
      const cx = s.reduce((q, o) => q + o.x, 0) / n, cy = s.reduce((q, o) => q + o.y, 0) / n, mx = s.reduce((q, o) => q + o.sc, 0) / n;
      let tot = 0, pa = null, rs = 0, rc = 0, path = 0;
      for (let k = 0; k < n; k++) {
        const dx = s[k].x - cx, dy = s[k].y - cy, r = Math.hypot(dx, dy); if (k) path += Math.hypot(s[k].x - s[k - 1].x, s[k].y - s[k - 1].y);
        if (r < 0.25 * mx) continue; const an = Math.atan2(dy, dx);
        if (pa !== null) { let d = an - pa; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; tot += d; } pa = an; rs += r; rc++;
      }
      m.turns = tot / (2 * Math.PI); m.radius = rc ? rs / rc / mx : 0; m.straight = path > 0 ? Math.hypot(last.x - s[0].x, last.y - s[0].y) / path : 0;
    }
    const v = Math.max(m.speed, m.peak * 0.85); m.v = v;                            // "سريعة" إذا بلغت السرعة أو الذروة الحد، وتثبت 250ms لمنع الوميض
    if (v >= C.fastMin) { this.cls = 'fast'; this.fastT = t; }
    else if (this.cls === 'fast' && t - this.fastT < 0.25) { /* تثبيت */ }
    else if (v >= C.staticMax || (this.cls !== 'static' && v > C.staticMax * 0.7)) this.cls = 'slow'; else this.cls = 'static';
    m.cls = this.cls; return m;
  }
}
