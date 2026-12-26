// One detector in its own thread: ?hand or ?skin. Answers in the order of the questions.
import {HandLandmarker, ImageSegmenter} from './vendor/vision_bundle.mjs';
const hand = self.name === 'hand', here = f => new URL(f, import.meta.url).href;
const fileset = n => ({wasmLoaderPath: here('./vendor/wasm/vision_wasm_module_internal.js') + '?i=' + n, wasmBinaryPath: here('./vendor/wasm/vision_wasm_module_internal.wasm')});
const make = async () => {
  let n = 0;
  for (const delegate of ['GPU', 'CPU']) try {
    const o = {canvas: new OffscreenCanvas(1, 1), runningMode: 'VIDEO', baseOptions: {delegate, modelAssetPath: here(hand ? './vendor/hand_landmarker.task' : './vendor/selfie_multiclass_256x256.tflite')}};
    return hand ? await HandLandmarker.createFromOptions(fileset(n++), {...o, numHands: 1, minHandDetectionConfidence: .3, minHandPresenceConfidence: .1, minTrackingConfidence: .1})
      : await ImageSegmenter.createFromOptions(fileset(n++), {...o, outputCategoryMask: false, outputConfidenceMasks: true});
  } catch (e) { console.warn(self.name, delegate, e); }
  throw new Error('vision');
};
const ready = make(); ready.then(() => postMessage({ready: true}), e => postMessage({failed: String(e)}));
const plain = l => l.map(p => ({x: p.x, y: p.y, z: p.z}));
onmessage = async ({data: {id, image, ts}}) => {
  const task = await ready, t = performance.now(); let out = null, move = [];
  try {
    if (hand) { const r = task.detectForVideo(image, ts); out = r.landmarks.map((l, i) => ({lm: plain(l), wl: plain(r.worldLandmarks[i]), label: r.handedness[i][0].categoryName, score: r.handedness[i][0].score})); }
    else { const r = task.segmentForVideo(image, ts), m = r.confidenceMasks; if (m) { out = {skin: m[2].getAsFloat32Array().slice(), face: m[3].getAsFloat32Array().slice()}; move = [out.skin.buffer, out.face.buffer]; } r.close(); }
  } catch (e) { console.error(self.name, e); }
  image.close(); postMessage({id, out, ms: performance.now() - t}, move);
};
