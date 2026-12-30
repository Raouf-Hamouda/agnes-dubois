// Is there real graphics hardware? Without it (software rendering) the drawn effects stay off and every photograph is shown whole.
export const hardware = document.documentElement.classList.contains('fil-actif') || (() => {  // the page has already looked, in its first lines: never twice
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
  let late = 0, n = 0;
  return ms => { if (ms > 24) late++; if (++n < 24) return; if (late > n / 2) lighten(); late = n = 0; };  // one long pause is not a slow machine: more than half of the frames must be late
}

/** Is this program ready? The graphics card prepares it on its own side: asking for the result too early would freeze the page (seconds on Windows). */
export const linked = (gl, p) => {
  const x = gl.getExtension('KHR_parallel_shader_compile');
  return !x || gl.isContextLost() || gl.getProgramParameter(p, x.COMPLETION_STATUS_KHR);
};
