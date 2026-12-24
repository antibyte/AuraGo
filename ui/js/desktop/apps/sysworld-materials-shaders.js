// GLSL of the island's model materials. One surface shader serves every opaque material (a uniform picks the
// kind), so stone, metal, wood, cloth, water, ceramic and light sources share their programs. The two kinds of
// glass are in sysworld-materials-glass.js. Lengths in metres: the UVs of the kit are metric.

export const KIND = Object.freeze({ stone: 0, picture: 1, paving: 2, metal: 3, wood: 4, cloth: 5, water: 6, plain: 7, warm: 8, aqua: 9 });

export const VERTEX_PARS = /* glsl */`
attribute vec4 swInfo;
varying vec4 vSwInfo;
varying vec2 vSwUv;
#ifdef SW_CLOTH
uniform float swTime;
#endif`;

// swInfo: x = width of the connected piece in u, y = its length in v, z = how freely cloth moves here (0..1).
// w: 1 marks liquid in a vessel, 2 and up is the room a piece stands in (sysworld-materials-room.js).
export const WIND = /* glsl */`
#ifdef SW_CLOTH
{
  float swPhase = 0.0;
  #ifdef USE_BATCHING
    swPhase = batchingMatrix[3].x * 0.7 + batchingMatrix[3].z * 0.9;
  #endif
  #ifdef USE_INSTANCING
    swPhase = instanceMatrix[3].x * 0.7 + instanceMatrix[3].z * 0.9;
  #endif
  float swGust = sin(swTime * 1.7 + position.x * 1.3 + position.y * 0.9 + swPhase) + 0.45 * sin(swTime * 3.3 + position.z * 2.1 + position.y * 2.6 + swPhase * 1.7);
  // A roof of cloth lies over a lining or a second sheet: it only billows upwards, and both sheets go the same way.
  vec3 swOut = normalize(normal);
  float swRoof = smoothstep(0.35, 0.75, abs(swOut.y));
  swGust = mix(swGust, 0.5 * swGust + 0.725, swRoof) * mix(1.0, sign(swOut.y), swRoof);
  transformed += swOut * (swInfo.z * 0.085 * swGust);
}
#endif`;

export const VERTEX_MAIN = `#include <begin_vertex>
vSwUv = uv;
vSwInfo = swInfo;
` + WIND;

export const COMMON = /* glsl */`
precision highp sampler2DArray;
varying vec4 vSwInfo;
varying vec2 vSwUv;
uniform sampler2DArray swColor, swDetail;
uniform sampler2D swNoise;
uniform float swTime;
uniform vec3 swSunDir, swSunLight;
uniform vec4 swSky;          // lamps, night, warmth, share of lit rooms
uniform vec2 swFade;         // screen-door cross-fade of landmark levels: threshold, +1 incoming / -1 outgoing

vec3 swN, swT, swB, swPos;   // view-space normal and UV frame, world position
float swAO = 1.0;

float swHash(vec2 p){ return fract(sin(dot(p, vec2(41.17, 289.53))) * 43758.5453); }
vec3 swHash3(vec2 p){ return fract(sin(vec3(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)), dot(p, vec2(419.2, 371.9)))) * 43758.5453); }
float swLum(vec3 c){ return dot(c, vec3(0.2126, 0.7152, 0.0722)); }

void swDiscardFaded(){
  if (swFade.y == 0.0) return;
  float n = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  if ((n < swFade.x) != (swFade.y > 0.0)) discard;
}

// Frame from screen derivatives: works for every mesh, instanced or bent by the island mapping, without tangents.
void swFrame(vec3 n){
  swN = n;
  vec3 dp1 = dFdx(-vViewPosition), dp2 = dFdy(-vViewPosition);
  vec2 d1 = dFdx(vSwUv), d2 = dFdy(vSwUv);
  vec3 a = cross(dp2, n), b = cross(n, dp1);
  vec3 t = a * d1.x + b * d2.x, s = a * d1.y + b * d2.y;
  float det = sign(dot(dp1, a));
  float scale = det * inversesqrt(max(max(dot(t, t), dot(s, s)), 1e-20));
  swT = t * scale; swB = s * scale;
  swPos = transpose(mat3(viewMatrix)) * (-vViewPosition) + cameraPosition;
}`;

export const SURFACE_PARS = COMMON + /* glsl */`
uniform int swKind;
uniform float swLayer, swTile, swRough, swMetal, swBump;
uniform vec3 swTint;
uniform float swActivity;

float swMirror = 0.0;
vec3 swAlbedo, swGlow, swBend;   // swBend: normal tilt along (u, v)
float swR, swM;

struct SwTex { vec3 col; float h; vec2 n; float rough; float ao; };
SwTex swSample(float layer, vec2 tc, vec2 dx, vec2 dy){
  vec4 c = textureGrad(swColor, vec3(tc, layer), dx, dy), d = textureGrad(swDetail, vec3(tc, layer), dx, dy);
  return SwTex(c.rgb, c.a, d.xy * 2.0 - 1.0, d.z, d.w);
}
vec3 swMean(float layer){ return textureLod(swColor, vec3(0.5, 0.5, layer), 16.0).rgb; }

// Joint of half width w at distance d, filtered over the pixel size px; thins out instead of shimmering.
float swLine(float d, float w, float px){
  return clamp((w + px * 0.6 - d) / (px * 1.2), 0.0, 1.0) * min(1.0, 2.6 * w / px) * (1.0 - smoothstep(0.035, 0.11, px));
}

// Honed ivory travertine: courses of large slabs, each cut from its own piece of the picture.
void swStone(){
  vec2 uv = vSwUv;
  bool narrow = vSwInfo.x < 2.7;                 // ribs and posts: cross joints only
  float high = narrow ? 1.86 : 0.64, wide = 1.28;
  float row = floor(uv.y / high);
  float off = narrow ? 0.0 : mod(row, 2.0) * 0.5 + (swHash(vec2(row, 3.7)) - 0.5) * 0.3;
  float x = uv.x / wide + off, col = narrow ? 0.0 : floor(x);
  vec3 rnd = swHash3(vec2(col, row) + 17.0);
  vec2 px = max(fwidth(uv), vec2(1e-5));
  float dv = (0.5 - abs(fract(uv.y / high) - 0.5)) * high, du = narrow ? 9.0 : (0.5 - abs(fract(x) - 0.5)) * wide;
  float joint = max(swLine(dv, 0.0035, px.y), swLine(du, 0.0035, px.x));
  float flipU = rnd.z > 0.5 ? -1.0 : 1.0;
  vec2 tc = vec2(uv.x * flipU, -uv.y) / swTile + rnd.xy * 7.0;
  vec2 dx = dFdx(uv) / swTile * vec2(flipU, -1.0), dy = dFdy(uv) / swTile * vec2(flipU, -1.0);
  SwTex t = swSample(swLayer, tc, dx, dy);
  vec3 mean = swMean(swLayer);
  vec3 ivory = mix(vec3(swLum(mean)), mean, 0.52);
  vec3 c = ivory + (mix(vec3(swLum(t.col)), t.col, 0.52) - ivory) * 0.48;
  // every slab a little different in tone and warmth, fading to the mean far away
  float vary = 1.0 - smoothstep(0.12, 0.5, max(px.x, px.y));
  c *= 1.0 + vary * (rnd.x - 0.5) * 0.15;
  c *= mix(vec3(1.0), rnd.y > 0.5 ? vec3(1.025, 1.0, 0.955) : vec3(0.975, 1.0, 1.035), vary * abs(rnd.y - 0.5) * 2.0);
  swAlbedo = c * swTint * (1.0 - 0.42 * joint);
  swR = mix(clamp(swRough + (t.rough - 0.48) * 0.9 + (rnd.z - 0.5) * 0.09, 0.2, 0.9), 0.95, joint);
  // arris: the slab edges are eased towards the joint
  float near = 1.0 - smoothstep(0.012, 0.05, max(px.x, px.y));
  float bu = narrow ? 0.0 : (1.0 - smoothstep(0.0, 0.022, du)) * sign(fract(x) - 0.5);
  float bv = (1.0 - smoothstep(0.0, 0.022, dv)) * sign(fract(uv.y / high) - 0.5);
  swBend = vec3(t.n.x * flipU * swBump + bu * 0.35 * near, t.n.y * swBump + bv * 0.35 * near, 0.0);
}

// Plaster, ashlar, soil: the picture twice, the second sample shifted, chosen by slow noise and height.
void swPicture(){
  vec2 uv = vSwUv;
  vec2 tc = vec2(uv.x, -uv.y) / swTile, dx = dFdx(tc), dy = dFdy(tc);
  SwTex a = swSample(swLayer, tc, dx, dy);
#if SW_Q > 0
  // shifted only along u, so courses of masonry stay continuous
  SwTex b = swSample(swLayer, tc + vec2(0.437, 0.0), dx, dy);
  float pick = textureLod(swNoise, uv / (swTile * 7.3), 0.0).r;
  float w = clamp((pick - 0.5) * 9.0 + (b.h - a.h) * 1.4 + 0.5, 0.0, 1.0);
  a.col = mix(a.col, b.col, w); a.n = mix(a.n, b.n, w); a.rough = mix(a.rough, b.rough, w); a.ao = mix(a.ao, b.ao, w);
#endif
  swAlbedo = a.col * swTint * mix(1.0, a.ao, 0.5);
  swR = clamp(swRough + (a.rough - 0.85) * 0.6, 0.25, 1.0);
  swBend = vec3(a.n * swBump, 0.0);
}

// Fitted polygonal slabs cut from travertine, laid out in the shader so that the pattern never repeats.
void swPaving(){
  vec2 uv = vSwUv / 1.15;
  vec2 cell = floor(uv), f = fract(uv);
  vec2 best = vec2(0.0), bestId = vec2(0.0); float d1 = 9.0;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 id = cell + vec2(i, j);
    vec2 p = vec2(i, j) + 0.16 + 0.68 * swHash3(id).xy - f;
    float d = dot(p, p);
    if (d < d1) { d1 = d; best = p; bestId = id; }
  }
  float edge = 9.0; vec2 dir = vec2(0.0);
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 id = cell + vec2(i, j);
    vec2 p = vec2(i, j) + 0.16 + 0.68 * swHash3(id).xy - f;
    vec2 to = p - best;
    if (dot(to, to) > 1e-5) {
      float d = dot(0.5 * (best + p), normalize(to));
      if (d < edge) { edge = d; dir = normalize(to); }
    }
  }
  edge *= 1.15;
  vec3 rnd = swHash3(bestId + 5.0);
  float ang = rnd.x * 6.2832; mat2 rot = mat2(cos(ang), sin(ang), -sin(ang), cos(ang));
  vec2 tc = rot * vSwUv / swTile + rnd.yz * 9.0;
  SwTex t = swSample(swLayer, tc, rot * dFdx(vSwUv) / swTile, rot * dFdy(vSwUv) / swTile);
  float px = max(length(fwidth(vSwUv)) * 0.7, 1e-5);
  float joint = swLine(edge, 0.009, px);
  vec3 mean = swMean(swLayer);
  vec3 ivory = mix(vec3(swLum(mean)), mean, 0.30);
  vec3 c = ivory + (mix(vec3(swLum(t.col)), t.col, 0.30) - ivory) * 0.55;
  float vary = 1.0 - smoothstep(0.08, 0.45, px);
  // each slab its own tone, warm or cool
  c *= 1.0 + (0.45 + 0.55 * vary) * (rnd.z - 0.5) * 0.34;
  c *= mix(vec3(1.0), rnd.y > 0.5 ? vec3(1.03, 0.995, 0.95) : vec3(0.975, 1.0, 1.035), vary * abs(rnd.y - 0.5) * 2.0);
  swAlbedo = c * swTint * (1.0 - 0.66 * joint);
  float wear = textureLod(swNoise, vSwUv * 0.09, 0.0).g;
  // trodden and rained on: broad stains, finer scuffs, dirt that settles beside the joints
  float scuff = textureLod(swNoise, vSwUv * 0.63, 0.0).r;
  swAlbedo *= 1.0 - 0.2 * smoothstep(0.52, 0.8, wear) - 0.11 * smoothstep(0.55, 0.85, scuff) - 0.1 * (1.0 - smoothstep(0.008, 0.09, edge)) * (1.0 - smoothstep(0.02, 0.09, px));
  swR = mix(clamp(swRough + (t.rough - 0.48) + (wear - 0.5) * 0.35, 0.16, 0.8), 0.95, joint);
  vec2 n2 = transpose(rot) * vec2(t.n.x, -t.n.y);
  float bevel = (1.0 - smoothstep(0.005, 0.03, edge)) * (1.0 - smoothstep(0.012, 0.05, px));
  swBend = vec3(n2 * swBump * 0.4 + dir * bevel * 0.4 + (swHash3(bestId).xy - 0.5) * 0.018, 0.0);
}

void swMetalShade(){
  vec2 tc = vec2(vSwUv.x, -vSwUv.y) / swTile;
  SwTex t = swSample(swLayer, tc, dFdx(tc), dFdy(tc));
  float tone = swLum(t.col) / max(swLum(swMean(swLayer)), 0.05);
  float cloud = textureLod(swNoise, swPos.xz * 0.13 + swPos.y * 0.071, 0.0).r;
  swAlbedo = swTint * mix(1.0, tone, 0.2) * (0.98 + 0.04 * cloud);
  swR = clamp(swRough + (1.0 - tone) * 0.06 + (cloud - 0.5) * 0.04, 0.18, 0.6);
  // fine brush strokes: long streaks that stretch the reflection
  float streak = textureLod(swNoise, vec2(vSwUv.x * 0.62, vSwUv.y * 0.07), 0.0).g;
  float dent = textureLod(swNoise, vSwUv * 0.29, 0.0).r;
  swAlbedo *= 0.965 + 0.07 * streak;
  swR = clamp(swR + (streak - 0.5) * 0.09 + (dent - 0.5) * 0.04, 0.16, 0.65);
  swM = 1.0;
  // patina where rain and polish do not reach
  float patina = smoothstep(0.56, 0.36, swAO);
  swAlbedo = mix(swAlbedo, swTint * vec3(0.48, 0.55, 0.50), patina * 0.45);
  swR = mix(swR, 0.45, patina * 0.6); swM -= patina * 0.12;
  swBend = vec3(t.n * swBump, 0.0);
}

// Teak: grain along the longer side of the piece, planks across it with a dark seam.
void swWood(){
  bool across = vSwInfo.x > vSwInfo.y;
  vec2 q = across ? vSwUv.yx : vSwUv.xy;                 // x across the grain, y along it
  float wide = 0.14, plank = floor(q.x / wide);
  vec3 rnd = swHash3(vec2(plank, 11.0));
  float board = floor((q.y + rnd.x * 3.0) / 2.6);
  vec3 r2 = swHash3(vec2(plank, board));
  vec2 tc = q / swTile + r2.xy * 5.0, dx = dFdx(q) / swTile, dy = dFdy(q) / swTile;
  SwTex t = swSample(swLayer, tc, dx, dy);
  float px = max(fwidth(q.x), 1e-5);
  float seam = max(swLine((0.5 - abs(fract(q.x / wide) - 0.5)) * wide, 0.0028, px),
    swLine((0.5 - abs(fract((q.y + rnd.x * 3.0) / 2.6) - 0.5)) * 2.6, 0.0022, max(fwidth(q.y), 1e-5)));
  float vary = 1.0 - smoothstep(0.05, 0.2, px);
  swAlbedo = t.col * swTint * (1.0 + vary * (r2.z - 0.5) * 0.3) * (1.0 - 0.7 * seam);
  swR = clamp(swRough + (0.45 - t.h) * 0.25, 0.25, 0.8);
  float b = (fract(q.x / wide) - 0.5) * 0.08 * vary;    // each plank slightly crowned
  swBend = across ? vec3(t.n.y * swBump, b, 0.0) : vec3(b, -t.n.y * swBump, 0.0);
}

void swCloth(){
  vec2 tc = vSwUv / swTile;
  SwTex t = swSample(swLayer, tc, dFdx(tc), dFdy(tc));
  float weave = swLum(t.col) / max(swLum(swMean(swLayer)), 0.05);
  swAlbedo = swTint * mix(1.0, weave, 0.75) * (0.94 + 0.12 * textureLod(swNoise, vSwUv * 0.23, 0.0).g);
  swR = 0.86;
  swBend = vec3(t.n * swBump, 0.0);
}

// Basin water: rippled sky on top, the lit tiles of the basin floor seen through it.
void swWater(){
  vec2 p = swPos.xz;
  vec2 g = vec2(0.0);
  for (int k = 0; k < 3; k++) {
    float s = k == 0 ? 0.21 : k == 1 ? 0.57 : 1.31;
    vec2 flow = vec2(k == 1 ? -0.031 : 0.023, k == 2 ? -0.029 : 0.017) * swTime;
    vec2 at = p * s + flow;
    float e = 1.0 / 96.0;
    float h = texture2D(swNoise, at).r;
    g += vec2(texture2D(swNoise, at + vec2(e, 0.0)).r - h, texture2D(swNoise, at + vec2(0.0, e)).r - h) * (k == 0 ? 1.5 : k == 1 ? 1.0 : 0.5);
  }
  vec3 eye = normalize(cameraPosition - swPos);
  vec3 wn = normalize(vec3(-g.x, 1.0, -g.y));
  float down = max(eye.y, 0.12);
  vec2 floorAt = p - eye.xz / down * 0.45 + g * 0.6;
  vec2 cell = floorAt / 0.45;
  float seam = 1.0 - 0.3 * max(swLine((0.5 - abs(fract(cell.x) - 0.5)) * 0.45, 0.006, fwidth(floorAt.x) + 1e-5), swLine((0.5 - abs(fract(cell.y) - 0.5)) * 0.45, 0.006, fwidth(floorAt.y) + 1e-5));
  vec3 tile = vec3(0.34, 0.52, 0.46) * (0.82 + 0.36 * swHash(floor(cell))) * seam;
  float caustic = pow(texture2D(swNoise, floorAt * 0.9 + g * 2.0 + swTime * 0.02).b, 3.0);
  tile *= 1.0 + caustic * 0.9 * (1.0 - swSky.y);
  float thick = 1.0 / down;
  vec3 through = tile * exp(-vec3(0.75, 0.2, 0.19) * 0.55 * thick);
  float fres = 0.02 + 0.98 * pow(1.0 - clamp(dot(wn, eye), 0.0, 1.0), 5.0);
  swAlbedo = (through * 0.62 + vec3(0.003, 0.030, 0.040) * (1.0 - exp(-thick * 0.4))) * (1.0 - fres);
  // the sky in the surface: the standard reflection alone is too weak at a glance angle
  swMirror = fres;
  swR = 0.045;
  swN = normalize(mat3(viewMatrix) * wn);
  swGlow = vec3(0.01, 0.16, 0.17) * swSky.x * (0.6 + 0.8 * caustic);   // pool lights after dusk
}

void swPlain(){
  float n = textureLod(swNoise, vSwUv * 1.7, 0.0).r;
  float fine = 1.0 - smoothstep(0.01, 0.05, length(fwidth(vSwUv)));
  swAlbedo = swTint * (1.0 + (n - 0.5) * swBump * 0.7);
  swR = clamp(swRough + (n - 0.5) * swBump * 0.3, 0.02, 1.0);
  float e = 0.012;
  vec2 g = vec2(textureLod(swNoise, (vSwUv + vec2(e, 0.0)) * 1.7, 0.0).g - textureLod(swNoise, (vSwUv - vec2(e, 0.0)) * 1.7, 0.0).g,
    textureLod(swNoise, (vSwUv + vec2(0.0, e)) * 1.7, 0.0).g - textureLod(swNoise, (vSwUv - vec2(0.0, e)) * 1.7, 0.0).g);
  swBend = vec3(-g * swBump * 0.6 * fine, 0.0);
}

void swLamp(bool aqua){
  vec3 eye = normalize(vViewPosition);
  float core = clamp(dot(swN, eye), 0.0, 1.0);
  float breathe = 1.0 + 0.045 * sin(swTime * 1.25 + swPos.x * 0.21 + swPos.z * 0.17);
#ifdef SW_SIGNAL
  if (aqua) {
    // eyes and status rings: a steady saturated cyan that reads in full sun
    swGlow = mix(vec3(0.0, 0.78, 1.0), vec3(0.30, 1.0, 1.0), pow(core, 3.0) * 0.35) * mix(1.9, 2.4, swSky.x) * breathe;
    swAlbedo = vec3(0.0, 0.03, 0.04);
    swR = 0.2;
    return;
  }
#endif
  if (aqua) {
    float s = vSwUv.x + vSwUv.y;
    float pulse = pow(0.5 + 0.5 * sin(s * 1.35 - swTime * (1.6 + 5.0 * swActivity)), 12.0);
    // slow clouds of light drift upward inside the vessels
    float cloud = textureLod(swNoise, vSwUv * vec2(0.11, 0.075) - vec2(0.0, swTime * (0.012 + 0.04 * swActivity)), 0.0).r;
    float power = mix(0.7, 1.9, swSky.x) * breathe * (0.22 + 0.5 * core * core + pulse * (0.6 + 1.3 * swActivity)) * (0.35 + 1.5 * cloud * cloud + 0.35);
    swGlow = mix(vec3(0.03, 0.62, 0.78), vec3(0.55, 1.0, 0.98), pow(core, 4.0) * 0.45 + pulse * 0.4) * power;
    swAlbedo = vec3(0.03, 0.12, 0.14);
    if (vSwInfo.w > 0.5) {
      // liquid in a vessel: deep at the foot, a bright meniscus, rising bubbles, light dying towards the glass wall
      float h = clamp(vSwInfo.z, 0.0, 1.0);
      float deep = mix(0.12, 1.0, smoothstep(0.0, 0.9, h));
      float rim = smoothstep(0.90, 0.955, h) * (1.0 - smoothstep(0.975, 0.995, h));
      // strings of bubbles: each column rises at its own speed, most cells are empty
      float column = floor(vSwUv.x * 6.0);
      vec2 q = vec2(vSwUv.x * 6.0, vSwUv.y * 4.0 - swTime * (0.7 + 0.9 * fract(column * 0.618) + 1.6 * swActivity) - 7.3 * fract(column * 0.377));
      vec3 r = fract(sin(vec3(dot(floor(q), vec2(12.99, 78.23)), dot(floor(q), vec2(39.35, 11.14)), dot(floor(q), vec2(73.16, 52.24)))) * 43758.5453);
      vec2 at = fract(q) - 0.5 - (r.xy - 0.5) * 0.66;
      float bubble = smoothstep(0.16, 0.03, length(at * vec2(1.0, 1.4)) / (0.35 + 0.65 * r.z)) * step(0.68, fract(r.x * 7.1 + r.y))
        * (1.0 - smoothstep(0.02, 0.09, length(fwidth(vSwUv))));
      float body = (0.10 + 0.90 * core * core * core) * deep * breathe * (0.55 + 0.9 * cloud + pulse * (0.3 + 0.9 * swActivity));
      float lit = mix(0.42, 1.75, swSky.x);
      swGlow = mix(vec3(0.0, 0.20, 0.34), vec3(0.10, 0.86, 0.92), deep * core) * body * lit
        + vec3(0.75, 1.0, 0.97) * (rim * 1.1 + bubble * 0.8 * (0.4 + deep)) * lit;
      swAlbedo = vec3(0.01, 0.07, 0.10) * (0.4 + 0.6 * deep);
    }
  } else {
    float power = mix(1.0, 6.5, swSky.x) * breathe * (0.6 + 0.8 * core * core);
    swGlow = mix(vec3(1.0, 0.46, 0.14), vec3(1.0, 0.80, 0.52), pow(core, 3.0) * 0.6) * power;
    swAlbedo = vec3(0.30, 0.22, 0.14);
  }
  swR = 0.35;
}

void swSurface(){
  swM = swMetal; swR = swRough; swGlow = vec3(0.0); swBend = vec3(0.0); swAlbedo = swTint;
  if (swKind == 0) swStone();
  else if (swKind == 1) swPicture();
  else if (swKind == 2) swPaving();
  else if (swKind == 3) swMetalShade();
  else if (swKind == 4) swWood();
  else if (swKind == 5) swCloth();
  else if (swKind == 6) swWater();
  else if (swKind == 7) swPlain();
  else swLamp(swKind == 9);
  if (swKind != 6) {
    swN = normalize(swN + swT * swBend.x + swB * swBend.y);
    // slow unevenness across a whole building: no large face stays one tone
    float big = textureLod(swNoise, (swPos.xz + swPos.y * 0.63) * 0.021, 0.0).r;
    if (swKind < 8 && swKind != 3) swAlbedo *= 0.93 + 0.14 * big;
  }
}`;

export const SURFACE_MAIN = /* glsl */`
  swFrame(normal);
  #ifdef USE_COLOR
    // vertex-baked: corners buried in a neighbour are black, so the low end is lifted
    swAO = mix(0.34, 1.0, sqrt(clamp(vColor.r, 0.0, 1.0)));
  #endif
  swSurface();
  diffuseColor.rgb = swAlbedo;
  roughnessFactor = swR;
  metalnessFactor = swM;
  normal = swN;
  totalEmissiveRadiance = swGlow;`;

// Baked occlusion: dims the sky's light more than the sun's and warms what it dims (bounce off pale stone).
export const SURFACE_AO = /* glsl */`
  {
    float open = pow(swAO, 1.1);
#ifdef SW_COAT
    vec3 cavity = mix(vec3(0.50, 0.47, 0.43), vec3(1.0), open);
#else
    vec3 cavity = mix(vec3(0.46, 0.34, 0.23), vec3(1.0), open);
#endif
    reflectedLight.indirectDiffuse *= cavity;
    reflectedLight.indirectSpecular *= mix(vec3(0.3, 0.24, 0.18), vec3(1.0), open);
    reflectedLight.directDiffuse *= mix(1.0, swAO, 0.28);
    // sunlight thrown back up by the pale ground: warm from below, a little on every wall
    float up = inverseTransformDirection(normal, viewMatrix).y;
#ifdef SW_COAT
    vec3 bounce = vec3(swLum(swSunLight)) * cavity * 1.15;
#else
    vec3 bounce = swSunLight * vec3(1.0, 0.86, 0.66) * cavity;
#endif
    reflectedLight.indirectDiffuse += diffuseColor.rgb * (1.0 - metalnessFactor) * bounce * (0.052 * (0.62 - 0.38 * up));
    // metal mirrors the sunlit stone around it, which the sky's map does not hold
    reflectedLight.indirectSpecular += diffuseColor.rgb * metalnessFactor * bounce * (0.085 * (0.72 - 0.28 * up));
    reflectedLight.indirectSpecular *= 1.0 + swMirror * 1.6;
    #ifdef SW_CLOTH
    {
      // the sun behind linen: it lights up, and the weave shows
      vec3 sunView = normalize(mat3(viewMatrix) * swSunDir);
      vec3 eye = normalize(vViewPosition);
      float behind = max(-dot(normal, sunView), 0.0);
      float glare = pow(max(-dot(eye, sunView), 0.0), 4.0);
      vec3 warm = sqrt(max(diffuseColor.rgb, 0.0)) * diffuseColor.rgb;
      totalEmissiveRadiance += (sqrt(max(diffuseColor.rgb, 0.0)) * 0.5 + warm * 0.5) * swSunLight * (behind * (0.16 + 0.22 * glare));
    }
    #endif
  }`;
