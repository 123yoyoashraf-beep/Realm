// محرك الإيماءات العام (الطبقة 3). نوعان: "hold" = ثبات وضعية مدة كافية، و"seq" = ثبات ثم حركة خلال نافذة زمنية (مثل قبضة ← رمي).
// يعتمد زمن التقاط الإطار (بالميلي ثانية) لا عدد الإطارات، فيعمل بنفس الدقة على 15 أو 30 إطاراً/ث.
// لإضافة إيماءة جديدة (مثل المسدس) عرّفها في gestures.js فقط. الأحداث: arming, start, ready, fire, end, reject, cancel.
const fresh = () => ({ ph: 'idle', t0: 0, tf: 0, tw: 0, cd: 0, started: false, ready: false, last: 0, ch: 0 });
export class GestureEngine {
  constructor(defs) { this.defs = [...defs].sort((a, b) => (b.priority || 0) - (a.priority || 0)); this.st = new Map(); this.log = []; }
  S(d, h) { const k = d.name + ':' + h; let s = this.st.get(k); if (!s) { s = fresh(); this.st.set(k, s); } return s; }
  // samples: [{id, side, raw, pose, mo, c, m, edge}]
  update(samples, t) {
    const ev = [], by = new Map(samples.map(s => [s.id, s])), claimed = new Set();
    for (const d of this.defs) {
      if (d.scope === 'both') {
        const a = samples.find(s => s.side === 'L'), b = samples.find(s => s.side === 'R'), pair = a && b && a.id !== b.id ? [a, b] : null, st = this.S(d, '*');
        this.hold(d, st, pair ? !!d.cond(a, b, t) : false, t, ev, pair ? [a.id, b.id] : []);
        if (st.ph !== 'idle' && pair) pair.forEach(p => claimed.add(p.id));          // الإيماءة ثنائية اليد تحجز اليدين فتُلغى إيماءات اليد الواحدة
      } else {
        for (const [k, st] of this.st) { if (!k.startsWith(d.name + ':') || k.endsWith(':*')) continue; const id = +k.split(':')[1]; if (!by.has(id)) { this.step(d, st, id, null, t, ev); if (st.ph === 'idle' && t - st.last > 800) this.st.delete(k); } }
        for (const s of samples) {
          const st = this.S(d, s.id);
          if (claimed.has(s.id)) { if (st.ph !== 'idle') { st.ph = 'idle'; st.started = false; ev.push({ g: d.name, ev: 'cancel', reason: 'preempted', hand: s.id }); } continue; }
          this.step(d, st, s.id, s, t, ev);
        }
      }
    }
    for (const e of ev) { e.t = e.t || t; this.log.push(e); } if (this.log.length > 60) this.log.splice(0, this.log.length - 60);
    return ev;
  }
  hold(d, st, c, t, ev, ids) {
    const E = e => ev.push({ g: d.name, hand: ids.length === 1 ? ids[0] : ids, t, ...e });
    if (st.ph === 'idle') { if (c && t >= st.cd) { st.ph = 'arming'; st.t0 = t; E({ ev: 'arming' }); } }
    else if (st.ph === 'arming') { if (!c) st.ph = 'idle'; else if (t - st.t0 >= d.enterMs) { st.ph = 'active'; st.tf = 0; E({ ev: 'start' }); } }
    else if (st.ph === 'active') { if (c) st.tf = 0; else { if (!st.tf) st.tf = t; if (t - st.tf >= d.exitMs) { st.ph = 'idle'; st.cd = t + (d.cooldownMs || 0); E({ ev: 'end', reason: 'released' }); } } }
  }
  step(d, st, id, s, t, ev) {
    st.last = t; const cond = d.kind === 'seq' ? d.hold.cond : d.cond, c = s ? !!cond(s, t) : false;
    if (d.kind === 'hold') return this.hold(d, st, c, t, ev, [id]);
    const H = d.hold, T = d.then, E = (e, x) => ev.push({ g: d.name, ev: e, hand: id, t, ...x });
    if (st.ph === 'idle') { if (c && t >= st.cd) { st.ph = 'hold'; st.t0 = t; st.tf = 0; st.started = st.ready = false; E('arming'); } }
    else if (st.ph === 'hold') {
      if (c) { st.tf = 0; const du = t - st.t0; if (!st.started && du >= H.enterMs) { st.started = true; E('start'); } if (st.started && !st.ready && du >= H.minMs) { st.ready = true; E('ready'); } }
      else {
        if (!st.tf) st.tf = t;
        // رمية فورية: شحن كافٍ + خرجت اليد من القبضة بحركة سريعة => أطلق الآن دون انتظار فترة تأكيد الخروج (زمن استجابة أقل، ويعمل على معدلات أخذ منخفضة)
        if (st.ready && s && T.cond(s, t)) { E('fire', { data: { charge: Math.min(1, (st.tf - st.t0) / (H.fullMs || 1000)), peak: s.mo.peak, c: s.c } }); st.ph = 'idle'; st.started = false; st.cd = t + (d.cooldownMs || 0); return; }
        if (t - st.tf >= H.exitMs) {
          const du = st.tf - st.t0;
          if (st.ready) { st.ph = 'window'; st.tw = st.tf; st.ch = Math.min(1, du / (H.fullMs || 1000)); }
          else { if (st.started) E('reject', { reason: 'hold-short', data: { ms: Math.round(du) } }); st.ph = 'idle'; st.started = false; }
        }
      }
    } else if (st.ph === 'window') {
      if (!s) { st.ph = 'idle'; st.started = false; E('reject', { reason: 'hand-lost' }); return; }
      if (c) { st.ph = 'hold'; st.t0 = t; st.tf = 0; st.started = true; st.ready = false; }                          // قبض من جديد = شحن جديد
      else if (T.cond(s, t)) { E('fire', { data: { charge: st.ch, peak: s.mo.peak, c: s.c } }); st.ph = 'idle'; st.started = false; st.cd = t + (d.cooldownMs || 0); }
      else if (t - st.tw > T.windowMs) { E('reject', { reason: 'throw-too-slow', data: { peak: +s.mo.peak.toFixed(1) } }); st.ph = 'idle'; st.started = false; }
    }
  }
  // تقدّم الإيماءة 0..1 (للتغذية البصرية الفورية)
  prog(name, hand, t) {
    const d = this.defs.find(x => x.name === name), st = this.st.get(name + ':' + hand); if (!d || !st) return 0;
    if (d.kind === 'seq') return st.ph === 'hold' && st.started ? Math.min(1, (t - st.t0) / (d.hold.fullMs || 1000)) : st.ph === 'window' ? st.ch : 0;
    return st.ph === 'arming' ? Math.min(1, (t - st.t0) / d.enterMs) : st.ph === 'active' ? 1 : 0;
  }
  snapshot() { return [...this.st].map(([k, s]) => ({ k, ph: s.ph, started: s.started, ready: s.ready })).filter(x => x.ph !== 'idle'); }
}
