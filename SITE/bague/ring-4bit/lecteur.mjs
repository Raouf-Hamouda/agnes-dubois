// The reader of hands: 21 points on the picture of a real hand, whatever it does; and the finder, which says where hands are in a whole picture. RTMPose hand and RTMDet nano hand (OpenMMLab, Apache 2.0), taught on real photos, packed by us on fewer bits; our own engine runs them on the graphics chip, by whichever road the browser opens to it.
import * as calculus from './moteur.mjs';
import * as drawing from './moteur_gl.mjs';
export const READ = 256, FIND = 320;  // the reader looks at 256 x 256 points of the picture, the finder at 320 x 320
const BINS = 512;
export function points(H) {
  // each point is a hill over 512 places, across then down: its top, then the middle of its upper half, finer than one place
  const top = o => { let b = 0; for (let i = 1; i < BINS; i++) if (H[o + i] > H[o + b]) b = i; const m = H[o + b]; let s = 0, t = 0; for (let i = Math.max(0, b - 10); i <= Math.min(BINS - 1, b + 10); i++) { const v = H[o + i] - .5 * m; if (v > 0) { s += v; t += v * i; } } return [s ? t / s : b, m]; };
  return Array.from({length: 21}, (_, k) => { const [x, a] = top(2 * k * BINS), [y, b] = top((2 * k + 1) * BINS); return [x / BINS * 2 - 1, y / BINS * 2 - 1, Math.min(a, b)]; });
}
// what the finder says at every place of its three maps (how sure, then how far the four sides are) -> boxes [left, top, right, bottom, how sure], the surest first, one for each hand
export function boxes(R) {
  const B = []; for (let m = 0; m < 3; m++) { const sure = R[2 * m], far = R[2 * m + 1], step = 8 << m, n = FIND / step; for (let i = 0; i < n * n; i++) { const p = 1 / (1 + Math.exp(-sure[i])); if (p <= .05) continue; const x = i % n * step, y = Math.floor(i / n) * step, f = k => far[4 * i + k] * step; B.push([x - f(0), y - f(1), x + f(2), y + f(3), p]); } }
  B.sort((a, b) => b[4] - a[4]); const size = b => Math.max(0, b[2] - b[0]) * Math.max(0, b[3] - b[1]), kept = []; for (const b of B) { if (kept.length >= 100) break; if (kept.every(k => { const s = Math.max(0, Math.min(b[2], k[2]) - Math.max(b[0], k[0])) * Math.max(0, Math.min(b[3], k[3]) - Math.max(b[1], k[1])); return s <= .6 * (size(b) + size(k) - s); })) kept.push(b); } return kept;
}
// A hand drawn by hand, in numbers: its 21 points in a square of 256. A phone must read it as it is before it is believed: some chips answer fast and wrong, and say nothing.
const KNOWN = [[128, 226], [98, 206], [76, 180], [60, 158], [46, 140], [100, 134], [93, 100], [89, 78], [86, 58], [124, 128], [123, 90], [122, 66], [121, 44], [147, 133], [152, 98], [155, 75], [157, 55], [168, 145], [178, 119], [184, 102], [190, 86]];
export function drawn(n, k = n / 256) {
  const a = new Uint8Array(4 * n * n), S = []; for (const f of [1, 5, 9, 13, 17]) { S.push([0, f, 17, 15]); for (let j = 0; j < 3; j++) S.push([f + j, f + j + 1, 11.5 - 1.3 * j, 10.2 - 1.3 * j]); } S.push([5, 9, 15, 15], [9, 13, 15, 15], [13, 17, 14, 13], [1, 5, 14, 14]);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const X = (x + .5) / k, Y = (y + .5) / k; let h = 0; for (const [i, j, r, q] of S) { const [ax, ay] = KNOWN[i], [bx, by] = KNOWN[j], dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, ((X - ax) * dx + (Y - ay) * dy) / (dx * dx + dy * dy))), w = r + (q - r) * t; h = Math.max(h, 1 - ((X - ax - t * dx) ** 2 + (Y - ay - t * dy) ** 2) / (w * w)); }
    const e = Math.min(1, h * 6), l = .62 + .38 * Math.sqrt(h), o = 4 * (y * n + x); [[226, 92], [178, 104], [150, 112]].forEach(([s, b], c) => { a[o + c] = b + (s * l - b) * e; }); a[o + 3] = 255;
  } return a;
}
const inTime = (p, ms) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(Error('too slow to open')), ms))]);
// The roads to the graphics chip, the fastest first: calculations with short numbers, with exact ones, then drawings, which every phone knows.
const ROADS = [['calcul court', calculus, () => calculus.chip()], ['calcul', calculus, () => calculus.chip(false)], ['dessin', drawing, () => drawing.chip()]];
async function open(dir, [name, engine, chip]) {
  const c = await chip(); if (name === 'calcul court' && !c.small) throw Error('no short numbers');
  const [net, finder] = await Promise.all([engine.openNet(c, dir + 'main.oeil'), engine.openNet(c, dir + 'trouve.oeil', true)]), find = async rgba => boxes(await finder.run(rgba)), read = async rgba => points((await net.run(rgba))[0]);
  // the first readings are slow: they are behind us before the visitor shows a hand
  const P = await read(drawn(READ)), off = P.map(([x, y], i) => Math.hypot((x + 1) * 128 - KNOWN[i][0], (y + 1) * 128 - KNOWN[i][1])).sort((a, b) => a - b), B = (await find(drawn(FIND)))[0]; if (!(off[10] < 12) || !(B?.[4] > .2)) throw Error(`reads wrong: ${off[10]} ${B?.[4]}`);
  return {read, find, name, off: off[10], box: B};
}
export async function openReader(dir, only = null) {
  let at = 0, now = null; const next = async () => { for (; at < ROADS.length; at++) { if (only && ROADS[at][0] !== only) continue; try { return await inTime(open(dir, ROADS[at]), 25000); } catch (e) { console.warn('lecteur', ROADS[at][0], String(e)); } } throw Error('no road to the graphics chip'); };
  now = await next(); let lost = 0;
  // a phone takes its chip back when the page goes behind another one: the road is opened again, or the next one
  const use = what => async rgba => { try { const r = await now[what](rgba); lost = 0; return r; } catch (e) { console.warn('lecteur', String(e)); if (++lost > 2) { at++; lost = 0; } now = await next(); return now[what](rgba); } };
  return {read: use('read'), find: use('find'), road: () => now};
}
