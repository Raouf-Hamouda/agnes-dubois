// The motion of the picture between two frames around the finger. First a wide search says how far it jumped, then small details of the skin are followed finely.
// When speed smears the details, the whole patch is laid on the new picture instead. The motion kept is the one that explains the finger itself, not what is behind it.
export class Flow {
  constructor() { this.prev = this.kept = null; this.age = 0; this.renew = 5; }
  static pyramid(gray, w, h, levels = 3) {
    const P = [{d: gray, w, h}];
    for (let k = 1; k < levels; k++) {
      const a = P[k - 1], W = a.w >> 1, H = a.h >> 1, d = new Float32Array(W * H);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = 2 * y * a.w + 2 * x; d[y * W + x] = (a.d[i] + a.d[i + 1] + a.d[i + a.w] + a.d[i + a.w + 1]) / 4; }
      P.push({d, w: W, h: H});
    }
    return P;
  }
  // corners of the previous image inside a disc, best one per cell; keep(x, y) filters
  static corners(L, cx, cy, r, keep, cell = 9, floor = 60) {
    const {d, w, h} = L, out = [];
    for (let gy = Math.max(6, cy - r); gy < Math.min(h - 7, cy + r); gy += cell) for (let gx = Math.max(6, cx - r); gx < Math.min(w - 7, cx + r); gx += cell) {
      let best = 0, bx = 0, by = 0;
      for (let y = gy | 0; y < Math.min(h - 6, gy + cell); y += 2) for (let x = gx | 0; x < Math.min(w - 6, gx + cell); x += 2) {
        if ((x - cx) ** 2 + (y - cy) ** 2 > r * r || !keep(x, y)) continue;
        let a = 0, b = 0, c = 0;
        for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) { const k = (y + j) * w + x + i, ix = d[k + 1] - d[k - 1], iy = d[k + w] - d[k - w]; a += ix * ix; b += ix * iy; c += iy * iy; }
        const e = (a + c) / 2 - Math.sqrt(((a - c) / 2) ** 2 + b * b); if (e > best) { best = e; bx = x; by = y; }
      }
      if (best > floor) out.push([bx, by, best]);
    }
    return out.sort((p, q) => q[2] - p[2]).slice(0, 70);
  }
  // The hand as a cloud of points on the skin only: along the bones, as wide as the fingers. P: its 21 points on the small image, w: half a finger, (cx, cy): the ring
  // -> [x, y, weight for the jump of the whole hand, weight for the finger itself]
  static cloud(P, w, cx, cy) {
    const o = []; for (const [a, b, wide] of BONES) {
      const x = P[b][0] - P[a][0], y = P[b][1] - P[a][1], l = Math.hypot(x, y), n = Math.max(1, Math.min(9, Math.round(l / w / .9))), u = l > 1e-3 ? -y / l : 1, v = l > 1e-3 ? x / l : 0;
      for (let i = 0; i < n; i++) for (const k of [-.75, -.25, .25, .75]) { const t = (i + .5) / n, X = P[a][0] + x * t + u * k * w * wide, Y = P[a][1] + y * t + v * k * w * wide, d = ((X - cx) ** 2 + (Y - cy) ** 2) / (w * w); o.push([X, Y, .1 + Math.exp(-d / 60), .004 + Math.exp(-d / 16)]); }
    } return o;
  }
  // How far the hand jumped, however far: its cloud is tried at every place around on the smallest copy. guess: the jump if it goes on as before. -> pixels of the small image, and how badly it fits (0 to 1)
  static leap(A, B, cloud, guess = [0, 0], reach = 14) {
    const l = A.length - 1, k = 1 / (1 << l), a = A[l], b = B[l], gx = Math.round(guess[0] * k), gy = Math.round(guess[1] * k), P = []; let W = 0, m = 0, q = 0;
    for (const [X, Y, w] of cloud) { const x = Math.round((X + .5) * k - .5), y = Math.round((Y + .5) * k - .5); if (x < 0 || y < 0 || x >= a.w || y >= a.h) continue; const t = a.d[y * a.w + x]; P.push(x, y, t, w); W += w; m += w * t; q += w * t * t; }
    if (P.length < 80) return [...guess, 1]; const spread = q / W - (m / W) ** 2 + 8; let best = 1e9, u = gx, v = gy;
    for (let dy = -reach; dy <= reach; dy++) for (let dx = -reach; dx <= reach; dx++) {
      if (dx * dx + dy * dy > reach * reach) continue; const sx = gx + dx, sy = gy + dy; let c = 0, s = 0, e = 0;
      for (let i = 0; i < P.length; i += 4) { const x = P[i] + sx, y = P[i + 1] + sy; if (x < 0 || y < 0 || x >= b.w || y >= b.h) continue; const t = b.d[y * b.w + x] - P[i + 2], w = P[i + 3]; s += w * t; e += w * t * t; c += w; }
      if (c < W * .5) continue; const f = (e / c - (s / c) ** 2) / spread + .1 * (1 - c / W) + .06 * (dx * dx + dy * dy) / (reach * reach); if (f < best) { best = f; u = sx; v = sy; }
    }
    return [u / k, v / k, best];
  }
  static track(A, B, x0, y0, u0 = 0, v0 = 0, R = 4) {
    const I = PATCH[0], X = PATCH[1], Y = PATCH[2], D = PATCH[3];
    let u = u0 / (1 << A.length), v = v0 / (1 << A.length), err = 0;
    for (let k = A.length - 1; k >= 0; k--) {
      const a = A[k], b = B[k], s = 1 / (1 << k), x = x0 * s, y = y0 * s; u *= 2; v *= 2;
      if (x < R + 2 || y < R + 2 || x > a.w - R - 3 || y > a.h - R - 3) continue;
      const n = (2 * R + 1) ** 2; let gxx = 0, gxy = 0, gyy = 0, m = 0;
      for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++, m++) { I[m] = at(a, x + i, y + j); X[m] = (at(a, x + i + 1, y + j) - at(a, x + i - 1, y + j)) / 2; Y[m] = (at(a, x + i, y + j + 1) - at(a, x + i, y + j - 1)) / 2; gxx += X[m] * X[m]; gxy += X[m] * Y[m]; gyy += Y[m] * Y[m]; }
      const det = gxx * gyy - gxy * gxy; if (det < 1) continue;
      for (let it = 0; it < 10; it++) {
        if (x + u < R + 2 || y + v < R + 2 || x + u > b.w - R - 3 || y + v > b.h - R - 3) return null;
        let bx = 0, by = 0, mean = 0; m = 0;
        for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++, m++) { D[m] = I[m] - at(b, x + u + i, y + v + j); mean += D[m]; }
        mean /= n; err = 0; for (m = 0; m < n; m++) { const e = D[m] - mean; bx += e * X[m]; by += e * Y[m]; err += Math.abs(e); }  // the mean goes: exposure changes are not motion
        const du = (gyy * bx - gxy * by) / det, dv = (gxx * by - gxy * bx) / det; u += du; v += dv; if (du * du + dv * dv < 4e-4) break;
      }
    }
    return err / (2 * R + 1) ** 2 < 11 ? [x0 + u, y0 + v] : null;
  }
  // how badly a motion explains the finger: 0 is perfect, 1 is no better than a flat grey
  static misfit(A, B, cloud, T, l = 1) {
    const k = 1 / (1 << l), a = A[l], b = B[l], in_ = (L, x, y) => x > 1 && y > 1 && x < L.w - 3 && y < L.h - 3; let w = 0, m = 0, e = 0, c = 0, v = 0, all = 0;
    for (const [x, y, , g] of cloud) { const p = x * k, q = y * k; if (g < .02 || !in_(a, p, q)) continue; all += g; const X = T.a * p - T.b * q + T.tx * k, Y = T.b * p + T.a * q + T.ty * k; if (!in_(b, X, Y)) continue; const t = sampleAt(a, p, q), d = sampleAt(b, X, Y) - t; w += g; m += g * d; e += g * d * d; c += g * t; v += g * t * t; }
    return w < all * .5 || !w ? 1 : (e / w - (m / w) ** 2) / (v / w - (c / w) ** 2 + 12);
  }
  // the finger and what is around it on the hand, laid on the new picture: turn, size and place together; points that do not agree count less
  static whole(A, B, cloud, cx, cy, r, u, v) {
    let a = 1, b = 0;  // about the ring: q = c + (u, v) + [a -b; b a] (p - c)
    for (let l = A.length - 1; l >= (r < 30 ? 0 : 1); l--) {
      const k = 1 / (1 << l), L = B[l], O = A[l], x0 = cx * k, y0 = cy * k, P = []; for (const [x, y, far, near] of cloud) { const p = x * k, q = y * k, g = l === A.length - 1 ? far * .3 + near : near; if (g > .02 && p > 1 && q > 1 && p < O.w - 3 && q < O.h - 3) P.push([p, q, g, sampleAt(O, p, q)]); } let tx = u * k, ty = v * k; if (P.length < 24) continue;
      for (let it = 0; it < 14; it++) {
        const D = [], J = []; let W = 0, m = 0; for (const [x, y, g, t] of P) { const dx = x - x0, dy = y - y0, X = x0 + tx + a * dx - b * dy, Y = y0 + ty + b * dx + a * dy; if (X < 2 || Y < 2 || X > L.w - 4 || Y > L.h - 4) continue; const e = sampleAt(L, X, Y) - t; D.push([e, g]); W += g; m += g * e; const ix = (sampleAt(L, X + 1, Y) - sampleAt(L, X - 1, Y)) / 2, iy = (sampleAt(L, X, Y + 1) - sampleAt(L, X, Y - 1)) / 2; J.push([ix, iy, ix * dx + iy * dy, iy * dx - ix * dy]); }
        if (D.length < 24) return null; m /= W; const S = D.map(d => Math.abs(d[0] - m)).sort((p, q) => p - q)[D.length >> 1] * 2.5 + 3, H = Array.from({length: 4}, () => [0, 0, 0, 0, 0]);
        D.forEach(([e, g], i) => { const f = e - m, w = g / (1 + (f / S) ** 2) ** 2, j = J[i]; for (let p = 0; p < 4; p++) { for (let q = 0; q < 4; q++) H[p][q] += w * j[p] * j[q]; H[p][4] -= w * j[p] * f; } });
        const s = solve(H, r * k); if (!s) return null; tx += s[0]; ty += s[1]; a += s[2]; b += s[3]; if (Math.hypot(a, b) < .75 || Math.hypot(a, b) > 1.33) return null; if (s[0] * s[0] + s[1] * s[1] < 1e-4 && Math.abs(s[2]) + Math.abs(s[3]) < 2e-4) break;
      }
      u = tx / k; v = ty / k;
    }
    return {a, b, tx: cx + u - a * cx + b * cy, ty: cy + v - b * cx - a * cy, n: 8, share: .5};
  }
  // -> {a, b, tx, ty, n, share, misfit}: q = [a -b; b a] p + t, in the pixels of the small image; null when the motion is not clear
  // region: {x, y, r, cloud}; guess: how far it moved on the picture before
  step(gray, w, h, region, keep = () => true, guess) {
    const cur = Flow.pyramid(gray, w, h), old = this.prev; this.prev = this.now = cur;
    if (!old || !region || old[0].w !== w || old[0].h !== h) { this.kept = null; return null; }
    // points of the skin are followed for a few frames before new ones are looked for
    const R2 = (region.r * 1.15) ** 2; let from = this.kept?.filter(([x, y]) => (x - region.x) ** 2 + (y - region.y) ** 2 < R2 && keep(x, y)); if (!from || from.length < 28 || ++this.age >= this.renew) { from = Flow.corners(old[0], region.x, region.y, region.r, keep); this.age = 0; }
    const p = [], q = [], C = region.cloud, [u, v, far] = Flow.leap(old, cur, C, guess ?? undefined);
    for (const [x, y] of from) {
      const f = Flow.track(old, cur, x, y, u, v); if (!f) continue;
      const g = Flow.track(cur, old, f[0], f[1], -u, -v); if (!g || Math.hypot(g[0] - x, g[1] - y) > .8) continue;  // there and back
      p.push([x, y]); q.push(f);
    }
    let T = similarity(p, q); const bad = t => t ? Flow.misfit(old, cur, C, t) : 1; let e = bad(T);
    if (e > .12) { const w = Flow.whole(old, cur, C, region.x, region.y, region.r * .6, u, v), f = bad(w); if (f < e * .9) { T = w; e = f; } if (e > .6) T = far < .5 ? {...STILL, tx: u, ty: v, n: 4, share: .5} : null; }  // all smeared: the jump alone
    this.kept = null; if (!T) return null; T.misfit = e;
    if (T.n > 8) this.kept = q.filter(([x, y], i) => { const u = T.a * p[i][0] - T.b * p[i][1] + T.tx - x, v = T.b * p[i][0] + T.a * p[i][1] + T.ty - y; return u * u + v * v < 1.44; });
    return T;
  }
}
export const sampleAt = (L, x, y) => { const i = x | 0, j = y | 0, u = x - i, v = y - j, k = j * L.w + i, d = L.d; return (d[k] * (1 - u) + d[k + 1] * u) * (1 - v) + (d[k + L.w] * (1 - u) + d[k + L.w + 1] * u) * v; };

// the bones between the 21 points, and how much wider than a finger the hand is there
const BONES = [[0, 1, 1.4], [1, 2, 1.3], [2, 3, 1.1], [3, 4, 1], ...[5, 9, 13, 17].flatMap(f => [[0, f, 1.4], [f, f + 1, 1], [f + 1, f + 2, .95], [f + 2, f + 3, .85]])];
// four unknowns; the turn and the size are measured on a patch of radius r
function solve(H, r) {
  const n = 4, d = [1, 1, r * r / 4, r * r / 4], t = H[0][0] + H[1][1]; for (let i = 0; i < n; i++) H[i][i] += 1e-3 * t * d[i] + 1e-6;
  for (let i = 0; i < n; i++) { let p = i; for (let k = i + 1; k < n; k++) if (Math.abs(H[k][i]) > Math.abs(H[p][i])) p = k; [H[i], H[p]] = [H[p], H[i]]; if (Math.abs(H[i][i]) < 1e-9) return null; for (let k = 0; k < n; k++) if (k !== i) { const f = H[k][i] / H[i][i]; for (let q = i; q <= n; q++) H[k][q] -= f * H[i][q]; } } return H.map((h, i) => h[n] / h[i]);
}
const at = sampleAt, PATCH = [0, 1, 2, 3].map(() => new Float32Array(81));

export function similarity(p, q, tol = 1.2, low = .8, high = 1.25) {
  const n = p.length; if (n < 8) return null;
  const fit = I => {
    let px = 0, py = 0, qx = 0, qy = 0; for (const i of I) { px += p[i][0]; py += p[i][1]; qx += q[i][0]; qy += q[i][1]; } const m = I.length; px /= m; py /= m; qx /= m; qy /= m;
    let s = 0, a = 0, b = 0; for (const i of I) { const x = p[i][0] - px, y = p[i][1] - py, X = q[i][0] - qx, Y = q[i][1] - qy; s += x * x + y * y; a += x * X + y * Y; b += x * Y - y * X; }
    if (s < 1e-6) return null; a /= s; b /= s; return {a, b, tx: qx - a * px + b * py, ty: qy - b * px - a * py};
  };
  const inl = T => { const o = []; for (let i = 0; i < n; i++) { const x = p[i][0], y = p[i][1], u = T.a * x - T.b * y + T.tx - q[i][0], v = T.b * x + T.a * y + T.ty - q[i][1]; if (u * u + v * v < tol * tol) o.push(i); } return o; };
  let best = [], seed = 1; const rnd = () => (seed = seed * 16807 % 2147483647) % n;
  for (let k = 0; k < 60; k++) { const i = rnd(), j = rnd(); if (i === j || Math.hypot(p[i][0] - p[j][0], p[i][1] - p[j][1]) < 8) continue; const T = fit([i, j]); if (!T) continue; const o = inl(T); if (o.length > best.length) best = o; }
  if (best.length < 8) return null;
  let T = fit(best); best = inl(T); if (best.length < 8) return null; T = fit(best);
  const s = Math.hypot(T.a, T.b); if (s < low || s > high) return null;
  return {...T, n: best.length, share: best.length / n};
}

// one motion after another, and a point carried by it
export const chain = (A, B) => ({a: B.a * A.a - B.b * A.b, b: B.b * A.a + B.a * A.b, tx: B.a * A.tx - B.b * A.ty + B.tx, ty: B.b * A.tx + B.a * A.ty + B.ty});
export const STILL = {a: 1, b: 0, tx: 0, ty: 0};
