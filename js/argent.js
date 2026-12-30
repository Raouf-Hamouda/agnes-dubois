// Silver wire renderer. A wire is a ribbon facing the page; the round section, the light of the studio and the
// antialiasing are computed in the shader, so the metal stays sharp at any size without any texture.

import {hardware, linked} from './gpu.js?v=1798629610';

const VERT = `#version 300 es
precision highp float;
layout(location=0) in vec4 a_pos;    // x, y (page pixels), arc length, side (-1 or 1)
layout(location=1) in vec4 a_dir;    // normal x, normal y, radius, height above the page
layout(location=2) in vec4 a_uv;     // photo u, photo v, photo weight, stiffness (0 = free to vibrate)
layout(location=3) in vec2 a_bend;   // how far each side can reach before the inside of a bend folds over itself
uniform vec2 u_scale;                // one page pixel, in photo coordinates
uniform vec2 u_size;                 // canvas size in page pixels
uniform vec2 u_offset;               // page position of the canvas
uniform float u_pad;                 // extra half width around the metal, for antialiasing or for the shadow
uniform vec2 u_cast;                 // shadow offset for one unit of height
uniform vec4 u_pluck[4];             // position on the wire, amplitude, age, -
out vec2 v_uv;
out float v_across, v_radius, v_height, v_length, v_photo;
out vec2 v_normal;
void main() {
  vec2 n = a_dir.xy;
  float half_ = min(a_dir.z + u_pad, a_pos.w > 0. ? a_bend.y : a_bend.x);
  float move = 0.;
  for (int i = 0; i < 4; i++) {
    float d = abs(a_pos.z - u_pluck[i].x), t = u_pluck[i].z;
    float reach = 60. + t * 900.;
    move += u_pluck[i].y * exp(-t * 3.2) * sin(d * .035 - t * 34.) * exp(-pow(max(d - reach * .5, 0.) / reach, 2.) * 6.);
  }
  vec2 p = a_pos.xy + n * (a_pos.w * half_ + move * (1. - a_uv.w)) + u_cast * (a_dir.w + a_dir.z) - u_offset;
  v_across = a_pos.w * half_;
  v_radius = a_dir.z;
  v_height = a_dir.w;
  v_length = a_pos.z;
  v_normal = n;
  v_photo = a_uv.z;
  v_uv = a_uv.xy + n * a_pos.w * half_ * u_scale;
  gl_Position = vec4(p / u_size * vec2(2., -2.) + vec2(-1., 1.), 0., 1.);
}`;

const COMMON = `
precision highp float;
in vec2 v_uv;
in float v_across, v_radius, v_height, v_length, v_photo;
in vec2 v_normal;
uniform vec2 u_window;               // tail and head, as arc lengths
uniform float u_px;                  // one device pixel, in page pixels
out vec4 color;
// Distance to the outline of the wire, rounded at both ends. Negative inside.
float outline() {
  float r = v_radius;
  float beyond = max(max(u_window.x + r - v_length, v_length - (u_window.y - r)), 0.);
  return length(vec2(beyond, v_across)) - r;
}`;

const METAL = `#version 300 es${COMMON}
uniform vec2 u_light;                // slow drift of the studio lights
const vec2 u_side = vec2(-.6, -.8);
uniform float u_warm;                // 0 silver, 1 gold
uniform sampler2D u_photo;
uniform float u_blend;               // 0 drawn metal, 1 photographed metal
uniform float u_fade;
uniform float u_cool;                // length behind the tip of the whole wire over which the metal becomes the photo
uniform float u_lead;                // that tip: further than the head when a strand is already complete
float box(float x, float a, float b, float s) { return smoothstep(a - s, a + s, x) * (1. - smoothstep(b - s, b + s, x)); }
float hash(float x) { return fract(sin(x * 12.9898) * 43758.5453); }
float grain(float x) { float i = floor(x), f = fract(x); return mix(hash(i), hash(i + 1.), f * f * (3. - 2. * f)); }
// The studio: a white page below, a large soft box, a narrow strip, and the dark of the room between them.
float studio(vec3 r) {
  float page = .98 - .22 * smoothstep(-.75, -.05, r.z);
  float room = .47 + .20 * smoothstep(.05, .95, r.z) + .09 * r.x * u_side.x + .09 * r.y * u_side.y;
  float v = mix(page, room, smoothstep(-.28, .10, r.z));
  float key = dot(normalize(vec3(-.50, -.66, .56)), r);
  v = mix(v, 1.16, smoothstep(.66, .95, key));
  float strip = dot(normalize(vec3(.80, .34, .49)), r);
  v = mix(v, .90, .8 * smoothstep(.84, .97, strip));
  float flag = dot(normalize(vec3(.30, -.88, .36)), r);
  v = mix(v, .40, .55 * smoothstep(.86, .98, flag));
  return v;
}
void main() {
  float d = outline();
  float cover = clamp(.5 - d / u_px, 0., 1.);
  if (cover <= 0.) discard;
  float v = clamp(v_across / v_radius, -.999, .999);
  float beyond = max(max(u_window.x + v_radius - v_length, v_length - (u_window.y - v_radius)), 0.) / v_radius;
  vec2 t = vec2(v_normal.y, -v_normal.x);
  float along = v_length > u_window.y - v_radius ? beyond : -beyond;
  vec2 flat_ = v_normal * v + t * along * -1.;
  vec3 n = vec3(flat_, sqrt(max(1. - dot(flat_, flat_), 0.)));
  float fine = (grain(v_length * .31 + v * 2.) - .5) * .02 + (grain(v_length * .045) - .5) * .07;
  n = normalize(n + vec3(t * fine, 0.));
  vec3 r = vec3(2. * n.z * n.xy + u_light * .35, 2. * n.z * n.z - 1.);
  float lum = studio(normalize(r));
  // On a thin wire one pixel covers a good part of the section: average the light over it.
  float foot = min(u_px / v_radius, .9);
  if (foot > .12) {
    float sum = lum;
    for (int i = -2; i <= 2; i++) {
      if (i == 0) continue;
      float q = clamp(v + float(i) * foot * .5, -.97, .97);
      vec3 m = normalize(vec3(v_normal * q + t * (fine + along * -1.), sqrt(max(1. - q * q, .02))));
      sum += studio(normalize(vec3(2. * m.z * m.xy + u_light * .35, 2. * m.z * m.z - 1.)));
    }
    lum = mix(lum, sum / 5., smoothstep(.12, .3, foot));
    lum = mix(lum, lum * .86, smoothstep(.3, .9, foot));
  }
  lum = lum * (.985 + .03 * grain(v_length * .16 + v * 7.));
  float rim = smoothstep(.80, 1., abs(v));
  lum *= 1. - .16 * rim;
  vec3 silver = lum * mix(vec3(.965, .97, .985), vec3(1., .80, .50), u_warm);
  silver = silver / (1. + max(silver - .9, 0.) * .4);
  vec3 c = clamp(silver, 0., 1.);
  float real = v_photo * u_blend * smoothstep(0., u_cool, u_lead - v_length);
  c = mix(c, texture(u_photo, v_uv).rgb, real);
  float a = cover * u_fade;
  color = vec4(c * a, a);
}`;

const SHADOW = `#version 300 es${COMMON}
uniform float u_soft;
uniform float u_dark;
void main() {
  float h = max(v_height, 0.), w = u_soft + v_radius * .7 + h * .6;
  float d = outline();
  float s = exp(-pow(max(d + v_radius * .8, 0.) / w, 2.) * 1.5);
  float a = s * u_dark * (v_radius * 2.2) / (v_radius * 2.2 + h * .55 + u_soft * .4) * (1. - v_photo);
  color = vec4(vec3(.10, .12, .17) * a, a);
}`;

// Sent to the graphics card, without waiting for it.
function program(gl, vs, fs) {
  gl.getExtension('KHR_parallel_shader_compile');
  const p = gl.createProgram(), parts = [];
  for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    gl.attachShader(p, s);
    parts.push(s);
  }
  gl.linkProgram(p);
  return {p, parts};
}

function settle(gl, {p, parts}) {
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(parts.map(s => gl.getShaderInfoLog(s)).join('') + gl.getProgramInfoLog(p));
  const u = {};
  for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) {
    const name = gl.getActiveUniform(p, i).name.replace('[0]', '');
    u[name] = gl.getUniformLocation(p, name);
  }
  return {p, u};
}

/** A wire: points are {x, y, r, z, u, v, photo, stiff}, already evenly spaced. */
export function buildWire(points) {
  const n = points.length, data = new Float32Array(n * 2 * 14), at = new Float32Array(n);
  let s = 0;
  for (let i = 0; i < n; i++) {
    const p = points[i], a = points[Math.max(0, i - 1)], b = points[Math.min(n - 1, i + 1)];
    if (i) s += Math.hypot(p.x - a.x, p.y - a.y);
    at[i] = s;
    const l = Math.hypot(b.x - a.x, b.y - a.y) || 1, nx = -(b.y - a.y) / l, ny = (b.x - a.x) / l;
    // Radius of the bend, measured over a few points.
    const c = points[Math.max(0, i - 3)], d = points[Math.min(n - 1, i + 3)];
    const ux = p.x - c.x, uy = p.y - c.y, wx = d.x - p.x, wy = d.y - p.y, turn = Math.atan2(ux * wy - uy * wx, ux * wx + uy * wy);
    const bend = (Math.hypot(ux, uy) + Math.hypot(wx, wy)) / 2 / Math.max(1e-4, Math.abs(turn)) * .92;
    for (let k = 0; k < 2; k++) {
      data.set([p.x, p.y, s, k ? 1 : -1, nx, ny, p.r, p.z || 0, p.u || 0, p.v || 0, p.photo || 0, p.stiff || 0, turn < 0 ? bend : 1e4, turn > 0 ? bend : 1e4], (i * 2 + k) * 14);
    }
  }
  for (let i = 0; i < n; i++) {
    if (points[i].r >= 0) continue;
    for (const j of [i - 1, i + 1]) {
      const q = points[j];
      if (q && q.r > 0 && Math.hypot(q.x - points[i].x, q.y - points[i].y) < .5) for (let k = 0; k < 2; k++) data.copyWithin((i * 2 + k) * 14 + 4, (j * 2 + k) * 14 + 4, (j * 2 + k) * 14 + 6);
    }
  }
  return {data, at, count: n, length: s, points};
}

export class Silver {
  constructor(canvas) {
    if (!hardware) throw new Error('no graphics hardware');
    const gl = this.gl = canvas.getContext('webgl2', {alpha: true, premultipliedAlpha: true, antialias: false, depth: false, failIfMajorPerformanceCaveat: true});
    if (!gl) throw new Error('WebGL2 unavailable');
    this.canvas = canvas;
    this.metal = program(gl, VERT, METAL);
    this.shadow = program(gl, VERT, SHADOW);
    this.blank = this.texture(new Uint8Array([255, 255, 255, 255]), 1, 1);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  }

  // True once both programs can draw. Until then the page goes on living.
  ready() {
    if (this.set) return true;
    if (!linked(this.gl, this.metal.p) || !linked(this.gl, this.shadow.p)) return false;
    this.metal = settle(this.gl, this.metal);
    this.shadow = settle(this.gl, this.shadow);
    this.set = true;
    if (this.cold) this.warm(this.cold);
    this.cold = null;
    return true;
  }

  texture(source, w, h) {
    const gl = this.gl, t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    if (w) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, source);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  }

  upload(wire) {
    const gl = this.gl;
    wire.vao ||= gl.createVertexArray();
    wire.buffer ||= gl.createBuffer();
    gl.bindVertexArray(wire.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, wire.buffer);
    gl.bufferData(gl.ARRAY_BUFFER, wire.data, gl.DYNAMIC_DRAW);
    for (let i = 0; i < 4; i++) {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, i < 3 ? 4 : 2, gl.FLOAT, false, 56, i * 16);
    }
    return wire;
  }

  free(wire) {
    this.gl.deleteVertexArray(wire.vao);
    this.gl.deleteBuffer(wire.buffer);
  }

  resize(w, h, dpr) {
    this.w = w; this.h = h; this.dpr = dpr;
    const cw = Math.round(w * dpr), ch = Math.round(h * dpr);
    if (this.canvas.width !== cw || this.canvas.height !== ch) { this.canvas.width = cw; this.canvas.height = ch; }
  }

  begin(x, y) {
    const gl = this.gl;
    this.x = x; this.y = y;
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
  }

  // One invisible stroke with each program: the graphics card prepares them now, not in the middle of a drawing.
  warm(wire) {
    if (!this.set) { this.cold = wire; return; }  // done as soon as they are ready
    this.x = this.y = 0;
    this.draw(wire, {from: 0, to: 60, head: 40, fade: 0, dark: 0});
  }

  // o: {tail, head, lead, light, warm, photo, blend, fade, cool, shadow, from, to, plucks}
  draw(wire, o = {}) {
    const gl = this.gl, tail = o.tail ?? 0, head = o.head ?? wire.length;
    if (head - tail < .5) return;
    const range = more => [Math.max(0, lower(wire.at, Math.max(tail - more, o.from ?? 0)) - 2), Math.min(wire.count, lower(wire.at, Math.min(head, o.to ?? 1e9) + more) + 3)];
    gl.bindVertexArray(wire.vao);
    for (const pass of o.shadow === false ? [this.metal] : [this.shadow, this.metal]) {
      const {p, u} = pass, isShadow = pass === this.shadow;
      gl.useProgram(p);
      gl.blendEquation(isShadow ? gl.MAX : gl.FUNC_ADD);  // where the ribbon of the shadow folds over itself, it does not get darker
      gl.uniform2f(u.u_size, this.w, this.h);
      gl.uniform2f(u.u_offset, this.x, this.y);
      gl.uniform2f(u.u_window, tail, head);
      gl.uniform1f(u.u_px, 1 / this.dpr);
      gl.uniform4fv(u.u_pluck, o.plucks || NONE);
      gl.uniform2f(u.u_scale, ...(o.scale || [0, 0]));
      if (isShadow) {
        const soft = o.soft ?? 2.5;
        gl.uniform1f(u.u_pad, soft * 2.4 + (o.lift ?? 22));
        gl.uniform2f(u.u_cast, .62, .95);
        gl.uniform1f(u.u_soft, soft);
        gl.uniform1f(u.u_dark, (o.dark ?? .42) * (o.fade ?? 1));
      } else {
        gl.uniform1f(u.u_pad, 1.5);
        gl.uniform2f(u.u_cast, 0, 0);
        gl.uniform2f(u.u_light, ...(o.light || [0, 0]));
        gl.uniform1f(u.u_warm, o.warm ?? 0);
        gl.uniform1f(u.u_blend, o.photo ? o.blend ?? 1 : 0);
        gl.uniform1f(u.u_fade, o.fade ?? 1);
        gl.uniform1f(u.u_cool, o.cool ?? 160);
        gl.uniform1f(u.u_lead, o.lead ?? head);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, o.photo || this.blank);
        gl.uniform1i(u.u_photo, 0);
      }
      let [a, b] = range(isShadow ? 60 : 0);
      if (!isShadow) { a = Math.max(a, lower(wire.at, o.from ?? 0)); b = Math.min(b, lower(wire.at, o.to ?? 1e9) + 1); }  // the metal stops exactly where the strand does
      if (b - a > 1) gl.drawArrays(gl.TRIANGLE_STRIP, a * 2, (b - a) * 2);
    }
  }
}

const NONE = new Float32Array(16);

export function lower(a, x) {
  let lo = 0, hi = a.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (a[m] < x) lo = m + 1; else hi = m; }
  return lo;
}
