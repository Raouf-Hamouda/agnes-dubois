// What a ring changes in the light of the skin: 1 = nothing. The picture of the camera is multiplied by it, its points never move.
// Each point of the skin near the ring sends a few rays to the room and to the lamp; those the ring stops bring back what the metal reflects. The rays differ from one point
// to the next, and light spreads in the skin before it comes out, so that a few are enough.
import * as THREE from '../vendor/three.module.min.js';
import {MEET, flat, pass} from './rayons.mjs';
import {STUFF, PRESS} from './bijou.mjs';

export const ROOM = `
uniform sampler2D far; uniform vec3 lamp, over;
vec3 roomAt(vec3 d, float blur) { return textureLod(far, vec2(atan(d.x, -d.z) / 6.2831853 + .5, acos(clamp(d.y, -1., 1.)) / 3.14159265), blur).rgb; }  // the room without its lamp
vec3 bulb(vec3 d) { return over * 2.4 * smoothstep(.955, .982, dot(d, lamp)); }
`;
// the room laid flat on a sheet, without its lamp. sky: the way the page draws it all round
export class Room {
  constructor(sky) {
    const code = sky.fragmentShader.replace('varying vec3 d;', 'varying vec2 w_;').replace('normalize(d)', 'vec3(sin((w_.x - .5) * 6.2831853) * sin(w_.y * 3.14159265), cos(w_.y * 3.14159265), -cos((w_.x - .5) * 6.2831853) * sin(w_.y * 3.14159265))').replace(/s \+= over \* 2\.4[^;]*;/, ''); if (code.includes('2.4 *')) throw new Error('room');
    this.paper = new THREE.ShaderMaterial({uniforms: sky.uniforms, depthTest: false, depthWrite: false, toneMapped: false, vertexShader: 'varying vec2 w_; void main() { w_ = uv; gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: code});
    this.sheet = new THREE.WebGLRenderTarget(512, 256, {type: THREE.HalfFloatType, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true, wrapS: THREE.RepeatWrapping, depthBuffer: false}); this.texture = this.sheet.texture;
  }
  draw(r) { pass(r, this.paper, this.sheet); }
}
const ROOMRAYS = 8, LAMPRAYS = 4, SKIN = `
precision highp float; precision highp int; precision highp sampler2D;
uniform sampler2D ringN, ringT, ringM; uniform mat4 toRing; uniform float reach; uniform vec3 flesh; in vec3 p_, n_; layout(location = 0) out vec4 num; layout(location = 1) out vec4 den;
${MEET}${ROOM}${STUFF}${PRESS}
const int ORDER[16] = int[16](0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5);
void main() {
  vec3 n = normalize(n_), v = normalize(p_), c = (toRing * vec4(p_, 1.)).xyz; if (dot(n, v) > 0.) n = -n; num = den = vec4(1.); if (dot(c, c) > (reach + .014) * (reach + .014)) return;
  mat3 R = mat3(toRing); float unit = length(R[0]); R /= unit; vec3 N = R * n, P = press(c, N), o = c + N * 2e-4, A = vec3(0.), B = vec3(0.); mat3 S = stand(n), Z = stand(lamp); ivec2 g = ivec2(gl_FragCoord.xy) & 3; int j = ORDER[g.x + 4 * g.y];
  for (int i = 0; i < ${ROOMRAYS}; i++) {
    float k = float(16 * i + j), u = (k + .5) / ${16 * ROOMRAYS}., r = sqrt(u), a = 6.2831853 * fract(k * .61803399); vec3 w = S * vec3(r * cos(a), r * sin(a), sqrt(1. - u)), d = R * w, e = roomAt(w, 3.); B += e; Hit h = Hit(1e3, -1, vec2(0.)); meet(ringN, ringT, o, d, h, false);
    if (h.tri >= 0) { vec3 p = texelFetch(ringT, cell(3 * h.tri), 0).xyz, m = normalize(cross(texelFetch(ringT, cell(3 * h.tri + 1), 0).xyz - p, texelFetch(ringT, cell(3 * h.tri + 2), 0).xyz - p)), q = reflect(d, m); vec4 s = texelFetch(stuff, ivec2(0, int(texelFetch(ringM, cell(4 * h.tri + 3), 0).x)), 0); e = s.w > .5 ? s.rgb * e * (s.w > 1.5 ? .7 : .4) : s.rgb * mix(roomAt(q * R, 4.), flesh * e, smoothstep(.1, -.3, dot(q, N))); }
    A += e * min(max(dot(P, d), 0.) / max(dot(N, d), .05), 2.);
  }
  A /= ${ROOMRAYS}.; B /= ${ROOMRAYS}.; vec3 a = vec3(0.), b = a;
  if (dot(n, lamp) > -.3 && dot(over, vec3(1.)) > 0.) for (int i = 0; i < ${LAMPRAYS}; i++) {
    float k = float(16 * i + j), z = mix(.955, 1., (k + .5) / ${16 * LAMPRAYS}.), r = sqrt(1. - z * z), t = 6.2831853 * fract(k * .61803399); vec3 l = Z * vec3(r * cos(t), r * sin(t), z), d = R * l; float m = dot(n, l); if (m <= 0.) continue; vec3 e = bulb(l) * .09; b += e * m; Hit h = Hit(1e3, -1, vec2(0.)); meet(ringN, ringT, o, d, h, true); if (h.tri < 0) a += e * max(dot(P, d), 0.);
  }
  B += b / ${LAMPRAYS}.; num = vec4(mix(B, A + a / ${LAMPRAYS}., smoothstep(.02, .3, abs(dot(n, v)))), 1.); den = vec4(B, 1.);
}`;
// sixteen neighbours sent sixteen different sets of rays: together they are one point well lit
const KNIT = `precision highp float; uniform sampler2D num, den; in vec2 uv_; layout(location = 0) out vec4 a; layout(location = 1) out vec4 b;
void main() { vec2 s = 1. / vec2(textureSize(num, 0)); a = b = vec4(0.); for (int i = 0; i < 4; i++) { vec2 p = uv_ + (vec2(i & 1, i >> 1) * 2. - .5) * s; a += .25 * texture(num, p); b += .25 * texture(den, p); } }`;
// what the skin gives back: light spreads in it before it comes out, red the furthest. mask: where there is skin; shift: how far the sheet slid when its points were joined
export const SPREAD = `precision highp float; uniform sampler2D num, den, mask; uniform float reach, shift; in vec2 uv_; layout(location = 0) out vec4 o;
void main() { vec3 a = vec3(0.), b = vec3(0.); for (int i = 0; i < 24; i++) { float r = sqrt((float(i) + .5) / 24.) * 2.2, t = float(i) * 2.39996; vec2 p = uv_ - shift + vec2(cos(t), sin(t)) * r * reach; vec4 n = texture(num, p), d = texture(den, p); vec3 w = exp(-r * r / vec3(1.2, .36, .16)); a += n.rgb * w; b += d.rgb * w; } vec3 k = mix(vec3(1.), a / max(b, vec3(1e-4)), step(1e-3, b)); o = vec4(mix(vec3(1.), clamp(k, .05, 1.6), texture(mask, uv_).a), 1.); }`;  // nothing beside the skin

export class Shade {
  // body: the 3D hand; size: points of the sheet; sky, far, flesh: the light of the room as the page knows it
  constructor(body, size, {sky, far, flesh}) {
    const o = {type: THREE.HalfFloatType, minFilter: THREE.LinearFilter}, v = value => ({value}); this.light = new THREE.WebGLRenderTarget(size, size, {...o, count: 2}); this.even = new THREE.WebGLRenderTarget(size, size, {...o, count: 2, depthBuffer: false}); this.veil = new THREE.WebGLRenderTarget(size, size, {...o, depthBuffer: false}); this.texture = this.veil.texture;
    this.paint = new THREE.ShaderMaterial({glslVersion: THREE.GLSL3, side: THREE.DoubleSide, toneMapped: false, uniforms: {ringN: v(null), ringT: v(null), ringM: v(null), stuff: v(null), maps: v(null), edge: v(null), toRing: v(new THREE.Matrix4()), reach: v(.02), bulge: v(1), far: v(far), lamp: sky.uniforms.lamp, over: sky.uniforms.over, flesh},
      vertexShader: 'out vec3 p_, n_; void main() { vec4 w = modelViewMatrix * vec4(position, 1.); p_ = w.xyz; n_ = normalMatrix * normal; gl_Position = projectionMatrix * w; }', fragmentShader: SKIN});
    this.knit = flat(KNIT, {num: v(this.light.textures[0]), den: v(this.light.textures[1])}); this.spread = flat(SPREAD, {num: v(this.even.textures[0]), den: v(this.even.textures[1]), mask: v(this.light.textures[0]), reach: v(.01), shift: v(.5 / size)}); this.skin = new THREE.Mesh(body, this.paint); this.skin.matrixAutoUpdate = false; this.skin.frustumCulled = false; this.skin.matrix.makeRotationX(Math.PI); this.scene = new THREE.Scene(); this.scene.add(this.skin);
  }
  wear(j) { const u = this.paint.uniforms; u.ringN.value = j.body.nodes; u.ringT.value = j.body.tris; u.ringM.value = j.body.more; u.stuff.value = j.stuff; u.maps.value = j.maps; u.edge.value = j.edge; u.reach.value = j.reach; }
  // reach: how far light goes in the skin, in shares of the sheet
  draw(r, cam, toRing, reach) { this.paint.uniforms.toRing.value.copy(toRing); this.spread.uniforms.reach.value = reach; const was = r.getRenderTarget(); r.setRenderTarget(this.light); r.setClearColor(0x000000, 0); r.clear(); r.render(this.scene, cam); r.setRenderTarget(was); pass(r, this.knit, this.even); pass(r, this.spread, this.veil); }
}
