// Our eyes, in their own thread, at two speeds. The second eye looks at the finger on every picture, where the follower knows it to be: a few milliseconds. The reader and the first eye take the whole hand each time they are free: they say which finger is which.
import {EYE, openEye, Sight} from './oeil.mjs';
import {READ, FIND, openReader} from './lecteur.mjs';
import {openShape} from './forme.mjs';
import {findCard, width, ringOnTable} from './taille.mjs';
const here = f => new URL(f, import.meta.url).href, canvas = (w, h) => new OffscreenCanvas(w, h).getContext('2d', {willReadFrequently: true}), panes = new Map([EYE, READ, FIND].map(n => [n, Object.assign(canvas(n, n), {imageSmoothingQuality: 'high'})])); let full = null;
// The picture leaves the graphics chip once, here, and every small cut is then taken from that copy. A look keeps its own until it is over: others go on meanwhile.
const spare = []; function copy(image) { const {width: w, height: h} = image, p = spare.pop() ?? canvas(w, h); if (p.canvas.width !== w || p.canvas.height !== h) Object.assign(p.canvas, {width: w, height: h}); p.globalCompositeOperation = 'copy'; p.drawImage(image, 0, 0); image.close(); return p; }
// n x n points of a picture, once `set` has placed it
const cut = (image, usual) => (set, n = usual) => { const p = panes.get(n); p.setTransform(1, 0, 0, 1, 0, 0); p.fillStyle = n === FIND ? '#727272' : '#888'; p.fillRect(0, 0, n, n); set(p); p.drawImage(image, 0, 0); return p.getImageData(0, 0, n, n).data; };
let chip = 0;  // how long it has worked since the last look
const inTurn = o => { let last = Promise.resolve(); const go = async (g, a) => { const t = performance.now(); try { return await g(...a); } finally { chip += performance.now() - t; } }, f = g => (...a) => last = last.then(() => go(g, a), () => go(g, a)); return {read: f(o.read), find: f(o.find), road: o.road}; };  // the chip reads one picture after the other, in the order they came
const only = new URL(import.meta.url).searchParams.get('voie'), reader = openReader(here('./lecteur/'), only).then(inTurn).catch(e => { console.warn('lecteur', e); return null; });  // where no road leads to the graphics chip, our own eye reads alone
const eye = n => openEye(here(`./oeil_${n}.bin`), here('./oeil.wasm')), ready = (async () => { const {road, ...read} = await reader ?? {}, [finger, shape, side, main] = await Promise.all([eye('doigt'), openShape(here('./forme.bin')), road && eye('cote'), !road && eye('main')]); return new Sight({main, finger, ...read, side, shape}); })(); ready.then(async () => postMessage({ready: true, road: (await reader)?.road().name ?? 'petit oeil'}), e => postMessage({failed: String(e)}));
// q: {finger, W, H, K, s, known, whole, size}: the image is the picture W x H reduced by s. known: the hand as the follower sees it here; whole: the reader is asked too. size: {card: four corners, about, ring: where a ring lies, if one is measured}: then the image is whole, and something is measured on it
onmessage = async ({data: {id, image, q}}) => {
  const sight = await ready, t = performance.now(), own = copy(image), eyes = cut(own.canvas, EYE); if (q.fresh) sight.forget(); let out = [], eye = 0, size = null;
  if (q.known) { try { out = [{...q.known, eye: sight.ring(eyes, q.known, q, q.known.first)}]; } catch (e) { console.error(e); } postMessage({id, quick: out, ms: performance.now() - t}); out = []; }
  if (q.whole) {
    try {
      const h = q.size?.ring ? null : await sight.hand(eyes, q, cut(own.canvas, READ)), t1 = performance.now(); postMessage({id, free: true, chip}); chip = 0; if (h) out = [{...h, eye: sight.ring(eyes, h, q)}]; eye = performance.now() - t1; if (q.size) size = measure(own.canvas, q, out[0]);  // free: the chip has nothing to do, the next picture can come
    } catch (e) { console.error(e); postMessage({id, free: true}); }
    postMessage({id, out, ms: performance.now() - t, eye, size});
  }
  spare.push(own);
};
function measure(image, {W, H, K, finger, size}, hand) {
  if (full?.canvas.width !== W || full.canvas.height !== H) full = canvas(W, H); full.drawImage(image, 0, 0, W, H); const I = {d: full.getImageData(0, 0, W, H).data, w: W, h: H}, card = findCard(I, size.card, K); if (!card) return null;
  if (size.ring) return {card: card.corners, ring: ringOnTable(I, size.ring, card, K)}; if (!hand) return {card: card.corners};
  // the finger where a ring sits, then its knuckle, both on the picture itself
  const at = p => [K.f * p[0] / p[2] + K.cx, K.f * p[1] / p[2] + K.cy], e = hand.eye, c = at(e.ray), d = at(e.ray.map((v, k) => v + .02 * e.d[k])), l = Math.hypot(d[0] - c[0], d[1] - c[1]), way = [(d[0] - c[0]) / l, (d[1] - c[1]) / l], half = e.half * K.f, [a, b, z] = [0, 1, 2].map(k => hand.px[finger + k]), n = Math.hypot(z[0] - a[0], z[1] - a[1]), wayK = [(z[0] - a[0]) / n, (z[1] - a[1]) / n];
  return {card: card.corners, base: width(I, {c, e: way, half, len: .55 * half}, card, K), knuckle: width(I, {c: b, e: wayK, half, len: .35 * half}, card, K)};
}
