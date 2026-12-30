// One silver wire for the whole page. The layout carries invisible markers and photos; this module threads a single
// path through them, moves the wire along it with the scroll, and lets each drawn jewel become its photograph.
import {Silver, buildWire, lower} from './argent.js?v=1798629610';
import {watch} from './gpu.js?v=1798629610';

const STEP = 3, LIFT = 3;
const ARRIVAL = 900, DRAWING = 3600;
const RAD = Math.PI / 180;
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const smooth = t => t * t * (3 - 2 * t);
const outCubic = t => 1 - (1 - t) ** 3;
// One step of a critically damped spring: leaves gently, arrives gently, never goes past.
const spring = (x, v, goal, w, dt) => { const n = Math.max(1, Math.ceil(dt / .009)); for (let i = 0; i < n; i++) { const h = dt / n; v += (w * w * (goal - x) - 2 * w * v) * h; x += v * h; } return [x, v]; };
const inOut = t => t < .5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;

export class Fil {
  constructor(main, traces) {
    this.main = main;
    this.traces = traces;
    this.canvas = main.querySelector('canvas.fil');
    this.silver = new Silver(this.canvas);
    this.touch = matchMedia('(pointer: coarse)').matches;
    this.pieces = [];
    this.plucks = [];
    this.pluckData = new Float32Array(16);
    this.light = [0, 0];
    this.aim = [0, 0];
    this.head = this.tail = this.headSpeed = this.tailSpeed = 0;
    this.asked = false;
    this.sharp = 2;
    this.slow = watch(() => { if (this.sharp > 1) { this.sharp -= .5; this.size(); } });
    this.tick = this.tick.bind(this);
    this.listen();
    this.layout();
  }

  // ---------------------------------------------------------------- path

  layout() {
    const root = this.main.getBoundingClientRect(), top = root.top + scrollY, left = root.left;
    this.vw = this.main.clientWidth; this.vh = innerHeight;
    const probe = this.main.querySelector('.fil-mesure');
    this.r = probe.getBoundingClientRect().width / 2;
    const corner = probe.getBoundingClientRect().height, stops = [];
    for (const e of this.main.querySelectorAll('[data-fil]')) {
      if (!e.getClientRects().length) continue;
      const b = e.getBoundingClientRect();
      let x = b.left - left, y = b.top + scrollY - top;
      if (e.dataset.fil === 'piece') { stops.push(this.piece(e, x, y, b.width, b.height)); continue; }
      if (e.dataset.fil === 'anneau') { stops.push(ring(e, x, y, b.width, this.r)); continue; }
      const css = getComputedStyle(e), v = n => num(css.getPropertyValue(n)), last = stops[stops.length - 1];
      if (last && e.dataset.suit === 'y') y = (last.exit || last).y;  // same level as the point before: a true horizontal
      if (last && e.dataset.suit === 'x') x = (last.exit || last).x;  // straight above or below it
      const s = {x, y, a: v('--a'), k: v('--k') ?? .42, v: v('--v'), z: v('--z') ?? 8, r: this.r * (v('--r') ?? 1)}, out = v('--b');
      if (out === null) { stops.push(s); continue; }
      // a corner: straight on one side, a quarter of a circle, straight on the other side
      const c = corner * (v('--c') ?? 1), at = (deg, sign) => ({x: x + sign * Math.cos(deg * RAD) * c, y: y + sign * Math.sin(deg * RAD) * c});
      stops.push({...s, ...at(s.a, -1), k: .39}, {...s, ...at(out, 1), a: out, k: .39});
    }
    this.main.querySelectorAll('[data-fil="piece"]').forEach(e => { e.style.visibility = ''; });
    const P = [], knots = [], add = (p) => P.push(p);
    let from = null;
    const legs = [];
    for (let i = 0; i < stops.length; i++) {
      const s = stops[i];
      if (s.piece || s.ring) {
        if (from) legs.push({kind: 'leg', a: from, b: s.entry});
        legs.push({kind: s.ring ? 'ring' : 'piece', p: s});
        from = s.exit;
      } else {
        if (s.a == null) {
          const q = stops[i - 1], n = stops[i + 1], A = q?.exit || q, B = n?.entry || n;
          s.a = Math.atan2((B || s).y - (A || s).y, (B || s).x - (A || s).x) / RAD;
        }
        if (from) legs.push({kind: 'leg', a: from, b: s});
        from = s;
      }
    }
    for (const leg of legs) {
      if (leg.kind === 'leg') {
        const pts = curve(leg.a, leg.b, this.r);
        if (P.length) pts.shift();
        pts.forEach(add);
        leg.b.at = P.length - 1;
        leg.b.leg = true;
      } else if (leg.kind === 'ring') {
        leg.p.first = P.length - 1;
        leg.p.points.slice(1).forEach(add);
        leg.p.last = P.length - 1;
      } else {
        const p = leg.p, first = P.length;
        p.first = Math.max(0, first - 1);
        p.points.forEach((q, i) => { if (i || !P.length) add(q); });
        p.last = P.length - 1;
        // The wire leaves from another point of the jewel: it runs there unseen, along the metal already drawn.
        const l = p.points[p.points.length - 1], n = Math.max(2, Math.round(Math.hypot(p.exit.x - l.x, p.exit.y - l.y) / STEP / 4));
        for (let i = 0; i <= n; i++) add({x: l.x + (p.exit.x - l.x) * i / n, y: l.y + (p.exit.y - l.y) * i / n, r: -4, z: 0, stiff: 1, photo: 0});
        p.away = P.length - 1;
      }
    }
    if (this.wire) this.silver.free(this.wire);
    this.wire = this.silver.upload(buildWire(P));
    this.painted = null;
    if (!this.warmed) { this.warmed = true; this.silver.warm(this.wire); }
    const at = this.wire.at, max = Math.max(1, document.documentElement.scrollHeight - this.vh);
    // ------------- scroll position at which the head reaches each stop
    let S = -1e7, prev = 0;
    const knot = (scroll, s) => { S = Math.max(S + .5, scroll); knots.push([Math.min(S, max), s]); prev = s; };
    const RATE = .06;  // pixels of scroll for one pixel of wire
    this.pieces.forEach((p, i) => {
      p.sIn = at[p.first]; p.sEnd = at[p.last]; p.sOut = at[p.away];
      p.strands = p.strokes.filter((_, i) => !p.trace.strokes[i].g).map(s => s.map(k => at[k + p.first]));
      p.centre = p.y + p.h * p.focus + top - this.vh / 2;
    });
    let before = null;
    for (const s of stops) {
      if (s.piece) {
        const p = s.piece;
        if (p.auto) {
          knot(0, p.sOut); p.from = 0; p.to = 0; before = p; p.leave = this.vh * .04; knot(p.leave, p.sOut);
          continue;
        }
        p.from = Math.max(S + (p.sIn - prev) * RATE, p.y + top - this.vh * .72);  // as soon as a good part of it is in the window
        knot(p.from, p.sIn);
        p.to = Math.max(S + this.vh * .3, p.centre - this.vh * .06);
        knot(p.to, p.sEnd);
        p.leave = p.to + this.vh * .10;
        knots.push([Math.min(p.to + 1, max), p.sOut]);
        S = p.leave; knots.push([Math.min(S, max), p.sOut]); prev = p.sOut;
        before = p;
      } else if (s.ring) {
        const a = at[s.first], b = at[s.last], near = Math.min(s.y + s.h / 2 + top - this.vh / 2, max);
        knot(Math.max(S + (a - prev) * RATE, near - this.vh * .55), a);
        knot(Math.max(S + this.vh * .2, near - this.vh * .02), b);
      } else if (s.leg) {
        const a = at[s.at];
        knot(Math.max(S + (a - prev) * (s.v ?? RATE), s.y + top - this.vh * .88), a);
      }
    }
    this.knots = knots;
    this.pieces.forEach(p => { if (p.beads.length && p.state === 'idle') this.seats(p); });
    this.end = at[at.length - 1];
    this.marks = [...this.main.querySelectorAll('[data-passage]')].map(el => {
      const b = el.getBoundingClientRect(), x = b.left - left + b.width * (num(el.dataset.passage) ?? .5), y = b.top + scrollY - top;
      let best = 1e9, k = 0;
      for (let i = 0; i < P.length; i += 2) { const d = Math.hypot(P[i].x - x, P[i].y - y); if (d < best) { best = d; k = i; } }
      return {el, s: at[k]};
    });
    this.top = top;
    this.size();
    this.resume();
    this.ask();
  }

  piece(el, x, y, w, h) {
    const name = el.dataset.trace, t = this.traces[name], [W, H] = t.size, k = w / W;
    let p = this.pieces.find(q => q.el === el);
    if (!p) {
      p = {el, name, state: 'idle', auto: el.hasAttribute('data-auto'), focus: num(el.dataset.focus) ?? .5, photo: el.querySelector('img.complete'), beads: [...(el.nextElementSibling?.matches('.billes') ? el.nextElementSibling.querySelectorAll('img') : [])], fade: 1, trace: t};
      this.pieces.push(p);
    }
    Object.assign(p, {x, y, w, h, k});
    const pts = [];
    p.strokes = [];
    let ghost = false;
    for (let s of t.strokes) {
      if (p.auto && !p.strokes.length) s = {...s, p: s.p.slice(9)};  // the wire ends just inside the first arc of the 3D ring
      // The wire disappears and comes back at once, never in a taper.
      if (s.g && pts.length) pts.push({...pts[pts.length - 1], r: -4});
      if (!s.g && ghost) { const [a, b] = s.p[0]; pts.push({...pts[pts.length - 1], x: x + a * k, y: y + b * k, r: -4}); }
      ghost = s.g;
      const start = pts.length;
      // Drawn as the same thin wire as everywhere else, its path eased: the width and the wobbles of the trace never show.
      for (let i = 0; i < s.p.length; i++) {
        let px = 0, py = 0;
        const n = Math.min(3, i, s.p.length - 1 - i);
        for (let j = i - n; j <= i + n; j++) { px += s.p[j][0] / (2 * n + 1); py += s.p[j][1] / (2 * n + 1); }
        const d = s.p[i][2];
        const q = {x: x + px * k, y: y + py * k, r: s.g ? -4 : p.auto ? Math.max(d * k / 2 + (t.trim ?? .6), .5) : this.r, z: LIFT, stiff: 1};
        const l = pts[pts.length - 1];
        if (!l || pts.length === start || Math.hypot(q.x - l.x, q.y - l.y) > .8) pts.push(q);
      }
      p.strokes.push([start, pts.length - 1]);
      
    }
    p.points = pts;
    const a = pts[0], b = pts[Math.min(6, pts.length - 1)], [ex, ey, ea] = t.exit;
    return {piece: p, get points() { return p.points; }, set first(v) { p.first = v; }, get first() { return p.first; }, set last(v) { p.last = v; }, set away(v) { p.away = v; },
      entry: {x: a.x, y: a.y, a: Math.atan2(b.y - a.y, b.x - a.x) / RAD, k: .5, z: 0, r: a.r},
      exit: p.exit = {x: x + ex * k, y: y + ey * k, a: num(el.dataset.sortie) ?? ea, k: .5, z: 0, r: this.r, x0: 1}};
  }

  // ---------------------------------------------------------------- drawing

  size() {
    this.over = Math.round(this.vh * (this.touch ? .4 : .12));
    const h = this.vh + this.over * 2, dpr = Math.min(devicePixelRatio || 1, this.sharp, this.vw * h > 3.2e6 ? 1.5 : 2);
    this.canvas.style.height = h + 'px';
    this.painted = null;
    this.silver.resize(this.vw, h, dpr);
  }

  place(scroll) {
    const K = this.knots;
    if (!K.length) return 0;
    if (scroll < K[0][0]) return 0;
    if (scroll <= K[0][0]) return K[0][1];
    for (let i = 1; i < K.length; i++) if (scroll <= K[i][0]) {
      const [a, s] = K[i - 1], [b, t] = K[i];
      return b > a ? s + (t - s) * (scroll - a) / (b - a) : t;
    }
    return K[K.length - 1][1];
  }

  // Fastest speed of the tip, in pixels per second: quick between two scenes, calm in a jewel, and hardly quicker when the visitor goes on.
  pace(scroll, gap) {
    const wide = Math.max(this.vh, this.vw * .7), quick = this.pieces.length ? Math.min(wide * 4, Math.max(wide * 2.6, gap * 2.2)) : Math.max(9000, gap * 6), p = this.pieces.find(q => !q.auto && q.state === 'idle' && this.head < q.sEnd);
    if (!p) return quick;
    const calm = (p.sEnd - p.sIn) / 2.2, gone = clamp((scroll - p.leave) / (this.vh * .45)), near = smooth(clamp((this.head - p.sIn + 700) / 700));
    return quick + (calm * (1 + .6 * gone) - quick) * near;
  }

  // The tail: it lets go of the previous jewel and slides into the next one while the head finishes it.
  follow(scroll) {
    let t = 0, prev = 0;
    for (const p of this.pieces) {
      if (scroll < p.from) return prev;
      if (scroll < p.to) {
        const u = clamp((scroll - p.from) / Math.max(1, p.to - p.from) * 1.6 - .6);
        return prev + (p.sIn - prev) * inOut(u);
      }
      prev = p.sOut;
      t = scroll < p.leave ? p.sIn : p.sOut;
    }
    return Math.max(t, prev && scroll >= this.pieces[this.pieces.length - 1].leave ? prev : t);
  }

  ask() {
    if (!this.asked) { this.asked = true; requestAnimationFrame(this.tick); }
  }

  tick(now) {
    this.asked = false;
    if (!this.wire) return;
    try { if (!this.silver.ready()) return this.ask(); } catch (e) { console.warn('fil', e); this.wire = null; document.documentElement.classList.remove('fil-actif'); return; }
    for (const m of this.marks) if (!m.done && this.head >= m.s) { m.done = true; m.el.classList.add('passe'); m.el.dispatchEvent(new CustomEvent('passage')); }
    const dt = Math.min(.05, (now - (this.last || now)) / 1000);
    if (this.busy) this.slow(now - this.last);
    this.last = now;
    const scroll = scrollY, y = scroll - this.top - this.over;
    let busy = false;

    const auto = this.pieces.find(p => p.auto && p.state !== 'done');
    let head = this.place(scroll), tail = this.follow(scroll);
    if (auto) {
      if (scroll > this.vh * .5) { this.finish(auto, true); busy = true; } else {
        busy = true;
        auto.t0 ??= now + 60;
        const t = clamp((now - auto.t0) / ARRIVAL);
        this.head = head = auto.sIn * outCubic(t) * .999; tail = 0;
        // The wire waits at the point of the ring until the model is there, then goes on as the ring itself.
        if (t >= 1 && auto.live !== undefined) {
          if (!auto.live) this.finish(auto); else {
            auto.t1 ??= now;
            const u = clamp((now - auto.t1) / DRAWING);
            auto.live.draw(u < 1 ? Math.max(.002, inOut(u) * .35 + u * .65) : 1);
            tail = auto.sIn * inOut(clamp(u / .3));
            if (u >= 1) { auto.live.free(); this.finish(auto); }
          }
        }
        this.tail = tail;
      }
    } else {
      const before = this.head;
      [this.head, this.headSpeed] = spring(this.head, this.headSpeed, head, 9, dt);
      [this.tail, this.tailSpeed] = spring(this.tail, this.tailSpeed, tail, 9, dt);
      const most = dt * this.pace(scroll, head - before);
      if (this.head - before > most) { this.head = before + most; this.headSpeed = most / Math.max(dt, .001); }
      if (this.tail > this.head) { this.tail = this.head; this.tailSpeed = Math.min(this.tailSpeed, this.headSpeed); }  // the end of the wire never overtakes its tip
      if (Math.abs(head - this.head) + Math.abs(tail - this.tail) > .5) busy = true;
      else { this.head = head; this.tail = tail; this.headSpeed = this.tailSpeed = 0; }
    }
    for (const p of this.pieces) {
      if (p.auto) continue;
      const seated = this.ride(p);
      if (p.state === 'idle' && this.head >= p.sEnd - 2 && seated) this.finish(p);
      if (p.state === 'idle' && scroll > p.to + this.vh) this.finish(p, true);
    }
    for (const p of this.pieces) if (p.step && p.step(now)) busy = true;

    for (let i = 0; i < 2; i++) {
      this.light[i] += (this.aim[i] - this.light[i]) * (1 - Math.exp(-dt * 4));
      if (Math.abs(this.aim[i] - this.light[i]) > .002) busy = true;
    }
    this.plucks = this.plucks.filter(q => (q.age += dt) < 1.6);
    if (this.plucks.length) busy = true;
    this.pluckData.fill(0);
    this.plucks.slice(-4).forEach((q, i) => this.pluckData.set([q.s, q.a, q.age, 0], i * 4));

    // ------------- draw what is in the window, jewel by jewel
    // The canvas is a window on the page, a little taller than the screen: while the wire has not changed and that window
    // still covers the screen, the page simply slides with it and nothing is painted again.
    const was = this.painted, same = was && !this.plucks.length && !this.pieces.some(p => p.step) && Math.abs(y - was.y) < this.over * .5
      && Math.abs(this.head - was.head) + Math.abs(this.tail - was.tail) < .2 && Math.abs(this.light[0] - was.lx) + Math.abs(this.light[1] - was.ly) < .002;
    if (same) { this.busy = busy; if (busy) this.ask(); return; }
    // one last painting when a touched wire is at rest again, or a drawn jewel has become its photograph
    this.painted = this.plucks.length || this.pieces.some(p => p.step) ? null : {y, head: this.head, tail: this.tail, lx: this.light[0], ly: this.light[1]};
    this.canvas.style.transform = `translate3d(0,${Math.round(y)}px,0)`;
    const S = this.silver, light = [this.light[0], this.light[1] + scroll * .00016 % 1];
    S.begin(0, y);
    const o = {tail: this.tail, head: this.head, light, plucks: this.pluckData};
    let at = 0;
    const see = (a, b, all) => this.visible(a, b, y, all);
    for (const p of [...this.pieces, null]) {
      const end = p ? p.sIn : this.end;
      if (see(at, end)) S.draw(this.wire, {...o, from: at, to: end});
      if (p) {
        if (p.fade > .003 && this.head > p.sIn && !p.auto && see(p.sIn, p.sEnd, true))
          p.strands.forEach(([a, b], i) => S.draw(this.wire, {...o, from: a, to: b, tail: i ? a : Math.min(this.tail, a), head: Math.min(o.head, b), fade: p.fade}));
        at = p.sOut;
      }
    }
    this.busy = busy;
    if (busy) this.ask();
  }

  visible(a, b, y, all) {
    if (!all && (b <= this.tail || a >= this.head)) return false;
    const {at, points} = this.wire, i = lower(at, a), j = Math.min(points.length - 1, lower(at, b)), h = this.silver.h;
    for (let k = i; k <= j; k += 12) if (points[k].y > y - 60 && points[k].y < y + h + 60) return true;
    return false;
  }

  // ---------------------------------------------------------------- from drawing to photograph

  finish(p, quick) {
    if (p.state === 'done') return;
    p.state = 'done';
    this.painted = null;
    p.el.classList.add('fini');
    setTimeout(() => p.el.dispatchEvent(new CustomEvent('fini')), quick ? 0 : 1100);
    if (p.auto && p.live) { p.live.draw(1); p.live.free(); }
    if (quick || p.auto) { p.fade = 0; p.step = null; p.beads.forEach(b => b.remove()); this.head = Math.max(this.head, p.sOut); this.tail = Math.max(this.tail, p.sIn); return; }
    const t0 = p.ended = performance.now();
    p.step = now => {
      p.fade = 1 - smooth(clamp((now - t0 - 150) / 600));
      p.beads.forEach(b => { b.style.opacity = p.fade; });
      if (p.fade > 0) return true;
      p.beads.forEach(b => b.remove());
      p.step = null;
      return false;
    };
    this.ask();
  }

  // The stones of a jewel: which wire carries each one, and where it stops.
  seats(p) {
    const {at, points} = this.wire, lines = p.strokes.filter((_, i) => !p.trace.strokes[i].g);
    p.rides = p.beads.map((b, i) => {
      const [a, z] = lines[i].map(k => k + p.first), cx = p.x + num(b.dataset.x) * p.k, cy = p.y + num(b.dataset.y) * p.k;
      let seat = a, best = 1e9;
      for (let k = Math.round(a + (z - a) * .55); k <= z; k++) { const d = Math.hypot(points[k].x - cx, points[k].y - cy); if (d < best) { best = d; seat = k; } }
      // direction of the wire, read over a length close to the size of the stone so that it turns without shaking
      const span = 7, spot = k => { const n = clamp(k, a, z), m = Math.floor(n), f = n - m, u = points[m], v = points[Math.min(z, m + 1)]; return [u.x + (v.x - u.x) * f, u.y + (v.y - u.y) * f]; };
      const angle = k => { const [x0, y0] = spot(k - span), [x1, y1] = spot(k + span); return Math.atan2(y1 - y0, x1 - x0); };
      const half = b.offsetWidth * .36;
      return {b, a, seat, angle, cx, cy, half, dx: cx - points[seat].x, dy: cy - points[seat].y, soft: clamp((at[z] - at[seat] - half) * .92, 20, 150)};
    });
  }

  // Each stone is carried by the tip of the wire that is being drawn, slows down and settles at its place.
  // Its position depends on the wire only: scrolling back takes it back. True when all are seated.
  ride(p) {
    if (!p.rides?.length || p.state !== 'idle') return true;
    const {at, points} = this.wire;
    let seated = true;
    for (const j of p.rides) {
      const start = at[j.a], end = at[j.seat], push = this.head - j.half;
      if (push < end + j.soft - 1) seated = false;
      if (push < start) { j.b.style.opacity = 0; continue; }
      const h = clamp(.5 + .5 * (end - push) / j.soft), s = Math.max(start, end + (push - end) * h - j.soft * h * (1 - h));  // the lower of the two, without a corner
      const k = clamp(lower(at, s), j.a + 1, j.seat), q = points[k], o = points[k - 1], f = clamp((s - at[k - 1]) / Math.max(.001, at[k] - at[k - 1]));
      const turn = j.angle(k - 1 + f) - j.angle(j.seat), e = smooth(clamp((s - start) / Math.max(1, end - start)));
      j.b.style.opacity = clamp((push - start) / 40);
      j.b.style.transform = `translate(${(o.x + (q.x - o.x) * f - j.cx + j.dx * e).toFixed(2)}px,${(o.y + (q.y - o.y) * f - j.cy + j.dy * e).toFixed(2)}px) rotate(${Math.atan2(Math.sin(turn), Math.cos(turn)).toFixed(4)}rad)`;
    }
    return seated;
  }

  // ---------------------------------------------------------------- events

  resume() {
    if (this.pieces.some(p => p.auto && p.state !== 'done') && scrollY < this.vh * .5) return;
    const fresh = !this.head;
    this.head = this.place(fresh && !this.pieces.length ? scrollY - this.vh * .9 : scrollY); this.tail = this.follow(scrollY);
    this.pieces.forEach(p => { if (p.state === 'idle' && this.head >= p.sEnd - 2) this.finish(p, true); });
  }

  listen() {
    addEventListener('scroll', () => this.ask(), {passive: true});
    for (const n of ['pageshow', 'visibilitychange']) (n === 'pageshow' ? window : document).addEventListener(n, () => { this.painted = null; this.ask(); });
    let w = innerWidth, h = 0;
    const watch = new ResizeObserver(() => {
      const n = this.main.offsetHeight;
      if (innerWidth === w && Math.abs(n - h) < 2) return;
      w = innerWidth; h = n;
      clearTimeout(this.wait);
      this.wait = setTimeout(() => this.layout(), 60);
    });
    h = this.main.offsetHeight;
    watch.observe(this.main);
    this.main.addEventListener('load', () => this.ask(), true);
    if (this.touch) {
      // a finger on the wire plucks it, as the mouse does on a computer
      addEventListener('pointerdown', e => {
        if (!this.wire) return;
        const x = e.clientX - this.main.getBoundingClientRect().left, y = e.clientY + scrollY - this.top, d = 20;
        for (const k of [-1, 1]) this.touchWire({x: x - d, y: y - d * k}, {x: x + d, y: y + d * k});
      }, {passive: true});
      return;
    }
    let last = null;
    addEventListener('pointermove', e => {
      this.aim = [(e.clientX / innerWidth - .5) * .34, (e.clientY / innerHeight - .5) * .26];
      const q = {x: e.clientX - this.main.getBoundingClientRect().left, y: e.clientY + scrollY - this.top};
      if (last && this.wire) this.touchWire(last, q);
      last = q;
      this.ask();
    }, {passive: true});
  }

  // Crossing the wire with the pointer makes it sing.
  touchWire(a, b) {
    const {at, points} = this.wire, i0 = lower(at, this.tail), i1 = lower(at, this.head), speed = Math.hypot(b.x - a.x, b.y - a.y);
    if (speed < 3) return;
    for (let i = Math.max(1, i0); i < i1; i += 3) {
      const p = points[i], q = points[Math.min(i + 3, points.length - 1)];
      if (p.stiff > .3 || Math.abs(p.y - b.y) > 90 || !cross(a, b, p, q)) continue;
      if (this.plucks.some(k => Math.abs(k.s - at[i]) < 60 && k.age < .25)) continue;
      const side = Math.sign((q.x - p.x) * (b.y - a.y) - (q.y - p.y) * (b.x - a.x)) || 1;
      this.plucks.push({s: at[i], a: side * Math.min(11, 2.5 + speed * .16), age: 0});
      this.ask();
      return;
    }
  }
}

/** Threads the wire through the page, unless the visitor asked for less motion or the browser cannot draw it. */
export async function start(opening) {
  const main = document.querySelector('main'), root = document.documentElement;
  if (!root.classList.contains('fil-actif') || !main?.querySelector('canvas.fil')) return null;
  try {
    const need = main.querySelector('[data-trace]');
    const [traces] = await Promise.all([need ? fetch(new URL('./traces.json' + new URL(import.meta.url).search, import.meta.url)).then(r => r.json()) : {}, document.fonts.ready]);
    const fil = window.fil = new Fil(main, traces), first = fil.pieces.find(p => p.auto);
    if (first) {
      const model = opening ? opening(first.el).catch(e => { console.warn('bague', e); return null; }) : null;
      Promise.race([model, new Promise(ok => setTimeout(ok, 7000, null))]).then(m => { first.live = m; if (m && first.state === 'done') { m.draw(1); m.free(); } fil.ask(); });
    }
    return fil;
  } catch (e) {
    root.classList.remove('fil-actif');
    console.warn('fil', e);
    return null;
  }
}

const num = v => { const n = parseFloat(v); return Number.isFinite(n) ? n : null; };
const cross = (a, b, c, d) => {
  const s = (p, q, r) => (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
  return s(a, b, c) * s(a, b, d) < 0 && s(c, d, a) * s(c, d, b) < 0;
};

// The last form: a closed ring, thicker than the wire that draws it.
function ring(el, x, y, w, r) {
  const R = w / 2, cx = x + R, cy = y + R, a0 = (num(el.dataset.debut) ?? -90) * RAD, thick = r * (num(el.dataset.epaisseur) ?? 1), n = Math.round(2 * Math.PI * R / STEP), points = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, a = a0 + t * 2 * Math.PI;
    points.push({x: cx + Math.cos(a) * R, y: cy + Math.sin(a) * R, r: thick, z: LIFT, photo: 0, stiff: 1});
  }
  const p = points[0], q = points[n];
  return {ring: true, x, y, w, h: w, points, entry: {x: p.x, y: p.y, a: a0 / RAD + 90, k: .45, z: LIFT, r: thick}, exit: {x: q.x, y: q.y, a: a0 / RAD + 90, k: .4, z: LIFT, r: thick}};
}

// A springy curve between two stops, evenly sampled, with a thickness that eases into the jewel it reaches.
export function curve(a, b, r) {
  const d = Math.hypot(b.x - a.x, b.y - a.y), ka = (a.k ?? .42) * d, kb = (b.k ?? .42) * d;
  const p1 = {x: a.x + Math.cos(a.a * RAD) * ka, y: a.y + Math.sin(a.a * RAD) * ka}, p2 = {x: b.x - Math.cos(b.a * RAD) * kb, y: b.y - Math.sin(b.a * RAD) * kb};
  const raw = [];
  for (let i = 0; i <= 240; i++) {
    const t = i / 240, u = 1 - t, c = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
    raw.push({x: c[0] * a.x + c[1] * p1.x + c[2] * p2.x + c[3] * b.x, y: c[0] * a.y + c[1] * p1.y + c[2] * p2.y + c[3] * b.y});
  }
  const len = [0];
  for (let i = 1; i < raw.length; i++) len.push(len[i - 1] + Math.hypot(raw[i].x - raw[i - 1].x, raw[i].y - raw[i - 1].y));
  const L = len[len.length - 1], n = Math.max(2, Math.round(L / STEP)), out = [];
  const ra = a.r ?? r, rb = b.r ?? r, za = a.z ?? LIFT, zb = b.z ?? LIFT;
  const body = Math.min(ra, rb) > r * 1.3 ? Math.min(ra, rb) : r;
  const inn = Math.min(L * .8, 150 + Math.abs(rb - r) * 26), out_ = Math.min(L * .8, 150 + Math.abs(ra - r) * 26);
  for (let i = 0; i <= n; i++) {
    const s = L * i / n, j = Math.min(raw.length - 1, Math.max(1, lower(len, s))), f = (s - len[j - 1]) / Math.max(1e-6, len[j] - len[j - 1]);
    const e = smooth(clamp((s - (L - inn)) / inn)), g = 1 - smooth(clamp(s / out_));
    out.push({
      x: raw[j - 1].x + (raw[j].x - raw[j - 1].x) * f, y: raw[j - 1].y + (raw[j].y - raw[j - 1].y) * f,
      r: body + (rb - body) * e + (ra - body) * g, z: LIFT,
      photo: 0, stiff: Math.max(rb !== r || zb === 0 ? e : 0, ra !== r || za === 0 ? g : 0),
    });
  }
  return out;
}
