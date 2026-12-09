// أدوات رياضية بسيطة للإحداثيات ثلاثية الأبعاد [x,y,z]
export const sub = (a, b) => [a[0]-b[0], a[1]-b[1], a[2]-b[2]];
export const len = v => Math.hypot(v[0], v[1], v[2]);
export const dist = (a, b) => len(sub(a, b));
export const dot = (a, b) => a[0]*b[0] + a[1]*b[1] + a[2]*b[2];
export const cross = (a, b) => [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]];
export const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
export const angle = (u, v) => { const l = len(u) * len(v); return l ? Math.acos(clamp(dot(u, v) / l, -1, 1)) * 180 / Math.PI : 0; };
export const P = l => [l.x, l.y, l.z || 0];
