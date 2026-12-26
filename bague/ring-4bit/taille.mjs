// The size of a ring. A bank card lies beside the hand: it measures 85.60 x 53.98 mm everywhere in the world, so it gives the scale of the picture.
// Then the finger is measured on the picture itself, from one edge of its skin to the other.
import {add, sub, mul, dot, cross, norm, project} from './pose.mjs';
export const CARD = [.0856, .05398, .00318];  // metres: long side, short side, round of the corners
const FLAT = .00076;                          // its thickness

// ---------- edges ----------
// I: {d: bytes, w, h}. Where the colour changes along the line p + n t, |t| < R: the strongest places first, finer than a point of the picture
function steps(I, p, n, R, most = 4) {
  const H = .5, m = Math.ceil(R / H), c = new Float32Array((2 * m + 7) * 3), {d, w, h} = I;
  for (let i = -m - 3; i <= m + 3; i++) { const x = Math.max(0, Math.min(w - 1.001, p[0] + n[0] * i * H - .5)), y = Math.max(0, Math.min(h - 1.001, p[1] + n[1] * i * H - .5)), a = x | 0, b = y | 0, u = x - a, v = y - b, k = (b * w + a) * 4; for (let q = 0; q < 3; q++) c[(i + m + 3) * 3 + q] = (d[k + q] * (1 - u) + d[k + 4 + q] * u) * (1 - v) + (d[k + 4 * w + q] * (1 - u) + d[k + 4 * w + 4 + q] * u) * v; }
  const g = new Float32Array(2 * m + 1); for (let i = 0; i <= 2 * m; i++) { let s = 0; for (let q = 0; q < 3; q++) { const o = i * 3 + q, e = c[o + 18] + 2 * c[o + 15] + 2 * c[o + 12] - 2 * c[o + 6] - 2 * c[o + 3] - c[o]; s += e * e; } g[i] = Math.sqrt(s); }
  const P = []; for (let i = 1; i < 2 * m; i++) if (g[i] > g[i - 1] && g[i] >= g[i + 1] && g[i] > 14) { const e = (g[i - 1] - g[i + 1]) / (2 * (g[i - 1] - 2 * g[i] + g[i + 1])); P.push([(i - m + e) * H, g[i]]); } return P.sort((a, b) => b[1] - a[1]).slice(0, most);
}
const fit = (S, deg) => { const n = deg + 1, M = Array.from({length: n}, () => new Array(n + 1).fill(0)); for (const [u, t, k] of S) for (let a = 0; a < n; a++) { for (let b = 0; b < n; b++) M[a][b] += k * u ** (a + b); M[a][n] += k * t * u ** a; } for (let c = 0; c < n; c++) { let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r; [M[c], M[p]] = [M[p], M[c]]; if (Math.abs(M[c][c]) < 1e-9) return null; for (let r = 0; r < n; r++) if (r !== c) { const f = M[r][c] / M[c][c]; for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k]; } } return M.map((r, i) => r[n] / r[i]); }, val = (c, u) => c.reduce((s, v, i) => s + v * u ** i, 0);
// the smooth lines that most of the edges found at the stations u agree on, best first. C: [[u, [[t, strength]]]]; near: where it is expected and how far it can be; trust: how much that counts
function lines(C, deg, near, keep = 3, trust = .35) {
  const all = []; let seed = 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647, F = C.filter(c => c[1].length); if (F.length < C.length * .4) return [];
  for (let k = 0; k < 260; k++) { const S = []; for (let i = 0; i <= deg; i++) { const part = F.length / (deg + 1), [u, P] = F[Math.min(F.length - 1, Math.floor((i + rnd()) * part))], [t] = P[Math.floor(rnd() * rnd() * P.length)]; S.push([u, t, 1]); } let c = fit(S, deg); if (!c || deg === 2 && Math.abs(c[2]) > .25 * near[1]) continue; let G = null, s = 0; for (let r = 0; r < 2; r++) { G = []; s = 0; for (const [u, P] of F) { const v = val(c, u); let b = null; for (const p of P) if (Math.abs(p[0] - v) < (r ? 1 : 1.6) && (!b || p[1] > b[1])) b = p; if (b) { G.push([u, b[0], 1]); s += Math.min(1, b[1] / 90) + .4; } } if (G.length < C.length * .45) break; c = fit(G, deg); if (!c) break; } if (!c || G.length < C.length * .45) continue; const off = Math.abs(val(c, 0) - near[0]) / near[1]; all.push({c, s: s / C.length / 1.4 - trust * off * off, share: G.length / C.length, rms: Math.sqrt(G.reduce((a, [u, t]) => a + (t - val(c, u)) ** 2, 0) / G.length)}); }
  all.sort((a, b) => b.s - a.s); const out = []; for (const l of all) if (!out.some(o => Math.abs(val(o.c, 0) - val(l.c, 0)) < 1.5)) { out.push(l); if (out.length === keep) break; } return out;
}

// ---------- where the card is, in space ----------
const rot = (R, v) => R.map(r => dot(r, v)), matmul = (A, B) => A.map(r => [0, 1, 2].map(j => r[0] * B[0][j] + r[1] * B[1][j] + r[2] * B[2][j]));
// Horn: rotation R and scale s with pts ~ s R tpl + t (least squares)
function horn(pts, tpl) {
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

// world: [[x, y, z]] metres; img: [[u, v, 0]] pixels -> {R, t, rms} with img ~ project(R world + t)
function solvePnP(world, img, {f, cx, cy}, iters = 12) {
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
// guess: about where its four corners are in the picture, in turn. -> {R, t, rms, corners, sure}: its place in space, null when no card is there
export function findCard(I, guess, K) {
  const wide = Math.hypot(guess[1][0] - guess[0][0], guess[1][1] - guess[0][1]) > Math.hypot(guess[2][0] - guess[1][0], guess[2][1] - guess[1][1]), [a, b] = (wide ? [CARD[0], CARD[1]] : [CARD[1], CARD[0]]).map(v => v / 2), W = [[-a, -b, 0], [a, -b, 0], [a, b, 0], [-a, b, 0]]; let Q = guess, best = null;
  for (const reach of [.13, .04]) {
    const L = Q.map((p, i) => { const e = Q[(i + 1) % 4], l = Math.hypot(e[0] - p[0], e[1] - p[1]), d = [(e[0] - p[0]) / l, (e[1] - p[1]) / l], n = [-d[1], d[0]], m = [(p[0] + e[0]) / 2, (p[1] + e[1]) / 2], R = Math.max(4, reach * Math.hypot(Q[2][0] - Q[0][0], Q[2][1] - Q[0][1])), C = Array.from({length: 40}, (_, k) => { const u = ((k + .5) / 20 - 1) * .86; return [u, steps(I, [m[0] + d[0] * u * l / 2, m[1] + d[1] * u * l / 2], n, R)]; }); return lines(C, 1, [0, R]).map(o => ({...o, p: [m[0] + n[0] * o.c[0], m[1] + n[1] * o.c[0]], d: [d[0] * l / 2 + n[0] * o.c[1], d[1] * l / 2 + n[1] * o.c[1]]})); }); if (L.some(l => !l.length)) return null;
    const meet = (x, y) => { const D = x.d[0] * y.d[1] - x.d[1] * y.d[0], t = ((y.p[0] - x.p[0]) * y.d[1] - (y.p[1] - x.p[1]) * y.d[0]) / D; return [x.p[0] + x.d[0] * t, x.p[1] + x.d[1] * t, 0]; }; best = null;
    for (const p of L[0]) for (const q of L[1]) for (const r of L[2]) for (const s of L[3]) { const c = [meet(s, p), meet(p, q), meet(q, r), meet(r, s)], o = solvePnP(W, c, K), side = Math.hypot(c[2][0] - c[0][0], c[2][1] - c[0][1]), v = p.s + q.s + r.s + s.s - 160 * o.rms / side; if (!best || v > best.v) best = {...o, v, corners: c.map(x => x.slice(0, 2)), off: o.rms / side, sure: Math.min(p.share, q.share, r.share, s.share)}; }
    Q = best.corners;
  }
  return best.off < .006 && best.sure > .55 && best.t[2] > 0 ? best : null;
}

// ---------- the finger ----------
// width of a finger that lies on the same table: c its middle and e its direction in the picture, half its half-width (all in pixels), len: how far along it is looked at; thick: its thickness over its width
export function width(I, {c, e, half, len}, card, K, thick = .96) {
  const n = [-e[1], e[0]], side = s => { const C = Array.from({length: 21}, (_, k) => { const u = k / 10 - 1, p = [c[0] + e[0] * u * len + n[0] * s * half, c[1] + e[1] * u * len + n[1] * s * half]; return [u, steps(I, p, n, half * .32)]; }); return lines(C, 2, [0, half * .32], 1, 1.6)[0]; }, L = side(-1), R = side(1); if (!L || !R) return null;
  // The two edges are seen along two rays which touch the finger without entering it: an oval tube lying on the table, cut across. Two unknowns, its place and its half-width, and two equations.
  const ray = p => [(p[0] - K.cx) / K.f, (p[1] - K.cy) / K.f, 1], N = card.R.map(r => r[2]), up = norm(dot(N, card.t) > 0 ? mul(N, -1) : N), O = sub(card.t, mul(up, FLAT)), at = u => { const r = ray([c[0] + e[0] * u, c[1] + e[1] * u]); return mul(r, dot(O, up) / dot(r, up)); };
  const X = cross(norm(sub(at(len), at(-len))), up), flat = p => [dot(p, X), dot(p, up)], cam = flat(mul(O, -1)), mid = flat(ray(c)), touch = t => { const [x, z] = flat(ray([c[0] + n[0] * t, c[1] + n[1] * t])), l = Math.hypot(x, z), a = z / l, b = -x / l; return [a, b * thick - Math.sign(a * mid[0] + b * mid[1]) * Math.hypot(a, b * thick), a * cam[0] + b * cam[1]]; };
  const [a, b, k] = touch(L.c[0] - half), [a2, b2, k2] = touch(R.c[0] + half), w = 2 * (a * k2 - a2 * k) / (a * b2 - a2 * b); if (!(w > .008 && w < .035)) return null;
  return {w, sure: Math.min(L.share, R.share), rms: Math.max(L.rms, R.rms)};
}
// From the width to the distance round it. Measured on 837 people, photographed and with a tape (Greiner, Hand anthropometry of U.S. Army personnel, 1991): 3.12 times the width for women, 3.03 for men.
// Two people with the same width differ by a few millimetres round the finger: what comes out is a range, not a number.
export const ROUND = 3.08;
export const french = (base, knuckle) => { const b = 1000 * ROUND * base, k = 1000 * ROUND * knuckle; return k > b ? (b + k) / 2 : b; };  // a ring passes the knuckle, then holds on the base: halfway, as jewellers do

// ---------- a ring that already fits, lying on the same table ----------
// It is a wall with a height: from above one sees its upper edges, inner and outer, and parts of its lower ones, all circles once laid flat on the table. The four are looked for together.
// c: about where its middle is in the picture -> the inner circumference in millimetres
export function ringOnTable(I, c, card, K) {
  const N = card.R.map(r => r[2]), up = norm(dot(N, card.t) > 0 ? mul(N, -1) : N), O = sub(card.t, mul(up, FLAT)), on = p => { const r = [(p[0] - K.cx) / K.f, (p[1] - K.cy) / K.f, 1]; return mul(r, dot(O, up) / dot(r, up)); }, X = card.R.map(r => r[0]), Y = cross(up, X), M = 96, o = on(c), foot = [dot(mul(o, -1), X), dot(mul(o, -1), Y)], high = -dot(O, up), px = (x, y) => project(add(o, add(mul(X, x), mul(Y, y))), K);
  // every change of colour on 96 lines that leave from the middle, in metres on the table
  const look = (cx, cy) => Array.from({length: M}, (_, k) => { const a = k / M * 2 * Math.PI, C = Math.cos(a), S = Math.sin(a), p = px(cx + .003 * C, cy + .003 * S), q = px(cx + .0165 * C, cy + .0165 * S), l = Math.hypot(q[0] - p[0], q[1] - p[1]), n = [(q[0] - p[0]) / l, (q[1] - p[1]) / l], m = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]; return steps(I, m, n, l / 2, 9).map(([t, g]) => { const v = sub(on([m[0] + n[0] * t, m[1] + n[1] * t]), o), x = dot(v, X), y = dot(v, Y); return [Math.hypot(x - cx, y - cy), g, C, S]; }); });
  const far = (C, S, x, y, r) => { const b = C * x + S * y, q = b * b - x * x - y * y + r * r; return q > 0 ? b + Math.sqrt(q) : 0; };  // from the middle to a circle, in one direction
  // z: [x, y, inner radius, thickness, height] -> for each line, where the edges should be: upper inner, upper outer, lower inner and lower outer where they show
  const edges = (z, C, S) => { const k = high / (high - z[4]), x = foot[0] - at[0] + (z[0] + at[0] - foot[0]) * k, y = foot[1] - at[1] + (z[1] + at[1] - foot[1]) * k, a = far(C, S, x, y, z[2] * k), b = far(C, S, x, y, (z[2] + z[3]) * k), c = far(C, S, z[0], z[1], z[2]), d = far(C, S, z[0], z[1], z[2] + z[3]); return [a, b, c < a - .00012 ? c : 0, d > b + .00012 ? d : 0]; };
  let at = [0, 0], L = look(0, 0), best = null; const near = .00016, W = [1.3, 1, .7, .4];
  const score = z => { let s = 0; for (const l of L) { if (!l.length) { s -= .6; continue; } const e = edges(z, l[0][2], l[0][3]); for (let i = 0; i < 4; i++) { if (!e[i]) continue; let g = 0; for (const p of l) { const d = Math.abs(p[0] - e[i]); if (d < near) g = Math.max(g, (.35 + .65 * Math.min(1, p[1] / 120)) * (1 - .4 * d / near)); } s += W[i] * (g || -.45); } } return s / M; };
  let seed = 5; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  for (let pass = 0; pass < 2; pass++) {
    const all = [], one = () => { for (let i = 0; i < 20; i++) { const P = L[Math.floor(rnd() * M)]; if (P.length) return P[Math.floor(rnd() * rnd() * P.length)]; } return null; };
    for (let k = 0; k < 1500; k++) { const [p, q, r] = [one(), one(), one()]; if (!p || !q || !r) return null; const [A, B, D] = [p, q, r].map(v => [v[0] * v[2], v[0] * v[3]]), w = 2 * (A[0] * (B[1] - D[1]) + B[0] * (D[1] - A[1]) + D[0] * (A[1] - B[1])); if (Math.abs(w) < 1e-8) continue; const a = A[0] ** 2 + A[1] ** 2, b = B[0] ** 2 + B[1] ** 2, d = D[0] ** 2 + D[1] ** 2, x = (a * (B[1] - D[1]) + b * (D[1] - A[1]) + d * (A[1] - B[1])) / w, y = (a * (D[0] - B[0]) + b * (A[0] - D[0]) + d * (B[0] - A[0])) / w, R = Math.hypot(A[0] - x, A[1] - y); if (R < .0066 || R > .0135 || Math.hypot(x, y) > .006) continue; let n = 0; for (const l of L) { if (!l.length) continue; const e = far(l[0][2], l[0][3], x, y, R); for (const v of l) if (Math.abs(v[0] - e) < near) { n++; break; } } if (n > M * .35) all.push([n, x, y, R]); }
    all.sort((a, b) => b[0] - a[0]); const tops = []; for (const a of all) if (!tops.some(t => Math.abs(t[3] - a[3]) + Math.hypot(t[1] - a[1], t[2] - a[2]) < .0002)) { tops.push(a); if (tops.length === 8) break; }
    // each circle may be the upper inner edge or the upper outer one, of a wall more or less thick and high
    const back = (x, y, R, h) => { const k = high / (high - h); return [foot[0] - at[0] + (x + at[0] - foot[0]) / k, foot[1] - at[1] + (y + at[1] - foot[1]) / k, R / k]; }, take = z => { const s = score(z); if (!best || s > best.s) best = {s, z}; };
    best = null; for (const [, x, y, R] of tops) for (let h = .001; h < .0085; h += .0005) { const [u, v, r] = back(x, y, R, h); for (let t = .0008; t < .0042; t += .0002) { if (r < .0118) take([u, v, r, t, h]); if (r - t > .0066) take([u, v, r - t, t, h]); } } if (!best) return null;
    for (let step = 1; step > .04; step *= .6) for (let k = 0; k < 40; k++) { const z = best.z.map((v, i) => v + (rnd() - .5) * step * [.0004, .0004, .0004, .0005, .0012][i]); if (z[3] > .0005 && z[4] > .0004 && z[2] > .0062) take(z); }
    if (!pass) { at = [at[0] + best.z[0], at[1] + best.z[1]]; L = look(...at); }
  }
  // the last word to the edges themselves: the upper inner one, brought down to the table
  const D = []; for (const l of L) { if (!l.length) continue; const e = edges(best.z, l[0][2], l[0][3])[0]; let b = null; for (const p of l) if (Math.abs(p[0] - e) < near && (!b || p[1] > b[1])) b = p; if (b) D.push(b[0] - e); } D.sort((a, b) => a - b); const r = best.z[2] + (D.length > M / 3 ? D[D.length >> 1] : 0) * (high - best.z[4]) / high;
  return {round: 2000 * Math.PI * r, sure: Math.max(0, Math.min(1, best.s / 2)), at: px(at[0] + best.z[0], at[1] + best.z[1]), shape: best.z};
}
