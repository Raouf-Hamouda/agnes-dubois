// The eyes. The reader (lecteur.mjs) places the 21 points of the hand on the picture. One small eye of ours says whether that is really a hand, and whether it is its back or its palm, the shape (forme.mjs) turns the points into a hand in space, and our finest eye looks at one finger and says where a ring sits on it.
// Where the reader cannot run, another eye of ours finds the hand and its points alone, less well.
// Ours look at 96 x 96 points of the picture. Taught on hands painted in 3D, where the answer is known exactly, and for the back and the palm on real photos too (workshop: ATELIER_ESSAYAGE/doigt). They run on the processor, four numbers at a time.
import {READ, FIND} from './lecteur.mjs';
const SEAT = [.56, .6, .08];  // where a ring sits: that share of the first bone, that many half-widths under the line of the points; and how far off this usually is, in finger widths (measured on the painted hands)
const N = 96, NEAR = 3.84, SURE = .4, LEAST = .045;  // half of what the finest eye looks at, in half-widths of a finger; the reader's own sureness for a clear hand; the smallest hand, in widths of the picture
export const EYE = N;
const up4 = v => (v + 3) & ~3, got = async f => typeof f === 'string' ? (await fetch(f)).arrayBuffer() : f;
export async function openEye(weights, engine) {
  const [b, w] = await Promise.all([got(weights), got(engine)]), n = new DataView(b).getUint32(0, true), h = JSON.parse(new TextDecoder().decode(new Uint8Array(b, 4, n))), I = new Int8Array(b, 4 + n), f = new Float32Array(b.slice(4 + n + h.floats)), WHOLE = h.kind === 'main';
  const M = (await WebAssembly.instantiate(w, {})).instance.exports, {c: [c0, c1, c2, c3], n: again, k: K, maps, deep} = h, S = up4(maps); let top = (M.__heap_base.value + 15) & ~15;
  const take = k => { const a = top; top += (4 * k + 15) & ~15; return a; }, layers = h.layers.map(l => { const o = l.k === 'slide' ? l.o : up4(l.o), i = l.k === 'slide' ? 9 : up4(l.i); return {...l, O: o, I: i, w: take(o * i), b: take(o)}; });
  const at = {x: take(N * N * 3), buf: take(Math.max(48 * 76, 24 * up4(9 * c0))), a: take(2304 * c0), t: take(Math.max(576 * Math.max(c1, K), 144 * c2, 36 * c3)), u: take(576 * c1), v: take(144 * c2), y: take(36 * c3), z: take(576 * K), s: take(576 * K), h: take(576 * S), r: take(36 * deep), c: take(128), p: take(512), q: take(512), g: take(68)};
  const short = top - M.memory.buffer.byteLength; if (short > 0) M.memory.grow(Math.ceil(short / 65536)); const F = new Float32Array(M.memory.buffer), x = new Float32Array(M.memory.buffer, at.x, N * N * 3), clue = new Float32Array(M.memory.buffer, at.c, 128);
  for (const l of layers) { const W = l.w >> 2, B = l.b >> 2; for (let o = 0; o < l.o; o++) { const s = f[l.f + o]; F[B + o] = f[l.f + l.o + o]; for (let i = 0; i < l.i; i++) F[l.k === 'slide' ? W + i * l.o + o : W + (o & ~3) * l.I + 4 * i + (o & 3)] = I[l.at + o * l.i + i] * s; } }
  // where each of the first k maps of 24 x 24 points shines, and how sharply
  const shine = k => { const H = at.h >> 2, P = []; for (let j = 0; j < k; j++) { let m = -1e9, s = 0, X = 0, Y = 0; for (let q = 0; q < 576; q++) m = Math.max(m, F[H + S * q + j]); for (let q = 0; q < 576; q++) { const v = F[H + S * q + j] - m; if (v < -14) continue; const e = Math.exp(v); s += e; X += e * (q % 24 + .5); Y += e * (Math.floor(q / 24) + .5); } P.push([(X / s / 12 - 1) * 1.15, (Y / s / 12 - 1) * 1.15, -Math.log(s)]); } return P; };
  function think() {
    let i = 0; const next = () => layers[i++], sep = (a, n, y) => { const d = next(), m = next(), o = n / d.s; M.slide(a, n, n, d.o, 3, d.s, d.w, d.b, at.t); M.mix(at.t, o * o, m.I, m.w, m.b, m.O, y, m.res ? a : 0, 1); return y; }, mix = (a, n, y, add = 0, cut = 0) => { const m = next(); M.mix(a, n, m.I, m.w, m.b, m.O, y, add, cut); return m.O; };
    const twice = (a, n, y) => { const A = a >> 2, Y = y >> 2; for (let r = 0; r < 2 * n; r += 2) { for (let q = 0; q < 2 * n; q++) { const o = Y + (r * 2 * n + q) * K, e = A + ((r >> 1) * n + (q >> 1)) * K; for (let c = 0; c < K; c++) F[o + c] = F[e + c]; } F.copyWithin(Y + (r + 1) * 2 * n * K, Y + r * 2 * n * K, Y + (r + 1) * 2 * n * K); } return y; };
    let l = next(); M.wide(at.x, N, N, 3, 5, 2, l.w, l.b, l.O, at.a, at.buf); l = next(); M.wide(at.a, 48, 48, c0, 3, 2, l.w, l.b, l.O, at.u, at.buf); for (let k = 0; k < again[0]; k++) sep(at.u, 24, at.u);
    sep(at.u, 24, at.v); for (let k = 0; k < again[1]; k++) sep(at.v, 12, at.v); sep(at.v, 12, at.y); for (let k = 0; k < again[2]; k++) sep(at.y, 6, at.y);
    mix(at.y, 36, at.z); twice(at.z, 6, at.s); mix(at.v, 144, at.z, at.s); sep(at.z, 12, at.z); twice(at.z, 12, at.s); mix(at.u, 576, at.z, at.s); sep(at.z, 24, at.z); mix(at.z, 576, at.h); mix(at.y, 36, at.r, 0, 1);
    if (WHOLE) {  // what the picture says of each point, then all of them together: a hidden point is found from the others
      const P = shine(21), p = (at.p >> 2) + mix(at.r, 1, at.p, 0, 1); P.forEach((v, k) => { F[p + k] = v[0]; F[p + 21 + k] = v[1]; F[p + 42 + k] = v[2] / 4; }); F[p + 63] = 0; mix(at.p, 1, at.q, 0, 1); mix(at.q, 1, at.p, 0, 1); mix(at.p, 1, at.g); const g = at.g >> 2;
      return {pts: P.map((v, k) => [v[0] + F[g + 2 * k], v[1] + F[g + 2 * k + 1], F[g + 42 + k]]), there: 1 / (1 + Math.exp(-F[g + 63])), left: 1 / (1 + Math.exp(-F[g + 64])), doubt: Math.exp(F[g + 65])};
    }
    const seen = 4 * mix(at.r, 1, at.q, 0, 1); mix(at.c, 1, at.p, 0, 1); mix(at.p, 1, at.q + seen, 0, 1); mix(at.q, 1, at.p, 0, 1); mix(at.p, 1, at.g);  // what the picture says, then the 21 points, then both
    return {pts: shine(5), g: Array.from(F.subarray(at.g >> 2, (at.g >> 2) + 12))};
  }
  const raw = (a, c) => { x.set(a); if (c) clue.set(c); return think(); };
  // the points of the small picture, evened out like in the lessons
  return {raw, see(rgba, c) { if (c) clue.set(c); let m = 0; for (let i = 0, j = 0; j < x.length; i += 4) for (let k = 0; k < 3; k++) m += x[j++] = rgba[i + k] / 255; m /= x.length; let s = 0; for (let j = 0; j < x.length; j++) { const v = x[j] - m; s += v * v; } s = Math.sqrt(s / x.length) + .06; for (let j = 0; j < x.length; j++) x[j] = (x[j] - m) / s; return think(); }};
}

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], unit = v => { const n = Math.hypot(...v) || 1; return v.map(a => a / n); }, cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
// Where to look first, from the 21 points: a flat hand is only ever shortened by the view, so its longest looking parts give the scale. Lengths in metres, as the detector draws them.
const PARTS = [[0, 5, .090], [0, 9, .086], [0, 13, .081], [0, 17, .075], [5, 17, .0585], [5, 6, .040], [9, 10, .046], [13, 14, .041], [17, 18, .032]];
export function firstLook(p, finger) {
  const far = (i, j) => Math.hypot(p[i][0] - p[j][0], p[i][1] - p[j][1]), u = PARTS.map(([i, j, l]) => far(i, j) / l).sort((a, b) => b - a), half = .0083 * (u[0] + u[1] + u[2]) / 3, a = p[finger], b = p[finger + 1], k = Math.min(1, far(finger, finger + 1) / (2.4 * half)), n = far(0, finger) || 1;
  return {p: [a[0] + .6 * (b[0] - a[0]), a[1] + .6 * (b[1] - a[1])], way: [b[0] - a[0] + (1 - k) * half * (a[0] - p[0][0]) / n, b[1] - a[1] + (1 - k) * half * (a[1] - p[0][1]) / n], half};
}
// The square that holds a hand, its fingers up, from its 21 points in the picture: middle, turn, half its side.
export function around(p) {
  const m = [5, 9, 13, 17].reduce((s, i) => [s[0] + p[i][0] / 4, s[1] + p[i][1] / 4], [0, 0]), t = Math.atan2(m[0] - p[0][0], p[0][1] - m[1]), c = Math.cos(t), s = Math.sin(t), A = p.map(q => c * q[0] + s * q[1]), B = p.map(q => -s * q[0] + c * q[1]), a0 = Math.min(...A), a1 = Math.max(...A), b0 = Math.min(...B), b1 = Math.max(...B), a = (a0 + a1) / 2, b = (b0 + b1) / 2;
  return {c: [c * a - s * b, s * a + c * b], turn: t, half: .62 * Math.max(a1 - a0, b1 - b0)};
}
// Where a hand can be when nothing is known: the whole picture, then closer parts of it, in turn.
export function places(W, H) { const h = Math.min(W, H) / 2, far = Math.max(W, H) / 2 - h, S = [0, -1, 1].map(k => ({c: W > H ? [W / 2 + k * far, H / 2] : [W / 2, H / 2 + k * far], turn: 0, half: h})); return {whole: {c: [W / 2, H / 2], turn: 0, half: Math.max(W, H) / 2}, near: S}; }
// for a 2D canvas of n points: draws the picture (reduced by s) so that the square q fills it; m = -1: as in a mirror
export function aimSquare(ctx, q, s = 1, n = N, m = 1) { const k = n / 2 / q.half, c = k * Math.cos(q.turn), d = k * Math.sin(q.turn); ctx.setTransform(m * c / s, -d / s, m * d / s, c / s, n / 2 - m * (c * q.c[0] + d * q.c[1]), n / 2 + d * q.c[0] - c * q.c[1]); }
// what the first eye saw in a square, back in the picture: 21 points with their depths, the hand in space, which hand, how sure
export function handIn({pts, there, left, doubt}, q, W, H, K) {
  const c = Math.cos(q.turn) * q.half, d = Math.sin(q.turn) * q.half, n = unit([(q.c[0] - K.cx) / K.f, (q.c[1] - K.cy) / K.f, 1]), a = q.half / K.f * n[2] ** 1.5, px = pts.map(([u, v]) => [q.c[0] + c * u - d * v, q.c[1] + d * u + c * v]);
  const P = pts.map(([, , z], i) => { const r = [(px[i][0] - K.cx) / K.f, (px[i][1] - K.cy) / K.f, 1], t = Math.max(.3, 1 + z * a) / dot(r, n); return r.map(v => v * t); }), m = (P[5][2] + P[9][2] + P[13][2] + P[17][2]) / 4;
  return {lm: P.map((p, i) => ({x: px[i][0] / W, y: px[i][1] / H, z: (p[2] - P[0][2]) / m * K.f / W})), wl: P.map(p => ({x: p[0], y: p[1], z: p[2]})), label: left > .5 ? 'Left' : 'Right', side: Math.max(left, 1 - left), score: there, doubt, px};
}
// How to frame a finger: p its middle, way its direction, half its half-width, all in pixels of the picture. Seen straight, as if the camera had turned towards it.
export function frame(p, way, half, K) {
  const r = [(p[0] - K.cx) / K.f, (p[1] - K.cy) / K.f, 1], n = Math.hypot(...r), z = r.map(v => v / n), e1 = unit([z[2] * (1 + z[2]) + z[1] * z[1], -z[0] * z[1], -z[0] * (1 + z[2])]), e2 = cross(z, e1), J = (e, k) => K.f / z[2] * (e[k] - z[k] / z[2] * e[2]), a = J(e1, 0), b = J(e2, 0), c = J(e1, 1), d = J(e2, 1), D = a * d - b * c;
  const t = unit([(d * way[0] - b * way[1]) / D, (a * way[1] - c * way[0]) / D, 0]), h = NEAR * half / Math.sqrt(D), co = -t[1], si = t[0], m = [h * (a * co + b * si), h * (b * co - a * si), h * (c * co + d * si), h * (d * co - c * si)];  // small picture -> picture
  return {p, z, e1, e2, h, co, si, m};
}
// What the 21 points say, in the same framing: 21 places and depths, 21 points of the hand in space, the side and how sure the first eye is.
export function clues({lm, wl, label, score}, p, f, K, a = .3, b = 2) {  // a, b: the measures the network is used to
  const go = (u, v) => { const x = f.co * u - f.si * v, y = f.si * u + f.co * v; return [0, 1, 2].map(k => x * f.e1[k] + y * f.e2[k]); }, E = [go(1, 0), go(0, 1), f.z], to = v => E.map(e => dot(v, e)), W = 2 * K.cx, o = [], deep = lm.map(q => q.z * W / K.f / f.h);
  p.forEach(([x, y], i) => { const c = to([(x - K.cx) / K.f, (y - K.cy) / K.f, 1]); o.push(c[0] / c[2] / f.h * a, c[1] / c[2] / f.h * a, (deep[i] - deep[0]) * a); }); const far = (i, j) => Math.hypot(wl[i].x - wl[j].x, wl[i].y - wl[j].y, wl[i].z - wl[j].z), s = 1 / (far(0, 9) + far(5, 17) + 1e-6);
  for (const q of wl) o.push(...to([q.x - wl[0].x, q.y - wl[0].y, q.z - wl[0].z])  .map(v => v * s * b)); o.push(label === 'Left' ? 1 : -1, score); return o;
}
// for a 2D canvas of N points: draws the picture so that the finger stands up in the middle. s, ox, oy: from pixels of the picture to those of the drawing
export function aim(ctx, f, s = 1, ox = 0, oy = 0) { const [a, b, c, d] = f.m, D = a * d - b * c, k = N / 2, A = [k * d / D, -k * b / D, -k * c / D, k * a / D]; ctx.setTransform(A[0] / s, A[2] / s, A[1] / s, A[3] / s, k - (A[0] * (f.p[0] + ox) + A[1] * (f.p[1] + oy)), k - (A[2] * (f.p[0] + ox) + A[3] * (f.p[1] + oy))); }
// what it saw, back in the camera: rays of the points, true directions, half-width for a distance of one
export function tell({pts, g}, f) {
  const turn = (u, v) => [f.co * u - f.si * v, f.si * u + f.co * v], go = (u, v, w) => { const [a, b] = turn(u, v); return [0, 1, 2].map(k => a * f.e1[k] + b * f.e2[k] + w * f.z[k]); }, ray = p => { const q = go(p[0] * f.h, p[1] * f.h, 1); return [q[0] / q[2], q[1] / q[2], 1]; };
  const [C, L, R, lo, hi] = pts, ax = unit([hi[0] - lo[0], hi[1] - lo[1], 0]), wide = Math.abs(-(R[0] - L[0]) * ax[1] + (R[1] - L[1]) * ax[0]) / 2, d0 = unit(g.slice(0, 3)), flat = Math.hypot(d0[0], d0[1]), d = unit(go(...[ax[0] * flat, ax[1] * flat, d0[2]])), u = unit(go(...g.slice(3, 6))), lat = unit(cross(d, u)), back = go(C[0] * f.h, C[1] * f.h, 1), depth = back[2];
  return {ray: ray(C), left: ray(L), right: ray(R), d, lat, dor: cross(lat, d), half: wide * f.h / depth, size: Math.exp(g[6] - 1.4) * f.h / depth, seen: 1 / (1 + Math.exp(-g[7])), there: 1 / (1 + Math.exp(-g[8])), doubt: g.slice(9, 12).map(Math.exp)};
}
// All of them together, picture after picture. cut(set): the 96 x 96 points of the present picture, once `set` has placed it in a 2D canvas; large(set): the same in the size of the reader.
export class Sight {
  // find: where hands are in a whole picture, read: the reader, side: a hand? its back or its palm?, shape: the points in space. Without a reader, `main` does the work of the three
  constructor({main, finger, find = null, read = null, side = null, shape = null}) { Object.assign(this, {main, finger, find, read, side, shape}); this.turn = this.left = 0; this.forget(); }  // turn: which part of the picture is searched next
  lose() { this.last = null; this.away = 0; this.real = 1; }  // last: the square round the hand in the picture before; left: for or against a left hand, look after look; real: how sure we are that it is a hand
  forget() { this.lose(); this.looks = 0; }  // another picture altogether
  async hand(cut, {W, H, K, s}, large) {
    const look = async q => {
      const r = await this.read?.(large(c => aimSquare(c, q, s, READ))), m = r ? {pts: r.map(([x, y]) => [x, y, 0]), there: Math.min(1, r.reduce((a, p) => a + p[2], 0) / 21 / SURE), left: .5, doubt: 0} : this.main.see(cut(c => aimSquare(c, q, s)));
      const h = handIn(m, q, W, H, K); return {...h, next: around(h.px)};
    }, judge = h => { if (!this.side) return h; const p = h.px, back = (p[9][0] - p[0][0]) * (p[17][1] - p[5][1]) - (p[9][1] - p[0][1]) * (p[17][0] - p[5][0]); h.skin = this.side.see(cut(c => aimSquare(c, h.next, s, N, back < 0 ? -1 : 1))); return h; },  // it always sees the index on the left
    off = (a, b) => Math.hypot(a.c[0] - b.c[0], a.c[1] - b.c[1]) / b.half + Math.abs(Math.log(a.half / b.half)) + .4 * Math.abs(Math.atan2(Math.sin(a.turn - b.turn), Math.cos(a.turn - b.turn))), last = this.last;
    let h = null; if (last) { h = await look(last); if (h.score > .5 && off(h.next, last) > .45) h = await look(h.next); if (h.score < .4) h = null; }
    const fits = h => h.next.half > LEAST * Math.max(W, H) && h.next.half < 2 * Math.max(W, H);
    if (h && fits(h)) { judge(h); this.real += .35 * ((h.skin?.there ?? 1) - this.real); if (this.real < .4) h = null; } else h = null;
    if (!h) { if (last) this.lose(); const {whole, near} = places(W, H), k = FIND / Math.max(W, H), Q = this.find ? (await this.find(large(c => c.setTransform(k / s, 0, 0, k / s, 0, 0), FIND))).filter(b => b[4] > .12).slice(0, 3).map(([a, b, c, d]) => ({c: [(a + c) / 2 / k, (b + d) / 2 / k], turn: 0, half: .62 * Math.max(c - a, d - b) / k})) : [whole, near[this.turn++ % near.length]];
      for (const q of Q) { let a = await look(q); if (a.score < .3) continue; for (let i = 0; i < (this.find ? 1 : 2); i++) a = await look(a.next); if (a.score > .5 && fits(a)) { judge(a); a.sure = a.score * (a.skin?.there ?? 1); if (a.sure > Math.max(.35, h?.sure ?? 0)) h = a; } } }  // each look says better where to look
    if (!h) { this.away++; this.left *= .7; return null; } this.last = h.next; if (!last && this.away > 12) this.looks = 0; return this.solid(h, W, K);  // gone for a blink: still the same hand
  }
  // The hand in space. It has to be known whether it is a left or a right one: the back of a left hand and the palm of a right one have the same outline, only the picture of the skin tells. One look can be wrong, a hand does not change: every look has its say, more when the hand is seen wide open. Before the first one, the back is more likely.
  solid(h, W, K) {
    const p = h.px, m = [p[9][0] - p[0][0], p[9][1] - p[0][1]], v = [p[17][0] - p[5][0], p[17][1] - p[5][1]], open = (m[0] * v[1] - m[1] * v[0]) / (Math.hypot(...m) * Math.hypot(...v) || 1), log = q => Math.log((q + .02) / (1.02 - q)); if (!this.looks) { this.left = -Math.sign(open); this.says = null; }
    if (!this.side) this.vote(Math.abs(open) * log(h.label === 'Left' ? h.side : 1 - h.side));
    else if (Math.abs(open) > .15) this.vote(-open * 1.6 * log(h.skin.left));
    this.looks++; h.label = this.left > 0 ? 'Left' : 'Right'; h.sided = Math.abs(this.left); if (!this.shape) return h;
    const {P, fingers} = this.shape.see(p, K, this.left > 0); return {...h, fingers, lm: P.map((q, i) => ({x: h.lm[i].x, y: h.lm[i].y, z: (q[2] - P[0][2]) * K.f / W})), wl: P.map(q => ({x: q[0], y: q[1], z: q[2]}))};
  }
  vote(v) { const left = v > 0; this.run = left === this.says ? this.run + 1 : 1; this.says = left; this.left = Math.max(-10, Math.min(10, this.left + Math.max(-1.5, Math.min(1.5, v)) / this.run)); }  // looks that follow each other see nearly the same picture: the tenth to say the same counts for a tenth
  // first: where the follower knows the finger to be; then one look is enough
  ring(cut, h, {finger, K, s}, first = null) {
    const looks = first ? 1 : 2, g = first ?? firstLook(h.px, finger); let f = frame(g.p, g.way, g.half, K), a; const spot = r => [K.f * r[0] / r[2] + K.cx, K.f * r[1] / r[2] + K.cy];
    for (let i = 0; i < looks; i++) { a = tell(this.finger.see(cut(c => aim(c, f, s)), clues(h, h.px, f, K)), f); const c = spot(a.ray), e = spot(a.ray.map((v, k) => v + .02 * a.d[k])); f = frame(c, Math.hypot(a.d[0], a.d[1]) > .35 ? [e[0] - c[0], e[1] - c[1]] : g.way, a.half * K.f, K); }  // the first look says where to look better
    const o = h.fingers?.[(finger - 5) / 4]; if (o) {
      const raw = {ray: a.ray, d: a.d, lat: a.lat, dor: a.dor}, near = dot(a.dor, o.dor) > .4 && dot(a.d, o.d) > .7, mix = (u, v) => unit(u.map((x, k) => (near ? x : 0) + v[k])), d = mix(a.d, o.d), lat = unit(cross(d, mix(a.dor, o.dor))), dor = cross(lat, d);  // two opinions on how the finger is turned; if they are far apart, that of the whole hand
      // and two on where the ring sits: what this eye sees of the finger, and the seat every ring has on the first bone, from the points of the reader. This eye is the finer one when it is sure; the reader never takes one finger for another
      const [p, q] = [h.wl[finger], h.wl[finger + 1]].map(p => [p.x, p.y, p.z]), A = a.half * (p[2] + SEAT[0] * (q[2] - p[2])), c = p.map((v, k) => v + SEAT[0] * (q[k] - v) - SEAT[1] * A * dor[k]), seat = c.map(v => v / c[2]), off = a.ray.map((v, k) => v - seat[k]), v = .02 + .8 * a.doubt[0], w = 1 / (1 + (v / SEAT[2]) ** 2) / (1 + (Math.hypot(...off) / 2 / a.half / .3) ** 4);
      Object.assign(a, {raw, d, lat, dor, ray: seat.map((s, k) => s + w * off[k]), doubt: [v * SEAT[2] / Math.hypot(v, SEAT[2]), ...a.doubt.slice(1)]});
    }
    return {...a, finger};
  }
}
