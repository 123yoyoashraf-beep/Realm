// رسم هيكل اليدين + الظل + الحدود الآمنة فوق الفيديو (Canvas 2D). المرحلة 3 ستضيف طبقة WebGL.
import { HAND_LINKS } from './config.js';
import { POSE_NAMES } from './pose.js';
export const videoRect = (vw, vh, W, H) => { const s = Math.min(W / vw, H / vh), w = vw * s, h = vh * s; return { x: (W - w) / 2, y: (H - h) / 2, w, h }; };
export function draw(ctx, W, H, r, tracks, ghosts, o) {
  ctx.clearRect(0, 0, W, H); if (!r) return;
  if (o.safe) { ctx.save(); ctx.setLineDash([6, 6]); ctx.strokeStyle = 'rgba(255,255,255,.28)'; ctx.lineWidth = 1.5; const m = 0.06; ctx.strokeRect(r.x + r.w * m, r.y + r.h * m, r.w * (1 - 2 * m), r.h * (1 - 2 * m)); ctx.restore(); }
  if (!o.skeleton) return;
  const X = x => r.x + (o.mirror ? 1 - x : x) * r.w, Y = y => r.y + y * r.h;
  for (const g of ghosts || []) { ctx.save(); ctx.setLineDash([5, 5]); ctx.strokeStyle = 'rgba(255,255,255,.55)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(X(g.x), Y(g.y), r.w * 0.035, 0, 7); ctx.stroke(); ctx.fillStyle = 'rgba(255,255,255,.7)'; ctx.font = '600 12px system-ui,Arial'; ctx.fillText('ظل #' + g.id, X(g.x) - 18, Y(g.y) - r.w * 0.04); ctx.restore(); }
  for (const t of tracks) {
    const col = t.side === 'L' ? '#26e0ff' : '#ff5fd2', pts = t.ds.map(l => ({ x: X(l.x), y: Y(l.y) }));
    ctx.lineWidth = Math.max(2, r.w * 0.004); ctx.strokeStyle = col; ctx.shadowColor = col; ctx.shadowBlur = 8; ctx.beginPath();
    for (const [a, b] of HAND_LINKS) { ctx.moveTo(pts[a].x, pts[a].y); ctx.lineTo(pts[b].x, pts[b].y); } ctx.stroke(); ctx.shadowBlur = 0; ctx.fillStyle = '#fff';
    pts.forEach((p, i) => { ctx.beginPath(); ctx.arc(p.x, p.y, [4, 8, 12, 16, 20].includes(i) ? r.w * 0.0065 : r.w * 0.0042, 0, 7); ctx.fill(); });
    ctx.font = '700 14px system-ui,Arial'; ctx.fillStyle = t.edge ? '#ffb020' : col; ctx.fillText('#' + t.id + ' ' + POSE_NAMES[t.pose.name] + (t.edge ? ' ⚠حافة' : ''), pts[0].x - 30, pts[0].y + 22);
  }
}
