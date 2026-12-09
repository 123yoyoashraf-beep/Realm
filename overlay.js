// رسم هيكل اليدين فوق الفيديو (Canvas 2D). المرحلة 3 ستضيف طبقة WebGL فوقه.
import { HAND_LINKS } from './config.js';
import { POSE_NAMES } from './pose.js';
// مستطيل عرض الفيديو داخل المنصة (object-fit: contain)
export const videoRect = (vw, vh, W, H) => { const s = Math.min(W / vw, H / vh), w = vw * s, h = vh * s; return { x: (W - w) / 2, y: (H - h) / 2, w, h }; };
export function draw(ctx, W, H, r, tracks, o) {
  ctx.clearRect(0, 0, W, H); if (!o.skeleton || !r) return;
  for (const t of tracks) {
    const col = t.side === 'L' ? '#26e0ff' : '#ff5fd2';
    const pts = t.ds.map(l => ({ x: r.x + (o.mirror ? 1 - l.x : l.x) * r.w, y: r.y + l.y * r.h }));
    ctx.lineWidth = Math.max(2, r.w * 0.004); ctx.strokeStyle = col; ctx.shadowColor = col; ctx.shadowBlur = 8; ctx.beginPath();
    for (const [a, b] of HAND_LINKS) { ctx.moveTo(pts[a].x, pts[a].y); ctx.lineTo(pts[b].x, pts[b].y); }
    ctx.stroke(); ctx.shadowBlur = 0; ctx.fillStyle = '#fff';
    pts.forEach((p, i) => { ctx.beginPath(); ctx.arc(p.x, p.y, [4, 8, 12, 16, 20].includes(i) ? r.w * 0.0065 : r.w * 0.0042, 0, 7); ctx.fill(); });
    ctx.font = '700 14px system-ui,Arial'; ctx.fillStyle = col; ctx.fillText('#' + t.id + ' ' + POSE_NAMES[t.pose.name], pts[0].x - 30, pts[0].y + 22);
  }
}
