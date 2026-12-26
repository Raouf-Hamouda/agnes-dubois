// The photo. The picture stops, and light is followed ray by ray through the metal, the stones, the skin and the room, a little more at every pass, until it is as clean as a real photo.
// It gives the same two sheets as the live view, the ring and what it changes in the light of the skin: the finger of the picture is never moved.
import * as THREE from '../vendor/three.module.min.js';
import {solid, MEET, flat, pass} from './rayons.mjs';
import {STUFF, PRESS} from './bijou.mjs';
import {ROOM, SPREAD} from './ombre.mjs';

const TRACE = stops => `
precision highp float; precision highp int; precision highp sampler2D;
uniform sampler2D ringN, ringT, ringM, handN, handT, handM, photo, old0, old1, old2; uniform mat4 toRing, fromRing; uniform vec3 at[32], room[32], flesh, box; uniform vec4 look; uniform vec2 dim; uniform int turn; uniform float size, unit;
in vec2 uv_; layout(location = 0) out vec4 out0; layout(location = 1) out vec4 out1; layout(location = 2) out vec4 out2;
#define PI 3.14159265
uvec4 S; float rnd() { S = S * 1664525u + 1013904223u; S.x += S.y * S.w; S.y += S.z * S.x; S.z += S.x * S.y; S.w += S.y * S.z; S ^= S >> 16u; S.x += S.y * S.w; S.y += S.z * S.x; S.z += S.x * S.y; S.w += S.y * S.z; return float(S.x >> 8u) / 16777216.; }
${MEET}${ROOM}${STUFF}${PRESS}
Hit ringHit(vec3 o, vec3 d, float far, bool any) { Hit h = Hit(far, -1, vec2(0.)); meet(ringN, ringT, (toRing * vec4(o, 1.)).xyz, (toRing * vec4(d, 0.)).xyz, h, any); return h; }
Hit handHit(vec3 o, vec3 d, float far, bool any) { Hit h = Hit(far, -1, vec2(0.)); meet(handN, handT, o, d, h, any); return h; }

vec3 open(vec3 c) { c = min(c, vec3(.985)); return mix(c, .44 + .0784 / (1. - c), step(.72, c)); }
vec3 dome(vec3 n) { float r = sqrt(rnd()), a = 2. * PI * rnd(); return normalize(stand(n) * vec3(r * cos(a), r * sin(a), sqrt(max(0., 1. - r * r)))); }
vec3 toLamp(vec3 n, out vec3 l) { float c = mix(.955, 1., rnd()), s = sqrt(1. - c * c), a = 2. * PI * rnd(); l = stand(lamp) * vec3(s * cos(a), s * sin(a), c); return bulb(l) * max(dot(n, l), 0.) * 2. * .045; }
vec3 soft(vec3 n) { vec3 s = vec3(0.); float w = 0.; for (int i = 0; i < 32; i++) { float g = max(dot(n, at[i]), 0.); s += g * room[i]; w += g; } return s / w; }
// skin met by a ray: the picture gives its colour where the camera sees it; the ring keeps some of the light away from it
vec3 fleshAt(vec3 p, Hit h, vec3 d) {
  vec4 a = texelFetch(handM, cell(4 * h.tri), 0), b = texelFetch(handM, cell(4 * h.tri + 1), 0), c = texelFetch(handM, cell(4 * h.tri + 2), 0); vec3 n = normalize(a.xyz * (1. - h.b.x - h.b.y) + b.xyz * h.b.x + c.xyz * h.b.y), E = soft(n), l; vec2 q = look.zw + look.xy * vec2(p.x, p.y) / -p.z;
  float see = smoothstep(.12, .45, dot(n, normalize(-p))) * step(max(abs(q.x - .5), abs(q.y - .5)), .5); vec3 k = mix(flesh * E, open(textureLod(photo, q, 0.).rgb), see), o = p + n * 2e-4, w = dome(n), z = toLamp(n, l), g = vec3(0.); if (ringHit(o, w, 1e3, true).tri < 0) g += roomAt(w, 0.); if (z.x + z.y + z.z > 0. && ringHit(o, l, 1e3, true).tri < 0) g += z; return k * min(g / E, vec3(3.));
}
// one stop on the ring: where the light goes from there, and what it loses. out_: it was inside the part and comes to its wall
struct Stop { vec3 p, n, g; vec2 uv; vec3 t; int m; bool out_; };
Stop touch(Hit h, vec3 o, vec3 d) {
  int q = 4 * h.tri; vec4 a = texelFetch(ringM, cell(q), 0), b = texelFetch(ringM, cell(q + 1), 0), c = texelFetch(ringM, cell(q + 2), 0); vec3 A = texelFetch(ringT, cell(3 * h.tri), 0).xyz, e = texelFetch(ringT, cell(3 * h.tri + 1), 0).xyz - A, f = texelFetch(ringT, cell(3 * h.tri + 2), 0).xyz - A;
  vec3 w = vec3(1. - h.b.x - h.b.y, h.b); Stop s; s.m = int(texelFetch(ringM, cell(q + 3), 0).x); s.g = normalize(mat3(fromRing) * cross(e, f)); s.p = o + d * h.t; s.out_ = dot(s.g, d) > 0.;
  #define UNP(v) normalize(vec3(v.xy, 1. - abs(v.x) - abs(v.y)) + vec3((v.x >= 0. ? -1. : 1.), (v.y >= 0. ? -1. : 1.), 0.) * max(-(1. - abs(v.x) - abs(v.y)), 0.))
  s.n = normalize(mat3(fromRing) * (UNP(a) * w.x + UNP(b) * w.y + UNP(c) * w.z)); vec2 ua = a.zw, ub = b.zw, uc = c.zw; s.uv = ua * w.x + ub * w.y + uc * w.z; vec2 du = ub - ua, dv = uc - ua; float D = du.x * dv.y - dv.x * du.y; s.t = mat3(fromRing) * (D == 0. ? e : (e * dv.y - f * du.y) / D); if (dot(s.g, s.n) < 0.) s.n = -s.n; if (s.out_) { s.g = -s.g; s.n = -s.n; } return s;
}
vec3 facet(vec3 v, float ax, float ay) { vec3 h = normalize(vec3(ax * v.x, ay * v.y, v.z)); float l = h.x * h.x + h.y * h.y; vec3 a = l > 0. ? vec3(-h.y, h.x, 0.) / sqrt(l) : vec3(1., 0., 0.), b = cross(h, a); float r = sqrt(rnd()), f = 2. * PI * rnd(), x = r * cos(f), y = r * sin(f), s = .5 * (1. + h.z); y = mix(sqrt(max(0., 1. - x * x)), y, s); vec3 n = x * a + y * b + sqrt(max(0., 1. - x * x - y * y)) * h; return normalize(vec3(ax * n.x, ay * n.y, max(0., n.z))); }
float hide(vec3 v, float ax, float ay) { return 2. / (1. + sqrt(1. + (ax * ax * v.x * v.x + ay * ay * v.y * v.y) / max(v.z * v.z, 1e-6))); }
// what happens there -> light received straight from the lamp. hue: the one colour this ray keeps once a stone has split it
vec3 bounce(Stop s, vec3 d, float way, inout vec3 o, out vec3 r, inout vec3 k, out bool matt, inout int hue) {
  Matter M = matterAt(s.m, s.uv); vec3 n = s.n, straight = vec3(0.), base = M.base; float ro = M.rough; matt = false; if (M.relief.z < .9999) { vec3 t = normalize(s.t - n * dot(n, s.t)), b = cross(n, t); n = normalize(t * M.relief.x + b * M.relief.y + n * M.relief.z); }
  if (M.kind == 2) {  // a clear stone: at each wall the light is turned back or goes through
    float N = M.ior; if (M.spread > 0.) { if (hue < 0) { hue = min(int(rnd() * 3.), 2); k *= 3. * vec3(hue == 0, hue == 1, hue == 2); } N += (N - 1.) * .025 * M.spread * float(hue - 1); } if (s.out_) k *= exp(-M.tint * way / unit); else k *= base;
    float e = s.out_ ? N : 1. / N, c = clamp(-dot(n, d), 0., 1.), q = 1. - e * e * (1. - c * c), F = 1.; if (q > 0.) { q = sqrt(q); float x = (e * c - q) / (e * c + q), y = (c - e * q) / (c + e * q); F = .5 * (x * x + y * y); } if (rnd() < F) { r = reflect(d, n); o = s.p + s.g * 2e-5; } else { r = normalize(e * d + (e * c - q) * n); o = s.p - s.g * 2e-5; } return straight;
  }
  if (dot(n, d) > -.02) n = normalize(n - d * (dot(n, d) + .02)); o = s.p + s.g * 2e-5; float f0 = pow(1. + dot(n, d), 5.);
  if (M.kind == 1) { float f = (M.ior - 1.) / (M.ior + 1.), F = f * f + (1. - f * f) * f0, c = clamp(F * 2., .15, .85); if (rnd() > c) { k *= base * (1. - F) / (1. - c); vec3 l, z = toLamp(n, l); if (z.x + z.y + z.z > 0. && ringHit(o, l, 1e3, true).tri < 0 && handHit(o, l, 1e3, true).tri < 0) straight = k * z; r = dome(n); matt = true; return straight; } k *= F / c; }
  float a = max(ro * ro, .002), ax = mix(a, 1., M.brushed * M.brushed), ay = a; vec3 y = normalize(s.t - n * dot(n, s.t)), x = cross(n, y); mat3 B = mat3(x, y, n); vec3 v = -d * B, h = facet(v, ax, ay), l = reflect(-v, h); if (l.z <= 0.) { k = vec3(0.); r = n; return straight; }
  if (M.kind == 0) k *= base + (1. - base) * pow(1. - max(dot(v, h), 0.), 5.); k *= hide(l, ax, ay); r = normalize(B * l); return straight;
}
// everything a ray brings back: some stops in the jewel, then the skin or the room
vec3 follow(vec3 o, vec3 d, Hit h) {  // h: the point of the ring where it starts
  vec3 L = vec3(0.), k = vec3(1.), r; bool matt = false; int hue = -1;
  for (int i = 0; i < ${stops}; i++) {
    if (i > 0) { h = ringHit(o, d, 1e3, false); Hit g = handHit(o, d, h.t, false); if (g.tri >= 0) return L + k * fleshAt(o + d * g.t, g, d); if (h.tri < 0) return L + k * (roomAt(d, 0.) + (matt ? vec3(0.) : bulb(d))); }
    Stop s = touch(h, o, d); bool clear = int(texelFetch(stuff, ivec2(0, s.m), 0).w) == 2; L += bounce(s, d, h.t, o, r, k, matt, hue); d = r; if (k.x + k.y + k.z < .01 || !clear && dot(r, s.g) <= 0.) return L;
  }
  return L + k * soft(d) * .5;
}
void main() {
  S = uvec4(uvec2(gl_FragCoord.xy), uint(turn), 7u); rnd(); rnd(); vec2 q = (gl_FragCoord.xy - .5 + vec2(rnd(), rnd())) / size; q.y = 1. - q.y; vec2 p = box.xy + q * box.z; vec3 d = normalize(vec3((p.x / dim.x - look.z) / look.x, -(p.y / dim.y - (1. - look.w)) / look.y, -1.));
  vec4 a = vec4(0.); vec3 num = vec3(0.), den = vec3(0.); Hit r = ringHit(vec3(0.), d, 1e3, false), h = handHit(vec3(0.), d, r.t, false); float on = h.tri >= 0 || r.tri >= 0 && handHit(vec3(0.), d, 1e3, true).tri >= 0 ? 1. : 0.;  // is there skin here, seen or under the ring
  if (h.tri >= 0) {
    vec3 A = texelFetch(handM, cell(4 * h.tri), 0).xyz, B = texelFetch(handM, cell(4 * h.tri + 1), 0).xyz, C = texelFetch(handM, cell(4 * h.tri + 2), 0).xyz, n = normalize(A * (1. - h.b.x - h.b.y) + B * h.b.x + C * h.b.y); if (dot(n, d) > 0.) n = -n; vec3 o = d * h.t + n * 2e-4, w = dome(n), l, z;
    vec3 P = normalize(mat3(fromRing) * press((toRing * vec4(d * h.t, 1.)).xyz, normalize(mat3(toRing) * n)));
    float tilt = max(dot(P, w), 0.) / max(dot(n, w), .05); if (handHit(o, w, .2, true).tri < 0) { vec3 e = roomAt(w, 0.); den += e; Hit x = ringHit(o, w, 1e3, false); num += min(tilt, 2.) * (x.tri < 0 ? e : follow(o, w, x)); }
    z = toLamp(n, l); if (z != vec3(0.) && handHit(o, l, .2, true).tri < 0) { den += z; if (ringHit(o, l, 1e3, true).tri < 0) num += z * min(max(dot(P, l), 0.) / max(dot(n, l), .05), 2.); }
  } else if (r.tri >= 0) a = vec4(min(follow(vec3(0.), d, r), vec3(6.)), 1.);
  if (!(dot(a, vec4(1.)) < 1e4)) a = vec4(0., 0., 0., 1.); if (!(dot(num, vec3(1.)) < 1e4)) { num = den = vec3(0.); }
  float k = 1. / float(turn + 1); ivec2 c = ivec2(gl_FragCoord.xy); out0 = mix(texelFetch(old0, c, 0), a, k); out1 = mix(texelFetch(old1, c, 0), vec4(num, on), k); out2 = mix(texelFetch(old2, c, 0), vec4(den, 1.), k);
}`;

export class Photo {
  // jewel: the ring as measured; sky, far, flesh: the light of the room as the page knows it
  constructor(renderer, jewel, {sky, far, flesh}) {
    this.r = renderer; const v = value => ({value}), u = sky.uniforms;
    this.trace = flat(TRACE(jewel.clear ? 18 : 6), {ringN: v(jewel.body.nodes), ringT: v(jewel.body.tris), ringM: v(jewel.body.more), stuff: v(jewel.stuff), maps: v(jewel.maps), edge: v(jewel.edge), bulge: v(1), handN: v(null), handT: v(null), handM: v(null), far: v(far), photo: v(null), old0: v(null), old1: v(null), old2: v(null), toRing: v(new THREE.Matrix4()), fromRing: v(new THREE.Matrix4()), at: u.at, room: u.room, lamp: u.lamp, over: u.over, flesh, box: v(new THREE.Vector3()), look: v(new THREE.Vector4()), dim: v(new THREE.Vector2()), turn: v(0), size: v(1), unit: v(1)});
    this.spread = flat(SPREAD, {num: v(null), den: v(null), mask: v(null), reach: v(.001), shift: v(0)}); this.veil = null; this.pages = [];
  }
  // everything the photo needs of the present picture. size: points of the square that holds the ring
  start({hand, F, matrix, picture, box, W, H, size}) {
    const u = this.trace.uniforms, {pos, nor, tri} = hand, O = [matrix.elements[12], matrix.elements[13], matrix.elements[14]], P = [], T = [];
    for (let t = 0; t < tri.length; t += 3) { const a = tri[t]; if (Math.hypot(pos[3 * a] - O[0], pos[3 * a + 1] + O[1], pos[3 * a + 2] + O[2]) > .075) continue; T.push(t); for (let k = 0; k < 3; k++) { const i = 3 * tri[t + k]; P.push(pos[i], -pos[i + 1], -pos[i + 2]); } }
    this.body?.dispose(); this.body = solid(Float32Array.from(P), (t, k, d, at) => { const i = 3 * tri[T[t] + k]; d[at] = nor[i]; d[at + 1] = -nor[i + 1]; d[at + 2] = -nor[i + 2]; }); u.handN.value = this.body.nodes; u.handT.value = this.body.tris; u.handM.value = this.body.more;
    u.fromRing.value.copy(matrix); u.toRing.value.copy(matrix).invert(); u.unit.value = matrix.getMaxScaleOnAxis(); u.photo.value = picture; u.box.value.copy(box); u.dim.value.set(W, H); u.look.value.set(F.K.f / W, F.K.f / H, .5, .5); u.size.value = size;
    if (this.pages[0]?.width !== size) { this.pages.forEach(p => p.dispose()); const type = this.r.extensions.has('EXT_color_buffer_float') ? THREE.FloatType : THREE.HalfFloatType; this.pages = [0, 1].map(() => new THREE.WebGLRenderTarget(size, size, {count: 3, type, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false})); this.sheet?.dispose(); this.veil?.dispose(); const o = {type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, depthBuffer: false}; this.sheet = new THREE.WebGLRenderTarget(size, size, {...o, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter}); this.veil = new THREE.WebGLRenderTarget(size, size, o); }
    this.n = 0; this.level = 0; this.reach = .00055 * F.K.f / F.C[2] / box.z;  // how far light goes in the skin, about half a millimetre
  }
  pass() { const [a, b] = this.n & 1 ? [this.pages[0], this.pages[1]] : [this.pages[1], this.pages[0]], u = this.trace.uniforms; u.old0.value = a.textures[0]; u.old1.value = a.textures[1]; u.old2.value = a.textures[2]; u.turn.value = this.n++; pass(this.r, this.trace, b); this.last = b; }
  // how bright the ring is, on the whole
  mean(t) {
    this.one ??= new THREE.WebGLRenderTarget(1, 1, {type: THREE.FloatType, depthBuffer: false}); this.top ??= flat('precision highp float; uniform sampler2D t; in vec2 uv_; layout(location = 0) out vec4 o; void main() { o = textureLod(t, vec2(.5), 12.); }', {t: {value: null}});
    this.top.uniforms.t.value = t; pass(this.r, this.top, this.one); const p = new Float32Array(4); this.r.readRenderTargetPixels(this.one, 0, 0, 1, 1, p); return (.21 * p[0] + .72 * p[1] + .07 * p[2]) / Math.max(p[3], 1e-6);
  }
  // the two sheets for the lens. live: the ring of the live view, whose brightness the photo keeps
  finish(live) {
    this.copy ??= flat('precision highp float; uniform sampler2D t; uniform float gain; in vec2 uv_; layout(location = 0) out vec4 o; void main() { o = texelFetch(t, ivec2(gl_FragCoord.xy), 0); o.rgb *= gain; }', {t: {value: null}, gain: {value: 1}});
    const c = this.copy.uniforms, s = this.spread.uniforms; c.t.value = this.last.textures[0]; if (!this.level) { c.gain.value = 1; pass(this.r, this.copy, this.sheet); this.level = Math.max(.8, Math.min(1.35, this.mean(live) / this.mean(this.sheet.texture) || 1)); } c.gain.value = this.level; pass(this.r, this.copy, this.sheet);
    s.num.value = s.mask.value = this.last.textures[1]; s.den.value = this.last.textures[2]; s.reach.value = this.reach; pass(this.r, this.spread, this.veil); return {ring: this.sheet.texture, veil: this.veil.texture};
  }
}
