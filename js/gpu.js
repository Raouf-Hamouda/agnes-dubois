// Is there real graphics hardware? Without it (software rendering) the drawn effects stay off and every photograph is shown whole.
export const hardware = (() => {
  try {
    const g = document.createElement('canvas').getContext('webgl2', {failIfMajorPerformanceCaveat: true});
    if (!g) return false;
    const info = g.getExtension('WEBGL_debug_renderer_info'), name = info ? g.getParameter(info.UNMASKED_RENDERER_WEBGL) : '';
    g.getExtension('WEBGL_lose_context')?.loseContext();
    return !/swiftshader|llvmpipe|softpipe|software|basic render/i.test(name);  // drawn by the processor: the browser does not always say so
  } catch { return false; }
})();

/** Frames that keep taking too long on this machine: `lighten` is called, again if that was not enough.
    Feed it the milliseconds between two frames of a running animation. */
export function watch(lighten) {
  let sum = 0, n = 0;
  return ms => { sum += Math.min(ms, 100); if (++n < 30) return; if (sum / n > 24) lighten(); sum = n = 0; };
}
