// Our own finger reader. From the 21 points of the detector to the true seat of a ring: place, size, direction, back of the hand, and how much it doubts.
// A small network trained only on hands rendered in 3D (essayage/mains), where the seat is known exactly.
const MCP = [5, 9, 13, 17];
let net = null;
export async function loadReader(url) {
  const j = await (typeof url === 'string' ? fetch(url).then(r => r.json()) : url), bytes = b => Int8Array.from(atob(b), c => c.charCodeAt(0));
  net = {mu: j.mu, sd: j.sd, nets: j.nets.map(n => n.map(l => ({n: l.n, m: l.m, w: bytes(l.w), s: l.s, b: l.b})))}; return net;
}
function forward(x, layers) {
  const lin = (l, v) => { const o = new Float32Array(l.n); for (let i = 0; i < l.n; i++) { let s = 0; const r = i * l.m; for (let j = 0; j < l.m; j++) s += l.w[r + j] * v[j]; o[i] = s * l.s[i] + l.b[i]; } return o; }, relu = v => v.map(a => a > 0 ? a : 0);
  const [a, b, c, o] = layers; let h = relu(lin(a, x)); for (const l of [b, c]) { const d = relu(lin(l, h)); h = h.map((v, i) => v + d[i]); } return lin(o, h);
}
// three networks started differently: the average answer, and their disagreement counted as doubt
function answer(x) {
  const O = net.nets.map(n => forward(x, n)), y = Array.from(O[0], (_, i) => O.reduce((s, o) => s + o[i], 0) / O.length), gap = Math.sqrt(O.reduce((s, o) => s + (o[0] - y[0]) ** 2 + (o[1] - y[1]) ** 2, 0) / O.length);
  y[9] = O.reduce((s, o) => s + Math.exp(Math.max(-3, Math.min(1.5, o[9]))), 0) / O.length + gap; return y;
}
const unit = v => { const n = Math.hypot(...v) || 1; return v.map(a => a / n); };
// lm: points in shares of the picture, wl: metres, side: the side the hand is known to have, label: the side the detector says. finger: 5, 9, 13 or 17
// -> x, y and radius in pixels, d and dor in the camera frame (x right, y down, z forward), doubt: expected error in finger widths
export function readFinger({lm, wl, label, score}, side, finger, W, H) {
  const g = side === 'Left' ? -1 : 1, q = MCP.indexOf(finger), p = lm.map(a => [(a.x - .5) * g, (a.y - .5) * H / W, a.z]), w = wl.map(a => [a.x * g, a.y, a.z]);
  const o = [0, 1, 2].map(k => (p[finger][k] + p[finger + 1][k]) / 2), vx = MCP.reduce((s, m) => s + p[m][0], 0) / 4 - p[0][0], vy = MCP.reduce((s, m) => s + p[m][1], 0) / 4 - p[0][1], n = Math.hypot(vx, vy) || 1, c = vx / n, s = vy / n, turn = v => [c * v[0] + s * v[1], -s * v[0] + c * v[1], v[2]], back = v => [c * v[0] - s * v[1], s * v[0] + c * v[1], v[2]];
  const mx = p.reduce((t, a) => t + a[0], 0) / 21, my = p.reduce((t, a) => t + a[1], 0) / 21, sc = Math.sqrt(p.reduce((t, a) => t + (a[0] - mx) ** 2 + (a[1] - my) ** 2, 0) / 21) + 1e-6, far = (i, j) => Math.hypot(w[i][0] - w[j][0], w[i][1] - w[j][1], w[i][2] - w[j][2]), pw = far(0, 9) + far(5, 17) + 1e-6, mw = [0, 1, 2].map(k => w.reduce((t, a) => t + a[k], 0) / 21);
  const x = []; for (const a of p) for (const v of turn([a[0] - o[0], a[1] - o[1], a[2] - o[2]])) x.push(v / sc * .5); for (const a of w) for (const v of turn([a[0] - mw[0], a[1] - mw[1], a[2] - mw[2]])) x.push(v / pw * 3);
  const u = turn([o[0], o[1], 0]); const up = 2 * Math.min(1, W / H); x.push(u[0] * up, u[1] * up); for (let i = 0; i < 4; i++) x.push(+(i === q)); x.push(score, +(label !== side));
  const y = answer(x.map((v, i) => (v - net.mu[i]) / net.sd[i])), e = back([y[0], y[1], 0]), dir = v => { const r = back(unit(v)); return [r[0] * g, r[1], r[2]]; };
  return {x: ((o[0] + e[0] * sc) * g + .5) * W, y: (o[1] + e[1] * sc) * W + H / 2, radius: Math.exp(y[2]) * sc * W, d: dir([y[3], y[4], y[5]]), dor: dir([y[6], y[7], y[8]]), doubt: y[9]};
}
