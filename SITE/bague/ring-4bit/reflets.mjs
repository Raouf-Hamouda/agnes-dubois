// What the silver and the stone see close to them. A reflected ray that meets the hand shows skin, not the room behind it:
// every ray is tested against the bones of the 3D hand, each one a round of flesh. Where the camera sees that skin, the picture gives its colour; elsewhere the light of the room does.
import * as THREE from '../vendor/three.module.min.js';
import {add, sub, mul} from './pose.mjs';

export const LIMBS = 14;
const list = () => Array.from({length: LIMBS}, () => new THREE.Vector4(0, 0, 9, .001));
export const seen = {limbA: {value: list()}, limbB: {value: list()}, flesh: {value: new THREE.Vector3(.4, .2, .14)}, photo: {value: null}, span: {value: new THREE.Vector2(1, 1)}, toRing: {value: new THREE.Matrix4()}, under: {value: new THREE.Vector3(0, -1, 0)}, tone: {value: new THREE.Vector3(.4, .2, .14)}, wrap: {value: new THREE.Vector4(-.00076, .00076, .0083, .0101)}};

// around(from, room, way, spread): what comes back along a way that leaves the jewel, the room or the skin. The drawing that uses it says what farLight is, the room seen by a skin turned one way
export const NEAR = `
uniform vec4 limbA[${LIMBS}], limbB[${LIMBS}]; uniform vec3 flesh, under, tone; uniform sampler2D photo; uniform vec2 span; uniform mat4 toRing; uniform vec4 wrap;
vec3 around(vec3 o, vec3 room, vec3 r, float rough) {
  vec3 skin = vec3(0.); float spread = .03 + 1.5 * rough * rough, left = 1., sum = 0.;
  for (int i = 0; i < ${LIMBS}; i++) {
    vec3 a = limbA[i].xyz, u = limbB[i].xyz - a, w = o - a; float L = length(u); u /= L; float b = dot(r, u), q = max(1. - b * b, .001), s = clamp((dot(u, w) - b * dot(r, w)) / q, 0., L), t = max(dot(a + u * s - o, r), 0.); s = clamp(dot(u, w) + t * b, 0., L);
    float R = mix(limbA[i].w, limbB[i].w, s / L), D = length(w + r * t - u * s), soft = t * spread + .0002, k = smoothstep(-soft, soft, R - D) * smoothstep(0., .002, t); if (k < .004) continue;
    t = max(t - sqrt(max(R * R - D * D, 0.) / q), 0.); vec3 p = o + r * t, n = normalize(p - a - u * clamp(dot(p - a, u), 0., L)), c = flesh * farLight(n);
    float front = smoothstep(.12, .5, dot(n, normalize(-p))); if (front > 0.) c = mix(c, textureLod(photo, .5 + p.xy / max(-p.z, .01) * span, clamp(log2(1. + t * spread / -p.z * span.x * 256.), 0., 4.)).rgb, front);
    vec3 z = (toRing * vec4(p, 1.)).xyz; float g = max(max(z.y - wrap.y, wrap.x - z.y), 0.), h = wrap.w - wrap.z; c *= 1. - (.30 * (1. - g / sqrt(g * g + h * h)) + .42 * exp(-g * g / 9e-8)) * smoothstep(wrap.z + .004, wrap.z + .002, length(z.xz));  // the ring's own shadow on that skin
    float v = k / ((t + .002) * (t + .002)); skin += c * v; sum += v; left *= 1. - k;
  }
  return sum > 0. ? mix(skin / sum, room, left) : room;
}
`;
// a material of the jewel learns to see the hand
export function reflect(s) {
  Object.assign(s.uniforms, seen);
  const chunk = THREE.ShaderChunk.envmap_physical_pars_fragment, a = 'return envMapColor.rgb * envMapIntensity;', b = 'vec3 getIBLIrradiance(', c = 'return PI * envMapColor.rgb * envMapIntensity;'; if (![a, b, c].every(t => chunk.includes(t))) throw new Error('reflets');
  s.fragmentShader = s.fragmentShader.replace('#include <envmap_physical_pars_fragment>', () => chunk.replace(a, 'return around(-vViewPosition, envMapColor.rgb * envMapIntensity, reflectVec, roughness);').replace(b, () => 'vec3 farLight(vec3 n) { return textureCubeUV(envMap, envMapRotation * n, 1.).rgb; }\n' + NEAR + b).replace(c, 'return PI * envMapIntensity * mix(envMapColor.rgb, tone, .5 * smoothstep(-.6, 1., dot(worldNormal, under)));'));
}

// the bones nearest to the ring, as rounds of flesh in the camera frame of the drawing
export function hands(hand, at) {
  const T = hand.tubes ??= tubes(hand), {B, k, sign} = hand, L = [];
  for (const t of T) { const b = B[t.b], m = add(add(b.o, mul(b.lat, sign * k * t.x)), mul(b.dor, k * t.z)), p = add(m, mul(b.d, b.len * t.from)), q = add(m, mul(b.d, b.len * t.to)), v = sub(q, p), s = Math.max(0, Math.min(1, (v[0] * (at[0] - p[0]) + v[1] * (at[1] - p[1]) + v[2] * (at[2] - p[2])) / (v[0] ** 2 + v[1] ** 2 + v[2] ** 2))); L.push([Math.hypot(...sub(add(p, mul(v, s)), at)) - t.r1 * k, p, q, t.r0 * k, t.r1 * k]); }
  L.sort((a, b) => a[0] - b[0]); for (let i = 0; i < LIMBS; i++) { const [, p, q, r0, r1] = L[i]; seen.limbA.value[i].set(p[0], -p[1], -p[2], r0); seen.limbB.value[i].set(q[0], -q[1], -q[2], r1); }
}
// measured once on the hand at rest: for each bone, the axis of its flesh and its radius at both ends
function tubes(hand) {
  const {rest, V, I, W, n} = hand, out = [], med = a => a.sort((x, y) => x - y)[a.length >> 1];
  for (let b = 3; b < 22; b++) {
    if (b === 7) continue; const r = rest[b], P = [];
    for (let i = 0; i < n; i++) { let w = 0; for (let j = 0; j < 4; j++) if (I[4 * i + j] === b) w += W[4 * i + j]; if (w < .5) continue; const v = [V[3 * i] - r.o[0], V[3 * i + 1] - r.o[1], V[3 * i + 2] - r.o[2]], g = e => v[0] * e[0] + v[1] * e[1] + v[2] * e[2]; P.push([g(r.lat), g(r.d) / r.len, g(r.dor)]); }
    if (P.length < 8) continue; const E = k => { const a = P.map(p => p[k]).sort((x, y) => x - y); return [a[a.length * .04 | 0], a[a.length * .96 | 0]]; };
    if (b < 7) { const top = med(P.filter(p => p[1] > .5 && p[2] > 0).map(p => p[2])), w = hand.seats[[5, 9, 13, 17][b - 3]].a * 1.15; out.push({b, x: 0, z: top - w, from: .25, to: .97, r0: w, r1: w}); continue; }
    const [x0, x1] = E(0), [z0, z1] = E(2), x = (x0 + x1) / 2, z = (z0 + z1) / 2, R = f => { const a = P.filter(f).map(p => Math.hypot(p[0] - x, p[2] - z)); return a.length > 3 ? med(a) : null; }, r0 = R(p => p[1] < .5), r1 = R(p => p[1] >= .5) ?? r0, last = (b - 7) % 3 === 2, tip = last ? Math.max(...P.map(p => p[1])) : 1; out.push({b, x, z, from: 0, to: last ? tip - r1 / r.len : 1, r0: r0 ?? r1, r1});
  }
  return out;
}
