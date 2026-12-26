// The lapis bead rolls in the void of the cage: its weight pulls it down, the bars stop it.
// It is simulated in the space of the ring, so no turn however fast can sweep a bar through it: only its weight turns.
const R = .00398;     // contact radius in metres: the bead, barely pressed against the bars
const G = .35;        // a gentle weight: the eye can follow the bead

export function bille(ring) {
  const bead = ring.getObjectByName('bead'), pts = [];
  let rest = null;
  ring.updateWorldMatrix(true, true);
  const ringInv = ring.matrixWorld.clone().invert();
  ring.traverse(o => {
    if (!o.isMesh) return;
    const m = ringInv.clone().multiply(o.matrixWorld), a = o.geometry.attributes.position, w = o.position.clone();
    if (o.material.name === 'lapis') { o.geometry.computeBoundingBox(); rest = o.geometry.boundingBox.getCenter(w).applyMatrix4(m); return; }
    for (let i = 0; i < a.count; i++) { w.fromBufferAttribute(a, i).applyMatrix4(m); pts.push(w.x, w.y, w.z); }
  });
  const points = new Float32Array(pts), n = rest.clone(), down = rest.clone(), p = rest.clone(), v = rest.clone().set(0, 0, 0), last = rest.clone();
  // Where the cage lets the bead go, from its resting place (metres). Never left, whatever happens.
  const lo = rest.clone().add({x: -.0066, y: -.0039, z: -.0006}), hi = rest.clone().add({x: .0066, y: .0002, z: .0047});
  // the metal sorted into small boxes, so that each step only looks at what is near the bead (easy on a slow processor)
  const boxes = new Map(), key = (i, j, k) => (i + 512) * 1048576 + (j + 512) * 1024 + (k + 512), box = v => Math.floor(v / R);
  for (let i = 0; i < points.length; i += 3) {
    const h = key(box(points[i]), box(points[i + 1]), box(points[i + 2]));
    if (!boxes.has(h)) boxes.set(h, []);
    boxes.get(h).push(i);
  }
  /** One frame. Returns true while the bead is still moving. */
  return dt => {
    ring.updateWorldMatrix(true, false);
    down.set(0, -1, 0).transformDirection(ring.matrixWorld.clone().invert());
    last.copy(p);
    const steps = Math.max(1, Math.ceil(dt / .004)), h = dt / steps;
    for (let s = 0; s < steps; s++) {
      v.addScaledVector(down, G * h).multiplyScalar(1 - 3.5 * h);
      p.addScaledVector(v, h);
      for (let pass = 0; pass < 3; pass++) {
        let deep = 0, k = -1;
        const bx = box(p.x), by = box(p.y), bz = box(p.z);
        for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) {
          for (const i of boxes.get(key(bx + a, by + b, bz + c)) || []) {
            const x = p.x - points[i], y = p.y - points[i + 1], z = p.z - points[i + 2], d = x * x + y * y + z * z;
            if (d < R * R && R - Math.sqrt(d) > deep) { deep = R - Math.sqrt(d); k = i; }
          }
        }
        if (k < 0) break;
        n.set(p.x - points[k], p.y - points[k + 1], p.z - points[k + 2]).normalize();
        p.addScaledVector(n, deep);
        const into = v.dot(n);
        if (into < 0) v.addScaledVector(n, -1.25 * into);  // a small knock, no rebound to speak of
      }
      p.clamp(lo, hi);
    }
    bead.position.copy(p).sub(rest);
    return p.distanceToSquared(last) > 4e-12;
  };
}
