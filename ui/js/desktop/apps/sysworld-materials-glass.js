// Glass of the island's model materials: facades with rooms traced behind the pane (SW_GLASS) and see-through
// glass (SW_CLEAR). Lengths in metres, as in sysworld-materials-shaders.js.
import { COMMON } from './sysworld-materials-shaders.js';

// Facade glass: coated reflection (from the standard material) over rooms traced behind the pane.
export const GLASS_PARS = COMMON + /* glsl */`
uniform float swActivity;
vec3 swGlow;

vec3 swRoom(vec3 ray, out float slab){
  const vec3 SIZE = vec3(3.2, 3.4, 4.2);
  vec2 uv = vSwUv;
  vec2 cell = floor(uv / SIZE.xy);
  vec3 p = vec3(uv - cell * SIZE.xy, 0.0);
  vec3 rnd = swHash3(cell), more = swHash3(cell + 31.0);
  float lit = step(rnd.x, swSky.w + swActivity * 0.28);
  float night = swSky.y, lamps = swSky.x;
  vec3 lamp = mix(vec3(1.0, 0.62, 0.30), vec3(1.0, 0.82, 0.58), more.x);
  float power = lit * mix(0.8, mix(2.7, 1.5, night), lamps);
  float sunlit = mix(0.34, 0.008, night);

  // the box: side walls, floor, ceiling, back
  vec3 inv = 1.0 / max(abs(ray), vec3(1e-4));
  float tx = (ray.x > 0.0 ? SIZE.x - p.x : p.x) * inv.x, ty = (ray.y > 0.0 ? SIZE.y - p.y : p.y) * inv.y, tz = SIZE.z * inv.z;
  float t = min(min(tx, ty), tz);
  vec3 h = p + ray * t;
  vec3 wall = more.y < 0.55 ? vec3(0.60, 0.46, 0.31) : more.y < 0.8 ? vec3(0.33, 0.18, 0.085) : vec3(0.47, 0.38, 0.30);
  vec3 alb; float emit = 0.0, up = h.y / SIZE.y;
  if (t == ty && ray.y > 0.0) {
    alb = vec3(0.72, 0.66, 0.56);
    vec2 c = vec2(h.x - SIZE.x * 0.5, h.z - SIZE.z * 0.45);
    float ring = smoothstep(0.09, 0.02, abs(length(c * vec2(1.0, 1.15)) - 0.72));
    float strip = step(abs(abs(c.x) - 1.05), 0.07) * step(abs(c.y), 1.3);
    emit = (more.z > 0.5 ? ring : strip) * 3.2;
  } else if (t == ty) {
    alb = vec3(0.30, 0.17, 0.085) * (0.85 + 0.3 * swHash(vec2(floor(h.x * 5.0), cell.y)));
  } else if (t == tx) {
    alb = wall * 0.82;
    if (h.z > 1.4 && h.z < 2.4 && h.y < 2.2 && rnd.z > 0.5) alb *= 0.45;     // door
  } else {
    alb = wall;
    // shelves, pictures and a warm niche on the back wall
    vec2 q = h.xy;
    if (rnd.y < 0.35 && q.x > 0.35 && q.x < 2.0 && q.y < 2.3) alb = vec3(0.22, 0.12, 0.06) * (0.6 + 1.1 * step(0.35, fract(q.y * 2.2)) * swHash(floor(q * vec2(9.0, 2.2)) + cell));
    else if (abs(q.x - 2.2) < 0.45 && abs(q.y - 1.7) < 0.32 && rnd.z < 0.6) alb = mix(vec3(0.09, 0.10, 0.10), vec3(0.34, 0.22, 0.11), textureLod(swNoise, q * 0.9 + cell * 0.37, 0.0).r);
    if (abs(q.x - 2.9) < 0.04 && q.y < 2.6) emit = 2.0 * step(0.6, more.x);
  }
  // falloff from the ceiling lights and into the corners
  float corner = (0.55 + 0.45 * smoothstep(0.0, 0.7, min(h.x, SIZE.x - h.x))) * (0.6 + 0.4 * smoothstep(0.0, 0.5, h.y));
  alb *= 0.78 + 0.44 * textureLod(swNoise, (h.xy + h.zz) * 0.19 + cell * 0.31, 0.0).r;
  vec3 col = alb * corner * (lamp * power * (0.35 + 0.75 * up) + sunlit * (1.2 - 0.75 * h.z / SIZE.z));
  col += lamp * emit * power;

#if SW_Q > 0
  // furniture, plants and people as silhouettes on two planes inside the room
  for (int k = 0; k < 2; k++) {
    float depth = k == 0 ? 2.75 : 1.5;
    float tf = depth * inv.z;
    if (tf >= t) continue;
    vec3 q = p + ray * tf;
    float solid = 0.0; vec3 body = vec3(0.10, 0.065, 0.045);
    if (k == 0) {
      float cx = 0.8 + 1.6 * rnd.z;
      solid = step(abs(q.x - cx), 0.85) * step(q.y, 0.78 + 0.02 * sin(q.x * 9.0));       // sofa or desk
      solid = max(solid, step(abs(q.x - cx - 0.55), 0.22) * step(q.y, 1.22));            // chair back
      float px = rnd.y < 0.5 ? 0.45 : 2.75;
      float leaves = step(length((q.xy - vec2(px, 1.15)) * vec2(1.5, 1.0)) + (textureLod(swNoise, q.xy * 1.9 + cell, 0.0).g - 0.5) * 0.9, 0.5);
      if (leaves > 0.5 && more.z < 0.6) { solid = 1.0; body = vec3(0.05, 0.075, 0.025); }
      solid = max(solid, step(abs(q.x - px), 0.16) * step(q.y, 0.55));
    } else if (more.x < 0.34) {
      float cx = 0.6 + 2.0 * swHash(cell + 7.0) + 0.12 * sin(swTime * 0.23 + rnd.x * 40.0);
      vec2 d = q.xy - vec2(cx, 1.58);
      solid = step(length(d * vec2(1.0, 0.85)), 0.13);
      solid = max(solid, step(abs(d.x), 0.23 - 0.05 * smoothstep(-0.3, -0.9, d.y)) * step(q.y, 1.42) * step(0.05, q.y) * step(0.035 * step(q.y, 0.8), abs(d.x)));
      body = vec3(0.07, 0.055, 0.06);
    }
    if (solid > 0.5) col = body * (lamp * power * 0.7 + sunlit);
  }
#endif

  // blinds half drawn
  float blind = rnd.y > 0.62 ? (more.z * 0.55 + 0.12) : 0.0;
  float drop = (uv.y - cell.y * SIZE.y) / SIZE.y;
  if (drop > 1.0 - blind) {
    float slat = 0.75 + 0.25 * sin(uv.y * 95.0) * (1.0 - smoothstep(0.008, 0.03, fwidth(uv.y)));
    col = vec3(0.60, 0.50, 0.36) * slat * (lamp * power * 0.62 + mix(0.55, 0.02, night));
  }

  // a sheer curtain closes as one walks up: at arm's length the traced furniture would look like cardboard
  float close = smoothstep(9.0, 4.0, length(vViewPosition)) * (1.0 - blind * step(1.0 - blind, drop));
  if (close > 0.0) {
    float sway = (textureLod(swNoise, vec2(uv.x * 0.13, uv.y * 0.02 + swTime * 0.004), 0.0).r - 0.5) * 3.0;
    float fold = sin(uv.x * 21.0 + sway * 2.0 + sin(uv.x * 4.7 + cell.x) * 1.9);
    float weave = 0.93 + 0.14 * textureLod(swNoise, uv * vec2(3.1, 0.7), 0.0).g;
    float hem = smoothstep(0.0, 0.05, abs(drop - 0.075));
    vec3 voile = vec3(0.78, 0.70, 0.57) * (0.62 + 0.24 * fold + 0.14 * fold * fold) * weave * (0.8 + 0.2 * hem);
    voile *= sunlit * (1.05 + 0.5 * drop) + lamp * (power * 0.30 + lamps * 0.16) * (0.7 + 0.5 * drop);
    col = mix(col, voile + col * 0.16, close);
  }

  // far away the room shrinks to its mean, or windows would sparkle
  vec2 px = fwidth(uv);
  float far = smoothstep(0.22, 0.9, max(px.x, px.y));
  vec3 mean = vec3(0.45, 0.33, 0.22) * (lamp * power * 0.9 + sunlit * 0.7);
  col = mix(col, mean, far);

  // floor slab and frame seen right behind the pane
  float edge = uv.y - cell.y * SIZE.y;
  slab = clamp((0.2 - edge) / max(px.y, 1e-4) + 0.5, 0.0, 1.0) * (1.0 - far * 0.7);
  float mx = (0.5 - abs(fract(uv.x / 1.0667) - 0.5)) * 1.0667;
  float mullion = clamp((0.02 - mx) / max(px.x, 1e-4) + 0.5, 0.0, 1.0) * min(1.0, 0.05 / max(px.x, 1e-4));
  float transom = clamp((0.018 - abs(edge - 2.55)) / max(px.y, 1e-4) + 0.5, 0.0, 1.0) * min(1.0, 0.04 / max(px.y, 1e-4));
  col = mix(col, vec3(0.05, 0.033, 0.018), max(mullion, transom));
  return col;
}`;

export const GLASS_MAIN = /* glsl */`
  swFrame(normal);
  {
    vec2 pane = floor(vSwUv / vec2(1.0667, 3.4));
    vec2 tilt = swHash3(pane + 3.0).xy - 0.5;
    vec3 t = normalize(swT - swN * dot(swT, swN)), b = normalize(swB - swN * dot(swB, swN));
    // no two panes lie in one plane, so the sky breaks from pane to pane
    normal = normalize(swN + t * tilt.x * 0.055 + b * tilt.y * 0.04 + t * sin(vSwUv.x * 2.1 + pane.y) * 0.006);
    vec3 eye = normalize(-vViewPosition);
    float facing = clamp(-dot(eye, swN), 0.02, 1.0);
    vec3 ray = vec3(dot(eye, t), dot(eye, b), facing);
    float slab;
    vec3 inside = swRoom(ray, slab);
    float fres = 0.09 + 0.91 * pow(1.0 - facing, 5.0);
    vec3 frame = vec3(0.16, 0.10, 0.045);
    diffuseColor.rgb = mix(mix(vec3(0.20, 0.25, 0.29), vec3(0.34, 0.36, 0.38), swSky.z * 2.0), frame * 3.0, slab);
    roughnessFactor = mix(0.035, 0.34, slab);
    metalnessFactor = 1.0;
    totalEmissiveRadiance = inside * (1.0 - fres) * (1.0 - slab);
  }`;

export const CLEAR_PARS = COMMON + /* glsl */`
uniform float swActivity;`;

// See-through glass (dome, vessels, tram, guards): premultiplied, so the reflection adds on top.
export const CLEAR_MAIN = /* glsl */`
  swFrame(normal);
  {
    vec3 eye = normalize(vViewPosition);
    float facing = clamp(abs(dot(eye, normal)), 0.0, 1.0);
    float rim = pow(1.0 - facing, 3.0);
    vec2 pane = floor(vSwUv / 1.4);
    normal = normalize(normal + (swT * (swHash(pane) - 0.5) + swB * (swHash(pane + 9.0) - 0.5)) * 0.025);
    diffuseColor = vec4(0.0, 0.0, 0.0, clamp(0.045 + 0.55 * rim, 0.0, 1.0));
    roughnessFactor = 0.02;
    metalnessFactor = 0.0;
    float dirt = textureLod(swNoise, vSwUv * 0.31, 0.0).g;
    totalEmissiveRadiance = vec3(0.012, 0.022, 0.024) * (0.5 + dirt) * (1.0 - swSky.y * 0.8) + vec3(0.10, 0.17, 0.19) * rim * rim * (1.0 - swSky.y * 0.85);
    #ifdef SW_FLASK
      // thick old bottle glass: sea green, deepest where the eye looks along the wall
      float wall = 1.0 - facing;
      diffuseColor.a = clamp(0.26 + 0.66 * wall * wall, 0.0, 1.0);
      totalEmissiveRadiance = mix(vec3(0.045, 0.125, 0.082), vec3(0.012, 0.060, 0.036), wall) * (0.8 + 0.4 * dirt) * (1.0 - swSky.y * 0.88);
    #endif
  }`;
