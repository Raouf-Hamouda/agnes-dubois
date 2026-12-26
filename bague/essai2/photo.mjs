// The photo. The picture stops, and light is followed ray by ray through the silver, the stone, the skin and the room, a little more at every pass, until it is as clean as a real photo.
// It gives the same two sheets as the live view, the ring and what it changes in the light of the skin: the finger of the picture is never moved.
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
function solid(P, more) {
  const {nodes, order} = boxes(P), n = order.length, c = new Float32Array(12 * n), d = new Float32Array(16 * n); order.forEach((t, i) => { for (let k = 0; k < 3; k++) { for (let j = 0; j < 3; j++) c[12 * i + 4 * k + j] = P[9 * t + 3 * k + j]; more(t, k, d, 16 * i + 4 * k); } });
  return {nodes: sheet4(nodes), tris: sheet4(c), more: sheet4(d), dispose() { this.nodes.dispose(); this.tris.dispose(); this.more.dispose(); }};
}

const TRACE = `
precision highp float; precision highp int; precision highp sampler2D;
uniform sampler2D ringN, ringT, ringM, handN, handT, handM, brushed, brushedN, lapis, sky, photo, old0, old1, old2; uniform mat4 toRing, fromRing; uniform vec3 at[32], room[32], lamp, over, flesh, box; uniform vec4 look; uniform vec2 dim; uniform int pass; uniform float size, bulge;
in vec2 uv_; layout(location = 0) out vec4 out0; layout(location = 1) out vec4 out1; layout(location = 2) out vec4 out2;
#define PI 3.14159265
uvec4 S; float rnd() { S = S * 1664525u + 1013904223u; S.x += S.y * S.w; S.y += S.z * S.x; S.z += S.x * S.y; S.w += S.y * S.z; S ^= S >> 16u; S.x += S.y * S.w; S.y += S.z * S.x; S.z += S.x * S.y; S.w += S.y * S.z; return float(S.x >> 8u) / 16777216.; }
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
Hit ringHit(vec3 o, vec3 d, float far, bool any) { Hit h = Hit(far, -1, vec2(0.)); meet(ringN, ringT, (toRing * vec4(o, 1.)).xyz, (toRing * vec4(d, 0.)).xyz, h, any); return h; }
Hit handHit(vec3 o, vec3 d, float far, bool any) { Hit h = Hit(far, -1, vec2(0.)); meet(handN, handT, o, d, h, any); return h; }

vec3 open(vec3 c) { c = min(c, vec3(.985)); return mix(c, .44 + .0784 / (1. - c), step(.72, c)); }
vec3 far(vec3 d) { return textureLod(sky, vec2(atan(d.x, -d.z) / (2. * PI) + .5, acos(clamp(d.y, -1., 1.)) / PI), 0.).rgb; }  // the room without its lamp
vec3 bulb(vec3 d) { return over * 2.4 * smoothstep(.955, .982, dot(d, lamp)); }
mat3 stand(vec3 n) { vec3 a = abs(n.y) < .9 ? vec3(0., 1., 0.) : vec3(1., 0., 0.), t = normalize(cross(a, n)); return mat3(t, cross(n, t), n); }
vec3 dome(vec3 n) { float r = sqrt(rnd()), a = 2. * PI * rnd(); return normalize(stand(n) * vec3(r * cos(a), r * sin(a), sqrt(max(0., 1. - r * r)))); }
vec3 toLamp(vec3 n, out vec3 l) { float c = mix(.955, 1., rnd()), s = sqrt(1. - c * c), a = 2. * PI * rnd(); l = stand(lamp) * vec3(s * cos(a), s * sin(a), c); return bulb(l) * max(dot(n, l), 0.) * 2. * .045; }
vec3 soft(vec3 n) { vec3 s = vec3(0.); float w = 0.; for (int i = 0; i < 32; i++) { float g = max(dot(n, at[i]), 0.); s += g * room[i]; w += g; } return s / w; }
// skin met by a ray: the picture gives its colour where the camera sees it; the ring keeps some of the light away from it
vec3 fleshAt(vec3 p, Hit h, vec3 d) {
  vec4 a = texelFetch(handM, cell(4 * h.tri), 0), b = texelFetch(handM, cell(4 * h.tri + 1), 0), c = texelFetch(handM, cell(4 * h.tri + 2), 0); vec3 n = normalize(a.xyz * (1. - h.b.x - h.b.y) + b.xyz * h.b.x + c.xyz * h.b.y), E = soft(n), l; vec2 q = look.zw + look.xy * vec2(p.x, p.y) / -p.z;
  float see = smoothstep(.12, .45, dot(n, normalize(-p))) * step(max(abs(q.x - .5), abs(q.y - .5)), .5); vec3 k = mix(flesh * E, open(textureLod(photo, q, 0.).rgb), see), o = p + n * 2e-4, w = dome(n), z = toLamp(n, l), g = vec3(0.); if (ringHit(o, w, 1e3, true).tri < 0) g += far(w); if (z.x + z.y + z.z > 0. && ringHit(o, l, 1e3, true).tri < 0) g += z; return k * min(g / E, vec3(3.));
}
// one stop on the ring: where the light goes from there, and what it loses
struct Stop { vec3 p, n, g; vec2 uv; vec3 t; float m; };
Stop touch(Hit h, vec3 o, vec3 d) {
  int q = 4 * h.tri; vec4 a = texelFetch(ringM, cell(q), 0), b = texelFetch(ringM, cell(q + 1), 0), c = texelFetch(ringM, cell(q + 2), 0); float m = texelFetch(ringM, cell(q + 3), 0).x; vec3 A = texelFetch(ringT, cell(3 * h.tri), 0).xyz, e = texelFetch(ringT, cell(3 * h.tri + 1), 0).xyz - A, f = texelFetch(ringT, cell(3 * h.tri + 2), 0).xyz - A;
  vec3 w = vec3(1. - h.b.x - h.b.y, h.b); Stop s; s.g = normalize(mat3(fromRing) * cross(e, f)); s.p = o + d * h.t;
  #define UNP(v) normalize(vec3(v.xy, 1. - abs(v.x) - abs(v.y)) + vec3((v.x >= 0. ? -1. : 1.), (v.y >= 0. ? -1. : 1.), 0.) * max(-(1. - abs(v.x) - abs(v.y)), 0.))
  s.n = normalize(mat3(fromRing) * (UNP(a) * w.x + UNP(b) * w.y + UNP(c) * w.z)); vec2 ua = a.zw, ub = b.zw, uc = c.zw; s.uv = ua * w.x + ub * w.y + uc * w.z; vec2 du = ub - ua, dv = uc - ua; float D = du.x * dv.y - dv.x * du.y; s.t = mat3(fromRing) * (D == 0. ? e : (e * dv.y - f * du.y) / D); s.m = m; if (dot(s.g, s.n) < 0.) s.g = -s.g; if (dot(s.g, d) > 0.) { s.g = -s.g; s.n = -s.n; } return s;
}
vec3 facet(vec3 v, float ax, float ay) { vec3 h = normalize(vec3(ax * v.x, ay * v.y, v.z)); float l = h.x * h.x + h.y * h.y; vec3 a = l > 0. ? vec3(-h.y, h.x, 0.) / sqrt(l) : vec3(1., 0., 0.), b = cross(h, a); float r = sqrt(rnd()), f = 2. * PI * rnd(), x = r * cos(f), y = r * sin(f), s = .5 * (1. + h.z); y = mix(sqrt(max(0., 1. - x * x)), y, s); vec3 n = x * a + y * b + sqrt(max(0., 1. - x * x - y * y)) * h; return normalize(vec3(ax * n.x, ay * n.y, max(0., n.z))); }
float hide(vec3 v, float ax, float ay) { return 2. / (1. + sqrt(1. + (ax * ax * v.x * v.x + ay * ay * v.y * v.y) / max(v.z * v.z, 1e-6))); }
vec3 bounce(Stop s, vec3 d, inout vec3 o, out vec3 r, inout vec3 k, out bool matt) {  // -> light received straight from the lamp
  vec3 n = s.n, straight = vec3(0.); float ro, an = 0.; vec3 base; matt = false;
  if (s.m < .5) { vec3 t = normalize(s.t - n * dot(n, s.t)), b = cross(n, t), m = textureLod(brushedN, s.uv, 0.).xyz * 2. - 1.; n = normalize(t * m.x + b * m.y + n * m.z); ro = textureLod(brushed, s.uv, 0.).g; an = .45; base = vec3(.93, .92, .9); }
  else if (s.m < 1.5) { ro = .2; base = vec3(.97, .96, .94); } else { ro = .07; base = textureLod(lapis, s.uv, 0.).rgb; }
  if (dot(n, d) > -.02) n = normalize(n - d * (dot(n, d) + .02)); o = s.p + s.g * 2e-5; float f0 = pow(1. + dot(n, d), 5.);
  if (s.m > 1.5) { float F = .04 + .96 * f0, c = clamp(F * 2., .15, .85); if (rnd() > c) { k *= base * (1. - F) / (1. - c); vec3 l, z = toLamp(n, l); if (z.x + z.y + z.z > 0. && ringHit(o, l, 1e3, true).tri < 0 && handHit(o, l, 1e3, true).tri < 0) straight = k * z; r = dome(n); matt = true; return straight; } k *= F / c; base = vec3(1.); }
  float a = max(ro * ro, .002), ax = mix(a, 1., an * an), ay = a; vec3 y = normalize(s.t - n * dot(n, s.t)), x = cross(n, y); mat3 M = mat3(x, y, n); vec3 v = -d * M, h = facet(v, ax, ay), l = reflect(-v, h); if (l.z <= 0.) { k = vec3(0.); r = n; return straight; }
  if (s.m < 1.5) k *= base + (1. - base) * pow(1. - max(dot(v, h), 0.), 5.); k *= hide(l, ax, ay); r = normalize(M * l); return straight;
}
// everything a ray brings back: up to six stops in the jewel, then the skin or the room
vec3 follow(vec3 o, vec3 d, Hit h) {  // h: the point of the ring where it starts
  vec3 L = vec3(0.), k = vec3(1.), r; bool matt = false;
  for (int i = 0; i < 6; i++) {
    if (i > 0) { h = ringHit(o, d, 1e3, false); Hit g = handHit(o, d, h.t, false); if (g.tri >= 0) return L + k * fleshAt(o + d * g.t, g, d); if (h.tri < 0) return L + k * (far(d) + (matt ? vec3(0.) : bulb(d))); }
    Stop s = touch(h, o, d); L += bounce(s, d, o, r, k, matt); d = r; if (k.x + k.y + k.z < .01 || dot(r, s.g) <= 0.) return L;
  }
  return L + k * soft(d) * .5;
}
void main() {
  S = uvec4(uvec2(gl_FragCoord.xy), uint(pass), 7u); rnd(); rnd(); vec2 q = (gl_FragCoord.xy - .5 + vec2(rnd(), rnd())) / size; q.y = 1. - q.y; vec2 p = box.xy + q * box.z; vec3 d = normalize(vec3((p.x / dim.x - look.z) / look.x, -(p.y / dim.y - (1. - look.w)) / look.y, -1.));
  vec4 a = vec4(0.); vec3 num = vec3(0.), den = vec3(0.); Hit r = ringHit(vec3(0.), d, 1e3, false), h = handHit(vec3(0.), d, r.t, false); float on = h.tri >= 0 || r.tri >= 0 && handHit(vec3(0.), d, 1e3, true).tri >= 0 ? 1. : 0.;  // is there skin here, seen or under the ring
  if (h.tri >= 0) {
    vec3 A = texelFetch(handM, cell(4 * h.tri), 0).xyz, B = texelFetch(handM, cell(4 * h.tri + 1), 0).xyz, C = texelFetch(handM, cell(4 * h.tri + 2), 0).xyz, n = normalize(A * (1. - h.b.x - h.b.y) + B * h.b.x + C * h.b.y); if (dot(n, d) > 0.) n = -n; vec3 o = d * h.t + n * 2e-4, w = dome(n), l, z;
    // pressed under the band, the skin swells beside it: only its shading says so
    vec3 c = (toRing * vec4(d * h.t, 1.)).xyz; float R = length(c.xz), g = max(abs(c.y) - .00076, 0.), off = max(max(R - .0101, .00665 - R), 0.), near = bulge * exp(-off * off / 1e-6); vec3 P = normalize(n + normalize(mat3(fromRing) * vec3(0., 1., 0.)) * sign(c.y) * .34 * cos(clamp(g / .0024, 0., 1.) * PI) * near * step(g, .0024));
    float tilt = max(dot(P, w), 0.) / max(dot(n, w), .05); if (handHit(o, w, .2, true).tri < 0) { vec3 e = far(w); den += e; Hit x = ringHit(o, w, 1e3, false); num += min(tilt, 2.) * (x.tri < 0 ? e : follow(o, w, x)); }
    z = toLamp(n, l); if (z != vec3(0.) && handHit(o, l, .2, true).tri < 0) { den += z; if (ringHit(o, l, 1e3, true).tri < 0) num += z * min(max(dot(P, l), 0.) / max(dot(n, l), .05), 2.); }
  } else if (r.tri >= 0) a = vec4(min(follow(vec3(0.), d, r), vec3(6.)), 1.);
  if (!(dot(a, vec4(1.)) < 1e4)) a = vec4(0., 0., 0., 1.); if (!(dot(num, vec3(1.)) < 1e4)) { num = den = vec3(0.); }
  float k = 1. / float(pass + 1); ivec2 c = ivec2(gl_FragCoord.xy); out0 = mix(texelFetch(old0, c, 0), a, k); out1 = mix(texelFetch(old1, c, 0), vec4(num, on), k); out2 = mix(texelFetch(old2, c, 0), vec4(den, 1.), k);
}`;
// what the skin gives back: light spreads in it before it comes out, red the furthest
const SPREAD = `precision highp float; uniform sampler2D num, den; uniform float reach; in vec2 uv_; layout(location = 0) out vec4 o;
void main() { vec3 a = vec3(0.), b = vec3(0.); for (int i = 0; i < 24; i++) { float r = sqrt((float(i) + .5) / 24.) * 2.2, t = float(i) * 2.39996; vec2 p = uv_ + vec2(cos(t), sin(t)) * r * reach; vec4 n = texture(num, p), d = texture(den, p); vec3 w = exp(-r * r / vec3(1.2, .36, .16)); a += n.rgb * w; b += d.rgb * w; } vec3 k = mix(vec3(1.), a / max(b, vec3(1e-4)), step(1e-3, b)); o = vec4(mix(vec3(1.), clamp(k, .05, 1.6), texture(num, uv_).a), 1.); }`;  // nothing beside the skin

const FULL = 'out vec2 uv_; void main() { uv_ = uv; gl_Position = vec4(position.xy, 0., 1.); }', oct = (x, y, z) => { const s = Math.abs(x) + Math.abs(y) + Math.abs(z) || 1; x /= s; y /= s; if (z < 0) return [(1 - Math.abs(y)) * (x >= 0 ? 1 : -1), (1 - Math.abs(x)) * (y >= 0 ? 1 : -1)]; return [x, y]; };
export class Photo {
  // ring: the jewel as loaded; sky: the drawing of the room in the live view
  constructor(renderer, ring, sky) {
    this.r = renderer; const P = [], G = [], M = {'argent brosse': 0, 'argent poli': 1, lapis: 2}, maps = {};
    ring.traverse(o => { if (!o.isMesh) return; const g = o.geometry, i = g.index, p = g.attributes.position, n = g.attributes.normal, u = g.attributes.uv, m = M[o.material.name]; if (m === 0) { maps.brushed = o.material.roughnessMap; maps.brushedN = o.material.normalMap; } if (m === 2) maps.lapis = o.material.map; for (let k = 0; k < i.count; k++) { const v = i.getX(k); P.push(p.getX(v), p.getY(v), p.getZ(v)); G.push([...oct(n.getX(v), n.getY(v), n.getZ(v)), u ? u.getX(v) : 0, u ? u.getY(v) : 0, m]); } });
    this.jewel = solid(Float32Array.from(P), (t, k, d, at) => { const g = G[3 * t + k]; d.set(g.slice(0, 4), at); if (k === 0) d[at - at % 16 + 12] = g[4]; });
    this.scene = new THREE.Scene(); this.eye = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); this.quad.frustumCulled = false; this.scene.add(this.quad);
    const v = value => ({value});
    this.trace = this.flat(TRACE, {ringN: v(this.jewel.nodes), ringT: v(this.jewel.tris), ringM: v(this.jewel.more), handN: v(null), handT: v(null), handM: v(null), brushed: v(maps.brushed), brushedN: v(maps.brushedN), lapis: v(maps.lapis), sky: v(null), photo: v(null), old0: v(null), old1: v(null), old2: v(null), toRing: v(new THREE.Matrix4()), fromRing: v(new THREE.Matrix4()), at: sky.uniforms.at, room: sky.uniforms.room, lamp: sky.uniforms.lamp, over: sky.uniforms.over, flesh: v(new THREE.Vector3()), box: v(new THREE.Vector3()), look: v(new THREE.Vector4()), dim: v(new THREE.Vector2()), pass: v(0), size: v(1), bulge: v(1)});
    this.spread = this.flat(SPREAD, {num: v(null), den: v(null), reach: v(.001)});
    const code = sky.fragmentShader.replace('varying vec3 d;', 'varying vec2 w_;').replace('normalize(d)', 'vec3(sin((w_.x - .5) * 6.2831853) * sin(w_.y * 3.14159265), cos(w_.y * 3.14159265), -cos((w_.x - .5) * 6.2831853) * sin(w_.y * 3.14159265))').replace(/s \+= over \* 2\.4[^;]*;/, ''); if (code.includes('2.4 *')) throw new Error('photo');
    this.paper = new THREE.ShaderMaterial({uniforms: sky.uniforms, depthTest: false, depthWrite: false, toneMapped: false, vertexShader: 'varying vec2 w_; void main() { w_ = uv; gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: code});
    this.far = new THREE.WebGLRenderTarget(512, 256, {type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping}); this.veil = null; this.pages = [];
  }
  flat(fragmentShader, uniforms) { return new THREE.ShaderMaterial({glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, toneMapped: false, vertexShader: FULL, fragmentShader, uniforms}); }
  draw(m, to) { const r = this.r, was = r.getRenderTarget(); this.quad.material = m; r.setRenderTarget(to); r.render(this.scene, this.eye); r.setRenderTarget(was); }
  // everything the photo needs of the present picture. size: points of the square that holds the ring
  start({hand, F, ring, picture, flesh, box, W, H, size}) {
    const u = this.trace.uniforms, {pos, nor, tri} = hand, O = [ring.matrix.elements[12], ring.matrix.elements[13], ring.matrix.elements[14]], P = [], T = [];
    for (let t = 0; t < tri.length; t += 3) { const a = tri[t]; if (Math.hypot(pos[3 * a] - O[0], pos[3 * a + 1] + O[1], pos[3 * a + 2] + O[2]) > .075) continue; T.push(t); for (let k = 0; k < 3; k++) { const i = 3 * tri[t + k]; P.push(pos[i], -pos[i + 1], -pos[i + 2]); } }
    this.body?.dispose(); this.body = solid(Float32Array.from(P), (t, k, d, at) => { const i = 3 * tri[T[t] + k]; d[at] = nor[i]; d[at + 1] = -nor[i + 1]; d[at + 2] = -nor[i + 2]; }); u.handN.value = this.body.nodes; u.handT.value = this.body.tris; u.handM.value = this.body.more;
    u.fromRing.value.copy(ring.matrix); u.toRing.value.copy(ring.matrix).invert(); u.photo.value = picture; u.flesh.value.copy(flesh); u.box.value.copy(box); u.dim.value.set(W, H); u.look.value.set(F.K.f / W, F.K.f / H, .5, .5); u.size.value = size; u.sky.value = this.far.texture; this.draw(this.paper, this.far);
    if (this.pages[0]?.width !== size) { this.pages.forEach(p => p.dispose()); const type = this.r.extensions.has('EXT_color_buffer_float') ? THREE.FloatType : THREE.HalfFloatType; this.pages = [0, 1].map(() => new THREE.WebGLRenderTarget(size, size, {count: 3, type, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false})); this.sheet?.dispose(); this.veil?.dispose(); const o = {type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, depthBuffer: false}; this.sheet = new THREE.WebGLRenderTarget(size, size, {...o, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter}); this.veil = new THREE.WebGLRenderTarget(size, size, o); }
    this.n = 0; this.level = 0; this.reach = .00055 * F.K.f / F.C[2] / box.z;  // how far light goes in the skin, about half a millimetre
  }
  pass() { const [a, b] = this.n & 1 ? [this.pages[0], this.pages[1]] : [this.pages[1], this.pages[0]], u = this.trace.uniforms; u.old0.value = a.textures[0]; u.old1.value = a.textures[1]; u.old2.value = a.textures[2]; u.pass.value = this.n++; this.draw(this.trace, b); this.last = b; }
  // how bright the ring is, on the whole
  mean(t) {
    this.one ??= new THREE.WebGLRenderTarget(1, 1, {type: THREE.FloatType, depthBuffer: false}); this.top ??= this.flat('precision highp float; uniform sampler2D t; in vec2 uv_; layout(location = 0) out vec4 o; void main() { o = textureLod(t, vec2(.5), 12.); }', {t: {value: null}});
    this.top.uniforms.t.value = t; this.draw(this.top, this.one); const p = new Float32Array(4); this.r.readRenderTargetPixels(this.one, 0, 0, 1, 1, p); return (.21 * p[0] + .72 * p[1] + .07 * p[2]) / Math.max(p[3], 1e-6);
  }
  // the two sheets for the lens. live: the ring of the live view, whose brightness the photo keeps
  finish(live) {
    this.copy ??= this.flat('precision highp float; uniform sampler2D t; uniform float gain; in vec2 uv_; layout(location = 0) out vec4 o; void main() { o = texelFetch(t, ivec2(gl_FragCoord.xy), 0); o.rgb *= gain; }', {t: {value: null}, gain: {value: 1}});
    const c = this.copy.uniforms, s = this.spread.uniforms; c.t.value = this.last.textures[0]; if (!this.level) { c.gain.value = 1; this.draw(this.copy, this.sheet); this.level = Math.max(.8, Math.min(1.35, this.mean(live) / this.mean(this.sheet.texture) || 1)); } c.gain.value = this.level; this.draw(this.copy, this.sheet);
    s.num.value = this.last.textures[1]; s.den.value = this.last.textures[2]; s.reach.value = this.reach; this.draw(this.spread, this.veil); return {ring: this.sheet.texture, veil: this.veil.texture};
  }
}
