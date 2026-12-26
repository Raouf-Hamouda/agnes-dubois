// Rays against anything made of triangles, on the graphics chip: the ring, the hand.
import * as THREE from '../vendor/three.module.min.js';

// ---------- triangles sorted in boxes inside boxes: a ray only meets the few that lie on its way ----------
export function boxes(P) {  // P: nine numbers a triangle
  const n = P.length / 9, lo = new Float32Array(3 * n), hi = new Float32Array(3 * n), id = Uint32Array.from({length: n}, (_, i) => i), out = [], BINS = 12;
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) { const a = P[9 * i + k], b = P[9 * i + 3 + k], c = P[9 * i + 6 + k]; lo[3 * i + k] = Math.min(a, b, c); hi[3 * i + k] = Math.max(a, b, c); }
  const none = () => [1e9, 1e9, 1e9, -1e9, -1e9, -1e9], face = b => { const x = b[3] - b[0], y = b[4] - b[1], z = b[5] - b[2]; return x < 0 ? 0 : x * y + y * z + z * x; }, grow = (b, i) => { for (let k = 0; k < 3; k++) { if (lo[3 * i + k] < b[k]) b[k] = lo[3 * i + k]; if (hi[3 * i + k] > b[3 + k]) b[3 + k] = hi[3 * i + k]; } }, join = (a, b) => { for (let k = 0; k < 3; k++) { a[k] = Math.min(a[k], b[k]); a[3 + k] = Math.max(a[3 + k], b[3 + k]); } };
  (function split(s, e, deep) {
    const at = out.length, b = none(), c = none(), N = e - s; for (let i = s; i < e; i++) { const t = id[i]; grow(b, t); for (let k = 0; k < 3; k++) { const m = lo[3 * t + k] + hi[3 * t + k]; if (m < c[k]) c[k] = m; if (m > c[3 + k]) c[3 + k] = m; } }
    out.push(b[0], b[1], b[2], s, b[3], b[4], b[5], N); if (N <= 3 || deep > 22) return;
    let best = N * face(b), axis = -1, cut = 0;
    for (let k = 0; k < 3; k++) {
      const w = c[3 + k] - c[k]; if (w < 1e-9) continue; const q = BINS / w * .9999, B = Array.from({length: BINS}, none), C = new Uint32Array(BINS); for (let i = s; i < e; i++) { const t = id[i], j = (lo[3 * t + k] + hi[3 * t + k] - c[k]) * q | 0; C[j]++; grow(B[j], t); }
      const R = new Float64Array(BINS); let r = none(), m = 0; for (let j = BINS - 1; j > 0; j--) { join(r, B[j]); m += C[j]; R[j] = m * face(r); } r = none(); m = 0; for (let j = 1; j < BINS; j++) { join(r, B[j - 1]); m += C[j - 1]; const v = m * face(r) + R[j] + .7 * face(b); if (m && m < N && v < best) { best = v; axis = k; cut = j; } }
    }
    if (axis < 0) return; const q = BINS / (c[3 + axis] - c[axis]) * .9999; let i = s, j = e - 1; while (i <= j) { const t = id[i]; if (((lo[3 * t + axis] + hi[3 * t + axis] - c[axis]) * q | 0) < cut) i++; else { id[i] = id[j]; id[j--] = t; } }
    out[at + 7] = -1 - axis; split(s, i, deep + 1); out[at + 3] = out.length / 8; split(i, e, deep + 1);
  })(0, n, 0);
  return {nodes: Float32Array.from(out), order: id};
}

const WIDE = 1024, sheet4 = a => { const h = Math.max(1, Math.ceil(a.length / 4 / WIDE)), d = new Float32Array(WIDE * h * 4); d.set(a); const t = new THREE.DataTexture(d, WIDE, h, THREE.RGBAFormat, THREE.FloatType); t.needsUpdate = true; return t; };
// the corners of the triangles in the order of the boxes, and what is needed once a triangle is hit: normal, place in the maps, matter
export function solid(P, more) {
  const {nodes, order} = boxes(P), n = order.length, c = new Float32Array(12 * n), d = new Float32Array(16 * n); order.forEach((t, i) => { for (let k = 0; k < 3; k++) { for (let j = 0; j < 3; j++) c[12 * i + 4 * k + j] = P[9 * t + 3 * k + j]; more(t, k, d, 16 * i + 4 * k); } });
  return {nodes: sheet4(nodes), tris: sheet4(c), more: sheet4(d), dispose() { this.nodes.dispose(); this.tris.dispose(); this.more.dispose(); }};
}

// The same boxes walked by a ray in a drawing: meet(boxes, corners, from, way, hit, any) keeps the nearest triangle, or stops at the first one
export const MEET = `
ivec2 cell(int i) { return ivec2(i & ${WIDE - 1}, i >> 10); }
struct Hit { float t; int tri; vec2 b; };
void meet(sampler2D N, sampler2D T, vec3 o, vec3 d, inout Hit h, bool any) {
  vec3 q = 1. / (d + vec3(equal(d, vec3(0.))) * 1e-12); int stack[26], sp = 0, i = 0;
  for (int k = 0; k < 600; k++) {
    vec4 a = texelFetch(N, cell(2 * i), 0), b = texelFetch(N, cell(2 * i + 1), 0); vec3 u = (a.xyz - o) * q, v = (b.xyz - o) * q, m = min(u, v), M = max(u, v);
    if (max(max(m.x, m.y), max(m.z, 0.)) <= min(min(M.x, M.y), min(M.z, h.t))) {
      if (b.w < 0.) { int l = i + 1, r = int(a.w); bool far = d[int(-b.w) - 1] < 0.; stack[sp++] = far ? l : r; i = far ? r : l; continue; }
      for (int j = 0; j < int(b.w); j++) { int t = int(a.w) + j; vec3 p = texelFetch(T, cell(3 * t), 0).xyz, e = texelFetch(T, cell(3 * t + 1), 0).xyz - p, f = texelFetch(T, cell(3 * t + 2), 0).xyz - p, c = cross(d, f); float D = dot(e, c); if (D == 0.) continue; vec3 s = o - p; float x = dot(s, c) / D; if (x < 0. || x > 1.) continue; vec3 g = cross(s, e); float y = dot(d, g) / D; if (y < 0. || x + y > 1.) continue; float w = dot(f, g) / D; if (w > 0. && w < h.t) { h = Hit(w, t, vec2(x, y)); if (any) return; } }
    }
    if (sp == 0) return; i = stack[--sp];
  }
}
mat3 stand(vec3 n) { vec3 a = abs(n.y) < .9 ? vec3(0., 1., 0.) : vec3(1., 0., 0.), t = normalize(cross(a, n)); return mat3(t, cross(n, t), n); }
`;

// a drawing on a whole sheet
const stage = new THREE.Scene(), eye = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); quad.frustumCulled = false; stage.add(quad);
export const flat = (fragmentShader, uniforms) => new THREE.ShaderMaterial({glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, toneMapped: false, vertexShader: 'out vec2 uv_; void main() { uv_ = uv; gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader, uniforms});
export function pass(r, material, to, layer) { const was = r.getRenderTarget(); quad.material = material; r.setRenderTarget(to, layer); r.render(stage, eye); r.setRenderTarget(was); }
