// fx.js — نظام جسيمات (نار، طاقة، شرر) بمخزن واحد ديناميكي وخلط جمعي. مصفوفات مكتوبة مسبقاً لتجنب GC.
export class Particles {
  constructor(R, cap) {
    const gl = R.gl; this.R = R; this.cap = cap; this.n = 0;
    this.P = new Float32Array(cap * 3); this.V = new Float32Array(cap * 3); this.L = new Float32Array(cap * 2); this.S = new Float32Array(cap * 2);
    this.C0 = new Float32Array(cap * 4); this.C1 = new Float32Array(cap * 4); this.D = new Float32Array(cap * 2); this.buf = new Float32Array(cap * 8);
    this.vao = gl.createVertexArray(); gl.bindVertexArray(this.vao); this.vb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, this.vb); gl.bufferData(gl.ARRAY_BUFFER, this.buf.byteLength, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 32, 0); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 32, 12); gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 1, gl.FLOAT, false, 32, 28); gl.bindVertexArray(null);
  }
  // o: {x,y,z,vx,vy,vz,life,s0,s1,c0:[r,g,b,a],c1,drag,grav}
  emit(o, limit) {
    if (this.n >= Math.min(this.cap, limit || this.cap)) return; const i = this.n++, k = i * 3, c1 = o.c1 || [o.c0[0], o.c0[1], o.c0[2], 0];
    this.P[k] = o.x; this.P[k + 1] = o.y; this.P[k + 2] = o.z; this.V[k] = o.vx || 0; this.V[k + 1] = o.vy || 0; this.V[k + 2] = o.vz || 0;
    this.L[i * 2] = this.L[i * 2 + 1] = o.life; this.S[i * 2] = o.s0; this.S[i * 2 + 1] = o.s1 === undefined ? o.s0 : o.s1; this.D[i * 2] = o.drag || 0; this.D[i * 2 + 1] = o.grav || 0;
    for (let j = 0; j < 4; j++) { this.C0[i * 4 + j] = o.c0[j]; this.C1[i * 4 + j] = c1[j]; }
  }
  update(dt) {
    for (let i = 0; i < this.n;) {
      this.L[i * 2] -= dt;
      if (this.L[i * 2] <= 0) { const j = --this.n; if (i !== j) { for (let a = 0; a < 3; a++) { this.P[i * 3 + a] = this.P[j * 3 + a]; this.V[i * 3 + a] = this.V[j * 3 + a]; } for (let a = 0; a < 2; a++) { this.L[i * 2 + a] = this.L[j * 2 + a]; this.S[i * 2 + a] = this.S[j * 2 + a]; this.D[i * 2 + a] = this.D[j * 2 + a]; } for (let a = 0; a < 4; a++) { this.C0[i * 4 + a] = this.C0[j * 4 + a]; this.C1[i * 4 + a] = this.C1[j * 4 + a]; } } continue; }
      const k = i * 3, dr = Math.max(0, 1 - this.D[i * 2] * dt); this.V[k] *= dr; this.V[k + 1] = this.V[k + 1] * dr + this.D[i * 2 + 1] * dt; this.V[k + 2] *= dr;
      this.P[k] += this.V[k] * dt; this.P[k + 1] += this.V[k + 1] * dt; this.P[k + 2] += this.V[k + 2] * dt; i++;
    }
  }
  draw() {
    const n = this.n; if (!n) return; const b = this.buf, gl = this.R.gl;
    for (let i = 0; i < n; i++) { const t = 1 - this.L[i * 2] / this.L[i * 2 + 1], o = i * 8, k = i * 3, c = i * 4; b[o] = this.P[k]; b[o + 1] = this.P[k + 1]; b[o + 2] = this.P[k + 2];
      for (let j = 0; j < 4; j++) b[o + 3 + j] = this.C0[c + j] + (this.C1[c + j] - this.C0[c + j]) * t; b[o + 7] = this.S[i * 2] + (this.S[i * 2 + 1] - this.S[i * 2]) * t; }
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vb); gl.bufferSubData(gl.ARRAY_BUFFER, 0, b.subarray(0, n * 8)); this.R.points(this.vao, n);
  }
}
