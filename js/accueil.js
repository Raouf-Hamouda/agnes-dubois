import {start} from './fil.js?v=1798629610';
import {hang} from './suspendues.js?v=1798629610';
import {opal} from './opale.js?v=1798629610';
import {hardware} from './gpu.js?v=1798629610';

const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
start(ring => import('./vivante.js?v=1798629610').then(m => m.wake(ring)));

// The opal hangs from its gold ring: a small swing, and its fire follows the light.
const host = document.querySelector('.opale');
const light = async () => {
  let stone = null;
  try { stone = await opal(host); } catch (e) { console.warn('opale', e); }
  if (stone) {
    let a = 0, v = 0, lx = 0, ly = 0, tx = 0, ty = 0, last = scrollY, before = 0, raf = 0, seen = false;
    const step = now => {
      raf = 0;
      const dt = Math.min(.032, (now - before) / 1000 || .016), push = calm ? 0 : Math.max(-40, Math.min(40, scrollY - last));
      before = now; last = scrollY;
      v += (-a * 34 - v * 2.2) * dt + push * .0009;
      a = Math.max(-.06, Math.min(.06, a + v * dt));
      lx += (tx - lx) * (1 - Math.exp(-dt * 5)); ly += (ty - ly) * (1 - Math.exp(-dt * 5));
      stone.canvas.style.transform = `rotate(${a.toFixed(5)}rad)`;
      stone.draw(lx - a * 3, ly + scrollY * .0002 % .3);
      if (seen && (push || Math.abs(a) + Math.abs(v) > .0006 || Math.abs(tx - lx) + Math.abs(ty - ly) > .002)) ask();
    };
    const ask = () => { if (!raf && seen) raf = requestAnimationFrame(step); };
    new IntersectionObserver(([e]) => { seen = e.isIntersecting; last = scrollY; ask(); }).observe(host);
    new ResizeObserver(() => { stone.fit(); stone.draw(lx, ly); }).observe(host);
    addEventListener('scroll', ask, {passive: true});
    addEventListener('pointermove', e => { tx = (e.clientX / innerWidth - .5) * .5; ty = (.5 - e.clientY / innerHeight) * .4; ask(); }, {passive: true});
  }
};
// prepared when the visitor comes near it, not while the ring is being drawn; its photograph is there meanwhile
if (host) { const near = new IntersectionObserver(([e]) => { if (e.isIntersecting) { near.disconnect(); light(); } }, {rootMargin: '200%'}); near.observe(host); }

if (!calm && hardware) hang(document.querySelector('.rang'));

// The bead on the wire tells how far the portraits have been slid.
const busts = document.querySelector('.bustes'), bead = document.querySelector('.curseur');
busts.addEventListener('scroll', () => bead.style.setProperty('--k', busts.scrollLeft / Math.max(1, busts.scrollWidth - busts.clientWidth)), {passive: true});

// The list of categories: the line nearest to the middle of the screen, or under the pointer, shows its piece.
const list = document.querySelector('.s-types');
const rows = [...list.querySelectorAll('.titre')], views = [...list.querySelectorAll('.apercu picture')];
let over = null, shown = -1;
const choose = () => {
  let best = 0, d = 1e9;
  rows.forEach((r, i) => { const b = r.getBoundingClientRect(), e = Math.abs((b.top + b.bottom) / 2 - innerHeight / 2); if (e < d) { d = e; best = i; } });
  const k = over ?? best;
  if (k === shown) return;
  shown = k;
  rows.forEach((r, i) => r.classList.toggle('ici', i === k));
  views.forEach((v, i) => v.classList.toggle('ici', i === k));
};
rows.forEach((r, i) => {
  r.addEventListener('pointerenter', () => { over = i; choose(); });
  r.addEventListener('pointerleave', () => { over = null; });
  r.addEventListener('focus', () => { over = i; choose(); });
  r.addEventListener('blur', () => { over = null; });
});
new IntersectionObserver(([e]) => {
  list.classList.toggle('actif', e.isIntersecting);
  (e.isIntersecting ? addEventListener : removeEventListener)('scroll', choose, {passive: true});
  if (e.isIntersecting) choose();
}).observe(list);
