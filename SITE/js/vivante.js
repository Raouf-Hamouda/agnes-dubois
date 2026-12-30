// The opening ring, alive. The 3D model, seen by the very same camera as the photograph,
// is drawn along its own line, then follows the pointer and turns under the hand.
import {bille} from './bille.js?v=1798629610';
import {orbit, tour, grip} from './orbite.js?v=1798629610';
import {watch} from './gpu.js?v=1798629610';
const FACE = {r: [1.9549158625620489, -0.030956677321919288, 0.050705251389451755], t: [-0.396812818625492, 2.127438303047622, 129.29828444617777], f: 2687.548648869512, w: 1000, h: 1500};

export async function wake(figure) {
  const base = new URL('../bague/', import.meta.url).href;
  const [THREE, {loadRing, studio, makeRenderer}] = await Promise.all([import(base + 'vendor/three.module.min.js'), import(base + 'bague.js?v=1798629610')]);
  const pause = () => new Promise(ok => setTimeout(ok)), renderer = makeRenderer({powerPreference: 'default'}), canvas = renderer.domElement, scene = new THREE.Scene();
  const {ring, setProgress} = await loadRing(renderer);
  setProgress(0);
  await pause();
  scene.environment = studio(renderer).texture;
  scene.environmentRotation.set(-.35, 3.665, 0);
  scene.environmentIntensity = 1.06;
  const cam = new THREE.PerspectiveCamera(2 * Math.atan(FACE.h / 2 / FACE.f) * 180 / Math.PI, FACE.w / FACE.h, .005, 1);
  const axis = new THREE.Vector3(...FACE.r), angle = axis.length(), pose = new THREE.Matrix4().makeRotationAxis(axis.normalize(), angle).setPosition(FACE.t[0] / 1000, FACE.t[1] / 1000, FACE.t[2] / 1000);
  const stand = new THREE.Group(), turn = new THREE.Group(), centre = new THREE.Vector3(0, 0, .0064);
  stand.matrixAutoUpdate = false;
  stand.matrix.makeScale(1, -1, -1).multiply(pose);
  turn.position.copy(centre);
  ring.position.sub(centre);
  turn.add(ring);
  stand.add(turn);
  scene.add(stand);
  const floor = orbit(THREE, ring);
  stand.add(floor.group);

  let sharp = 2.5, chained = false;
  const slow = watch(() => { if (sharp > 1.5) { sharp = 1.5; fit(); } });
  const fit = () => {
    const w = figure.clientWidth, h = figure.clientHeight;
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, sharp, w < 620 ? 2.5 : 2));
    renderer.setSize(w, h, false);
  };
  canvas.className = 'vif eloge';
  figure.after(canvas);
  fit();
  // Everything is ready before the first stroke, and the page never waits for it.
  floor.set(0, 1);
  let roll;
  for (const v of [.5, 1, 0]) {
    setProgress(v);
    await renderer.compileAsync(scene, cam);
    renderer.render(scene, cam);
    if (v === 1) roll = bille(ring);
    await pause();
  }
  floor.set(0, 0);
  renderer.render(scene, cam);

  let yaw = 0, pitch = 0, gy = 0, gp = 0, own = 0, spin = 0, held = null, raf = 0, seen = true, last = 0, free = false, shown = false, turned = 0, there = false;
  const step = now => {
    raf = 0;
    const dt = Math.min(.05, (now - last) / 1000 || .016);
    if (chained) slow(now - last);
    chained = false;
    last = now;
    if (!held) { own += spin * dt; spin *= Math.exp(-2.2 * dt); }
    const k = 1 - Math.exp(-dt * (held ? 18 : 5));
    yaw += (gy + own - yaw) * k;
    pitch += (gp - pitch) * k;
    const show = trip.step(now);
    if (show) { turned = show.yaw; floor.set(show.angle, show.force); }
    turn.rotation.set(pitch, 0, yaw + turned);
    const rolling = free && roll(dt);
    renderer.render(scene, cam);
    if (show || rolling || Math.abs(gy + own - yaw) + Math.abs(gp - pitch) + Math.abs(spin) > 4e-4) { chained = true; ask(); }
  };
  const ask = () => { if (!raf && seen) { raf = requestAnimationFrame(step); } };
  const trip = tour(ask), mine = grip(canvas, () => there);
  // the hand takes the ring where it is, even while its last lines are being drawn
  const take = () => { held.taken = shown = true; own += turned; yaw += turned; turned = 0; trip.stop(); floor.set(0, 0); };
  addEventListener('pointermove', e => {
    if (!there) return;
    if (held) {
      if (e.pointerId !== held.id) return;
      if (!held.taken) { if (!mine()) return; held.x = e.clientX; held.y = e.clientY; held.t = e.timeStamp; take(); }
      const dx = e.clientX - held.x, dt = Math.max(8, e.timeStamp - held.t);
      own += dx * .0085;
      spin = spin * .5 + dx * .0085 / dt * 500;
      gp = Math.max(-.7, Math.min(.7, gp + (e.clientY - held.y) * .006));
      held.x = e.clientX; held.y = e.clientY; held.t = e.timeStamp;
    } else if (free && e.pointerType !== 'touch') {
      gy = (e.clientX / innerWidth - .5) * .55;
      gp = (e.clientY / innerHeight - .5) * .26;
    }
    ask();
  }, {passive: true});
  canvas.addEventListener('pointerdown', e => { if (!there || held) return; held = {id: e.pointerId, x: e.clientX, y: e.clientY, t: e.timeStamp}; spin = 0; if (e.pointerType !== 'touch') take(); canvas.classList.add('tenu'); ask(); });
  for (const n of ['pointerup', 'pointercancel']) addEventListener(n, e => { if (held && e.pointerId === held.id) { if (e.pointerType === 'touch') gp = 0; held = null; canvas.classList.remove('tenu'); ask(); } });
  new IntersectionObserver(([e]) => { seen = e.isIntersecting; if (seen) ask(); }).observe(canvas);
  new ResizeObserver(() => { fit(); renderer.render(scene, cam); }).observe(figure);

  figure.classList.add('vivant'); canvas.classList.add('la');
  // the ring starts to turn while its last lines are still being drawn
  return {draw(v) { there = true; setProgress(v); if (v > .5 && !shown) { shown = true; trip.play(); } ask(); }, free() { free = true; ask(); }};
}
