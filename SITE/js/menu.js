// Phone menu. The wire underlines the button, runs straight down the margin and threads the stones,
// which slide along it, bend included.
import {Silver, buildWire, lower} from './argent.js?v=1798629610';
import {curve} from './fil.js?v=1798629610';

const BEND = 40, REACH = 66, DRAW = 1500;
let silver = null;

export function wire(box, still) {
  const canvas = box.querySelector('canvas'), row = box.querySelector('.menu-pierres'), beads = [...row.firstElementChild.children];
  const foot = box.lastElementChild, W = box.clientWidth, r = 1.25;
  const H = Math.max(box.clientHeight, foot.offsetTop + foot.offsetHeight + parseFloat(getComputedStyle(box).paddingBottom));
  const word = box.querySelector('.fermer span').getBoundingClientRect(), under = word.bottom + box.scrollTop;
  const y = row.offsetTop + beads[0].offsetTop + beads[0].offsetHeight / 2, side = W - parseFloat(getComputedStyle(box).paddingRight) / 2;
  canvas.style.height = H + 'px';
  silver ||= new Silver(canvas);
  silver.resize(W, H, Math.min(devicePixelRatio || 1, 2));

  const corner = 17;
  const stops = [
    {x: word.left, y: under, a: 0, z: 2}, {x: side - corner, y: under, a: 0, k: .39, z: 3}, {x: side, y: under + corner, a: 90, k: .39, z: 6},
    {x: side, y: y - BEND, a: 90, k: .39, z: 6}, {x: side - BEND, y, a: 180, k: .39, z: 3},
    {x: -30, y, a: 180, z: 3},
  ];
  const P = [];
  let bend = 0;
  stops.slice(1).forEach((s, i) => { const q = curve({...stops[i], r}, {...s, r}, r); if (P.length) q.shift(); P.push(...q); if (i === stops.length - 3) bend = P.length - 1; });
  const line = silver.upload(buildWire(P)), {at, points} = line, turn = at[bend], edge = points[bend].x;

  // Each stone sits on the wire: straight along the row, then up the bend, where it fades out.
  const base = beads.map(e => e.offsetLeft + e.offsetWidth / 2);
  const seat = shift => {
    const slid = row.scrollLeft;
    beads.forEach((e, i) => {
      const x = base[i] - slid, far = x + shift * (1 + i * .1) - edge;
      if (far <= 0) { e.style.transform = shift ? `translateX(${far + edge - x}px)` : ''; e.style.opacity = 1; return; }
      if (far > REACH - 4) { e.style.opacity = 0; e.style.transform = `translateX(${Math.max(0, W + 40 - x)}px)`; return; }
      const q = points[Math.min(points.length - 1, lower(at, turn - far))];
      e.style.transform = `translate(${(q.x - x).toFixed(2)}px,${(q.y - y).toFixed(2)}px)`;
      e.style.opacity = Math.min(1, (REACH - far) / 12);
    });
  };
  let raf = 0, rest = false, t0 = still ? -DRAW : 0;
  const first = turn + edge - base[0] + 22;
  const step = now => {
    try { if (!silver.ready()) { raf = requestAnimationFrame(step); return; } } catch (e) { console.warn('menu', e); box.classList.add('simple'); return; }
    t0 ||= now;
    const t = Math.min(1, (now - t0) / DRAW), head = line.length * (1 - (1 - t) ** 3);
    silver.begin(0, 0);
    silver.draw(line, {head, light: [0, 0]});
    seat(Math.max(0, first - head));
    rest = t >= 1;
    if (!rest) raf = requestAnimationFrame(step);
  };
  const slide = () => { if (rest) seat(0); };
  raf = requestAnimationFrame(step);
  row.addEventListener('scroll', slide, {passive: true});
  box.classList.add('pret');
  return () => {
    cancelAnimationFrame(raf);
    row.removeEventListener('scroll', slide);
    silver.free(line);
    box.classList.remove('pret');
    beads.forEach(e => e.removeAttribute('style'));
  };
}
