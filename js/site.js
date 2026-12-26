// Shared behaviour: header, vibrating underlines.
const header = document.querySelector('.entete');
let last = scrollY;
const onScroll = () => {
  const y = scrollY;
  header.classList.toggle('haut', y < innerHeight * .55);
  if (Math.abs(y - last) > 6) { header.classList.toggle('cache', y > last && y > 120); last = y; }
};
addEventListener('scroll', onScroll, {passive: true});
onScroll();

const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

// A picture that arrives while the page is being read fades in instead of popping.
document.addEventListener('load', e => { const i = e.target; if (i.tagName === 'IMG' && i.loading === 'lazy' && !calm) i.classList.add('arrive'); }, true);

// Phone menu.
const box = document.getElementById('menu'), root = document.documentElement;
let stop = null, draw = null;
const shut = () => {
  if (!box.open || box.classList.contains('part')) return;
  box.classList.add('part');
  setTimeout(() => { box.close(); }, calm ? 0 : 320);
};
const opener = document.querySelector('.ouvrir'), wiring = () => import('./menu.js?v=1798270905');
opener.addEventListener('pointerdown', () => { if (root.classList.contains('fil-actif')) wiring().catch(() => {}); });
opener.addEventListener('click', async () => {
  box.showModal();
  box.focus();  // not the first link: Safari would frame it
  root.classList.add('menu-ouvert');
  if (!root.classList.contains('fil-actif')) return;
  try { draw = (await wiring()).wire; if (box.open) stop = draw(box); } catch (e) { console.warn('menu', e); box.classList.add('simple'); }
});
box.querySelector('.fermer').addEventListener('click', shut);
box.addEventListener('cancel', e => { e.preventDefault(); shut(); });
box.addEventListener('close', () => { box.classList.remove('part'); root.classList.remove('menu-ouvert'); stop?.(); stop = null; });
// A link towards a filter of the page already open: close, and come back to the first pieces.
box.addEventListener('click', e => {
  const a = e.target.closest('a');
  if (!a || a.pathname !== location.pathname || !a.hash) return;
  shut();
  setTimeout(() => scrollTo({top: 0, behavior: calm ? 'auto' : 'smooth'}), 340);
});
addEventListener('resize', () => { if (stop) { stop(); stop = draw(box, true); } });
addEventListener('pagehide', () => { if (box.open) box.close(); });  // coming back to this page finds it closed
matchMedia('(max-width: 800px), (max-width: 1100px) and (max-aspect-ratio: 1/1)').addEventListener('change', e => { if (!e.matches && box.open) box.close(); });

// With a mouse, the rows that slide are pulled by hand.
for (const row of document.querySelectorAll('.rang, .bustes, .types, .rail > div, .menu-pierres')) {
  let from = null, moved = false;
  row.addEventListener('pointerdown', e => {
    if (e.pointerType !== 'mouse' || row.scrollWidth <= row.clientWidth) return;
    from = e.clientX + row.scrollLeft; moved = false;
    row.style.scrollSnapType = 'none';
  });
  addEventListener('pointermove', e => {
    if (from === null) return;
    if (Math.abs(from - e.clientX - row.scrollLeft) > 4) moved = true;
    if (moved) row.scrollLeft = from - e.clientX;
  });
  for (const n of ['pointerup', 'pointercancel']) addEventListener(n, () => { from = null; });
  row.addEventListener('click', e => { if (moved) { e.preventDefault(); e.stopPropagation(); moved = false; } }, true);
  row.addEventListener('dragstart', e => e.preventDefault());
}

// The underline is a taut string: passing over the link plucks it.
for (const a of document.querySelectorAll('.corde')) {
  const w = a.offsetWidth || 100;
  a.insertAdjacentHTML('beforeend', `<svg viewBox="0 0 ${w} 14" preserveAspectRatio="none" aria-hidden="true"><path d="M0 7H${w}"/></svg>`);
  const path = a.querySelector('path');
  let run = 0;
  const pluck = () => {
    if (calm) return;
    const id = ++run, t0 = performance.now();
    const step = now => {
      if (id !== run) return;
      const t = (now - t0) / 1000, k = Math.exp(-t * 4.2) * 6;
      if (k < .06) { path.setAttribute('d', `M0 7H${w}`); return; }
      let d = 'M0 7';
      for (let i = 1; i <= 24; i++) {
        const x = i / 24, y = Math.sin(Math.PI * x) * Math.cos(t * 38) * k + Math.sin(Math.PI * 2 * x) * Math.cos(t * 71) * k * .35;
        d += `L${(x * w).toFixed(1)} ${(7 + y).toFixed(2)}`;
      }
      path.setAttribute('d', d);
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  };
  a.addEventListener('pointerenter', pluck);
  a.addEventListener('focus', pluck);
}

// A photo that waits behind another (the second view of a tile) may only show once it has arrived.
const ready = i => i.closest('.autre')?.classList.add('la');
for (const i of document.querySelectorAll('.autre img')) if (i.complete && i.naturalWidth) ready(i); else i.addEventListener('load', () => ready(i), {once: true});

// The pressed picture travels to the page of its piece. That page also gets the photo already on this screen, to show until the large one is there.
const named = [];
const unname = () => { for (const i of named.splice(0)) i.style.viewTransitionName = ''; };
document.addEventListener('click', e => {
  const a = e.target.closest?.('a[href]');
  if (!a || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || !/\/creations\/[^/]+\/$/.test(a.pathname)) return;
  const all = [...a.querySelectorAll('img')].filter(i => i.complete && i.naturalWidth > 1), seen = all.filter(i => i.checkVisibility?.({opacityProperty: true, visibilityProperty: true}) ?? true), p = seen[seen.length - 1];
  if (!p) return;
  try { sessionStorage.setItem('photo', JSON.stringify(all.map(i => i.currentSrc))); } catch {}
  unname();
  for (const i of document.querySelectorAll('.fiche-photos figure:first-of-type img')) { i.style.viewTransitionName = 'none'; named.push(i); }
  p.style.viewTransitionName = 'bijou';
  named.push(p);
});
addEventListener('pageshow', e => { if (e.persisted) setTimeout(unname, 1200); });
