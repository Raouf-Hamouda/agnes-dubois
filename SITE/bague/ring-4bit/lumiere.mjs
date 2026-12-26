// The hand as a light probe. Its volumes are known in 3D, so the shading of its skin, with what the camera sees behind it, tells the light of the whole room.
// A small network of ours, taught on 230 real rooms (workshop: ATELIER_ESSAYAGE/lumiere). Camera frame: x right, y down, z forward.
const lin = v => (v / 255) ** 2.2;
export const OUT = Array.from({length: 32}, (_, i) => { const z = 1 - 2 * (i + .5) / 32, a = Math.PI * (1 + Math.sqrt(5)) * (i + .5), r = Math.sqrt(1 - z * z); return [r * Math.cos(a), r * Math.sin(a), z]; });
const BONES = [[0, 5], [0, 9], [0, 13], [0, 17], [1, 2], [2, 3], [3, 4], [5, 6], [6, 7], [7, 8], [9, 10], [10, 11], [11, 12], [13, 14], [14, 15], [15, 16], [17, 18], [18, 19], [19, 20]];
const KEEP = .5, LIFT = .11;  // measured on true photos: a camera has already taken half of the colour away, and our reading is a little low
let net = null; const bytes = b => Uint8Array.from(atob(b), c => c.charCodeAt(0));
export async function loadLight(url) { const j = typeof url === 'string' ? await (await fetch(url)).json() : url; net = {...j, l: j.l.map(l => ({...l, w: new Int8Array(bytes(l.w).buffer)}))}; return bytes(j.relief); }
function forward(x) {
  net.l.forEach((l, q) => { const o = new Float32Array(l.n); for (let i = 0; i < l.n; i++) { let s = 0; const r = i * l.m; for (let j = 0; j < l.m; j++) s += l.w[r + j] * x[j]; s = s * l.s[i] + l.b[i]; o[i] = q < net.l.length - 1 && s < 0 ? 0 : s; } if (q && q < net.l.length - 1 && o.length === x.length) for (let i = 0; i < o.length; i++) o[i] += x[i]; x = o; }); return x;
}
// 4 x 4 system, three colours at once
function solve(M, R) {
  for (let c = 0; c < 4; c++) { let p = c; for (let r = c + 1; r < 4; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r; [M[c], M[p]] = [M[p], M[c]]; [R[c], R[p]] = [R[p], R[c]]; if (Math.abs(M[c][c]) < 1e-9) return null; for (let r = 0; r < 4; r++) if (r !== c) { const f = M[r][c] / M[c][c]; for (let k = c; k < 4; k++) M[r][k] -= f * M[c][k]; for (let k = 0; k < 3; k++) R[r][k] -= f * R[c][k]; } }
  return R.map((r, i) => r.map(v => v / M[i][i]));
}
// what the skin says: in each colour, light from all around + light from one side. hand: the posed 3D hand, px: small picture w x h, f, cx, cy: its lens
function skinLight({pos, nor, n}, px, w, h, f, cx, cy) {
  const N = [], C = []; for (let i = 0; i < n; i += 11) { const x = pos[3 * i], y = pos[3 * i + 1], z = pos[3 * i + 2], a = nor[3 * i], b = nor[3 * i + 1], c = nor[3 * i + 2]; if (-(a * x + b * y + c * z) / Math.hypot(x, y, z) < .3) continue; const u = Math.round(f * x / z + cx), v = Math.round(f * y / z + cy); if (u < 1 || v < 1 || u >= w - 1 || v >= h - 1) continue; const q = (v * w + u) * 4; N.push([1, a, b, c]); C.push([lin(px[q]), lin(px[q + 1]), lin(px[q + 2])]); }
  if (N.length < 40) return null; const W = new Float32Array(N.length).fill(1); let B = null, tone;
  for (let it = 0; it < 4; it++) {  // nails, jewels and shadows lose their weight
    const M = Array.from({length: 4}, () => [0, 0, 0, 0]), R = Array.from({length: 4}, () => [0, 0, 0]); let s = 0; tone = [0, 0, 0]; N.forEach((u, i) => { const g = W[i]; s += g; for (let a = 0; a < 4; a++) { for (let b = 0; b < 4; b++) M[a][b] += g * u[a] * u[b]; for (let k = 0; k < 3; k++) R[a][k] += g * u[a] * C[i][k]; } for (let k = 0; k < 3; k++) tone[k] += g * C[i][k]; });
    tone = tone.map(v => v / s); M[0][0] += 1e-6; for (let a = 1; a < 4; a++) M[a][a] += .02 * s; B = solve(M, R); if (!B) return null; const m = tone[1] + .01; N.forEach((u, i) => { const e = C[i][1] - B[0][1] - u[1] * B[1][1] - u[2] * B[2][1] - u[3] * B[3][1]; W[i] = 1 / (1 + (e / m / .22) ** 2); });
  } return {tone, B};
}
// -> 32 directions x red, green, blue: what soft silver would see there, in the light of this picture (natural logarithm)
export function readRoom(hand, P, r, px, w, h, f, cx, cy) {
  const s = skinLight(hand, px, w, h, f, cx, cy); if (!s) return null; const J = P.map(p => [f * p[0] / p[2] + cx, f * p[1] / p[2] + cy]), R = 1.7 * r, S = new Float32Array(48), n = new Float32Array(16), all = [0, 0, 0]; let N = 0;
  for (let j = 0; j < 24; j++) for (let i = 0; i < 24; i++) { const x = (i + .5) / 24 * w, y = (j + .5) / 24 * h; if (BONES.some(([p, q], k) => { const a = J[p], c = J[q], u = c[0] - a[0], v = c[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * u + (y - a[1]) * v) / (u * u + v * v || 1))); return Math.hypot(a[0] + u * t - x, a[1] + v * t - y) < (k < 4 ? 1.7 : 1) * R; })) continue; const q = ((y | 0) * w + (x | 0)) * 4, c = (j / 6 | 0) * 4 + (i / 6 | 0); n[c]++; N++; for (let k = 0; k < 3; k++) { const v = lin(px[q + k]); S[3 * c + k] += v; all[k] += v; } }
  const whole = N ? all.map(v => v / N) : s.tone, X = [...s.tone.map(v => Math.log(v + .004))]; for (let a = 1; a < 4; a++) for (let k = 0; k < 3; k++) X.push(Math.max(-2.5, Math.min(2.5, s.B[a][k] / (s.tone[k] + .01))));
  for (let c = 0; c < 16; c++) for (let k = 0; k < 3; k++) X.push(Math.log((n[c] > 4 ? S[3 * c + k] / n[c] : whole[k]) + .004)); for (let c = 0; c < 16; c++) X.push(n[c] / 36); X.push(w / 2 / f, h / 2 / f, ...whole.map(v => Math.log(v + .004)));
  const o = forward(Float32Array.from(X, (v, i) => (v - net.mu[i]) / net.sd[i])); const room = Float32Array.from(o, (v, i) => v + net.ym[i]); for (let i = 0; i < 96; i += 3) { const y = Math.log(.21 * Math.exp(room[i]) + .72 * Math.exp(room[i + 1]) + .07 * Math.exp(room[i + 2])); for (let k = 0; k < 3; k++) room[i + k] = y + LIFT + KEEP * (room[i + k] - y); }
  return {room, tone: s.tone};
}
// the main lamp hidden in those 32 directions: where it is, how strong it is over the rest, and the light without it
export function findLamp(room) {
  const E = Float32Array.from(room, Math.exp), y = OUT.map((_, i) => .21 * E[3 * i] + .72 * E[3 * i + 1] + .07 * E[3 * i + 2]); let d = [0, 0, 0]; OUT.forEach((o, i) => { const g = y[i] ** 3; for (let k = 0; k < 3; k++) d[k] += g * o[k]; }); const l = Math.hypot(...d) || 1; d = d.map(v => v / l);
  const peak = [0, 0, 0], rest = [0, 0, 0]; let p = 0, q = 0; OUT.forEach((o, i) => { const c = o[0] * d[0] + o[1] * d[1] + o[2] * d[2], g = Math.exp(14 * (c - 1)), z = c < .5 ? 1 : 0; p += g; q += z; for (let k = 0; k < 3; k++) { peak[k] += g * E[3 * i + k]; rest[k] += z * E[3 * i + k]; } });
  const over = peak.map((v, k) => Math.max(0, v / p - rest[k] / q)); return {E, dir: d, over, rest: rest.map(v => v / q), force: .143 * (.21 * over[0] + .72 * over[1] + .07 * over[2]) / Math.max(.002, (.21 * rest[0] + .72 * rest[1] + .07 * rest[2]) / q)};
}
