// REALM Lab 1.1 — المنسّق الرئيسي: الكاميرا، التتبع، الأداء، المقارنة، التسجيل والتحليل، التشخيص
import { DEFAULTS, PRESETS, VERSION, LADDER, RES_OK, BENCH } from './config.js';
import { loadLandmarker, HandTracker } from './tracker.js';
import { Capture } from './capture.js';
import { PerfLog } from './perf.js';
import { runBench, recommend, benchText, LTR } from './bench.js';
import { analyze, summaryLines } from './analysis.js';
import { draw, videoRect } from './overlay.js';
import { POSE_NAMES } from './pose.js';

const $ = i => document.getElementById(i);
const S = { ...DEFAULTS }; try { Object.assign(S, JSON.parse(localStorage.getItem('realm.lab') || '{}')); } catch (e) {}
S.stride = Math.min(2, Math.max(1, +S.stride || 1)); if (!RES_OK.includes(S.res)) S.res = DEFAULTS.res; // stride لا يتجاوز 2 أبداً
const save = () => { try { localStorage.setItem('realm.lab', JSON.stringify(S)); } catch (e) {} };
const vid = $('vid'), ov = $('ov'), cx = ov.getContext('2d'), tracker = new HandTracker(), cap = new Capture(vid), perf = new PerfLog();
const errs = [], loadLog = [], perfEv = [], cnt = { r: 0, d: 0 }, fps = { r: 0, c: 0, d: 0, inf: 0 }, infA = [], auto = { hi: 0, cool: 0 };
let lm = null, delegate = '-', running = false, lastTs = 0, strideI = 0, camInfo = {}, tracks = [], rec = null, lastRec = null, benchActive = false, benchCancel = false, benchOut = null, game = null, gameOn = false, gameView = 'world';
addEventListener('error', e => errs.push(String(e.message))); addEventListener('unhandledrejection', e => errs.push(String(e.reason)));
const toast = t => { const e = $('toast'); e.textContent = t; e.style.opacity = 1; clearTimeout(toast.t); toast.t = setTimeout(() => e.style.opacity = 0, 2800); };
const pc = v => Math.round(v * 100), logPerf = t => { perfEv.push(Math.round(performance.now() / 1000) + 's ' + t); if (perfEv.length > 20) perfEv.shift(); };
$('ver').textContent = 'v' + VERSION;

/* ---------- البيئة والتشخيص ---------- */
function env() {
  let gpu = '-', gl2 = false, gl1 = false;
  try { const g2 = document.createElement('canvas').getContext('webgl2'); gl2 = !!g2; const g = g2 || document.createElement('canvas').getContext('webgl'); gl1 = !!g; const x = g && g.getExtension('WEBGL_debug_renderer_info'); if (x) gpu = g.getParameter(x.UNMASKED_RENDERER_WEBGL); } catch (e) {}
  return { secure: window.isSecureContext, media: !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia), gl2, gl1, gpu, cores: navigator.hardwareConcurrency || '?', mem: navigator.deviceMemory || '?', scr: screen.width + 'x' + screen.height + '@' + (devicePixelRatio || 1), ua: navigator.userAgent };
}
function renderChecks() {
  const e = env(), row = (ok, t) => `<li class="${ok ? 'ok' : 'bad'}">${t}</li>`;
  $('checks').innerHTML = row(e.secure, 'اتصال آمن (https): ' + (e.secure ? 'نعم' : 'لا — الكاميرا لن تعمل')) + row(e.media, 'واجهة الكاميرا: ' + (e.media ? 'متاحة' : 'غير متاحة')) +
    row(e.gl2 || e.gl1, 'WebGL: ' + (e.gl2 ? '2' : e.gl1 ? '1' : 'غير متاح') + (e.gpu !== '-' ? ' (' + e.gpu + ')' : '')) + row(true, 'المعالج: ' + e.cores + ' أنوية، ذاكرة ' + e.mem + 'GB');
  return e;
}
const diagText = () => { const e = env(); return ['REALM Lab v' + VERSION, 'secure=' + e.secure + ' media=' + e.media + ' webgl2=' + e.gl2 + ' gpu=' + e.gpu, 'cores=' + e.cores + ' mem=' + e.mem + ' screen=' + e.scr,
  'camera=' + JSON.stringify(camInfo) + ' captureTime=' + cap.hasCT, 'delegate=' + delegate + ' stride=' + S.stride + ' res=' + S.res + ' conf=' + S.minConf + ' auto=' + S.auto, 'fps render/cam/det=' + fps.r + '/' + fps.c + '/' + fps.d + ' inference=' + fps.inf + 'ms',
  'tracker=' + JSON.stringify(tracker.snapshot()), 'perfEvents=' + (perfEv.join(' | ') || 'none'), 'load=' + loadLog.join(' | '), 'errors=' + (errs.slice(-5).join(' || ') || 'none'), 'ua=' + e.ua].join('\n'); };

/* ---------- الكاميرا ---------- */
const CAM_ERR = { NotAllowedError: 'تم رفض إذن الكاميرا. اضغط أيقونة القفل بجانب الرابط ← الأذونات ← الكاميرا ← سماح، ثم أعد تحميل الصفحة.', NotFoundError: 'لا توجد كاميرا في الجهاز.', NotReadableError: 'الكاميرا مستخدمة من تطبيق آخر. أغلقه وأعد المحاولة.', OverconstrainedError: 'الدقة المطلوبة غير مدعومة. اختر دقة أقل.', SecurityError: 'المتصفح منع الكاميرا لأسباب أمان (تأكد أن الرابط https).' };
const camErr = e => (CAM_ERR[e && e.name] || 'تعذر تشغيل الكاميرا') + (e && e.name ? ' [' + e.name + ']' : '');
async function startCam() { camInfo = await cap.start(S.res, S.facing); tracker.reset(); applyView(); if (camInfo.h > camInfo.w) toast('الكاميرا تعطي صورة عمودية — قلّب الهاتف أفقياً'); }
function applyView() { vid.style.transform = S.mirror ? 'scaleX(-1)' : 'none'; vid.style.visibility = S.video ? 'visible' : 'hidden'; }
cap.onFrame = tc => { perf.addCam(tc); if (!running || !lm) return; if (++strideI >= S.stride) { strideI = 0; detect(tc); } };

/* ---------- التتبع (يُستدعى لكل إطار كاميرا حسب stride) ---------- */
function detect(tc) {
  const t0 = performance.now(); lastTs = Math.max(lastTs + 1, Math.round(tc)); let res;
  try { res = lm.detectForVideo(vid, lastTs); } catch (e) { errs.push('detect: ' + e.message); return; }
  const inf = performance.now() - t0; infA.push(inf); cnt.d++;
  tracks = tracker.update(res, tc, S.mirror, vid.videoWidth / vid.videoHeight);
  perf.addDet({ tc, inf, n: tracks.length, pk: tracks.reduce((m, h) => Math.max(m, h.motion.peak), 0) });
  if (rec) recFrame(tc, inf);
  if (gameOn && game) game.onFrame(tracks, tc);
}
function loop() {
  requestAnimationFrame(loop); cnt.r++;
  const W = ov.clientWidth, H = ov.clientHeight, d = Math.min(2, devicePixelRatio || 1);
  if (ov.width !== Math.round(W * d) || ov.height !== Math.round(H * d)) { ov.width = Math.round(W * d); ov.height = Math.round(H * d); }
  cx.setTransform(d, 0, 0, d, 0, 0);
  const rect = vid.videoWidth ? videoRect(vid.videoWidth, vid.videoHeight, W, H) : null;
  if (gameOn && game) game.frame(performance.now(), cx, W, H, rect);
  else draw(cx, W, H, rect, tracks, tracker.ghosts, { skeleton: S.skeleton, safe: S.safe, mirror: S.mirror });
}

/* ---------- بطاقات الأيدي والإحصاءات ---------- */
const CL = { static: 'ثابتة', slow: 'بطيئة', fast: 'سريعة' };
function cards() {
  const by = { L: null, R: null }, gh = { L: null, R: null }; tracks.forEach(t => by[t.side] = t); (tracker.ghosts || []).forEach(g => { if (g.side) gh[g.side] = g; });
  ['L', 'R'].forEach((s, i) => {
    const t = by[s], el = $('c' + i), nm = s === 'L' ? 'يسار الشاشة' : 'يمين الشاشة';
    if (!t) { el.className = 'hc off'; el.innerHTML = '<b>' + nm + '</b><div class="mu">' + (gh[s] ? 'ظل مؤقت #' + gh[s].id + ' (فُقدت منذ ' + gh[s].age + 'ms)' : 'لا توجد يد') + '</div>'; return; }
    const m = t.pose.m, mo = t.motion; el.className = 'hc ' + s;
    el.innerHTML = '<b>' + nm + '</b> <span class="mu">#' + t.id + ' · ' + t.h + ' ' + pc(t.score) + '%' + (t.edge ? ' · <span class="slow">على الحافة</span>' : '') + '</span><div class="pose">' + POSE_NAMES[t.pose.name] + ' <small>' + pc(t.pose.conf) + '%</small></div>' +
      '<div>الحركة: <b class="' + mo.cls + '">' + CL[mo.cls] + '</b> · سرعة ' + mo.speed.toFixed(1) + ' · ذروة ' + mo.peak.toFixed(1) + '</div>' +
      '<div class="mu">دوران ' + mo.turns.toFixed(2) + ' · اتجاه ' + Math.round(mo.dir) + '° · تمدد ' + Math.round(mo.scale) + '%/ث</div>' +
      '<div class="mu">إبهام ' + pc(m.thumb) + ' سبابة ' + pc(m.index) + ' وسطى ' + pc(m.middle) + ' بنصر ' + pc(m.ring) + ' خنصر ' + pc(m.pinky) + ' · قرصة ' + m.pinch.toFixed(2) + '</div>';
  });
}
let tk = performance.now(), cf0 = 0;
setInterval(() => {
  const n = performance.now(), d = (n - tk) / 1000; tk = n;
  fps.r = Math.round(cnt.r / d); fps.c = Math.round((cap.camFrames - cf0) / d); cf0 = cap.camFrames; fps.d = Math.round(cnt.d / d); fps.inf = infA.length ? Math.round(infA.reduce((a, b) => a + b, 0) / infA.length) : 0; cnt.r = cnt.d = 0; infA.length = 0;
  $('stats').textContent = 'عرض ' + fps.r + ' · كاميرا ' + fps.c + ' · تتبع ' + fps.d + ' · ' + fps.inf + 'ms';
  $('chips').textContent = 'أيدي ' + tracks.length + ' · ' + delegate + ' · ' + (camInfo.w ? LTR(camInfo.w + '×' + camInfo.h) : '—') + ' · stride ' + S.stride;
  if (!gameOn) cards(); adapt(); if (!$('panel').hidden) $('diag').textContent = diagText();
}, 500);
// خفض تلقائي: الدقة أولاً (سلّم الدقات)، وبعد أدنى دقة فقط stride=2، ولا يتجاوز 2 أبداً
function adapt() {
  if (!S.auto || !running || benchActive || !fps.d) return; if (performance.now() < auto.cool) return;
  if (fps.inf > 30) auto.hi++; else auto.hi = 0;
  if (auto.hi >= 4) {
    auto.hi = 0; const i = LADDER.indexOf(S.res);
    if (i >= 0 && i < LADDER.length - 1) { S.res = LADDER[i + 1]; logPerf('خفض الدقة إلى ' + S.res + ' (استدلال ' + fps.inf + 'ms)'); toast('الأداء بطيء: خُفضت الدقة إلى ' + LTR(S.res.replace('x', '×'))); startCam().catch(e => toast(camErr(e))); }
    else if (S.stride < 2) { S.stride = 2; logPerf('stride 2'); toast('أقل دقة وما زال بطيئاً: stride 2'); }
    else return; auto.cool = performance.now() + 4000; syncUI();
  }
}

/* ---------- التشغيل ---------- */
const LBL = { lib: 'مكتبة MediaPipe', wasm: 'ملفات التشغيل (WASM)', model: 'نموذج اليد وإنشاء المتتبع', 'gpu-fail': 'فشل المعالج GPU → التحويل إلى CPU' };
$('go').onclick = async () => {
  const lg = $('startLog'), say = t => lg.insertAdjacentHTML('beforeend', '<div>' + t + '</div>'); lg.innerHTML = ''; $('go').disabled = true; const e = renderChecks();
  if (!e.secure || !e.media) { say('<span class="bad">المتصفح يمنع الكاميرا لأن الصفحة ليست على https. افتح رابط GitHub Pages من كروم.</span>'); $('go').disabled = false; return; }
  try { await startCam(); say('الكاميرا: تمام (' + camInfo.w + '×' + camInfo.h + ')'); } catch (er) { errs.push(String(er)); say('<span class="bad">' + camErr(er) + '</span>'); $('go').disabled = false; return; }
  try { say('تحميل نموذج تتبع اليد... (أول مرة يحتاج إنترنت)'); const o = await loadLandmarker(S.delegate, +S.minConf, (n, ms) => { loadLog.push(n + '=' + ms + 'ms'); say('• ' + LBL[n] + (ms ? ' — ' + ms + 'ms' : '')); }); lm = o.lm; delegate = o.delegate; }
  catch (er) { errs.push(String(er)); say('<span class="bad">تعذر تحميل نموذج التتبع: ' + ((er && er.message) || er) + '<br>تأكد من الإنترنت ثم أعد المحاولة.</span>'); $('go').disabled = false; return; }
  running = true; $('start').hidden = true; $('go').disabled = false; try { await navigator.wakeLock.request('screen'); } catch (e2) {}
};
async function reloadLm() {
  running = false; try { lm && lm.close(); } catch (e) {} lm = null; toast('إعادة تحميل المتتبع...');
  try { const o = await loadLandmarker(S.delegate, +S.minConf, (n, ms) => loadLog.push(n + '=' + ms + 'ms')); lm = o.lm; delegate = o.delegate; running = true; tracker.reset(); toast('جاهز: ' + delegate); } catch (e) { errs.push(String(e)); toast('فشل إعادة التحميل: ' + e.message); }
}

/* ---------- الإعدادات ---------- */
const MAP = { sRes: ['res'], sFacing: ['facing'], sStride: ['stride', 1], sDel: ['delegate'], sConf: ['minConf', 1], kMirror: ['mirror'], kVideo: ['video'], kSkel: ['skeleton'], kSafe: ['safe'], kAuto: ['auto'], sGfx: ['gfx'] };
function syncUI() { for (const id in MAP) { const el = $(id), v = S[MAP[id][0]]; if (el.type === 'checkbox') el.checked = !!v; else el.value = String(v); } applyView(); save(); }
for (const id in MAP) $(id).onchange = () => {
  const [k, num] = MAP[id], el = $(id); S[k] = el.type === 'checkbox' ? el.checked : (num ? +el.value : el.value); if (k === 'stride') S.stride = Math.min(2, Math.max(1, S.stride)); save(); applyView();
  if ((k === 'res' || k === 'facing') && running) startCam().catch(e => toast(camErr(e)));
  if ((k === 'delegate' || k === 'minConf') && running) reloadLm(); if (k === 'stride') strideI = 0;
  if (k === 'gfx' && game) game.setQuality(S.gfx); if (k === 'mirror' && game) game.setMirror(S.mirror);
};
document.querySelectorAll('[data-p]').forEach(b => b.onclick = () => { Object.assign(S, PRESETS[b.dataset.p]); syncUI(); if (running) startCam().catch(e => toast(camErr(e))); toast('تم تطبيق الإعداد'); });
$('bSet').onclick = () => { syncUI(); $('panel').hidden = false; $('diag').textContent = diagText(); };
$('pClose').onclick = () => $('panel').hidden = true;
$('bFs').onclick = async () => { try { if (document.fullscreenElement) await document.exitFullscreen(); else { await document.documentElement.requestFullscreen(); try { await screen.orientation.lock('landscape'); } catch (e) {} } } catch (e) { toast('المتصفح لم يسمح بملء الشاشة'); } };
$('dCopy').onclick = async () => { try { await navigator.clipboard.writeText(diagText()); toast('تم نسخ التقرير'); } catch (e) { toast('تعذر النسخ، اضغط مطولاً على النص وانسخه'); } };
$('dClear').onclick = async () => { try { (await navigator.serviceWorker.getRegistrations()).forEach(r => r.unregister()); (await caches.keys()).forEach(k => caches.delete(k)); } catch (e) {} toast('تم المسح، أعد تحميل الصفحة'); setTimeout(() => location.reload(), 900); };

/* ---------- مشاركة/حفظ ملف JSON ---------- */
async function exportJson(obj, name, share) {
  const blob = new Blob([JSON.stringify(obj)], { type: 'application/json' }), file = new File([blob], name, { type: 'application/json' });
  if (share && navigator.canShare && navigator.canShare({ files: [file] })) { try { await navigator.share({ files: [file], title: 'REALM' }); return; } catch (er) { if (er.name === 'AbortError') return; } }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
const envShort = () => { const e = env(); return { ua: e.ua, gpu: e.gpu, scr: e.scr, cores: e.cores, mem: e.mem }; };

/* ---------- التسجيل والتحليل ---------- */
const r3 = v => Math.round(v * 1e3) / 1e3, r4 = v => Math.round(v * 1e4) / 1e4;
$('rGo').onclick = () => {
  if (!running) return toast('شغّل الكاميرا أولاً'); if (rec) return; $('panel').hidden = true; let c = 3; toast('يبدأ التسجيل بعد 3...');
  const iv = setInterval(() => { c--; if (c > 0) toast('يبدأ التسجيل بعد ' + c + '...'); else { clearInterval(iv); rec = { t0: null, label: $('rLabel').value.trim() || 'بدون اسم', max: +$('rDur').value, frames: [], events: [], a: tracker.snapshot(), ts: performance.now() }; tracker.drain(); $('recdot').hidden = false; $('rSt').textContent = 'جارٍ التسجيل...'; } }, 1000);
};
function recFrame(tc, inf) {
  if (rec.t0 === null) rec.t0 = tc; const ft = Math.round(tc - rec.t0); rec.events.push(...tracker.drain());
  rec.frames.push({ t: ft, inf: r3(inf), hands: tracks.map(h => ({ id: h.id, side: h.side, hd: h.h, sc: +h.score.toFixed(2), edge: h.edge ? 1 : 0, lm: h.lm.flatMap(p => [r3(p.x), r3(p.y), r3(p.z || 0)]), wl: h.wl.flatMap(p => p.map(r4)), pose: h.pose.name, raw: h.pose.raw, conf: +h.pose.conf.toFixed(2),
    mo: { cls: h.motion.cls, speed: r4(h.motion.speed), peak: r4(h.motion.peak), turns: r4(h.motion.turns), radius: r4(h.motion.radius), straight: r4(h.motion.straight), scale: r4(h.motion.scale), dir: Math.round(h.motion.dir) }, m: Object.fromEntries(Object.entries(h.pose.m).map(([k, v]) => [k, r4(v)])) })) });
  if (ft >= rec.max * 1000) stopRec();
}
function stopRec() {
  if (!rec) return; const r = rec; rec = null; r.events.push(...tracker.drain()); $('recdot').hidden = true;
  r.analysis = analyze(r.frames, camInfo); r.perf = perf.summary(r.ts, performance.now(), S.stride, r.a, tracker.snapshot()); lastRec = r;
  $('rSt').textContent = 'تم التسجيل: ' + r.frames.length + ' إطار (' + r.label + ')'; $('rSum').textContent = summaryLines(r.analysis).join('\n'); $('rShare').disabled = $('rSave').disabled = false; toast('انتهى التسجيل — افتح الإعدادات لرؤية التحليل');
}
$('recdot').onclick = stopRec;
const recObj = () => ({ app: 'REALM-lab', type: 'recording', version: VERSION, created: new Date().toISOString(), label: lastRec.label, camera: camInfo, settings: S, env: envShort(), perf: lastRec.perf, analysis: lastRec.analysis, events: lastRec.events, frames: lastRec.frames });
const recName = () => 'realm-' + lastRec.label.replace(/[^\w\u0600-\u06FF]+/g, '_') + '-' + Date.now() + '.json';
$('rShare').onclick = () => lastRec && exportJson(recObj(), recName(), true); $('rSave').onclick = () => lastRec && exportJson(recObj(), recName(), false);

/* ---------- اختبار مقارنة الأداء ---------- */
const benchApi = {
  apply: async (res, stride) => { S.res = res; S.stride = stride; strideI = 0; syncUI(); await startCam(); }, mark: () => tracker.snapshot(), live: () => ({ det: fps.d, inf: fps.inf, hands: tracks.length }),
  summary: (t0, t1, stride, a) => perf.summary(t0, t1, stride, a, tracker.snapshot()), cancelled: () => benchCancel
};
$('bGo').onclick = async () => {
  if (!running) return toast('شغّل الكاميرا أولاً'); if (benchActive) return;
  $('panel').hidden = true; benchActive = true; benchCancel = false; benchOut = null; const orig = { res: S.res, stride: S.stride }, cfg = { ...BENCH, ...(window.__benchCfg || {}) };
  $('bench').hidden = false; $('bRes').textContent = ''; ['bApply', 'bShare', 'bCopy'].forEach(i => $(i).hidden = true); $('bStop').textContent = 'إلغاء';
  const dur = Math.round((cfg.settle + cfg.measure) / 1000);
  const rs = await runBench(benchApi, p => { $('bMsg').textContent = 'المرحلة ' + (p.i + 1) + '/' + p.n + ': ' + LTR(p.res.replace('x', '×')) + ' · stride ' + p.stride + (p.phase === 'measure' ? ' — حرّك يدك بسرعة الآن (' + Math.ceil(p.left / 1000) + 'ث)' : p.phase === 'settle' ? ' — تجهيز...' : ' — تبديل الكاميرا...'); $('bLive').textContent = p.live ? 'مباشر: تتبع ' + p.live.det + '/ث · استدلال ' + p.live.inf + 'ms · أيدي ' + p.live.hands : ''; }, cfg);
  benchActive = false; const bi = rs.length ? recommend(rs) : -1;
  if (benchCancel || !rs.length) { Object.assign(S, orig); syncUI(); startCam().catch(() => {}); $('bench').hidden = true; toast('أُلغي الاختبار'); return; }
  benchOut = { rs, bi, orig }; Object.assign(S, orig); syncUI(); startCam().catch(() => {});
  $('bMsg').textContent = 'انتهى الاختبار (' + rs.length + ' مراحل)'; $('bLive').textContent = ''; $('bRes').textContent = benchText(rs, bi); ['bApply', 'bShare', 'bCopy'].forEach(i => $(i).hidden = false); $('bStop').textContent = 'إغلاق';
};
$('bStop').onclick = () => { if (benchActive) benchCancel = true; else $('bench').hidden = true; };
$('bApply').onclick = () => { if (!benchOut || benchOut.bi < 0) return; const b = benchOut.rs[benchOut.bi]; S.res = b.res; S.stride = b.stride; syncUI(); startCam().catch(e => toast(camErr(e))); toast('طُبّق: ' + LTR(b.res.replace('x', '×')) + ' · stride ' + b.stride); };
const benchObj = () => ({ app: 'REALM-lab', type: 'benchmark', version: VERSION, created: new Date().toISOString(), camera: camInfo, env: envShort(), delegate, best: benchOut.bi, results: benchOut.rs });
$('bShare').onclick = () => benchOut && exportJson(benchObj(), 'realm-benchmark-' + Date.now() + '.json', true);
$('bCopy').onclick = async () => { try { await navigator.clipboard.writeText(benchText(benchOut.rs, benchOut.bi) + '\n\n' + diagText()); toast('تم نسخ النتيجة'); } catch (e) { toast('تعذر النسخ'); } };

/* ---------- وضع اللعبة (نموذج تحكم ثلاثي الأبعاد) ---------- */
function gameBody() { document.body.classList.toggle('g', gameOn); document.body.classList.toggle('pip', gameOn && gameView === 'world'); $('bGame').textContent = gameOn ? 'المختبر' : 'وضع اللعبة'; $('bView').textContent = gameView === 'world' ? 'العرض: عالم' : 'العرض: كاميرا'; }
$('bGame').onclick = async () => {
  if (!gameOn) {
    if (!running) return toast('شغّل الكاميرا أولاً');
    if (!game) { try { const { Game } = await import('./game.js'); game = new Game($('gl')); } catch (e) { errs.push('game: ' + e.message); return toast('تعذر تشغيل WebGL2: ' + e.message); } }
    gameOn = true; S.video = true; applyView(); game.setView(gameView); game.setMirror(S.mirror); game.setQuality(S.gfx); game.reset(); game.start(); $('panel').hidden = true; $('bench').hidden = true; toast('وضع اللعبة: اقبض يدك ثم ارمِ، أو افتح كفك للدرع');
  } else { gameOn = false; game.pause(); cx.clearRect(0, 0, ov.width, ov.height); }
  gameBody();
};
$('bView').onclick = () => { gameView = gameView === 'world' ? 'camera' : 'world'; if (game) game.setView(gameView); gameBody(); };
$('bReset').onclick = () => game && game.reset();

/* ---------- الإقلاع ---------- */
renderChecks(); syncUI(); loop();
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) navigator.serviceWorker.register('./sw.js').catch(e => errs.push('sw: ' + e.message));
window.__realm = { S, tracker, perf, get game() { return game; }, get tracks() { return tracks; }, get lastRec() { return lastRec; }, get bench() { return benchOut; } }; // للاختبار الآلي فقط
