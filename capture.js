// الكاميرا + استقبال الإطارات بزمن التقاطها الحقيقي (requestVideoFrameCallback) مع بديل عند عدم توفرها
export class Capture {
  constructor(video) { this.v = video; this.stream = null; this.info = {}; this.camFrames = 0; this.lastTc = 0; this.gen = 0; this.hasCT = null; this.onFrame = null; this.rvfc = !!video.requestVideoFrameCallback; }
  async start(res, facing) {
    const [w, h] = res.split('x').map(Number); this.stop();
    const get = c => navigator.mediaDevices.getUserMedia({ video: c, audio: false });
    try { this.stream = await get({ facingMode: facing, width: { ideal: w }, height: { ideal: h }, frameRate: { ideal: 30 } }); }
    catch (e) { if (e.name === 'OverconstrainedError') this.stream = await get({ facingMode: facing }); else throw e; }
    this.v.srcObject = this.stream; await this.v.play();
    const t = this.stream.getVideoTracks()[0], st = t.getSettings();
    this.info = { w: this.v.videoWidth, h: this.v.videoHeight, fps: st.frameRate || '?', facing: st.facingMode || facing, label: t.label, rvfc: this.rvfc };
    this.pump(); return this.info;
  }
  stop() { this.gen++; if (this.stream) this.stream.getTracks().forEach(t => t.stop()); this.stream = null; }
  pump() {
    const g = ++this.gen, v = this.v;
    if (this.rvfc) { const f = (now, meta) => { if (g !== this.gen) return; v.requestVideoFrameCallback(f); this.handle(now, meta); }; v.requestVideoFrameCallback(f); }
    else { let lc = -1; const f = now => { if (g !== this.gen) return; requestAnimationFrame(f); if (v.currentTime !== lc && v.readyState >= 2) { lc = v.currentTime; this.handle(now, null); } }; requestAnimationFrame(f); }
  }
  handle(now, meta) {
    let tc = now; if (meta) { const c = meta.captureTime || meta.presentationTime; if (c && Math.abs(c - now) < 1500) { tc = c; if (this.hasCT === null) this.hasCT = !!meta.captureTime; } }
    tc = Math.max(tc, this.lastTc + 0.001); this.lastTc = tc; this.camFrames++; if (this.onFrame) this.onFrame(tc, now);
  }
}
