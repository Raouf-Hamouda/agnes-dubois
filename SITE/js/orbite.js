// A light that travels round the foot of the ring: it draws a silver orbit on the ground and slides over the metal.
// Seen turning, the ring is understood as an object that can be turned. Coordinates of the ring: z goes up the finger axis, metres.
const TURN = 2 * Math.PI, RADIUS = .0128, WIRE = .00017;

export function orbit(THREE, ring) {
  ring.updateWorldMatrix(true, true);
  const box = new THREE.Box3(), inv = ring.matrixWorld.clone().invert(), part = new THREE.Box3();
  ring.traverse(o => { if (o.isMesh) { o.geometry.computeBoundingBox(); box.union(part.copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld).applyMatrix4(inv)); } });
  const group = new THREE.Group(), head = {value: 0}, force = {value: 0};
  group.position.set((box.min.x + box.max.x) / 2, (box.min.y + box.max.y) / 2, box.min.z);
  const paint = (geometry, body) => {
    const m = new THREE.Mesh(geometry, new THREE.ShaderMaterial({transparent: true, depthWrite: false, toneMapped: false, uniforms: {head, force},
      vertexShader: 'varying vec3 p, n; void main(){ p = position; n = normalize(normalMatrix * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: `uniform float head, force; varying vec3 p, n;
        void main(){ float behind = mod(head - atan(p.y, p.x), ${TURN.toFixed(6)}) / ${TURN.toFixed(6)}; ${body} }`}));
    m.renderOrder = 2;
    group.add(m);
    return m;
  };
  // the soft shadow of the wire, then the wire itself, bright at its tip
  paint(new THREE.RingGeometry(RADIUS - .0011, RADIUS + .0011, 180, 6),
    `float d = abs(length(p.xy) - ${RADIUS}) / .0011; gl_FragColor = vec4(.10, .13, .2, .20 * force * pow(1. - behind, 2.) * smoothstep(1., 0., d));`);
  paint(new THREE.TorusGeometry(RADIUS, WIRE, 12, 260),
    `float up = n.y * .5 + .5, tip = exp(-behind * 26.); vec3 silver = mix(vec3(.36, .38, .42), vec3(.93, .94, .96), smoothstep(.25, .95, up));
     gl_FragColor = vec4(mix(silver, vec3(.10, .17, .62), tip * .75), force * pow(1. - behind, 1.5) * smoothstep(0., .004, behind));`).position.z = WIRE * 2;
  const drawn = [...group.children];
  const lamp = new THREE.PointLight(0xffffff, 0, 0, 2);
  group.add(lamp);
  drawn.forEach(m => { m.visible = false; });
  return {group,
    /** a: angle of the light, f: its strength from 0 to 1. */
    set(a, f) {
      drawn.forEach(m => { m.visible = f > .002; });  // the lamp itself always stays: one light more or less and every metal is prepared again, in the middle of the turn
      head.value = a; force.value = f;
      lamp.position.set(Math.cos(a) * RADIUS * 1.25, Math.sin(a) * RADIUS * 1.25, .004);
      lamp.intensity = f * .0032;
    }};
}

/** The turn itself: `step(now)` gives {yaw, angle, force}, or null when nothing plays. A few turns, until a hand takes the ring. */
export function tour(ask, {length = 3800, wait = 7000, times = 4} = {}) {
  let t0 = 0, left = times, timer = 0, over = false;
  const play = () => { if (over || t0) return; t0 = performance.now(); left--; ask(); };
  return {
    play,
    stop() { over = true; clearTimeout(timer); t0 = 0; },
    step(now) {
      if (!t0) return null;
      const t = Math.max(0, (now - t0) / length);
      if (t >= 1) { t0 = 0; if (left > 0 && !over) timer = setTimeout(play, wait); return {yaw: 0, angle: 0, force: 0, end: true}; }
      const e = t < .5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2, s = x => x * x * (3 - 2 * x);
      return {yaw: e * TURN, angle: -Math.PI * .75 + e * TURN * 1.35, force: s(Math.min(1, t / .16)) * s(Math.min(1, (1 - t) / .24))};
    },
  };
}

/** A finger on the ring turns the ring, and the page stays still. Only a quick, straight up or down swipe is left to the page.
    `can()` tells whether the ring may be taken; the returned function whether this finger holds it. */
export function grip(canvas, can) {
  let from = null, mine = false;
  canvas.addEventListener('touchstart', e => { mine = false; from = e.touches.length === 1 && can() ? {x: e.touches[0].clientX, y: e.touches[0].clientY, t: e.timeStamp} : null; }, {passive: true});
  canvas.addEventListener('touchmove', e => {
    if (!from) return;
    if (!mine) {
      const dx = Math.abs(e.touches[0].clientX - from.x), dy = Math.abs(e.touches[0].clientY - from.y);
      if (dy > dx * 3 && e.timeStamp - from.t < 140) { from = null; return; }
      mine = true;
    }
    if (e.cancelable) e.preventDefault();
  }, {passive: false});
  return () => mine;
}
