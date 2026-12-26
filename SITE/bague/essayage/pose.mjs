// Camera-space hand pose from one frame: MediaPipe world landmarks (metres) posed onto the image landmarks
// (pixels) by perspective PnP. Coordinates: OpenCV camera, x right, y down, z forward, metres.

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const norm = a => mul(a, 1 / (Math.hypot(a[0], a[1], a[2]) || 1));
export const rot = (R, v) => R.map(r => r[0] * v[0] + r[1] * v[1] + r[2] * v[2]);
const matmul = (A, B) => A.map(r => [0, 1, 2].map(j => r[0] * B[0][j] + r[1] * B[1][j] + r[2] * B[2][j]));

// Horn: rotation R and scale s with pts ~ s R tpl + t (least squares)
export function horn(pts, tpl) {
  const n = pts.length, pc = [0, 0, 0], qc = [0, 0, 0];
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) { pc[k] += tpl[i][k] / n; qc[k] += pts[i][k] / n; }
  const S = [[0, 0, 0], [0, 0, 0], [0, 0, 0]]; let pp = 0;
  for (let i = 0; i < n; i++) { const p = sub(tpl[i], pc), q = sub(pts[i], qc); pp += dot(p, p); for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) S[a][b] += p[a] * q[b]; }
  const [[xx, xy, xz], [yx, yy, yz], [zx, zy, zz]] = S;
  const N = [[xx + yy + zz, yz - zy, zx - xz, xy - yx], [yz - zy, xx - yy - zz, xy + yx, zx + xz], [zx - xz, xy + yx, yy - xx - zz, yz + zy], [xy - yx, zx + xz, yz + zy, zz - xx - yy]];
  const [w, x, y, z] = topEigen(N);
  const R = [[1 - 2 * (y * y + z * z), 2 * (x * y - w * z), 2 * (x * z + w * y)], [2 * (x * y + w * z), 1 - 2 * (x * x + z * z), 2 * (y * z - w * x)], [2 * (x * z - w * y), 2 * (y * z + w * x), 1 - 2 * (x * x + y * y)]];
  let qp = 0; for (let i = 0; i < n; i++) qp += dot(rot(R, sub(tpl[i], pc)), sub(pts[i], qc));
  const s = qp / Math.max(pp, 1e-12);
  return {R, s, t: sub(qc, mul(rot(R, pc), s))};
}
function topEigen(A) {  // symmetric 4x4, Jacobi
  A = A.map(r => r.slice()); const V = [[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1]];
  for (let sweep = 0; sweep < 12; sweep++) {
    let off = 0; for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) off += A[i][j] * A[i][j];
    if (off < 1e-22) break;
    for (let p = 0; p < 3; p++) for (let q = p + 1; q < 4; q++) {
      if (Math.abs(A[p][q]) < 1e-30) continue;
      const th = (A[q][q] - A[p][p]) / (2 * A[p][q]), t = Math.sign(th || 1) / (Math.abs(th) + Math.sqrt(th * th + 1)), c = 1 / Math.sqrt(t * t + 1), s = t * c;
      for (let k = 0; k < 4; k++) { const a = A[k][p], b = A[k][q]; A[k][p] = c * a - s * b; A[k][q] = s * a + c * b; }
      for (let k = 0; k < 4; k++) { const a = A[p][k], b = A[q][k]; A[p][k] = c * a - s * b; A[q][k] = s * a + c * b; }
      for (let k = 0; k < 4; k++) { const a = V[k][p], b = V[k][q]; V[k][p] = c * a - s * b; V[k][q] = s * a + c * b; }
    }
  }
  let best = 0; for (let i = 1; i < 4; i++) if (A[i][i] > A[best][best]) best = i;
  return V.map(r => r[best]);
}
function expRot([x, y, z]) {  // Rodrigues
  const th = Math.hypot(x, y, z); if (th < 1e-12) return [[1, -z, y], [z, 1, -x], [-y, x, 1]];
  const [a, b, c] = [x / th, y / th, z / th], s = Math.sin(th), C = 1 - Math.cos(th);
  return [[1 - C * (b * b + c * c), -s * c + C * a * b, s * b + C * a * c], [s * c + C * a * b, 1 - C * (a * a + c * c), -s * a + C * b * c], [-s * b + C * a * c, s * a + C * b * c, 1 - C * (a * a + b * b)]];
}
function solve6(A, b) {  // Gaussian elimination with pivoting
  const M = A.map((r, i) => [...r, b[i]]);
  for (let c = 0; c < 6; c++) {
    let p = c; for (let r = c + 1; r < 6; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    [M[c], M[p]] = [M[p], M[c]]; if (Math.abs(M[c][c]) < 1e-15) return null;
    for (let r = c + 1; r < 6; r++) { const f = M[r][c] / M[c][c]; for (let k = c; k < 7; k++) M[r][k] -= f * M[c][k]; }
  }
  const x = new Array(6).fill(0);
  for (let r = 5; r >= 0; r--) { let s = M[r][6]; for (let k = r + 1; k < 6; k++) s -= M[r][k] * x[k]; x[r] = s / M[r][r]; }
  return x;
}

// world: [[x,y,z]] metres; img: [[u,v,zRel]] pixels (zRel = MediaPipe z times image width); cam: {f, cx, cy}
// Returns {R, t, rms} with img ~ project(R world + t).
export function solvePnP(world, img, {f, cx, cy}, iters = 12) {
  const q = img.map(p => [p[0] - cx, p[1] - cy, p[2]]);
  const h = horn(q, world);  // weak perspective start: s = pixels per metre at the hand
  let R = h.R, Z = f / h.s;
  const qc = q.reduce((a, p) => add(a, mul(p, 1 / q.length)), [0, 0, 0]), wc = world.reduce((a, p) => add(a, mul(p, 1 / world.length)), [0, 0, 0]);
  let t = sub([qc[0] * Z / f, qc[1] * Z / f, Z], rot(R, wc));
  let lambda = 1e-3, err = reproj(R, t, world, img, f, cx, cy);
  for (let it = 0; it < iters; it++) {
    const JTJ = Array.from({length: 6}, () => new Array(6).fill(0)), JTr = new Array(6).fill(0);
    for (let i = 0; i < world.length; i++) {
      const Rw = rot(R, world[i]), P = add(Rw, t), iz = 1 / P[2];
      const r = [f * P[0] * iz + cx - img[i][0], f * P[1] * iz + cy - img[i][1]];
      const dP = [[f * iz, 0, -f * P[0] * iz * iz], [0, f * iz, -f * P[1] * iz * iz]];
      // dP/domega = -[Rw]x, dP/dt = I
      const Sk = [[0, Rw[2], -Rw[1]], [-Rw[2], 0, Rw[0]], [Rw[1], -Rw[0], 0]];
      for (let k = 0; k < 2; k++) {
        const J = [...[0, 1, 2].map(c => dP[k][0] * Sk[0][c] + dP[k][1] * Sk[1][c] + dP[k][2] * Sk[2][c]), ...dP[k]];
        for (let a = 0; a < 6; a++) { JTr[a] += J[a] * r[k]; for (let b = 0; b < 6; b++) JTJ[a][b] += J[a] * J[b]; }
      }
    }
    for (let a = 0; a < 6; a++) JTJ[a][a] *= 1 + lambda;
    const d = solve6(JTJ, JTr.map(v => -v)); if (!d) break;
    const R2 = matmul(expRot(d.slice(0, 3)), R), t2 = add(t, d.slice(3)), e2 = reproj(R2, t2, world, img, f, cx, cy);
    if (e2 < err) { R = R2; t = t2; lambda *= .3; if (err - e2 < 1e-6) { err = e2; break; } err = e2; } else lambda *= 10;
  }
  return {R, t, rms: Math.sqrt(err / world.length)};
}
function reproj(R, t, world, img, f, cx, cy) {
  let e = 0;
  for (let i = 0; i < world.length; i++) { const P = add(rot(R, world[i]), t); e += (f * P[0] / P[2] + cx - img[i][0]) ** 2 + (f * P[1] / P[2] + cy - img[i][1]) ** 2; }
  return e;
}
export const project = (P, {f, cx, cy}) => [f * P[0] / P[2] + cx, f * P[1] / P[2] + cy];
export const backProject = (u, v, Z, {f, cx, cy}) => [(u - cx) * Z / f, (v - cy) * Z / f, Z];
export {sub, add, mul};

// One Euro filter (Casiez 2012) on a vector: heavy smoothing when still, almost none when moving fast
export class OneEuro {
  constructor(minCutoff = 1, beta = 0, dCutoff = 1) { Object.assign(this, {minCutoff, beta, dCutoff}); this.x = null; }
  reset() { this.x = null; }
  filter(v, t) {  // t in seconds
    if (!this.x || t <= this.t || t - this.t > .3) { this.x = v.slice(); this.dx = v.map(() => 0); this.t = t; return v; }
    const dt = t - this.t, alpha = c => 1 / (1 + 1 / (2 * Math.PI * c * dt));
    const ad = alpha(this.dCutoff);
    this.dx = v.map((x, i) => this.dx[i] + ad * ((x - this.x[i]) / dt - this.dx[i]));
    const a = alpha(this.minCutoff + this.beta * Math.hypot(...this.dx));
    this.x = v.map((x, i) => this.x[i] + a * (x - this.x[i])); this.t = t;
    return this.x;
  }
}
