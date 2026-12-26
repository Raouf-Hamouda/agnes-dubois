// Catalogue: two filters, the kind of jewel and the stone. Pieces glide to their new place.
import {start} from './fil.js?v=1798269778';
start();

const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const tiles = [...document.querySelectorAll('.tuile')], state = {t: '', p: ''};
const types = [...document.querySelectorAll('.types button')], stones = [...document.querySelectorAll('.rail .pierre')], label = document.querySelector('.rail-nom');
const data = document.getElementById('versions'), versions = data ? JSON.parse(data.textContent) : {};
const empty = document.querySelector('.vide-message'), grid = document.querySelector('.grille');
// On a phone the filters are lines that slide: the chosen one comes to the middle.
const centre = (b, soft) => { const row = b?.parentElement; if (row && row.scrollWidth > row.clientWidth) row.scrollTo({left: b.offsetLeft - (row.clientWidth - b.offsetWidth) / 2, behavior: soft && !calm ? 'smooth' : 'auto'}); };

// Each piece shows itself with the chosen stone, or as the chosen kind of jewel.
function dress(el) {
  const d = versions[el.dataset.s], v = d && (d[`${state.p}|${state.t}`] || (state.p && d[state.p]) || (!state.p && d[`|${state.t}`])), frame = el.querySelector('.cadre-t');
  let extra = frame.querySelector('.choisie');
  if (!v) { extra?.remove(); return; }
  if (extra?.dataset.n === v.n) return;
  extra?.remove();
  extra = document.createElement('span');
  extra.className = `vue choisie ${v.g}`;
  extra.dataset.n = v.n;
  const base = `../img/pieces/${v.n}`;
  const wide = (parseFloat(v.s.match(/width:([\d.]+)%/)?.[1]) || 100) / 100;
  extra.innerHTML = `<picture><source type="image/avif" srcset="${v.w.map(w => `${base}-${w}.avif ${w}w`).join(', ')}" sizes="(max-width:800px) calc((50vw - 26px) * ${wide}), ${Math.ceil(23 * wide)}vw"><img src="${base}.jpg" alt="" style="${v.s}"></picture>`;
  frame.append(extra);
}

function apply(first) {
  const before = new Map();
  if (!calm && !first) for (const e of tiles) if (!e.hidden) { const b = e.getBoundingClientRect(); if (b.bottom > -300 && b.top < innerHeight + 300) before.set(e, b); }
  let n = 0;
  for (const e of tiles) {
    const ok = (!state.t || e.dataset.t.split(' ').includes(state.t)) && (!state.p || e.dataset.p.split(' ').includes(state.p));
    e.hidden = !ok;
    if (ok) { n++; dress(e); }
  }
  if (empty) empty.hidden = n > 0;
  types.forEach(b => { const on = b.dataset.t === state.t; b.classList.toggle('ici', on); b.setAttribute('aria-pressed', on); });
  stones.forEach(b => { const on = b.dataset.p === state.p; b.classList.toggle('ici', on); b.setAttribute('aria-pressed', on); });
  document.querySelector('.rail')?.classList.toggle('choix', !!state.p);
  centre(types.find(b => b.dataset.t === state.t), !first);
  centre(stones.find(b => b.dataset.p === state.p), !first);
  say(stones.find(b => b.dataset.p === state.p));
  if (first) return;
  // chosen from far down the page: come back to the first pieces
  const top = grid.getBoundingClientRect().top;
  if (top < 0) scrollTo({top: scrollY + top + parseFloat(getComputedStyle(grid).paddingTop) - 116, behavior: 'instant'});
  history.replaceState(null, '', state.p ? `#pierre-${state.p}` : state.t ? `#${state.t}` : location.pathname);
  if (calm) return;
  for (const e of tiles) {
    if (e.hidden) continue;
    const b = e.getBoundingClientRect(), a = before.get(e);
    if (b.top > innerHeight + 300) break;
    if (a) { if (Math.abs(a.left - b.left) + Math.abs(a.top - b.top) > 1) e.animate([{transform: `translate(${a.left - b.left}px,${a.top - b.top}px)`}, {transform: 'none'}], {duration: 900, easing: 'cubic-bezier(.19,1,.22,1)'}); }
    else e.animate([{opacity: 0}, {opacity: 1}], {duration: 700, delay: 120, fill: 'backwards', easing: 'ease-out'});
  }
}

function say(b) {
  if (!label) return;
  label.textContent = b ? b.dataset.nom : '\u00a0';
  if (b) { const r = b.getBoundingClientRect(), w = label.offsetWidth; label.style.left = `${Math.min(Math.max(r.left + r.width / 2, w / 2 + 16), innerWidth - w / 2 - 16)}px`; }
}

types.forEach(b => b.addEventListener('click', () => { state.t = b.dataset.t; apply(); }));
stones.forEach(b => {
  b.addEventListener('click', () => { state.p = state.p === b.dataset.p ? '' : b.dataset.p; apply(); });
  b.addEventListener('pointerenter', () => say(b));
  b.addEventListener('focus', () => say(b));
  b.addEventListener('pointerleave', () => say(stones.find(x => x.dataset.p === state.p)));
});

const read = () => {
  const h = decodeURIComponent(location.hash.slice(1));
  state.p = h.startsWith('pierre-') && stones.some(b => b.dataset.p === h.slice(7)) ? h.slice(7) : '';
  state.t = types.some(b => b.dataset.t === h) ? h : '';
  apply(true);
};
if (types.length) { read(); addEventListener('hashchange', read); }

// The picture that is clicked becomes the first photo of the next page.
for (const e of tiles) e.addEventListener('click', () => { const p = e.querySelector('.choisie img, .vue img'); if (p) p.style.viewTransitionName = 'bijou'; });
