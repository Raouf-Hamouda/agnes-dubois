// Catalogue: two filters, the kind of jewel and the stone. Pieces glide to their new place.
import {start} from './fil.js?v=1798629610';
start();

const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const tiles = [...document.querySelectorAll('.tuile')], state = {t: '', p: ''};
const types = [...document.querySelectorAll('.types button')], stones = [...document.querySelectorAll('.rail .pierre')], label = document.querySelector('.rail-nom');
const data = document.getElementById('versions'), versions = data ? JSON.parse(data.textContent) : {};
// A stone belongs to a kind of jewel only if a piece of that kind is really made with it (data-q: the true pairs of the pieces that come in several kinds).
const fits = (e, t, p) => (!t || e.dataset.t.split(' ').includes(t)) && (!p || e.dataset.p.split(' ').includes(p)) && (!t || !p || !e.dataset.q || e.dataset.q.split(' ').includes(`${p}|${t}`));
const exists = (t, p) => tiles.some(e => fits(e, t, p));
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
  const photo = extra.querySelector('img'), show = extra;
  photo.decode().catch(() => {}).then(() => { if (photo.naturalWidth) show.classList.add('la'); });
}

function apply(first) {
  const before = new Map();
  if (!calm && !first) for (const e of tiles) if (!e.hidden) { const b = e.getBoundingClientRect(); if (b.bottom > -300 && b.top < innerHeight + 300) before.set(e, b); }
  let n = 0;
  for (const e of tiles) {
    const ok = fits(e, state.t, state.p);
    e.hidden = !ok;
    if (ok) { n++; dress(e); }
  }
  if (empty) empty.hidden = n > 0;
  types.forEach(b => { const on = b.dataset.t === state.t; b.classList.toggle('ici', on); b.setAttribute('aria-pressed', on); });
  stones.forEach(b => { const on = b.dataset.p === state.p; b.classList.toggle('ici', on); b.setAttribute('aria-pressed', on); });
  document.querySelector('.rail')?.classList.toggle('choix', !!state.p);
  thread(first);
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

// Only the stones this kind of jewel is made with stay on the wire. The others run off along it to the right, the ones that stay
// slide together, and the new ones are threaded on from the right, one after the other. The wire trembles where they pass.
const rail = document.querySelector('.rail'), SLIDE = 'cubic-bezier(.19,1,.22,1)';
let ghosts = [];
function thread(first) {
  const row = stones[0]?.parentElement;
  if (!row) return;
  const place = new Map(stones.filter(b => !b.hidden).map(b => [b, b.getBoundingClientRect()])), edge = innerWidth;
  let changed = false;
  for (const b of stones) { const off = !exists(state.t, b.dataset.p); if (off !== b.hidden) changed = true; b.hidden = off; if (!first || off) b.classList.add('passe'); }
  if (!changed || first) return;
  row.scrollLeft = 0;
  if (calm) return;
  ghosts.forEach(g => g.remove());
  const box = rail.getBoundingClientRect(), gone = [...place].filter(([b, r]) => b.hidden && r.left < edge && r.right > 0).reverse();
  ghosts = gone.map(([b, r], i) => {
    const g = b.cloneNode(true);
    g.hidden = false; g.tabIndex = -1; g.className = 'pierre part passe'; g.setAttribute('aria-hidden', 'true');
    g.style.cssText = `left:${r.left - box.left}px;width:${b.offsetWidth || r.width}px`;
    rail.append(g);
    g.animate([{translate: '0'}, {translate: `${edge - r.left + 60}px`}], {duration: 560, delay: Math.min(i * 22, 260), easing: 'cubic-bezier(.6,0,.85,.35)', fill: 'both'}).finished.then(() => g.remove(), () => {});
    return g;
  });
  let late = 0;
  const wait = gone.length ? 200 : 0;
  for (const b of stones) if (!b.hidden) {
    const r = b.getBoundingClientRect(), was = place.get(b);
    b.getAnimations().forEach(x => { if (x.id === 'fil') x.cancel(); });
    if (r.left > edge && !was) continue;
    const from = was ? was.left - r.left : edge - r.left + 60;
    if (Math.abs(from) < 1) continue;
    b.animate([{translate: `${from}px`}, {translate: '0'}], {id: 'fil', duration: was ? 950 : 1100, delay: was ? wait : wait + Math.min(late++ * 38, 700), easing: SLIDE, fill: 'backwards'});
  }
  const y = box.top + box.height / 2 + scrollY, beat = x => window.fil?.touchWire?.({x, y: y - window.fil.top - 7}, {x, y: y - window.fil.top + 7});
  setTimeout(beat, 120, innerWidth * .72); setTimeout(beat, 420, innerWidth * .38);
}

function say(b) {
  if (!label) return;
  label.textContent = b ? b.dataset.nom : '\u00a0';
  if (b) { const r = b.getBoundingClientRect(), w = label.offsetWidth; label.style.left = `${Math.min(Math.max(r.left + r.width / 2, w / 2 + 16), innerWidth - w / 2 - 16)}px`; }
}

// the name follows its stone while the row slides
stones[0]?.parentElement.addEventListener('scroll', () => { if (state.p) say(stones.find(b => b.dataset.p === state.p)); }, {passive: true});
types.forEach(b => b.addEventListener('click', () => { state.t = b.dataset.t; if (state.p && !exists(state.t, state.p)) state.p = ''; apply(); }));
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
