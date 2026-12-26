// See-through stones, live. For every point of the stone on the screen the light is followed inside, from wall to wall: at each one a part goes out and brings back the room, the lamp, the metal or the skin.
// There is no chance in it: the same place always gives the same light, so nothing flickers. The three colours leave the stone each at its own angle: that is the fire of a diamond.
import * as THREE from '../vendor/three.module.min.js';
import {MEET} from './rayons.mjs';
import {STUFF, KIND} from './bijou.mjs';
import {ROOM} from './ombre.mjs';
import {seen, NEAR} from './reflets.mjs';

const WALLS = 7, GEM = `
precision highp float; precision highp int; precision highp sampler2D;
uniform sampler2D ringN, ringT, ringM; uniform mat3 turn; uniform int mine; in vec3 p_, n_; layout(location = 0) out vec4 o_;
${MEET}${ROOM}${STUFF}
vec3 farLight(vec3 n) { return roomAt(n, 5.); }
${NEAR}
vec3 unp(vec2 v) { vec3 n = vec3(v, 1. - abs(v.x) - abs(v.y)); if (n.z < 0.) n.xy = (1. - abs(n.yx)) * vec2(n.x >= 0. ? 1. : -1., n.y >= 0. ? 1. : -1.); return normalize(n); }
vec3 wall(Hit h) { int q = 4 * h.tri; return normalize(unp(texelFetch(ringM, cell(q), 0).xy) * (1. - h.b.x - h.b.y) + unp(texelFetch(ringM, cell(q + 1), 0).xy) * h.b.x + unp(texelFetch(ringM, cell(q + 2), 0).xy) * h.b.y); }
vec4 made(Hit h) { return texelFetch(stuff, ivec2(0, int(texelFetch(ringM, cell(4 * h.tri + 3), 0).x)), 0); }
// the light that comes to the point p (camera) from the way w (camera), d in the axes of the ring from q
vec3 outside(vec3 q, vec3 d, float blur) {
  Hit h = Hit(1e3, -1, vec2(0.)); meet(ringN, ringT, q, d, h, false); vec3 k = vec3(1.);
  if (h.tri >= 0) { vec4 s = made(h); if (s.w < 1.5) { vec3 n = wall(h); if (dot(n, d) > 0.) n = -n; if (s.w > .5) return s.rgb * roomAt(turn * n, 5.); k = s.rgb; d = reflect(d, n); blur = max(blur, 2.); } }
  vec3 w = turn * d; return k * around(p_, roomAt(w, blur) + bulb(w), w, .05);
}
// share of the light turned back by a wall. e: how much it bends there, c: how straight it arrives, q: how straight it leaves
float mirror(float e, float c, out float q) { q = 1. - e * e * (1. - c * c); if (q <= 0.) return 1.; q = sqrt(q); float x = (e * c - q) / (e * c + q), y = (c - e * q) / (c + e * q); return .5 * (x * x + y * y); }
void main() {
  Matter M = matterAt(mine, vec2(0.)); float N = M.ior, split = (N - 1.) * .025 * M.spread, q; vec3 d = normalize(p_ * turn), n = normalize(n_ * turn), p = (toRing * vec4(p_, 1.)).xyz; if (dot(n, d) > -.02) n = normalize(n - d * (dot(n, d) + .02));
  float c = -dot(n, d), F = mirror(1. / N, c, q); vec3 r = turn * reflect(d, n), L = F * around(p_, roomAt(r, 0.) + bulb(r), r, .02), k = (1. - F) * M.base; d = normalize(d / N + (c / N - q) * n); p += d * 1e-5;
  for (int i = 0; i < ${WALLS}; i++) {
    Hit h = Hit(1e3, -1, vec2(0.)); meet(ringN, ringT, p, d, h, false); if (h.tri < 0) break; k *= exp(-M.tint * h.t); p += d * h.t; vec3 g = wall(h);
    if (dot(g, d) < 0.) { vec4 s = made(h); L += k * (s.w > 1.5 ? vec3(.8) : s.rgb) * roomAt(turn * (s.w < .5 ? reflect(d, g) : g), 3.); k = vec3(0.); break; }  // a claw that holds the stone, seen through it
    n = -g; c = -dot(n, d); F = mirror(N, c, q);
    if (F < 1.) {
      vec3 a = normalize(N * d + (N * c - q) * n), light = (k.x + k.y + k.z) * (1. - F) > .08 ? outside(p + g * 1e-5, a, float(min(i, 2))) : roomAt(turn * a, 3.);
      if (split > 0.) { vec3 t = turn * a; for (int j = 0; j < 3; j += 2) { float e = N + split * float(j - 1), z = 1. - e * e * (1. - c * c); vec3 v = z > 0. ? turn * normalize(e * d + (e * c - sqrt(z)) * n) : t; light[j] = max(0., light[j] + bulb(v)[j] - bulb(t)[j] + roomAt(v, 1.)[j] - roomAt(t, 1.)[j]); } }
      L += k * (1. - F) * light;
    }
    k *= F; if (k.x + k.y + k.z < .02) break; d = reflect(d, n); p += d * 1e-5;
  }
  L = min(L + k * farLight(turn * d) * .6, vec3(3.)); o_ = vec4(dot(L, vec3(1.)) >= 0. ? L : vec3(0.), 1.);
}`;

// every clear part of a ring is drawn this way
export class Stones {
  constructor(jewel, {sky, far}) {
    const v = value => ({value}), u = this.u = {ringN: v(jewel.body.nodes), ringT: v(jewel.body.tris), ringM: v(jewel.body.more), stuff: v(jewel.stuff), maps: v(jewel.maps), turn: v(new THREE.Matrix3()), far: v(far), lamp: sky.uniforms.lamp, over: sky.uniforms.over, ...seen}, made = new Map();
    jewel.ring.traverse(o => {
      if (!o.isMesh) return; const i = jewel.matters.findIndex(m => m.of === o.material); if (jewel.matters[i]?.kind !== KIND.clear) return;
      if (!made.has(i)) made.set(i, new THREE.ShaderMaterial({glslVersion: THREE.GLSL3, toneMapped: false, uniforms: {...u, mine: v(i)}, vertexShader: 'out vec3 p_, n_; void main() { vec4 w = modelViewMatrix * vec4(position, 1.); p_ = w.xyz; n_ = normalMatrix * normal; gl_Position = projectionMatrix * w; }', fragmentShader: GEM})); o.material = made.get(i);
    });
  }
  // the ring has moved
  follow(matrix) { const s = matrix.getMaxScaleOnAxis(); this.u.turn.value.setFromMatrix4(matrix).multiplyScalar(1 / s); }
}
