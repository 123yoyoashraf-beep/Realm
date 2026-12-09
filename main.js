// REALM Lab — المنسّق الرئيسي: الكاميرا، التتبع، الواجهة، التسجيل، التشخيص
import { DEFAULTS, PRESETS, VERSION } from './config.js';
import { loadLandmarker, HandTracker } from './tracker.js';
import { draw, videoRect } from './overlay.js';
import { POSE_NAMES } from './pose.js';

const $ = i => document.getElementById(i);
const S = { ...DEFAULTS }; try { Object.assign(S, JSON.parse(localStorage.getItem('realm.lab') || '{}')); } catch (e) {}
const save = () => { try { localStorage.setItem('realm.lab', JSON.stringify(S)); } catch (e) {} };
const vid = $('vid'), ov = $('ov'), cx = ov.getContext('2d'), tracker = new HandTracker();
const errs = [], loadLog = [], cnt = { r: 0, c: 0, d: 0 }, fps = { r: 0, c: 0, d: 0, inf: 0 }, inf = [], auto = { hi: 0, lo: 0 };
let lm = null, delegate = '-', running = false, stream = null, lastVT = -1, lastTs = 0, strideI = 0, camInfo = {}, tracks = [], rec = null, lastRec = null, wl = null;
addEventListener('error', e => errs.push(String(e.message)));
addEventListener('unhandledrejection', e => errs.push(String(e.reason)));
const toast = t => { const e = $('toast'); e.textContent = t; e.style.opacity = 1; clearTimeout(toast.t); toast.t = setTimeout(() => e.style.opacity = 0, 2800); };
const pc = v => Math.round(v * 100);

/* ---------- البيئة والتشخيص ---------- */
function env() {
  let gpu = '-', gl2 = false, gl1 = false;
  try { const g2 = document.createElement('canvas').getContext('webgl2'); gl2 = !!g2; const g = g2 || document.createElement('canvas').getContext('webgl'); gl1 = !!g;
    const x = g && g.getExtension('WEBGL_debug_renderer_info'); if (x) gpu = g.getParameter(x.UNMASKED_RENDERER_WEBGL); } catch (e) {}
  return { secure: window.isSecureContext, media: !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia), gl2, gl1, gpu, cores: navigator.hardwareConcurrency || '?', mem: navigator.deviceMemory || '?', scr: screen.width + 'x' + screen.height + '@' + (devicePixelRatio || 1), ua: navigator.userAgent };
}
function renderChecks() {
  const e = env(), row = (ok, t) => `<li class="${ok ? 'ok' : 'bad'}">${t}</li>`;
  $('checks').innerHTML = row(e.secure, 'اتصال آمن (https): ' + (e.secure ? 'نعم' : 'لا — الكاميرا لن تعمل')) + row(e.media, 'واجهة الكاميرا: ' + (e.media ? 'متاحة' : 'غير متاحة')) +
    row(e.gl2 || e.gl1, 'WebGL: ' + (e.gl2 ? '2' : e.gl1 ? '1' : 'غير متاح') + (e.gpu !== '-' ? ' (' + e.gpu + ')' : '')) + row(true, 'المعالج: ' + e.cores + ' أنوية، ذاكرة ' + e.mem + 'GB');
  return e;
}
const diagText = () => { const e = env(); return ['REALM Lab v' + VERSION, 'secure=' + e.secure + ' media=' + e.media + ' webgl2=' + e.gl2 + ' gpu=' + e.gpu, 'cores=' + e.cores + ' mem=' + e.mem + ' screen=' + e.scr,
  'camera=' + JSON.stringify(camInfo), 'delegate=' + delegate + ' stride=' + S.stride + ' res=' + S.res + ' conf=' + S.minConf, 'fps render/cam/det=' + fps.r + '/' + fps.c + '/' + fps.d + ' inference=' + fps.inf + 'ms',
  'load=' + loadLog.join(' | '), 'errors=' + (errs.slice(-5).join(' || ') || 'none'), 'ua=' + e.ua].join('\n'); };

/* ---------- الكاميرا ---------- */
const CAM_ERR = { NotAllowedError: 'تم رفض إذن الكاميرا. اضغط أيقونة القفل بجانب الرابط ← الأذونات ← الكاميرا ← سماح، ثم أعد تحميل الصفحة.', NotFoundError: 'لا توجد كاميرا في الجهاز.', NotReadableError: 'الكاميرا مستخدمة من تطبيق آخر. أغلقه وأعد المحاولة.', OverconstrainedError: 'الدقة المطلوبة غير مدعومة. اختر دقة أقل من الإعدادات.', SecurityError: 'المتصفح منع الكاميرا لأسباب أمان (تأكد أن الرابط https).' };
const camErr = e => (CAM_ERR[e && e.name] || 'تعذر تشغيل الكاميرا') + (e && e.name ? ' [' + e.name + ']' : '');
async function startCam() {
  const [w, h] = S.res.split('x').map(Number); if (stream) stream.getTracks().forEach(t => t.stop());
  const get = c => navigator.mediaDevices.getUserMedia({ video: c, audio: false });
  try { stream = await get({ facingMode: S.facing, width: { ideal: w }, height: { ideal: h }, frameRate: { ideal: 30 } }); }
  catch (e) { if (e.name === 'OverconstrainedError') stream = await get({ facingMode: S.facing }); else throw e; }
  vid.srcObject = stream; await vid.play();
  const t = stream.getVideoTracks()[0], st = t.getSettings();
  camInfo = { w: vid.videoWidth, h: vid.videoHeight, fps: st.frameRate || '?', facing: st.facingMode || S.facing, label: t.label };
  tracker.reset(); applyView();
}
function applyView() { vid.style.transform = S.mirror ? 'scaleX(-1)' : 'none'; vid.style.visibility = S.video ? 'visible' : 'hidden'; }

/* ---------- حلقة التتبع والرسم ---------- */
function loop() {
  requestAnimationFrame(loop); cnt.r++;
  const W = ov.clientWidth, H = ov.clientHeight, d = Math.min(2, devicePixelRatio || 1);
  if (ov.width !== Math.round(W * d) || ov.height !== Math.round(H * d)) { ov.width = Math.round(W * d); ov.height = Math.round(H * d); }
  cx.setTransform(d, 0, 0, d, 0, 0);
  const r = vid.videoWidth ? videoRect(vid.videoWidth, vid.videoHeight, W, H) : null;
  if (running && lm && vid.readyState >= 2 && vid.currentTime !== lastVT) { lastVT = vid.currentTime; cnt.c++; if (++strideI >= S.stride) { strideI = 0; detect(); } }
  draw(cx, W, H, r, tracks, { skeleton: S.skeleton, mirror: S.mirror });
}
function detect() {
  const t0 = performance.now(); let res; lastTs = Math.max(lastTs + 1, Math.round(t0));
  try { res = lm.detectForVideo(vid, lastTs); } catch (e) { errs.push('detect: ' + e.message); return; }
  inf.push(performance.now() - t0); cnt.d++;
  tracks = tracker.update(res, t0, S.mirror, vid.videoWidth / vid.videoHeight);
  if (rec) recFrame(t0);
}

/* ---------- لوحة الأيدي والإحصاءات ---------- */
const CL = { static: 'ثابتة', slow: 'بطيئة', fast: 'سريعة' };
function cards() {
  const by = { L: null, R: null }; tracks.forEach(t => by[t.side] = t);
  ['L', 'R'].forEach((s, i) => {
    const t = by[s], el = $('c' + i), nm = s === 'L' ? 'يسار الشاشة' : 'يمين الشاشة';
    if (!t) { el.className = 'hc off'; el.innerHTML = '<b>' + nm + '</b><div class="mu">لا توجد يد</div>'; return; }
    const m = t.pose.m, mo = t.motion; el.className = 'hc ' + s;
    el.innerHTML = '<b>' + nm + '</b> <span class="mu">#' + t.id + ' · ' + t.h + ' ' + pc(t.score) + '%</span><div class="pose">' + POSE_NAMES[t.pose.name] + ' <small>' + pc(t.pose.conf) + '%</small></div>' +
      '<div>الحركة: <b class="' + mo.cls + '">' + CL[mo.cls] + '</b> · سرعة ' + mo.speed.toFixed(1) + ' · ذروة ' + mo.peak.toFixed(1) + '</div>' +
      '<div class="mu">دوران ' + mo.turns.toFixed(2) + ' · اتجاه ' + Math.round(mo.dir) + '° · تمدد ' + Math.round(mo.scale) + '%/ث</div>' +
      '<div class="mu">إبهام ' + pc(m.thumb) + ' سبابة ' + pc(m.index) + ' وسطى ' + pc(m.middle) + ' بنصر ' + pc(m.ring) + ' خنصر ' + pc(m.pinky) + ' · قرصة ' + m.pinch.toFixed(2) + '</div>';
  });
}
let tk = performance.now();
setInterval(() => {
  const n = performance.now(), d = (n - tk) / 1000; tk = n;
  fps.r = Math.round(cnt.r / d); fps.c = Math.round(cnt.c / d); fps.d = Math.round(cnt.d / d); fps.inf = inf.length ? Math.round(inf.reduce((a, b) => a + b, 0) / inf.length) : 0; cnt.r = cnt.c = cnt.d = 0; inf.length = 0;
  $('stats').textContent = 'عرض ' + fps.r + ' · كاميرا ' + fps.c + ' · تتبع ' + fps.d + ' · ' + fps.inf + 'ms';
  $('chips').textContent = 'أيدي ' + tracks.length + ' · ' + delegate + ' · ' + (camInfo.w ? camInfo.w + '×' + camInfo.h : '—') + ' · كل ' + S.stride;
  cards(); adapt(); if (!$('panel').hidden) $('diag').textContent = diagText();
}, 500);
function adapt() { // خفض معدل التتبع تلقائياً إذا كان بطيئاً، وإرجاعه إذا تحسن
  if (!S.auto || !running || !fps.d) return;
  if (fps.inf > 45) { auto.hi++; auto.lo = 0; } else if (fps.inf < 18 && S.stride > 1) { auto.lo++; auto.hi = 0; } else auto.hi = auto.lo = 0;
  if (auto.hi >= 6 && S.stride < 3) { S.stride++; auto.hi = 0; syncUI(); toast('الأداء بطيء: تم خفض معدل التتبع تلقائياً'); }
  if (auto.lo >= 16) { S.stride--; auto.lo = 0; syncUI(); toast('الأداء تحسن: رجع معدل التتبع للأعلى'); }
}

/* ---------- التشغيل ---------- */
const LBL = { lib: 'مكتبة MediaPipe', wasm: 'ملفات التشغيل (WASM)', model: 'نموذج اليد وإنشاء المتتبع', 'gpu-fail': 'فشل المعالج GPU → التحويل إلى CPU' };
$('go').onclick = async () => {
  const lg = $('startLog'), say = t => lg.insertAdjacentHTML('beforeend', '<div>' + t + '</div>'); lg.innerHTML = ''; $('go').disabled = true;
  const e = renderChecks();
  if (!e.secure || !e.media) { say('<span class="bad">المتصفح يمنع الكاميرا لأن الصفحة ليست على https. افتح رابط GitHub Pages من كروم.</span>'); $('go').disabled = false; return; }
  try { await startCam(); say('الكاميرا: تمام (' + camInfo.w + '×' + camInfo.h + ')'); } catch (er) { errs.push(String(er)); say('<span class="bad">' + camErr(er) + '</span>'); $('go').disabled = false; return; }
  try { say('تحميل نموذج تتبع اليد... (أول مرة يحتاج إنترنت)'); const o = await loadLandmarker(S.delegate, +S.minConf, (n, ms) => { loadLog.push(n + '=' + ms + 'ms'); say('• ' + LBL[n] + (ms ? ' — ' + ms + 'ms' : '')); }); lm = o.lm; delegate = o.delegate; }
  catch (er) { errs.push(String(er)); say('<span class="bad">تعذر تحميل نموذج التتبع: ' + ((er && er.message) || er) + '<br>تأكد من الإنترنت ثم أعد المحاولة.</span>'); $('go').disabled = false; return; }
  running = true; $('start').hidden = true; $('go').disabled = false;
  try { wl = await navigator.wakeLock.request('screen'); } catch (e2) {}
};
async function reloadLm() {
  running = false; try { lm && lm.close(); } catch (e) {} lm = null; toast('إعادة تحميل المتتبع...');
  try { const o = await loadLandmarker(S.delegate, +S.minConf, (n, ms) => loadLog.push(n + '=' + ms + 'ms')); lm = o.lm; delegate = o.delegate; running = true; tracker.reset(); toast('جاهز: ' + delegate); }
  catch (e) { errs.push(String(e)); toast('فشل إعادة التحميل: ' + e.message); }
}

/* ---------- الإعدادات ---------- */
const MAP = { sRes: ['res'], sFacing: ['facing'], sStride: ['stride', 1], sDel: ['delegate'], sConf: ['minConf', 1], kMirror: ['mirror'], kVideo: ['video'], kSkel: ['skeleton'], kAuto: ['auto'] };
function syncUI() { for (const id in MAP) { const el = $(id), v = S[MAP[id][0]]; if (el.type === 'checkbox') el.checked = !!v; else el.value = String(v); } applyView(); save(); }
for (const id in MAP) $(id).onchange = () => {
  const [k, num] = MAP[id], el = $(id); S[k] = el.type === 'checkbox' ? el.checked : (num ? +el.value : el.value); save(); applyView();
  if ((k === 'res' || k === 'facing') && running) startCam().catch(e => toast(camErr(e)));
  if ((k === 'delegate' || k === 'minConf') && running) reloadLm();
  if (k === 'stride') strideI = 0;
};
document.querySelectorAll('[data-p]').forEach(b => b.onclick = () => { Object.assign(S, PRESETS[b.dataset.p]); syncUI(); if (running) startCam().catch(e => toast(camErr(e))); toast('تم تطبيق الإعداد'); });
$('bSet').onclick = () => { syncUI(); $('panel').hidden = false; $('diag').textContent = diagText(); };
$('pClose').onclick = () => $('panel').hidden = true;
$('bFs').onclick = async () => { try { if (document.fullscreenElement) await document.exitFullscreen(); else { await document.documentElement.requestFullscreen(); try { await screen.orientation.lock('landscape'); } catch (e) {} } } catch (e) { toast('المتصفح لم يسمح بملء الشاشة'); } };
$('dCopy').onclick = async () => { try { await navigator.clipboard.writeText(diagText()); toast('تم نسخ التقرير'); } catch (e) { toast('تعذر النسخ، اضغط مطولاً على النص وانسخه'); } };
$('dClear').onclick = async () => { try { (await navigator.serviceWorker.getRegistrations()).forEach(r => r.unregister()); (await caches.keys()).forEach(k => caches.delete(k)); } catch (e) {} toast('تم المسح، أعد تحميل الصفحة'); setTimeout(() => location.reload(), 900); };

/* ---------- التسجيل والتصدير (لضبط الإيماءات في المرحلة 2) ---------- */
const r4 = v => Math.round(v * 1e4) / 1e4, flat = a => a.flatMap(p => Array.isArray(p) ? p.map(r4) : [r4(p.x), r4(p.y), r4(p.z || 0)]);
$('rGo').onclick = () => {
  if (!running) return toast('شغّل الكاميرا أولاً'); if (rec) return; $('panel').hidden = true; let c = 3; toast('يبدأ التسجيل بعد 3...');
  const iv = setInterval(() => { c--; if (c > 0) toast('يبدأ التسجيل بعد ' + c + '...'); else { clearInterval(iv); rec = { t0: null, label: $('rLabel').value.trim() || 'بدون اسم', max: +$('rDur').value, frames: [] }; $('recdot').hidden = false; $('rSt').textContent = 'جارٍ التسجيل...'; } }, 1000);
};
function recFrame(t) {
  if (rec.t0 === null) rec.t0 = t; const ft = Math.round(t - rec.t0);
  rec.frames.push({ t: ft, hands: tracks.map(h => ({ id: h.id, side: h.side, hd: h.h, sc: +h.score.toFixed(2), lm: flat(h.lm), wl: flat(h.wl), pose: h.pose.name, conf: +h.pose.conf.toFixed(2), mo: { cls: h.motion.cls, speed: r4(h.motion.speed), peak: r4(h.motion.peak), turns: r4(h.motion.turns), radius: r4(h.motion.radius), straight: r4(h.motion.straight), scale: r4(h.motion.scale), dir: Math.round(h.motion.dir) }, m: Object.fromEntries(Object.entries(h.pose.m).map(([k, v]) => [k, r4(v)])) })) });
  if (ft >= rec.max * 1000) stopRec();
}
function stopRec() { if (!rec) return; lastRec = rec; rec = null; $('recdot').hidden = true; $('rSt').textContent = 'تم التسجيل: ' + lastRec.frames.length + ' إطار (' + lastRec.label + ')'; $('rShare').disabled = $('rSave').disabled = false; toast('انتهى التسجيل — افتح الإعدادات وشارك الملف'); }
$('recdot').onclick = stopRec;
async function exportRec(share) {
  if (!lastRec) return; const e = env();
  const data = { app: 'REALM-lab', version: VERSION, created: new Date().toISOString(), label: lastRec.label, camera: camInfo, settings: S, env: { ua: e.ua, gpu: e.gpu, scr: e.scr, cores: e.cores, mem: e.mem }, fps, frames: lastRec.frames };
  const name = 'realm-' + lastRec.label.replace(/[^\w\u0600-\u06FF]+/g, '_') + '-' + Date.now() + '.json', blob = new Blob([JSON.stringify(data)], { type: 'application/json' }), file = new File([blob], name, { type: 'application/json' });
  if (share && navigator.canShare && navigator.canShare({ files: [file] })) { try { await navigator.share({ files: [file], title: 'تسجيل REALM' }); return; } catch (er) { if (er.name === 'AbortError') return; } }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
$('rShare').onclick = () => exportRec(true); $('rSave').onclick = () => exportRec(false);

/* ---------- الإقلاع ---------- */
renderChecks(); syncUI(); loop();
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) navigator.serviceWorker.register('./sw.js').catch(e => errs.push('sw: ' + e.message));
window.__realm = { S, get tracks() { return tracks; }, get lastRec() { return lastRec; } }; // للاختبار الآلي فقط
