// Try-on. The picture on show is a few pictures old (`late` in suivi.mjs, a tenth of a second): the eyes have had the time to look at it, and at what comes after it. The ring is in its place on every picture, it never has to catch up.
import * as THREE from '../vendor/three.module.min.js';
import {add, sub, mul, cross, norm, dot, project} from './pose.mjs';
import {Suivi} from './suivi.mjs';
import {OUT, loadLight, readRoom, findLamp} from './lumiere.mjs';
import {Main, fitRing} from './main.mjs';
import {reflect, hands, seen} from './reflets.mjs';
import {Photo} from './photo.mjs';
import {loadJewel} from './bijou.mjs';
import {Room, Shade} from './ombre.mjs';
import {Stones} from './pierre.mjs';
import {CARD, french} from './taille.mjs';

const q = new URLSearchParams(location.search), $ = id => document.getElementById(id), here = f => new URL(f, import.meta.url).href;
const HFOV = +q.get('fov') || 60;         // assumed field of view along the long side of the picture: finger and ring share it, so it mostly cancels
const DET = 960, SMALL = 480;  // long side of what the eyes look at, and of what the motion is read on
const testing = q.has('frames');
const view = $('vue'), note = $('etat'), go = $('commencer'), flip = $('camera'), bars = ['barre', 'cliche', 'mesure'].map($), bar = id => { bars.forEach(b => { b.hidden = b.id !== id; }); $('doigts').hidden = id !== 'barre'; fold(true); }, fold = shut => { $('reglages').hidden = shut; $('regler').setAttribute('aria-expanded', !shut); };
const canvasOf = (w, h, o) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d', o)]; };
const PHONE = matchMedia('(pointer: coarse)').matches || q.has('leger');  // lighter reflections
const [wide, wctx] = canvasOf(2, 2), [small, sctx] = canvasOf(2, 2, {willReadFrequently: true});
const video = Object.assign(document.createElement('video'), {playsInline: true, muted: true});
let source = video, stream = null, facing = matchMedia('(pointer: coarse)').matches ? 'environment' : 'user', mirror = false;
let clock = 0;
const tracker = new Suivi(+q.get('finger') || 13, q.get('tune') ? JSON.parse(q.get('tune')) : {});
// the last pictures of the camera: the motion and the eyes take the newest, the oldest is on show
const roll = Array.from({length: tracker.P.most + 1}, () => { const [c, x] = canvasOf(2, 2); return {c, x, small: null, g: null}; }); let fresh = roll[0], old = roll[tracker.P.late], frame = old.c;

const SAY = {load: 'Un instant, la bague se prépare.', none: 'Montrez le dos de votre main à la caméra.', ok: '', refused: "La caméra n'est pas autorisée dans votre navigateur.", absent: "Aucune caméra n'a été trouvée.", failed: "L'essayage ne peut pas démarrer sur cet appareil.",
  slide: 'Touchez un doigt pour y passer la bague. Glissez-la pour l’ajuster.', hand: 'Posez une carte bancaire dans le cadre et votre main à plat à côté, doigts écartés.', ring: 'Posez une carte bancaire dans le cadre et une bague qui vous va dans le cercle.', still: 'Ne bougez plus.'};
const say = (k, text = SAY[k]) => { if (note.textContent !== text) note.textContent = text; };

// ---------- image ----------
const renderer = new THREE.WebGLRenderer({canvas: view, antialias: true, powerPreference: 'high-performance'});
renderer.toneMapping = THREE.NoToneMapping; renderer.autoClear = false; renderer.setClearColor(0x000000, 0);
const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(40, 16 / 9, .01, 10), back = new THREE.Scene(), flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
// The ring is drawn apart in a square of its own, many points for one pixel, then seen through the visitor's own camera: its blur when the hand moves, its softness, its grain.
const sheet = new THREE.WebGLRenderTarget(PHONE ? 640 : 1024, PHONE ? 640 : 1024, {samples: 4, type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter}), lens = new THREE.ShaderMaterial({depthTest: false, depthWrite: false, toneMapped: false,
  uniforms: {photo: {value: null}, ring: {value: sheet.texture}, veil: {value: null}, move: {value: new THREE.Vector2()}, dim: {value: new THREE.Vector2()}, box: {value: new THREE.Vector3()}, soft: {value: .42}, grain: {value: 0}, time: {value: 0}, on: {value: 0}, fade: {value: 1}},
  vertexShader: 'varying vec2 uv_; void main(){ uv_ = uv; gl_Position = vec4(position.xy, 0., 1.); }',
  fragmentShader: `uniform sampler2D photo, ring, veil; uniform vec2 move, dim; uniform vec3 box; uniform float soft, grain, time, on, fade; varying vec2 uv_;
    vec3 enc(vec3 c){ c = clamp(c, 0., 1.); return mix(1.055 * pow(c, vec3(1. / 2.4)) - .055, c * 12.92, vec3(lessThan(c, vec3(.0031308)))); }
    float hash(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
    vec3 open(vec3 c){ c = min(c, vec3(.985)); return mix(c, .44 + .0784 / (1. - c), step(.72, c)); }  // from the picture to the light, and back
    vec3 shut(vec3 c){ return mix(c, 1. - .0784 / (max(c, vec3(.6)) - .44), step(.72, c)); }
    void main(){
      vec3 back = texture2D(photo, uv_).rgb; vec4 r = vec4(0.);
      vec2 p = vec2(uv_.x, 1. - uv_.y) * dim, q = (p - box.xy) / box.z, gx = dFdx(q) * vec2(1., -1.), gy = dFdy(q) * vec2(1., -1.);  // pixels of the camera, then place in the ring's square and its step from one pixel to the next
      if (on > .5 && all(greaterThan(q, vec2(0.))) && all(lessThan(q, vec2(1.)))) {
        vec3 o = open(back); back *= (shut(o * mix(vec3(1.), textureGrad(veil, vec2(q.x, 1. - q.y), gx, gy).rgb, fade)) + 1e-4) / (shut(o) + 1e-4);
        vec2 side = normalize(vec2(-move.y, move.x) + vec2(1e-6, 0.)); vec2 along = vec2(side.y, -side.x); float w = 0.;
        for (int i = -4; i <= 4; i++) { float t = float(i) / 8.; for (int j = -1; j <= 1; j++) { float k = j == 0 ? 1. : .55; r += k * textureGrad(ring, vec2(q.x, 1. - q.y) + (move * t + side * float(j) * soft + along * soft * t * 1.6) * vec2(1., -1.) / box.z, gx, gy); w += k; } } r *= fade / w;
        if (r.a > .003) { vec3 c = shut(r.rgb / r.a); float g = hash(floor(p) + time) + hash(floor(p) + time + 17.) - 1.; r.rgb = c * r.a; back = back * (1. - r.a) + r.rgb; gl_FragColor = vec4(enc(back) + g * grain * r.a, 1.); return; }
      }
      gl_FragColor = vec4(enc(back), 1.);
    }`});
let picture = new THREE.CanvasTexture(frame); back.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), lens)); lens.uniforms.photo.value = picture;
const dress = t => Object.assign(t, {colorSpace: THREE.SRGBColorSpace, minFilter: THREE.LinearFilter, generateMipmaps: false}); dress(picture);

// What the silver sees: the light of the whole room as our reader understands it; in front the details of the picture, behind the camera
// the light and dark of a real room; the main lamp as a clear shape where it stands. The hand close to it is seen apart (reflets.mjs).
const pmrem = new THREE.PMREMGenerator(renderer), [env, ectx] = canvasOf(128, 128), envTex = new THREE.CanvasTexture(env), relief = new THREE.DataTexture(new Uint8Array(128 * 64).fill(128), 128, 64, THREE.RedFormat); Object.assign(envTex, {colorSpace: THREE.SRGBColorSpace, wrapS: THREE.MirroredRepeatWrapping, wrapT: THREE.MirroredRepeatWrapping, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true}); Object.assign(relief, {wrapS: THREE.RepeatWrapping, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, needsUpdate: true});
const three = p => new THREE.Vector3(p[0], -p[1], -p[2]), sky = new THREE.ShaderMaterial({side: THREE.BackSide, toneMapped: false, uniforms: {map: {value: envTex}, relief: {value: relief}, span: {value: new THREE.Vector2(1, 1)}, at: {value: OUT.map(three)}, room: {value: OUT.map(() => new THREE.Vector3(.4, .4, .4))}, lamp: {value: new THREE.Vector3(0, 1, .4)}, over: {value: new THREE.Vector3()}},
  vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
  fragmentShader: `uniform sampler2D map, relief; uniform vec2 span; uniform vec3 at[32], room[32], lamp, over; varying vec3 d;
    void main(){ vec3 n = normalize(d), s = vec3(0.); float w = 0.; for (int i = 0; i < 32; i++) { float k = exp(14. * (dot(n, at[i]) - 1.)); s += k * room[i]; w += k; } s /= w;
      float l = dot(n, lamp); s = max(s - over * exp(14. * (l - 1.)), s * .12);
      float front = smoothstep(-.1, .45, -n.z); vec2 u = .5 + n.xy / max(-n.z, .3) * span;
      vec3 c = textureLod(map, u, 0.).rgb, a = textureLod(map, u, 5.).rgb; float y = dot(c, vec3(.21, .72, .07)); c *= 1. + 3. * smoothstep(.55, 1., y);
      s *= mix(vec3(exp2((textureLod(relief, vec2(atan(n.x, -n.z) / 6.28319, acos(clamp(n.y, -1., 1.)) / 3.14159), 0.).r * 255. - 128.) / 32.)), clamp((c + .03) / (a * 1.25 + .03), .2, 5.), front);
      s += over * 2.4 * smoothstep(.955, .982, l);
      gl_FragColor = vec4(s, 1.); }`});
const space = new THREE.Scene(); space.add(new THREE.Mesh(new THREE.SphereGeometry(5, 48, 24), sky));
let envRT = null, envAge = 99, room = null; const tone = [.4, .2, .14];
const lin = v => (v / 255) ** 2.2;
function light(F) {  // read on this very frame, believed slowly: a lamp does not move
  if (++envAge < (F && !room ? 3 : PHONE ? 30 : 12) && envRT || !F && envRT) return; envAge = 0;
  if (F && old.small) { const {d, w, k} = old.small, r = readRoom(hand, F.P, F.A * F.K.f / F.C[2] * k, d, w, d.length / 4 / w, F.K.f * k, F.K.cx * k, F.K.cy * k); if (r) { const g = room ? .25 : 1; room = room ? room.map((v, i) => v + (r.room[i] - v) * g) : r.room; r.tone.forEach((v, q) => { tone[q] += (v - tone[q]) * g; }); } }
  ectx.filter = 'blur(1.5px)'; ectx.drawImage(frame, 0, 0, 128, 128); envTex.needsUpdate = true;
  const u = sky.uniforms, t = 2 * Math.tan(HFOV * Math.PI / 360), m = Math.max(frame.width, frame.height); u.span.value.set(m / frame.width / t, m / frame.height / t); if (room) { const L = findLamp(room); u.lamp.value.copy(V(L.dir)); u.over.value.set(...L.over); u.room.value.forEach((v, i) => v.set(L.E[3 * i], L.E[3 * i + 1], L.E[3 * i + 2])); }
  // the colour of the skin itself: what the camera sees of it, over the light that falls on its side
  const E = [0, 0, 0]; let w = 0; OUT.forEach((o, i) => { const g = Math.max(0, -o[2]); w += g; for (let q = 0; q < 3; q++) E[q] += g * u.room.value[i].getComponent(q); }); seen.flesh.value.set(...tone.map((v, q) => Math.min(1.2, v * w / Math.max(E[q], 1e-3)))); seen.tone.value.set(...tone); seen.photo.value = envTex; seen.span.value.copy(u.span.value);
  room3.draw(renderer); const rt = pmrem.fromScene(space, .008, .1, 20, {size: PHONE ? 128 : 256}); scene.environment = rt.texture; envRT?.dispose(); envRT = rt;
}

// ---------- what hides the ring, and its shadow ----------
// the visitor's hand in 3D: it hides the ring where the ring passes behind a finger, and carries its shadow
let hand = null; const handGeo = new THREE.BufferGeometry(), hidden = new THREE.Mesh(handGeo, new THREE.MeshBasicMaterial({colorWrite: false, side: THREE.DoubleSide})); hidden.renderOrder = -1;
hidden.matrixAutoUpdate = false; hidden.frustumCulled = false; hidden.visible = false; hidden.matrix.makeRotationX(Math.PI); scene.add(hidden);  // OpenCV camera to three
const room3 = new Room(sky), shadow = new Shade(handGeo, PHONE ? 256 : 512, {sky, far: room3.texture, flesh: seen.flesh}), toRing = new THREE.Matrix4(); lens.uniforms.veil.value = shadow.texture;
const V = p => new THREE.Vector3(p[0], -p[1], -p[2]);  // OpenCV camera to three
const frameOf = (m, x, y, z, o, sx, sy, sz) => m.makeBasis(V(x).multiplyScalar(sx), V(y).multiplyScalar(sy), V(z).multiplyScalar(sz)).setPosition(V(o));
let jewel = null, ring = null, stones = null, name = 'bague'; const sizes = {};
async function loadPiece() {
  hand = await Main.load(here('./main.bin')); handGeo.setIndex(new THREE.BufferAttribute(hand.tri, 1)); for (const [n, a] of [['position', hand.pos], ['normal', hand.nor]]) handGeo.setAttribute(n, new THREE.BufferAttribute(a, 3).setUsage(THREE.DynamicDrawUsage));
  const file = new URL(q.get('bague') ?? document.documentElement.dataset.bague, location.href); if (file.origin !== location.origin) throw new Error('bague');  // the ring named by the page, or another one of this site
  jewel = (await loadJewel(file.href)).dress(renderer); name = file.pathname.split('/').pop().replace(/\.glb$/, ''); shadow.wear(jewel); seen.wrap.value.copy(jewel.wrap); ring = jewel.ring; ring.matrixAutoUpdate = false; ring.visible = false; ring.traverse(o => { o.frustumCulled = false; });
  for (const {of: m} of jewel.matters) { m.onBeforeCompile = s => { reflect(s); s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', 'outgoingLight = min(outgoingLight, vec3(2.2)); if (!(dot(outgoingLight, vec3(1.)) >= 0.)) outgoingLight = vec3(0.);\n#include <opaque_fragment>'); }; m.needsUpdate = true; }  // single pixels too bright or without a value never reach the picture
  if (jewel.clear) stones = new Stones(jewel, {sky, far: room3.texture}); scene.add(ring);
}

// ---------- vision ----------
let eyes = null;  // our two eyes, in their own thread
function openEyes() {
  const w = new Worker(here('./vision.js' + (q.get('voie') ? '?voie=' + encodeURIComponent(q.get('voie')) : '')), {type: 'module'}), wait = new Map(); let n = 0;
  return new Promise((ok, no) => {
    w.onerror = e => no(new Error(e.message || 'vision'));
    w.onmessage = ({data}) => { if (data.ready) ok({road: data.road, ask(image, q, soon, free) { const id = n++; w.postMessage({id, image, q}, [image]); return new Promise(done => wait.set(id, {done, soon, free, whole: q.whole})); }}); else if (data.failed) no(new Error(data.failed)); else { const a = wait.get(data.id); if (data.free) return a.free?.(data.chip); if (data.quick) a.soon(data); if (!data.quick || !a.whole) { a.done(data); wait.delete(data.id); } } };  // the quick look is told as soon as it is there
  });
}
const once = f => { let p = null; return () => p ??= f().catch(e => { p = null; throw e; }); };  // a failed loading can be asked again
const lensOf = (W, H) => ({f: Math.max(W, H) / 2 / Math.tan(HFOV * Math.PI / 360), cx: W / 2, cy: H / 2});
const prepare = once(async () => {
  const seen = async () => { const t = await openEyes(), [c, x] = canvasOf(960, 540); x.fillRect(0, 0, 960, 540); for (let i = 0; i < 3; i++) await t.ask(await createImageBitmap(c), {finger: 13, W: 1280, H: 720, K: lensOf(1280, 720), s: .75, whole: true}); eyes = t; };  // the first readings are slow: they are behind us before the camera opens
  await Promise.all([seen(), loadPiece(), loadLight(here('./lumiere.json')).then(r => { relief.image.data.set(r); relief.needsUpdate = true; })]);
});
// what the eyes say of the newest picture: `tell` is given the quick look at the finger, then, if `whole`, the look at the whole hand
async function analyse(W, H, whole, tell, free) {
  const since = tracker.mark(), known = gauge ? null : tracker.guess(W, H); if (!known && !whole) return;
  const k = gauge ? 1 : Math.min(1, DET / Math.max(W, H)), w = Math.round(W * k), h = Math.round(H * k); if (wide.width !== w || wide.height !== h) { wide.width = w; wide.height = h; } wctx.drawImage(fresh.c, 0, 0, w, h);
  const r = await eyes.ask(await createImageBitmap(wide), {finger: tracker.finger, W, H, K: lensOf(W, H), s: w / W, known, whole, size: gauge?.ask(W, H)}, a => tell({since, quick: a.quick, ms: {quick: a.ms}}), free); if (whole) tell({since, hands: r.out, ms: {hand: r.ms, eye: r.eye}, size: r.size});
}
// ---------- one frame ----------
let lastL = null, F = null, ignore = null, ms = {}, sharp = 0, noise = .004, was = null;
function step(got, W, H) {
  const K = lensOf(W, H), t0 = performance.now(), k = SMALL / Math.max(W, H), w = Math.round(W * k), h = Math.round(H * k); if (small.width !== w || small.height !== h) { small.width = w; small.height = h; was = null; }
  sctx.drawImage(fresh.c, 0, 0, w, h); const px = sctx.getImageData(0, 0, w, h).data, g = new Float32Array(w * h); for (let i = 0, j = 0; i < g.length; i++, j += 4) { g[i] = .3 * px[j] + .59 * px[j + 1] + .11 * px[j + 2]; } fresh.small = {d: px, w, k}; fresh.g = g;
  const s = tracker.step({looks: got, gray: g, w, h, W, H, K, clock, hidden: ignore}), all = got.find(a => a.hands); ms = Object.assign({}, ms, ...got.map(a => a.ms), {rest: performance.now() - t0});
  if (all) lastL = all.hands[0] && {L: all.hands[0].lm, W, H};
  // the grain of this camera: what changes between two pictures where nothing moves
  if (was) { const D = []; for (let i = 7; i < g.length; i += 641) D.push(Math.abs(g[i] - was[i])); D.sort((a, b) => a - b); noise += (Math.min(.03, D[D.length >> 2] / 255 * 2.4) - noise) * .05; } was = g;
  if (!s) { move = [0, 0]; return null; }
  // how much the moving hand is blurred in this picture, against how sharp it is when still
  const c = project(s.C, K), cx = Math.round(c[0] * k), cy = Math.round(c[1] * k), R = Math.max(12, Math.min(60, Math.round(.03 * K.f / s.C[2] * k))), G = old.g ?? g; let e = 0, n = 0;
  for (let y = Math.max(1, cy - R); y < Math.min(h - 1, cy + R); y += 2) for (let x = Math.max(1, cx - R); x < Math.min(w - 1, cx + R); x += 2) { const i = y * w + x; e += Math.abs(4 * G[i] - G[i - 1] - G[i + 1] - G[i - w] - G[i + w]); n++; }
  e /= n || 1; sharp = Math.max(e, sharp * .995); const v = F ? sub([...c, 0], [...project((F.bare ?? F).C, F.K), 0]) : [0, 0], lost = Math.max(0, Math.min(1, 1.6 * (1 - e / (sharp || 1)) - .3)); move = [v[0] * .7 * lost, v[1] * .7 * lost];
  const z = sizes[tracker.finger] ??= fitRing(jewel.bore, hand.seats[tracker.finger].outline, -.012);  // solved once for a finger, then it grows with it; the skin gives way a little
  const {along, round} = held[tracker.finger] ?? WORN, c1 = Math.cos(round), s1 = Math.sin(round);
  return {...s, scale: z.scale * s.A * (1 + STEP * wider), lift: z.lift * s.A, bare: s, C: add(s.C, mul(s.d, along * s.len)), lat: sub(mul(s.lat, c1), mul(s.dor, s1)), dor: add(mul(s.dor, c1), mul(s.lat, s1))};
}
// The visitor's own place for the ring: along the finger (share of its first bone) and round it. Kept in the measures of the finger, it stays there whatever the hand does.
const STEP = .02; let wider = 0;  // the visitor's own size, over or under the one that fits: one step is about one French size (1 mm round)
const held = {}, WORN = {along: .06, round: 0}, REACH = [-.16, .36];  // worn rings sit a little above the skin between the fingers (measured on ten real hands)
function slide(dx, dy) {  // pixels of the camera
  const h = held[tracker.finger] ??= {...WORN}, {C, d, len, scale, K} = F, px = K.f / C[2], up = norm(sub(mul(C, -1), mul(d, -dot(C, d)))), turn = cross(d, up), D = Math.hypot(d[0], d[1]), T = Math.hypot(turn[0], turn[1]);
  h.along = Math.max(REACH[0], Math.min(REACH[1], h.along + (dx * d[0] + dy * d[1]) / Math.max(.4, D) ** 2 / (len * px))); h.round = (h.round + (dx * turn[0] + dy * turn[1]) / Math.max(.4, T) ** 2 / (.012 * scale * px)) % (2 * Math.PI);
}
let move = [0, 0];
function place(F) {
  ring.visible = hidden.visible = !!F; if (!F) return;
  const {C, d, lat, dor, scale: s} = F, O = add(C, mul(dor, F.lift));
  // the finger direction is the ring's -Y or +Y; the cage always points away from the palm
  frameOf(ring.matrix, lat, d, cross(lat, d), O, s, s, s); ring.matrixWorldNeedsUpdate = true;
  hand.pose(F.P, F.side, {finger: tracker.finger, d, A: F.A, ...(({C, lat, dor}) => ({C, lat, dor}))(F.bare ?? F)}); handGeo.attributes.position.needsUpdate = handGeo.attributes.normal.needsUpdate = true;
  toRing.copy(ring.matrix).invert(); seen.toRing.value.copy(toRing); stones?.follow(ring.matrix); seen.under.value.copy(V(mul(dor, -1))); hands(hand, O);
}
function fitCanvas() { const W = frame.width, H = frame.height; if (W < 3) return; const k = Math.min(1.5, Math.max(innerWidth / W, innerHeight / H) * Math.min(devicePixelRatio, 2)); renderer.setSize(Math.round(W * k), Math.round(H * k), false); }
addEventListener('resize', fitCanvas);
let fps = 0, lastShown = 0, answers = [], asking = 0, chip = 30;
const size = () => [source.videoWidth || source.naturalWidth, source.videoHeight || source.naturalHeight];
function take(W, H) { fresh = roll.pop(); roll.unshift(fresh); const first = fresh.c.width !== W || fresh.c.height !== H; for (const r of first ? roll : [fresh]) { if (first) Object.assign(r.c, {width: W, height: H}); r.x.drawImage(source, 0, 0, W, H); r.small = r.g = null; } old = roll[tracker.P.late]; frame = old.c; }
function onFrame() {
  if (still) return;  // a photo is on show
  const [W, H] = size(); if (!W) return; const t = performance.now(); clock = t / 1000; take(W, H); const got = answers; answers = []; show(got, W, H); ms.all = performance.now() - t;
  // Two whole looks at a time: while the graphics chip reads one, the processor finishes the other, and as many pictures as possible are looked at: that is what keeps the ring in place. For a very slow chip none waits in line, or its answers would come too late to serve. Between two of them the finger alone is looked at
  const whole = asking < (chip < 80 ? 2 : 1); let mine = whole; if (whole) asking++; const free = took => { if (took) chip += .15 * (Math.min(200, took) - chip); if (mine) { mine = false; asking--; } };
  analyse(W, H, whole, a => { if (a.hands) { a.ms.wait = performance.now() - t; if (!testing) tracker.answered(a.since); } answers.push(a); }, free).catch(e => console.error(e)).finally(() => free());
}
let shownW = 0, shownH = 0, slotScore = 0;
function show(got, W, H) {
  if (shownW !== W || shownH !== H) { shownW = W; shownH = H; picture.dispose(); picture = dress(new THREE.CanvasTexture(frame)); lens.uniforms.photo.value = picture; fitCanvas(); cam.aspect = W / H; cam.fov = 2 * Math.atan(H / Math.max(W, H) * Math.tan(HFOV * Math.PI / 360)) * 180 / Math.PI; cam.updateProjectionMatrix(); tracker.forget(); }
  const all = got.find(a => a.hands); if (all) slotScore = all.hands[0]?.score ?? 0; F = step(got, W, H); if (gauge) { if (all) gauge.read(all, W, H); F = null; } if (window.forced) F = window.forced(F, W, H); place(F); light(F); picture.image = frame; picture.needsUpdate = true;
  const u = lens.uniforms; u.on.value = F ? 1 : 0; u.fade.value = F?.fade ?? 1; u.dim.value.set(W, H); u.move.value.set(...move); u.grain.value = noise; u.time.value = (u.time.value + 1) % 64;
  if (F) { const c = project(F.C, F.K), px = F.K.f / F.C[2], z = Math.min(2 * H, 2 * (jewel.reach + .006) * F.scale * px + 2 * Math.hypot(...move) + 8); u.box.value.set(c[0] - z / 2, c[1] - z / 2, z); cam.setViewOffset(W, H, c[0] - z / 2, c[1] - z / 2, z, z); shadow.draw(renderer, cam, toRing, .00055 * px / z); renderer.setRenderTarget(sheet); renderer.clear(); renderer.render(scene, cam); renderer.setRenderTarget(null); } renderer.clear(); renderer.render(back, flat);
  const n = performance.now(); fps = fps * .9 + 100 / Math.max(1, n - lastShown); lastShown = n; window.essai.count = (window.essai.count ?? 0) + 1; if (F) { hinted ||= n; there = n; } if (q.has('info')) say('', `${eyes.road} · ${Math.round(fps)} images/s · regard ${Math.round(ms.hand ?? 0)} ms, réponse ${Math.round(ms.wait ?? 0)} ms, attente ${tracker.P.late} · ${W} × ${H}`); else if (!gauge) say(F ? n - hinted < 5000 ? 'slide' : 'ok' : n - there < 900 ? 'ok' : 'none');  // while the ring goes from one finger to another, nothing is said
}
let hinted = 0, there = 0;

// ---------- the photo ----------
// The picture on show stops; the ring in it is drawn again ray by ray and gets finer at every pass.
let photo = null, still = false;
const PASSES = 220;
async function shoot(passes = PASSES) {
  if (!F || still) return false; still = true; const W = frame.width, H = frame.height, u = lens.uniforms, live = {ring: u.ring.value, veil: u.veil.value};
  photo ??= new Photo(renderer, jewel, {sky, far: room3.texture, flesh: seen.flesh}); const k = view.width / W; photo.start({hand, F, matrix: ring.matrix, picture, box: u.box.value, W, H, size: Math.min(PHONE ? 768 : 1024, Math.max(256, Math.round(u.box.value.z * k * 1.25)))});
  let many = 1, last = performance.now();
  while (still && photo.n < passes) {
    for (let i = 0; i < many && photo.n < passes; i++) photo.pass();
    if (photo.n > 12) { const t = photo.finish(live.ring); u.ring.value = t.ring; u.veil.value = t.veil; renderer.clear(); renderer.render(back, flat); }
    await new Promise(r => requestAnimationFrame(r)); const n = performance.now(), d = n - last; last = n; many = Math.max(1, Math.min(16, d < 22 ? many + 1 : d > 40 ? many >> 1 : many));
  }
  shoot.live = live; renderer.clear(); renderer.render(back, flat); return still;
}
function resume() { still = false; if (shoot.live) { lens.uniforms.ring.value = shoot.live.ring; lens.uniforms.veil.value = shoot.live.veil; shoot.live = null; } }

// ---------- the size ----------
// A bank card lies in the frame drawn on the picture: it gives the scale. Then the finger is measured, or a ring that already fits. Nothing leaves the device.
let gauge = null;
class Gauge {
  constructor(ring) { this.ring = ring; this.got = []; this.lost = 0; this.right = 0; this.corners = null; say('', SAY[ring ? 'ring' : 'hand']); }
  // where the card is expected, and the ring: pixels of the camera, inside what the screen shows of it
  places(W, H) { const s = Math.max(innerWidth / W, innerHeight / H), w = Math.min(W, innerWidth / s), h = Math.min(H, innerHeight / s), px = Math.min(3.5, w / 185, h / 200), a = CARD[1] * 500 * px, b = CARD[0] * 500 * px, side = this.right > 2 ? 1 : -1, x = W / 2 + side * (w / 2 - a - .045 * w), y = H / 2 - .06 * h; return {card: [[x - a, y - b], [x + a, y - b], [x + a, y + b], [x - a, y + b]], at: [W / 2 - side * w * .2, y], r: 13 * px}; }
  ask(W, H) { const p = this.places(W, H); return {card: this.corners ?? p.card, ring: this.ring ? this.spot ?? p.at : null}; }
  read({size, hands}, W, H) {
    if (hands[0]) this.right += hands[0].side < .5 ? 1 : -1; this.right = Math.max(-6, Math.min(6, this.right)); this.corners = size?.card ?? null; this.spot = size?.ring?.at ?? null;
    const v = this.ring ? size?.ring?.sure > .5 && size.ring.round : size?.base && size?.knuckle && french(size.base.w, size.knuckle.w); if (v > 38 && v < 76) { this.got.push(v); this.lost = 0; if (this.got.length > 40) this.got.shift(); } else if (++this.lost > 25) { this.got = []; this.lost = 0; }
    const G = this.got.slice().sort((a, b) => a - b), m = G[G.length >> 1], off = G.map(v => Math.abs(v - m)).sort((a, b) => a - b)[G.length >> 1]; this.size = G.length >= 10 && off < .8 ? m : null;
    say('', this.size ? this.ring ? `Cette bague fait une taille ${Math.round(m)}.` : `Taille ${Math.round(m)}, à deux près. Pour la taille exacte, mesurez une bague qui vous va.` : G.length > 2 ? SAY.still : SAY[this.ring ? 'ring' : 'hand']); this.draw(W, H);
  }
  draw(W, H) { const p = this.places(W, H), c = this.corners ?? p.card, box = $('cadre'); box.setAttribute('viewBox', `0 0 ${W} ${H}`); box.style.transform = view.style.transform; box.dataset.found = !!this.corners; const near = (a, b) => { const t = CARD[2] / Math.hypot(b[0] - a[0], b[1] - a[1]) * Math.hypot(c[1][0] - c[0][0], c[1][1] - c[0][1]) / Math.min(CARD[1], CARD[0]); return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t].map(v => v.toFixed(1)).join(' '); }; box.firstElementChild.setAttribute('d', c.map((q, i) => `${i ? 'L' : 'M'}${near(q, c[(i + 3) % 4])}Q${q.map(v => v.toFixed(1)).join(' ')} ${near(q, c[(i + 1) % 4])}`).join('') + 'Z'); const o = box.lastElementChild, at = this.spot ?? p.at; o.setAttribute('cx', at[0]); o.setAttribute('cy', at[1]); o.setAttribute('r', this.ring ? p.r : 0); }
}
function measure(ring) { gauge = new Gauge(ring); bar('mesure'); $('cadre').toggleAttribute('hidden', false); $('par-main').setAttribute('aria-pressed', !ring); $('par-bague').setAttribute('aria-pressed', ring); if (frame.width > 3) gauge.draw(frame.width, frame.height); }
$('taille').addEventListener('click', async () => { if (facing !== 'environment' && PHONE && !q.get('video')) { facing = 'environment'; await openCamera().catch(() => {}); } measure(false); });
$('par-main').addEventListener('click', () => measure(false)); $('par-bague').addEventListener('click', () => measure(true));
$('fermer').addEventListener('click', () => { gauge = null; $('cadre').toggleAttribute('hidden', true); bar('barre'); tracker.forget(); });

// ---------- the photo, kept ----------
let shooting = null;
$('photo').addEventListener('click', () => { if (!F) return; say('ok'); bar('cliche'); shooting = shoot(); });
$('reprendre').addEventListener('click', () => { resume(); bar('barre'); });
$('garder').addEventListener('click', async () => {
  await shooting; const [c, x] = canvasOf(view.width, view.height); if (mirror) { x.translate(c.width, 0); x.scale(-1, 1); } renderer.clear(); renderer.render(back, flat); x.drawImage(view, 0, 0);
  const b = await new Promise(r => c.toBlob(r, 'image/jpeg', .95)), f = new File([b], `${name}.jpg`, {type: 'image/jpeg'}); if (PHONE && navigator.canShare?.({files: [f]})) return navigator.share({files: [f]}).catch(() => {});
  const a = Object.assign(document.createElement('a'), {href: URL.createObjectURL(f), download: f.name}); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 9000);
});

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
    if (!testing) await openCamera(); await prepare(); window.jouet?.then(r => r?.dispose()); view.hidden = false; $('accueil').hidden = true; if (testing) return replay();
    const cams = (await navigator.mediaDevices?.enumerateDevices?.() ?? []).filter(c => c.kind === 'videoinput'); flip.hidden = cams.length < 2 || !!q.get('video'); bar('barre'); running = true;
    const next = () => { if (running) video.requestVideoFrameCallback ? video.requestVideoFrameCallback(tick) : requestAnimationFrame(tick); }, tick = () => { try { onFrame(); } catch (e) { console.error(e); } next(); }; next();
  } catch (e) { console.error(e); stream?.getTracks().forEach(t => t.stop()); go.hidden = false; say(e.name === 'NotAllowedError' ? 'refused' : e.name === 'NotFoundError' ? 'absent' : 'failed'); }
}
go.addEventListener('click', start);
flip.addEventListener('click', async () => { facing = facing === 'user' ? 'environment' : 'user'; try { await openCamera(); } catch { say('absent'); } });
addEventListener('pagehide', () => { running = false; stream?.getTracks().forEach(t => t.stop()); });
// The ring follows the finger that drags it; a touch on another finger moves it there.
const spot = e => { const b = view.getBoundingClientRect(), W = frame.width, H = frame.height, s = Math.max(b.width / W, b.height / H), x = (e.clientX - b.left - (b.width - W * s) / 2) / s; return {x: mirror ? W - x : x, y: (e.clientY - b.top - (b.height - H * s) / 2) / s, s}; };
const onRing = p => { if (!F) return false; const c = project(F.C, F.K); return Math.hypot(c[0] - p.x, c[1] - p.y) < Math.max(26 / p.s, .017 * F.scale * F.K.f / F.C[2]); };
let drag = null;
// the finger that wears the ring, and how wide the ring is
const FINGERS = [5, 9, 13], picks = [...document.querySelectorAll('[data-doigt]')];
function wear(f) { tracker.wear(f); picks.forEach(b => b.setAttribute('aria-pressed', +b.dataset.doigt === f)); }
function widen(n) { wider = Math.max(-4, Math.min(8, n)); const by = `${wider > 0 ? '+' : '−'}${Math.abs(wider)}`; $('tour').value = wider ? by : 'Ajustée'; $('moins').disabled = wider === -4; $('plus').disabled = wider === 8; $('regler').textContent = wider ? `Taille ${by}` : 'Taille'; }
picks.forEach(b => b.addEventListener('click', () => wear(+b.dataset.doigt))); $('moins').addEventListener('click', () => widen(wider - 1)); $('plus').addEventListener('click', () => widen(wider + 1)); wear(tracker.finger); widen(0);
$('regler').addEventListener('click', () => fold(!$('reglages').hidden));
// The finger under a touch: the nearest of the five, from its root to its tip; nothing when the touch is beside the hand
function fingerAt(p) {
  if (!lastL) return null; const {L, W, H} = lastL, P = L.map(q => [q.x * W, q.y * H]), far = (a, b) => { const x = b[0] - a[0], y = b[1] - a[1], t = Math.max(0, Math.min(1, ((p.x - a[0]) * x + (p.y - a[1]) * y) / (x * x + y * y || 1))); return Math.hypot(a[0] + t * x - p.x, a[1] + t * y - p.y); }, D = f => Math.min(...(f === 1 ? [1, 2] : [0, 1, 2]).map(k => far(P[f + k], P[f + k + 1])));
  const f = [1, 5, 9, 13, 17].reduce((a, c) => D(c) < D(a) ? c : a), hand = Math.hypot(P[9][0] - P[0][0], P[9][1] - P[0][1]); return D(f) < Math.max(24 / p.s, .22 * hand) && FINGERS.includes(f) ? f : null;
}
// A touch puts the ring on that finger; a slide that begins on the ring moves the ring
let touch = null;
view.addEventListener('pointerdown', e => { if (still || !e.isPrimary) return; const p = spot(e); touch = {x: e.clientX, y: e.clientY, p, ring: onRing(p)}; view.setPointerCapture(e.pointerId); if (touch.ring) view.style.cursor = 'grabbing'; });
view.addEventListener('pointermove', e => { const p = spot(e); if (!touch) { view.style.cursor = onRing(p) ? 'grab' : fingerAt(p) ? 'pointer' : ''; return; } if (!drag && Math.hypot(e.clientX - touch.x, e.clientY - touch.y) > 9) { touch.moved = true; if (touch.ring) drag = touch.p; } if (drag) { if (F) slide(p.x - drag.x, p.y - drag.y); drag = p; } });
view.addEventListener('pointerup', () => { if (touch && !touch.moved) { const f = fingerAt(touch.p); if (f) wear(f); fold(true); } });
for (const n of ['pointerup', 'pointercancel']) view.addEventListener(n, () => { drag = touch = null; view.style.cursor = ''; });

// ---------- measured replay of numbered stills: ?frames=folder&n=count ----------
const log = []; window.essai = {log, video, shoot, resume, state: () => ({ok: !!F, fps, ms, at: F && project(F.C, F.K), size: F ? 2 * F.A * F.K.f / F.C[2] : 0, score: slotScore, noise, room: room && Array.from(room), looks: tracker.past.filter(e => e.M).length, doubt: F?.doubt ?? null, scale: F ? F.scale / (F.bare ?? F).A : 0, held: {...held[tracker.finger]}, finger: tracker.finger, road: eyes?.road, late: tracker.P.late, chip})};
function record(i) {
  if (!F) return {t: i, ok: false}; const K = F.K, pr = p => [K.f * p[0] / p[2] + K.cx, K.f * p[1] / p[2] + K.cy].map(v => +v.toFixed(2)), O = add(F.C, mul(F.dor, F.lift)), r = .00999 * F.scale;
  const up = norm(sub(mul(O, -1), mul(F.d, dot(mul(O, -1), F.d))));  // side of the band that faces the camera
  return {t: i, ok: true, c: pr(O), v: pr(add(O, mul(up, r))), l0: pr(add(O, mul(F.lat, r))), l1: pr(sub(O, mul(F.lat, r))), mcp: pr(F.P[tracker.finger]), pip: pr(F.P[tracker.finger + 1]), C: (F.bare ?? F).C, d: F.d, dor: (F.bare ?? F).dor, w: 2 * F.A * F.K.f / F.C[2], doubt: +(F.doubt ?? 0).toFixed(3), side: F.side, px: +(2 * F.A * F.K.f / F.C[2]).toFixed(1), flow: F.flow, up: +dot(F.dor, norm(mul(F.C, -1))).toFixed(2), score: F.bridged ? 0 : 1};
}
async function replay() {
  const dir = q.get('frames'), n = +q.get('n'), i0 = +q.get('from') || 0, shots = new Set((q.get('shots') || '').split(',').map(Number)); window.essai.shots = {}; const late = +q.get('late') || 2, every = +q.get('every') || late; let queue = [], free = i0;  // late: the reader answers that many pictures after, like in real life; the quick look is there for the next one
  if (q.has('masque')) { const G = await (await fetch(q.get('masque'))).json(); replay.g = G; }
  for (let i = i0; i < n; i++) {
    const im = new Image(); im.src = `${dir}/${i}.jpg`; await im.decode(); source = im; clock = i / 30;
    const b = replay.g?.[i - 1]?.box; ignore = b ? (x, y) => { const a = b[4] * Math.PI / 180, dx = x - b[0], dy = y - b[1]; return Math.abs(dx * Math.cos(a) + dy * Math.sin(a)) < b[2] / 2 + 22 && Math.abs(-dx * Math.sin(a) + dy * Math.cos(a)) < b[3] / 2 + 16; } : null;
    try { const [W, H] = size(); take(W, H); const t = performance.now(); const got = queue.filter(a => a.due <= i); queue = queue.filter(a => a.due > i); show(got, W, H); const at = i - tracker.P.late, shot = shots.has(at) && view.toDataURL('image/jpeg', .9); const whole = i >= free; if (whole) free = i + every; await analyse(W, H, whole, a => queue.push({...a, due: i + (a.hands ? late : 1)})); window.ondetect?.(i, queue.at(-1)); ms.all = performance.now() - t; log.push({...record(at), ms: +ms.all.toFixed(1), parts: [ms.hand, ms.eye, ms.rest].map(v => +(v ?? 0).toFixed(1))}); if (shot) { window.essai.shots[at] = shot; if (q.has('photo')) { await shoot(+q.get('photo') || PASSES); window.essai.shots[at + 'p'] = view.toDataURL('image/jpeg', .92); } window.onshot?.(at, F, hand, frame); if (q.has('photo')) resume(); } } catch (e) { console.error(e); log.push({t: i, ok: false, err: String(e)}); }
  }
  window.essai.done = true;
}
say('ok'); if (testing || q.get('video')) start();
else if (!navigator.connection?.saveData) window.jouet?.then(() => (window.requestIdleCallback ?? setTimeout)(() => prepare().catch(e => console.warn(e))));  // everything heavy arrives while the visitor turns the ring
