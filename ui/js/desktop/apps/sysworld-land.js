// Plan-to-world mapping of the System World island (JS and GLSL twin of assets/system-world/island/land.py).
// Plan space is the flat street grid of the simulation (metres, x east, z south). World space is the island.
// C is a conformal polynomial (bend), H the terrace height; y is scaled by the local factor. Keep every constant
// equal to the Python module. No three.js imports: node tests load this file.

export const R = 95;
export const A2 = Object.freeze([.030, .125]);       // complex [re, im]
export const A3 = Object.freeze([.018, -.012]);
export const XS = Object.freeze([-67, -18, 18, 67]);
export const ZS = Object.freeze([-77, -32, 13, 59]);
export const LEVELS = Object.freeze([2.5, 9.5, 17]);  // south, middle, north terrace (world y, sea = 0)
export const CITY = Object.freeze([-85, -94, 85, 80]);
export const WALL_SM = Object.freeze([20, 23]);
export const WALL_MN = Object.freeze([-25.6, -22.6]);
export const RAMP_SM = Object.freeze([20, 52]);
export const RAMP_MN = Object.freeze([-25, 6]);
export const STREET_IN = 6.2, STREET_OUT = 7.6, OUTER = 60.4;
const EASE = .14, EXACT = 140, WORLD_LIMIT = 200, PLAN_LIMIT = 230;

export function smooth(a, b, x) {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

// 0..1 between a and b: linear with parabolic ends.
export function ramp(a, b, x, ease = EASE) {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a))), k = 1 / (1 - ease);
  if (t < ease) return k * t * t / (2 * ease);
  if (t > 1 - ease) return 1 - k * (1 - t) * (1 - t) / (2 * ease);
  return k * (t - ease / 2);
}

export function landHeight(x, z) {
  const s = LEVELS[0], m = LEVELS[1], n = LEVELS[2];
  const terrace = n + (m - n) * smooth(WALL_MN[0], WALL_MN[1], z) + (s - m) * smooth(WALL_SM[0], WALL_SM[1], z);
  const d = Math.min(Math.abs(x - XS[0]), Math.abs(x - XS[1]), Math.abs(x - XS[2]), Math.abs(x - XS[3]));
  const w = Math.max(1 - smooth(STREET_IN, STREET_OUT, d), smooth(OUTER - 1.4, OUTER, Math.abs(x)));
  if (w === 0) return terrace;
  const street = n + (m - n) * ramp(RAMP_MN[0], RAMP_MN[1], z) + (s - m) * ramp(RAMP_SM[0], RAMP_SM[1], z);
  return terrace + (street - terrace) * w;
}

// The bend and its complex derivative at plan (x, z), written into the scratch values below.
let fx = 0, fz = 0, dx = 1, dz = 0;
function bend(x, z) {
  const a = x / R, b = z / R, a2 = a * a - b * b, b2 = 2 * a * b, a3 = a2 * a - b2 * b, b3 = a2 * b + b2 * a;
  fx = R * (a + A2[0] * a2 - A2[1] * b2 + A3[0] * a3 - A3[1] * b3);
  fz = R * (b + A2[0] * b2 + A2[1] * a2 + A3[0] * b3 + A3[1] * a3);
  dx = 1 + 2 * (A2[0] * a - A2[1] * b) + 3 * (A3[0] * a2 - A3[1] * b2);
  dz = 2 * (A2[0] * b + A2[1] * a) + 3 * (A3[0] * b2 + A3[1] * a2);
}

export function toWorld(x, z, out = { x: 0, z: 0 }) {
  bend(x, z);
  out.x = fx; out.z = fz;
  return out;
}

// Local uniform scale |C'| and rotation angle arg C' (a plan direction turns by +angle in the x/z plane).
export function landScale(x, z) { bend(x, z); return Math.hypot(dx, dz); }
export function landAngle(x, z) { bend(x, z); return Math.atan2(dz, dx); }

export function landFrame(x, z, out = { x: 0, y: 0, z: 0, scale: 1, angle: 0 }) {
  bend(x, z);
  out.x = fx; out.z = fz; out.scale = Math.hypot(dx, dz); out.angle = Math.atan2(dz, dx);
  out.y = landHeight(x, z);
  return out;
}

// The bend folds far outside the city (near plan radius 225 m nothing can be inverted). Beyond EXACT the
// inverse therefore continues the mapping linearly from the circle, which stays one-to-one and continuous.
function bendExtended(x, z) {
  const r = Math.hypot(x, z);
  if (r <= EXACT) { bend(x, z); return; }
  const k = EXACT / r, px = x * k, pz = z * k;
  bend(px, pz);
  fx += dx * (x - px) - dz * (z - pz);
  fz += dz * (x - px) + dx * (z - pz);
}

// Damped Newton from (gx, gz); returns the remaining error in metres, the point in sx/sz. Outside EXACT the
// derivative of the boundary point serves as the (approximate) Jacobian.
let sx = 0, sz = 0;
function newton(X, Z, gx, gz) {
  let x = gx, z = gz;
  bendExtended(x, z);
  let ex = fx - X, ez = fz - Z, error = Math.hypot(ex, ez);
  for (let i = 0; i < 80 && error > 1e-10; i++) {
    const n = dx * dx + dz * dz;
    if (!(n > 1e-8)) break;
    const stepX = (ex * dx + ez * dz) / n, stepZ = (ez * dx - ex * dz) / n;
    let k = 1, next = Infinity, nx = x, nz = z;
    for (let half = 0; half < 14; half++, k /= 2) {
      nx = x - stepX * k; nz = z - stepZ * k;
      bendExtended(nx, nz);
      next = Math.hypot(fx - X, fz - Z);
      if (next < error) break;
    }
    if (!(next < error)) break;
    x = nx; z = nz; bendExtended(x, z); ex = fx - X; ez = fz - Z; error = next;
  }
  sx = x; sz = z;
  return error;
}

// World (X, Z) to plan. `guess` is the previous answer when the point moved little (else the affine guess).
export function toPlan(X, Z, out = { x: 0, z: 0 }, guess = null) {
  if (!Number.isFinite(X) || !Number.isFinite(Z)) { out.x = out.z = 0; return out; }
  // Far world points (orbit camera out over the sea) are clamped to WORLD_LIMIT: there is nothing to simulate there.
  const far = Math.hypot(X, Z);
  if (far > WORLD_LIMIT) { X *= WORLD_LIMIT / far; Z *= WORLD_LIMIT / far; }
  let error = guess ? newton(X, Z, guess.x, guess.z) : newton(X, Z, X, Z);
  let bx = sx, bz = sz;
  for (const k of [1, .6, .3, 0]) {
    if (error <= 1e-7) break;
    const next = newton(X, Z, X * k, Z * k);
    if (next < error) { error = next; bx = sx; bz = sz; }
  }
  const r = Math.hypot(bx, bz), k = r > PLAN_LIMIT ? PLAN_LIMIT / r : 1;
  out.x = bx * k; out.z = bz * k;
  return out;
}

// Plan point with height above the local terrace -> world point. Works on any {x,y,z}; `out` may be the input.
export function mapPoint(p, out = p) {
  const x = p.x, y = p.y, z = p.z, h = landHeight(x, z);
  bend(x, z);
  out.x = fx; out.z = fz; out.y = h + y * Math.hypot(dx, dz);
  return out;
}

// The world point of a spot on an upright thing (GLSL landStand): it follows the bend itself, but the ground it
// stands on is the ground at the thing's own origin (ax, az).
export function standPoint(x, y, z, ax, az, out = { x: 0, y: 0, z: 0 }) {
  const e = .05, h = landHeight(ax, az);
  let gx = (landHeight(ax + e, az) - landHeight(ax - e, az)) / (2 * e), gz = (landHeight(ax, az + e) - landHeight(ax, az - e)) / (2 * e), sink = 0;
  const steep = Math.hypot(gx, gz);
  if (steep > .3) { sink = Math.min((steep - .3) * .3, 1); gx *= .3 / steep; gz *= .3 / steep; }
  bend(x, z);
  out.x = fx; out.z = fz; out.y = h - sink + gx * (x - ax) + gz * (z - az) + y * Math.hypot(dx, dz);
  return out;
}

const scratch = { x: 0, z: 0 };
export function unmapPoint(p, out = p, guess = null) {
  const y = p.y;
  toPlan(p.x, p.z, scratch, guess);
  const x = scratch.x, z = scratch.z;
  out.y = (y - landHeight(x, z)) / landScale(x, z);
  out.x = x; out.z = z;
  return out;
}

const f = v => (Number.isInteger(v) ? v.toFixed(1) : String(v));
const v2 = p => 'vec2(' + f(p[0]) + ',' + f(p[1]) + ')';

// GLSL twin. landPoint: plan position -> world position. landNormal / landTangent: plan-space directions at `plan`
// -> world (normals by the inverse transpose of the Jacobian, tangents by the Jacobian itself). No uniforms.
export const LAND_GLSL = `
#ifndef SW_LAND_GLSL
#define SW_LAND_GLSL
vec2 swMul(vec2 a, vec2 b) { return vec2(a.x*b.x - a.y*b.y, a.x*b.y + a.y*b.x); }
// Value and slope of the parabolic-ended ramp and of smoothstep between a and b.
vec2 swRamp(float a, float b, float x) {
  float t = clamp((x - a)/(b - a), 0.0, 1.0), k = ${f(1 / (1 - EASE))} / (b - a);
  if (t < ${f(EASE)}) return vec2(t*t/${f(2 * EASE)}, t/${f(EASE)}) * vec2(k*(b - a), k);
  if (t > ${f(1 - EASE)}) return vec2(1.0 - ${f(1 / (1 - EASE))}*(1.0 - t)*(1.0 - t)/${f(2 * EASE)}, k*(1.0 - t)/${f(EASE)});
  return vec2(${f(1 / (1 - EASE))}*(t - ${f(EASE / 2)}), k);
}
vec2 swStep(float a, float b, float x) {
  float t = clamp((x - a)/(b - a), 0.0, 1.0);
  return vec2(t*t*(3.0 - 2.0*t), 6.0*t*(1.0 - t)/(b - a));
}
// Height and its gradient (dh/dx, dh/dz), analytic: every shader carries this, so it is evaluated only once per point.
vec3 landGround(vec2 p) {
  vec2 mn = swStep(${f(WALL_MN[0])}, ${f(WALL_MN[1])}, p.y), sm = swStep(${f(WALL_SM[0])}, ${f(WALL_SM[1])}, p.y);
  vec2 terrace = vec2(${f(LEVELS[2])}, 0.0) + (${f(LEVELS[1] - LEVELS[2])})*mn + (${f(LEVELS[0] - LEVELS[1])})*sm;
  float near = p.x - (${f(XS[0])});
  if (abs(p.x - (${f(XS[1])})) < abs(near)) near = p.x - (${f(XS[1])});
  if (abs(p.x - ${f(XS[2])}) < abs(near)) near = p.x - ${f(XS[2])};
  if (abs(p.x - ${f(XS[3])}) < abs(near)) near = p.x - ${f(XS[3])};
  vec2 cut = swStep(${f(STREET_IN)}, ${f(STREET_OUT)}, abs(near)), rim = swStep(${f(OUTER - 1.4)}, ${f(OUTER)}, abs(p.x));
  float w = 1.0 - cut.x, dw = -cut.y*sign(near);
  if (rim.x > w) { w = rim.x; dw = rim.y*sign(p.x); }
  if (w == 0.0) return vec3(terrace.x, 0.0, terrace.y);
  vec2 street = vec2(${f(LEVELS[2])}, 0.0) + (${f(LEVELS[1] - LEVELS[2])})*swRamp(${f(RAMP_MN[0])}, ${f(RAMP_MN[1])}, p.y)
    + (${f(LEVELS[0] - LEVELS[1])})*swRamp(${f(RAMP_SM[0])}, ${f(RAMP_SM[1])}, p.y);
  return vec3(mix(terrace.x, street.x, w), (street.x - terrace.x)*dw, mix(terrace.y, street.y, w));
}
float landHeight(vec2 p) { return landGround(p).x; }
// C'(w) as a complex number: its length is the local scale, its argument the local rotation.
vec2 landDerivative(vec2 p) {
  vec2 w = p/${f(R)};
  return vec2(1.0, 0.0) + 2.0*swMul(${v2(A2)}, w) + 3.0*swMul(${v2(A3)}, swMul(w, w));
}
vec3 landBend(vec3 plan, float y) {
  vec2 w = plan.xz/${f(R)}, w2 = swMul(w, w);
  vec2 b = ${f(R)}*(w + swMul(${v2(A2)}, w2) + swMul(${v2(A3)}, swMul(w2, w)));
  return vec3(b.x, y + plan.y*length(landDerivative(plan.xz)), b.y);
}
vec3 landPoint(vec3 plan) { return landBend(plan, landGround(plan.xz).x); }
// Normal of a surface whose ground has the gradient g: the vertical slope is that plus the change of scale under a
// raised point.
vec3 landNormalG(vec3 n, vec3 plan, vec2 g) {
  vec2 d = landDerivative(plan.xz);
  float s = length(d);
  vec2 dd = (2.0*${v2(A2)} + 6.0*swMul(${v2(A3)}, plan.xz/${f(R)}))/${f(R)};
  g += plan.y*vec2(dot(d, dd), d.y*dd.x - d.x*dd.y)/s;
  vec2 h = swMul(d/s, n.xz - g*n.y/s);
  return normalize(vec3(h.x, n.y, h.y));
}
vec3 landNormal(vec3 n, vec3 plan) { return landNormalG(n, plan, landGround(plan.xz).yz); }
vec3 landTangent(vec3 t, vec3 plan, vec2 g) {
  vec2 d = landDerivative(plan.xz);
  vec2 h = swMul(d, t.xz);
  return vec3(h.x, dot(g, t.xz) + length(d)*t.y, h.y);
}
// Ground under a vertex as vec3(height, gradient). An upright thing (tree, lamp, bench) takes it from its anchor
// instead of being pressed onto every step below it: level on flat ground, pitched with a ramp; on a wall or a bank
// it is sunk so nothing floats.
vec3 landStand(vec2 p, vec2 anchor) {
  vec3 a = landGround(anchor);
  float steep = length(a.yz);
  if (steep > 0.3) { a.x -= min((steep - 0.3)*0.3, 1.0); a.yz *= 0.3/steep; }
  return vec3(a.x + dot(a.yz, p - anchor), a.yz);
}
#endif
`;

// For custom vertex shaders: the view-space position of a model-space point of a plan-space object, as a
// drop-in for modelViewMatrix*p (instanced shaders pass instanceMatrix*p).
export const LAND_MV = LAND_GLSL + 'vec4 landMv(vec4 p) { return viewMatrix*vec4(landPoint((modelMatrix*p).xyz), 1.0); }\n';
