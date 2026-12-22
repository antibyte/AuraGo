/* Aura Drift - photographic ground: the splat material of the terrain and the detail layer of roads and walls.
 *
 * AD.groundMaterial(three, biomeId, look, q) -> { mat, files, ready, setWetness, setQuality, dispose }
 *   MeshStandardMaterial with vertex colours. Per biome three or four photographic layers (ground, verge,
 *   rock, snow) are mixed in the fragment shader: albedo = vertex colour * (texture / mean), so the palette
 *   keeps the mood and the photograph brings the structure. World space planar UVs for the ground (plus a
 *   rotated, larger second sample against tiling), biplanar projection for rock, a height aware blend so
 *   the edges of rock and gravel are crisp. Needs the attribute aGround = (distance to road edge, 1) on the
 *   mesh; foliage triangles carry y = 0 and keep their plain vertex colour.
 * AD.groundDetail(three, mat, opt) -> { files, ready, dispose }
 *   Adds a world space photographic layer (albedo ratio, normal, roughness) to a road or wall material.
 * The textures come from AD.surfaces (ref counted); a missing file leaves the 1x1 stand-in = flat mean. */
(function () {
    'use strict';
    const AD = window.AuraDriftCore;
    const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

    /* Used until the manifest has arrived: metres of one tile and the linear mean colour. */
    const FALLBACK = {
        grass: [4, 0.1416, 0.1789, 0.0469], forest: [4, 0.1071, 0.0952, 0.0409], gravel: [3, 0.364, 0.2923, 0.2377], sand: [4, 0.5772, 0.3266, 0.1234],
        sandstone: [12, 0.4372, 0.1758, 0.1016], cliff: [10, 0.2274, 0.2224, 0.2102], snow: [4, 0.6553, 0.6983, 0.787], salt: [8, 0.626, 0.5859, 0.5463],
        asphalt: [2, 0.2057, 0.2002, 0.1936], paving: [4, 0.2598, 0.2489, 0.2289], cinder: [4, 0.1186, 0.0967, 0.0802]
    };
    function info(name) {
        const m = AD.surfaces.meta(name), f = FALLBACK[name] || FALLBACK.cliff;
        return { metres: m ? m.metres : f[0], mean: m ? m.mean : [f[1], f[2], f[3]] };
    }
    const LAYERS = {
        alpine: { g: 'grass', v: 'gravel', r: 'cliff', s: 'snow' }, forest: { g: 'forest', v: 'gravel', r: 'cliff' },
        desert: { g: 'sand', v: 'gravel', r: 'sandstone' }, salt: { g: 'salt', v: 'gravel', r: 'sandstone' },
        glacier: { g: 'snow', v: 'gravel', r: 'cliff' }, industry: { g: 'cinder', v: 'gravel', r: 'cliff' },
        harbour: { g: 'cinder', v: 'paving' }, metro: { g: 'paving', v: 'gravel' }
    };
    /* How much of the absolute layer colour (not only its structure) replaces the vertex colour: G, V, R, S. */
    const PULL = { alpine: [0.1, 0.4, 0.5, 0], forest: [0.05, 0.4, 0.5, 0], desert: [0.1, 0.3, 0.45, 0], salt: [0.1, 0.25, 0.4, 0], glacier: [0.05, 0.35, 0.4, 0], industry: [0.1, 0.3, 0.4, 0], harbour: [0.1, 0.35, 0, 0], metro: [0.15, 0.3, 0, 0] };

    const GLSL_COMMON = `
uniform vec4 uAgSc, uAgAbs, uAgCfg;
uniform vec3 uAgMean[4];
varying vec3 vAgW; varying vec3 vAgN; varying vec2 vAgG;
float agLum(vec3 c){ return dot(c, vec3(.2126, .7152, .0722)); }
float agH(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float agN(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(agH(i), agH(i + vec2(1., 0.)), f.x), mix(agH(i + vec2(0., 1.)), agH(i + vec2(1., 1.)), f.x), f.y); }
float agBlend(float m, float ha, float hb){ float a = ha + (1. - m), b = hb + m, d = max(a, b) - .22; a = max(a - d, 0.); b = max(b - d, 0.); return b / (a + b + 1e-4); }
vec3 agCh(vec3 r, float k){ r = clamp(r, .12, 2.6); return mix(vec3(agLum(r)), r, k); }
vec2 agUV(int a, vec3 p, float s){ return a == 0 ? vec2(-s * p.z, p.y) : (a == 1 ? vec2(p.x, -p.z) : vec2(s * p.x, p.y)); }
vec3 agDNf(int a, vec2 t, float s){ return a == 0 ? vec3(0., t.y, -s * t.x) : (a == 1 ? vec3(t.x, 0., -t.y) : vec3(s * t.x, t.y, 0.)); }
`;
    const VERT_DECL = 'attribute vec2 aGround; varying vec3 vAgW; varying vec3 vAgN; varying vec2 vAgG;\n';
    const VERT_SET = 'vAgW = (modelMatrix * vec4(transformed, 1.)).xyz; vAgN = normalize(mat3(modelMatrix) * objectNormal); vAgG = aGround;\n';

    /* Terrain fragment body (replaces map_fragment). */
    const TERRAIN_MAP = `
vec3 agP = vAgW, agNg = normalize(vAgN), agDx = dFdx(vAgW), agDy = dFdy(vAgW);
float agDist = length(vViewPosition);
float agFar = smoothstep(130., 380., agDist), agFar2 = smoothstep(450., 1000., agDist);
vec3 agTint = vec3(1.), agRat = vec3(1.), agDNw = vec3(0.);
float agRel = 1.;
if (vAgG.y > .5 && agDist < 980.) {
  vec2 xz = agP.xz;
  float nL = agN(xz * .043), nM = agN(xz * .16 + 9.1);
  float sl = length(agNg.xz) / max(agNg.y, .05);
  vec3 vc = max(vColor.rgb, vec3(.02));
  float vl = agLum(vc);
  float ch = uAgCfg.w;
  /* ground: planar world UVs plus a rotated, larger second sample against visible tiling */
  vec2 uG = vec2(xz.x, -xz.y) * uAgSc.x, gx = vec2(agDx.x, -agDx.z) * uAgSc.x, gy = vec2(agDy.x, -agDy.z) * uAgSc.x;
  vec2 uM = vec2(.8 * uG.x - .6 * uG.y, .6 * uG.x + .8 * uG.y) * .17 + vec2(.37, .71);
  vec2 mx = vec2(.8 * gx.x - .6 * gx.y, .6 * gx.x + .8 * gx.y) * .17, my = vec2(.8 * gy.x - .6 * gy.y, .6 * gy.x + .8 * gy.y) * .17;
  vec3 aG = textureGrad(uAgG, uG, gx, gy).rgb, aM = textureGrad(uAgG, uM, mx, my).rgb;
  float wm = clamp(smoothstep(.25, .75, nL) * .6 + agFar, 0., 1.);
  vec3 rG = agCh(mix(aG, aM, wm) / uAgMean[0], ch);
  float relG = 1.;
  vec3 dG = vec3(0.);
  #ifdef AG_NORMALS
  vec3 nG = textureGrad(uAgGn, uG, gx, gy).rgb;
  relG = mix(1., nG.b / .86, .85);
  dG = agDNf(1, nG.rg * 2. - 1., 1.);
  #endif
  float wS = 0.;
  #ifdef AG_SNOW
  wS = smoothstep(uAgCfg.y, uAgCfg.y + 36., agP.y + (nL - .5) * 34.) * (1. - smoothstep(.75, 1.15, sl + (nM - .5) * .2));
  if (wS > .01) {
    vec3 rS = agCh(textureGrad(uAgS, uG * uAgSc.w / uAgSc.x, gx * uAgSc.w / uAgSc.x, gy * uAgSc.w / uAgSc.x).rgb / uAgMean[3], ch);
    float wsb = agBlend(wS, agLum(rG) * .5, agLum(rS) * .5);
    rG = mix(rG, rS, wsb);
    #ifdef AG_NORMALS
    vec3 nS = textureGrad(uAgSn, uG * uAgSc.w / uAgSc.x, gx * uAgSc.w / uAgSc.x, gy * uAgSc.w / uAgSc.x).rgb;
    dG = mix(dG, agDNf(1, nS.rg * 2. - 1., 1.), wsb);
    relG = mix(relG, mix(1., nS.b / .86, .85), wsb);
    #endif
  }
  #endif
  /* verge: gravel along the road edge, with a broken up border */
  float e = vAgG.x;
  float thr = 5. + (nM - .5) * 5. + (agN(xz * .9) - .5) * 2.5;
  float mV = 1. - smoothstep(thr - 1.5, thr + 1.5, e);
  float wVb = 0., wRb = 0.;
  vec3 rV = rG, rR = rG;
  float relV = 1., relR = 1.;
  vec3 dV = vec3(0.), dR = vec3(0.);
  if (mV > .02 && agFar < .99) {
    vec2 uV = vec2(xz.x, -xz.y) * uAgSc.y, vx = vec2(agDx.x, -agDx.z) * uAgSc.y, vy = vec2(agDy.x, -agDy.z) * uAgSc.y;
    rV = agCh(textureGrad(uAgV, uV, vx, vy).rgb / uAgMean[1], ch);
    wVb = agBlend(mV, agLum(rG) * .5, agLum(rV) * .5);
    #ifdef AG_NORMALS
    vec3 nV = textureGrad(uAgVn, uV, vx, vy).rgb;
    dV = agDNf(1, nV.rg * 2. - 1., 1.); relV = mix(1., nV.b / .86, .85);
    #endif
  }
  float rkV = 0.;
  #ifdef AG_ROCK
  rkV = smoothstep(uAgCfg.x, uAgCfg.x + .3, sl + (agN(xz / 6.5 + 5.) - .5) * .3);
  if (rkV > .02 && agFar < .99) {
    vec3 an = abs(agNg);
    int a0 = 2, a1 = 0;
    if (an.x > an.y && an.x > an.z) { a0 = 0; a1 = an.y > an.z ? 1 : 2; }
    else if (an.y > an.z) { a0 = 1; a1 = an.x > an.z ? 0 : 2; }
    else { a0 = 2; a1 = an.x > an.y ? 0 : 1; }
    vec3 sg = vec3(agNg.x < 0. ? -1. : 1., 1., agNg.z < 0. ? -1. : 1.);
    float s0 = sg[a0], s1 = sg[a1];
    vec2 u0 = agUV(a0, agP, s0) * uAgSc.z, g0x = agUV(a0, agDx, s0) * uAgSc.z, g0y = agUV(a0, agDy, s0) * uAgSc.z;
    vec3 c0 = textureGrad(uAgR, u0, g0x, g0y).rgb;
    vec3 col = c0;
    #ifdef AG_NORMALS
    vec2 u1 = agUV(a1, agP, s1) * uAgSc.z, g1x = agUV(a1, agDx, s1) * uAgSc.z, g1y = agUV(a1, agDy, s1) * uAgSc.z;
    vec3 c1 = textureGrad(uAgR, u1, g1x, g1y).rgb;
    float b0 = clamp((an[a0] - .5773) / .4227, 0., 1.), b1 = clamp((an[a1] - .5773) / .4227, 0., 1.);
    b0 = b0 * b0 + .02; b1 = b1 * b1 + .02;
    float bs = b0 / (b0 + b1);
    col = mix(c1, c0, bs);
    vec3 n0 = textureGrad(uAgRn, u0, g0x, g0y).rgb, n1 = textureGrad(uAgRn, u1, g1x, g1y).rgb;
    dR = mix(agDNf(a1, n1.rg * 2. - 1., s1), agDNf(a0, n0.rg * 2. - 1., s0), bs);
    relR = mix(1., mix(n1.b, n0.b, bs) / .86, .85);
    #endif
    rR = agCh(col / uAgMean[2], ch);
    wRb = agBlend(rkV, agLum(mix(rG, rV, wVb)) * .5, agLum(rR) * .5);
  }
  #endif
  float wV = wVb * (1. - wRb), wG = 1. - wRb - wV;
  agRat = mix(mix(rG, rV, wVb), rR, wRb);
  agRel = relG * wG + relV * wV + relR * wRb;
  agDNw = dG * wG + dV * wV + dR * wRb;
  /* the layer colour pulls the palette a little towards the real rock / gravel */
  vec3 tR = uAgMean[2] * (vl / agLum(uAgMean[2])) / vc, tV = uAgMean[1] * (vl / agLum(uAgMean[1])) / vc, tG = uAgMean[0] * (vl / agLum(uAgMean[0])) / vc;
  float keep = 1. - agFar;
  agTint = mix(vec3(1.), clamp(tG, .35, 3.), uAgAbs.x * wG * keep) * mix(vec3(1.), clamp(tV, .35, 3.), uAgAbs.y * wV * keep) * mix(vec3(1.), clamp(tR, .35, 3.), uAgAbs.z * wRb * keep);
  #ifdef AG_ROCK
  agTint *= mix(vec3(1.), clamp(uAgRockCol / vc, .3, 3.), max(wRb - rkV, 0.) * keep * .8);
  #endif
  #ifdef AG_HARBOUR
  float wet = smoothstep(-.55, -5., agP.y);
  agRat = mix(agRat, vec3(1.), wet); agRel = mix(agRel, .3, wet); agDNw *= 1. - wet;
  #endif
  agRat = mix(agRat, rG, agFar);
  agRat = mix(agRat, vec3(1.), agFar2);
  agRat *= (.93 + .14 * nL + .05 * (nM - .5)) * vec3(1. + .05 * (nL - .5), 1., 1. - .05 * (nL - .5));
  agDNw *= uAgCfg.z * (1. - smoothstep(40., 220., agDist));
  agRel = mix(agRel, 1., agFar);
  #ifdef AG_CITY
  {
    /* concrete plates with joints, drain grates and a wet kerb stone along the road */
    float fw = fwidth(xz.x) + fwidth(xz.y) + .002;
    float near = 1. - smoothstep(40., 130., agDist);
    vec2 pc = vec2(.966 * xz.x - .259 * xz.y, .259 * xz.x + .966 * xz.y) / 2.6;
    vec2 jf = abs(fract(pc) - .5);
    float joint = smoothstep(.5 - .012 - fw * .4, .5 - .004, max(jf.x, jf.y)) * near;
    agTint *= (.86 + .28 * agH(floor(pc))) * (1. - .55 * joint);
    float kerb = 1. - smoothstep(.55, .62, e);
    float kj = smoothstep(.46, .49, abs(fract((xz.x + xz.y) * .62) - .5));
    agTint = mix(agTint, agTint * (1.45 - .7 * kj), kerb * near);
    float gutter = smoothstep(.62, .68, e) * (1. - smoothstep(1.08, 1.14, e)) * near;
    float grate = gutter * step(.86, agN(floor(xz * .45) + .5));
    float slot = step(.5, fract((xz.x - xz.y) * 6.));
    agTint *= (1. - .35 * gutter) * (1. - grate * (.35 + .5 * slot));
    float pool = smoothstep(.62, .84, agN(xz * .23 + 4.) * .7 + agN(xz * .9) * .3 + gutter * .25);
    float wetG = clamp(.4 + pool * .6 + kerb * .3, 0., 1.);
    agRel = mix(agRel, mix(.72, .34, pool), wetG * (1. - agFar));
    agTint *= 1. - .34 * wetG;
    agDNw *= 1. - pool;
  }
  #endif
  #ifdef AG_SALT
  if (agDist < 90.) {
    /* the polygon crust of a dry lake: raised light ridges between the plates */
    vec2 pc = xz / 1.7, ic = floor(pc), fc = fract(pc);
    float f1 = 9., f2 = 9.;
    for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
      vec2 g = vec2(float(i), float(j));
      vec2 p = g + vec2(agH(ic + g), agH(ic + g + 19.19)) * .85 - fc;
      float d = dot(p, p);
      if (d < f1) { f2 = f1; f1 = d; } else if (d < f2) f2 = d;
    }
    float ridge = 1. - smoothstep(.02, .13, sqrt(f2) - sqrt(f1));
    float near = (1. - smoothstep(35., 90., agDist)) * smoothstep(.2, 1.6, e);
    agTint *= 1. + (ridge * .34 - (1. - ridge) * .07 * sqrt(f1)) * near;
    agRel *= 1. - .2 * ridge * near;
  }
  #endif
}
diffuseColor.rgb *= agRat * agTint;
#ifdef AG_CITY
/* neutral concrete instead of the blue violet of the night palette */
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(agLum(diffuseColor.rgb)) * vec3(1., 1., 1.02), .72) * .8;
#endif
`;

    function sampler(files, T, file, aniso) { const t = AD.surfaces.get(T, file, { aniso: aniso || 8 }); files.push(t); return t; }

    AD.groundMaterial = function (T, biomeId, look, q) {
        const layer = LAYERS[biomeId] || LAYERS.alpine, pull = PULL[biomeId] || PULL.alpine;
        const pal = AD.terrainPalette(biomeId, look), cp = pal.p;
        const st = { rich: !!(q && q.casters >= 2), night: !!look.night };
        const names = [layer.g, layer.v || layer.g, layer.r || layer.g, layer.s || layer.g];
        const has = { rock: !!layer.r && cp.rock < 5, snow: !!layer.s && !!cp.snow, harbour: biomeId === 'harbour', city: biomeId === 'harbour' || biomeId === 'metro', salt: biomeId === 'salt' };
        const owned = [];
        const files = names.map((n, i) => ({ n: n, map: sampler(owned, T, n + '.webp'), nr: null }));
        const nrOf = i => files[i].nr || (files[i].nr = sampler(owned, T, names[i] + '-n.webp'));
        if (st.rich) for (let i = 0; i < 4; i++) nrOf(i);
        const fileList = () => {
            const used = [layer.g, layer.v || layer.g].concat(has.rock ? [layer.r] : [], has.snow ? [layer.s] : []);
            return Array.from(new Set(used)).reduce((l, n) => l.concat(st.rich ? [n + '.webp', n + '-n.webp'] : [n + '.webp']), []);
        };
        const V3 = () => new T.Vector3();
        const U = {
            uAgG: { value: files[0].map }, uAgV: { value: files[1].map }, uAgR: { value: files[2].map }, uAgS: { value: files[3].map },
            uAgGn: { value: files[0].nr }, uAgVn: { value: files[1].nr }, uAgRn: { value: files[2].nr }, uAgSn: { value: files[3].nr },
            uAgMean: { value: [V3(), V3(), V3(), V3()] }, uAgSc: { value: new T.Vector4() }, uAgAbs: { value: new T.Vector4(pull[0], pull[1], pull[2], pull[3]) },
            uAgCfg: { value: new T.Vector4(cp.rock, cp.snow || 9999, 1, st.night ? 0.3 : 0.45) }, uAgRockCol: { value: new T.Vector3(pal.rock[0], pal.rock[1], pal.rock[2]) }
        };
        function syncMeta() {
            names.forEach((n, i) => { const m = info(n); U.uAgMean.value[i].set(m.mean[0], m.mean[1], m.mean[2]); U.uAgSc.value.setComponent(i, 1 / m.metres); });
        }
        syncMeta();
        AD.surfaces.manifest().then(syncMeta);
        const BASE_ROUGH = { glacier: 0.64, salt: 0.70, harbour: 0.80, forest: 0.84 };
        const baseRough = BASE_ROUGH[biomeId] || 0.90;
        const rule = AD.TERRAIN[biomeId] || {};
        const mat = new T.MeshStandardMaterial({
            vertexColors: true, roughness: baseRough, metalness: 0, side: T.DoubleSide,
            polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 2
        });
        U.uAgCfg.value.z = rule.kind === 'flat' && !rule.water ? 0.7 : 1;
        const flags = () => (st.rich ? 'N' : 'L') + (has.rock ? 'R' : '') + (has.snow ? 'S' : '') + (has.harbour ? 'H' : '') + (has.city ? 'C' : '') + (has.salt ? 'P' : '');
        mat.onBeforeCompile = shader => {
            Object.assign(shader.uniforms, U);
            const defs = (st.rich ? '#define AG_NORMALS\n' : '') + (has.rock ? '#define AG_ROCK\n' : '') + (has.snow ? '#define AG_SNOW\n' : '') + (has.harbour ? '#define AG_HARBOUR\n' : '') +
                (has.city && st.rich ? '#define AG_CITY\n' : '') + (has.salt && st.rich ? '#define AG_SALT\n' : '');
            shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\n' + VERT_DECL).replace('#include <begin_vertex>', '#include <begin_vertex>\n' + VERT_SET);
            let frag = defs + shader.fragmentShader.replace('#include <common>', '#include <common>\n' + 'uniform sampler2D uAgG, uAgV, uAgR, uAgS, uAgGn, uAgVn, uAgRn, uAgSn;\nuniform vec3 uAgRockCol;\n' + GLSL_COMMON);
            frag = frag.replace('#include <map_fragment>', TERRAIN_MAP);
            if (st.rich) frag = frag.replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(roughness * agRel, .04, 1.);')
                .replace('#include <normal_fragment_maps>', 'normal = normalize(normal + mat3(viewMatrix) * agDNw);');
            shader.fragmentShader = frag;
        };
        mat.customProgramCacheKey = () => 'agground:' + flags();
        return {
            mat: mat,
            ready: () => AD.surfaces.ready(fileList()),
            setWetness(w) { mat.roughness = baseRough + (0.48 - baseRough) * w; mat.color.setScalar(1 + (0.78 - 1) * w); },
            setQuality(next) {
                const rich = !!(next && next.casters >= 2);
                if (rich === st.rich) return;
                st.rich = rich;
                if (rich) for (let i = 0; i < 4; i++) { const t = nrOf(i); U[['uAgGn', 'uAgVn', 'uAgRn', 'uAgSn'][i]].value = t; }
                mat.needsUpdate = true;
            },
            dispose() { mat.dispose(); for (const t of owned) AD.surfaces.release(t); owned.length = 0; }
        };
    };

    /* ---- road and wall detail -------------------------------------------------------------------------- */
    const DETAIL_MAP = `
vec3 agP = vAgW, agNg = normalize(vAgN), agDx = dFdx(vAgW), agDy = dFdy(vAgW);
float agDist = length(vViewPosition);
float agFade = 1. - smoothstep(uAgFd.x, uAgFd.y, agDist);
float agRel = 1.;
vec3 agDNw = vec3(0.);
#include <map_fragment>
if (agFade > .002) {
  vec3 rr;
  float sc = uAgSc.x;
  #ifdef AG_BI
  vec3 an = abs(agNg);
  int a0 = 2, a1 = 0;
  if (an.x > an.y && an.x > an.z) { a0 = 0; a1 = an.y > an.z ? 1 : 2; }
  else if (an.y > an.z) { a0 = 1; a1 = an.x > an.z ? 0 : 2; }
  else { a0 = 2; a1 = an.x > an.y ? 0 : 1; }
  vec3 sg = vec3(agNg.x < 0. ? -1. : 1., 1., agNg.z < 0. ? -1. : 1.);
  float s0 = sg[a0], s1 = sg[a1];
  vec2 u0 = agUV(a0, agP, s0) * sc, g0x = agUV(a0, agDx, s0) * sc, g0y = agUV(a0, agDy, s0) * sc;
  vec2 u1 = agUV(a1, agP, s1) * sc, g1x = agUV(a1, agDx, s1) * sc, g1y = agUV(a1, agDy, s1) * sc;
  float b0 = clamp((an[a0] - .5773) / .4227, 0., 1.), b1 = clamp((an[a1] - .5773) / .4227, 0., 1.);
  b0 = b0 * b0 + .02; b1 = b1 * b1 + .02;
  float bs = b0 / (b0 + b1);
  rr = mix(textureGrad(uAgD, u1, g1x, g1y).rgb, textureGrad(uAgD, u0, g0x, g0y).rgb, bs) / uAgMean;
  #ifdef AG_NORMALS
  vec3 n0 = textureGrad(uAgDn, u0, g0x, g0y).rgb, n1 = textureGrad(uAgDn, u1, g1x, g1y).rgb;
  agDNw = mix(agDNf(a1, n1.rg * 2. - 1., s1), agDNf(a0, n0.rg * 2. - 1., s0), bs);
  agRel = mix(1., mix(n1.b, n0.b, bs) / uAgFd.z, .85);
  #endif
  #else
  vec2 uG = vec2(agP.x, -agP.z) * sc, gx = vec2(agDx.x, -agDx.z) * sc, gy = vec2(agDy.x, -agDy.z) * sc;
  vec2 uM = vec2(.8 * uG.x - .6 * uG.y, .6 * uG.x + .8 * uG.y) * .17 + vec2(.37, .71);
  vec2 mx = vec2(.8 * gx.x - .6 * gx.y, .6 * gx.x + .8 * gx.y) * .17, my = vec2(.8 * gy.x - .6 * gy.y, .6 * gy.x + .8 * gy.y) * .17;
  float wm = smoothstep(.3, .7, agN(agP.xz * .09)) * .6;
  rr = mix(textureGrad(uAgD, uG, gx, gy).rgb, textureGrad(uAgD, uM, mx, my).rgb, wm) / uAgMean;
  #ifdef AG_NORMALS
  vec3 nn = textureGrad(uAgDn, uG, gx, gy).rgb;
  agDNw = agDNf(1, nn.rg * 2. - 1., 1.);
  agRel = mix(1., nn.b / uAgFd.z, .85);
  #endif
  #endif
  rr = agCh(rr, uAgCfg.x);
  rr = pow(rr, vec3(uAgCfg.y));
  /* worn paint: the aggregate shows through bright lines */
  float lineM = smoothstep(.3, .6, agLum(diffuseColor.rgb)) * uAgCfg.w;
  float chip = smoothstep(.55, 1.15, agLum(rr));
  rr *= mix(1., mix(.5, 1.1, chip), lineM);
  diffuseColor.rgb *= mix(vec3(1.), rr, agFade);
  agDNw *= uAgCfg.z * agFade;
  agRel = mix(1., agRel, agFade);
}
`;

    /* opt: { name, metres, bi, normals, chroma, contrast, normal, fade:[near,far], lineWear, rough }; wetness: aura-drift-wet.js */
    AD.groundDetail = function (T, mat, opt) {
        const m = info(opt.name), metres = opt.metres || m.metres, owned = [];
        const alb = AD.surfaces.get(T, opt.name + '.webp', { aniso: 8 });
        owned.push(alb);
        const nr = opt.normals ? AD.surfaces.get(T, opt.name + '-n.webp', { aniso: 8 }) : null;
        if (nr) owned.push(nr);
        const U = {
            uAgD: { value: alb }, uAgDn: { value: nr }, uAgMean: { value: new T.Vector3(m.mean[0], m.mean[1], m.mean[2]) }, uAgSc: { value: new T.Vector4(1 / metres, 0, 0, 0) },
            uAgFd: { value: new T.Vector3(opt.fade ? opt.fade[0] : 30, opt.fade ? opt.fade[1] : 110, opt.name === 'snow' ? 0.62 : (opt.name === 'asphalt' ? 0.84 : 0.88)) },
            uAgCfg: { value: new T.Vector4(opt.chroma === undefined ? 0.4 : opt.chroma, opt.contrast || 1, opt.normal === undefined ? 1 : opt.normal, opt.lineWear || 0) }
        };
        AD.surfaces.manifest().then(() => { const k = info(opt.name); U.uAgMean.value.set(k.mean[0], k.mean[1], k.mean[2]); if (!opt.metres) U.uAgSc.value.x = 1 / k.metres; });
        const flags = (opt.bi ? 'B' : 'P') + (opt.normals ? 'N' : '');
        const own = Object.prototype.hasOwnProperty.call(mat, 'customProgramCacheKey');
        const prevKey = own ? mat.customProgramCacheKey : null, prevText = own ? '' : String(mat.onBeforeCompile);
        const prev = mat.onBeforeCompile;
        mat.onBeforeCompile = (shader, renderer) => {
            Object.assign(shader.uniforms, U);
            const defs = (opt.bi ? '#define AG_BI\n' : '') + (opt.normals ? '#define AG_NORMALS\n' : '');
            shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vAgW; varying vec3 vAgN; varying vec2 vAgG;\n')
                .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + VERT_SET.replace('vAgG = aGround;', 'vAgG = vec2(0., 1.);'));
            let frag = defs + shader.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D uAgD, uAgDn;\nuniform vec3 uAgMean, uAgFd;\n' + GLSL_COMMON.replace('uniform vec4 uAgSc, uAgAbs, uAgCfg;\nuniform vec3 uAgMean[4];\n', 'uniform vec4 uAgSc, uAgCfg;\n'));
            frag = frag.replace('#include <map_fragment>', DETAIL_MAP);
            if (opt.normals) {
                frag = frag.replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = clamp(roughnessFactor * agRel, .03, 1.);')
                    .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize(normal + mat3(viewMatrix) * agDNw);');
            }
            shader.fragmentShader = frag;
            if (prev) prev(shader, renderer);
        };
        mat.customProgramCacheKey = () => (prevKey ? prevKey.call(mat) : prevText) + '|agd:' + flags;
        mat.needsUpdate = true;
        return {
            ready: () => AD.surfaces.ready([opt.name + '.webp'].concat(nr ? [opt.name + '-n.webp'] : [])),
            setNormals(on) { U.uAgDn.value = on ? nr : null; },
            dispose() { for (const t of owned) AD.surfaces.release(t); owned.length = 0; }
        };
    };
    AD.groundDetail.sstep = sstep;
    AD.groundDetail.fallback = FALLBACK; /* checked against manifest.json by scripts/test-aura-drift-surfaces.mjs */
})();
