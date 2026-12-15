// اختبار المقارنة: يجرّب عدة إعدادات (دقة × stride) بنفس حركتك ويقيس الأداء الحقيقي على الهاتف
import { BENCH } from './config.js';
const sleep = ms => new Promise(r => setTimeout(r, ms));
export async function runBench(api, prog, cfg = BENCH) {
  const out = [], n = cfg.trials.length;
  for (let i = 0; i < n; i++) {
    const [res, stride] = cfg.trials[i]; prog({ i, n, res, stride, phase: 'prep', left: 0 });
    await api.apply(res, stride); if (api.cancelled()) break;
    let t = performance.now(); while (performance.now() - t < cfg.settle && !api.cancelled()) { prog({ i, n, res, stride, phase: 'settle', left: cfg.settle - (performance.now() - t) }); await sleep(100); }
    const a = api.mark(), ts = performance.now();
    while (performance.now() - ts < cfg.measure && !api.cancelled()) { prog({ i, n, res, stride, phase: 'measure', left: cfg.measure - (performance.now() - ts), live: api.live() }); await sleep(150); }
    if (api.cancelled()) break;
    out.push({ res, stride, ...api.summary(ts, performance.now(), stride, a) });
  }
  return out;
}
// الأفضل = أعلى معدل تتبع مع عقوبة لغياب اليد أو الفجوات الكبيرة (تتجاوز 150ms)
export function recommend(rs) {
  let bi = -1, bs = -1;
  rs.forEach((r, i) => { const s = r.detRate * Math.min(1, r.presence / 80) * (r.gapP95 > 150 ? 0.7 : 1); r.score = Math.round(s * 10) / 10; if (s > bs) { bs = s; bi = i; } });
  return bi;
}
export const LTR = s => '\u2066' + s + '\u2069';
export const lineOf = r => LTR(r.res.replace('x', '×')) + ' · stride ' + r.stride + ' → تتبع ' + r.detRate + '/ث (كاميرا ' + r.camRate + ') · استدلال ' + r.infMean + 'ms (p95 ' + r.infP95 + ') · فجوة p95 ' + r.gapP95 + 'ms (أقصى ' + r.gapMax + ') · اليد ' + r.presence + '% · أقصى سرعة ' + r.maxSpeed + ' · فقد ' + r.lost + '/ظل ' + r.ghostSaves + '/تبدّل ' + r.idSwitch;
export const benchText = (rs, bi) => rs.map((r, i) => (i === bi ? '★ ' : '  ') + lineOf(r)).join('\n') + (bi >= 0 ? '\nالأفضل: ' + LTR(rs[bi].res.replace('x', '×')) + ' · stride ' + rs[bi].stride : '');
