// The same engine as moteur.mjs, for the phones whose browser does not open the graphics chip to calculations (WebGPU): here every step is drawn like a picture (WebGL 2), with the same numbers and the same answers.
// Every picture inside is kept as four sheets, its slices of four channels one under the other: the four points of a small square lie at the same place of the four sheets. They are drawn together, so the numbers of the network, the heaviest thing to fetch, are fetched once for four.
const up = c => c + 3 >> 2, two = v => v + 1 >> 1, HEAD = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D; precision highp sampler2DArray; precision highp usampler2D;
uniform sampler2DArray X, G, A; uniform sampler2D B, L, I; uniform usampler2D W; uniform ivec3 x, y; uniform ivec4 k; uniform int u; uniform vec2 v;
vec4 at(sampler2DArray t, ivec3 s, int px, int py, int z) { return texelFetch(t, ivec3(px >> 1, (py >> 1) + z * (s.y + 1 >> 1), (px & 1) + 2 * (py & 1)), 0); }
vec4 four(uint a) { return vec4(ivec4(int(a) << 24, int(a) << 16, int(a) << 8, int(a)) >> 24); }
`, OUT = [0, 1, 2, 3].map(i => `layout(location = ${i}) out vec4 o${i};`).join(' '), PLACE = 'ivec2 p = ivec2(gl_FragCoord.xy); int h = y.y + 1 >> 1, s = p.y / h; p.y -= s * h; p *= 2;', Q = [0, 1, 2, 3], NEXT = ['p', 'p + ivec2(1, 0)', 'p + ivec2(0, 1)', 'p + 1'];
// x, y: width, height and slices of what is read and what is drawn; k: size of the window, step, its middle
const BLOCK = {
  pack: `uvec4 w = texelFetch(W, ivec2(i, r), 0); mat4 m = mat4(four(w.x), four(w.y), four(w.z), four(w.w));`,
  half: `uvec4 w = texelFetch(W, ivec2(2 * i, r), 0), z = texelFetch(W, ivec2(2 * i + 1, r), 0); mat4 m = mat4(unpackHalf2x16(w.x), unpackHalf2x16(w.y), unpackHalf2x16(w.z), unpackHalf2x16(w.w), unpackHalf2x16(z.x), unpackHalf2x16(z.y), unpackHalf2x16(z.z), unpackHalf2x16(z.w));`};
const WAKE = [a => a, a => `${a} / (1. + exp(min(-${a}, vec4(10.))))`, a => `clamp(${a} * .16666667 + .5, 0., 1.)`];
const conv = (how, one, g, add, act) => { const sum = `for (int i = 0; i < x.z; i++) { ${BLOCK[how]} ${Q.map(n => `a${n} += m * (at(X, x, c${n}.x, c${n}.y, i)${g ? ' * texelFetch(G, ivec3(0, i, 0), 0)' : ''}${one ? '' : ` * e${n}`});`).join(' ')} }`; return `${OUT}
void main() { ${PLACE} vec4 ${Q.map(n => `a${n} = vec4(0.)`).join(', ')};
${one ? `ivec2 ${Q.map(n => `c${n} = (${NEXT[n]}) * k.y`).join(', ')}; int r = s; ${sum}` : `for (int j = 0; j < k.x; j++) for (int h = 0; h < k.x; h++) { ivec2 d = ivec2(h, j) - k.z, ${Q.map(n => `t${n} = (${NEXT[n]}) * k.y + d, c${n} = clamp(t${n}, ivec2(0), x.xy - 1)`).join(', ')}; float ${Q.map(n => `e${n} = t${n} == c${n} ? 1. : 0.`).join(', ')}; int r = s * k.x * k.x + j * k.x + h; ${sum} }`}
vec4 f = texelFetch(B, ivec2(1, s), 0), b = texelFetch(B, ivec2(0, s), 0); ${Q.map(n => `a${n} = a${n} * f + b; o${n} = ${WAKE[act](`a${n}`)}${add ? ` + at(A, y, (${NEXT[n]}).x, (${NEXT[n]}).y, s)` : ''};`).join(' ')} }`; };
// the lighter steps: what one point p of slice s becomes, said four times
const each = f => `${OUT}\nvec4 f(ivec2 p, int s) { ${f} }\nvoid main() { ${PLACE} ${Q.map(n => `o${n} = f(${NEXT[n]}, s);`).join(' ')} }`, STEP = {
  in: t => each(`vec3 c = (texelFetch(I, p, 0).rgb * 255. - vec3(123.675, 116.28, 103.53)) / vec3(58.395, 57.12, 57.375); return vec4(c${t ? '.bgr' : ''}, 0.);`),
  join: () => each(`return at(X, x, p.x, p.y, s - u);`),
  slide: (add, act) => `${OUT}
void main() { ${PLACE} vec4 b = texelFetch(B, ivec2(0, s), 0), ${Q.map(n => `a${n} = b`).join(', ')}; for (int j = 0; j < k.x; j++) for (int h = 0; h < k.x; h++) { ivec2 d = ivec2(h, j) - k.z, c; vec4 m = texelFetch(L, ivec2(j * k.x + h, s), 0); ${Q.map(n => `c = (${NEXT[n]}) * k.y + d; if (c.x >= 0 && c.y >= 0 && c.x < x.x && c.y < x.y) a${n} += m * at(X, x, c.x, c.y, s);`).join(' ')} } ${Q.map(n => `o${n} = ${WAKE[act](`a${n}`)}${add ? ` + at(A, y, (${NEXT[n]}).x, (${NEXT[n]}).y, s)` : ''};`).join(' ')} }`,
  mean: () => `${OUT}\nvoid main() { int s = int(gl_FragCoord.y); vec4 a = vec4(0.); for (int j = 0; j < x.y; j++) for (int h = 0; h < x.x; h++) a += at(X, x, h, j, s); o0 = o1 = o2 = o3 = a / float(x.x * x.y); }`,
  most: () => each(`vec4 a = vec4(-60000.); for (int j = max(0, p.y - k.z); j <= min(x.y - 1, p.y + k.z); j++) for (int h = max(0, p.x - k.z); h <= min(x.x - 1, p.x + k.z); h++) a = max(a, at(X, x, h, j, s)); return a;`),
  twice: () => each(`return at(X, x, p.x / 2, p.y / 2, s);`),
  turn: b => each(`vec4 a = vec4(0.); if (p.x >= y.x) return a; for (int j = 0; j < 4; j++) { int n = s * 4 + j; a[j] = at(X, x, n % x.x, n / x.x, p.x / 4)[p.x % 4]; } return a${b ? ' + texelFetch(L, ivec2(s, p.x), 0)' : ''};`),
  even: () => each(`float a = 0.; if (p.x >= y.x) return vec4(0.); for (int i = 0; i < x.z; i++) { vec4 q = at(X, x, p.x, 0, i); a += dot(q, q); } return at(X, x, p.x, 0, s) * v.x / max(sqrt(a) * v.y, .00001);`),
  who: () => each(`vec4 r = vec4(0.); if (p.x >= y.x) return r; for (int j = 0; j < 4; j++) { int n = s * 4 + j; if (n >= y.x) break; float a = 0.; for (int i = 0; i < k.x; i++) a += dot(at(X, x, p.x, 0, u + i) * texelFetch(L, ivec2(i, 0), 0) + texelFetch(L, ivec2(i, 2), 0), at(X, x, n, 0, u + i) * texelFetch(L, ivec2(i, 1), 0) + texelFetch(L, ivec2(i, 3), 0)); a = max(a * v.x, 0.); r[j] = min(a * a, 60000.); } return r;`),
  mind: () => each(`vec4 r = vec4(0.); if (p.x >= y.x) return r; for (int j = 0; j < y.x; j++) r += at(A, y, p.x, 0, j / 4)[j % 4] * at(X, x, j, 0, u + s); return r * at(X, x, p.x, 0, s);`),
  plus: () => each(`return at(X, x, p.x, 0, s) + at(A, y, p.x, 0, s) * texelFetch(L, ivec2(s, 0), 0);`),
  out: () => `layout(location = 0) out vec4 o0;\nvoid main() { ivec2 p = ivec2(gl_FragCoord.xy); int s = p.y / x.y; o0 = at(X, x, p.x, p.y - s * x.y, s); }`};
const F = new Float32Array(1), U = new Uint32Array(F.buffer), half = v => { F[0] = v; const u = U[0], s = u >>> 16 & 0x8000, e = (u >>> 23 & 255) - 112, m = u & 0x7fffff; if (e >= 31) return s | 0x7bff; if (e > 0) return s | (e << 10 | m >>> 13) + (m >>> 12 & 1); if (e < -10) return s; const w = m | 0x800000, k = 14 - e; return s | (w >>> k) + (w >>> k - 1 & 1); };
const bell = new MessageChannel(), rung = []; bell.port1.onmessage = () => rung.shift()?.(); const soon = () => new Promise(r => { rung.push(r); bell.port2.postMessage(0); });  // a pause much shorter than the shortest delay of a page
const SLOTS = ['X', 'G', 'A', 'B', 'L', 'W', 'I'], SHEETS = 3;  // the first three are pictures of four sheets
export function chip() {
  const gl = new OffscreenCanvas(1, 1).getContext('webgl2', {antialias: false, depth: false, alpha: false, powerPreference: 'high-performance'}); if (!gl) throw Error('no WebGL 2');
  if (!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float')) throw Error('no fine textures'); gl.disable(gl.DITHER); gl.disable(gl.BLEND);
  const vs = gl.createShader(gl.VERTEX_SHADER); gl.shaderSource(vs, '#version 300 es\nvoid main() { gl_Position = vec4(gl_VertexID == 1 ? 3. : -1., gl_VertexID == 2 ? 3. : -1., 0., 1.); }'); gl.compileShader(vs); gl.bindVertexArray(gl.createVertexArray()); return {gl, vs, made: new Map(), later: gl.getExtension('KHR_parallel_shader_compile')};
}
export async function openNet(c, url, turned = false) {
  const {gl, vs, made, later} = c, r = await fetch(url); if (!r.ok) throw Error(url + ' ' + r.status); const z = await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(), dv = new DataView(z), n = dv.getUint32(0, true), nf = dv.getUint32(4, true), {side, steps, sizes, ends, tables} = JSON.parse(new TextDecoder().decode(new Uint8Array(z, 8, n))), D = new Float32Array(z.slice(8 + n, 8 + n + nf)), Q = new Int8Array(z, 8 + n + nf);
  let d = 0, q = 0; for (const t of tables) { t.d = d; t.c = q; d += t.q ? t.rows : t.n; if (t.q) q += t.n; }
  const texture = (w, h, inner, data = null, format = gl.RGBA, type = gl.FLOAT) => { if (Math.max(w, h) > gl.getParameter(gl.MAX_TEXTURE_SIZE)) throw Error(`texture ${w} x ${h}`); const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE7); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, inner, w, h); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); if (data) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, w, h, format, type, data); return t; };
  const value = t => { if (!t.q) return i => D[t.d + i]; const each = t.n / t.rows; return i => Q[t.c + i] * D[t.d + Math.floor(i / each)]; }, line = (t, w, h) => { const a = new Float32Array(4 * w * h), g = value(t); for (let i = 0; i < t.n; i++) a[i] = g(i); return texture(w, h, gl.RGBA32F, a); };
  const T = sizes.map(([h, w, ch]) => ({h, w, c: ch, s: up(ch), dim: [w, h, up(ch)]})), last = T.map(() => -1); steps.forEach((s, i) => { for (const x of [s.x, s.a, s.g].flat()) if (x !== undefined) last[x] = i; }); for (const [t] of ends) last[t] = 1e9;
  // a texture that nobody reads any more serves again
  const ALL = [0, 1, 2, 3].map(i => gl.COLOR_ATTACHMENT0 + i), free = new Map(), room = (t, flat = false) => {
    const w = flat ? t.w : two(t.w), h = flat ? t.h * t.s : two(t.h) * t.s, key = `${w} ${h} ${flat}`, f = free.get(key); if (f?.length) return f.pop(); const fb = gl.createFramebuffer(); let tex; gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    if (flat) { tex = texture(w, h, gl.RGBA16F); gl.framebufferTexture2D(gl.FRAMEBUFFER, ALL[0], gl.TEXTURE_2D, tex, 0); }
    else { if (Math.max(w, h) > gl.getParameter(gl.MAX_TEXTURE_SIZE)) throw Error(`texture ${w} x ${h}`); tex = gl.createTexture(); gl.activeTexture(gl.TEXTURE7); gl.bindTexture(gl.TEXTURE_2D_ARRAY, tex); gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1, gl.RGBA16F, w, h, 4); for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D_ARRAY, k, gl.NEAREST); ALL.forEach((a, i) => gl.framebufferTextureLayer(gl.FRAMEBUFFER, a, tex, 0, i)); gl.drawBuffers(ALL); }
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw Error('cannot draw in a fine texture'); return {tex, fb, key, w, h}; };
  const program = src => { if (!made.has(src)) { const p = gl.createProgram(), f = gl.createShader(gl.FRAGMENT_SHADER); gl.shaderSource(f, HEAD + src); gl.compileShader(f); gl.attachShader(p, vs); gl.attachShader(p, f); gl.linkProgram(p); made.set(src, {p, f}); } return made.get(src); };
  const pic = texture(side, side, gl.RGBA8), jobs = [];
  steps.forEach((s, i) => {
    const y = T[s.y], x = Array.isArray(s.x) || s.x === undefined ? null : T[s.x], j = {y, tex: {}, k: [s.n ?? 1, s.s ?? 1, (s.n ?? 1) >> 1, 0], u: 0, v: [0, 0], x: x?.dim ?? [side, side, 1]}; y.at = room(y); if (x) j.tex.X = x.at.tex; if (s.a !== undefined) j.tex.A = T[s.a].at.tex; if (s.g !== undefined) j.tex.G = T[s.g].at.tex;
    const t = s.w !== undefined ? tables[s.w] : null, table = s.b !== undefined ? tables[s.b] : null;
    if (s.k === 'join') { let o = 0; for (const k of s.x) { const t = T[k], H = two(y.h); jobs.push({y, tex: {X: t.at.tex}, k: j.k, v: j.v, u: o, x: t.dim, p: program(STEP.join()), part: [H * o, H * t.s]}); o += t.s; } }
    else if (s.k === 'conv') {
      const [O, I, K = 1] = t.dim, kk = K * K, IS = up(I), OS = up(O), each = I * kk, wide = t.q ? 1 : 2, W = new Uint8Array(IS * wide * OS * kk * 16), H = new Uint16Array(W.buffer);
      for (let o = 0; o < O; o++) for (let a = 0, e = o * each; a < I; a++) for (let b = 0; b < kk; b++, e++) { const at = (((o >> 2) * kk + b) * IS + (a >> 2)) * 16 * wide / (t.q ? 1 : 2) + (a & 3) * 4 + (o & 3); if (t.q) W[at] = Q[t.c + e]; else H[at] = half(D[t.d + e]); }
      j.tex.W = texture(IS * wide, OS * kk, gl.RGBA32UI, new Uint32Array(W.buffer), gl.RGBA_INTEGER, gl.UNSIGNED_INT);
      const B = new Float32Array(8 * OS); for (let o = 0; o < O; o++) { const r = 8 * (o >> 2) + (o & 3); if (table) B[r] = value(table)(o); B[r + 4] = t.q ? D[t.d + o] : 1; } j.tex.B = texture(2, OS, gl.RGBA32F, B); j.p = program(conv(t.q ? 'pack' : 'half', K === 1, s.g !== undefined, s.a !== undefined, s.act));
    } else if (s.k === 'slide') {
      const [O, K] = t.dim, kk = K * K, g = value(t), S = up(O), L = new Float32Array(4 * kk * S), B = new Float32Array(8 * S); for (let o = 0; o < O; o++) { for (let b = 0; b < kk; b++) L[((o >> 2) * kk + b) * 4 + (o & 3)] = g(o * kk + b); if (table) B[8 * (o >> 2) + (o & 3)] = value(table)(o); }
      j.tex.L = texture(kk, S, gl.RGBA32F, L); j.tex.B = texture(2, S, gl.RGBA32F, B); j.p = program(STEP.slide(s.a !== undefined, s.act));
    } else {
      if (s.k === 'in') j.tex.I = pic; if (s.k === 'turn' && table) j.tex.L = line(table, y.s, y.w); if (s.k === 'even') j.v = [s.v, s.r]; if (s.k === 'who') { j.k[0] = s.n / 4; j.u = s.u / 2; j.v = [s.v, 0]; j.tex.L = line(t, s.n / 4, 4); } if (s.k === 'mind') j.u = s.u / 4; if (s.k === 'plus') j.tex.L = line(t, y.s, 1);
      j.p = program(STEP[s.k](s.k === 'in' ? turned : !!table));
    }
    if (s.k !== 'join') jobs.push(j); new Set([s.x, s.a, s.g].flat()).forEach(k => { if (k === undefined || last[k] !== i) return; const a = T[k].at; free.has(a.key) || free.set(a.key, []); free.get(a.key).push(a); });
  });
  for (const [t] of ends) { const e = T[t]; e.flat = room(e, true); jobs.push({y: {at: e.flat, dim: e.dim}, tex: {X: e.at.tex}, k: [1, 1, 0, 0], u: 0, v: [0, 0], x: e.dim, p: program(STEP.out())}); }  // the answers, laid flat to be read
  for (const m of new Set(jobs.map(j => j.p))) {
    if (later) while (!gl.getProgramParameter(m.p, later.COMPLETION_STATUS_KHR) && !gl.isContextLost()) await new Promise(r => setTimeout(r, 5));
    if (!gl.getProgramParameter(m.p, gl.LINK_STATUS)) throw Error('program: ' + (gl.getShaderInfoLog(m.f) || gl.getProgramInfoLog(m.p))); if (m.u) continue; gl.useProgram(m.p); m.u = Object.fromEntries(['x', 'y', 'k', 'u', 'v'].map(k => [k, gl.getUniformLocation(m.p, k)])); SLOTS.forEach((k, i) => gl.uniform1i(gl.getUniformLocation(m.p, k), i));
  }
  const out = ends.map(([t, ch]) => { const size = 16 * T[t].w * T[t].h * T[t].s, b = gl.createBuffer(); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, b); gl.bufferData(gl.PIXEL_PACK_BUFFER, size, gl.STREAM_READ); return {t: T[t], c: ch, b, got: new Float32Array(size / 4)}; }); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
  { const e = gl.getError(); if (e) throw Error('WebGL ' + e); }
  // rgba of the small picture -> what each end says, [points of the picture x channels]. One reading at a time
  let usual = 0;  // how long it usually takes: near the end, it is asked more often
  return {side, jobs, async run(rgba) {
    if (gl.isContextLost()) throw Error('chip lost'); gl.activeTexture(gl.TEXTURE7); gl.bindTexture(gl.TEXTURE_2D, pic); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, side, side, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(rgba.buffer, rgba.byteOffset, rgba.byteLength));
    for (const j of jobs) {
      const {y} = j, {w, h} = y.at, [from, tall] = j.part ?? [0, h];
      gl.useProgram(j.p.p); const u = j.p.u; gl.uniform3iv(u.x, j.x); gl.uniform3iv(u.y, y.dim); gl.uniform4iv(u.k, j.k); gl.uniform1i(u.u, j.u); gl.uniform2fv(u.v, j.v);
      SLOTS.forEach((k, i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(i < SHEETS ? gl.TEXTURE_2D_ARRAY : gl.TEXTURE_2D, j.tex[k] ?? null); }); gl.bindFramebuffer(gl.FRAMEBUFFER, y.at.fb); gl.viewport(0, from, w, tall); gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    for (const {t, b} of out) { gl.bindBuffer(gl.PIXEL_PACK_BUFFER, b); gl.bindFramebuffer(gl.READ_FRAMEBUFFER, t.flat.fb); gl.readPixels(0, 0, t.w, t.h * t.s, gl.RGBA, gl.FLOAT, 0); } gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    const done = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush(); const t0 = performance.now(); for (;;) { const s = gl.clientWaitSync(done, 0, 0); if (s === gl.ALREADY_SIGNALED || s === gl.CONDITION_SATISFIED) break; if (s === gl.WAIT_FAILED || gl.isContextLost()) throw Error('chip lost'); await (performance.now() - t0 < usual - 5 ? new Promise(r => setTimeout(r, 1)) : soon()); } gl.deleteSync(done); usual += .2 * (performance.now() - t0 - usual);
    const said = out.map(({t, c, b, got}) => { gl.bindBuffer(gl.PIXEL_PACK_BUFFER, b); gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, got); const n = t.h * t.w, r = new Float32Array(n * c); for (let i = 0; i < n; i++) for (let k = 0; k < c; k++) r[i * c + k] = got[((k >> 2) * n + i) * 4 + (k & 3)]; return r; }); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null); return said;
  }};
}
