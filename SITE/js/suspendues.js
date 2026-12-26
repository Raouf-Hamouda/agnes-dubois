// Earrings hanging from the wire. Each one is a pendulum: heavy and damped: the scroll barely stirs them, the pointer brushes them.
export function hang(row) {
  const items = [...row.querySelectorAll('.suspendue')].map((el, i) => ({el, img: el.querySelector('b'), a: 0, v: 0, l: .8 + (parseFloat(el.dataset.l) || 1) * .5, k: i % 2 ? 1 : -1}));
  items.forEach(p => p.el.addEventListener('passage', () => { p.a = p.k * .045; p.v = 0; wake(); }));
  let live = false, before = 0, last = scrollY, px = null;
  const step = now => {
    const dt = Math.min(.03, (now - before) / 1000 || .016);
    before = now;
    const y = scrollY, push = Math.max(-60, Math.min(60, y - last));
    last = y;
    let moving = false;
    for (const p of items) {
      p.v += (-(26 / p.l) * Math.sin(p.a) - p.v * 2.4) * dt + push * p.k * .00016 / p.l;
      p.v = Math.max(-.4, Math.min(.4, p.v));
      p.a += p.v * dt;
      if (Math.abs(p.a) > .0004 || Math.abs(p.v) > .002) moving = true;
      p.img.style.transform = `rotate(${p.a.toFixed(5)}rad)`;
    }
    if (live && (moving || push)) requestAnimationFrame(step); else run = false;
  };
  let run = false;
  const wake = () => { if (live && !run) { run = true; before = performance.now(); requestAnimationFrame(step); } };
  new IntersectionObserver(([e]) => { live = e.isIntersecting; last = scrollY; wake(); }, {rootMargin: '10%'}).observe(row);
  addEventListener('scroll', wake, {passive: true});
  row.addEventListener('pointermove', e => {
    const dx = px === null ? 0 : e.clientX - px;
    px = e.clientX;
    for (const p of items) {
      const b = p.el.getBoundingClientRect();
      if (e.clientX > b.left && e.clientX < b.right && e.clientY > b.top) p.v -= dx * .0016 / p.l * Math.min(1, (e.clientY - b.top) / b.height + .2);
    }
    wake();
  });
  row.addEventListener('pointerleave', () => { px = null; });
}
