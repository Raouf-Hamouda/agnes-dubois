// Any ring. Its 3D file is measured once: the hole, where the metal touches the skin all the way round, how far it reaches, what each part is made of.
// Nothing here knows a particular jewel. Axes of the file: x across the finger, y along it, z towards the back of the hand; metres.
import * as THREE from '../vendor/three.module.min.js';
import {GLTFLoader} from '../vendor/GLTFLoader.js';
import {MeshoptDecoder} from '../../js/meshopt.js';
import {solid, flat, pass} from './rayons.mjs';

export const EDGE = 48, KIND = {metal: 0, plain: 1, clear: 2};
const TURN = 2 * Math.PI, mid = v => v.sort((a, b) => a - b)[v.length >> 1];
export const loadJewel = async src => new Jewel((await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(src)).scene);

export class Jewel {
  constructor(ring) {
    this.ring = ring; this.matters = []; const P = [], N = [], U = [], M = [], T = [], home = new THREE.Matrix4(), at = new THREE.Matrix4(), turn = new THREE.Matrix3(), v = new THREE.Vector3(), all = []; ring.updateMatrixWorld(true); home.copy(ring.matrixWorld).invert();
    ring.traverse(o => {
      if (!o.isMesh) return; const g = o.geometry, I = g.index, p = g.attributes.position, u = g.attributes.uv, m = o.material; if (!g.attributes.normal) g.computeVertexNormals(); const n = g.attributes.normal; let k = all.indexOf(m); if (k < 0) { k = all.push(m) - 1; this.matters.push(matter(m)); }
      at.multiplyMatrices(home, o.matrixWorld); turn.getNormalMatrix(at); const count = I ? I.count : p.count;
      for (let i = 0; i < count; i++) { const j = I ? I.getX(i) : i; v.fromBufferAttribute(p, j).applyMatrix4(at); P.push(v.x, v.y, v.z); v.fromBufferAttribute(n, j).applyMatrix3(turn).normalize(); N.push(v.x, v.y, v.z); U.push(u ? u.getX(j) : 0, u ? u.getY(j) : 0); if (i % 3 === 0) M.push(k); }
    });
    this.P = Float32Array.from(P); this.count = M.length; this.measure(M);
    const oct = (x, y, z) => { const s = Math.abs(x) + Math.abs(y) + Math.abs(z) || 1; x /= s; y /= s; return z < 0 ? [(1 - Math.abs(y)) * (x >= 0 ? 1 : -1), (1 - Math.abs(x)) * (y >= 0 ? 1 : -1)] : [x, y]; }, more = (t, k, d, i) => { const j = 3 * t + k; d.set(oct(N[3 * j], N[3 * j + 1], N[3 * j + 2]), i); d[i + 2] = U[2 * j]; d[i + 3] = U[2 * j + 1]; if (k === 0) d[i + 12] = M[t]; };
    this.body = solid(this.P, more); this.clear = this.matters.some(m => m.kind === KIND.clear);
  }
  // Round the finger, one place every few degrees: how near the metal comes, how thick it is there, where it begins and ends along the finger
  measure(M) {
    const {P} = this, R = i => Math.hypot(P[3 * i], P[3 * i + 2]); let hole = 9, reach = 0; for (let i = 0; i < P.length / 3; i++) { hole = Math.min(hole, R(i)); reach = Math.max(reach, Math.hypot(P[3 * i], P[3 * i + 1], P[3 * i + 2])); }
    const near = Array(180).fill(9), spot = Array(180), pts = []; // points spread over the triangles close to the finger
    for (let t = 0; t < M.length; t++) {
      if (this.matters[M[t]].kind !== KIND.metal && this.matters.some(m => m.kind === KIND.metal)) continue; const a = 9 * t, q = [0, 3, 6].map(k => [P[a + k], P[a + k + 1], P[a + k + 2]]); if (Math.min(...q.map(p => Math.hypot(p[0], p[2]))) > hole + .006) continue;
      const l = Math.max(...[0, 1, 2].map(i => Math.hypot(...q[i].map((c, k) => c - q[(i + 1) % 3][k])))), n = Math.max(1, Math.min(14, Math.ceil(l / .0003)));
      for (let i = 0; i <= n; i++) for (let j = 0; j <= n - i; j++) { const u = i / n, w = j / n, p = [0, 1, 2].map(k => q[0][k] * (1 - u - w) + q[1][k] * u + q[2][k] * w), r = Math.hypot(p[0], p[2]), k = Math.floor((Math.atan2(p[0], p[2]) / TURN + .5) * 180) % 180; pts.push([p[1], r, k]); if (r < near[k]) { near[k] = r; spot[k] = [p[0], p[2]]; } }
    }
    this.hole = mid(near.filter(r => r < 9)); this.bore = spot.filter((s, k) => s && near[k] < this.hole + .003);
    const E = Array.from({length: EDGE}, () => [9, -9, 9, 0]); for (const [y, r, k] of pts) { const e = E[Math.floor(k / 180 * EDGE)], b = near[k]; if (b > this.hole + .003) continue; if (r < b + .0007) { e[0] = Math.min(e[0], y); e[1] = Math.max(e[1], y); } e[2] = Math.min(e[2], b); if (r < b + .0028) e[3] = Math.max(e[3], r); }
    this.edge = E.map(e => e[0] > e[1] ? new THREE.Vector4(0, 0, 0, 0) : new THREE.Vector4(...e)); this.reach = reach;  // begins, ends, inside, outside; nothing where the ring is open
    const W = this.edge.filter(e => e.w), one = k => mid(W.map(e => e[k])); this.wrap = W.length ? new THREE.Vector4(one('x'), one('y'), one('z'), one('w')) : new THREE.Vector4(-.001, .001, this.hole, this.hole + .0018);  // the band as a whole
  }
  // the parts and their pictures laid out for the graphics chip: four numbers by four for a part, one layer for a picture
  dress(renderer) {
    if (this.stuff) return this; const list = [...new Set(this.matters.flatMap(m => m.maps).filter(Boolean))], n = this.matters.length, d = new Float32Array(16 * n), layer = t => t ? list.indexOf(t) : -1, copy = flat('precision highp float; uniform sampler2D t; in vec2 uv_; layout(location = 0) out vec4 o; void main() { o = vec4(sqrt(texture(t, uv_).rgb), 1.); }', {t: {value: null}});
    this.matters.forEach((m, i) => d.set([...m.color, m.kind, m.rough, m.brushed, m.ior, m.relief, ...m.maps.map(layer), m.spread, ...m.tint, 0], 16 * i)); this.stuff = new THREE.DataTexture(d, 4, n, THREE.RGBAFormat, THREE.FloatType); this.stuff.needsUpdate = true;
    const A = new THREE.WebGLArrayRenderTarget(512, 512, Math.max(1, list.length), {depthBuffer: false}); Object.assign(A.texture, {wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter}); list.forEach((t, i) => { copy.uniforms.t.value = t; pass(renderer, copy, A, i); }); copy.dispose(); this.maps = A.texture; return this;
  }
}
// one part read in a drawing. The pictures are kept as square roots, finer in the dark
export const STUFF = `
uniform sampler2D stuff; uniform highp sampler2DArray maps;
struct Matter { vec3 base; int kind; float rough, brushed, ior, spread; vec3 relief, tint; };
Matter matterAt(int m, vec2 uv) {
  vec4 a = texelFetch(stuff, ivec2(0, m), 0), b = texelFetch(stuff, ivec2(1, m), 0), c = texelFetch(stuff, ivec2(2, m), 0), d = texelFetch(stuff, ivec2(3, m), 0), t; Matter M = Matter(a.rgb, int(a.w), b.x, b.y, b.z, c.w, vec3(0., 0., 1.), d.rgb);
  if (c.x >= 0.) { t = textureLod(maps, vec3(uv, c.x), 0.); M.base *= t.rgb * t.rgb; } if (c.y >= 0.) { t = textureLod(maps, vec3(uv, c.y), 0.); M.relief = t.rgb * t.rgb * 2. - 1.; M.relief.xy *= b.w; } if (c.z >= 0.) { t = textureLod(maps, vec3(uv, c.z), 0.); M.rough *= t.g * t.g; } return M;
}
`;
// The skin pressed under the metal swells beside it: only its shading says so. c, n: place and direction of the skin in the ring's axes
export const PRESS = `
uniform vec4 edge[${EDGE}]; uniform float bulge;
vec3 press(vec3 c, vec3 n) {
  float k = (atan(c.x, c.z) / 6.2831853 + .5) * ${EDGE}. - .5, f = fract(k); int i = int(floor(k)); vec4 a = edge[(i + ${EDGE}) % ${EDGE}], b = edge[(i + ${EDGE + 1}) % ${EDGE}], e = a.w == 0. ? b : b.w == 0. ? a : mix(a, b, f); if (e.w == 0.) return n;
  float R = length(c.xz), side = c.y > .5 * (e.x + e.y) ? 1. : -1., g = max(side > 0. ? c.y - e.y : e.x - c.y, 0.), off = max(max(R - e.w, e.z - .0018 - R), 0.); return normalize(n + vec3(0., side * .34 * cos(clamp(g / .0024, 0., 1.) * 3.14159265) * bulge * exp(-off * off / 1e-6) * step(g, .0024), 0.));
}
`;
// what a part is made of, from the usual words of a 3D file
function matter(m) {
  const c = m.color ?? new THREE.Color(.8, .8, .8), clear = (m.transmission ?? 0) > .4; return {of: m, name: m.name, kind: clear ? KIND.clear : (m.metalness ?? 0) > .5 ? KIND.metal : KIND.plain, color: [c.r, c.g, c.b], rough: m.roughness ?? .3, brushed: m.anisotropy ?? 0, ior: m.ior ?? 1.5, spread: m.dispersion ?? 0, relief: m.normalScale?.x ?? 1,
    tint: clear && Number.isFinite(m.attenuationDistance) ? m.attenuationColor.toArray().map(v => -Math.log(Math.max(v, 1e-3)) / m.attenuationDistance) : [0, 0, 0], maps: [m.map, m.normalMap, m.roughnessMap]};
}
