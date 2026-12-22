// Shaders of the island's vegetation: instanced wind, two-sided foliage on MeshStandardMaterial (three's lights,
// sun cascades and environment stay), shadow depth, impostor billboards and their bake. World space throughout.
import * as THREE from 'three';

export const VARIANT_SLOTS = 48;

const WIND = /* glsl */`
uniform float uTime;
uniform vec4 uWind;    // direction x, z, strength, unused
float swHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float swNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(swHash(i), swHash(i + vec2(1, 0)), f.x), mix(swHash(i + vec2(0, 1)), swHash(i + vec2(1)), f.x), f.y);
}
// gusts travel downwind over the island: broad fronts with a finer ripple inside
float swGust(vec2 xz) {
  vec2 q = xz - uWind.xy * uTime * 7.0;
  return uWind.z * (0.25 + 0.9 * smoothstep(0.3, 0.8, swNoise(q * 0.028)) + 0.3 * swNoise(q * 0.11));
}
`;

const PLANT_PARS = /* glsl */`
attribute vec4 aColor;   // occlusion, trunk bend, sway phase, leaf flutter
attribute vec4 aData;    // layer, tint, hue seed, 0
attribute vec4 iPos;     // x, y, z, size
attribute vec4 iRot;     // yaw, tilt, fade, hue
uniform float uHeight;   // model height; negative for curtains
varying vec2 vPlantUv;
varying vec4 vPlant;     // occlusion, layer, tint, hue
varying float vFade;
${WIND}
mat3 swTurn(float yaw, float tilt) {
  float c = cos(yaw), s = sin(yaw), ct = cos(tilt), st = sin(tilt);
  return mat3(c, 0.0, -s, s * st, ct, c * st, s * ct, -st, c * ct);
}
vec3 swPlant(vec3 local, mat3 turn) {
  vec3 p = turn * (local * iPos.w);
  float seed = swHash(iPos.xz);
  float gust = swGust(iPos.xz);
  float bend = aColor.g, H = abs(uHeight) * iPos.w;
  vec2 dir = uWind.xy;
  float slow = sin(uTime * (1.15 + seed * 0.5) + seed * 20.0);
  float limb = sin(uTime * (2.1 + aColor.b) + aColor.b * 31.0 + seed * 9.0);
  if (uHeight > 0.0) {
    float lean = bend * H * (0.010 + 0.006 * slow) * gust;
    p.xz += dir * lean;
    p.y -= lean * lean / max(H, 1.0);
    float sway = bend * min(H, 9.0) * 0.006 * (0.4 + gust);
    p += vec3(dir.y * limb, limb * 0.6, -dir.x * limb) * sway;
  } else {
    // curtains swing out from their wall only, never into it
    p += turn[2] * bend * gust * (0.07 + 0.05 * limb) * iPos.w;
  }
  vec3 w = p + iPos.xyz;
  float f = aColor.a * (0.012 + 0.022 * gust) * min(1.0, 0.3 + H * 0.1);
  w += vec3(sin(uTime * 7.3 + dot(w, vec3(3.1, 1.7, 2.3))), sin(uTime * 8.9 + dot(w, vec3(1.3, 2.9, 3.7))),
    sin(uTime * 6.1 + dot(w, vec3(2.2, 3.3, 1.1)))) * f;
  return w;
}
`;

export const DITHER = /* glsl */`
// complementary halves of two levels of detail: a positive fade keeps noise below it, a negative one the rest
void swFadeOut(float fade) {
  float n = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  if (fade >= 0.0 ? n >= fade : n < -fade) discard;
}
`;

export const FOLIAGE_LIGHT = /* glsl */`
float swThick = 0.0;
float swOuter = 0.0;
float swSun = 1.0;   // share of the direct light that reaches a card's leaves
void RE_Direct_Foliage(const in IncidentLight light, const in vec3 position, const in vec3 normal, const in vec3 viewDir,
    const in vec3 coatNormal, const in PhysicalMaterial material, inout ReflectedLight reflected) {
  vec3 before = reflected.directSpecular, beforeDiffuse = reflected.directDiffuse;
  IncidentLight shaded = light;
  shaded.color *= swSun;
  RE_Direct_Physical(shaded, position, normal, viewDir, coatNormal, material, reflected);
  reflected.directSpecular = before + (reflected.directSpecular - before) * 0.3;
  if (swThick <= 0.0) return;
  float nl = dot(normal, light.direction);
  // wrapped diffuse: thin leaves stay lit past the terminator
  float wrap = max(0.0, (nl + 0.55) / 1.55) - max(0.0, nl);
  // light through the leaf, strongest looking towards the sun
  float towards = pow(clamp(dot(-viewDir, light.direction), 0.0, 1.0), 3.0);
  float through = towards * 1.5 + max(0.0, -nl) * 0.3 + 0.05;
  vec3 c = material.diffuseColor;
  // green leaves pass yellow-green light, petals keep their own hue
  float green = clamp((c.g - max(c.r, c.b)) * 8.0 + 0.4, 0.0, 1.0);
  // light through green leaves is a deep olive, well short of the pigment's full saturation
  vec3 olive = c * vec3(1.45, 1.5, 0.55) + c * c * 0.8;
  olive = mix(vec3(dot(olive, vec3(0.25, 0.65, 0.1))), olive, 0.65) * vec3(0.92, 0.86, 0.8);
  vec3 warm = mix(c * vec3(1.2, 0.95, 1.35) + c * c * 0.8, olive, green);
  // a low sun (uTrans above 1) must not turn lit crowns lime
  vec3 sunlit = reflected.directDiffuse - beforeDiffuse;
  reflected.directDiffuse = beforeDiffuse + mix(sunlit, vec3(dot(sunlit, vec3(0.25, 0.65, 0.1))) * vec3(1.06, 0.98, 0.86), 0.35 * green * step(1.0, uTrans));
  // thin outer leaves still glow where the crown's own shadow map would put them out
  vec3 lit = light.color;
#if NUM_SUN_LIGHTS > 0
  lit = max(lit, sunLights[0].color * smoothstep(0.55, 1.0, swOuter) * 0.45);
#endif
  reflected.directDiffuse += (light.color * c * wrap * 0.6 + lit * warm * through * swThick * uTrans) * swSun * RECIPROCAL_PI;
}
`;

// Leaves and blades overlap many times per pixel: the island's sun shadow is read with its four-tap filter and
// without the penumbra search. Without the island's chunk both replacements find nothing and change nothing.
const leafShadow = () => THREE.ShaderChunk.shadowmap_pars_fragment
  .replace(/#define SW_TAPS \d+/, '#define SW_TAPS 4')
  .replace(/#define SW_SEARCH \d+/, '#define SW_SEARCH 0');

const PALETTE = /* glsl */`
vec3 swTint(vec3 c, float tint, float hue) {
  float luma = dot(c, vec3(0.25, 0.65, 0.1));
  if (tint > 3.5) c *= vec3(1.22, 1.18, 0.82);
  else if (tint > 2.5) c = mix(c, vec3(luma), 0.62) * vec3(1.02, 0.97, 0.9);
  else if (tint > 1.5) c *= vec3(0.66, 0.74, 0.58);
  else if (tint > 0.5) c = vec3(luma) * vec3(1.75, 1.18, 0.55);
  // greens drift between sunburnt olive and deep blue-green; strong flower colours barely move
  float green = clamp((c.g - max(c.r, c.b)) * 9.0 + 0.3, 0.15, 1.0);
  c *= mix(vec3(1.0), mix(vec3(1.12, 1.0, 0.78), vec3(0.78, 0.95, 1.1), hue), green);
  // foliage stays on the olive side: less saturated than the pigment (tint -1: a baked card, already done)
  if (tint > -0.5) c = mix(c, vec3(dot(c, vec3(0.25, 0.65, 0.1))), 0.16 * green) * (1.0 - 0.07 * green);
  // violet blooms (jacaranda, agapanthus, lavender) are thin and glow; the pigment alone reads almost black
  float violet = tint > -0.5 ? smoothstep(0.0, 0.10, c.b - c.g) * smoothstep(-0.02, 0.05, c.b - c.r) : 0.0;
  c = mix(c, c * 1.55 + vec3(0.075, 0.040, 0.130), violet * 0.8);
  return c * (0.9 + 0.22 * fract(hue * 7.31));
}
`;

const FRAGMENT_PARS = /* glsl */`
uniform sampler2D uAtlas, uData, uBark, uBarkNormal, uPalm, uPalmNormal;
uniform float uTrans, uCover;
varying vec2 vPlantUv;
varying vec4 vPlant;
varying float vFade;
${DITHER}
${PALETTE}
// tangent frame from screen derivatives (no tangents in the models)
vec3 swBump(vec3 n, vec3 view, vec2 uv, vec2 xy) {
  vec3 q0 = dFdx(-view), q1 = dFdy(-view);
  vec2 s0 = dFdx(uv), s1 = dFdy(uv);
  vec3 p0 = cross(n, q0), p1 = cross(q1, n);
  vec3 t = p1 * s0.x + p0 * s1.x, b = p1 * s0.y + p0 * s1.y;
  float k = max(dot(t, t), dot(b, b));
  return k > 0.0 ? normalize(t * xy.x * inversesqrt(k) + b * xy.y * inversesqrt(k) + n * sqrt(max(0.05, 1.0 - dot(xy, xy)))) : n;
}
`;

const SURFACE = /* glsl */`
swFadeOut(vFade);
float swLayer = vPlant.y;
vec2 swDx = dFdx(vPlantUv), swDy = dFdy(vPlantUv);
vec4 swTex; vec2 swMap;
if (swLayer < 0.5) {
  swTex = textureGrad(uAtlas, vPlantUv, swDx, swDy);
  vec3 d = textureGrad(uData, vPlantUv, swDx, swDy).rgb;
  swMap = (d.xy * 2.0 - 1.0) * 0.6;
  swThick = d.z;
} else if (swLayer < 1.5) {
  swTex = textureGrad(uBark, vPlantUv * 32.0, swDx * 32.0, swDy * 32.0);
  swMap = textureGrad(uBarkNormal, vPlantUv * 32.0, swDx * 32.0, swDy * 32.0).xy * 2.0 - 1.0;
  swTex.a = 1.0;
} else {
  swTex = textureGrad(uPalm, vPlantUv * 32.0, swDx * 32.0, swDy * 32.0);
  swMap = textureGrad(uPalmNormal, vPlantUv * 32.0, swDx * 32.0, swDy * 32.0).xy * 2.0 - 1.0;
  swTex.a = 1.0;
}
diffuseColor.rgb *= swTint(swTex.rgb, vPlant.z, vPlant.w);
swOuter = vPlant.x;
float swAlpha = swTex.a;
if (swLayer < 0.5) {
  // a card seen edge-on would show as a line: let it dissolve instead
  vec3 face = normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition)));
  float facing = abs(dot(face, normalize(vViewPosition)));
  swAlpha *= mix(0.25, 1.0, smoothstep(0.04, 0.32, facing));
}
if (uCover > 0.5) {
  diffuseColor.a = clamp((swAlpha - 0.45) / max(fwidth(swAlpha), 0.0001) + 0.5, 0.0, 1.0);
  if (diffuseColor.a < 0.02) discard;
} else {
  if (swAlpha < 0.45) discard;
  diffuseColor.a = 1.0;
}
`;

const NORMAL = /* glsl */`
float faceDirection = gl_FrontFacing ? 1.0 : -1.0;
vec3 swView = normalize(vViewPosition);
vec3 normal = normalize(vNormal);
// leaves keep the crown's normal on both sides
if (vPlant.y > 0.5 && !gl_FrontFacing) normal = -normal;
vec3 nonPerturbedNormal = normal;
normal = swBump(normal, vViewPosition, vPlantUv, swMap);
float swFacing = dot(normal, swView);
if (swFacing < 0.12) normal = normalize(normal + swView * (0.12 - swFacing));
`;

const OCCLUDE = /* glsl */`
float swAo = vPlant.x;
reflectedLight.indirectDiffuse *= mix(1.0, 1.9, swAo);
reflectedLight.indirectSpecular *= swAo * swAo * 0.35;
reflectedLight.directDiffuse *= mix(0.45, 1.0, swAo);
reflectedLight.directSpecular *= swAo;
`;

function standard(name, uniforms, vertex, fragment, extra = {}) {
  const material = new THREE.MeshStandardMaterial({ name, side: THREE.DoubleSide, roughness: .68, metalness: 0, ...extra });
  material.defines = { ...material.defines, SW_WORLD: '' };
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = vertex(shader.vertexShader);
    shader.fragmentShader = fragment(shader.fragmentShader);
  };
  material.customProgramCacheKey = () => name;
  return material;
}

const lit = (source, pars, surface, normal) => source
  .replace('#include <shadowmap_pars_fragment>', leafShadow())
  .replace('#include <common>', '#include <common>\n' + pars)
  .replace('#include <map_fragment>', surface)
  .replace('#include <normal_fragment_begin>', normal)
  .replace('#include <normal_fragment_maps>', '')
  .replace('#include <lights_physical_pars_fragment>', '#include <lights_physical_pars_fragment>\n' + FOLIAGE_LIGHT + '#undef RE_Direct\n#define RE_Direct RE_Direct_Foliage\n')
  .replace('#include <aomap_fragment>', OCCLUDE);

/** Mesh material and its shadow depth material; `uniforms` are shared, `uHeight` belongs to one model. */
export function plantMaterials(shared, height) {
  const uniforms = { ...shared, uHeight: { value: height } };
  const vertex = source => source
    .replace('#include <common>', '#include <common>\n' + PLANT_PARS)
    .replace('#include <beginnormal_vertex>', 'mat3 swR = swTurn(iRot.x, iRot.y);\nvec3 objectNormal = swR * normal;')
    .replace('#include <begin_vertex>', `vec3 transformed = swPlant(position, swR);
      vPlantUv = uv; vPlant = vec4(aColor.r, aData.x, aData.y, fract(iRot.w + aData.z / 255.0 * 0.45)); vFade = iRot.z;`);
  const material = standard('sysworld.plant', uniforms, vertex, source => lit(source, FRAGMENT_PARS, SURFACE, NORMAL));
  const depth = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide });
  depth.defines = { SW_WORLD: '' };
  depth.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\n' + PLANT_PARS)
      .replace('#include <begin_vertex>', 'vec3 transformed = swPlant(position, swTurn(iRot.x, iRot.y));\nvPlantUv = uv; vPlant = vec4(1.0, aData.x, 0.0, 0.0); vFade = iRot.z;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D uAtlas;\nvarying vec2 vPlantUv;\nvarying vec4 vPlant;\nvarying float vFade;\n' + DITHER)
      .replace('#include <alphatest_fragment>', 'swFadeOut(vFade);\nif (vPlant.y < 0.5 && texture(uAtlas, vPlantUv).a < 0.45) discard;');
  };
  depth.customProgramCacheKey = () => 'sysworld.plant.depth';
  return { material, depth };
}

const IMPOSTOR_PARS = /* glsl */`
attribute vec4 iPos;
attribute vec4 iRot;
attribute float iVariant;
uniform vec4 uFrame[${VARIANT_SLOTS}];   // half size, centre height, frame pixels, hanging
uniform vec4 uSlot[${VARIANT_SLOTS}];    // first frame: x, y in pixels, frames per row, 0
uniform vec3 uSunDir;
varying vec4 vUvA;
varying vec4 vMix;       // blend to the second frame, yaw, hue, share of the sun that reaches the leaves
varying float vFade;
${WIND}
// position on the billboard; fills the two frame coordinates
vec3 swBillboard(vec2 corner) {
  int v = int(iVariant + 0.5);
  vec4 frame = uFrame[v], slot = uSlot[v];
  float half_ = frame.x * iPos.w;
  vec3 centre = iPos.xyz + vec3(0.0, frame.y * iPos.w, 0.0);
  bool ortho = projectionMatrix[2][3] == 0.0;
  vec3 d = ortho ? vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2]) : normalize(cameraPosition - centre);
  float seed = swHash(iPos.xz);
  float elevation = asin(clamp(d.y, -1.0, 1.0)) + (seed - 0.5) * 0.12;
  float row = elevation > 0.94 ? 2.0 : elevation > 0.38 ? 1.0 : 0.0;
  float turn = fract((atan(d.x, d.z) - iRot.x) / 6.2831853) * 8.0;
  float a = floor(turn), b = mod(a + 1.0, 8.0);
  vec2 size = vec2(textureSize(uImpostor, 0));
  float index = row * 8.0;
  for (int k = 0; k < 2; k++) {
    float n = index + (k == 0 ? a : b);
    vec2 cell = vec2(mod(n, slot.z), floor(n / slot.z));
    vec2 uv = (slot.xy + (cell + corner * 0.5 + 0.5) * frame.z) / size;
    if (k == 0) vUvA.xy = uv; else vUvA.zw = uv;
  }
  vMix = vec4(smoothstep(0.25, 0.75, turn - a), iRot.x, iRot.w, slot.w);
  vec3 right = normalize(cross(vec3(0.0, 1.0, 0.0), d));
  vec3 up = cross(d, right);
  vec3 p = centre + (right * corner.x + up * corner.y) * half_;
  float lift = frame.w > 0.5 ? 0.0 : clamp(corner.y * 0.5 + 0.5, 0.0, 1.0);
  p.xz += uWind.xy * lift * lift * half_ * 0.014 * swGust(iPos.xz) * (1.0 + sin(uTime * 1.4 + seed * 20.0));
  // wind-bent and leaning plants shear with their height, like the tilted mesh levels
  p.xz += vec2(sin(iRot.x), cos(iRot.x)) * iRot.y * max(0.0, p.y - iPos.y);
  return p;
}
`;

const IMPOSTOR_FRAGMENT = /* glsl */`
uniform sampler2D uImpostor, uImpostorData;
uniform float uTrans, uCover;
varying vec4 vUvA;
varying vec4 vMix;
varying float vFade;
${DITHER}
${PALETTE}
`;

const IMPOSTOR_SAMPLE = /* glsl */`
swFadeOut(vFade);
vec4 swA = texture(uImpostor, vUvA.xy), swB = texture(uImpostor, vUvA.zw);
vec4 swC = mix(swA, swB, vMix.x);
float swLevel = max(0.0, log2(max(length(dFdx(vUvA.xy) * vec2(textureSize(uImpostor, 0))), 1.0)));
float swAlpha = swC.a * (1.0 + swLevel * 0.35);
if (uCover > 0.5) {
  diffuseColor.a = clamp((swAlpha - 0.45) / max(fwidth(swAlpha), 0.0001) + 0.5, 0.0, 1.0);
  if (diffuseColor.a < 0.02) discard;
} else {
  if (swAlpha < 0.45) discard;
  diffuseColor.a = 1.0;
}
`;

export function impostorMaterials(shared) {
  const vertex = source => source
    .replace('#include <common>', '#include <common>\nuniform sampler2D uImpostor;\n' + IMPOSTOR_PARS)
    .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(0.0, 1.0, 0.0);')
    .replace('#include <begin_vertex>', 'vec3 transformed = swBillboard(position.xy);\nvFade = iRot.z;')
    // the card would shade itself and its neighbours in a stand: look up the shadow well sunward, so only big casters reach it
    .replace('#include <shadowmap_vertex>', `#ifdef USE_SHADOWMAP
      worldPosition.xyz += uSunDir * uFrame[int(iVariant + 0.5)].x * iPos.w * 2.6;
      #endif
      #include <shadowmap_vertex>`);
  const material = standard('sysworld.impostor', shared, vertex, source => lit(source, IMPOSTOR_FRAGMENT,
    IMPOSTOR_SAMPLE + `
    vec3 swAlbedo = swC.rgb / max(swC.a, 0.001);
    diffuseColor.rgb *= swTint(swAlbedo * swAlbedo, -1.0, vMix.z);
    vec4 swD = mix(texture(uImpostorData, vUvA.xy), texture(uImpostorData, vUvA.zw), vMix.x) / max(swC.a, 0.001);
    swThick = swD.z * 0.7;
    swOuter = swD.w;
    // a card cannot shade itself leaf by leaf: a share per kind stands in for the crown's own shadow
    swSun = vMix.w;
    diffuseColor.b *= 0.9;`,
    `vec2 swO = swD.xy * 2.0 - 1.0;
    vec3 swN = vec3(swO.x, 1.0 - abs(swO.x) - abs(swO.y), swO.y);
    if (swN.y < 0.0) swN.xz = (1.0 - abs(swN.zx)) * sign(swN.xz);
    swN = normalize(swN);
    float swCy = cos(vMix.y), swSy = sin(vMix.y);
    swN = vec3(swCy * swN.x + swSy * swN.z, swN.y, -swSy * swN.x + swCy * swN.z);
    float faceDirection = 1.0;
    vec3 normal = normalize((viewMatrix * vec4(swN, 0.0)).xyz);
    vec3 nonPerturbedNormal = normal;
    vec3 swView = normalize(vViewPosition);
    float swFacing = dot(normal, swView);
    if (swFacing < 0.12) normal = normalize(normal + swView * (0.12 - swFacing));`)
    .replace('float swAo = vPlant.x;', 'float swAo = swD.w;'), { side: THREE.FrontSide });
  // the card turns its face to the sun in the shadow pass, where three would otherwise cull that face
  material.shadowSide = THREE.DoubleSide;
  const depth = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide });
  depth.defines = { SW_WORLD: '' };
  depth.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, shared);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D uImpostor;\n' + IMPOSTOR_PARS)
      .replace('#include <begin_vertex>', 'vec3 transformed = swBillboard(position.xy);\nvFade = iRot.z;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D uImpostor;\nvarying vec4 vUvA;\nvarying vec4 vMix;\nvarying float vFade;\n' + DITHER)
      .replace('#include <alphatest_fragment>', 'swFadeOut(vFade);\nif (mix(texture(uImpostor, vUvA.xy).a, texture(uImpostor, vUvA.zw).a, vMix.x) < 0.4) discard;');
  };
  depth.customProgramCacheKey = () => 'sysworld.impostor.depth';
  return { material, depth };
}

/** Writes albedo (square root, premultiplied by coverage) and octahedral normal, translucency, occlusion. */
export function bakeMaterial(shared, height) {
  return new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3, side: THREE.DoubleSide,
    uniforms: { ...shared, uHeight: { value: height } },
    vertexShader: `attribute vec4 aColor; attribute vec4 aData;
      out vec2 vPlantUv; out vec4 vPlant; out vec3 vN;
      void main() {
        vPlantUv = uv; vPlant = vec4(aColor.r, aData.x, aData.y, aData.z / 255.0); vN = normal;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `uniform sampler2D uAtlas, uData, uBark, uPalm;
      in vec2 vPlantUv; in vec4 vPlant; in vec3 vN;
      layout(location = 0) out vec4 outColour;
      layout(location = 1) out vec4 outData;
      ${PALETTE}
      void main() {
        vec4 tex; float thick = 0.0;
        if (vPlant.y < 0.5) { tex = texture(uAtlas, vPlantUv); if (tex.a < 0.45) discard; thick = texture(uData, vPlantUv).z; }
        else if (vPlant.y < 1.5) tex = texture(uBark, vPlantUv * 32.0);
        else tex = texture(uPalm, vPlantUv * 32.0);
        vec3 n = normalize(vN);
        if (vPlant.y > 0.5 && !gl_FrontFacing) n = -n;
        vec3 o = n / (abs(n.x) + abs(n.y) + abs(n.z));
        vec2 e = o.y >= 0.0 ? o.xz : (1.0 - abs(o.zx)) * sign(o.xz);
        // the leaf-to-leaf hue of the crown is baked in, the instance hue is applied when drawn
        outColour = vec4(sqrt(swTint(tex.rgb, vPlant.z, 0.3 + vPlant.w * 0.4)), 1.0);
        outData = vec4(e * 0.5 + 0.5, thick, vPlant.x);
      }`,
  });
}

const GRASS_PARS = /* glsl */`
attribute vec2 aBlade;   // 0 root .. 1 tip, shade of the blade
attribute vec4 iPos;     // x, y, z, size
attribute vec2 iRot;     // yaw, hue
uniform vec4 uRing;      // fade in from, to; fade out from, to (metres from the camera)
varying vec4 vGrass;     // along, blade shade, hue, distance
${WIND}
`;

/** Meadow clumps: opaque blades (no alpha, no shimmer) that sink into the ground colour with distance. */
export function grassMaterial(shared, ring) {
  const uniforms = { ...shared, uRing: { value: ring } };
  return standard('sysworld.grass', uniforms,
    source => source
      .replace('#include <common>', '#include <common>\n' + GRASS_PARS)
      .replace('#include <beginnormal_vertex>', `float swC = cos(iRot.x), swS = sin(iRot.x);
        vec3 objectNormal = normalize(mix(vec3(swC * normal.x + swS * normal.z, normal.y, -swS * normal.x + swC * normal.z), vec3(0.0, 1.0, 0.0), 0.55));`)
      .replace('#include <begin_vertex>', `float away = distance(iPos.xz, cameraPosition.xz);
        float grow = smoothstep(uRing.x, uRing.y, away + swHash(iPos.xz) * 2.0) * (1.0 - smoothstep(uRing.z, uRing.w, away + swHash(iPos.zx) * 4.0));
        vec3 local = vec3(swC * position.x + swS * position.z, position.y, -swS * position.x + swC * position.z) * iPos.w;
        local.y *= grow; local.xz *= 0.4 + 0.6 * grow;
        float gust = swGust(iPos.xz + local.xz);
        float tip = aBlade.x * aBlade.x;
        local.xz += uWind.xy * tip * (0.10 + 0.05 * sin(uTime * 2.3 + swHash(iPos.xz) * 30.0 + aBlade.y * 6.0)) * gust * iPos.w * grow;
        vec3 transformed = grow > 0.0 ? local + iPos.xyz : vec3(0.0, -100.0, 0.0);
        vGrass = vec4(aBlade, iRot.y, away);`),
    source => source
      .replace('#include <shadowmap_pars_fragment>', leafShadow())
      .replace('#include <common>', '#include <common>\nuniform float uTrans;\nuniform vec3 uGround;\nuniform vec4 uRing;\nvarying vec4 vGrass;')
      .replace('#include <map_fragment>', `float hue = fract(vGrass.z + vGrass.y * 0.37);
        vec3 tipColour = mix(vec3(0.19, 0.27, 0.045), vec3(0.46, 0.36, 0.12), smoothstep(0.55, 1.0, hue));
        tipColour = mix(tipColour, vec3(0.09, 0.2, 0.05), smoothstep(0.45, 0.0, hue));
        vec3 blade = mix(vec3(0.085, 0.13, 0.028), tipColour * (0.8 + 0.4 * vGrass.y), vGrass.x);
        diffuseColor.rgb *= mix(blade, uGround, smoothstep(uRing.w * 0.55, uRing.w, vGrass.w));
        swThick = 0.55 * vGrass.x;`)
      .replace('#include <normal_fragment_begin>', 'float faceDirection = gl_FrontFacing ? 1.0 : -1.0;\nvec3 normal = normalize(vNormal);\nvec3 nonPerturbedNormal = normal;')
      .replace('#include <lights_physical_pars_fragment>', '#include <lights_physical_pars_fragment>\n' + FOLIAGE_LIGHT + '#undef RE_Direct\n#define RE_Direct RE_Direct_Foliage\n')
      .replace('#include <aomap_fragment>', 'float swAo = mix(0.65, 1.0, vGrass.x);\nreflectedLight.indirectDiffuse *= swAo * 1.8;\nreflectedLight.directDiffuse *= mix(0.6, 1.0, swAo);\nreflectedLight.indirectSpecular *= 0.1;\nreflectedLight.directSpecular *= swAo;'),
    { roughness: .7 });
}
