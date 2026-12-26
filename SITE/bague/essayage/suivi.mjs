// The whole tracker for one frame, without any drawing: which hand, where the ring sits.
// Four witnesses that do not make the same mistakes: the hand detector, our finger reader, the motion of the skin, the memory of the skin.
import {solvePnP, rot, add, sub, mul, dot, cross, norm, backProject, project} from './pose.mjs';
import {measure, corrected, SHARE, THICK} from './pose_doigt.mjs';
import {sampleMask} from './silhouette.mjs';
import {Flow, then, STILL} from './flux.mjs';
import {readFinger} from './doigt.mjs';
import {Memory} from './memoire.mjs';

const PALM = [0, 1, 5, 9, 13, 17], median = a => [...a].sort((x, y) => x - y)[a.length >> 1];
export const TUNE = {
  start: .8, keep: .5,      // detector score needed to begin on a hand, then to stay on it
  reader: .85,              // share of our reader when both agree
  gain: .08, turn: .25,     // how fast a reading corrects what the skin says: place, direction
  soft: .5,                 // beyond this gap, in finger widths, a reading weighs less and less
  recall: 6, memory: .15,   // ask the memory of the skin one frame in so many (0: never), and how far it is believed
  trust: 1, near: .25,     // weight left to the readings when the memory answers; agreement asked before a view is kept
};
export class Suivi {
  constructor(finger = 13, tune = {}) { this.P = {...TUNE, ...tune}; this.flow = new Flow(); this.votes = {}; this.radii = {}; this.still = {}; this.finger = finger; this.memory = new Memory(20); this.clock = 0; this.reset(); }
  reset() { this.s = null; this.gap = this.odd = this.wait = 0; }
  forget() { this.reset(); this.votes = {}; this.memory.clear(); }
  wear(f) { if (f !== this.finger) { this.finger = f; this.memory.clear(); this.reset(); } }

  hand(L) {
    L = L.filter(h => h.score >= (this.s ? this.P.keep : this.P.start)); if (!L.length) return null;
    const span = h => { const x = h.lm.map(p => p.x), y = h.lm.map(p => p.y); return Math.max(...x) - Math.min(...x) + Math.max(...y) - Math.min(...y); }, h = {...L.reduce((a, b) => span(b) > span(a) ? b : a)}, V = this.votes;
    // a hand does not change side: the side is the one read most surely over the last seconds
    V[h.label] = (V[h.label] ?? 0) + Math.max(0, h.score - .5) ** 2; for (const k in V) V[k] *= .995; h.side = Object.keys(V).reduce((a, b) => V[b] > V[a] ? b : a); return h;
  }
  // a hand held up to the camera, not a face taken for a hand
  real(h, m, W, H, K) {
    const l = h.lm, f = (i, j) => Math.hypot((l[i].x - l[j].x) * W, (l[i].y - l[j].y) * H); if (f(0, 9) + f(5, 17) < .06 * W) return false; if (!m) return true;
    const s = this.s, g = this.finger; if (s && !s.bridged) { const c = project(s.C, K); if (Math.hypot((l[g].x + l[g + 1].x) / 2 * W - c[0], (l[g].y + l[g + 1].y) / 2 * H - c[1]) < .022 * K.f / s.C[2]) return true; }
    const face = {...m, data: m.face}; let a = 0, b = 0; for (const p of l) { const x = p.x * W, y = p.y * H; if (x < 0 || y < 0 || x >= W || y >= H) continue; a += sampleMask(m, x, y); b += sampleMask(face, x, y); } return b < 2.5 || b < a;
  }
  // every reading of one finger in this frame
  readings(h, f, mask, W, H, K) {
    const one = q => measure(q, mask, W, H, K, f, this.still[f]), out = (h.side === h.label ? [h] : corrected(h, h.side)).map(one).filter(Boolean);
    if (this.P.reader) { const o = this.reader(h, f, W, H, K); if (o) out.push(o); } return out;
  }
  reader(h, f, W, H, K) {
    const r = readFinger(h, h.side, f, W, H), {lm, wl} = h, px = i => [lm[i].x * W, lm[i].y * H], far = (i, j) => Math.hypot(wl[i].x - wl[j].x, wl[i].y - wl[j].y, wl[i].z - wl[j].z), palm = far(0, 9) + far(5, 17), v = i => [wl[i].x, wl[i].y, wl[i].z];
    const pose = h.pose ??= solvePnP(PALM.map(v), PALM.map(i => [...px(i), lm[i].z * W]), K), span = Math.hypot(px(0)[0] - px(9)[0], px(0)[1] - px(9)[1]) + Math.hypot(px(5)[0] - px(17)[0], px(5)[1] - px(17)[1]);
    if (!(pose.t[2] > .05) || pose.t[2] > 3 || pose.rms > .16 * span) return null;
    const P = lm.map((_, i) => backProject(...px(i), add(rot(pose.R, v(i)), pose.t)[2], K)), Z = (P[f][2] + P[f + 1][2]) / 2, d = r.d, lat = norm(cross(d, r.dor)), len = Math.max(.012, Math.hypot(...sub(P[f + 1], P[f])));
    return {P, C: backProject(r.x, r.y, Z, K), d, lat, dor: cross(lat, d), len, palm, radius: null, doubt: r.doubt, rms: pose.rms, why: 'reader', wPx: 2 * r.radius, mcp: px(f), pip: px(f + 1), label: h.label};
  }
  // distance between a reading and the ring's own path, in finger widths
  far(m, s, K) { const a = project(m.C, K), b = project(s.C, K); return Math.hypot(a[0] - b[0], a[1] - b[1]) / (.019 * K.f / s.C[2]) + .5 * (1 - dot(m.d, s.d)) + .4 * (1 - dot(m.dor, s.dor)); }
  // the best reading of a finger: ours and the detector's averaged when they agree, else the one that continues the path
  best(L, s, K) {
    if (!L.length) return null; const old = L.filter(m => m.why !== 'reader'), ours = L.find(m => m.why === 'reader'), a = old.length ? old.reduce((p, q) => s && this.far(q, s, K) < this.far(p, s, K) ? q : p) : null; if (!a || !ours) return a || ours;
    const p = project(a.C, K), q = project(ours.C, K), w = this.P.reader, apart = Math.hypot(p[0] - q[0], p[1] - q[1]) / (.019 * K.f / a.C[2]);
    if (apart > .6) return s ? (this.far(ours, s, K) < this.far(a, s, K) ? ours : a) : a;
    const mix = (u, v) => u.map((x, i) => x * (1 - w) + v[i] * w), d = norm(mix(a.d, ours.d)), lat = norm(cross(d, mix(a.dor, ours.dor))); return {...a, C: backProject(...mix(p, q), a.C[2], K), d, lat, dor: cross(lat, d), doubt: ours.doubt, both: apart};
  }
  // carried by the motion of the picture: place, depth, turn
  carry(T, k, K) {
    const s = this.s, u = project(s.C, K).map(v => v * k), g = Math.hypot(T.a, T.b), c = T.a / g, z = T.b / g, go = p => { const w = project(p, K).map(v => v * k); return backProject((T.a * w[0] - T.b * w[1] + T.tx) / k, (T.b * w[0] + T.a * w[1] + T.ty) / k, p[2] / g, K); }, turn = v => [c * v[0] - z * v[1], z * v[0] + c * v[1], v[2]];
    s.C = go(s.C); s.P = s.P.map(go); s.d = turn(s.d); s.lat = turn(s.lat); this.clean();
  }
  settle(R, k, K, g) {
    const s = this.s, a = project(s.C, K), dx = (R.x / k - a[0]) * g, dy = (R.y / k - a[1]) * g, go = p => { const w = project(p, K); return backProject(w[0] + dx, w[1] + dy, p[2], K); }; s.C = go(s.C); s.P = s.P.map(go);
  }
  clean() { const s = this.s; s.d = norm(s.d); s.lat = norm(sub(s.lat, mul(s.d, dot(s.lat, s.d)))); s.dor = cross(s.lat, s.d); }
  view(s, K, k) { const c = project(s.C, K), e = project(add(s.C, mul(s.d, .01)), K); return {x: c[0] * k, y: c[1] * k, turn: Math.atan2(e[1] - c[1], e[0] - c[0]), size: K.f / s.C[2] * k, d: s.d, dor: s.dor}; }

  // A reading made on an earlier frame, brought onto the present one by the motion of the skin since then.
  static bring(h, T, W, H) {
    const k = Math.hypot(T.a, T.b), c = T.a / k, z = T.b / k;
    return {...h, lm: h.lm.map(p => { const x = p.x * W, y = p.y * H; return {x: (T.a * x - T.b * y + T.tx) / W, y: (T.b * x + T.a * y + T.ty) / H, z: p.z * k}; }), wl: h.wl.map(p => ({x: c * p.x - z * p.y, y: z * p.x + c * p.y, z: p.z}))};
  }
  // The motion from now on is added up for a frame that has just been sent to the detectors.
  mark() { const m = {T: STILL, lost: false}; (this.marks ??= []).push(m); return m; }
  // f: {hands, mask, since, gray, w, h, W, H, K, clock, hidden}; hands undefined: no reading came for this frame; since: the mark of the frame it was read on
  step({hands, mask, since, gray, w, h, W, H, K, clock, hidden}) {
    const P = this.P, k = w / W, dt = Math.min(.1, Math.max(.008, clock - this.clock)); this.clock = clock;
    let region = null; if (this.s) { const s = this.s, c = project(s.C, K); region = {x: c[0] * k, y: c[1] * k, r: Math.max(24, Math.min(110, .0323 * K.f / s.C[2] * k))}; }
    const keep = hidden ? (x, y) => !hidden(x / k, y / k) : undefined, T = this.flow.step(gray, w, h, region, keep); this.moving = !!T; if (T && this.s) this.carry(T, k, K);
    for (const m of this.marks ?? []) if (T) m.T = then(m.T, T); else m.lost = true;
    const came = hands !== undefined; let H1 = null;
    if (came) {
      if (since) { this.marks = this.marks.filter(m => m !== since); if (!since.lost) { const M = {a: since.T.a, b: since.T.b, tx: since.T.tx / k, ty: since.T.ty / k}; hands = hands.map(q => Suivi.bring(q, M, W, H)); if (mask) mask = {...mask, back: M}; } }
      H1 = this.hand(hands); if (H1 && !this.real(H1, mask, W, H, K)) { H1 = null; this.reset(); }
    }
    // the memory: the skin around the finger, seen before, says where the ring was on it
    let known = null; this.tick = (this.tick ?? 0) + 1;
    if (P.recall && this.s && (this.tick % P.recall === 0 || !T)) { known = this.memory.recall(this.flow.now, this.view(this.s, K, k), keep); if (known && known.sure > .5) this.settle(known, k, K, T ? P.memory * known.sure : .8); else known = null; }
    let s = this.s; const M = H1 && this.best(this.readings(H1, this.finger, mask, W, H, K), s, K);
    if (!s) { if (!M) return null; s = this.s = {...M}; } else if (!came) { this.wait += dt; this.blind = T ? 0 : (this.blind ?? 0) + dt; if (this.blind > .25) { this.reset(); this.blind = 0; return null; } }
    else if (!M) { this.gap += dt + this.wait; this.wait = 0; if (!T || T.share < .45 || this.gap > .6) { this.reset(); return null; } s.bridged = true; s.radius = null; }
    else {
      this.gap = 0; s.bridged = false; const off = this.far(M, s, K), ang = Math.acos(Math.max(-1, Math.min(1, dot(s.d, M.d)))); this.odd = off > 1.1 || ang > .9 ? this.odd + dt + this.wait : 0;
      if (this.odd > .15) { s = this.s = {...M}; this.odd = this.wait = 0; this.memory.clear(); }  // the reading insists: it is right
      else {
        const c = off > P.soft ? P.soft / off : 1, g = this.odd ? .04 : T ? P.gain * c * (known ? P.trust : 1) : known ? .2 : .55, seen = mask || M.doubt != null, r = !seen && T ? 0 : 1 - (1 - g) ** (Math.min(.2, dt + this.wait) * 30), rd = 1 - (1 - (this.odd ? .03 : T ? P.turn : .4)) ** (Math.min(.2, dt + this.wait) * 30), mix = (p, q, k) => p.map((v, i) => v + (q[i] - v) * k);
        s.C = mix(s.C, M.C, r); s.d = mix(s.d, M.d, rd); s.lat = mix(s.lat, M.lat, rd); s.len += (M.len - s.len) * rd; s.palm = M.palm * s.C[2] / M.C[2]; s.P = s.P.map((p, i) => mix(p, M.P[i], T ? .35 : 1)); for (const n of ['radius', 'rms', 'why', 'wPx', 'mcp', 'pip', 'label', 'doubt']) s[n] = M[n]; this.wait = seen ? 0 : this.wait + dt;
      }
    }
    this.clean();
    if (P.recall && M && H1) {
      const v = this.view(s, K, k), c = project(M.C, K), apart = Math.hypot(c[0] * k - v.x, c[1] * k - v.y) / (.019 * v.size), sound = !this.odd && H1.side === H1.label && H1.score > .9;
      if (known && sound) this.memory.weigh(known, {x: c[0] * k, y: c[1] * k}, M.doubt ? .1 / Math.max(.05, M.doubt) : 1);
      this.calm = sound && apart < P.near ? (this.calm ?? 0) + dt : 0;
      if (this.calm > .15) { const fresh = Math.min(9, ...this.memory.views.map(o => Memory.gap(o.pose, v))); if (fresh > (known ? .30 : .16)) this.memory.learn(this.flow.now, known ? {...v, x: known.x, y: known.y} : v, keep ?? (() => true), H1.score + .5 - apart); }
    }
    const f = this.finger; if (s.radius) { const r = this.radii[f] ??= []; r.push(s.radius); if (r.length > 120) r.shift(); }
    const target = this.radii[f]?.length >= 6 ? median(this.radii[f]) : SHARE[f]; this.still[f] = this.still[f] ? this.still[f] + (target - this.still[f]) * .1 : target;  // a finger keeps its size: settle slowly
    const A = this.still[f] * s.palm; return {...s, K, A, B: A * THICK, flow: T?.n ?? 0};
  }
}
