// The opal of Sixième sens, drawn live: a milky sphere whose fire moves with the light. It hangs from the gold ring of the photograph.
import {hardware, linked} from './gpu.js?v=1798629610';

const FRAG = `#version 300 es
precision highp float; in vec2 p; out vec4 o; uniform vec2 tilt; uniform vec3 g; uniform float px;
vec3 h3(vec3 q){ q = fract(q * vec3(.1031, .1030, .0973)); q += dot(q, q.yxz + 33.33); return fract((q.xxy + q.yxx) * q.zyx); }
float n3(vec3 q){ vec3 i = floor(q), f = fract(q); f = f * f * (3. - 2. * f); float r = 0.; for (int k = 0; k < 8; k++) { vec3 c = vec3(k & 1, (k >> 1) & 1, k >> 2); vec3 w = mix(1. - f, f, c); r += h3(i + c).x * w.x * w.y * w.z; } return r; }
vec3 hue(float t){ return clamp(abs(mod(t * 6. + vec3(0., 4., 2.), 6.) - 3.) - 1., 0., 1.); }
// flakes of silica: each one lights up at its own angle, with its own colour
vec3 fire(vec3 q, vec3 L){ vec3 i = floor(q), sum = vec3(0.); float d1 = 9.; vec3 id = vec3(0.);
  for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) for (int z = -1; z <= 1; z++) { vec3 c = i + vec3(x, y, z), r = c + h3(c + 7.) - q; float d = dot(r, r); if (d < d1) { d1 = d; id = c; } }
  vec3 r = h3(id + 3.), n = normalize(h3(id + 19.) * 2. - 1.); float a = abs(dot(n, L)); return mix(vec3(.75), hue(.36 + .36 * r.x + .4 * a), .75) * smoothstep(.62, 1., a) * exp(-d1 * 5.) * (.4 + r.y); }
void main(){
  vec4 c = vec4(0.);
  float pin = abs(p.x - g.x) - g.z;                                   // gold pin, from the ring down into the stone
  if (p.y > .93) { float s = (p.x - g.x) / g.z, a = clamp(.5 - pin / px, 0., 1.); vec3 m = mix(vec3(.30, .22, .11), vec3(.93, .80, .52), pow(max(0., 1. - abs(s + .25) * 1.25), 1.6)); m += .35 * smoothstep(.75, 1., s) * vec3(.8, .65, .4); c = vec4(m * a, a); }
  float r = length(p), A = clamp((1. - r) / px + .5, 0., 1.);
  if (A > 0.) {
    vec3 n = vec3(p, sqrt(max(0., 1. - r * r))), L = normalize(vec3(.35 + tilt.x * 2.4, .75 + tilt.y * 2.4, .75));
    float cloud = n3(n * 2.1 + 4.) * .6 + n3(n * 4.7) * .4, y = p.y + (cloud - .5) * .30;
    vec3 k = mix(vec3(.780, .540, .385), vec3(.795, .745, .720), smoothstep(-1.0, -.22, y));
    k = mix(k, vec3(.800, .815, .835), smoothstep(-.30, .45, y)); k = mix(k, vec3(.745, .815, .885), .75 * smoothstep(.35, .95, y));
    k = mix(k, vec3(.60, .76, .95), .55 * exp(-dot(p - vec2(-.02 - tilt.x, .66), p - vec2(-.02 - tilt.x, .66)) * 7.));
    vec3 q = vec3(p * 1.04, n.z * .7);
    vec3 f = fire(q * 1.9 + 11., L) + .8 * fire(q * 3.4 - 3., normalize(L + vec3(.3, 0., 0.))); k += .19 * (f - .28 * dot(f, vec3(.333))) * (1. - .5 * r);
    k = mix(k, vec3(.74, .90, .95), .5 * exp(-dot(p - vec2(.42, .62), p - vec2(.42, .62)) * 5.)); k *= mix(1., .90, pow(r, 5.)); k += vec3(.15, .13, .12) * smoothstep(.90, .99, r) * smoothstep(.2, -.8, p.y - p.x * .4);
    vec2 w = p - vec2(.44 + tilt.x * .5, .40 + tilt.y * .5); w = mat2(.88, .47, -.47, .88) * w;
    k = mix(k, vec3(1.), .42 * smoothstep(.24, .06, abs(w.x)) * smoothstep(.40, .10, abs(w.y)));
    k = mix(k, vec3(1.), .22 * smoothstep(.03, .0, abs(length(p - vec2(.05, .08)) - .80)) * smoothstep(-.1, -.7, p.x + p.y * .2));
    k *= 1. - .35 * exp(-dot(p - vec2(g.x, .97), p - vec2(g.x, .97)) * 60.);
    c = mix(c, vec4(clamp(k, 0., 1.), 1.), A);
  }
  o = c;
}`;

export async function opal(host) {
  if (!hardware) return null;
  const canvas = document.createElement('canvas'), gl = canvas.getContext('webgl2', {alpha: true, premultipliedAlpha: true, antialias: false, failIfMajorPerformanceCaveat: true});
  if (!gl) return null;
  const make = (t, s) => { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); return x; };
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.enableVertexAttribArray(0);
  // the canvas covers the stone and its pin: x from -1.06 to 1.06, y from -1.06 to 1.46, in radii
  const X = 1.06, Y0 = -1.06, Y1 = 1.46; gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-X, Y0, X, Y0, -X, Y1, X, Y1]), gl.STATIC_DRAW); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  const V = `#version 300 es
in vec2 a; out vec2 p; void main(){ p = a; gl_Position = vec4(a.x / ${X}, (a.y - ${((Y0 + Y1) / 2).toFixed(3)}) / ${((Y1 - Y0) / 2).toFixed(3)}, 0., 1.); }`;
  const Q = gl.createProgram(); gl.attachShader(Q, make(gl.VERTEX_SHADER, V)); gl.attachShader(Q, make(gl.FRAGMENT_SHADER, FRAG)); gl.bindAttribLocation(Q, 0, 'a'); gl.linkProgram(Q);
  while (!linked(gl, Q)) await new Promise(ok => setTimeout(ok, 30));
  if (!gl.getProgramParameter(Q, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(Q) || 'opal');
  gl.useProgram(Q);
  const U = n => gl.getUniformLocation(Q, n), ut = U('tilt'), up = U('px'); gl.uniform3f(U('g'), -.012, 0, .088);
  const fit = () => { const w = Math.round(canvas.clientWidth * Math.min(3, devicePixelRatio || 1)); if (!w) return; canvas.width = w; canvas.height = Math.round(w * (Y1 - Y0) / (2 * X)); gl.viewport(0, 0, canvas.width, canvas.height); gl.uniform1f(up, 2 * X / w); };
  host.append(canvas); fit(); host.classList.add('vive'); host.parentElement.classList.add('vive');
  return {canvas, draw(x, y) { gl.uniform2f(ut, x, y); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); }, fit};
}
