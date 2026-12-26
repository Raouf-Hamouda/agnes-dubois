// The whole tracker for one frame, without any drawing: where the ring sits.
// Our first eye finds the hand, the second looks at the finger itself. Between two looks the motion of the skin carries the ring, and the memory of the skin keeps it from drifting.
import {add, sub, mul, dot, cross, norm, backProject, project} from './pose.mjs';
import {Flow, then, STILL} from './flux.mjs';
import {Memory} from './memoire.mjs';

// Every finger is given the same half-width, in metres. A picture does not tell a small hand near from a large one far, and the ring is made to the finger: only the width seen counts, and it sets the distance.
export const HALF = .0083;
export const TUNE = {
  start: .6, keep: .4, there: .5,       // how sure the first eye must be to begin on a hand, then to stay on it; the second must see a finger
  look: {across: .04, along: .09, size: .045, turn: .13},   // how wrong a look usually is: finger widths, share of the size, radians
  // how much less sure each picture leaves us: the skin followed in detail, the whole patch, the jump alone, nothing; [least, more with the misfit]
  skin: {across: [[.002, .15], [.02, .08], [.04, 0], [.15, 0]], along: [[.003, .25], [.03, .3], [.2, 0], [.2, 0]], size: [.012, .025, .03, .03], turn: [.03, .05, .08, .1]},
  grow: .5,                             // how far the skin is believed when it grows or shrinks: a hand that turns does that too
  recall: 6, memory: .06, near: .25,    // ask the memory of the skin one picture in so many, how wrong it usually is, agreement asked before a view is kept
};
// One thing that is followed (a place, a size, a direction) and how sure we are of it. Each picture leaves it a little less sure. A look corrects it,
// all the more as it is unsure, or as the looks keep saying the same thing; one look far from the others hardly counts.
class Thread {
  constructor() { this.P = 1; this.m = null; }
  drift(q) { this.P = Math.min(1, this.P + q * q); }
  // e: what is seen minus what is held; r: how wrong such a reading usually is -> what to add
  fix(e, r, tell = true) {
    r *= r; const l = Math.hypot(...e), cap = 3 * Math.sqrt(this.P + r), c = l > cap ? cap / l : 1;
    if (tell) { this.m = (this.m ?? e.map(() => 0)).map((v, i) => v + (e[i] * c - v) * .35); this.P = Math.max(this.P, Math.min(1, this.m.reduce((a, v) => a + v * v, 0) - .42 * r * e.length)); }
    const K = this.P / (this.P + r); this.P *= 1 - K; return e.map(v => v * c * K);
  }
}
const mix = (p, q, r) => p.map((v, i) => v + (q[i] - v) * r);
export class Suivi {
  constructor(finger = 13, tune = {}) { this.P = {...TUNE, ...tune}; this.flow = new Flow(); this.votes = {Left: 0, Right: 0}; this.finger = finger; this.memory = new Memory(20); this.clock = 0; this.reset(); }
  reset() { this.s = this.speed = null; this.sure = {across: new Thread(), along: new Thread(), size: new Thread(), d: new Thread(), lat: new Thread()}; this.gap = this.odd = this.wait = 0; }
  forget() { this.reset(); this.votes = {Left: 0, Right: 0}; this.memory.clear(); }
  wear(f) { if (f !== this.finger) { this.finger = f; this.memory.clear(); this.reset(); } }

  // what our eye says of the finger, and the rest of the hand put at the same distance
  reading(h, W, H, K) {
    const e = h?.eye, f = this.finger; if (!e || e.finger !== f || e.there < this.P.there || h.score < (this.s ? this.P.keep : this.P.start)) return null;
    const z = HALF / e.half, deep = i => h.lm[i].z * W * z / K.f, z0 = .4 * deep(f) + .6 * deep(f + 1), P = h.lm.map((p, i) => backProject(p.x * W, p.y * H, Math.max(.3 * z, z + deep(i) - z0), K));
    // left or right: what the first eye says, and on which side of the finger the little finger lies
    const V = this.votes, q = -dot(norm(sub(P[17], P[5])), e.lat); V[h.label] += (2 * h.side - 1) ** 2; V[q > 0 ? 'Left' : 'Right'] += q * q; for (const k in V) V[k] *= .99;
    return {P, C: mul(e.ray, z), d: e.d, lat: e.lat, dor: e.dor, len: Math.max(.012, Math.hypot(...sub(P[f + 1], P[f]))), doubt: e.doubt[0], doubts: e.doubt, seen: e.seen};
  }
  // distance between a look and the ring's own path, in finger widths
  far(m, s, K) { const a = project(m.C, K), b = project(s.C, K); return Math.hypot(a[0] - b[0], a[1] - b[1]) / (2 * HALF * K.f / s.C[2]) + .5 * (1 - dot(m.d, s.d)) + .4 * (1 - dot(m.dor, s.dor)); }
  // carried by the motion of the picture: place, depth, turn
  carry(T, k, K) {
    const s = this.s, l = Math.hypot(T.a, T.b), g = l ** this.P.grow, c = T.a / l, z = T.b / l, go = p => { const w = project(p, K).map(v => v * k); return backProject((T.a * w[0] - T.b * w[1] + T.tx) / k, (T.b * w[0] + T.a * w[1] + T.ty) / k, p[2] / g, K); }, turn = v => [c * v[0] - z * v[1], z * v[0] + c * v[1], v[2]];
    s.C = go(s.C); s.P = s.P.map(go); s.d = turn(s.d); s.lat = turn(s.lat); this.clean();
  }
  // where a point of the picture lies from the ring, across the finger and along it, in finger widths; and the way back
  from([x, y], K) { const s = this.s, a = project(s.C, K), e = project(add(s.C, mul(s.d, .01)), K), l = Math.hypot(e[0] - a[0], e[1] - a[1]) || 1, u = [(e[0] - a[0]) / l, (e[1] - a[1]) / l], w = 2 * HALF * K.f / s.C[2]; x -= a[0]; y -= a[1]; return {across: (y * u[0] - x * u[1]) / w, along: (x * u[0] + y * u[1]) / w, to: (p, q) => [a[0] + (q * u[0] - p * u[1]) * w, a[1] + (q * u[1] + p * u[0]) * w]}; }
  // a reading of the place on the picture; r: how wrong it usually is, across and along
  pull(p, K, r, tell) { const f = this.from(p, K), S = this.sure; this.shift(...f.to(S.across.fix([f.across], r[0], tell)[0], S.along.fix([f.along], r[1], tell)[0]), K); }
  shift(x, y, K) { const s = this.s, a = project(s.C, K), go = p => { const w = project(p, K); return backProject(w[0] + x - a[0], w[1] + y - a[1], p[2], K); }; s.C = go(s.C); s.P = s.P.map(go); }
  clean() { const s = this.s; s.d = norm(s.d); s.lat = norm(sub(s.lat, mul(s.d, dot(s.lat, s.d)))); s.dor = cross(s.lat, s.d); }
  view(s, K, k) { const c = project(s.C, K), e = project(add(s.C, mul(s.d, .01)), K); return {x: c[0] * k, y: c[1] * k, turn: Math.atan2(e[1] - c[1], e[0] - c[0]), size: K.f / s.C[2] * k, d: s.d, dor: s.dor}; }

  // A look at an earlier frame, brought onto the present one by the motion of the skin since then.
  static bring(h, T, W, H, K) {
    const k = Math.hypot(T.a, T.b), c = T.a / k, z = T.b / k, go = (x, y) => [T.a * x - T.b * y + T.tx, T.b * x + T.a * y + T.ty], turn = v => [c * v[0] - z * v[1], z * v[0] + c * v[1], v[2]], e = h.eye, r = e && go(e.ray[0] * K.f + K.cx, e.ray[1] * K.f + K.cy);
    return {...h, lm: h.lm.map(p => { const [x, y] = go(p.x * W, p.y * H); return {x: x / W, y: y / H, z: p.z * k}; }), eye: e && {...e, ray: [(r[0] - K.cx) / K.f, (r[1] - K.cy) / K.f, 1], half: e.half * k, d: turn(e.d), lat: turn(e.lat), dor: turn(e.dor)}};
  }
  // The motion from now on is added up for a frame that has just been sent to the eyes.
  mark() { const m = {T: STILL, lost: false}; (this.marks ??= []).push(m); return m; }
  // hands: what came for this frame, undefined when nothing came; since: the mark of the frame it was read on
  step({hands, since, gray, w, h, W, H, K, clock, hidden}) {
    const P = this.P, k = w / W, dt = Math.min(.1, Math.max(.008, clock - this.clock)); this.clock = clock;
    let region = null; if (this.s) { const s = this.s, c = project(s.C, K), w2 = HALF * K.f / s.C[2] * k; region = {x: c[0] * k, y: c[1] * k, r: Math.max(24, Math.min(110, 3.4 * w2)), cloud: Flow.cloud(s.P.map(p => project(p, K).map(v => v * k)), w2, c[0] * k, c[1] * k)}; }
    const keep = hidden ? (x, y) => !hidden(x / k, y / k) : undefined, T = this.flow.step(gray, w, h, region, keep, this.speed);
    // where the skin cannot be followed for a moment, the finger goes on as it went
    this.speed = !this.s ? null : T ? [T.a * region.x - T.b * region.y + T.tx - region.x, T.b * region.x + T.a * region.y + T.ty - region.y] : this.speed?.map(v => v * .7); const go = T ?? (this.speed && {...STILL, tx: this.speed[0], ty: this.speed[1]});
    if (go && this.s) this.carry(go, k, K);
    if (this.s) { const S = this.sure, q = P.skin, t = Math.sqrt(dt * 30), i = !T ? 3 : T.n > 8 ? 0 : T.n > 4 ? 1 : 2, e = Math.min(.3, T?.misfit ?? 0), fast = T ? 0 : .3 * Math.hypot(...(this.speed ?? [0, 0])) / (2 * HALF * K.f / this.s.C[2] * k); for (const c of ['across', 'along']) S[c].drift((q[c][i][0] + q[c][i][1] * e + fast) * t); S.size.drift(q.size[i] * t); S.d.drift(q.turn[i] * t); S.lat.drift(q.turn[i] * t); }
    for (const m of this.marks ?? []) if (go) m.T = then(m.T, go); else m.lost = true;
    const came = hands !== undefined; let M = null, sure = 0;
    if (came) { let h = hands[0]; if (since) { this.marks = this.marks.filter(m => m !== since); if (h && !since.lost) h = Suivi.bring(h, {a: since.T.a, b: since.T.b, tx: since.T.tx / k, ty: since.T.ty / k}, W, H, K); } M = this.reading(h, W, H, K); sure = h?.score ?? 0; }
    // the memory: the skin around the finger, seen before, says where the ring was on it
    let known = null; this.tick = (this.tick ?? 0) + 1;
    if (P.recall && this.s && (this.tick % P.recall === 0 || !T)) { known = this.memory.recall(this.flow.now, this.view(this.s, K, k), keep); if (known?.sure > .5) this.pull([known.x / k, known.y / k], K, [P.memory / known.sure, P.memory / known.sure], false); else known = null; }
    let s = this.s;
    if (!s) { if (!M) return null; s = this.s = {...M, n: 1}; }
    else if (!came) { this.wait += dt; this.blind = T ? 0 : (this.blind ?? 0) + dt; if (this.blind > .25) { this.reset(); this.blind = 0; return null; } }
    else if (!M) { this.gap += dt + this.wait; this.wait = 0; if (!T || T.share < .45 || this.gap > .6) { this.reset(); return null; } s.bridged = true; }
    else {
      this.gap = 0; s.bridged = false; const off = this.far(M, s, K), ang = Math.acos(Math.max(-1, Math.min(1, dot(s.d, M.d)))); this.odd = off > 1.1 || ang > .9 ? this.odd + dt + this.wait : 0;
      if (this.odd > .15) { s = this.s = {...M, n: 1}; this.odd = this.wait = 0; this.memory.clear(); }  // the looks insist: they are right
      else {
        const S = this.sure, L = P.look, D = M.doubts, r = (v, d, usual) => v * Math.max(.6, Math.min(4, d / usual)), odd = this.odd ? 2 : 1; s.n++; this.wait = 0;
        this.pull(project(M.C, K), K, [r(L.across, D[0], .05) * odd, r(L.along, D[0], .05) * odd]); const z = Math.exp(S.size.fix([Math.log(M.C[2] / s.C[2])], r(L.size, D[1], .06) * odd)[0]), t = r(L.turn, Math.sqrt(2 * D[2]), .2) * odd;
        s.C = mul(s.C, z); s.P = s.P.map((p, i) => mix(mul(p, z), M.P[i], T ? .35 : 1)); s.d = add(s.d, S.d.fix(sub(M.d, s.d), t)); s.lat = add(s.lat, S.lat.fix(sub(M.lat, s.lat), t)); s.len += (M.len - s.len) * .1; s.doubt = M.doubt; s.seen = M.seen;
      }
    }
    this.clean();
    if (P.recall && M) {
      const v = this.view(s, K, k), c = project(M.C, K), apart = Math.hypot(c[0] * k - v.x, c[1] * k - v.y) / (2 * HALF * v.size), sound = !this.odd && sure > .9;
      if (known && sound) this.memory.weigh(known, {x: c[0] * k, y: c[1] * k}, Math.min(2, .05 / Math.max(.025, M.doubt)));
      this.calm = sound && apart < P.near ? (this.calm ?? 0) + dt : 0;
      if (this.calm > .15) { const fresh = Math.min(9, ...this.memory.views.map(o => Memory.gap(o.pose, v))); if (fresh > (known ? .30 : .16)) this.memory.learn(this.flow.now, known ? {...v, x: known.x, y: known.y} : v, keep ?? (() => true), sure + .5 - apart); }
    }
    return {...s, K, A: HALF, side: this.votes.Left >= this.votes.Right ? 'Left' : 'Right', flow: T?.n ?? 0};
  }
}
