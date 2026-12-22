// GLSL of the sky. SKY_GLSL is the public part: any shader can include it to ask what the sky looks like in a
// direction (linear HDR, no sun disc). The rest is the dome, the stars and the light maps.
// sysworld-sky-paint-shaders.js builds the noise volumes, the cloud shapes and the panorama.
// The panorama holds no colours but four factors, so the phase colours apply at once and everywhere:
// r = sunlit cloud energy, g = skylit cloud energy, b = cover lost into distant air, a = cover.
export const PANO_FLOOR = -4 * Math.PI / 180;

export const CLEAR_GLSL = /* glsl */`
uniform vec3 uSkyZenith, uSkyMid, uSkyHorizon, uSkyAway, uSkyGlow, uSkySun;
uniform float uSkyWarm;
vec3 swClearSky(vec3 d){
  float y = max(d.y, 0.0), mu = max(dot(d, uSkySun), 0.0);
  vec2 flatDir = d.xz / max(length(d.xz), 1e-4), flatSun = uSkySun.xz / max(length(uSkySun.xz), 1e-4);
  float toward = dot(flatDir, flatSun) * 0.5 + 0.5;
  float t2 = toward * toward;
  vec3 low = mix(uSkyAway, uSkyHorizon, t2);
  vec3 col = mix(uSkyZenith, uSkyMid, exp(-y * 4.2));
  col = mix(col, low, exp(-y * mix(15.0, 9.5, t2)));
  // an evening sun paints the air around it: blue plus orange light would only turn mauve
  float m12 = mu * mu * mu; m12 *= m12; m12 *= m12;
  col = mix(col, uSkyHorizon * 1.25, m12 * 0.78 * uSkyWarm * exp(-y * 2.2));
  // forward scattering: a wide warm wash, a bright aureole and a hot core around the sun
  float m2 = mu * mu, m4 = m2 * m2, m8 = m4 * m4;
  col += uSkyGlow * (m4 * m2 * 0.085 * (1.0 - 0.7 * uSkyWarm) + pow(mu, 48.0) * 0.22 + pow(mu, 600.0) * 0.9);
  col += uSkyGlow * (m8 * 0.10 + t2 * t2 * t2 * 0.08) * exp(-y * 9.0);
  return mix(col, low * 0.82, smoothstep(0.0, 0.12, -d.y));
}`;

const COMPOSE_GLSL = /* glsl */`
uniform vec3 uSkyLit, uSkyShade, uSkyRim, uSkyLining;
uniform float uSkyNight, uSkyOvercast;
uniform vec2 uSkyShift;
float c_lum(vec3 c){ return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
float swDeckNoise(vec2 p){
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  vec4 h = fract(sin(vec4(0.0, 1.0, 57.0, 58.0) + dot(i, vec2(1.0, 57.0))) * 43758.5453);
  return mix(mix(h.x, h.y, f.x), mix(h.z, h.w, f.x), f.y);
}
float swDeck(vec2 p){
  float sum = 0.0, amp = 0.5;
  for (int i = 0; i < 4; i++) { sum += amp * swDeckNoise(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p; amp *= 0.52; }
  return sum;
}
// a layered rain deck: heavy bellies, torn lighter gaps, a bright band low over the sea
vec3 swOvercast(vec3 d, vec3 col){
  float y = max(d.y, 0.0);
  vec2 p = d.xz / (y + 0.11);
  vec2 torn = vec2(swDeck(p * 2.6 + 3.1), swDeck(p * 2.6 + 9.7)) * 0.55;
  float low = swDeck(p * 1.25 + torn + uSkyShift.x * 9.0), high = swDeck(p * 0.5 + torn * 0.5 + 7.3 - uSkyShift.x * 4.0);
  float heavy = smoothstep(0.34, 0.60, low), gap = smoothstep(0.46, 0.68, high);
  vec3 base = mix(uSkyHorizon, uSkyZenith, smoothstep(0.0, 0.7, y));
  vec3 deck = base * mix(1.30, 0.34, heavy) + uSkyShade * mix(0.42, 0.20, heavy) + uSkyLit * (0.34 * gap * (1.0 - heavy) + 0.015);
  float m = max(dot(d, uSkySun), 0.0);
  deck += uSkyGlow * pow(m, 5.0) * 0.55 * (1.0 - 0.7 * heavy);
  // curtains of rain hang between the deck and the sea
  float curtain = swDeck(vec2(atan(d.x, -d.z) * 9.0 + uSkyShift.x * 20.0, y * 5.0));
  deck = mix(uSkyHorizon * mix(1.15, 0.72, smoothstep(0.35, 0.65, curtain)) + uSkyGlow * pow(m, 3.0) * 0.4, deck, smoothstep(0.004, 0.085, y));
  return mix(col, mix(deck, deck * (0.7 + 0.6 * min(c_lum(col), 1.0)), 0.25), uSkyOvercast);
}
// beyond: cloud cover a little further towards the moon, for its silver line
vec3 swComposeSky(vec3 d, vec4 c, float beyond){
  float mu = max(dot(d, uSkySun), 0.0), m2 = mu * mu, m8 = m2 * m2; m8 *= m8;
  // low clouds are seen through more air: their lit sides redden, their shade takes the colour of the horizon
  float low = exp(-max(d.y, 0.0) * 9.0);
  vec3 lit = uSkyLit * mix(vec3(1.0), mix(vec3(1.0), uSkyHorizon / max(max(uSkyHorizon.r, uSkyHorizon.g), max(uSkyHorizon.b, 1e-4)), 0.55), low);
  lit += uSkyRim * (m8 * 0.55 + m2 * m2 * 0.12);
  vec3 air = swClearSky(d);
  float edge = c.a * max(0.0, 1.0 - c.a);
  vec3 col = air * max(0.0, 1.0 - c.a + c.b) + lit * c.r + uSkyShade * c.g + uSkyRim * (edge * (0.03 + 2.6 * m2 * m2 * m2) * (1.0 - 0.8 * low * low) + c.r * m2 * m2 * 0.35);
  if (uSkyNight > 0.0) {
    // by night a cloud hides the sky more than it shines
    float body = clamp(c.r / max(c.a, 0.05), 0.0, 1.0);
    vec3 dark = air * 0.50 + uSkyShade * 0.45 + uSkyLit * body * body * 0.13;
    vec3 night = air * max(0.0, 1.0 - c.a + c.b) + dark * max(0.0, c.a - c.b);
    float line = max(0.0, c.a - beyond) * max(0.0, 1.0 - c.b / max(c.a, 0.05)) * smoothstep(0.25, 0.8, c.a);
    night += uSkyLining * line * (0.30 + 1.5 * m2 * m2);
    col = mix(col, night, uSkyNight);
  }
  if (uSkyOvercast > 0.0) col = swOvercast(d, col);
  return col;
}`;

export const SKY_GLSL = /* glsl */`
uniform sampler2D uSkyPanoA, uSkyPanoB;
uniform float uSkyBlend;
${CLEAR_GLSL}
${COMPOSE_GLSL}
vec2 swPanoUv(vec3 d){
  float el = asin(clamp(d.y, -1.0, 1.0));
  float t = clamp((el - (${PANO_FLOOR.toFixed(6)})) / (1.5707963 - (${PANO_FLOOR.toFixed(6)})), 0.0, 1.0);
  return vec2(atan(d.x, -d.z + 1e-7) * 0.15915494 + 0.5, sqrt(t));
}
vec4 swCloudCover(vec3 d){
  vec2 uv = swPanoUv(d);
  vec4 a = textureLod(uSkyPanoA, vec2(uv.x - uSkyShift.x, uv.y), 0.0);
  if (uSkyBlend > 0.0) a = mix(a, textureLod(uSkyPanoB, vec2(uv.x - uSkyShift.y, uv.y), 0.0), uSkyBlend);
  return a;
}
float swBeyond(vec3 d, float own){
  if (uSkyNight <= 0.0 || own <= 0.0) return own;
  vec3 towards = uSkySun - d * dot(d, uSkySun);
  return swCloudCover(normalize(d + towards * (0.0030 / max(length(towards), 1e-3)))).a;
}
vec3 skyRadiance(vec3 dir){
  vec3 d = normalize(dir);
  vec4 c = swCloudCover(d);
  return swComposeSky(d, c, swBeyond(d, c.a));
}
// The sky in a rough mirror: clouds averaged over three directions (weights .4 .3 .3), light and air worked out once.
vec3 skyRadianceCone(vec3 dir, vec3 up, vec3 low){
  vec3 d = normalize(dir * 0.4 + up * 0.3 + low * 0.3);
  vec4 c = swCloudCover(dir) * 0.4 + swCloudCover(up) * 0.3 + swCloudCover(low) * 0.3;
  return swComposeSky(d, c, swBeyond(d, c.a));
}`;

// ---- the dome, at screen resolution ---------------------------------------------
export const DOME_VERTEX = /* glsl */`
varying vec3 vRay;
void main(){
  vec3 view = vec3((position.x + projectionMatrix[2][0]) / projectionMatrix[0][0], (position.y + projectionMatrix[2][1]) / projectionMatrix[1][1], -1.0);
  vRay = transpose(mat3(viewMatrix)) * view;
  gl_Position = vec4(position.xy, 1.0, 1.0);
}`;

export const DOME_FRAGMENT = /* glsl */`
precision highp sampler3D;
varying vec3 vRay;
uniform sampler3D uNoise, uDetail;
uniform vec3 uSkyDisc;
uniform float uSkyMoon, uSkyStars, uSkyTime;
uniform vec2 uSkyTexel;
${SKY_GLSL}

// Catmull-Rom in five bilinear taps: sharper than bilinear without ringing to speak of.
vec4 sharpPano(sampler2D map, vec2 uv){
  vec2 size = 1.0 / uSkyTexel, p = uv * size, c = floor(p - 0.5) + 0.5, f = p - c;
  vec2 w0 = f * (-0.5 + f * (1.0 - 0.5 * f)), w1 = 1.0 + f * f * (-2.5 + 1.5 * f);
  vec2 w2 = f * (0.5 + f * (2.0 - 1.5 * f)), w3 = f * f * (-0.5 + 0.5 * f);
  vec2 w12 = w1 + w2, t0 = (c - 1.0) * uSkyTexel, t3 = (c + 2.0) * uSkyTexel, t12 = (c + w2 / w12) * uSkyTexel;
  vec4 s = textureLod(map, vec2(t12.x, t0.y), 0.0) * (w12.x * w0.y) + textureLod(map, vec2(t0.x, t12.y), 0.0) * (w0.x * w12.y)
    + textureLod(map, t12, 0.0) * (w12.x * w12.y) + textureLod(map, vec2(t3.x, t12.y), 0.0) * (w3.x * w12.y)
    + textureLod(map, vec2(t12.x, t3.y), 0.0) * (w12.x * w3.y);
  return max(s / (w12.x * w0.y + w0.x * w12.y + w12.x * w12.y + w3.x * w12.y + w12.x * w3.y), 0.0);
}

void main(){
  vec3 d = normalize(vRay);
  vec2 uv = swPanoUv(d);
  // a whisper of noise in the lookup frays the edges below the panorama's resolution
  vec3 wob = textureLod(uDetail, d * 23.0, 0.0).rgb + textureLod(uDetail, d * 61.0 + 0.37, 0.0).gbr * 0.5 - 0.75;
  uv += wob.xy * uSkyTexel * vec2(1.1, 0.9);
  vec4 c = sharpPano(uSkyPanoA, vec2(uv.x - uSkyShift.x, uv.y));
  if (uSkyBlend > 0.0) c = mix(c, sharpPano(uSkyPanoB, vec2(uv.x - uSkyShift.y, uv.y)), uSkyBlend);
  c.a = min(c.a, 1.0);
  vec3 col = swComposeSky(d, c, swBeyond(d, c.a));
  float clear = max(0.0, 1.0 - c.a) * (1.0 - uSkyOvercast);
  clear *= clear;

  float mu = dot(d, uSkySun);
  if (mu > 0.9985) {
    vec3 right = normalize(cross(uSkySun, vec3(0.0, 1.0, 0.0))), up = cross(right, uSkySun);
    vec2 p = vec2(dot(d, right), dot(d, up));
    float radius = mix(0.0105, 0.0175, uSkyMoon), r = length(p) / radius, px = fwidth(r);
    float disc = 1.0 - smoothstep(1.0 - px, 1.0 + px, r);
    if (disc > 0.0) {
      vec3 face = uSkyDisc * (1.0 - 0.32 * r * r);
      if (uSkyMoon > 0.0) {
        vec3 n = vec3(p / radius, sqrt(max(0.0, 1.0 - r * r)));
        float maria = smoothstep(0.46, 0.66, textureLod(uNoise, n * 0.55 + 0.21, 0.0).r);
        float grain = textureLod(uNoise, n * 1.7, 0.0).b;
        float limb = 0.86 + 0.14 * n.z;
        float shadow = smoothstep(-0.25, 0.20, dot(n, normalize(vec3(0.55, 0.25, 0.80))));
        vec3 moon = uSkyDisc * (1.0 - 0.45 * maria * uSkyMoon) * (0.82 + 0.34 * grain) * limb * (0.10 + 0.90 * shadow);
        face = mix(face, moon, uSkyMoon);
      }
      col = mix(col, col * 0.2 + face, disc * clear);
    }
  }
  if (uSkyStars > 0.25 && d.y > 0.0) {
    vec3 axis = vec3(0.754, 0.571, 0.323);
    float band = dot(d, axis), glow = exp(-band * band * 22.0);
    if (glow > 0.01) {
      vec4 n = textureLod(uNoise, d * 1.9, 0.0), m = textureLod(uNoise, d * 5.3 + 0.3, 0.0), k = textureLod(uNoise, d * 13.0 + 0.7, 0.0);
      float cloudy = smoothstep(0.32, 0.80, n.r * 0.55 + m.r * 0.30 + k.g * 0.15);
      // dark dust lanes wander along the middle
      float lane = band + (n.r - 0.5) * 0.22 + (m.r - 0.5) * 0.12;
      float rift = exp(-lane * lane * 260.0) * smoothstep(0.30, 0.62, m.r * 0.6 + k.r * 0.4);
      float core = exp(-band * band * 80.0);
      float grain = textureLod(uDetail, d * 57.0, 0.0).b;
      vec3 tint = mix(vec3(0.58, 0.70, 1.0), vec3(0.96, 0.92, 0.90), core * cloudy);
      col += tint * 0.034 * (glow * 0.50 + core * 0.60) * (0.55 + 0.75 * cloudy) * (1.0 - 0.7 * rift) * (0.62 + 0.75 * grain)
        * clear * uSkyStars * smoothstep(0.02, 0.25, d.y);
    }
  }
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  // break up the steps of an 8 bit frame buffer
  gl_FragColor.rgb += (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) / 255.0;
}`;

export const STAR_VERTEX = /* glsl */`
attribute vec3 aTint;
attribute vec2 aSeed;   // size, twinkle phase
uniform float uSkyStars, uSkyTime, uSkyPixel;
varying vec3 vCol;
varying float vCore;
${SKY_GLSL}
void main(){
  vec3 d = position;
  float cover = min(1.0, swCloudCover(d).a), clear = (1.0 - cover) * (1.0 - cover) * (1.0 - uSkyOvercast);
  float tw = 0.86 + 0.14 * sin(uSkyTime * (1.3 + aSeed.y) + aSeed.y * 41.0) * (1.0 - 0.6 * d.y);
  vCol = aTint * tw * clear * uSkyStars * uSkyStars * smoothstep(0.012, 0.20, d.y);
  gl_PointSize = aSeed.x * uSkyPixel;
  vCore = mix(3.2, 14.0, smoothstep(2.4, 6.0, aSeed.x));
  vec4 clip = projectionMatrix * vec4(mat3(viewMatrix) * d, 1.0);
  gl_Position = clip.xyww;
}`;
export const STAR_FRAGMENT = /* glsl */`
varying vec3 vCol;
varying float vCore;
void main(){
  float r = length(gl_PointCoord - 0.5) * 2.0;
  // the bright ones have room for a round core and a faint glow; a small sprite stays one soft dot
  float a = (exp(-r * r * vCore) + (vCore > 5.0 ? 0.05 * exp(-r * 3.0) : 0.0)) * (1.0 - smoothstep(0.7, 1.0, r));
  gl_FragColor = vec4(vCol * a, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

// ---- light for the scene: an equirect of sky plus ground, and a tiny blurred one for distant air ----
export const ENV_FRAGMENT = /* glsl */`
in vec2 vUv;
uniform vec3 uSea, uLand;
${SKY_GLSL}
void main(){
  float az = (vUv.x - 0.5) * 6.2831853, el = (vUv.y - 0.5) * 3.14159265;
  // three's equirect convention
  vec3 d = vec3(cos(az) * cos(el), sin(el), sin(az) * cos(el));
  vec3 up = vec3(d.x, abs(d.y), d.z);
  vec3 col = skyRadiance(normalize(vec3(up.x, max(up.y, 0.004), up.z)));
  if (d.y < 0.0) {
    float down = -d.y;
    float fres = 0.02 + 0.98 * pow(1.0 - down, 5.0);
    vec3 sea = mix(uSea, col, min(fres, 0.65));
    vec3 ground = mix(sea, uLand, smoothstep(0.12, 0.75, down));
    col = mix(col, ground, smoothstep(0.0, 0.05, down));
  }
  // The dome is painted deeper than a real sky so it survives the tone curve; as a light it would dye all shade
  // blue. What it sheds is closer to white, as the eye's own balance sees it.
  col = mix(col, dot(col, vec3(0.2126, 0.7152, 0.0722)) * vec3(1.10, 1.0, 0.90), 0.52);
  gl_FragColor = vec4(col, 1.0);
}`;

export const HORIZON_FRAGMENT = /* glsl */`
in vec2 vUv;
uniform int uTaps;   // a bound the compiler cannot unroll: the sky lookup is compiled once
${SKY_GLSL}
void main(){
  float az = (vUv.x - 0.5) * 6.2831853, el = max((vUv.y - 0.5) * 3.14159265, 0.03);
  vec3 sum = vec3(0.0);
  float total = 0.0;
  for (int i = 0; i < uTaps; i++) {
    float fi = float(i) + 0.5, r = sqrt(fi / float(uTaps)), a = fi * 2.399963;
    float e = max(el + sin(a) * r * 0.10, 0.015), z = az + cos(a) * r * 0.22;
    float w = 1.0 - 0.6 * r;
    sum += skyRadiance(vec3(sin(z) * cos(e), sin(e), -cos(z) * cos(e))) * w;
    total += w;
  }
  gl_FragColor = vec4(sum / total, 1.0);
}`;

export const HORIZON_GLSL = /* glsl */`
uniform sampler2D uSkyHorizonMap;
vec3 skyHorizon(vec3 dir){
  vec3 d = normalize(dir);
  return textureLod(uSkyHorizonMap, vec2(atan(d.x, -d.z + 1e-7) * 0.15915494 + 0.5, asin(clamp(d.y, -1.0, 1.0)) * 0.31830989 + 0.5), 0.0).rgb;
}`;
