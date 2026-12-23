// Fragment shaders of the island's picture pipeline (GLSL ES 3.0 through THREE.ShaderMaterial, glslVersion GLSL3).
export const VERTEX = /* glsl */`
out vec2 vUv;
void main(){ vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

const HEAD = /* glsl */`
precision highp float;
precision highp sampler2D;
in vec2 vUv;
out vec4 outColor;
`;

// uProj = (P00, P11, P08, P09), uDepth = (P10, P14)
const VIEW = /* glsl */`
uniform vec4 uProj;
uniform vec2 uDepth;
float viewDistance(float depth){ return uDepth.y / (depth * 2.0 - 1.0 + uDepth.x); }
vec3 viewAt(vec2 uv, float z){ return vec3((uv * 2.0 - 1.0 + uProj.zw) / uProj.xy * z, -z); }
`;

const LUMA = /* glsl */`
float luma(vec3 c){ return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
`;

// Linear view distance, one full-resolution texel per output texel (no averaging across edges).
export const DEPTH_FRAGMENT = HEAD + VIEW + /* glsl */`
uniform sampler2D uSource;
uniform float uLinear;
void main(){
  ivec2 p = ivec2(gl_FragCoord.xy) * 2;
  float d = texelFetch(uSource, min(p, textureSize(uSource, 0) - 1), 0).r;
  outColor = vec4(uLinear > 0.5 ? d : viewDistance(d), 0.0, 0.0, 1.0);
}`;

// Visibility-bitmask ambient occlusion on two radii from one march: r = contact (1.6 m), g = enclosure (7 m).
// Every sample covers only the arc between its front and an assumed back face, so railings, poles and leaves
// occlude what they cover and no more: no haloes. Each slice keeps 32 cosine-weighted sectors.
export const AO_FRAGMENT = HEAD + VIEW + /* glsl */`
uniform sampler2D uHalf, uQuarter;
uniform vec2 uTexel;
#define PI 3.14159265
vec3 at(vec2 uv){ return viewAt(uv, texture(uHalf, uv).r); }
float bits(uint v){
  v = v - ((v >> 1u) & 0x55555555u);
  v = (v & 0x33333333u) + ((v >> 2u) & 0x33333333u);
  return float((((v + (v >> 4u)) & 0x0F0F0F0Fu) * 0x01010101u) >> 24u);
}
// sectors covered between two horizon angles, given as positions 0..1 in the slice
uint sectors(float lo, float hi, float round_){
  int start = int(lo * 32.0 + round_), end = int(hi * 32.0 + round_);
  if (end <= start) return 0u;
  uint m = end - start >= 32 ? 0xFFFFFFFFu : (1u << uint(end - start)) - 1u;
  return m << uint(start);
}
void main(){
  float z = texture(uHalf, vUv).r;
  if (z > 420.0) { outColor = vec4(1.0); return; }
  vec3 P = viewAt(vUv, z);
  vec3 l = P - at(vUv - vec2(uTexel.x, 0.0)), r = at(vUv + vec2(uTexel.x, 0.0)) - P;
  vec3 b = P - at(vUv - vec2(0.0, uTexel.y)), t = at(vUv + vec2(0.0, uTexel.y)) - P;
  vec3 N = normalize(cross(abs(l.z) < abs(r.z) ? l : r, abs(b.z) < abs(t.z) ? b : t));
  vec3 V = normalize(-P);
  // lift the point by a hair so flat surfaces do not occlude themselves
  P += N * (0.008 + z * 0.0015);
  float pixels = uProj.y * 0.5 / (z * uTexel.y);
  float wide = min(7.0 * pixels, 0.22 / uTexel.y);
  if (wide < 2.0) { outColor = vec4(1.0); return; }
  float nearR = min(1.6, wide / pixels);
  ivec2 p = ivec2(gl_FragCoord.xy) & 3;
  float spin = float((p.x * 4 + p.y * 7) & 15) / 16.0;
  float jitter = float((p.x + p.y * 2) & 3) / 4.0 + 0.125;
  float nearSum = 0.0, wideSum = 0.0, weight = 0.0;
  float thinNear = 0.30 + z * 0.004, thinWide = 2.2;
  for (int s = 0; s < AO_SLICES; s++) {
    float phi = (float(s) + spin) * PI / float(AO_SLICES);
    vec2 dir = vec2(cos(phi), sin(phi));
    vec3 D = vec3(dir, 0.0);
    vec3 T = D - V * dot(D, V);
    vec3 axis = normalize(cross(D, V));
    vec3 Np = N - axis * dot(N, axis);
    float len = length(Np);
    float n = sign(dot(Np, T)) * acos(clamp(dot(Np, V) / max(len, 1e-4), -1.0, 1.0));
    uint coveredNear = 0u, coveredWide = 0u;
    for (int side = 0; side < 2; side++) {
      float way = side == 0 ? -1.0 : 1.0;
      for (int i = 0; i < AO_STEPS; i++) {
        float f = (float(i) + jitter) / float(AO_STEPS);
        float px = max(f * f * wide, float(i) + 1.0);
        vec2 uv = vUv + way * dir * px * uTexel;
        if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) break;
        float sz = px > 20.0 ? texture(uQuarter, uv).r : texture(uHalf, uv).r;
        vec3 d = viewAt(uv, sz) - P;
        float dist = length(d);
        vec3 back = d - V * (dist < nearR ? thinNear : thinWide);
        vec2 h = vec2(dot(d, V) / max(dist, 1e-5), dot(back, V) / max(length(back), 1e-5));
        // angle from the view axis towards this side, then cosine-weighted position in the normal's hemisphere
        h = clamp(way * acos(clamp(h, -1.0, 1.0)) - n, -PI * 0.5, PI * 0.5);
        h = 0.5 + 0.5 * sin(h);
        uint m = sectors(min(h.x, h.y), max(h.x, h.y), jitter);
        if (dist < nearR) coveredNear |= m;
        if (dist < 7.0) coveredWide |= m;
      }
    }
    nearSum += len * (1.0 - bits(coveredNear) / 32.0);
    wideSum += len * (1.0 - bits(coveredWide) / 32.0);
    weight += len;
  }
  float fade = smoothstep(2.0, 5.0, wide) * (1.0 - smoothstep(220.0, 420.0, z));
  vec2 ao = clamp(vec2(nearSum, wideSum) / max(weight, 1e-4), 0.0, 1.0);
  outColor = vec4(mix(vec2(1.0), ao, fade), 0.0, 1.0);
}`;

// Depth-aware blur along uStep over exactly four periods of the sampling pattern (half weights at the ends), following
// the surface's slope so grazing floors average as evenly as walls.
export const BLUR_FRAGMENT = HEAD + /* glsl */`
uniform sampler2D uSource, uGuide;
uniform vec2 uStep;
uniform float uKeep;     // 1: green holds a depth guide and must not be blurred
void main(){
  float z = texture(uGuide, vUv).r;
  float back = z - texture(uGuide, vUv - uStep).r, ahead = texture(uGuide, vUv + uStep).r - z;
  float slope = abs(back) < abs(ahead) ? back : ahead;
  float tolerance = z * 0.012 + 0.03;
  vec4 sum = vec4(0.0);
  float total = 0.0;
  for (int i = -2; i <= 2; i++) {
    vec2 uv = vUv + uStep * float(i);
    float off = abs(texture(uGuide, uv).r - z - slope * float(i));
    float w = (i == -2 || i == 2 ? 0.5 : 1.0) * clamp(2.0 - off / tolerance, 0.001, 1.0);
    sum += texture(uSource, uv) * w;
    total += w;
  }
  outColor = sum / total;
  if (uKeep > 0.5) outColor.g = texture(uSource, vUv).g;
}`;

// Light shafts: march the air from the eye through the sun's cascades. r = lit metres of haze, g = view depth,
// b = the metres that would be lit with nothing in the way.
export const SHAFT_FRAGMENT = HEAD + VIEW + /* glsl */`
uniform sampler2D uHalf, uShadow, uNoise;
uniform mat4 uShadowMatrix[CASCADES];
uniform mat4 uWorld;
uniform float uHazeHeight, uSigma;
void main(){
  float z = texture(uHalf, vUv).r;
  vec3 view = viewAt(vUv, z);
  float far = min(length(view), 320.0);
  vec3 eye = uWorld[3].xyz;
  vec3 dir = normalize(mat3(uWorld) * view);
  float jitter = texelFetch(uNoise, ivec2(gl_FragCoord.xy) & 31, 0).r;
  float sum = 0.0, open = 0.0, travelled = 0.0;
  for (int i = 0; i < SHAFT_STEPS; i++) {
    // denser steps near the eye, where the shafts have their edges
    float next = (float(i) + 1.0) / float(SHAFT_STEPS);
    next = far * mix(next, next * next, 0.6);
    float t = mix(travelled, next, jitter), span = next - travelled;
    travelled = next;
    vec3 p = eye + dir * t;
    float lit = 1.0;
    for (int c = 0; c < CASCADES; c++) {
      vec3 s = (uShadowMatrix[c] * vec4(p, 1.0)).xyz;
      float x = s.x * float(CASCADES) - float(c);
      if (x > 0.01 && x < 0.99 && s.y > 0.01 && s.y < 0.99) {
        lit = step(s.z - 0.0004, textureLod(uShadow, s.xy, 0.0).r);
        break;
      }
    }
    // the first metres in front of the eye carry no veil
    float air = exp(-max(p.y, 0.0) / uHazeHeight) * exp(-t * uSigma) * span * smoothstep(1.5, 12.0, t);
    sum += lit * air;
    open += air;
  }
  outColor = vec4(sum, z, open, 1.0);
}`;

// Cheap shafts: smear the visible sky towards the sun on screen.
export const RADIAL_FRAGMENT = HEAD + /* glsl */`
uniform sampler2D uHalf, uNoise;
uniform vec2 uSunUv;
uniform float uAspect;
void main(){
  vec2 uv = vUv, delta = (uSunUv - vUv) / 24.0;
  float sum = 0.0, weight = 1.0, total = 0.0;
  uv += delta * texelFetch(uNoise, ivec2(gl_FragCoord.xy) & 31, 0).r;
  for (int i = 0; i < 24; i++) {
    vec2 q = (uv - uSunUv) * vec2(uAspect, 1.0);
    float sky = (uv.x > 0.0 && uv.x < 1.0 && uv.y > 0.0 && uv.y < 1.0) ? step(3000.0, texture(uHalf, uv).r) : 1.0;
    sum += sky * exp(-dot(q, q) * 7.0) * weight;
    total += weight;
    weight *= 0.95;
    uv += delta;
  }
  outColor = vec4(sum / total, texture(uHalf, vUv).r, 0.0, 1.0);
}`;

// HDR composite: occlusion, air, shafts, water over the eye.
export const COMPOSITE_FRAGMENT = HEAD + VIEW + LUMA + /* glsl */`
uniform sampler2D uColor, uDepthFull, uAo, uAoDepth, uShaft, uHorizon;
uniform mat4 uWorld;
uniform vec3 uSunDir, uSunLight, uHaze, uSunHaze, uWater;
uniform vec4 uFog;       // density, height, strength, horizon texture present
uniform vec4 uMist;      // morning mist: density, layer height, clear distance, drift
uniform vec4 uAmount;    // ao, shaft (per lit metre or screen), shaft mode, underwater
uniform float uExposure, uTime, uDebug;

// four half-resolution texels, weighted by how well their depth matches this pixel
vec4 upsample(sampler2D map, sampler2D guide, float z, bool guideInGreen){
  vec2 size = vec2(textureSize(map, 0)), st = vUv * size - 0.5, f = fract(st);
  ivec2 base = ivec2(floor(st));
  vec4 sum = vec4(0.0);
  float total = 0.0;
  for (int y = 0; y < 2; y++) for (int x = 0; x < 2; x++) {
    ivec2 t = clamp(base + ivec2(x, y), ivec2(0), ivec2(size) - 1);
    float gz = guideInGreen ? texelFetch(map, t, 0).g : texelFetch(guide, t, 0).r;
    float w = (x == 0 ? 1.0 - f.x : f.x) * (y == 0 ? 1.0 - f.y : f.y);
    w = (w + 0.02) / (1e-4 + abs(gz - z) / z);
    sum += texelFetch(map, t, 0) * w;
    total += w;
  }
  return sum / total;
}

vec3 horizonAir(vec3 dir){
  if (uFog.w < 0.5) return uHaze;
  vec3 d = normalize(vec3(dir.x, clamp(dir.y * 0.5, 0.012, 0.25), dir.z));
  return textureLod(uHorizon, vec2(atan(d.x, -d.z + 1e-7) * 0.15915494 + 0.5, asin(d.y) * 0.31830989 + 0.5), 0.0).rgb;
}

float mistNoise(vec2 p){
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  vec4 h = fract(sin(vec4(0.0, 1.0, 57.0, 58.0) + dot(i, vec2(1.0, 57.0))) * 43758.5453);
  return mix(mix(h.x, h.y, f.x), mix(h.z, h.w, f.x), f.y);
}

void main(){
  vec2 uv = vUv;
  float under = uAmount.w;
  if (under > 0.0) uv += vec2(sin(uv.y * 34.0 + uTime * 1.7), cos(uv.x * 27.0 + uTime * 1.3)) * 0.0035 * under;
  vec3 color = texture(uColor, uv).rgb;
  if (any(isnan(color)) || any(isinf(color))) color = vec3(0.0);
  color = clamp(color, 0.0, 6.0e4);
  float depth = texture(uDepthFull, uv).r;
  bool sky = depth > 0.9999999;
  float z = sky ? 4000.0 : viewDistance(depth);
  vec3 view = viewAt(uv, z);
  float dist = length(view);
  vec3 dir = normalize(mat3(uWorld) * view);

#ifdef USE_AO
  if (!sky && uAmount.x > 0.0) {
    vec2 ao = upsample(uAo, uAoDepth, z, false).rg;
    float a = pow(ao.r, 1.5) * mix(1.0, ao.g, 0.75);
    // brightly sunlit surfaces owe little to the ambient term
    float lit = smoothstep(0.55, 2.0, luma(color) * uExposure);
    float k = uAmount.x * mix(1.0, 0.42, lit);
    // a thicket reads as one deep hole here, yet its leaves pass light on to each other
    k *= 1.0 - 0.45 * smoothstep(0.12, 0.45, (color.g - max(color.r, color.b)) / (color.g + 1e-4));
    // multi-bounce: occluded corners keep the colour of the surface instead of going grey
    vec3 albedo = clamp(color / (max(max(color.r, color.g), color.b) + 1e-3) * 0.55, 0.0, 0.9);
    vec3 m = max(vec3(a), ((a * (2.0404 * albedo - 0.3324) + (-4.7951 * albedo + 0.6417)) * a + (2.7552 * albedo + 0.6903)) * a);
    color *= mix(vec3(1.0), m, k);
    if (uDebug == 1.0) { outColor = vec4(vec3(a), 1.0); return; }
  } else if (uDebug == 1.0) { outColor = vec4(1.0); return; }
#endif

  float mu = dot(dir, uSunDir);
  if (!sky && uFog.z > 0.0 && under < 1.0) {
    vec3 eye = uWorld[3].xyz;
    // nothing within 220 m, barely anything at 300; far islands and the massif sink into the sky's own colour
    float past = max(dist - 220.0, 0.0), far = past * past / (past + 260.0) + max(dist - 900.0, 0.0) * 0.9;
    float k = (dir.y * dist) / uFog.y;
    k = abs(k) < 1e-3 ? 1e-3 : clamp(k, -20.0, 40.0);
    float tau = uFog.x * far * (exp(-max(eye.y, 0.0) / uFog.y) * (1.0 - exp(-k)) / k * 0.55 + 0.2) * uFog.z;
    float through = exp(-tau);
    vec3 air = horizonAir(dir) * 0.82;
    air = mix(air, uSunHaze, pow(max(mu, 0.0), 10.0) * 0.45);
    color = color * through + air * (1.0 - through);
  }

  if (uMist.x > 0.0 && under < 1.0) {
    // a shallow layer lying on the bay and between the terraces; whatever stands above it stays in the sun
    vec3 eye = uWorld[3].xyz;
    float len = sky ? 900.0 : min(dist, 900.0);
    float k = (dir.y * len) / uMist.y;
    k = abs(k) < 1e-3 ? 1e-3 : clamp(k, -12.0, 40.0);
    float layer = exp(-max(eye.y, 0.0) / uMist.y) * (1.0 - exp(-k)) / k;
    // banks are read at three heights of the layer, so that they shift against each other like volumes
    float bank = 0.0;
    for (int i = 0; i < 3; i++) {
      float level = uMist.y * (1.15 - 0.45 * float(i));
      // far banks fade to their mean (one read distance would draw them as upright stripes)
      float reach = dir.y < 0.0 ? (eye.y - level) / max(-dir.y, 1e-4) : 1e5;
      vec2 q = (eye + dir * clamp(reach, 0.0, min(len, 480.0))).xz * 0.017 + vec2(uMist.w * 0.012 + float(i) * 3.7, uMist.w * 0.005);
      float near = mistNoise(q) * 0.6 + mistNoise(q * 2.7 - uMist.w * 0.009) * 0.28 + mistNoise(q * 7.3) * 0.12;
      bank += mix(near, 0.5, smoothstep(200.0, 440.0, reach));
    }
    float tau = uMist.x * max(len - uMist.z, 0.0) * layer * (0.06 + 2.2 * smoothstep(0.43, 0.63, bank / 3.0));
    float amount = (1.0 - exp(-tau)) * 0.9;
    vec3 white = horizonAir(dir) * 0.62 + uHaze * 0.3 + uSunLight * (0.035 + 0.075 * pow(max(mu, 0.0), 5.0));
    color = mix(color, white, amount);
  }

#ifdef USE_SHAFTS
  if (uAmount.y > 0.0) {
    vec4 beam = upsample(uShaft, uShaft, z, true);
    // part of the evenly lit air is taken back, so shafts show as light and shadow instead of as a veil
    float s = uAmount.z > 0.5 ? beam.r : max(beam.r - beam.b * 0.72, 0.0);
    if (uDebug == 2.0) { outColor = vec4(vec3(s * (uAmount.z > 0.5 ? 1.0 : 0.006)), 1.0); return; }
    if (uAmount.z > 0.5) color += uSunLight * s * uAmount.y * pow(max(mu, 0.0), 3.0);
    else {
      float g = 0.68, phase = (1.0 - g * g) / (12.566 * pow(1.0 + g * g - 2.0 * g * mu, 1.5));
      // thinner towards the sun, so the silhouettes in front of it stay readable inside the glow
      phase *= 1.0 - 0.4 * smoothstep(0.6, 0.93, mu);
      color += uSunLight * s * phase * uAmount.y * (sky ? 0.3 : 1.0);
    }
  }
#endif

  if (under > 0.0) {
    float through = exp(-dist * 0.055);
    vec3 wet = color * vec3(0.55, 0.92, 0.95) * mix(vec3(1.0), vec3(0.35, 0.85, 0.95), 1.0 - through);
    color = mix(color, mix(uWater * (0.7 + 0.6 * max(dir.y, 0.0)), wet, through), under);
  }
  outColor = vec4(color, 1.0);
}`;

export const DOWN_FRAGMENT = HEAD + LUMA + /* glsl */`
uniform sampler2D uSource;
uniform vec2 uTexel;
vec3 tap(float x, float y){ return texture(uSource, vUv + vec2(x, y) * uTexel).rgb; }
vec3 weigh(vec3 c){
#ifdef KARIS
  return c / (1.0 + luma(c) * 0.25);
#else
  return c;
#endif
}
float karis(vec3 c){
#ifdef KARIS
  return 1.0 / (1.0 + luma(c) * 0.25);
#else
  return 1.0;
#endif
}
void main(){
  vec3 a = tap(-2.0, 2.0), b = tap(0.0, 2.0), c = tap(2.0, 2.0), d = tap(-2.0, 0.0), e = tap(0.0, 0.0), f = tap(2.0, 0.0);
  vec3 g = tap(-2.0, -2.0), h = tap(0.0, -2.0), i = tap(2.0, -2.0);
  vec3 j = tap(-1.0, 1.0), k = tap(1.0, 1.0), l = tap(-1.0, -1.0), m = tap(1.0, -1.0);
  vec3 boxes[5];
  boxes[0] = (j + k + l + m) * 0.25;
  boxes[1] = (a + b + d + e) * 0.25;
  boxes[2] = (b + c + e + f) * 0.25;
  boxes[3] = (d + e + g + h) * 0.25;
  boxes[4] = (e + f + h + i) * 0.25;
  vec3 sum = vec3(0.0);
  float total = 0.0;
  for (int n = 0; n < 5; n++) {
    float w = (n == 0 ? 0.5 : 0.125);
    sum += boxes[n] * w * karis(boxes[n]);
    total += w * karis(boxes[n]);
  }
  outColor = vec4(sum / total, 1.0);
}`;

export const UP_FRAGMENT = HEAD + /* glsl */`
uniform sampler2D uSource, uBase;
uniform vec2 uTexel;
void main(){
  vec3 sum = texture(uSource, vUv).rgb * 4.0;
  sum += (texture(uSource, vUv + vec2(uTexel.x, 0.0)).rgb + texture(uSource, vUv - vec2(uTexel.x, 0.0)).rgb
        + texture(uSource, vUv + vec2(0.0, uTexel.y)).rgb + texture(uSource, vUv - vec2(0.0, uTexel.y)).rgb) * 2.0;
  sum += texture(uSource, vUv + uTexel).rgb + texture(uSource, vUv - uTexel).rgb
       + texture(uSource, vUv + vec2(uTexel.x, -uTexel.y)).rgb + texture(uSource, vUv + vec2(-uTexel.x, uTexel.y)).rgb;
  outColor = vec4(texture(uBase, vUv).rgb + sum / 16.0, 1.0);
}`;

// Exposure, bloom, filmic curve, grade; writes display values with their luma in alpha.
export const GRADE_FRAGMENT = HEAD + LUMA + /* glsl */`
uniform sampler2D uSource, uBloom;
uniform vec4 uGrade;     // warmth, contrast, saturation, exposure
uniform vec4 uLens;      // bloom, vignette, streak, aspect
uniform vec3 uFade;
uniform float uFadeAmount, uLetterbox, uDebug, uNight;
// A filmic shoulder on the brightest channel keeps hue: turquoise, magenta and gold stay what they are;
// only the very top drifts to white, as film does.
float shoulder(float x){
  const float knee = 0.56;
  return x < knee ? x : knee + (1.0 - knee) * (x - knee) / (x - knee + (1.0 - knee));
}
vec3 filmic(vec3 c){
  float peak = max(max(c.r, c.g), max(c.b, 1e-5));
  float mapped = shoulder(peak);
  vec3 o = mix(c * (mapped / peak), vec3(shoulder(c.r), shoulder(c.g), shoulder(c.b)), 0.42);
  // bright saturated light drifts towards white, so it reads as glowing and keeps its modelling
  return mix(o, vec3(mapped), smoothstep(0.85, 7.0, peak) * 0.6);
}
vec3 encode(vec3 c){ return mix(c * 12.92, 1.055 * pow(max(c, 0.0), vec3(0.4166667)) - 0.055, step(0.0031308, c)); }
void main(){
  vec3 color = texture(uSource, vUv).rgb;
  // the chain sums its levels: scaled so that every tier glows alike
  vec3 bloom = texture(uBloom, vUv).rgb * BLOOM_SCALE;
  color = mix(color, bloom, uLens.x);
  if (uLens.z > 0.0) {
    vec3 streak = vec3(0.0);
    for (int i = 1; i <= 6; i++) {
      float o = float(i) * 0.012, w = 1.0 - float(i) / 7.0;
      streak += (max(texture(uBloom, vUv + vec2(o, 0.0)).rgb - 1.2, 0.0) + max(texture(uBloom, vUv - vec2(o, 0.0)).rgb - 1.2, 0.0)) * w;
    }
    color += luma(streak) * vec3(0.35, 0.62, 1.0) * uLens.z * 0.15;
  }
  if (uDebug > 0.0) { outColor = vec4(encode(texture(uSource, vUv).rgb), 1.0); return; }
  float warmth = uGrade.x;
  // the camera's white balance: a golden sun keeps its warmth, while limestone stays white and shade turns blue
  float golden = max(warmth - 0.10, 0.0);
  color *= uGrade.w * vec3(1.0 - golden * 0.34, 1.0 + golden * 0.22, 1.0 + golden * 0.55);
  // moonlight reads blue to the eye, lamps keep their warmth
  color *= mix(vec3(1.0), vec3(0.90, 0.97, 1.12), uNight * (1.0 - smoothstep(0.15, 0.8, luma(color))));
  // the eye opens up in the shade: a wide blur of the picture says how dark the surroundings are, and the whole
  // neighbourhood is lifted together, so its own contrast stays
  float around = luma(bloom) * uGrade.w;
  color *= mix(clamp(pow(0.16 / max(around, 0.008), 0.35), 1.0, 1.6), 1.0, uNight * 0.75);
  // toe: deep values get their weight back without crushing
  float l = luma(color);
  color *= mix((l + 0.009) / (l + 0.016), 1.0, max(uNight, smoothstep(0.02, 0.25, l)));
  // contrast about middle grey on a log scale, leaving the highlights to the shoulder
  l = luma(color);
  float shaped = 0.18 * pow(max(l, 0.0) / 0.18, 1.0 + (uGrade.y - 1.0) * 2.0 * (1.0 - uNight));
  color *= mix(shaped, l, smoothstep(0.25, 0.8, l)) / max(l, 1e-5);
  color = filmic(color);
  // saturation raises dull colours and leaves full ones their texture
  l = luma(color);
  float chroma = 1.0 - min(color.r, min(color.g, color.b)) / max(max(color.r, max(color.g, color.b)), 1e-5);
  color = max(mix(vec3(l), color, 1.0 + (uGrade.z - 1.0) * 1.4 * (1.0 - chroma * chroma)), 0.0);
  vec3 display = encode(clamp(color, 0.0, 1.0));
  // a soft S about middle grey
  display = mix(display, display * display * (3.0 - 2.0 * display), 0.20 * (uGrade.y - 1.0) / 0.06 * (1.0 - 0.6 * uNight));
  // split tone: cool shadows, a touch of honey in the lights
  float y = luma(display);
  display += vec3(-0.006, 0.000, 0.010) * (1.0 - smoothstep(0.0, 0.5, y)) * (0.2 + 2.0 * warmth);
  display += vec3(0.020, 0.006, -0.014) * smoothstep(0.45, 1.0, y) * (1.0 - smoothstep(0.92, 1.0, y)) * warmth * 2.0;
  vec2 d = vUv - 0.5;
  display *= 1.0 - uLens.y * smoothstep(0.12, 0.62, dot(d, d));
  float bar = uLetterbox * clamp((1.0 - uLens.w / 2.39) * 0.5, 0.0, 0.12);
  if (bar > 0.0) display *= smoothstep(bar, bar + 0.002, vUv.y) * smoothstep(bar, bar + 0.002, 1.0 - vUv.y);
  display = mix(clamp(display, 0.0, 1.0), uFade, uFadeAmount);
#ifdef DIRECT
  vec2 n = fract(sin(vec2(dot(gl_FragCoord.xy, vec2(12.9898, 78.233)), dot(gl_FragCoord.xy, vec2(39.346, 11.135)))) * 43758.5453);
  // straight to the canvas: alpha must stay 1, or the page shows through
  outColor = vec4(display + (n.x + n.y - 1.0) / 255.0, 1.0);
#else
  outColor = vec4(display, luma(display));
#endif
}`;

// FXAA on the strong edges multisampling misses (alpha-tested leaves, speculars), contrast-adaptive sharpening
// everywhere else, then grain and triangular dither.
export const FINAL_FRAGMENT = HEAD + /* glsl */`
uniform sampler2D uSource;
uniform vec2 uTexel;
uniform vec4 uFinal;     // sharpen, grain, aberration, fxaa
uniform float uTime;
float hash(vec2 p){ vec3 q = fract(p.xyx * vec3(0.1031, 0.1030, 0.0973)); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
void main(){
  vec4 m = texture(uSource, vUv);
  vec4 n = texture(uSource, vUv + vec2(0.0, uTexel.y)), s = texture(uSource, vUv - vec2(0.0, uTexel.y));
  vec4 e = texture(uSource, vUv + vec2(uTexel.x, 0.0)), w = texture(uSource, vUv - vec2(uTexel.x, 0.0));
  float hi = max(m.a, max(max(n.a, s.a), max(e.a, w.a))), lo = min(m.a, min(min(n.a, s.a), min(e.a, w.a)));
  vec3 color = m.rgb;
  if (uFinal.w > 0.5 && hi - lo > max(0.11, hi * 0.20)) {
    float nw = texture(uSource, vUv + vec2(-0.5, 0.5) * uTexel).a, ne = texture(uSource, vUv + vec2(0.5, 0.5) * uTexel).a;
    float sw = texture(uSource, vUv + vec2(-0.5, -0.5) * uTexel).a, se = texture(uSource, vUv + vec2(0.5, -0.5) * uTexel).a;
    vec2 dir = vec2((sw + se) - (nw + ne), (nw + sw) - (ne + se));
    float scale = 1.0 / (min(abs(dir.x), abs(dir.y)) + max((nw + ne + sw + se) * 0.03, 0.0078));
    dir = clamp(dir * scale, -6.0, 6.0) * uTexel;
    vec3 a = 0.5 * (texture(uSource, vUv - dir / 6.0).rgb + texture(uSource, vUv + dir / 6.0).rgb);
    vec3 b = a * 0.5 + 0.25 * (texture(uSource, vUv - dir * 0.5).rgb + texture(uSource, vUv + dir * 0.5).rgb);
    float lb = dot(b, vec3(0.2126, 0.7152, 0.0722));
    color = lb < lo || lb > hi ? a : b;
  } else if (uFinal.x > 0.0) {
    vec3 mn = min(m.rgb, min(min(n.rgb, s.rgb), min(e.rgb, w.rgb))), mx = max(m.rgb, max(max(n.rgb, s.rgb), max(e.rgb, w.rgb)));
    vec3 amount = sqrt(clamp(min(mn, 1.0 - mx) / max(mx, 1e-4), 0.0, 1.0)) * (-uFinal.x * 0.2);
    color = clamp((m.rgb + (n.rgb + s.rgb + e.rgb + w.rgb) * amount) / (1.0 + 4.0 * amount), 0.0, 1.0);
  }
  if (uFinal.z > 0.0) {
    vec2 off = (vUv - 0.5) * dot(vUv - 0.5, vUv - 0.5) * uFinal.z * 4.0;
    color.r += texture(uSource, vUv + off).r - m.r;
    color.b += texture(uSource, vUv - off).b - m.b;
  }
  vec2 p = gl_FragCoord.xy;
  color += (hash(p + fract(uTime) * 61.0) - 0.5) * uFinal.y * (1.0 - 0.5 * m.a);
  color += (hash(p) + hash(p + 19.19) - 1.0) / 255.0;
  outColor = vec4(color, 1.0);
}`;
