// Where the ring sits on every picture, without any drawing.
// The picture on show waits for a moment (`late`), so that the eyes have looked just before it and just after it. All their looks are brought onto it by the motion of the skin, and the ring goes where they agree:
// the closest looks count most when the hand moves, a whole second of them when it is still. Nothing is corrected afterwards, so nothing jumps.
import {add, sub, mul, dot, cross, norm, backProject, project} from './pose.mjs';
import {Flow, chain, STILL} from './flux.mjs';

// Every finger is given the same half-width, in metres. A picture does not tell a small hand near from a large one far, and the ring is made to the finger: only the width seen counts, and it sets the distance.
export const HALF = .0083;
// The points of the hand lie near the back of the fingers: the middle of a ring is that far below them, in half-widths of the finger (measured on the painted hands).
const BELOW = .73;
export const TUNE = {
  late: 3, most: 6, spare: .8, keep: 45, same: .3,          // pictures the show waits for, at most, and how much sooner the answers must be there; pictures remembered; how far (radians) a hand may have turned and still show the same outline
  start: .6, stay: .35, there: .4,      // how sure the first eye must be to begin on a hand, then to stay on it; the second must see a finger
look: {place: 0.15, size: 0.0181, turn: 0.185},  // how wrong a look usually is: finger widths, share of the size, radians
  // how far the truth may slip from the motion of the skin in one picture: for a still hand, for one finger width of movement, for one radian of turn; the same three for how much that slip itself changes; and how much of it lasts
  slip: {place: [0.00204, 0.894, 1.38, 0.0201, 0.00474, 0.0405, 0.585], size: [0.00971, 0.0116, 0.0595, 0.000126, 0.0067, 0.0315, 0], turn: [0.0452, 0.00571, 0.0519, 0.0417, 0.0349, 0.226, 0.752]},
  quick: [0.168, 0.428],                     // a quick look that lands further than this from where the finger was expected (finger widths) is not believed; how much the others count beside a whole look
  stray: 107,                             // a look this many times further than expected (squared) counts half
  grow: 0.121,                             // how far the skin is believed when it grows or shrinks: a hand that turns does that too
  smear: 0.0402,                            // a finger that moves looks wider: how much less its size is believed, for one finger width a picture
  share: [0.0157, 0.2, 0.0176, 0.1],         // half a finger over the size of the hand: the usual one, how much people differ, how wrong the size of the hand is, how much one look teaches of this person
  lean: 0.294,                             // how much one whole hand teaches of how the second eye leans on this hand
  born: 2, sided: 1.2, hold: .35, fade: [.16, .12], // whole hands that must have been seen before the ring is shown, and how sure it must be that it is a left or a right one; seconds without any before it leaves; seconds to appear and to leave
};
// the size of a hand in space: the sum of its lengths
const SPAN = [[0, 5], [0, 9], [0, 13], [0, 17], [5, 9], [9, 13], [13, 17], [5, 6], [9, 10], [13, 14], [17, 18]];
const back = T => { const q = T.a * T.a + T.b * T.b, a = T.a / q, b = -T.b / q; return {a, b, tx: -a * T.tx + b * T.ty, ty: -b * T.tx - a * T.ty}; };  // the same motion the other way
// the turn from one frame (lat, d, dor) to another, as a vector: its way is the axis, its length the angle
const turned = (p, q) => { const v = mul(add(add(cross(p.d, q.d), cross(p.lat, q.lat)), cross(p.dor, q.dor)), .5), s = Math.hypot(...v), c = (dot(p.d, q.d) + dot(p.lat, q.lat) + dot(p.dor, q.dor) - 1) / 2; return s < 1e-9 ? [0, 0, 0] : mul(v, Math.atan2(s, c) / s); };
const turn = (v, r) => { const w = Math.hypot(...r); if (w < 1e-9) return v; const x = mul(r, 1 / w), c = Math.cos(w), s = Math.sin(w); return add(add(mul(v, c), mul(cross(x, v), s)), mul(x, dot(x, v) * (1 - c))); };

export class Suivi {
  constructor(finger = 13, tune = {}) { this.P = {...TUNE, ...tune}; this.flow = new Flow(); this.finger = finger; this.clock = 0; this.n = this.last = 0; this.wait = this.slow = 0; this.forget(); }
  // a slower phone answers later: the show waits as long as it needs, a picture more at a time, up to `most`
  answered(since) { const w = this.n - since; this.wait = this.wait ? this.wait + .1 * (w - this.wait) : w; if (this.P.late < this.P.most && this.wait > this.P.late - this.P.spare && ++this.slow > 8) { this.P.late++; this.slow = 0; } else if (this.wait <= this.P.late - this.P.spare) this.slow = 0; }
  forget() { this.past = []; this.now = this.y = this.share = null; this.fade = this.seen = this.odd = 0; this.side = 'Right'; this.sided = 0; this.lean = null; }
  wear(f) { if (f !== this.finger) { this.finger = f; this.forget(); } }
  // the number of the picture that has just been given to the eyes
  mark() { return this.n; }
  // the hand on that picture as it is known already, and where its finger is: the second eye can look there at once
  guess(W, H) {
    const s = this.now, K = this.K, f = this.finger; if (!s) return null; const P = s.P, px = P.map(p => project(p, K)), m = (P[5][2] + P[9][2] + P[13][2] + P[17][2]) / 4, c = project(s.C, K), t = project(add(s.C, mul(s.d, .01)), K);
    return {lm: P.map((p, i) => ({x: px[i][0] / W, y: px[i][1] / H, z: (p[2] - P[0][2]) / m * K.f / W})), wl: P.map(p => ({x: p[0], y: p[1], z: p[2]})), px, label: this.side, side: 1, score: 1, first: {p: c, way: Math.hypot(s.d[0], s.d[1]) > .35 ? [t[0] - c[0], t[1] - c[1]] : [px[f][0] - px[0][0], px[f][1] - px[0][1]], half: HALF * K.f / s.C[2]}};
  }

  // what our eye says of the finger, and the rest of the hand put at the same distance
  reading(h, W, H, K, pace, quick) {
    const e = h?.eye, f = this.finger; if (!e || e.finger !== f || e.there < this.P.there || h.score < (this.now ? this.P.stay : this.P.start)) return null;
    // the width of a finger: seen by the second eye, and known as a share of the whole hand, the same for one person at every look
    const D = e.doubt, L = h.wl, far = (i, j) => Math.hypot(L[i].x - L[j].x, L[i].y - L[j].y, L[i].z - L[j].z), all = Math.log(SPAN.reduce((s, [i, j]) => s + far(i, j), 0) / (.4 * L[f].z + .6 * L[f + 1].z)), [usual, apart, blur, slow] = this.P.share, own = this.P.look.size * Math.max(.6, Math.min(4, D[1] / .06)) + this.P.smear * pace, S = this.share ??= {m: Math.log(usual), v: apart * apart};
    if (!quick) { const v = (own * own + blur * blur) / slow, g = S.v / (S.v + v); S.m += (Math.log(e.half) - all - S.m) * g; S.v *= 1 - g; S.v += 1e-6; }
    const a = 1 / (own * own), b = 1 / (blur * blur + S.v), half = Math.exp((Math.log(e.half) * a + (S.m + all) * b) / (a + b));
    const z = HALF / half, deep = i => h.lm[i].z * W * z / K.f, z0 = .44 * deep(f) + .56 * deep(f + 1) - BELOW * HALF * e.dor[2], P = h.lm.map((p, i) => backProject(p.x * W, p.y * H, Math.max(.3 * z, z + deep(i) - z0), K));
    if (!quick) this.sided = h.sided ?? 9; if (!quick && h.label !== this.side) { this.side = h.label; for (const e of this.past) e.M = null; }  // taken for the other hand until now: all was seen the wrong way round
    // on each whole hand, how far the second eye alone would have been from the answer: a quick look, where it is alone, is put right by that much
    let {ray, d, lat, dor} = e; const flat = s => ({C: s.ray, d: s.d}), wide = 2 * e.half * K.f, unit2 = s => { const c = project(s.C, K), t = project(add(s.C, mul(s.d, .01)), K), l = Math.hypot(t[0] - c[0], t[1] - c[1]) || 1; return {c, u: [(t[0] - c[0]) / l, (t[1] - c[1]) / l]}; };
    if (!quick && e.raw) { const {c, u} = unit2(flat(e.raw)), p = project(ray, K), x = (p[0] - c[0]) / wide, y = (p[1] - c[1]) / wide, r = turned(e.raw, e), now = [x * u[0] + y * u[1], y * u[0] - x * u[1], dot(r, e.raw.lat), dot(r, e.raw.d), dot(r, e.raw.dor)]; this.lean = this.lean ? this.lean.map((v, i) => v + this.P.lean * (now[i] - v)) : now; }
    if (quick && this.lean) { const {c, u} = unit2(flat(e)), [a, b, p, q, s] = this.lean, r = add(add(mul(lat, p), mul(d, q)), mul(dor, s)); ray = backProject(c[0] + (a * u[0] - b * u[1]) * wide, c[1] + (a * u[1] + b * u[0]) * wide, 1, K); d = norm(turn(d, r)); lat = turn(lat, r); lat = norm(sub(lat, mul(d, dot(lat, d)))); dor = cross(lat, d); }
    const sure = (d, usual) => (Math.max(.6, Math.min(4, d / usual))) ** -2;
    return {quick, P, C: mul(ray, z), d, lat, dor, len: Math.max(.012, Math.hypot(...sub(P[f + 1], P[f]))), doubt: D[0], seen: e.seen, sure: [sure(D[0], .05), 1 / (a + b) > 0 ? (this.P.look.size ** 2) * (a + b) : 1, sure(Math.sqrt(2 * D[2]), .2)]};
  }
  // carried by a motion of the picture: place, depth, turn; `bare`: the ring alone, without the rest of the hand
  carry(s, T, k, K, bare) {
    if (T === STILL) return bare ? {...s, P: null} : s; const l = Math.hypot(T.a, T.b), g = l ** this.P.grow, c = T.a / l, z = T.b / l, go = p => { const w = project(p, K).map(v => v * k); return backProject((T.a * w[0] - T.b * w[1] + T.tx) / k, (T.b * w[0] + T.a * w[1] + T.ty) / k, p[2] / g, K); }, way = v => [c * v[0] - z * v[1], z * v[0] + c * v[1], v[2]];
    return {...s, C: go(s.C), P: bare ? null : s.P.map(go), d: way(s.d), lat: way(s.lat), dor: way(s.dor)};
  }
  // where a point of the picture lies from the ring, across the finger and along it, in finger widths; and the way back
  static from(s, [x, y], K) { const a = project(s.C, K), e = project(add(s.C, mul(s.d, .01)), K), l = Math.hypot(e[0] - a[0], e[1] - a[1]) || 1, u = [(e[0] - a[0]) / l, (e[1] - a[1]) / l], w = 2 * HALF * K.f / s.C[2]; x -= a[0]; y -= a[1]; return {across: (y * u[0] - x * u[1]) / w, along: (x * u[0] + y * u[1]) / w, to: (p, q) => [a[0] + (q * u[0] - p * u[1]) * w, a[1] + (q * u[1] + p * u[0]) * w]}; }

  // The ring on the picture number n. Every look is brought onto that picture by the motion of the skin; from one picture to the next the truth may slip away from that motion, the more the hand moves or turns, and go on slipping the same way for a while.
  // Followed from the past up to n and from the last picture back to n, the two answers are put together: the best place knowing all the looks around.
  place(n, k, K) {
    const {look, slip, keep, stray} = this.P, i0 = this.past.findIndex(e => e.n === n); if (i0 < 0) return null; const from = Math.max(0, i0 - keep), Q = this.past.slice(from), at = i0 - from, L = Q.map(() => null); let near = -1;
    let whole = 0; const shape = i => !Q[i].M.quick && (Math.abs(i - at) < 13 || !whole) && ++whole;  // the shape of the hand comes from the whole hands seen close by, never from what the follower told the quick looks
    for (let i = at + 1, T = STILL; i < Q.length; i++) { T = chain(back(Q[i].T), T); if (Q[i].M) { L[i] = this.carry(Q[i].M, T, k, K, !shape(i)); if (near < 0) near = i; } }
    for (let i = at, T = STILL, first = true; i >= 0; i--) { if (Q[i].M) { L[i] = this.carry(Q[i].M, T, k, K, !shape(i)); if (first && (near < 0 || at - i <= near - at)) near = i; first = false; } T = chain(Q[i].T, T); }
    if (near < 0 || !whole) return null; const base = L[near], Y = L.map(s => { if (!s) return null; const f = Suivi.from(base, project(s.C, K), K); return [f.across, f.along, Math.log(s.C[2] / base.C[2]), ...turned(base, s)]; }), out = [];
    for (const [name, c, q] of [['place', [0, 1], 0], ['size', [2], 1], ['turn', [3, 4, 5], 2]]) {
      const [q0, qm, qt, g0, gm, gt, hold] = slip[name], r0 = look[name] ** 2, m = c.length, loose = (e, u, v, w) => u * u + (v * e.pace) ** 2 + (w * e.spin) ** 2;
      const way = (i, stop, dir) => {  // one way along the pictures, up to n: value and slope of each number, and how unsure they are
        let a = 1, b = 0, d = 0, on = false; const x = [0, 0, 0], v = [0, 0, 0];
        for (; ; i += dir) {
          const y = i === stop && dir < 0 ? null : Y[i];
          if (y) {
            let r = r0 / L[i].sure[q]; if (!on) { on = true; for (let j = 0; j < m; j++) x[j] = y[c[j]]; a = r; d = loose(Q[i], g0, gm, gt); }
            else { let gap = 0; for (let j = 0; j < m; j++) gap += (y[c[j]] - x[j]) ** 2 / m; r *= 1 + gap / (stray * (a + r)); const G = a / (a + r), H = b / (a + r); for (let j = 0; j < m; j++) { const o = y[c[j]] - x[j]; x[j] += G * o; v[j] += H * o; } d -= H * b; b *= 1 - G; a *= 1 - G; }
          }
          if (i === stop) return on ? {x, a} : null;
          if (on) { const e = Q[dir > 0 ? i + 1 : i]; for (let j = 0; j < m; j++) { x[j] += v[j]; v[j] *= hold; } a += 2 * b + d + loose(e, q0, qm, qt); b = (b + d) * hold; d = d * hold * hold + loose(e, g0, gm, gt); }
        }
      };
      const A = way(0, at, 1), B = at + 1 < Q.length ? way(Q.length - 1, at, -1) : null;
      out.push(...c.map((_, j) => !B ? A.x[j] : !A ? B.x[j] : (A.x[j] * B.a + B.x[j] * A.a) / (A.a + B.a)));
    }
    const f = Suivi.from(base, project(base.C, K), K), [x, y] = f.to(out[0], out[1]), C = backProject(x, y, base.C[2] * Math.exp(out[2]), K), r = out.slice(3), d = norm(turn(base.d, r)), lat0 = turn(base.lat, r), lat = norm(sub(lat0, mul(d, dot(lat0, d)))), now = {lat, d, dor: cross(lat, d)}; let all = 0, len = 0; const P = Array.from({length: 21}, () => [0, 0, 0]);
    // a hand that turns has another outline a moment later: only the looks that saw it turned as it is now give its shape
    L.forEach((s, i) => { if (!s?.P) return; const w = Math.hypot(...turned(now, s)) / this.P.same, g = Math.exp(-(((i - at) / 6) ** 2) - w * w) * s.sure[0] + 1e-9, z = C[2] / s.C[2]; all += g; len += g * s.len; s.P.forEach((p, m) => { for (let q = 0; q < 3; q++) P[m][q] += g * (p[q] - s.C[q]) * z; }); });
    return {C, d, lat, dor: cross(lat, d), P: P.map(p => add(C, mul(p, 1 / all))), len: len / all, doubt: base.doubt, seen: base.seen};
  }

  // looks: what the eyes have answered since the last picture, {since: number of the picture, hands: the whole hands seen there} or {since, quick: the finger alone, where `guess` told to look}
  step({looks, gray, w, h, W, H, K, clock, hidden}) {
    const P = this.P, k = w / W, dt = Math.min(.1, Math.max(.008, clock - this.clock)), at = this.now; this.clock = clock; this.n++; this.K = K;
    let region = null, w2 = 0; if (at) { const c = project(at.C, K); w2 = HALF * K.f / at.C[2] * k; region = {x: c[0] * k, y: c[1] * k, r: Math.max(24, Math.min(110, 3.4 * w2)), cloud: Flow.cloud(at.P.map(p => project(p, K).map(v => v * k)), w2, c[0] * k, c[1] * k)}; }
    const T = this.flow.step(gray, w, h, region, hidden ? (x, y) => !hidden(x / k, y / k) : undefined, this.speed);
    // where the skin cannot be followed for a moment, the finger goes on as it went
    this.speed = !at ? null : T ? [T.a * region.x - T.b * region.y + T.tx - region.x, T.b * region.x + T.a * region.y + T.ty - region.y] : this.speed?.map(v => v * .7);
    const pace = at ? Math.hypot(...(this.speed ?? [0, 0])) / (2 * w2) / (dt * 30) : 0, last = this.past.at(-1); this.past.push({n: this.n, T: T ?? {...STILL, tx: this.speed?.[0] ?? 0, ty: this.speed?.[1] ?? 0}, pace: pace + (T ? Math.min(.2, T.misfit ?? 0) : .2), spin: last?.spin ?? 0, M: null}); if (this.past.length > P.keep + P.late) this.past.shift();
    for (const a of looks) {
      const e = this.past.find(e => e.n === a.since), M = e && this.reading((a.quick ?? a.hands)[0], W, H, K, e.pace, !!a.quick); if (!M || a.quick && e.M) continue; if (a.quick) { const c = a.quick[0].first.p, f = Suivi.from(M, c, K); if (Math.hypot(f.across, .5 * f.along) > P.quick[0]) continue; M.sure = M.sure.map(v => v * P.quick[1]); }
      // the whole hand decides: when it finds the finger elsewhere twice in a row, the quick looks were on another one
      if (!a.quick) { this.seen = clock; if (e.M) { const f = Suivi.from(M, project(e.M.C, K), K); this.odd = Math.abs(f.across) > .45 || Math.abs(f.along) > 1 ? this.odd + 1 : 0; if (this.odd > 1) { for (const q of this.past) if (q.M?.quick) q.M = null; this.odd = 0; } } }
      e.M = M; const p = this.past.filter(q => q.M && q.n < e.n - 2).at(-1); if (p) { const t = Math.hypot(...turned(p.M, M)) / (e.n - p.n); e.spin += (Math.max(0, t - .02) - e.spin) * .4; }  // how fast the hand turns, shake taken out
    }
    if (at && clock - this.seen > P.hold) { this.past = this.past.slice(-1); this.past[0].M = null; this.now = null; } else this.now = this.place(this.n, k, K);
    return this.show(dt, k, K, T);
  }
  // The ring on show, on the picture that has waited. It appears once a few looks agree, leaves softly when nobody sees the hand any more, and never slides from one finger to another: it leaves, then comes back there.
  show(dt, k, K, T) {
    const P = this.P, n = this.n - P.late, e = this.past.find(e => e.n === n), s = this.now && e ? this.place(n, k, K) : null; let y = this.y; if (y && e && n > this.last) y = this.y = this.carry(y, e.T, k, K); this.last = n;  // when the wait grows, the same picture is shown twice
    let away = !s; if (!y) { const whole = this.past.filter(e => e.M && !e.M.quick).length; if (!s || whole < P.born || this.sided < P.sided && whole < 8) return null; this.fade = 0; } else if (s) { const f = Suivi.from(y, project(s.C, K), K), calm = this.past.every(q => Math.abs(q.n - n) > 2 || q.pace < .25); away = calm && (Math.abs(f.across) > .7 || Math.abs(f.along) > 1.5) || dot(y.dor, s.dor) < -.2; } if (!away) y = this.y = s;
    this.fade = Math.max(0, Math.min(1, this.fade + (away ? -dt / P.fade[1] : dt / P.fade[0]))); if (away && !this.fade) { this.y = null; return null; }
    return {...y, K, A: HALF, side: this.side, flow: T?.n ?? 0, fade: this.fade, late: P.late};
  }
}
