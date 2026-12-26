// The visitor's hand in 3D: one free hand (MakeHuman, CC0) carried by the 21 points, its worn finger laid exactly on the one the tracker follows.
// Camera frame of the tracker: x right, y down, z forward, metres.
import {add, sub, mul, dot, cross, norm} from './pose.mjs';

const ROOT = [5, 9, 13, 17], mid = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
// the smallest turn that takes direction a onto b, applied to v
const carry = (a, b, v) => { const c = dot(a, b), k = cross(a, b); if (c < -.999) return v; const w = cross(k, v), z = cross(k, w), q = 1 / (1 + c); return [0, 1, 2].map(i => v[i] + w[i] + z[i] * q); };
const frame = (d, back) => { const lat = norm(cross(d, back)); return {d, lat, dor: cross(lat, d)}; };

// the frame of every bone from the 21 points: along it, across it, towards the back of the hand. sign: 1 for a left hand
function skeleton(P, sign) {
  const back = mul(norm(cross(sub(P[5], P[0]), sub(P[17], P[0]))), sign), B = new Array(22), to = (o, e, f) => ({o, len: Math.hypot(...sub(e, o)) || 1e-6, ...f});
  const palm = frame(norm(sub(P[9], P[0])), back); B[0] = B[1] = B[2] = to(P[0], P[9], palm);
  ROOT.forEach((m, k) => { const f = frame(norm(sub(P[m], P[0])), back); B[3 + k] = to(P[0], P[m], f); let d = f.d, dor = f.dor; for (let j = 0; j < 3; j++) { const e = norm(sub(P[m + j + 1], P[m + j])); dor = carry(d, e, dor); d = e; B[10 + 3 * k + j] = to(P[m + j], P[m + j + 1], frame(d, dor)); } });
  let d = palm.d, dor = palm.dor; for (let j = 0; j < 3; j++) { const e = norm(sub(P[2 + j], P[1 + j])); dor = carry(d, e, dor); d = e; B[7 + j] = to(P[1 + j], P[2 + j], frame(d, dor)); }
  return B;
}

export class Main {
  static async load(url) { return new Main(await (await fetch(url)).arrayBuffer()); }
  constructor(b) {
    const n = new DataView(b).getUint32(0, true), h = JSON.parse(new TextDecoder().decode(new Uint8Array(b, 4, n))); let o = 4 + n; this.n = h.n; this.J = h.joints;
    const p = new Int16Array(b, o, h.n * 3); o += Math.ceil(p.byteLength / 4) * 4; this.V = Float32Array.from(p, v => v * h.unit); this.I = new Uint8Array(b, o, h.n * 4); o += h.n * 4; this.W = Float32Array.from(new Uint8Array(b, o, h.n * 4), v => v / 255); o += h.n * 4; this.tri = new Uint16Array(b, o, h.t * 3);
    this.rest = skeleton(this.J, 1); this.pos = new Float32Array(h.n * 3); this.nor = new Float32Array(h.n * 3);
    this.seats = Object.fromEntries(ROOT.map((m, k) => [m, this.seat(m, 10 + 3 * k)])); this.wide = Math.hypot(...sub(this.J[5], this.J[17]));
  }
  // a finger of the hand at rest where a ring sits: middle, half width, half thickness, and the outline at 9 stations along the first phalanx
  seat(m, b) {
    const {o, d, lat, dor, len} = this.rest[b], S = Array.from({length: 9}, () => [9, -9, 9, -9]), v = [0, 0, 0], round = [];
    // the outline at a station comes from the edges of the mesh that cross it
    const loc = i => { for (let k = 0; k < 3; k++) v[k] = this.V[3 * i + k] - o[k]; return [dot(v, lat), dot(v, d) / len, dot(v, dor)]; }, mine = i => { let w = 0; for (let k = 0; k < 4; k++) if (this.I[4 * i + k] === b || this.I[4 * i + k] === b + 1) w += this.W[4 * i + k]; return w > .5; }, L = Array.from({length: this.n}, (_, i) => mine(i) ? loc(i) : null);
    for (let t = 0; t < this.tri.length; t += 3) for (let e = 0; e < 3; e++) { const a = L[this.tri[t + e]], c = L[this.tri[t + (e + 1) % 3]]; if (!a || !c) continue; for (let s = 0; s < 9; s++) { const y = .2 + .1 * s, u = (y - a[1]) / (c[1] - a[1]); if (!(u >= 0 && u <= 1)) continue; const x = a[0] + (c[0] - a[0]) * u, z = a[2] + (c[2] - a[2]) * u, q = S[s]; q[0] = Math.min(q[0], x); q[1] = Math.max(q[1], x); q[2] = Math.min(q[2], z); q[3] = Math.max(q[3], z); if (s === 3) round.push([x, z]); } }
    const at = S.map(q => ({x: (q[0] + q[1]) / 2, a: (q[1] - q[0]) / 2, z: (q[2] + q[3]) / 2, b: (q[3] - q[2]) / 2})), c = at[3]; return {b, len, stations: at, x: c.x, z: c.z, a: c.a, thick: c.b / c.a, t: .5, outline: round.map(([x, z]) => [(x - c.x) / c.a, (z - c.z) / c.a])};
  }
  // P: the 21 points; side: 'Left' or 'Right'; worn: {finger, C, d, lat, dor, A} from the tracker -> this.pos (and this.nor when asked)
  pose(P, side, worn, normals = true) {
    const sign = side === 'Left' ? 1 : -1, Q = P.map(p => p.slice()), m = worn.finger, s = this.seats[m], k = worn.A / s.a, {C, d, lat, dor} = worn, len = Math.hypot(...sub(P[m + 1], P[m])), own = (x, y, z) => add(add(add(C, mul(lat, sign * k * (x - s.x))), mul(d, y)), mul(dor, k * (z - s.z)));
    // the worn finger is where the tracker says; its two ends follow
    const a0 = Q[m], b0 = Q[m + 1]; Q[m] = own(0, -s.t * len, 0); Q[m + 1] = own(0, (1 - s.t) * len, 0); const shift = sub(Q[m + 1], b0); Q[m + 2] = add(Q[m + 2], shift); Q[m + 3] = add(Q[m + 3], shift);
    // The picture says surely where the other joints are, badly how far: each one moves only along its own line of sight,
    // until its finger lies beside the worn one, not through it, nor above it where the jewel stands.
    const beside = p => { const v = sub(p, C); return [dot(v, lat), dot(v, d), dot(v, dor)]; };
    for (const f of ROOT) if (f !== m) {
      const way = Math.sign(f - m) * -sign, gap = (worn.A + this.seats[f].a * k) * .96;
      for (let j = 0; j < 4; j++) {
        const p = Q[f + j], [x, y, z] = beside(p), r = beside(add(C, mul(p, 1 / p[2]))), o = [x - r[0] * p[2], y - r[1] * p[2], z - r[2] * p[2]], at = u => [o[0] + r[0] * u, o[1] + r[1] * u, o[2] + r[2] * u];  // the line of sight seen from the worn finger, u: depth
        let u = p[2]; const lift = -s.z * k + .35 * Math.max(0, Math.abs(y) - 1.5 * worn.A), near = v => Math.abs(v[1]) < 1.2 * len && Math.hypot(v[0], v[2]) < gap;
        if (z > lift && Math.abs(r[2]) > .15) u = (lift - o[2]) / r[2];
        if (near(at(u))) { const a = r[0] ** 2 + r[2] ** 2, b = o[0] * r[0] + o[2] * r[2], c = o[0] ** 2 + o[2] ** 2 - gap ** 2, q = b * b - a * c; if (q > 0) { const s = Math.sqrt(q), T = [(-b - s) / a, (-b + s) / a].filter(t => Math.abs(t - p[2]) < .035), cost = t => { const v = at(t); return Math.abs(t - u) + (v[0] * way < 0 ? .03 : 0) + 3 * Math.max(0, v[2] - lift); }; if (T.length) u = T.reduce((s, t) => cost(t) < cost(s) ? t : s); } }
        Q[f + j] = mul(p, Math.max(p[2] - .035, Math.min(p[2] + .035, u)) / p[2]);
      }
    }
    const B = skeleton(Q, sign), R = this.rest, palm = Math.hypot(...sub(Q[5], Q[17])) / this.wide, M = this.M ??= new Float32Array(22 * 12);
    for (let b = 0; b < 22; b++) {
      const t = B[b], r = R[b], sl = t.len / r.len, sr = b < 7 ? palm : k, st = b < 7 ? (palm + k) / 2 : k, own_ = b === s.b;
      const x = own_ ? {lat, d, dor, o: Q[m]} : t, X = mul(x.lat, sign * sr), Y = mul(x.d, sl), Zz = mul(x.dor, st);
      for (let i = 0; i < 3; i++) { for (let j = 0; j < 3; j++) M[12 * b + 4 * i + j] = X[i] * r.lat[j] + Y[i] * r.d[j] + Zz[i] * r.dor[j]; M[12 * b + 4 * i + 3] = x.o[i] - M[12 * b + 4 * i] * r.o[0] - M[12 * b + 4 * i + 1] * r.o[1] - M[12 * b + 4 * i + 2] * r.o[2]; }
    }
    const {V, I, W: w, pos, n} = this;
    for (let i = 0; i < n; i++) { const vx = V[3 * i], vy = V[3 * i + 1], vz = V[3 * i + 2]; let x = 0, y = 0, z = 0; for (let j = 4 * i; j < 4 * i + 4; j++) { const g = w[j]; if (!g) break; const q = 12 * I[j]; x += g * (M[q] * vx + M[q + 1] * vy + M[q + 2] * vz + M[q + 3]); y += g * (M[q + 4] * vx + M[q + 5] * vy + M[q + 6] * vz + M[q + 7]); z += g * (M[q + 8] * vx + M[q + 9] * vy + M[q + 10] * vz + M[q + 11]); } pos[3 * i] = x; pos[3 * i + 1] = y; pos[3 * i + 2] = z; }
    this.sign = sign; this.Q = Q; this.B = B; this.k = k; if (normals) this.normals(sign); return this;
  }
  normals(sign) {
    const {pos: p, nor: N, tri: T, n} = this; N.fill(0);
    for (let t = 0; t < T.length; t += 3) { const a = 3 * T[t], b = 3 * T[t + 1], c = 3 * T[t + 2], ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2], x = (uy * vz - uz * vy) * sign, y = (uz * vx - ux * vz) * sign, z = (ux * vy - uy * vx) * sign; N[a] += x; N[a + 1] += y; N[a + 2] += z; N[b] += x; N[b + 1] += y; N[b + 2] += z; N[c] += x; N[c + 1] += y; N[c + 2] += z; }
    for (let i = 0; i < 3 * n; i += 3) { const l = 1 / (Math.hypot(N[i], N[i + 1], N[i + 2]) || 1); N[i] *= l; N[i + 1] *= l; N[i + 2] *= l; }
  }
}

// The smallest ring that goes round a finger, and how far it moves along its own height for that.
// bore: the inner metal [x, z] around the ring's middle; outline: the skin of the finger [x, z] around its own middle, any order.
export function fitRing(bore, outline, clearance = .012) {
  const N = 90, R = new Float32Array(N).fill(9), slot = (x, z) => ((Math.atan2(x, z) / (2 * Math.PI) + 1) % 1) * N; for (const [x, z] of bore) { const k = Math.floor(slot(x, z)) % N; R[k] = Math.min(R[k], Math.hypot(x, z)); }
  for (let k = 0; k < N; k++) if (R[k] > 1) { let a = 1; while (R[(k + a) % N] > 1 && a < N) a++; R[k] = R[(k + a) % N]; }
  const at = (x, z) => { const s = slot(x, z) - .5, i = Math.floor(s), u = s - i; return R[(i + N) % N] * (1 - u) + R[(i + 1 + N) % N] * u; }, need = v => Math.max(...outline.map(([x, z]) => Math.hypot(x, z - v) * (1 + clearance) / at(x, z - v))), h = Math.max(...outline.map(p => Math.abs(p[1])));
  let l = -.5 * h, r = .5 * h; for (let i = 0; i < 24; i++) { const m = l + (r - l) / 3, n = r - (r - l) / 3; need(m) < need(n) ? r = n : l = m; } const v = (l + r) / 2; return {scale: need(v), lift: v};
}
