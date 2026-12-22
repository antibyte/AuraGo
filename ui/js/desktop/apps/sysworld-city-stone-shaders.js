// GLSL of the standing masonry of the city ground: coursed ashlar, dressed stones, voussoirs, basin tiles, wet bands.
import { COMMON } from './sysworld-city-ground-shaders.js';

export const STONE_VERTEX_PARS = /* glsl */`
attribute vec4 swData;
varying vec4 vData;
varying vec2 vUvM;
`;
export const STONE_VERTEX = `#include <begin_vertex>
vData = swData;
vUvM = uv;`;

export const STONE_PARS = COMMON + /* glsl */`
varying vec4 vData;      // open (baked occlusion), world height of the water below (-100 none), style, tone
varying vec2 vUvM;       // metres along the face, height
vec3 cgAlbedo; float cgRough, cgOpen; vec2 cgTilt;

void cgStone(){
  vec2 uv = vUvM, dx = dFdx(uv), dy = dFdy(uv);
  vec2 px = max(fwidth(uv), vec2(1e-5));
  int style = int(vData.z + .5);
  float tone = vData.w;
  vec3 wn = normalize(transpose(mat3(viewMatrix))*normalize(cross(dFdx(-vViewPosition), dFdy(-vViewPosition))));
  float up = wn.y;
  vec3 col; float rough; vec2 tilt = vec2(0.0);
  float near = 1.0 - smoothstep(.01, .05, max(px.x, px.y));
  if (style == 0) {
    // coursed ashlar: the pictured masonry, a second piece of it blended in so it never repeats
    vec2 tc = vec2(uv.x, -uv.y)/3.1, gx = vec2(dx.x, -dx.y)/3.1, gy = vec2(dy.x, -dy.y)/3.1;
    vec4 a = textureGrad(swColor, vec3(tc, 7.0), gx, gy), da = textureGrad(swDetail, vec3(tc, 7.0), gx, gy);
    vec4 b = textureGrad(swColor, vec3(tc + vec2(.437, 0.0), 7.0), gx, gy), db = textureGrad(swDetail, vec3(tc + vec2(.437, 0.0), 7.0), gx, gy);
    float w = clamp((textureLod(swNoise, uv/21.0, 0.0).r - .5)*9.0 + (b.a - a.a)*1.4 + .5, 0.0, 1.0);
    a = mix(a, b, w); da = mix(da, db, w);
    col = mix(vec3(cgLum(a.rgb)), a.rgb, 1.1)*vec3(1.2, 1.08, .9)*mix(1.0, da.w, .55);
    rough = .8 + (da.z - .8)*.5;
    tilt = (da.xy*2.0 - 1.0)*.9;
  } else {
    float wide = style == 4 ? 1.15 : style == 2 ? 40.0 : 1.3, high = style == 4 ? .5 : style == 5 ? .42 : 40.0;
    if (style == 5) wide = .42;
    float row = floor(uv.y/high);
    float x = uv.x/wide + cgHash(vec2(row, 5.0))*(style == 5 ? 0.0 : 3.0), c = floor(x);
    vec3 h = cgHash3(vec2(c, row) + tone*13.0);
    float du = (.5 - abs(fract(x) - .5))*wide, dv = high < 30.0 ? (.5 - abs(fract(uv.y/high) - .5))*high : 9.0;
    float joint = max(cgLine(du, style == 4 ? .014 : .004, px.x), cgLine(dv, style == 4 ? .014 : .004, px.y));
    vec2 tc = vec2(uv.x, -uv.y)/2.2 + h.xy*7.0 + tone*3.1;
    vec4 t = textureGrad(swColor, vec3(tc, 9.0), dx/2.2, dy/2.2), d = textureGrad(swDetail, vec3(tc, 9.0), dx/2.2, dy/2.2);
    vec3 grain = mix(vec3(1.0), t.rgb/max(textureLod(swColor, vec3(.5, .5, 9.0), 16.0).rgb, vec3(.02)), .7);
    vec3 tint = style == 3 ? vec3(.075, .07, .068) : style == 5 ? vec3(.22, .36, .34) : style == 4 ? vec3(.54, .47, .36) : vec3(.66, .58, .45);
    col = tint*grain*(1.0 + (h.z - .5)*.16 + (tone - .5)*.18)*(1.0 - joint*.5);
    rough = (style == 3 ? .5 : .52) + (d.z - .48)*.7;
    tilt = (d.xy*2.0 - 1.0)*.35;
    if (style == 4) {
      // rusticated blocks: a deep chamfer round every stone and a tooled face
      float bu = (1.0 - smoothstep(0.0, .075, du))*sign(fract(x) - .5), bv = (1.0 - smoothstep(0.0, .075, dv))*sign(fract(uv.y/high) - .5);
      tilt += vec2(bu, bv)*.75*(1.0 - smoothstep(.03, .12, max(px.x, px.y)))
        + (textureLod(swNoise, uv*.9, 0.0).rg - .5)*.5*near;
    }
  }
  // weathering: broad stains, streaks running down from ledges, dust on top
  float big = textureLod(swNoise, (cgWorld.xz + cgWorld.y*.6)*.023, 0.0).r;
  col *= .86 + .28*big;
  float streak = smoothstep(.52, .8, textureLod(swNoise, vec2(uv.x*.21, uv.y*.012), 0.0).g)*(1.0 - smoothstep(.4, .9, up));
  col *= 1.0 - streak*.2*(1.0 - smoothstep(.04, .2, px.x));
  float mossNoise = textureLod(swNoise, uv*.27 + tone, 0.0).r;
  float moss = smoothstep(.62, .82, mossNoise + (1.0 - vData.x)*.3)*.6*step(-.2, up);
  col = mix(col, vec3(.085, .10, .03)*(.6 + .8*textureLod(swNoise, uv*1.7, 0.0).g), moss*(1.0 - smoothstep(.55, .95, vData.x))*.9);
  // water line: dark wet stone, a band of algae, weed below
  if (vData.y > -90.0) {
    float above = cgWorld.y - vData.y + (textureLod(swNoise, uv*.33, 0.0).g - .5)*.22;
    float wet = 1.0 - smoothstep(.04, .3, above);
    col *= mix(1.0, .48, wet);
    rough = mix(rough, .16, wet*.85);
    float algae = exp(-pow((above + .02)/.16, 2.0));
    col = mix(col, vec3(.045, .085, .014)*(.7 + .9*textureLod(swNoise, uv*1.3, 0.0).r), algae*.85);
    float deep = 1.0 - smoothstep(-.8, -.1, above);
    col = mix(col, col*vec3(.45, .72, .5), deep);
  }
  col *= mix(1.0, .66, swWet); rough = mix(rough, .12, swWet*.7*smoothstep(.2, .9, up));
  cgAlbedo = col; cgRough = clamp(rough, .08, 1.0); cgTilt = tilt; cgOpen = clamp(vData.x, 0.0, 1.0);
}`;

export const STONE_MAIN = /* glsl */`
  cgFrame(normal, vUvM);
  cgStone();
  diffuseColor.rgb = cgAlbedo;
  roughnessFactor = cgRough;
  metalnessFactor = 0.0;
  normal = normalize(normal + (cgT*cgTilt.x + cgB*cgTilt.y)*.6);
  totalEmissiveRadiance = vec3(0.0);`;

export const STONE_AO = /* glsl */`
  {
    float open = pow(cgOpen, 1.2);
    vec3 cavity = mix(vec3(.40, .30, .21), vec3(1.0), open);
    reflectedLight.indirectDiffuse *= cavity;
    reflectedLight.indirectSpecular *= mix(vec3(.25, .2, .15), vec3(1.0), open);
    reflectedLight.directDiffuse *= mix(1.0, cgOpen, .3);
    float upn = inverseTransformDirection(normal, viewMatrix).y;
    reflectedLight.indirectDiffuse += diffuseColor.rgb*swSunLight*vec3(1.0, .86, .66)*cavity*(.052*(.62 - .38*upn));
    // warm light of the lamps washing up the walls at night
    totalEmissiveRadiance += diffuseColor.rgb*vec3(1.0, .56, .24)*swGlowUniform.y*.05*(.4 + .6*cgOpen);
  }`;
