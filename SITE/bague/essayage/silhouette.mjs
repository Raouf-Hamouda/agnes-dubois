// Real finger centre lines and widths from a live hand silhouette (MediaPipe multiclass skin mask on a hand crop).
// The mask gives a finger centre closer to the visible one than the bone line of the landmarks.
// mask: {data: Float32Array(size*size) skin confidence, size, crop: {x, y, side}} with crop in full-frame pixels.

export const sampleMask = (m, x, y) => {
  if (m.back) { const {a, b, tx, ty} = m.back, k = a * a + b * b, X = x - tx, Y = y - ty; x = (a * X + b * Y) / k; y = (a * Y - b * X) / k; }
  const u = (x - m.crop.x) / m.crop.side * m.size - .5, v = (y - m.crop.y) / m.crop.side * m.size - .5;
  if (u < 0 || v < 0 || u >= m.size - 1 || v >= m.size - 1) return 0;
  const i = Math.floor(u), j = Math.floor(v), fu = u - i, fv = v - j, d = m.data, s = m.size;
  return (d[j * s + i] * (1 - fu) + d[j * s + i + 1] * fu) * (1 - fv) + (d[(j + 1) * s + i] * (1 - fu) + d[(j + 1) * s + i + 1] * fu) * fv;
};

// Width and centre of the skin run crossing the bone a->b (pixels) at fraction t, with sub-pixel edges.
export function fingerProfile(mask, a, b, t) {
  const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy);
  if (L < 8) return null;
  const n = [-dy / L, dx / L], c = [a[0] + dx * t, a[1] + dy * t], step = .5, reach = L * 1.2;
  const at = s => sampleMask(mask, c[0] + n[0] * s, c[1] + n[1] * s);
  if (at(0) < .5) return null;
  const edge = sign => {
    let prev = at(0);
    for (let s = step; s < reach; s += step) {
      const v = at(sign * s);
      if (v < .5) return sign * (s - step + step * (prev - .5) / (prev - v));  // linear crossing of 0.5
      prev = v;
    }
    return null;
  };
  const lo = edge(-1), hi = edge(1);
  if (lo === null || hi === null) return null;
  const mid = (lo + hi) / 2;
  return {width: hi - lo, offset: mid, centre: [c[0] + n[0] * mid, c[1] + n[1] * mid], normal: n};
}

// Where the skin ends along the finger, walking from the last joint past the landmark tip (sub-pixel).
export function fingerEnd(mask, dip, tip) {
  const d = [tip[0] - dip[0], tip[1] - dip[1]], L = Math.hypot(d[0], d[1]);
  if (L < 4) return null;
  const u = [d[0] / L, d[1] / L], at = s => sampleMask(mask, dip[0] + u[0] * s, dip[1] + u[1] * s);
  if (at(L * .5) < .5) return null;
  let prev = at(L * .5);
  for (let s = L * .5 + .5; s < L * 2; s += .5) {
    const v = at(s);
    if (v < .5) { const e = s - .5 + .5 * (prev - .5) / (prev - v); return [dip[0] + u[0] * e, dip[1] + u[1] * e]; }
    prev = v;
  }
  return null;
}

// Landmarks (normalised, MediaPipe order) with each proximal phalanx moved onto its observed centre line.
// Measured at t = .5 (where a ring sits) and t = .8 (away from the finger web, which merges near the knuckle).
// Returns {lm, widths: {finger: px at t = .5}, why: {finger: reason}}; ambiguous fingers keep their landmarks.
export function refineLandmarks(lm, mask, W, H, fingers = [5, 9, 13, 17]) {
  const out = lm.map(p => ({...p})), widths = {}, why = {}, profiles = {};
  for (const f of fingers) {
    const a = [lm[f].x * W, lm[f].y * H], b = [lm[f + 1].x * W, lm[f + 1].y * H], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const pm = fingerProfile(mask, a, b, .5), p8 = fingerProfile(mask, a, b, .8), p65 = fingerProfile(mask, a, b, .65);
    if (!pm) { why[f] = 'no skin at t=.5'; continue; }
    if (pm.width < .15 * L || pm.width > 2.2 * L) { why[f] = 'implausible width'; continue; }
    if (p65 && pm.width > 1.35 * p65.width) { why[f] = 'merged with a neighbour'; continue; }
    const c5 = pm.centre;
    let mcp, pip;
    if (p8 && Math.abs(p8.width - pm.width) < .45 * pm.width) {  // observed centre line through t = .5 and t = .8
      const d = [(p8.centre[0] - c5[0]) / .3, (p8.centre[1] - c5[1]) / .3];
      mcp = [c5[0] - d[0] * .5, c5[1] - d[1] * .5]; pip = [c5[0] + d[0] * .5, c5[1] + d[1] * .5];
      why[f] = 'line';
    } else {  // only shift sideways onto the observed centre at t = .5
      const sh = [pm.normal[0] * pm.offset, pm.normal[1] * pm.offset];
      mcp = [a[0] + sh[0], a[1] + sh[1]]; pip = [b[0] + sh[0], b[1] + sh[1]];
      why[f] = 'shift';
    }
    // the rest of the finger follows the PIP shift, then the middle phalanx and the tip are read on the mask too
    const shift = [pip[0] - b[0], pip[1] - b[1]];
    let dip = [lm[f + 2].x * W + shift[0], lm[f + 2].y * H + shift[1]], tip = [lm[f + 3].x * W + shift[0], lm[f + 3].y * H + shift[1]];
    const mid = fingerProfile(mask, pip, dip, .5);
    if (mid && mid.width < 1.35 * pm.width && mid.width > .4 * pm.width) {
      const sh = [mid.normal[0] * mid.offset, mid.normal[1] * mid.offset];
      dip = [dip[0] + sh[0], dip[1] + sh[1]]; tip = [tip[0] + sh[0], tip[1] + sh[1]];
    }
    const end = fingerEnd(mask, dip, tip);
    if (end) tip = end;
    out[f] = {...lm[f], x: mcp[0] / W, y: mcp[1] / H};
    out[f + 1] = {...lm[f + 1], x: pip[0] / W, y: pip[1] / H};
    out[f + 2] = {...lm[f + 2], x: dip[0] / W, y: dip[1] / H};
    out[f + 3] = {...lm[f + 3], x: tip[0] / W, y: tip[1] / H};
    widths[f] = pm.width; profiles[f] = pm;
  }
  return {lm: out, widths, why, profiles};
}
