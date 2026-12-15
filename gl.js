// gl.js — WebGL2 مصغّر: رياضيات، شيدرات، مجسمات أولية. بدون مكتبات خارجية (يسهّل الاختبار ويخفف التحميل).
export const v3 = {
  sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], mul: (a, k) => [a[0] * k, a[1] * k, a[2] * k],
  len: a => Math.hypot(a[0], a[1], a[2]), dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  norm: a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }
};
export const m4 = {
  ident: () => new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]),
  persp(fov, asp, n, f) { const t = 1 / Math.tan(fov / 2), o = new Float32Array(16); o[0] = t / asp; o[5] = t; o[10] = (f + n) / (n - f); o[11] = -1; o[14] = 2 * f * n / (n - f); return o; },
  mul(a, b) { const o = new Float32Array(16); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + j] * b[i * 4 + k]; o[i * 4 + j] = s; } return o; },
  trans(x, y, z) { const o = m4.ident(); o[12] = x; o[13] = y; o[14] = z; return o; },
  fromBasis: (x, y, z, p) => new Float32Array([x[0], x[1], x[2], 0, y[0], y[1], y[2], 0, z[0], z[1], z[2], 0, p[0], p[1], p[2], 1]),
  sphere: (p, r) => new Float32Array([r, 0, 0, 0, 0, r, 0, 0, 0, 0, r, 0, p[0], p[1], p[2], 1]),
  bone(a, b, r) { const d = v3.sub(b, a), L = v3.len(d) || 1e-4, y = v3.mul(d, 1 / L); const x = v3.norm(v3.cross(y, Math.abs(y[0]) < 0.9 ? [1, 0, 0] : [0, 0, 1])), z = v3.cross(x, y); return m4.fromBasis(v3.mul(x, r), d, v3.mul(z, r), a); },
  normal(M) { const a = [M[0], M[1], M[2]], b = [M[4], M[5], M[6]], c = [M[8], M[9], M[10]], bc = v3.cross(b, c), ca = v3.cross(c, a), ab = v3.cross(a, b), det = v3.dot(a, bc) || 1; return new Float32Array([bc[0] / det, bc[1] / det, bc[2] / det, ca[0] / det, ca[1] / det, ca[2] / det, ab[0] / det, ab[1] / det, ab[2] / det]); }
};
const LIT_VS = `#version 300 es
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNor;
uniform mat4 uVP, uM; uniform mat3 uN; out vec3 vW, vN;
void main(){ vec4 w = uM*vec4(aPos,1.); vW = w.xyz; vN = normalize(uN*aNor); gl_Position = uVP*w; }`;
const LIT_FS = `#version 300 es
precision highp float;
in vec3 vW; in vec3 vN; out vec4 o;
uniform vec3 uCam, uBase, uEmis, uFog; uniform float uSpec, uFogD, uTime, uRim; uniform int uMode;
uniform vec4 uL[6]; uniform vec3 uLC[6];
float h21(vec2 p){ p = fract(p*vec2(123.34,456.21)); p += dot(p,p+45.32); return fract(p.x*p.y); }
float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h21(i),h21(i+vec2(1,0)),f.x), mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x), f.y); }
void main(){
  vec3 n = normalize(vN), v = normalize(uCam - vW), base = uBase;
  if (uMode == 1) {
    float r = length(vW.xz);
    float t = vn(vW.xz*1.3)*.6 + vn(vW.xz*6.)*.4;
    base = mix(vec3(.15,.13,.14), vec3(.31,.28,.27), t);
    vec2 g = abs(fract(vW.xz*.5)-.5); base *= 1. - .35*smoothstep(.46,.5,max(g.x,g.y));
    float rune = smoothstep(.06,.0,abs(r-5.)-.03) + smoothstep(.06,.0,abs(r-9.)-.03);
    base += vec3(.08,.32,.5)*rune*(.55+.45*sin(uTime*1.5+r));
  }
  vec3 L = normalize(vec3(.35,.8,.45));
  vec3 amb = mix(vec3(.10,.10,.16), vec3(.24,.21,.26), n.y*.5+.5);
  vec3 col = base*(amb + max(dot(n,L),0.)*vec3(.36,.32,.40));
  for (int i=0;i<6;i++){
    float rad = uL[i].w; if (rad <= 0.) continue;
    vec3 dv = uL[i].xyz - vW; float d = length(dv); float att = clamp(1.-d/rad,0.,1.); att *= att; vec3 ld = dv/max(d,1e-3);
    col += base*uLC[i]*max(dot(n,ld),0.)*att*1.9;
    col += uLC[i]*pow(max(dot(n,normalize(ld+v)),0.),28.)*uSpec*att;
  }
  float ndv = max(dot(n,v),0.);
  col += uEmis*(0.5+0.5*pow(ndv,1.5));
  col += vec3(.45,.6,1.)*pow(1.-ndv,3.)*uRim;
  col = 1.-exp(-1.25*col);
  float dist = length(uCam - vW); float f = 1. - exp(-uFogD*uFogD*dist*dist); col = mix(col, uFog, f);
  o = vec4(col, 1.);
}`;
const SKY_VS = `#version 300 es
out vec2 vUv; void main(){ vec2 p = vec2(float((gl_VertexID<<1)&2), float(gl_VertexID&2)); vUv = p; gl_Position = vec4(p*2.-1., .999, 1.); }`;
const SKY_FS = `#version 300 es
precision highp float; in vec2 vUv; out vec4 o; uniform float uTime, uAsp;
float h(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }
void main(){
  float y = vUv.y; vec3 top = vec3(.035,.04,.11), mid = vec3(.30,.14,.22), hor = vec3(.85,.42,.24);
  vec3 c = mix(hor, mid, smoothstep(.40,.60,y)); c = mix(c, top, smoothstep(.58,1.,y));
  vec2 g = floor(vUv*vec2(170.*uAsp,170.)); float s = step(.9965,h(g))*smoothstep(.6,.9,y); c += vec3(s)*(.5+.5*sin(uTime*2.+h(g)*6.));
  vec2 m = (vUv-vec2(.74,.80))*vec2(uAsp,1.); float md = length(m);
  c += vec3(.92,.86,.72)*smoothstep(.07,.065,md)*.9 + vec3(.5,.35,.3)*smoothstep(.22,.07,md)*.22;
  o = vec4(c, 1.);
}`;
const PAR_VS = `#version 300 es
layout(location=0) in vec3 aPos; layout(location=1) in vec4 aCol; layout(location=2) in float aSize;
uniform mat4 uVP; uniform float uScale; out vec4 vC;
void main(){ vec4 p = uVP*vec4(aPos,1.); gl_Position = p; gl_PointSize = clamp(aSize*uScale/max(p.w,.1), 1., 180.); vC = aCol; }`;
const PAR_FS = `#version 300 es
precision mediump float; in vec4 vC; out vec4 o;
void main(){ vec2 d = gl_PointCoord-.5; float r = length(d)*2.; float a = clamp(1.-r,0.,1.); a = a*a*(3.-2.*a); o = vec4(vC.rgb*vC.a*a, vC.a*a); }`;
const SH_VS = `#version 300 es
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNor;
uniform mat4 uVP, uM; uniform mat3 uN; out vec3 vW, vN, vP;
void main(){ vec4 w = uM*vec4(aPos,1.); vW = w.xyz; vN = normalize(uN*aNor); vP = aPos; gl_Position = uVP*w; }`;
const SH_FS = `#version 300 es
precision highp float; in vec3 vW; in vec3 vN; in vec3 vP; out vec4 o;
uniform vec3 uCam, uCol; uniform float uTime, uAlpha; uniform vec4 uRip[3];
void main(){
  vec3 n = normalize(vN), v = normalize(uCam - vW); float fr = pow(1.-abs(dot(n,v)), 2.2);
  vec3 p = normalize(vP); float lat = asin(clamp(p.y,-1.,1.)), lon = atan(p.x,p.z);
  vec2 q = vec2(lon*2.4, lat*4.2); vec2 g = abs(fract(q)-.5); float grid = smoothstep(.44,.5,max(g.x,g.y));
  float scan = .5+.5*sin(lat*20.-uTime*3.);
  float rip = 0.;
  for (int i=0;i<3;i++){ if (uRip[i].w >= 0.){ float d = length(p-normalize(uRip[i].xyz)); float a = uRip[i].w; rip += smoothstep(.14,0.,abs(d-a*1.4))*exp(-a*2.4); } }
  float I = fr*.85 + grid*.5 + scan*.06 + rip*1.5; o = vec4(uCol*I*uAlpha, I*uAlpha*.7);
}`;
function program(gl, vs, fs, name) {
  const mk = (t, s) => { const sh = gl.createShader(t); gl.shaderSource(sh, s); gl.compileShader(sh); if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(name + ' shader: ' + gl.getShaderInfoLog(sh)); return sh; };
  const p = gl.createProgram(); gl.attachShader(p, mk(gl.VERTEX_SHADER, vs)); gl.attachShader(p, mk(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(name + ' link: ' + gl.getProgramInfoLog(p)); p.u = {}; return p;
}
const U = (gl, p, n) => p.u[n] !== undefined ? p.u[n] : (p.u[n] = gl.getUniformLocation(p, n));
function sphereData(la = 14, lo = 20) { const P = [], N = [], I = []; for (let i = 0; i <= la; i++) { const th = i / la * Math.PI, st = Math.sin(th), ct = Math.cos(th); for (let j = 0; j <= lo; j++) { const ph = j / lo * 2 * Math.PI, x = st * Math.sin(ph), z = st * Math.cos(ph); P.push(x, ct, z); N.push(x, ct, z); } }
  for (let i = 0; i < la; i++) for (let j = 0; j < lo; j++) { const a = i * (lo + 1) + j, b = a + lo + 1; I.push(a, b, a + 1, b, b + 1, a + 1); } return { P, N, I }; }
function cylData(seg = 14) { const P = [], N = [], I = []; for (let j = 0; j <= seg; j++) { const a = j / seg * Math.PI * 2, c = Math.cos(a), s = Math.sin(a); P.push(c, 0, s, c, 1, s); N.push(c, 0, s, c, 0, s); } for (let j = 0; j < seg; j++) { const a = j * 2; I.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } return { P, N, I }; }
function planeData() { return { P: [-1, 0, -1, 1, 0, -1, 1, 0, 1, -1, 0, 1], N: [0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], I: [0, 2, 1, 0, 3, 2] }; }

export class Renderer {
  constructor(canvas) {
    const gl = this.gl = canvas.getContext('webgl2', { alpha: true, antialias: false, premultipliedAlpha: true, powerPreference: 'high-performance' });
    if (!gl) throw new Error('WebGL2 غير متاح في هذا المتصفح');
    this.c = canvas; this.pl = program(gl, LIT_VS, LIT_FS, 'lit'); this.ps = program(gl, SKY_VS, SKY_FS, 'sky'); this.pp = program(gl, PAR_VS, PAR_FS, 'particles'); this.psh = program(gl, SH_VS, SH_FS, 'shield');
    this.m = { sphere: this.mesh(sphereData()), cyl: this.mesh(cylData()), plane: this.mesh(planeData()) };
    this.lights = new Float32Array(24); this.lcol = new Float32Array(18); this.fog = [0.30, 0.15, 0.20]; this.fogD = 0.032; this.eye = [0, 1.5, 0]; this.fov = 62 * Math.PI / 180; this.asp = 2; this.vp = m4.ident(); this.scaleP = 500;
  }
  mesh({ P, N, I }) { const gl = this.gl, n = P.length / 3, d = new Float32Array(n * 6); for (let i = 0; i < n; i++) { d[i * 6] = P[i * 3]; d[i * 6 + 1] = P[i * 3 + 1]; d[i * 6 + 2] = P[i * 3 + 2]; d[i * 6 + 3] = N[i * 3]; d[i * 6 + 4] = N[i * 3 + 1]; d[i * 6 + 5] = N[i * 3 + 2]; }
    const vao = gl.createVertexArray(); gl.bindVertexArray(vao); const vb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, d, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12);
    const ib = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(I), gl.STATIC_DRAW); gl.bindVertexArray(null); return { vao, n: I.length }; }
  resize(scale) { const c = this.c, dpr = Math.min(2, window.devicePixelRatio || 1) * scale, w = Math.max(2, Math.round(c.clientWidth * dpr)), h = Math.max(2, Math.round(c.clientHeight * dpr)); if (c.width !== w || c.height !== h) { c.width = w; c.height = h; } this.asp = c.width / c.height; }
  setLights(list) { this.lights.fill(0); this.lcol.fill(0); list.slice(0, 6).forEach((l, i) => { this.lights.set([l.p[0], l.p[1], l.p[2], l.r], i * 4); this.lcol.set(l.c, i * 3); }); }
  begin(world) {
    const gl = this.gl, c = this.c; gl.viewport(0, 0, c.width, c.height); gl.clearColor(0, 0, 0, world ? 1 : 0); gl.depthMask(true); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.disable(gl.BLEND); this.world = world;
    this.vp = m4.mul(m4.persp(this.fov, this.asp, 0.05, 200), m4.trans(-this.eye[0], -this.eye[1], -this.eye[2])); this.scaleP = c.height / (2 * Math.tan(this.fov / 2));
  }
  sky(t) { const gl = this.gl, p = this.ps; gl.disable(gl.DEPTH_TEST); gl.useProgram(p); gl.uniform1f(U(gl, p, 'uTime'), t); gl.uniform1f(U(gl, p, 'uAsp'), this.asp); gl.bindVertexArray(null); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.enable(gl.DEPTH_TEST); }
  lit(t) { const gl = this.gl, p = this.pl; gl.useProgram(p); gl.uniformMatrix4fv(U(gl, p, 'uVP'), false, this.vp); gl.uniform3fv(U(gl, p, 'uCam'), this.eye); gl.uniform3fv(U(gl, p, 'uFog'), this.fog); gl.uniform1f(U(gl, p, 'uFogD'), this.world ? this.fogD : 0); gl.uniform1f(U(gl, p, 'uTime'), t); gl.uniform4fv(U(gl, p, 'uL'), this.lights); gl.uniform3fv(U(gl, p, 'uLC'), this.lcol); }
  draw(mesh, M, o) { const gl = this.gl, p = this.pl; gl.uniformMatrix4fv(U(gl, p, 'uM'), false, M); gl.uniformMatrix3fv(U(gl, p, 'uN'), false, m4.normal(M)); gl.uniform3fv(U(gl, p, 'uBase'), o.base || [0.5, 0.5, 0.5]); gl.uniform3fv(U(gl, p, 'uEmis'), o.emis || [0, 0, 0]); gl.uniform1f(U(gl, p, 'uSpec'), o.spec || 0); gl.uniform1f(U(gl, p, 'uRim'), o.rim || 0); gl.uniform1i(U(gl, p, 'uMode'), o.mode || 0); gl.bindVertexArray(mesh.vao); gl.drawElements(gl.TRIANGLES, mesh.n, gl.UNSIGNED_SHORT, 0); }
  additive(on) { const gl = this.gl; if (on) { gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.depthMask(false); } else { gl.disable(gl.BLEND); gl.depthMask(true); } }
  points(vao, n) { const gl = this.gl, p = this.pp; gl.useProgram(p); gl.uniformMatrix4fv(U(gl, p, 'uVP'), false, this.vp); gl.uniform1f(U(gl, p, 'uScale'), this.scaleP); gl.bindVertexArray(vao); gl.drawArrays(gl.POINTS, 0, n); }
  shield(M, col, alpha, rips, t) { const gl = this.gl, p = this.psh; gl.useProgram(p); gl.uniformMatrix4fv(U(gl, p, 'uVP'), false, this.vp); gl.uniformMatrix4fv(U(gl, p, 'uM'), false, M); gl.uniformMatrix3fv(U(gl, p, 'uN'), false, m4.normal(M));
    gl.uniform3fv(U(gl, p, 'uCam'), this.eye); gl.uniform3fv(U(gl, p, 'uCol'), col); gl.uniform1f(U(gl, p, 'uTime'), t); gl.uniform1f(U(gl, p, 'uAlpha'), alpha); gl.uniform4fv(U(gl, p, 'uRip'), rips);
    gl.bindVertexArray(this.m.sphere.vao); gl.drawElements(gl.TRIANGLES, this.m.sphere.n, gl.UNSIGNED_SHORT, 0); }
  project(p, W, H) { const v = this.vp, x = p[0], y = p[1], z = p[2], cw = v[3] * x + v[7] * y + v[11] * z + v[15]; if (cw <= 0.01) return null; const cx = (v[0] * x + v[4] * y + v[8] * z + v[12]) / cw, cy = (v[1] * x + v[5] * y + v[9] * z + v[13]) / cw; return { x: (cx * 0.5 + 0.5) * W, y: (0.5 - cy * 0.5) * H, w: cw }; }
  err() { return this.gl.getError(); }
}
