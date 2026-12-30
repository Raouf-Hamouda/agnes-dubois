// "L'éloge du vide" in 3D, for a web page. No CDN, no build step.
//   import {mountRing} from './bague.js';
//   const ring = await mountRing(element, {progress: 0});
//   ring.setProgress(0.5);   // the metal is drawn along its line, the bead arrives last
//   ring.dispose();
// The background is transparent and the ring fits its container. Drag, touch or arrow keys turn it.
import * as THREE from './vendor/three.module.min.js';
import {bille} from '../js/bille.js?v=1798629610';
import {hardware, watch} from '../js/gpu.js?v=1798629610';
import {orbit, tour, grip} from '../js/orbite.js?v=1798629610';
import {pousse} from '../js/pousse.js?v=1798629610';
import {MeshoptDecoder} from '../js/meshopt.js?v=1798629610';
import {GLTFLoader} from './vendor/GLTFLoader.js';

const here = f => new URL(f, import.meta.url).href;
const CENTRE = new THREE.Vector3(0, 0, .0064);  // middle of the ring, metres
const RADIUS = .0195;                           // sphere that holds it at every angle

// A photographer's table: white room, two window panes, darker floor and a dark flag that gives the silver its edge.
export function studio(renderer) {
  const s = new THREE.Scene(), add = (w, h, v, dir, d = 5, tint = [1, 1, 1]) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({color: new THREE.Color(...tint).multiplyScalar(v), side: THREE.DoubleSide}));
    m.position.set(...dir).normalize().multiplyScalar(d); m.lookAt(0, 0, 0); s.add(m);
  };
  const dome = new THREE.Mesh(new THREE.SphereGeometry(10, 48, 24), new THREE.ShaderMaterial({side: THREE.BackSide,
    vertexShader: 'varying vec3 d; void main(){ d = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: 'varying vec3 d; void main(){ vec3 n = normalize(d); float up = smoothstep(-.35, .75, n.y); float front = .5 + .5 * n.z; float v = mix(.34, .80, up) * mix(1., 1.12, front) + .10 * sin(n.x * 5. + 1.) * (1. - abs(n.y)); gl_FragColor = vec4(v * vec3(1., .995, .98), 1.); }'}));
  s.add(dome);
  add(2.6, 3.4, 5.2, [-.75, .85, .55]); add(1.5, 3.0, 4.2, [.95, .75, .35]); add(4, 1.2, 1.7, [0, .25, -1]);
  add(1.1, 5, .06, [1, -.05, .35]); add(.9, 4, .08, [-1, -.25, .1]); add(2.4, 1.1, 1.5, [-.5, .1, 1]); add(6, .8, .16, [0, -.75, 1]);
  const g = new THREE.PMREMGenerator(renderer), rt = g.fromScene(s, .012); g.dispose();
  s.traverse(o => { o.geometry?.dispose(); o.material?.dispose(); });
  return rt;
}

// Loads the ring and gives its materials the drawing cut. `cut.value` = how far the line is drawn.
export async function loadRing(renderer, src = here('./eloge-du-vide.glb')) {
  const {scene: ring} = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(src), cut = {value: 1}, stone = {value: 1}, bead = ring.getObjectByName('bead'); pousse(ring);
  const mid = new THREE.Box3().setFromObject(bead).getCenter(new THREE.Vector3());
  ring.traverse(o => {
    if (!o.isMesh) return;
    const m = o.material;
    for (const t of [m.map, m.normalMap, m.roughnessMap]) if (t) t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    if (m.name === 'lapis') return;
    m.onBeforeCompile = s => {
      s.uniforms.cut = cut; s.uniforms.stone = stone;
      s.vertexShader = 'attribute float _line; varying float vLine;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvLine = _line;');
      s.fragmentShader = 'uniform float cut, stone; varying float vLine;\n' + s.fragmentShader.replace('#include <clipping_planes_fragment>', 'if (vLine > cut) discard;\n#include <clipping_planes_fragment>')
        // the open end shows as a flat cut, and the stone colours the silver only once it is there
        .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nif (!gl_FrontFacing) normal = normalize(vec3(.25, .35, .9));')
        .replace('#include <color_fragment>', 'float blue = clamp((vColor.b - vColor.r) / .15, 0., 1.) * (1. - stone);\ndiffuseColor.rgb *= mix(vColor.rgb, vec3(.9), blue);');
    };
  });
  const setProgress = p => {
    p = Math.min(1, Math.max(0, +p || 0));
    const metal = Math.min(1, p / .88), b = Math.max(0, (p - .84) / .16), e = 1 - (1 - b) ** 3;
    cut.value = p <= 0 ? -1 : metal >= 1 ? 2 : metal;
    ring.traverse(o => { if (o.isMesh && o.material.name !== 'lapis') { const side = metal < 1 ? THREE.DoubleSide : THREE.FrontSide; if (o.material.side !== side) { o.material.side = side; o.material.needsUpdate = true; } } });
    stone.value = e; bead.visible = e > .001; bead.scale.setScalar(Math.max(e, .001)); bead.position.copy(mid).multiplyScalar(1 - bead.scale.x);
  };
  return {ring, setProgress};
}

export const makeRenderer = (opts = {}) => {
  const r = new THREE.WebGLRenderer({antialias: true, alpha: true, powerPreference: 'high-performance', ...opts});
  r.toneMapping = THREE.NeutralToneMapping; r.toneMappingExposure = 1; r.setClearColor(0, 0); r.debug.checkShaderErrors = false; return r;  // asking for errors makes the page wait for the graphics card
};

export async function mountRing(container, options = {}) {
  const {progress = 1, yaw = 0, pitch = .2, src, poster = here('./poster.webp'), margin = 1.06, turn = false,
    label = "Bague L'éloge du vide, argent 925 et lapis-lazuli, en trois dimensions. Les flèches du clavier la font tourner."} = options;
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const fallback = () => {
    const img = Object.assign(new Image(), {src: poster, alt: "Bague L'éloge du vide, argent 925 et lapis-lazuli"});
    img.style.cssText = 'width:100%;height:100%;object-fit:contain;display:block'; container.append(img);
    return {setProgress() {}, dispose() { img.remove(); }};
  };
  let renderer; try { renderer = makeRenderer({powerPreference: 'default'}); } catch { return fallback(); }
  const canvas = renderer.domElement, off = new AbortController(), on = (el, t, f, o = {}) => el.addEventListener(t, f, {signal: off.signal, ...o});
  canvas.style.cssText = 'width:100%;height:100%;display:block;touch-action:pan-y;cursor:grab;outline-offset:4px';
  canvas.tabIndex = 0; canvas.setAttribute('role', 'img'); canvas.setAttribute('aria-label', label);

  let loaded, env; try { loaded = await loadRing(renderer, src); env = studio(renderer); } catch (e) { console.error(e); renderer.dispose(); off.abort(); return fallback(); }
  const {ring, setProgress} = loaded, scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(22, 1, .01, 1), pivot = new THREE.Group();
  scene.environment = env.texture; scene.environmentRotation.set(-.35, 3.665, 0); scene.environmentIntensity = .88;  // window placed as in the front photograph
  ring.position.copy(CENTRE).negate();
  const stand = new THREE.Group(); stand.rotation.x = -Math.PI / 2;  // the finger axis goes away from the viewer, the cage up
  stand.add(ring); pivot.add(stand); scene.add(pivot); pivot.rotation.order = 'XYZ';

  const floor = turn && !calm.matches ? orbit(THREE, ring) : null, tilt = new THREE.Group();
  if (floor) { const flat = new THREE.Group(); flat.rotation.x = -Math.PI / 2; floor.group.position.sub(CENTRE); flat.add(floor.group); tilt.add(flat); scene.add(tilt); }
  let turned = 0;

  let roll, sharp = 2, chained = false; const slow = watch(() => { if (sharp > 1.5) { sharp = 1.5; fit(); } }); const goal = {yaw, pitch}, now = {yaw, pitch}, LIM = Infinity; let raf = 0, seen = true, gone = false, spin = 0, last = 0;
  const draw = t => {
    raf = 0; if (gone || !seen) return;
    const dt = Math.min(.05, (t - last) / 1000 || .016); if (chained) slow(t - last); chained = false; last = t;
    if (Math.abs(spin) > .02 && !held) { goal.yaw += spin * dt; spin *= Math.exp(-3.2 * dt); } else if (!held) spin = 0;
    const k = calm.matches ? 1 : 1 - Math.exp(-16 * dt);
    now.yaw += (goal.yaw - now.yaw) * k; now.pitch += (goal.pitch - now.pitch) * k;
    const show = trip?.step(t); if (show) { turned = show.yaw; floor.set(show.angle, show.force); }
    pivot.rotation.set(now.pitch, now.yaw + turned, 0); tilt.rotation.x = now.pitch; const rolling = (roll ||= bille(ring))(dt); renderer.render(scene, cam);
    if (show || rolling || spin || Math.abs(goal.yaw - now.yaw) + Math.abs(goal.pitch - now.pitch) > 2e-4) { chained = true; ask(); }
  };
  const ask = () => { if (!raf && seen && !gone) raf = requestAnimationFrame(draw); };
  const mine = grip(canvas, () => true), trip = floor && tour(ask), take = () => { if (!trip) return; goal.yaw += turned; now.yaw += turned; turned = 0; trip.stop(); floor.set(0, 0); };
  const fit = () => {
    const w = container.clientWidth, h = container.clientHeight; if (!w || !h) return;
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, hardware ? sharp : 1)); renderer.setSize(w, h, false);
    cam.aspect = w / h; const half = cam.fov * Math.PI / 360, a = Math.min(half, Math.atan(Math.tan(half) * cam.aspect));
    cam.position.set(0, 0, RADIUS * margin / Math.sin(a)); cam.lookAt(0, 0, 0); cam.updateProjectionMatrix(); ask();
  };
  let held = null;
  const clampPitch = v => Math.min(LIM, Math.max(-LIM, v));
  on(canvas, 'pointerdown', e => { if (held || e.button) return; held = {id: e.pointerId, x: e.clientX, y: e.clientY, t: e.timeStamp}; spin = 0; if (e.pointerType !== 'touch') { held.taken = true; take(); } canvas.setPointerCapture(e.pointerId); canvas.style.cursor = 'grabbing'; });
  on(canvas, 'pointermove', e => {
    if (held?.id !== e.pointerId) return;
    if (!held.taken) { if (!mine()) return; held.taken = true; held.x = e.clientX; held.y = e.clientY; held.t = e.timeStamp; take(); }
    const dx = e.clientX - held.x, dy = e.clientY - held.y, dt = Math.max(1, e.timeStamp - held.t) / 1000, s = 4.2 / Math.max(240, container.clientWidth);
    goal.yaw += dx * s; goal.pitch = clampPitch(goal.pitch + dy * s);
    spin = calm.matches ? 0 : spin * .6 + .4 * Math.max(-6, Math.min(6, dx * s / dt)); held.x = e.clientX; held.y = e.clientY; held.t = e.timeStamp; ask();
  });
  const drop = e => { if (held?.id !== e.pointerId) return; if (e.timeStamp - held.t > 80) spin = 0; held = null; canvas.style.cursor = 'grab'; ask(); };
  on(canvas, 'pointerup', drop); on(canvas, 'pointercancel', drop);
  on(canvas, 'keydown', e => {
    const step = {ArrowLeft: [-.2, 0], ArrowRight: [.2, 0], ArrowUp: [0, -.15], ArrowDown: [0, .15]}[e.key];
    if (step) take();
    if (step) { goal.yaw += step[0]; goal.pitch = clampPitch(goal.pitch + step[1]); } else if (e.key === 'Home') { goal.yaw = yaw; goal.pitch = pitch; } else return;
    spin = 0; e.preventDefault(); ask();
  });
  const io = new IntersectionObserver(([e]) => { seen = e.isIntersecting; if (seen) ask(); else { cancelAnimationFrame(raf); raf = 0; } }), ro = new ResizeObserver(fit);
  let still = null;
  on(canvas, 'webglcontextlost', e => { e.preventDefault(); canvas.style.display = 'none'; still ??= fallback(); });
  on(canvas, 'webglcontextrestored', () => { still?.dispose(); still = null; canvas.style.display = 'block'; env.dispose(); env = studio(renderer); scene.environment = env.texture; ask(); });

  setProgress(progress); fit(); try { await renderer.compileAsync(scene, cam); } catch {}
  container.append(canvas); io.observe(container); ro.observe(container); fit(); trip?.play();
  return {
    setProgress(p) { setProgress(p); ask(); },
    dispose() {
      if (gone) return; gone = true; cancelAnimationFrame(raf); off.abort(); io.disconnect(); ro.disconnect(); still?.dispose();
      ring.traverse(o => { if (!o.isMesh) return; o.geometry.dispose(); for (const v of Object.values(o.material)) if (v?.isTexture) v.dispose(); o.material.dispose(); });
      env.dispose(); renderer.dispose(); renderer.forceContextLoss(); canvas.remove();
    },
  };
}
