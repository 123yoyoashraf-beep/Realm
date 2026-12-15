// سجل الأداء: يقيس معدل الكاميرا والتتبع وزمن الاستدلال والفجوات وظهور اليد
const q = (a, p) => a.length ? a.slice().sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * p))] : 0;
const avg = a => a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0;
const r1 = x => Math.round(x * 10) / 10;
export class PerfLog {
  constructor() { this.det = []; this.cam = []; this.max = 4000; }
  addCam(tc) { this.cam.push(tc); if (this.cam.length > this.max) this.cam.shift(); }
  addDet(r) { this.det.push(r); if (this.det.length > this.max) this.det.shift(); }
  // نافذة [t0,t1) بزمن performance.now. a,b = لقطتا إحصاءات المتتبع قبل/بعد النافذة
  summary(t0, t1, stride, a, b) {
    const d = this.det.filter(x => x.tc >= t0 && x.tc < t1), c = this.cam.filter(x => x >= t0 && x < t1), dur = Math.max(0.001, (t1 - t0) / 1000);
    const gaps = []; for (let i = 1; i < d.length; i++) gaps.push(d[i].tc - d[i - 1].tc);
    const inf = d.map(x => x.inf), pres = d.filter(x => x.n > 0).length, two = d.filter(x => x.n > 1).length;
    const camRate = c.length / dur, detRate = d.length / dur;
    return { dur: r1(dur), camRate: r1(camRate), detRate: r1(detRate), eff: r1(camRate ? detRate / (camRate / stride) * 100 : 0), infMean: r1(avg(inf)), infP50: r1(q(inf, .5)), infP95: r1(q(inf, .95)), infMax: r1(Math.max(0, ...inf)),
      gapMean: Math.round(avg(gaps)), gapP95: Math.round(q(gaps, .95)), gapMax: Math.round(Math.max(0, ...gaps)), presence: d.length ? Math.round(pres / d.length * 100) : 0, twoHands: d.length ? Math.round(two / d.length * 100) : 0,
      maxSpeed: r1(Math.max(0, ...d.map(x => x.pk))), samples: d.length,
      lost: b && a ? b.lost - a.lost : 0, ghostSaves: b && a ? b.ghostSaves - a.ghostSaves : 0, idSwitch: b && a ? b.idSwitch - a.idSwitch : 0 };
  }
}
