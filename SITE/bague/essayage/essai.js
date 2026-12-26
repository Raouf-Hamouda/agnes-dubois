// Try-on. Every camera frame is shown at once, with the ring placed by the motion of the skin in that very frame.
// The detectors work behind on the latest frame they can take; their answers are brought onto the present frame before they count.
import * as THREE from '../vendor/three.module.min.js';
import {loadRing} from '../bague.js';
import {add, sub, mul, cross, norm, dot, project} from './pose.mjs';
import {solveContact, THICK} from './pose_doigt.mjs';
import {loadReader} from './doigt.mjs';
import {Suivi} from './suivi.mjs';
import {lightFromHand} from './lumiere.mjs';

const q = new URLSearchParams(location.search), $ = id => document.getElementById(id), here = f => new URL(f, import.meta.url).href;
const HFOV = +q.get('fov') || 60;         // assumed field of view along the long side of the picture: finger and ring share it, so it mostly cancels
const MARGIN = .25, DET = 800, MASK = 256, SMALL = 480;
const testing = q.has('frames');
const view = $('vue'), note = $('etat'), go = $('commencer'), flip = $('camera');
const canvasOf = (w, h, o) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d', o)]; };
const PHONE = matchMedia('(pointer: coarse)').matches || q.has('leger');  // lighter reflections, fewer masks
const [frame, fctx] = canvasOf(2, 2);  // the frame on show
const [wide, wctx] = canvasOf(2, 2), [crop, cctx] = canvasOf(MASK, MASK), [small, sctx] = canvasOf(2, 2, {willReadFrequently: true});
const video = Object.assign(document.createElement('video'), {playsInline: true, muted: true});
let source = video, stream = null, facing = matchMedia('(pointer: coarse)').matches ? 'environment' : 'user', mirror = false;
let ringSize = null, lastTs = 0, clock = 0;
const tracker = new Suivi(+q.get('finger') || 13), EVERY = +q.get('masques') || 8;

const SAY = {load: 'Un instant, la bague se prépare.', none: 'Montrez le dos de votre main à la caméra.', ok: '', refused: "La caméra n'est pas autorisée dans votre navigateur.", absent: "Aucune caméra n'a été trouvée.", failed: "L'essayage ne peut pas démarrer sur cet appareil."};
const say = k => { if (note.dataset.k !== k) { note.dataset.k = k; note.textContent = SAY[k]; } };

// ---------- image ----------
const renderer = new THREE.WebGLRenderer({canvas: view, antialias: true, powerPreference: 'high-performance'});
renderer.toneMapping = THREE.NoToneMapping; renderer.autoClear = false; renderer.setClearColor(0x000000, 0);
const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(40, 16 / 9, .01, 10), back = new THREE.Scene(), flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
// The ring is drawn apart in a square of its own, many points for one pixel, then seen through the visitor's own camera: its blur when the hand moves, its softness, its grain.
const sheet = new THREE.WebGLRenderTarget(PHONE ? 640 : 1024, PHONE ? 640 : 1024, {samples: 4, type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter}), lens = new THREE.ShaderMaterial({depthTest: false, depthWrite: false, toneMapped: false,
  uniforms: {photo: {value: null}, ring: {value: sheet.texture}, move: {value: new THREE.Vector2()}, dim: {value: new THREE.Vector2()}, box: {value: new THREE.Vector3()}, soft: {value: .42}, grain: {value: 0}, time: {value: 0}, on: {value: 0}},
  vertexShader: 'varying vec2 uv_; void main(){ uv_ = uv; gl_Position = vec4(position.xy, 0., 1.); }',
  fragmentShader: `uniform sampler2D photo, ring; uniform vec2 move, dim; uniform vec3 box; uniform float soft, grain, time, on; varying vec2 uv_;
    vec3 enc(vec3 c){ c = clamp(c, 0., 1.); return mix(1.055 * pow(c, vec3(1. / 2.4)) - .055, c * 12.92, vec3(lessThan(c, vec3(.0031308)))); }
    float hash(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
    vec3 film(vec3 c){ float m = max(c.r, max(c.g, c.b)); if (m < .72) return c; float d = .28, n = 1. - d * d / (m + d - .72); c *= n / m; return mix(vec3(n), c, 1. / (.15 * (m - n) + 1.)); }
    void main(){
      vec3 back = texture2D(photo, uv_).rgb; vec4 r = vec4(0.);
      vec2 p = vec2(uv_.x, 1. - uv_.y) * dim, q = (p - box.xy) / box.z;  // pixels of the camera, then place in the ring's square
      if (on > .5 && all(greaterThan(q, vec2(0.))) && all(lessThan(q, vec2(1.)))) {
        vec2 side = normalize(vec2(-move.y, move.x) + vec2(1e-6, 0.)); vec2 along = vec2(side.y, -side.x); float w = 0.;
        for (int i = -4; i <= 4; i++) { float t = float(i) / 8.; for (int j = -1; j <= 1; j++) { float k = j == 0 ? 1. : .55; r += k * texture2D(ring, vec2(q.x, 1. - q.y) + (move * t + side * float(j) * soft + along * soft * t * 1.6) * vec2(1., -1.) / box.z); w += k; } } r /= w;
        if (r.a > .003) { vec3 c = film(r.rgb / r.a); float g = hash(floor(p) + time) + hash(floor(p) + time + 17.) - 1.; r.rgb = c * r.a; back = back * (1. - r.a) + r.rgb; gl_FragColor = vec4(enc(back) + g * grain * r.a, 1.); return; }
      }
      gl_FragColor = vec4(enc(back), 1.);
    }`});
let picture = new THREE.CanvasTexture(frame); back.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), lens)); lens.uniforms.photo.value = picture;
const dress = t => Object.assign(t, {colorSpace: THREE.SRGBColorSpace, minFilter: THREE.LinearFilter, generateMipmaps: false}); dress(picture);

// What the silver sees: the room of the picture with its bright parts brought back to their real strength, the lamp where the
// hand says it is, the skin just under it, and the dark shape of the visitor behind the camera.
const pmrem = new THREE.PMREMGenerator(renderer), [env, ectx] = canvasOf(256, 128), envTex = new THREE.CanvasTexture(env); envTex.colorSpace = THREE.SRGBColorSpace;
const sky = new THREE.ShaderMaterial({side: THREE.BackSide, toneMapped: false, uniforms: {map: {value: envTex}, lamp: {value: new THREE.Vector3(0, 1, .4)}, power: {value: 3}, mid: {value: .3}, tint: {value: new THREE.Color(1, 1, 1)}, skin: {value: new THREE.Color(.4, .2, .14)}, down: {value: new THREE.Vector3(0, -1, 0)}},
  vertexShader: 'varying vec3 d; varying vec2 u; void main(){ d = position; u = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
  fragmentShader: `uniform sampler2D map; uniform vec3 lamp, tint, skin, down; uniform float power, mid; varying vec3 d; varying vec2 u;
    void main(){ vec3 n = normalize(d), c = texture2D(map, u).rgb; float y = dot(c, vec3(.2126, .7152, .0722)); c *= pow(max(y, .004) / mid, .9) * (1. + 4. * smoothstep(.55, 1., y));  // a picture flattens the light: the contrast of the room comes back
      c *= 1. - .85 * smoothstep(.55, .85, n.z);
      float l = dot(n, lamp); c += tint * power * (smoothstep(.86, .93, l) + .03 * smoothstep(.2, 1., l));
      c = mix(c, skin * .62, .92 * smoothstep(-.05, .4, dot(n, down))); gl_FragColor = vec4(c, 1.); }`});
const room = new THREE.Scene(); room.add(new THREE.Mesh(new THREE.SphereGeometry(5, 48, 24), sky));
let envRT = null, envAge = 99, sun = norm([0, -.8, -.6]), force = .6, small_ = null; const tone = [.4, .2, .14];
const lin = v => (v / 255) ** 2.2;
function light(F) {
  if (F && small_) {  // read on this very frame, believed slowly: a lamp does not move
    const {d, w, k} = small_, at = (x, y) => { const i = Math.round(x * k), j = Math.round(y * k); return i < 1 || j < 1 || i >= w - 1 || j >= d.length / 4 / w - 1 ? -1 : (j * w + i) * 4; };
    const r = envAge % 3 ? null : lightFromHand(F.P, F.A, F.K, (x, y) => { const i = at(x, y); return i < 0 ? null : .3 * lin(d[i]) + .59 * lin(d[i + 1]) + .11 * lin(d[i + 2]); }); if (r) { const g = Math.min(.12, r.n / 1400); sun = norm(add(mul(sun, 1 - g), mul(r.dir, g))); force += (r.force - force) * g; }
    const c = project(add(F.C, mul(F.d, .012)), F.K), i = at(...c); if (i >= 0) for (let q = 0; q < 3; q++) tone[q] += (lin(d[i + q]) - tone[q]) * .08;
  }
  if (++envAge < (PHONE ? 30 : 12) && envRT) return; envAge = 0;
  ectx.filter = 'blur(1.5px) saturate(.7)'; ectx.drawImage(frame, 0, 0, 128, 128); ectx.save(); ectx.translate(256, 0); ectx.scale(-1, 1); ectx.drawImage(frame, 0, 0, 128, 128); ectx.restore(); envTex.needsUpdate = true;
  const u = sky.uniforms; u.lamp.value.copy(V(sun)); u.power.value = (.8 + 3 * Math.min(1, force)) * (.35 + bright); u.mid.value = Math.max(.03, lin(bright * 255) * 1.15); u.skin.value.setRGB(...tone); if (F) u.down.value.copy(V(mul(F.dor, -1)));
  const rt = pmrem.fromScene(room, .008, .1, 20, {size: PHONE ? 128 : 256}); scene.environment = rt.texture; envRT?.dispose(); envRT = rt; scene.environmentIntensity = 1.1;
}
let bright = .5;

// ---------- what hides the ring, and its shadow ----------
const hide = new THREE.MeshBasicMaterial({colorWrite: false}), tube = new THREE.CylinderGeometry(1, 1, 1, 48, 1), ball = new THREE.SphereGeometry(1, 24, 16), tubes = [], balls = [];
const occluder = (list, geo, i) => { if (!list[i]) { const m = new THREE.Mesh(geo, hide); m.renderOrder = -1; m.matrixAutoUpdate = false; m.frustumCulled = false; scene.add(m); list[i] = m; } list[i].visible = true; return list[i].matrix; };
const shade = new THREE.ShaderMaterial({transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  uniforms: {toRing: {value: new THREE.Matrix4()}, sun: {value: new THREE.Vector3(0, 0, 1)}, bead: {value: new THREE.Vector4()}, half_: {value: .00076}, power: {value: .6}, tone: {value: new THREE.Vector3(.4, .2, .14)}},
  vertexShader: 'uniform mat4 toRing; varying vec3 p, n, e; void main(){ vec4 w = modelMatrix * vec4(position, 1.); p = (toRing * w).xyz; n = normalize((toRing * vec4(mat3(modelMatrix) * normal, 0.)).xyz); vec4 v = viewMatrix * w; e = v.xyz; gl_Position = projectionMatrix * v; }',
  // ring coordinates in metres: contact line under the band, then the bead and the four arcs of the cage between the skin and the light
  fragmentShader: `uniform vec3 sun, tone; uniform vec4 bead; uniform float half_, power; varying vec3 p, n, e;
    float bar(float d, float w, float s){ return 1. - smoothstep(w - s, w + s, abs(d)); }
    void main(){
      float g = max(abs(p.y) - half_, 0.), a = .66 * exp(-g * g / 1.3e-6) + .30 * exp(-g / .0024);
      float lit = smoothstep(.0, .35, dot(n, sun)); vec3 L = sun;
      vec3 q = bead.xyz - p; float t = dot(q, L), m = length(q - L * t), s = .0008 + .22 * max(t, 0.); a += power * .75 * lit * (1. - smoothstep(bead.w - s, bead.w + s, m));
      float h = (.0149 - p.z) / max(L.z, .2); vec2 k = p.xy + L.xy * h; float x = k.x / .01335; if (abs(x) < 1.) { float y = .0077 * pow(1. - pow(abs(x), 3.4), .55); a += power * .40 * lit * bar(abs(k.y) - y + .0008, .0009, .0026); }
      float u = p.x + L.x * h; a += power * .42 * lit * bar(p.y + L.y * h, half_, .0024) * step(abs(u), .0133);
      gl_FragColor = vec4(tone * vec3(.22, .10, .08), clamp(a, 0., .82));
    }`});
const skin = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 64, 40, true), shade); skin.matrixAutoUpdate = false; skin.frustumCulled = false; skin.renderOrder = 2; scene.add(skin);
const V = p => new THREE.Vector3(p[0], -p[1], -p[2]);  // OpenCV camera to three
const frameOf = (m, x, y, z, o, sx, sy, sz) => m.makeBasis(V(x).multiplyScalar(sx), V(y).multiplyScalar(sy), V(z).multiplyScalar(sz)).setPosition(V(o));
function limb(i, p, r0, q_, r1) {
  const v = sub(q_, p), l = Math.hypot(...v); if (l < 1e-5) return; const y = norm(v), x = norm(cross(y, Math.abs(y[0]) < .9 ? [1, 0, 0] : [0, 1, 0])), z = cross(x, y), r = (r0 + r1) / 2;
  frameOf(occluder(tubes, tube, i), x, y, z, add(p, mul(v, .5)), r, l, r); frameOf(occluder(balls, ball, i), x, y, z, q_, r1, r1, r1);
}

let ring = null, bore = null;
async function loadPiece() {
  const g = await loadRing(renderer, here('../eloge-du-vide.glb')); g.setProgress(1); ring = g.ring; ring.matrixAutoUpdate = false; ring.visible = false; ring.traverse(o => {
    o.frustumCulled = false; if (!o.isMesh) return; const m = o.material, first = m.onBeforeCompile;  // single pixels too bright or without a value never reach the picture
    m.onBeforeCompile = (s, r) => { first?.call(m, s, r); s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', 'outgoingLight = min(outgoingLight, vec3(2.2)); if (!(dot(outgoingLight, vec3(1.)) > .02)) outgoingLight = vec3(.10);\n#include <opaque_fragment>'); }; m.needsUpdate = true;
  }); scene.add(ring);
  // nearest metal in every direction around the finger axis, band and lower arc together
  const N = 180, near = new Float32Array(N).fill(9), P = Array(N);
  ring.updateMatrixWorld(true); ring.traverse(o => { if (!o.isMesh || o.material.name === 'lapis') return; const p = o.geometry.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i); if (Math.abs(y) > .0008) continue; const r = Math.hypot(x, z), k = Math.floor((Math.atan2(x, z) / (2 * Math.PI) + .5) * N) % N; if (r < near[k]) { near[k] = r; P[k] = [x, z]; } } });
  bore = P.filter(Boolean); const b = new THREE.Box3().setFromObject(ring.getObjectByName('bead')), c = b.getCenter(new THREE.Vector3()); shade.uniforms.bead.value.set(c.x, c.y, c.z, (b.max.x - b.min.x) / 2);
}

// ---------- vision ----------
const threads = {};
function thread(name) {
  const w = new Worker(here('./vision.js'), {type: 'module', name}), wait = new Map(); let n = 0;
  return new Promise((ok, no) => {
    w.onerror = e => no(new Error(e.message || 'vision'));
    w.onmessage = ({data}) => { if (data.ready) ok({ask(image, ts) { const id = n++; w.postMessage({id, image, ts}, [image]); return new Promise(r => wait.set(id, r)); }}); else if (data.failed) no(new Error(data.failed)); else { wait.get(data.id)(data); wait.delete(data.id); } };
  });
}
const ready = async (name, w, h) => { const t = await thread(name), [c, x] = canvasOf(w, h); x.fillRect(0, 0, w, h); for (let i = 1; i < 4; i++) await t.ask(await createImageBitmap(c), i); threads[name] = t; };  // the first readings are slow: a detector joins once they are behind it
const loadVision = () => { const first = Promise.all([loadReader(here('./doigt.json')), ready('hand', 1200, 676)]); first.then(() => ready('skin', MASK, MASK)).catch(e => console.warn(e)); return first; };  // the ring can start before the skin model is there
// Everything a frame needs from the detectors, on that very frame.
async function analyse(W, H, ts, look) {
  // a margin around the frame lets a hand that leaves the picture still be recognised
  const w = Math.round(DET * W / Math.max(W, H)), h = Math.round(w * H / W), k = 1 + 2 * MARGIN, o = {ms: {hand: 0, skin: 0}, mask: null}; if (wide.width !== Math.round(w * k) || wide.height !== Math.round(h * k)) { wide.width = Math.round(w * k); wide.height = Math.round(h * k); wctx.fillStyle = '#888'; }
  wctx.fillRect(0, 0, wide.width, wide.height); wctx.drawImage(frame, w * MARGIN, h * MARGIN, w, h);
  const r = await threads.hand.ask(await createImageBitmap(wide), ts), f = v => v * k - MARGIN;
  o.hands = (r.out ?? []).map(q => ({...q, lm: q.lm.map(p => ({x: f(p.x), y: f(p.y), z: p.z * k}))})); o.ms.hand = r.ms;
  if (!look || !o.hands.length || !threads.skin) return o;
  const lm = o.hands[0].lm, x = lm.map(p => p.x * W), y = lm.map(p => p.y * H), s = Math.max(Math.max(...x) - Math.min(...x), Math.max(...y) - Math.min(...y)) * 1.35, x0 = (Math.max(...x) + Math.min(...x) - s) / 2, y0 = (Math.max(...y) + Math.min(...y) - s) / 2, z = MASK / s, g = W / w;
  cctx.setTransform(1, 0, 0, 1, 0, 0); cctx.fillStyle = '#000'; cctx.fillRect(0, 0, MASK, MASK); cctx.setTransform(z * g, 0, 0, z * g, -(x0 + w * MARGIN * g) * z, -(y0 + h * MARGIN * g) * z); cctx.drawImage(wide, 0, 0);
  const m = await threads.skin.ask(await createImageBitmap(crop), ts); o.ms.skin = m.ms; if (m.out) o.mask = {data: m.out.skin, face: m.out.face, size: MASK, crop: {x: x0, y: y0, side: s}}; return o;
}
// ---------- one frame ----------
let lastL = null, F = null, ignore = null, ms = {}, turn = 0, sharp = 0, noise = .004, was = null;
function step(got, W, H) {
  const K = {f: Math.max(W, H) / 2 / Math.tan(HFOV * Math.PI / 360), cx: W / 2, cy: H / 2}, t0 = performance.now(), k = SMALL / Math.max(W, H), w = Math.round(W * k), h = Math.round(H * k); if (small.width !== w || small.height !== h) { small.width = w; small.height = h; was = null; }
  sctx.drawImage(frame, 0, 0, w, h); const px = sctx.getImageData(0, 0, w, h).data, g = new Float32Array(w * h); let sum = 0; for (let i = 0, j = 0; i < g.length; i++, j += 4) { g[i] = .3 * px[j] + .59 * px[j + 1] + .11 * px[j + 2]; sum += g[i]; } bright = sum / g.length / 255; small_ = {d: px, w, k};
  const s = tracker.step({hands: got?.hands, mask: got?.mask, since: got?.since, gray: g, w, h, W, H, K, clock, hidden: ignore}); ms = {...ms, ...got?.ms, rest: performance.now() - t0};
  if (got) lastL = got.hands[0] && {L: got.hands[0].lm, W, H};
  // the grain of this camera: what changes between two pictures where nothing moves
  if (was) { const D = []; for (let i = 7; i < g.length; i += 641) D.push(Math.abs(g[i] - was[i])); D.sort((a, b) => a - b); noise += (Math.min(.03, D[D.length >> 2] / 255 * 2.4) - noise) * .05; } was = g;
  if (!s) { move = [0, 0]; return null; }
  // how much the moving hand is blurred in this picture, against how sharp it is when still
  const c = project(s.C, K), cx = Math.round(c[0] * k), cy = Math.round(c[1] * k), R = Math.max(12, Math.min(60, Math.round(.03 * K.f / s.C[2] * k))); let e = 0, n = 0;
  for (let y = Math.max(1, cy - R); y < Math.min(h - 1, cy + R); y += 2) for (let x = Math.max(1, cx - R); x < Math.min(w - 1, cx + R); x += 2) { const i = y * w + x; e += Math.abs(4 * g[i] - g[i - 1] - g[i + 1] - g[i - w] - g[i + w]); n++; }
  e /= n || 1; sharp = Math.max(e, sharp * .995); const v = F ? sub([...c, 0], [...project(F.C, F.K), 0]) : [0, 0], lost = Math.max(0, Math.min(1, 1.6 * (1 - e / (sharp || 1)) - .3)); move = [v[0] * .7 * lost, v[1] * .7 * lost];
  if (!ringSize) ringSize = solveContact(bore, .0085, .0085 * THICK);  // the solution grows with the finger, so it is solved once
  return {...s, scale: ringSize.scale * s.A / .0085, lift: ringSize.lift * s.A / .0085};
}
let move = [0, 0];
function place(F) {
  tubes.forEach(m => m.visible = false); balls.forEach(m => m.visible = false); ring.visible = skin.visible = !!F; if (!F) return;
  const {P, C, d, lat, dor, A, B, len, scale: s} = F, O = add(C, mul(dor, F.lift));
  // the finger direction is the ring's -Y or +Y; the cage always points away from the palm
  frameOf(ring.matrix, lat, d, cross(lat, d), O, s, s, s); ring.matrixWorldNeedsUpdate = true;
  const from = add(C, mul(d, -.62 * len)), to = add(C, mul(d, .55 * len)), l = 1.17 * len, mid = add(from, mul(d, l / 2));
  frameOf(occluder(tubes, tube, 0), lat, d, dor, mid, A, l, B); frameOf(skin.matrix, lat, d, dor, mid, A * 1.006, l, B * 1.006);
  shade.uniforms.toRing.value.copy(ring.matrix).invert(); shade.uniforms.sun.value.copy(V(norm(add(sun, mul(dor, Math.max(0, .35 - dot(sun, dor)))))).transformDirection(shade.uniforms.toRing.value)).normalize();
  shade.uniforms.power.value = Math.min(1, .25 + force * .6); shade.uniforms.tone.value.set(...tone);
  // the other fingers: a neighbour's depth is only known to about a centimetre, so it never comes nearer than this finger's axis
  // fingers bend towards the palm: none of them rises through the cage
  const finger = tracker.finger, r0 = A / {5: 1, 9: 1.05, 13: .95, 17: .82}[finger], low = p => { const h = dot(sub(p, C), dor); return h > 0 ? sub(p, mul(dor, h)) : p; }, behind = p => low(p[2] < C[2] ? mul(p, C[2] / p[2]) : p); let i = 1;
  for (const [a, f] of [[1, 1.15], [5, 1], [9, 1.05], [13, .95], [17, .82]]) {
    const own = a === finger, Q = P.map(own ? low : behind), r = r0 * f * (own ? 1 : .86); if (!own) limb(i++, Q[a], r, Q[a + 1], r * .95);
    limb(i++, Q[a + 1], r * .92, Q[a + 2], r * .85); limb(i++, Q[a + 2], r * .85, Q[a + 3], r * .72);
  }
}
function fitCanvas() { const W = frame.width, H = frame.height; if (W < 3) return; const k = Math.min(1.5, Math.max(innerWidth / W, innerHeight / H) * Math.min(devicePixelRatio, 2)); renderer.setSize(Math.round(W * k), Math.round(H * k), false); }
addEventListener('resize', fitCanvas);
let fps = 0, lastShown = 0, answer = null, asking = false;
const size = () => [source.videoWidth || source.naturalWidth, source.videoHeight || source.naturalHeight];
function take(W, H) { if (frame.width !== W || frame.height !== H) { frame.width = W; frame.height = H; } fctx.drawImage(source, 0, 0, W, H); }
const masked = () => !tracker.s || !tracker.moving || ++turn % ((tracker.radii[tracker.finger]?.length ?? 0) > 30 ? EVERY * (PHONE ? 6 : 2) : EVERY) === 0;  // once the finger is measured, the mask only checks
function onFrame() {
  const [W, H] = size(); if (!W) return; const t = performance.now(), ts = lastTs = Math.max(lastTs + 1, t); clock = ts / 1000; take(W, H); const got = answer; answer = null; show(got, W, H); ms.all = performance.now() - t;
  if (asking) return; asking = true; const since = tracker.mark();  // this frame goes to the detectors, the next ones do not wait for it
  analyse(W, H, ts, masked()).then(o => { o.since = since; o.ms.wait = performance.now() - t; answer = o; }, e => { console.error(e); tracker.marks = tracker.marks.filter(m => m !== since); }).finally(() => { asking = false; });
}
let shownW = 0, shownH = 0, slotScore = 0;
function show(got, W, H) {
  if (shownW !== W || shownH !== H) { shownW = W; shownH = H; picture.dispose(); picture = dress(new THREE.CanvasTexture(frame)); lens.uniforms.photo.value = picture; fitCanvas(); cam.aspect = W / H; cam.fov = 2 * Math.atan(H / Math.max(W, H) * Math.tan(HFOV * Math.PI / 360)) * 180 / Math.PI; cam.updateProjectionMatrix(); tracker.forget(); }
  if (got) slotScore = got.hands[0]?.score ?? 0; F = step(got, W, H); light(F); place(F); picture.image = frame; picture.needsUpdate = true;
  const u = lens.uniforms; u.on.value = F ? 1 : 0; u.dim.value.set(W, H); u.move.value.set(...move); u.grain.value = noise; u.time.value = (u.time.value + 1) % 64;
  if (F) { const c = project(F.C, F.K), z = Math.min(2 * H, .058 * F.scale * F.K.f / F.C[2] + 2 * Math.hypot(...move) + 8); u.box.value.set(c[0] - z / 2, c[1] - z / 2, z); cam.setViewOffset(W, H, c[0] - z / 2, c[1] - z / 2, z, z); renderer.setRenderTarget(sheet); renderer.clear(); renderer.render(scene, cam); renderer.setRenderTarget(null); } renderer.clear(); renderer.render(back, flat);
  const n = performance.now(); fps = fps * .9 + 100 / Math.max(1, n - lastShown); lastShown = n; window.essai.count = (window.essai.count ?? 0) + 1; say(F ? 'ok' : 'none');
}

// ---------- start, controls ----------
async function openCamera() {
  stream?.getTracks().forEach(t => t.stop());
  if (q.get('video')) { video.src = q.get('video'); video.loop = true; mirror = false; }
  else { stream = await navigator.mediaDevices.getUserMedia({audio: false, video: {facingMode: facing, width: {ideal: 1280}, height: {ideal: 720}, frameRate: {ideal: PHONE ? 30 : 60}}}); video.srcObject = stream; mirror = facing === 'user'; }
  await video.play(); view.style.transform = mirror ? 'scaleX(-1)' : ''; tracker.forget();
}
let running = false;
async function start() {
  go.hidden = true; say('load');
  try {
    if (!testing) await openCamera(); await Promise.all([loadVision(), loadPiece()]); view.hidden = false; $('accueil').hidden = true; if (testing) return replay();
    const cams = (await navigator.mediaDevices?.enumerateDevices?.() ?? []).filter(c => c.kind === 'videoinput'); flip.hidden = cams.length < 2 || !!q.get('video'); running = true;
    const next = () => { if (running) video.requestVideoFrameCallback ? video.requestVideoFrameCallback(tick) : requestAnimationFrame(tick); }, tick = () => { try { onFrame(); } catch (e) { console.error(e); } next(); }; next();
  } catch (e) { console.error(e); stream?.getTracks().forEach(t => t.stop()); go.hidden = false; say(e.name === 'NotAllowedError' ? 'refused' : e.name === 'NotFoundError' ? 'absent' : 'failed'); }
}
go.addEventListener('click', start);
flip.addEventListener('click', async () => { facing = facing === 'user' ? 'environment' : 'user'; try { await openCamera(); } catch { say('absent'); } });
addEventListener('pagehide', () => { running = false; stream?.getTracks().forEach(t => t.stop()); });
view.addEventListener('pointerdown', e => {  // touching a finger moves the ring onto it
  if (!lastL) return; const b = view.getBoundingClientRect(), {L, W, H} = lastL, s = Math.max(b.width / W, b.height / H); let x = (e.clientX - b.left - (b.width - W * s) / 2) / s; const y = (e.clientY - b.top - (b.height - H * s) / 2) / s; if (mirror) x = W - x;
  const D = f => Math.hypot((L[f].x + L[f + 1].x) / 2 * W - x, (L[f].y + L[f + 1].y) / 2 * H - y), f = [5, 9, 13, 17].reduce((a, c) => D(c) < D(a) ? c : a); tracker.wear(f);
});

// ---------- measured replay of numbered stills: ?frames=folder&n=count ----------
const log = []; window.essai = {log, video, state: () => ({ok: !!F, fps, ms, at: F && project(F.C, F.K), size: F ? 2 * F.A * F.K.f / F.C[2] : 0, score: slotScore, sun, force, noise, views: tracker.memory.views.length, doubt: F?.doubt ?? null})};
function record(i) {
  if (!F) return {t: i, ok: false}; const K = F.K, pr = p => [K.f * p[0] / p[2] + K.cx, K.f * p[1] / p[2] + K.cy].map(v => +v.toFixed(2)), O = add(F.C, mul(F.dor, F.lift)), r = .00999 * F.scale;
  const up = norm(sub(mul(O, -1), mul(F.d, dot(mul(O, -1), F.d))));  // side of the band that faces the camera
  return {t: i, ok: true, c: pr(O), v: pr(add(O, mul(up, r))), l0: pr(add(O, mul(F.lat, r))), l1: pr(sub(O, mul(F.lat, r))), mcp: pr(F.P[tracker.finger]), pip: pr(F.P[tracker.finger + 1]), wPx: F.wPx, why: F.bridged ? 'motion' : F.why, A: +(F.A * 1000).toFixed(2), flow: F.flow, up: +dot(F.dor, norm(mul(F.C, -1))).toFixed(2), score: F.bridged ? 0 : 1};
}
async function replay() {
  const dir = q.get('frames'), n = +q.get('n'), i0 = +q.get('from') || 0, shots = new Set((q.get('shots') || '').split(',').map(Number)); window.essai.shots = {};
  if (q.has('masque')) { const G = await (await fetch(q.get('masque'))).json(); replay.g = G; }
  for (let i = i0; i < n; i++) {
    const im = new Image(); im.src = `${dir}/${i}.jpg`; await im.decode(); source = im; clock = i / 30;
    const b = replay.g?.[i - 1]?.box; ignore = b ? (x, y) => { const a = b[4] * Math.PI / 180, dx = x - b[0], dy = y - b[1]; return Math.abs(dx * Math.cos(a) + dy * Math.sin(a)) < b[2] / 2 + 22 && Math.abs(-dx * Math.sin(a) + dy * Math.cos(a)) < b[3] / 2 + 16; } : null;
    try { const [W, H] = size(); take(W, H); const t = performance.now(); lastTs = Math.max(lastTs + 1, t); show(await analyse(W, H, lastTs, masked()), W, H); ms.all = performance.now() - t; log.push({...record(i), ms: +ms.all.toFixed(1), parts: [ms.hand, ms.skin, ms.rest].map(v => +v.toFixed(1))}); if (shots.has(i)) window.essai.shots[i] = view.toDataURL('image/jpeg', .9); } catch (e) { console.error(e); log.push({t: i, ok: false, err: String(e)}); }
  }
  window.essai.done = true;
}
say('ok'); if (testing || q.get('video')) start();
