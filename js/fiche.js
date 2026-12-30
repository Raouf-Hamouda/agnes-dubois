// Page of a piece: stones, live ring.
import {start} from './fil.js?v=1798629610';
start();

const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const figs = [...document.querySelectorAll('.fiche-photos figure')], beads = [...document.querySelectorAll('.variantes .pierre')];

// Choosing a stone brings its photo to the first place.
for (const b of beads) b.addEventListener('click', () => {
  const f = figs.find(x => x.dataset.p.split(' ').includes(b.dataset.p));
  beads.forEach(x => { x.classList.toggle('ici', x === b); x.setAttribute('aria-pressed', x === b); });
  if (!f) return;
  const top = f.getBoundingClientRect().top + scrollY - innerHeight * .14;
  scrollTo({top, behavior: calm ? 'auto' : 'smooth'});
  figs.forEach(x => x.classList.toggle('retrait', !x.dataset.p.split(' ').includes(b.dataset.p)));
  clearTimeout(window.rest);
  window.rest = setTimeout(() => figs.forEach(x => x.classList.remove('retrait')), 1800);
});

const live = document.querySelector('[data-bague]');
if (live) new IntersectionObserver(async ([e], o) => {
  if (!e.isIntersecting) return;
  o.disconnect();
  try {
    const {mountRing} = await import('../bague/bague.js?v=1798629610');
    await mountRing(live, {turn: true});
    live.classList.add('pret');
  } catch (x) { console.warn('bague', x); live.remove(); }
}, {rootMargin: '150%'}).observe(live);
