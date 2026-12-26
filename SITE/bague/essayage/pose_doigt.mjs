// From one frame's landmarks to the ring's pose on the finger. Units: metres, OpenCV camera (x right, y down, z forward).
import {solvePnP, rot, add, sub, mul, dot, cross, norm, backProject, project} from './pose.mjs';
import {fingerProfile} from './silhouette.mjs';
const PALM = [0, 1, 5, 9, 13, 17];
export const THICK = .88;    // finger thickness over width
export const SHARE = {5: .058, 9: .058, 13: .054, 17: .048};  // finger radius over palm size (wrist to middle knuckle plus knuckle span): a start, then measured
export const RING_AT = .5;   // place along the first phalanx

// A hand read with the wrong side has either its fingers named the other way round or its depth reversed. Both corrections.
const MIRROR = [0, 1, 2, 3, 4, 17, 18, 19, 20, 13, 14, 15, 16, 9, 10, 11, 12, 5, 6, 7, 8];
const flip = p => ({x: p.x, y: p.y, z: -p.z});
export const corrected = (h, side) => [{...h, label: side, lm: h.lm.map(flip), wl: h.wl.map(flip)}, {...h, label: side, lm: MIRROR.map(i => h.lm[i]), wl: MIRROR.map(i => h.wl[i]), mirrored: true}];

// Centre line of the first phalanx read on the skin mask at seven stations; stations covered or merged drop out.
export function centreLine(mask, a, b, expect) {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]), S = []; if (!mask || L < 14) return null;
  for (const t of [.3, .4, .5, .6, .7, .8, .9]) { const p = fingerProfile(mask, a, b, t); if (p && p.width > .72 * expect && p.width < 1.32 * expect) S.push([t, p.offset, p.width]); }
  if (S.length < 3) return null;
  const med = v => [...v].sort((x, y) => x - y)[v.length >> 1], w = med(S.map(s => s[2])), k = S.filter(s => Math.abs(s[2] - w) < .18 * w); if (k.length < 3) return null;
  const n = k.length, mt = k.reduce((s, v) => s + v[0], 0) / n, mo = k.reduce((s, v) => s + v[1], 0) / n;
  let num = 0, den = 1e-4; for (const v of k) { num += (v[0] - mt) * (v[1] - mo); den += (v[0] - mt) ** 2; }
  const sl = n > 3 ? Math.max(-.35 * L, Math.min(.35 * L, num / den)) : 0, off = t => mo + sl * (t - mt);
  if (Math.abs(off(.5)) > .45 * w) return null;
  return {off, width: w};
}

export function measure({lm, wl, label, mirrored}, mask, W, H, K, finger, share = SHARE[finger]) {
  const px = i => [lm[i].x * W, lm[i].y * H], far = (i, j) => Math.hypot(wl[i].x - wl[j].x, wl[i].y - wl[j].y, wl[i].z - wl[j].z), palm = far(0, 9) + far(5, 17);
  const palmPoints = mirrored ? PALM.filter(i => i !== 1) : PALM, pose = solvePnP(palmPoints.map(i => [wl[i].x, wl[i].y, wl[i].z]), palmPoints.map(i => [...px(i), lm[i].z * W]), K);
  const span = Math.hypot(px(0)[0] - px(9)[0], px(0)[1] - px(9)[1]) + Math.hypot(px(5)[0] - px(17)[0], px(5)[1] - px(17)[1]);
  if (!(pose.t[2] > .05) || pose.t[2] > 3 || pose.rms > .11 * span) return null;
  const a = px(finger), b = px(finger + 1), L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < 4) return null;
  const n = [-(b[1] - a[1]) / L, (b[0] - a[0]) / L], line = centreLine(mask, a, b, 1.94 * share * palm * K.f / pose.t[2]), q = lm.map((_, i) => px(i));
  if (line) for (const [j, t] of [[finger, 0], [finger + 1, 1]]) { const o = line.off(t); q[j] = [q[j][0] + n[0] * o, q[j][1] + n[1] * o]; }
  const P = q.map((p, i) => backProject(p[0], p[1], add(rot(pose.R, [wl[i].x, wl[i].y, wl[i].z]), pose.t)[2], K));
  const A = P[finger], B = P[finger + 1], len = Math.hypot(...sub(B, A)); if (len < .008) return null;
  const d = norm(sub(B, A));
  // back of the hand: the winding of wrist, index and little finger, read with the hand's side
  const back = mul(norm(cross(sub(P[5], P[0]), sub(P[17], P[0]))), label === 'Left' ? 1 : -1);
  const lat = norm(cross(d, back)), dor = cross(lat, d), C = add(A, mul(sub(B, A), RING_AT));
  let radius = null;
  if (line) {  // seen half-width of an elliptical finger -> its lateral radius
    const v = norm(C), vp = sub(v, mul(d, dot(v, d))), m = Math.hypot(...vp) || 1, cd = Math.abs(dot(vp, dor)) / m, cl = Math.abs(dot(vp, lat)) / m;
    const r = line.width / 2 * C[2] / K.f / Math.sqrt(cd * cd + THICK * THICK * cl * cl); if (r > .7 * share * palm && r < 1.35 * share * palm) radius = r / palm;
  }
  return {P, C, d, lat, dor, len, palm, radius, rms: pose.rms, why: line ? 'line' : 'landmarks', wPx: line?.width ?? null, mcp: q[finger], pip: q[finger + 1], label};
}

// Smallest ring that clears an elliptical finger (a wide, b thick), and how far the ring moves along its own height for that.
// The bore is lower than wide, so the height is solved with the size. samples: [x, z] of the inner metal.
export function solveContact(samples, a, b, clearance = .015) {
  const aa = a * (1 + clearance), bb = b * (1 + clearance);
  const need = v => { let lo = .2 * a / .0085, hi = 6 * a / .0085; for (let i = 0; i < 26; i++) { const s = (lo + hi) / 2; samples.every(([x, z]) => (s * x / aa) ** 2 + ((s * z + v) / bb) ** 2 >= 1) ? hi = s : lo = s; } return hi; };
  let l = -.5 * b, r = .5 * b; for (let i = 0; i < 26; i++) { const m = l + (r - l) / 3, n = r - (r - l) / 3; need(m) < need(n) ? r = n : l = m; }
  const v = (l + r) / 2; return {scale: need(v), lift: v};
}
