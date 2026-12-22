// GLSL that builds the noise volumes and cloud shapes once and paints the cloud panorama.
import { MAX_PUFFS } from './sysworld-sky-field.js';
import { PANO_FLOOR } from './sysworld-sky-shaders.js';

export const QUAD_VERTEX = /* glsl */`
out vec2 vUv;
void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

// ---- tileable noise volumes --------------------------------------------------
export const NOISE_FRAGMENT = /* glsl */`
precision highp float; precision highp int;
in vec2 vUv;
uniform float uSlice;
// uNine, uFour: loop bounds the compiler cannot see, so each noise function is compiled once, not once per use
uniform int uKind, uNine, uFour;
uvec3 pcg3(uvec3 v){
  v = v * 1664525u + 1013904223u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  v ^= v >> 16u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  return v;
}
vec3 rnd3(vec3 cell, float period){
  uvec3 c = uvec3(ivec3(mod(cell, period)) + 7);
  return vec3(pcg3(c + uint(period))) * (1.0 / 4294967295.0);
}
float worley(vec3 p, float period){
  p *= period;
  vec3 i = floor(p), f = p - i;
  float best = 1.0;
  for (int n = 0; n < uNine; n++) {
    vec3 o = vec3(n % 3, (n / 3) % 3, n / 9) - 1.0, r = o + rnd3(i + o, period) - f;
    best = min(best, dot(r, r));
  }
  return 1.0 - sqrt(best);
}
float grad(vec3 i, vec3 f, vec3 o, float period){
  return dot(rnd3(i + o, period) * 2.0 - 1.0, f - o);
}
float perlin(vec3 p, float period){
  p *= period;
  vec3 i = floor(p), f = p - i, u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(mix(mix(grad(i, f, vec3(0,0,0), period), grad(i, f, vec3(1,0,0), period), u.x),
                 mix(grad(i, f, vec3(0,1,0), period), grad(i, f, vec3(1,1,0), period), u.x), u.y),
             mix(mix(grad(i, f, vec3(0,0,1), period), grad(i, f, vec3(1,0,1), period), u.x),
                 mix(grad(i, f, vec3(0,1,1), period), grad(i, f, vec3(1,1,1), period), u.x), u.y), u.z);
}
void main(){
  vec3 p = vec3(vUv, uSlice);
  float base = uKind == 0 ? 4.0 : 2.0;
  float w[4];
  float fbm = 0.0;
  for (int o = 0; o < uFour; o++) {
    float period = base * exp2(float(o));
    w[o] = worley(p, period);
    if (uKind == 0 && o < 3) fbm += perlin(p, period) * exp2(-float(o));
  }
  vec3 billows = vec3(w[0], w[1], w[2]) * 0.66 + vec3(w[1], w[2], w[3]) * 0.34;
  gl_FragColor = uKind == 0 ? vec4(clamp(fbm * 0.75 + 0.5, 0.0, 1.0), billows) : vec4(billows, 1.0);
}`;

// ---- cloud shapes: distance to the smooth union of the puffs -------------------
export const SHAPE_FRAGMENT = /* glsl */`
precision highp float;
in vec2 vUv;
uniform vec4 uPuffs[${MAX_PUFFS}];
uniform int uCount;
uniform vec3 uMin, uSize;
uniform float uZ;
void main(){
  vec3 p = uMin + uSize * vec3(vUv, uZ);
  float d = 0.6;
  for (int i = 0; i < uCount; i++) {
    vec4 s = uPuffs[i];
    float e = length(p - s.xyz) - s.w;
    // a soft join keeps every head readable while removing the knife creases
    float k = 0.055, h = clamp(0.5 + 0.5 * (d - e) / k, 0.0, 1.0);
    d = mix(d, e, h) - k * h * (1.0 - h);
  }
  gl_FragColor = vec4(clamp(d * 2.0 + 0.5, 0.0, 1.0));
}`;

// ---- one cloud into its rectangle of the panorama ------------------------------
export const CLOUD_VERTEX = /* glsl */`
uniform vec4 uRect;
out vec2 vPano;
void main(){
  vPano = mix(uRect.xy, uRect.zw, uv);
  gl_Position = vec4(vPano * 2.0 - 1.0, 0.0, 1.0);
}`;

const PANO_DIR = /* glsl */`
vec3 panoDir(vec2 uv){
  float el = (${PANO_FLOOR.toFixed(6)}) + uv.y * uv.y * (1.5707963 - (${PANO_FLOOR.toFixed(6)}));
  float az = (uv.x - 0.5) * 6.2831853;
  return vec3(sin(az) * cos(el), sin(el), -cos(az) * cos(el));
}
float ign(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }`;

export const CLOUD_FRAGMENT = /* glsl */`
precision highp float; precision highp sampler3D;
in vec2 vPano;
uniform sampler3D uShapes, uNoise, uDetail;
uniform vec3 uCentre;        // km, the foot of the cloud
uniform vec3 uScale;         // km per shape unit
uniform vec2 uYaw;           // cos, sin
uniform vec3 uMin, uMax;     // shape box
uniform float uSlot, uSlots;
uniform vec3 uSun;           // towards the light, in world space
uniform vec3 uArtSun;        // the light that sculpts this cloud
uniform vec3 uSeed;
uniform float uTexel;        // radians per panorama texel
uniform float uAir;          // km, how far light carries
uniform float uSwallow;      // how much of a distant cloud's foot the low air takes
uniform int uSteps, uShadowSteps;
uniform float uRagged;       // 0 = a solid tower, 1 = a small frayed puff
${PANO_DIR}

vec3 toShape(vec3 v){ return vec3(uYaw.x * v.x - uYaw.y * v.z, v.y, uYaw.y * v.x + uYaw.x * v.z); }

float field(vec3 q){
  vec3 t = (q - uMin) / (uMax - uMin);
  if (any(lessThan(t, vec3(0.0))) || any(greaterThan(t, vec3(1.0)))) return 0.25;
  float depth = float(textureSize(uShapes, 0).z) / uSlots;
  t.z = (uSlot + clamp(t.z, 0.5 / depth, 1.0 - 0.5 / depth)) / uSlots;
  return textureLod(uShapes, t, 0.0).r * 0.5 - 0.25;
}

// Signed distance with the cauliflower displaced into it. fine = 0 skips the small octaves.
float shaped(vec3 q, float fine, float blur){
  float d = field(q);
  if (d > 0.22) return d;
  vec3 wp = q + uSeed * 7.0;
  vec4 n = textureLod(uNoise, wp * 0.62, 0.0);
  // bumps swell on the heads and die away towards the flat base
  float lift = smoothstep(0.02, 0.42, q.y);
  // great swells and hollows first; some flanks boil while others stay smooth
  vec4 big = textureLod(uNoise, wp * 0.27 + 0.57, 0.0);
  float craggy = 0.45 + 0.62 * smoothstep(0.34, 0.66, big.r);
  float bumps = (big.g - 0.47) * 0.22 + ((n.g - 0.45) * 0.17 + (n.b - 0.45) * 0.11) * craggy;
  if (fine > 0.0) {
    // small octaves only roughen a surface that is there already: far from it they would shed loose droplets
    float near = 1.0 - smoothstep(0.015, 0.06, d - bumps * mix(0.28, 1.0, lift));
    float coarse = bumps;
    vec4 m = textureLod(uDetail, wp * 2.3 + n.r * 0.35, 0.0);
    bumps += (n.a - 0.45) * 0.050 * (1.0 - smoothstep(0.012, 0.030, blur));
    bumps += (m.r - 0.45) * 0.040 * (1.0 - smoothstep(0.007, 0.022, blur));
    bumps += (m.g - 0.45) * 0.022 * (1.0 - smoothstep(0.004, 0.012, blur));
    bumps += (m.b - 0.45) * 0.011 * (1.0 - smoothstep(0.002, 0.006, blur));
    bumps = coarse + (bumps - coarse) * near * craggy;
  }
  bumps = min(bumps, 0.15);
  d -= bumps * mix(0.28, 1.0, lift) * (1.0 + 0.7 * uRagged);
  // small fair-weather cloud is torn into holes and shreds
  d += uRagged * max(0.0, 0.55 - textureLod(uNoise, wp * 1.7 + 0.21, 0.0).g) * 0.42;
  // a flat base, only slightly uneven
  return max(d, (n.r - 0.5) * 0.09 + (n.g - 0.45) * 0.035 - q.y);
}

float hg(float mu, float g){ float g2 = g * g; return (1.0 - g2) / pow(1.0 + g2 - 2.0 * g * mu, 1.5); }

void main(){
  vec3 world = panoDir(vPano);
  vec3 ro = toShape(-uCentre) / uScale;
  vec3 rd = toShape(world) / uScale;           // shape units per km
  float speed = length(rd); rd /= speed;
  vec3 inv = 1.0 / (rd + vec3(1e-6));
  vec3 a = (uMin - ro) * inv, b = (uMax - ro) * inv;
  vec3 lo = min(a, b), hi = max(a, b);
  float t0 = max(max(lo.x, lo.y), max(lo.z, 0.0)), t1 = min(min(hi.x, hi.y), hi.z);
  if (t1 <= t0) discard;

  float footprint = uTexel * (t0 / speed) / abs(uScale.x);   // shape units covered by one texel
  float fine = max(0.0085, footprint * 0.75);
  float soft = max(0.016, footprint * 2.0) + uRagged * 0.10;
  float SIGMA = 34.0 - 20.0 * uRagged;

  vec3 sun = normalize(toShape(uArtSun) / uScale);
  float mu = dot(world, uSun);
  float phase = mix(hg(mu, 0.55), hg(mu, -0.2), 0.45);
  float silver = hg(mu, 0.82) * 0.06;

  float jitter = ign(gl_FragCoord.xy);
  float t = t0 + jitter * fine;
  float through = 1.0, lit = 0.0, sky = 0.0, firstHit = -1.0;
  bool inside = false;
  for (int i = 0; i < uSteps; i++) {
    if (t > t1 || through < 0.012) break;
    vec3 q = ro + rd * t;
    float coarse = field(q);
    if (coarse > 0.22) { t += max((coarse - 0.20), fine * 2.0); inside = false; continue; }
    float d = shaped(q, 1.0, footprint);
    if (d >= 0.0) { t += clamp(d * 0.55, fine, 0.12); inside = false; continue; }
    // where the air is dry the edge evaporates into strands, elsewhere it stays hard
    vec3 wq = q + uSeed * 7.0;
    float dry = smoothstep(0.47, 0.66, textureLod(uNoise, wq * 0.47 + 0.83, 0.0).r) * (1.0 - 0.55 * smoothstep(0.35, 0.95, q.y)) * mix(0.4, 1.0, uRagged);
    float strand = textureLod(uDetail, vec3(wq.x, wq.y * 2.3, wq.z) * 2.9, 0.0).r * 0.65 + textureLod(uDetail, wq * 7.3, 0.0).g * 0.35;
    float foot = 1.0 - smoothstep(0.0, 0.13, q.y);
    float dens = smoothstep(0.0, soft + dry * 0.11 + foot * 0.05, -d - dry * max(0.0, strand - 0.30) * 0.13);
    if (dens <= 0.0) { t += fine; inside = false; continue; }
    dens *= (1.0 - 0.45 * dry) * mix(0.55, 1.0, smoothstep(0.0, 0.16, q.y));
    if (firstHit < 0.0) firstHit = t;

    // optical depth towards the sun
    float tau = 0.0, stepLen = 0.022, at = 0.0;
    for (int j = 0; j < uShadowSteps; j++) {
      at += stepLen;
      vec3 s = q + sun * (at - stepLen * 0.5);
      tau += smoothstep(-0.02, 0.035, -shaped(s, j < 2 ? 1.0 : 0.0, footprint)) * stepLen;
      stepLen *= 1.5;
    }
    tau *= SIGMA * 0.62;
    // three octaves of scattering stand in for the light that bounces many times
    float e = exp(-tau) * phase + 0.34 * exp(-tau * 0.30) * mix(phase, 1.0, 0.55) + 0.09 * exp(-tau * 0.09);
    e += silver * exp(-tau * 0.6);
    // creases between heads get less light back than their crowns
    float crease = clamp(field(q + sun * 0.10) * 5.0 + 0.72, 0.0, 1.0);
    e *= mix(1.0, 0.30 + 0.70 * crease, 0.75);
    // skylight from above, less under other mass and low in the cloud
    float open = clamp(field(q + vec3(0.0, 0.16, 0.0)) * 4.0 + 0.62, 0.0, 1.0);
    float h = smoothstep(0.0, 0.85, q.y);
    float amb = (0.48 + 0.55 * h) * (0.45 + 0.55 * open);
    // warm light thrown up from the ground onto the flat bases
    float bounce = 0.012 * (1.0 - smoothstep(0.0, 0.3, q.y));
    // the bases lie in the shadow of everything above them: there the sky's blue violet takes over
    e *= mix(0.30, 1.0, smoothstep(0.02, 0.42, q.y));

    float stepT = inside ? fine : fine * 0.7;
    float alpha = 1.0 - exp(-SIGMA * dens * stepT);
    lit += through * alpha * (e * 0.86 + bounce);
    sky += through * alpha * amb;
    through *= 1.0 - alpha;
    inside = true;
    t += fine * (1.0 + 1.5 * (1.0 - through));
  }
  float cover = 1.0 - through;
  if (cover < 0.004) discard;
  if (through < 0.012) { lit /= cover; sky /= cover; cover = 1.0; }
  float dist = firstHit / speed;
  float gone = 1.0 - exp(-pow(dist / uAir, 1.25));
  // the air near the ground swallows the feet of distant clouds
  gone = max(gone, (1.0 - smoothstep(0.004, 0.045, world.y)) * uSwallow);
  gl_FragColor = vec4(lit * (1.0 - gone), sky * (1.0 - gone), cover * gone, cover);
}`;

// ---- high cirrus, painted before the cumulus ------------------------------------
export const CIRRUS_FRAGMENT = /* glsl */`
precision highp float; precision highp sampler3D;
in vec2 vPano;
uniform sampler3D uNoise, uDetail;
uniform vec3 uSun;
uniform float uTime, uAmount, uAir;
${PANO_DIR}
float layer(vec2 p){
  // soft flecked patches, drawn out a little along the wind
  vec2 warp = vec2(textureLod(uNoise, vec3(p * 0.017, 0.13), 0.0).r, textureLod(uNoise, vec3(p * 0.017 + 0.5, 0.57), 0.0).r) - 0.5;
  vec2 q = p + warp * 4.0;
  vec2 s = vec2(q.x * 0.022, q.y * 0.066);
  float body = textureLod(uNoise, vec3(s, 0.29), 0.0).r;
  float curd = textureLod(uNoise, vec3(s * 2.7 + 0.3, 0.61), 0.0).g;
  float fleck = textureLod(uNoise, vec3(q.x * 0.085, q.y * 0.21, 0.83), 0.0).b;
  float grain = textureLod(uDetail, vec3(q.x * 0.19, q.y * 0.43, 0.3), 0.0).g;
  float broken = smoothstep(0.43, 0.70, textureLod(uNoise, vec3(p * 0.019, 0.71), 0.0).r);
  float f = body + (curd - 0.45) * 0.34 + (fleck - 0.45) * 0.30 + (grain - 0.45) * 0.20;
  return broken * smoothstep(0.45, 0.92, f);
}
void main(){
  vec3 d = panoDir(vPano);
  if (d.y <= 0.012) discard;
  // a curved shell 9 km up
  float r = 260.0, height = 9.0;
  float dist = -r * d.y + sqrt(r * r * d.y * d.y + 2.0 * r * height + height * height);
  vec2 p = d.xz * dist;
  const mat2 turn = mat2(0.906, -0.423, 0.423, 0.906);
  p = turn * p + vec2(uTime, 0.0);
  float a = layer(p * 0.75) + layer(turn * p * 1.2 + 31.0) * 0.5;
  a = clamp(a, 0.0, 1.0) * uAmount * smoothstep(0.012, 0.09, d.y);
  if (a < 0.003) discard;
  float mu = max(dot(d, uSun), 0.0);
  float lit = a * (0.52 + 0.5 * pow(mu, 6.0)), sky = a * 0.55;
  float gone = 1.0 - exp(-dist / (uAir * 2.2));
  gl_FragColor = vec4(lit * (1.0 - gone), sky * (1.0 - gone), a * gone, a);
}`;
