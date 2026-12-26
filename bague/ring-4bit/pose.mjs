// Small geometry shared by all parts. Camera frame: x right, y down, z forward, metres.
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const norm = a => mul(a, 1 / (Math.hypot(a[0], a[1], a[2]) || 1));
export const project = (P, {f, cx, cy}) => [f * P[0] / P[2] + cx, f * P[1] / P[2] + cy];
export const backProject = (u, v, Z, {f, cx, cy}) => [(u - cx) * Z / f, (v - cy) * Z / f, Z];
export {sub, add, mul};
