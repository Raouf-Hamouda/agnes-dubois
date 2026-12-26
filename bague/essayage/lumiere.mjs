// The hand as a light probe. Its volumes are known in 3D, so the shading of its skin tells where the light comes from.
import {add, sub, mul, cross, norm, dot, project} from './pose.mjs';
const BONES = [[5, 6, 1], [6, 7, .9], [9, 10, 1.05], [10, 11, .92], [13, 14, .95], [14, 15, .85], [17, 18, .82], [18, 19, .75]], TURN = [-60, -40, -20, 0, 20, 40, 60].map(a => a * Math.PI / 180);
// P: 21 joints (metres, camera frame), r: finger radius, K: camera, look(x, y): linear brightness of the picture or null -> {dir towards the light, force: directional over ambient} or null
export function lightFromHand(P, r, K, look, guess = [0, -.8, -.6]) {
  const N = [], L = [];
  for (const [i, j, k] of BONES) {
    const a = P[i], v = sub(P[j], a), len = Math.hypot(...v); if (len < .006) continue; const d = mul(v, 1 / len);
    for (const t of [.3, .5, .7]) {
      const c = add(a, mul(v, t)), e = norm(mul(c, -1)), f = norm(sub(e, mul(d, dot(e, d)))), s = cross(d, f);
      for (const o of TURN) { const n = add(mul(f, Math.cos(o)), mul(s, Math.sin(o))), p = project(add(c, mul(n, r * k)), K), y = look(p[0], p[1]); if (y != null) { N.push(n); L.push(y); } }
    }
  }
  if (N.length < 50) return null; const mean = L.reduce((a, b) => a + b, 0) / L.length; if (mean < .004) return null;
  // brightness = ambient + b . normal, pulled gently towards the usual light from above; readings far off (nails, jewels, shadows) lose their weight
  let x = [1, 0, 0, 0]; const w = new Array(N.length).fill(1), g = norm(guess);
  for (let it = 0; it < 4; it++) {
    const M = Array.from({length: 4}, () => new Array(5).fill(0)), soft = N.length * .012;
    N.forEach((n, i) => { const u = [1, ...n], y = L[i] / mean; for (let a = 0; a < 4; a++) { for (let b = 0; b < 4; b++) M[a][b] += w[i] * u[a] * u[b]; M[a][4] += w[i] * u[a] * y; } });
    for (let a = 1; a < 4; a++) { M[a][a] += soft; M[a][4] += soft * .35 * g[a - 1]; }
    for (let c = 0; c < 4; c++) { let p = c; for (let q = c + 1; q < 4; q++) if (Math.abs(M[q][c]) > Math.abs(M[p][c])) p = q; [M[c], M[p]] = [M[p], M[c]]; if (Math.abs(M[c][c]) < 1e-9) return null; for (let q = 0; q < 4; q++) if (q !== c) { const f = M[q][c] / M[c][c]; for (let k = c; k < 5; k++) M[q][k] -= f * M[c][k]; } }
    x = M.map((m, i) => m[4] / m[i]); N.forEach((n, i) => { const e = Math.abs(L[i] / mean - x[0] - dot(x.slice(1), n)); w[i] = 1 / (1 + (e / .15) ** 2); });
  }
  const b = x.slice(1), m = Math.hypot(...b); return m < 1e-4 ? null : {dir: mul(b, 1 / m), force: Math.min(2, m / Math.max(.2, x[0])), n: N.length};
}
