// Memory of the hand. While the finger is read clearly, small views of the skin around it are kept with the ring's place in them.
// Later, the present image is compared with the closest views: the skin itself says where the finger is, without drift,
// even when the detector loses the hand or names the wrong finger.
import {Flow, similarity, sampleAt as at} from './flux.mjs';

const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
export class Memory {
  constructor(max = 16) { this.max = max; this.views = []; this.n = 0; this.free(); }
  clear() { this.views = []; this.free(); }
  free() { this.seat = {along: 0, across: 0, weight: 0, held: false}; }
  // The seat of the ring is one place on the skin, the same in every view: the long average of what the detector says, never one reading.
  place(p, sign = 1) { const c = Math.cos(p.turn), z = Math.sin(p.turn), {along: a, across: b} = this.seat; return {...p, x: p.x + sign * (a * c - b * z) * p.size, y: p.y + sign * (a * z + b * c) * p.size}; }
  weigh(R, m, w) {
    if (this.seat.held) return; const dx = (m.x - R.x) / R.size, dy = (m.y - R.y) / R.size, c = Math.cos(R.turn), z = Math.sin(R.turn), u = dx * c + dy * z, v = -dx * z + dy * c, S = this.seat;
    if (Math.hypot(u, v) > .012 && S.weight > 8) return;  // a slip of the detector does not count
    S.weight = Math.min(240, S.weight + w); const g = w / S.weight; S.along += u * g; S.across += v * g;
  }
  // The visitor puts the ring where it should be: it stays there.
  hold(R, x, y) { this.seat.held = false; this.seat.weight = 0; this.weigh(R, {x, y}, 1); this.seat.held = true; }

  // pose: {x, y, turn, size, d, dor}: place in the small image, direction on the picture, pixels per metre, 3D directions
  learn(pyr, pose, keep, worth) {
    const r = Math.max(22, Math.min(90, .030 * pose.size)), c = Flow.corners(pyr[0], pose.x, pose.y, r, keep, 7, 14).slice(0, 60); if (c.length < 16) return false;
    this.views.push({pyr, pose: this.place(pose, -1), c, worth, id: ++this.n, used: this.n});
    if (this.views.length > this.max) { const old = this.views.slice(0, -1).reduce((a, b) => a.worth * .5 + a.used * .02 < b.worth * .5 + b.used * .02 ? a : b); this.views.splice(this.views.indexOf(old), 1); }
    return true;
  }

  // how differently the finger is seen: turn on the picture, tilt in space, size
  static gap(a, b) { const dot = (u, v) => u[0] * v[0] + u[1] * v[1] + u[2] * v[2]; return Math.abs(wrap(a.turn - b.turn)) * .5 + (1 - dot(a.d, b.d)) * 2 + (1 - dot(a.dor, b.dor)) * 2 + Math.abs(Math.log(a.size / b.size)) * 1.2; }

  recall(pyr, pose, keep = () => true) {
    const near = this.views.map(v => [Memory.gap(v.pose, pose), v]).filter(q => q[0] < 1.6).sort((a, b) => a[0] - b[0]).slice(0, 3); let best = null;
    for (const [gap, v] of near) {
      const t = wrap(pose.turn - v.pose.turn), k = pose.size / v.pose.size, a = k * Math.cos(t), b = k * Math.sin(t), p = [], q = [];
      for (const [x, y] of v.c) {
        const dx = x - v.pose.x, dy = y - v.pose.y, f = follow(v.pyr, pyr, x, y, pose.x + a * dx - b * dy, pose.y + b * dx + a * dy, a, b);
        if (f && keep(f[0], f[1])) { p.push([x, y]); q.push(f); }
      }
      const T = similarity(p, q, 1.8, .45, 2.2); if (!T) continue;
      const share = T.n / v.c.length, c = [T.a * v.pose.x - T.b * v.pose.y + T.tx, T.b * v.pose.x + T.a * v.pose.y + T.ty];
      const r = {x: c[0], y: c[1], turn: wrap(v.pose.turn + Math.atan2(T.b, T.a)), size: v.pose.size * Math.hypot(T.a, T.b), n: T.n, share, sure: Math.min(1, T.n / 14) * Math.min(1, share / .34), gap, view: v};
      if (!best || r.sure > best.sure) best = r;
    }
    if (!best) return null;
    best.view.used = ++this.n; return this.place(best);
  }
}

// One patch of a kept view searched in the present image, turned and scaled as the finger is now. Coarse to fine.
function follow(A, B, x0, y0, X0, Y0, a, b, R = 4) {
  const k2 = a * a + b * b, ia = a / k2, ib = -b / k2; let u = 0, v = 0, err = 99, vi = 0, vc = 0;
  for (let l = A.length - 1; l >= 0; l--) {
    const s = 1 / (1 << l), P = A[l], Q = B[l], x = x0 * s, y = y0 * s, X = X0 * s, Y = Y0 * s; if (l < A.length - 1) { u *= 2; v *= 2; }
    const n = (2 * R + 1) ** 2, I = new Float32Array(n), gx = new Float32Array(n), gy = new Float32Array(n), e = R * Math.sqrt(1 / k2) * 1.5 + 2;
    if (x < e || y < e || x > P.w - e - 2 || y > P.h - e - 2) continue;
    let m = 0, mean = 0; for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++, m++) { I[m] = at(P, x + ia * i - ib * j, y + ib * i + ia * j); mean += I[m]; } mean /= n;
    let xx = 0, xy = 0, yy = 0; m = 0; const W = 2 * R + 1;
    for (let j = 0; j < W; j++) for (let i = 0; i < W; i++, m++) { gx[m] = (I[j * W + Math.min(W - 1, i + 1)] - I[j * W + Math.max(0, i - 1)]) / (i && i < W - 1 ? 2 : 1); gy[m] = (I[Math.min(W - 1, j + 1) * W + i] - I[Math.max(0, j - 1) * W + i]) / (j && j < W - 1 ? 2 : 1); xx += gx[m] * gx[m]; xy += gx[m] * gy[m]; yy += gy[m] * gy[m]; }
    const det = xx * yy - xy * xy; if (det < 1) continue;
    for (let it = 0; it < 12; it++) {
      if (X + u < R + 2 || Y + v < R + 2 || X + u > Q.w - R - 3 || Y + v > Q.h - R - 3) return null;
      const D = new Float32Array(n); let q = 0; m = 0; for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++, m++) { D[m] = at(Q, X + u + i, Y + v + j); q += D[m]; } q /= n;
      vi = vc = 0; let c = 0; for (m = 0; m < n; m++) { vi += (I[m] - mean) ** 2; vc += (D[m] - q) ** 2; c += (I[m] - mean) * (D[m] - q); }
      const gain = Math.sqrt(vi / Math.max(vc, 1e-3)); let bx = 0, by = 0; for (m = 0; m < n; m++) { const d = I[m] - mean - (D[m] - q) * Math.min(2.5, gain); bx += d * gx[m]; by += d * gy[m]; }  // light may have changed since: only the pattern counts
      err = c / Math.sqrt(Math.max(1e-3, vi * vc)); const du = (yy * bx - xy * by) / det, dv = (xx * by - xy * bx) / det; u += du; v += dv; if (du * du + dv * dv < 1e-3) break;
    }
    if (l === 0 && Math.hypot(u, v) > 26) return null;
  }
  return err > .72 && err <= 1.01 ? [X0 + u, Y0 + v] : null;
}
