// Image motion between two consecutive frames around the finger: corners, pyramidal Lucas-Kanade, robust similarity.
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
  static track(A, B, x0, y0, R = 4) {
    const I = PATCH[0], X = PATCH[1], Y = PATCH[2], D = PATCH[3];
    let u = 0, v = 0, err = 0;
    for (let k = A.length - 1; k >= 0; k--) {
      const a = A[k], b = B[k], s = 1 / (1 << k), x = x0 * s, y = y0 * s; u *= k === A.length - 1 ? 1 : 2; v *= k === A.length - 1 ? 1 : 2;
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
  // -> {a, b, tx, ty, n, share}: q = [a -b; b a] p + t, in the pixels of the small image; null when the motion is not clear
  step(gray, w, h, region, keep = () => true) {
    const cur = Flow.pyramid(gray, w, h), old = this.prev; this.prev = this.now = cur;
    if (!old || !region || old[0].w !== w || old[0].h !== h) { this.kept = null; return null; }
    // points of the skin are followed for a few frames before new ones are looked for
    const R2 = (region.r * 1.15) ** 2; let from = this.kept?.filter(([x, y]) => (x - region.x) ** 2 + (y - region.y) ** 2 < R2 && keep(x, y)); if (!from || from.length < 28 || ++this.age >= this.renew) { from = Flow.corners(old[0], region.x, region.y, region.r, keep); this.age = 0; }
    const p = [], q = [];
    for (const [x, y] of from) {
      const f = Flow.track(old, cur, x, y); if (!f) continue;
      const g = Flow.track(cur, old, f[0], f[1]); if (!g || Math.hypot(g[0] - x, g[1] - y) > .8) continue;  // there and back
      p.push([x, y]); q.push(f);
    }
    const T = similarity(p, q); this.kept = T && q.filter(([x, y], i) => { const u = T.a * p[i][0] - T.b * p[i][1] + T.tx - x, v = T.b * p[i][0] + T.a * p[i][1] + T.ty - y; return u * u + v * v < 1.44; });
    return T;
  }
}
export const sampleAt = (L, x, y) => { const i = x | 0, j = y | 0, u = x - i, v = y - j, k = j * L.w + i, d = L.d; return (d[k] * (1 - u) + d[k + 1] * u) * (1 - v) + (d[k + L.w] * (1 - u) + d[k + L.w + 1] * u) * v; };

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
export const then = (A, B) => ({a: B.a * A.a - B.b * A.b, b: B.b * A.a + B.a * A.b, tx: B.a * A.tx - B.b * A.ty + B.tx, ty: B.b * A.tx + B.a * A.ty + B.ty});
export const STILL = {a: 1, b: 0, tx: 0, ty: 0};
