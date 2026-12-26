// The reader of hands: 21 points on the picture of a real hand, whatever it does; and the finder, which says where hands are in a whole picture. RTMPose hand and RTMDet nano hand (OpenMMLab, Apache 2.0), taught on real photos, packed by us on fewer bits; our own engine runs them on the graphics chip.
import {chip, openNet} from './moteur.mjs';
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
export async function openReader(dir) {
  const c = await chip(), [net, finder] = await Promise.all([openNet(c, dir + 'main.oeil'), openNet(c, dir + 'trouve.oeil', true)]);
  const find = async rgba => boxes(await finder.run(rgba)), read = async rgba => points((await net.run(rgba))[0]);
  await find(new Uint8Array(4 * FIND * FIND)); await read(new Uint8Array(4 * READ * READ));  // the first readings are slow: they are behind us before the visitor shows a hand
  return {read, find};
}
