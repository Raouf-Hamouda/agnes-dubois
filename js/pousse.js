// The order in which the metal appears: one single tip, as if the wire were being bent. The upper arc of the eye,
// back along the lower one, around the flat loop, then down and around the finger ring. Each starts where metal already is.
export function pousse(ring) {
  const parts = [];
  ring.updateWorldMatrix(true, true);
  const back = ring.matrixWorld.clone().invert();
  let start = 1, first = Infinity;
  ring.traverse(o => {
    if (!o.isMesh || !o.geometry.attributes._line) return;
    const m = back.clone().multiply(o.matrixWorld), a = o.geometry.attributes.position, was = o.geometry.attributes._line, w = o.position.clone(), at = [];
    for (let i = 0; i < a.count; i++) {
      w.fromBufferAttribute(a, i).applyMatrix4(m);
      at.push([w.x * 1000, w.y * 1000, w.z * 1000]);
      if (was.getX(i) < first) { first = was.getX(i); start = Math.sign(w.x) || 1; }   // the side the wire arrives on
    }
    parts.push({o, at, cage: o.name.startsWith('cage') || o.parent?.name === 'cage'});
  });
  const turn = a => (a / (2 * Math.PI) + 1) % 1;
  for (const {o, at, cage} of parts) {
    const line = Float32Array.from(at, ([x, y, z]) => {
      if (!cage && !(z > 8.3)) return .66 + .34 * turn((Math.atan2(z + 1, x) - Math.PI / 2) * start);    // finger ring, from its top
      if (!cage) return .66;                                                                             // the little welds under the eye
      const u = Math.min(1, Math.max(0, (13.3 - x * start) / 26.6));                                      // 0 at the arriving tip, 1 at the other
      const flat = z > 13.9 && z < 15.9 && (Math.abs(y) > .85 || Math.abs(x) < 11);
      if (flat) return .32 + .34 * turn(Math.atan2(y, x * start));
      return z > 15 ? .16 * u : .16 + .16 * (1 - u);
    });
    o.geometry.setAttribute('_line', new o.geometry.attributes.position.constructor(line, 1));
  }
}
