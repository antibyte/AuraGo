/* Aura Drift - post processing for the three.js renderer (section 4, T4.2).
 *
 * Pipeline (tier gl.post): RenderPass into a HalfFloat target (MSAA from gl.msaa, depth texture on the tiers
 * with gl.ao or gl.lens) -> depth pass (half resolution AO, sun shafts, lamp streak; no swap) -> GTAO (ultra)
 * -> bloom (soft shoulder high pass) -> final grade pass (applies AO and lens) -> OutputPass (tone mapping + sRGB) -> SMAA or FXAA.
 * The grade pass does biome colour grading, vignette, nitro radial blur, impact aberration,
 * black hole lens warps and low health desaturation, all in linear HDR space with texture lookups
 * only (no hash noise). Low tier reports available:true, enabled:false and renders directly.
 * ShaderPass clones its uniforms, so every write goes to pass.uniforms. */
(function () {
    'use strict';
    const AD = window.AuraDriftCore;
    const clamp = AD.clamp;

    /* ---- depth based extras (gl.ao 'half', gl.lens) -------------------------------------------------------
       AO is computed at half resolution from the depth of the beauty pass (12 taps, own normals from the depth),
       blurred once, and multiplied in by the grade pass with a depth aware upsample. The lens pass (quarter
       resolution) makes screen space light shafts toward the visible sun from the depth (sky pixels around the
       sun seen through gaps) and an anamorphic streak from the very bright pixels. */
    const QUAD_VERT = 'varying vec2 vUv;\nvoid main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
    const DEPTH_GLSL = [
        'uniform sampler2D tDepth; uniform vec2 uNF; uniform vec2 uProj;',
        'float linZ(vec2 uv) { float d = textureLod(tDepth, uv, 0.0).r; return (uNF.x * uNF.y) / ((uNF.y - uNF.x) * d - uNF.y); }',
        'vec3 viewPos(vec2 uv, float z) { return vec3((uv * 2.0 - 1.0) * (-z) / uProj, z); }'
    ].join('\n');
    const AO_FRAG = [
        DEPTH_GLSL, 'uniform vec2 uTexel; uniform float uRadius; uniform float uPx; varying vec2 vUv;',
        'void main() {',
        '  float d0 = textureLod(tDepth, vUv, 0.0).r;',
        '  if (d0 >= 0.99999) { gl_FragColor = vec4(1.0, 0.0, 0.0, 1.0); return; }',
        '  float z0 = linZ(vUv);',
        '  vec3 P = viewPos(vUv, z0);',
        '  vec2 e = uTexel * 1.5;',
        '  float zl = linZ(vUv - vec2(e.x, 0.0)), zr = linZ(vUv + vec2(e.x, 0.0)), zd = linZ(vUv - vec2(0.0, e.y)), zu = linZ(vUv + vec2(0.0, e.y));',
        '  vec3 dx = abs(zl - z0) < abs(zr - z0) ? P - viewPos(vUv - vec2(e.x, 0.0), zl) : viewPos(vUv + vec2(e.x, 0.0), zr) - P;',
        '  vec3 dy = abs(zd - z0) < abs(zu - z0) ? P - viewPos(vUv - vec2(0.0, e.y), zd) : viewPos(vUv + vec2(0.0, e.y), zu) - P;',
        '  vec3 N = normalize(cross(dx, dy));',
        '  if (N.z < 0.0) N = -N;',
        '  float rPx = clamp(uRadius * uPx / (-z0), 3.0, 48.0);',
        '  float rot = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * 6.2831853;',
        '  float occ = 0.0;',
        '  for (int i = 0; i < 12; i++) {',
        '    float fi = float(i) + 0.5;',
        '    float a = fi * 2.399963 + rot;',
        '    float r = sqrt(fi / 12.0) * rPx;',
        '    vec2 suv = vUv + vec2(cos(a), sin(a)) * r * uTexel;',
        '    float zs = linZ(suv);',
        '    vec3 v = viewPos(suv, zs) - P;',
        '    float vv = dot(v, v);',
        '    float fall = clamp(1.0 - vv / (uRadius * uRadius), 0.0, 1.0);',
        '    occ += max(dot(v, N) * inversesqrt(vv + 1e-4) - 0.12, 0.0) * fall;',
        '  }',
        '  float ao = 1.0 - clamp(occ / 12.0 * 4.2, 0.0, 0.85);',
        '  ao = mix(ao, 1.0, smoothstep(40.0, 120.0, -z0));',
        '  gl_FragColor = vec4(ao, -z0, 0.0, 1.0);',
        '}'
    ].join('\n');
    const AOBLUR_FRAG = [
        'uniform sampler2D tAO; uniform vec2 uTexel; varying vec2 vUv;',
        'void main() {',
        '  vec2 c = texture2D(tAO, vUv).rg;',
        '  float sum = c.r * 2.0, w = 2.0;',
        '  for (int i = 0; i < 4; i++) {',
        '    vec2 o = vec2(i < 2 ? -1.0 : 1.0, (i == 0 || i == 2) ? -1.0 : 1.0) * 1.0 * uTexel;',
        '    vec2 t = textureLod(tAO, vUv + o, 0.0).rg;',
        '    float wt = 1.0 / (1.0 + abs(t.g - c.g) / max(c.g, 0.5) * 40.0);',
        '    sum += t.r * wt; w += wt;',
        '  }',
        '  gl_FragColor = vec4(sum / w, c.g, 0.0, 1.0);',
        '}'
    ].join('\n');
    /* Screen space reflection of the wet road (half resolution). The alpha of the beauty target holds 1 - mirror
       strength; the pass marches the reflected ray through the depth buffer (24 growing steps, 4 bisections),
       smears the hit vertically by the roughness and writes colour * fresnel. The composite quad blends it into
       the beauty target with the destination alpha, so only the road receives it and silhouettes stay exact.
       Wet asphalt smears reflections vertically (more the rougher it is), and the grain breaks them up in world
       space so they stay put while the car moves. A ray that leaves the screen fades out softly; there the
       analytic lamp streaks of aura-drift-wet.js carry the picture. */
    const SSR_FRAG = [
        DEPTH_GLSL, 'uniform sampler2D tColor; uniform vec3 uUpV; uniform float uK; uniform mat4 uCamW; varying vec2 vUv;',
        'vec2 toUv(vec3 Q) { return vec2(Q.x * uProj.x, Q.y * uProj.y) / (-Q.z) * 0.5 + 0.5; }',
        'void main() {',
        '  gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0);',
        '  float m = 1.0 - textureLod(tColor, vUv, 0.0).a;',
        '  if (m < 0.02 || textureLod(tDepth, vUv, 0.0).r >= 0.99999) return;',
        '  float z0 = linZ(vUv); vec3 P = viewPos(vUv, z0);',
        '  vec3 V = normalize(P); vec3 N = normalize(uUpV); vec3 R = reflect(V, N);',
        '  if (R.z > -0.02) return;',
        '  float F = 0.06 + 0.94 * pow(1.0 - clamp(dot(N, -V), 0.0, 1.0), 4.0);',
        '  float jit = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));',
        '  float t = 0.3, stepL = 0.3 + 0.3 * jit, prevT = 0.0, hitT = 0.0; bool hit = false; vec2 huv = vec2(0.0);',
        '  for (int i = 0; i < 24; i++) {',
        '    prevT = t; t += stepL; stepL *= 1.24;',
        '    vec3 Q = P + R * t; if (Q.z > -0.3) break;',
        '    vec2 q = toUv(Q); if (q.x < -0.02 || q.x > 1.02 || q.y > 1.0 || q.y < 0.0) break;',
        '    float d = linZ(q) - Q.z;',
        '    if (d > 0.0 && d < 0.5 + t * 0.06) { hit = true; hitT = t; huv = q; break; }',
        '  }',
        '  if (!hit) {',
        '    vec3 Qf = P + R * 70.0; if (Qf.z > -0.3) return;',
        '    huv = toUv(Qf); hitT = 70.0;',
        '  } else {',
        '  float lo = prevT, hi = hitT;',
        '  for (int j = 0; j < 4; j++) { float mid = 0.5 * (lo + hi); vec3 Q = P + R * mid; vec2 q = toUv(Q); if (linZ(q) - Q.z > 0.0) { hi = mid; huv = q; } else lo = mid; }',
        '  }',
        /* soft screen edges: a reflection just outside the picture fades instead of ending on a line */
        '  float edge = smoothstep(-0.02, 0.1, huv.x) * smoothstep(1.02, 0.9, huv.x) * smoothstep(-0.02, 0.06, huv.y) * smoothstep(1.06, 0.88, huv.y);',
        '  if (edge <= 0.0) return;',
        '  float rough = clamp(1.0 - m, 0.0, 1.0);',
        '  vec3 W = (uCamW * vec4(P, 1.0)).xyz;',
        '  vec2 wob = vec2(sin(W.x * 7.3 + sin(W.z * 3.1) * 2.0) + sin(W.z * 13.7 - W.x * 4.9), sin(W.z * 8.9 + sin(W.x * 2.7) * 2.0) + sin(W.x * 11.3 + W.z * 6.1));',
        '  huv += wob * vec2(0.0035, 0.007) * (0.12 + rough) / (1.0 - z0 * 0.06);',
        /* the longer the reflected ray and the rougher the film, the longer the vertical streak */
        '  float spread = (0.006 + rough * 0.15) * clamp(hitT / 22.0, 0.25, 1.0);',
        '  vec3 col = vec3(0.0); float ws = 0.0;',
        '  for (int k = 0; k < 11; k++) {',
        '    float f = (float(k) + jit - 5.5) / 5.5;',
        '    float w = exp(-f * f * 2.2);',
        '    vec2 q = clamp(huv + vec2(f * spread * 0.05 * (fract(jit * 7.0 + float(k) * 0.37) - 0.5), f * spread), vec2(0.001), vec2(0.999));',
        '    vec3 s = min(textureLod(tColor, q, 0.0).rgb, vec3(3.5));',
        /* lights keep their length in a streak, dim surroundings do not wash it out */
        '    w *= 0.35 + dot(s, vec3(0.2126, 0.7152, 0.0722));',
        '    col += s * w; ws += w;',
        '  }',
        '  col /= ws;',
        '  float far = 1.0 - smoothstep(90.0, 220.0, hitT);',
        '  vec3 r = col * F * edge * far * uK * (hit ? 1.0 : 0.85);',
        /* a low sun or a white billboard must not burn a hole into the road */
        '  gl_FragColor = vec4(r / (1.0 + max(dot(r, vec3(0.2126, 0.7152, 0.0722)) - 0.45, 0.0) * 1.3), 1.0);',
        '}'
    ].join('\n');
    const SSRC_FRAG = 'uniform sampler2D tSsr; varying vec2 vUv;\nvoid main() { gl_FragColor = vec4(texture2D(tSsr, vUv).rgb, 1.0); }';
    const BRIGHT_FRAG = [
        'uniform sampler2D tColor; uniform vec2 uTexel; uniform float uThr; varying vec2 vUv;',
        'void main() {',
        '  vec3 s = vec3(0.0);',
        '  for (int i = 0; i < 4; i++) {',
        '    vec2 o = vec2(i < 2 ? -1.0 : 1.0, (i == 0 || i == 2) ? -1.0 : 1.0) * uTexel * 3.0;',
        '    vec3 c = min(textureLod(tColor, vUv + o, 0.0).rgb, vec3(24.0));',
        '    s += max(c - vec3(uThr), vec3(0.0));',
        '  }',
        '  gl_FragColor = vec4(s * 0.25, 1.0);',
        '}'
    ].join('\n');
    const HBLUR_FRAG = [
        'uniform sampler2D tSrc; uniform vec2 uStep; varying vec2 vUv;',
        'void main() {',
        '  vec3 s = vec3(0.0); float ws = 0.0;',
        '  for (int k = -4; k <= 4; k++) { float f = float(k); float w = exp(-f * f * 0.12); s += textureLod(tSrc, vUv + uStep * f, 0.0).rgb * w; ws += w; }',
        '  gl_FragColor = vec4(s / ws, 1.0);',
        '}'
    ].join('\n');
    const LENS_FRAG = [
        'uniform sampler2D tDepth; uniform sampler2D tBright;',
        'uniform vec2 uSunUV; uniform float uShaft; uniform vec3 uSunCol; uniform float uStreak; uniform vec2 uTexel; uniform float uAspect;',
        'varying vec2 vUv;',
        'void main() {',
        '  vec3 acc = vec3(0.0);',
        '  if (uShaft > 0.002) {',
        '    vec2 dir = uSunUV - vUv;',
        '    float jit = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));',
        '    float sum = 0.0, wgt = 1.0;',
        '    for (int i = 0; i < 20; i++) {',
        '      vec2 suv = vUv + dir * ((float(i) + jit) / 20.0) * 0.9;',
        '      float inside = step(0.0, suv.x) * step(suv.x, 1.0) * step(0.0, suv.y) * step(suv.y, 1.0);',
        '      float sky = step(0.99999, textureLod(tDepth, suv, 0.0).r) * inside;',
        '      vec2 q = (suv - uSunUV) * vec2(uAspect, 1.0);',
        '      float dd = length(q);',
        '      float glow = exp(-dd * 6.0) * 0.4 + exp(-dd * 16.0) * 1.4;',
        '      sum += sky * glow * wgt; wgt *= 0.955;',
        '    }',
        '    vec2 qp = (vUv - uSunUV) * vec2(uAspect, 1.0);',
        '    acc += uSunCol * sum / 20.0 * uShaft * 4.2 * exp(-length(qp) * 4.2);',
        '  }',
        '  if (uStreak > 0.002) {',
        '    vec3 st = vec3(0.0); float ws = 0.0;',
        '    for (int k = -12; k <= 12; k++) {',
        '      float f = float(k);',
        '      float w = exp(-abs(f) * 0.16);',
        '      st += textureLod(tBright, vUv + vec2(f * 5.0 * uTexel.x, 0.0), 0.0).rgb * w; ws += w;',
        '    }',
        '    float l = dot(st / ws, vec3(0.2126, 0.7152, 0.0722));',
        '    acc += (st / ws * 0.35 + vec3(0.22, 0.5, 1.0) * l * 0.8) * uStreak * 4.0;',
        '  }',
        '  gl_FragColor = vec4(acc, 1.0);',
        '}'
    ].join('\n');

    /* The bloom high pass with a soft shoulder: a flame or a lamp far above the threshold keeps its shape
       instead of flooding the whole rear of the car. */
    const HIGHPASS_FRAG = [
        'uniform sampler2D tDiffuse; uniform vec3 defaultColor; uniform float defaultOpacity; uniform float luminosityThreshold; uniform float smoothWidth;',
        'varying vec2 vUv;',
        'void main() {',
        '  vec4 texel = texture2D(tDiffuse, vUv);',
        '  float luma = dot(texel.rgb, vec3(0.299, 0.587, 0.114));',
        '  float alpha = smoothstep(luminosityThreshold, luminosityThreshold + smoothWidth, luma);',
        '  texel.rgb /= 1.0 + max(luma - 2.2, 0.0) * 0.55;',
        '  gl_FragColor = mix(vec4(defaultColor, defaultOpacity), texel, alpha);',
        '}'
    ].join('\n');

    const FINAL_VERT = 'varying vec2 vUv;\nvoid main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
    const FINAL_FRAG = [
        'uniform sampler2D tDiffuse;',
        'uniform float uAspect; uniform float uVig; uniform float uBlur; uniform vec2 uBlurC; uniform float uAb;',
        'uniform float uSat; uniform float uCon; uniform vec3 uLift; uniform vec3 uGain; uniform vec3 uShadow; uniform vec3 uHigh;',
        'uniform float uSplit; uniform float uPink; uniform float uDesat; uniform float uWob; uniform float uTime;',
        'uniform vec4 uH0; uniform vec4 uH1;',
        'uniform sampler2D tAO; uniform sampler2D tLens; uniform vec2 uAoTexel; uniform float uAoOn; uniform float uLensOn;',
        DEPTH_GLSL,
        'varying vec2 vUv;',
        'const vec3 LUMA = vec3(0.2126, 0.7152, 0.0722);',
        /* Depth aware upsample of the half resolution AO: the four nearest texels, weighted by the bilinear
           share and by how close their depth is to this pixel's. */
        'float aoUp(vec2 uv) {',
        '  if (textureLod(tDepth, uv, 0.0).r >= 0.99999) return 1.0;',
        '  float z = -linZ(uv);',
        '  vec2 p = uv / uAoTexel - 0.5; vec2 b = floor(p); vec2 f = p - b;',
        '  float sum = 0.0, ws = 0.0;',
        '  for (int i = 0; i < 4; i++) {',
        '    vec2 o = vec2(float(i - 2 * (i / 2)), float(i / 2));',
        '    vec2 t = textureLod(tAO, (b + o + 0.5) * uAoTexel, 0.0).rg;',
        '    float wb = (o.x > 0.5 ? f.x : 1.0 - f.x) * (o.y > 0.5 ? f.y : 1.0 - f.y) + 0.02;',
        '    float w = wb / (0.01 + abs(t.g - z) / max(z, 1.0) * 24.0);',
        '    sum += t.r * w; ws += w;',
        '  }',
        '  return sum / ws;',
        '}',
        'vec3 grab(vec2 p) {',
        '  vec3 g = textureLod(tDiffuse, p, 0.0).rgb;',
        '  if (uAb > 0.0005) {',
        '    vec2 r = (p - 0.5) * uAb;',
        '    g = vec3(textureLod(tDiffuse, p + r, 0.0).r, g.g, textureLod(tDiffuse, p - r, 0.0).b);',
        '  }',
        '  return g;',
        '}',
        /* h = (x, y, radius, strength); radius is in aspect corrected units of screen height. */
        'vec2 lens(vec2 p, vec4 h, inout float core, inout float ring) {',
        '  if (h.w <= 0.0) return p;',
        '  vec2 d = p - h.xy; d.x *= uAspect;',
        '  float t = length(d) / h.z;',
        '  if (t >= 1.0) return p;',
        '  float k = h.w * (1.0 - t) * (1.0 - t);',
        '  float a = k * (1.15 + uWob * sin(t * 9.0 - uTime * 5.0));',
        '  float cs = cos(a), sn = sin(a);',
        '  d = vec2(cs * d.x - sn * d.y, sn * d.x + cs * d.y) * (1.0 + k * 1.0);',
        '  core = max(core, h.w * smoothstep(0.3, 0.1, t));',
        '  float ringD = (t - 0.34) / 0.08;',
        '  ring = max(ring, h.w * exp(-ringD * ringD));',
        '  d.x /= uAspect;',
        '  return h.xy + d;',
        '}',
        'void main() {',
        '  vec2 uv = vUv;',
        '  float core = 0.0; float ring = 0.0;',
        '  uv = lens(uv, uH0, core, ring);',
        '  uv = lens(uv, uH1, core, ring);',
        '  vec3 c;',
        '  if (uBlur > 0.002) {',
        /* The streak grows with the distance from the focus point, so the car and the road ahead
           stay readable and the speed lives in the scenery at the sides. A plain linear ramp
           smeared the whole middle distance as well. */
        '    vec2 bd = uv - uBlurC;',
        '    float br = length(bd * vec2(uAspect, 1.0));',
        '    vec2 dir = bd * uBlur * smoothstep(0.3, 0.8, br);',
        '    c = grab(uv) * 0.22;',
        '    c += grab(uv - dir * 0.2) * 0.2; c += grab(uv - dir * 0.4) * 0.17; c += grab(uv - dir * 0.6) * 0.15;',
        '    c += grab(uv - dir * 0.8) * 0.14; c += grab(uv - dir) * 0.12;',
        '  } else { c = grab(uv); }',
        '  c = min(max(c, vec3(0.0)), vec3(64.0));',
        '  if (uAoOn > 0.5) c *= mix(1.0, aoUp(vUv), 1.0 - smoothstep(2.0, 8.0, dot(c, LUMA)));',
        '  if (uLensOn > 0.5) c += texture2D(tLens, vUv).rgb;',
        /* Grade: contrast around mid grey, lift in the shadows, gain, split toning, vibrance. */
        '  float l = dot(c, LUMA);',
        '  c = 0.18 * pow(max(c, vec3(0.0001)) / 0.18, vec3(uCon));',
        '  c = c * uGain + uLift * (1.0 - clamp(l * 3.0, 0.0, 1.0));',
        '  float lt = l / (1.0 + l);',
        '  float sw = 1.0 - smoothstep(0.1, 0.5, lt);',
        '  float hw = smoothstep(0.3, 0.75, lt);',
        '  c *= mix(vec3(1.0), uShadow, sw * uSplit) * mix(vec3(1.0), uHigh, hw * uSplit);',
        /* Mid and dark pink in the lower screen (a horizon reflected by the road) is pulled toward teal; neon and sky are kept. */
        '  float pm = smoothstep(0.0, 0.3, (c.r - c.g) / (l + 0.05)) * (1.0 - hw) * (1.0 - smoothstep(0.5, 0.62, vUv.y));',
        '  c.r *= 1.0 - uPink * pm * 0.55; c.g *= 1.0 + uPink * pm * 0.1; c.b *= 1.0 - uPink * pm * 0.08;',
        '  float l2 = dot(c, LUMA);',
        '  float chroma = clamp(length(c - l2) / (l2 + 0.08), 0.0, 1.0);',
        '  float sat = 1.0 + (uSat - 1.0) * (1.0 - chroma) * smoothstep(0.005, 0.1, l2);',
        '  c = max(mix(vec3(l2), c, sat), vec3(0.0));',
        '  c = mix(c, vec3(dot(c, LUMA)), uDesat);',
        '  vec2 q = (vUv - 0.5) * vec2(uAspect, 1.0) * 0.9;',
        '  c *= 1.0 - uVig * smoothstep(0.25, 1.0, dot(q, q) * 1.6);',
        '  c = c * (1.0 - core) + vec3(0.62, 0.33, 1.0) * ring * 0.22;',
        '  gl_FragColor = vec4(c, 1.0);',
        '}'
    ].join('\n');

    /* Per biome grade. shadow/high tint the dark and bright halves, gain is the white balance,
       thresh the bloom threshold (day biomes sit higher so snow and sand do not wash out), bloom a
       strength factor on LOOK.bloom, pink pulls dark pink reflections toward teal. */
    const NEUTRAL = { sat: 1.04, con: 1.06, gain: [1, 1, 1], lift: [0, 0, 0], shadow: [1, 1, 1], high: [1, 1, 1], split: 0, pink: 0, thresh: 1.2, bloom: 0.8, vig: 0.25 };
    function grade(o) { return Object.assign({}, NEUTRAL, o); }
    const GRADES = {
        alpine: grade({ sat: 1.06, con: 1.1, gain: [1.02, 1.0, 0.96], shadow: [0.94, 0.99, 1.07], high: [1.05, 1.0, 0.92], split: 0.5, thresh: 1.3, bloom: 0.7 }),
        desert: grade({ sat: 1.05, con: 1.1, gain: [1.04, 1.0, 0.93], shadow: [1.0, 0.94, 1.05], high: [1.07, 1.0, 0.88], split: 0.5, thresh: 1.35, bloom: 0.7 }),
        harbour: grade({ sat: 1.1, con: 1.16, gain: [0.98, 1.01, 1.03], lift: [0, 0.001, 0.003], shadow: [0.9, 1.0, 1.06], high: [1.08, 0.96, 1.04], split: 0.55, pink: 0.2, thresh: 1.3, bloom: 0.5 }),
        salt: grade({ sat: 1.0, con: 1.14, gain: [1.0, 1.0, 1.01], shadow: [0.95, 0.98, 1.07], high: [1.04, 1.0, 0.95], split: 0.45, thresh: 1.5, bloom: 0.55 }),
        forest: grade({ sat: 1.04, con: 1.1, lift: [.001, .003, .004], shadow: [0.9, 1.02, 1.08], high: [1.06, 1.0, 0.92], split: 0.5, thresh: 1.3, bloom: 0.66 }),
        industry: grade({ sat: 1.05, con: 1.1, lift: [.002, .004, .008], shadow: [0.8, 1.0, 1.15], high: [1.1, 0.98, 0.88], split: 0.6, thresh: 1.28, bloom: 0.52 }),
        glacier: grade({ sat: 0.76, con: 1.14, gain: [1.07, 1.0, 0.93], shadow: [0.98, 0.99, 1.02], high: [1.0, 1.0, 0.98], split: 0.45, thresh: 1.3, bloom: 0.5 }),
        metro: grade({ sat: 1.1, con: 1.2, gain: [1.0, 1.0, 1.0], lift: [0, 0, 0], shadow: [0.95, 0.99, 1.03], high: [1.04, 1.0, 1.0], split: 0.35, pink: 0, thresh: 1.0, bloom: 0.66 })
    };

    function tierName(gl) {
        for (const k in AD.QUALITY) if (AD.QUALITY[k] && AD.QUALITY[k].gl === gl) return k;
        return 'custom';
    }

    /* Per biome strength of the sun shafts (a real sun in the sky) and the lamp streak (night lights). */
    const SHAFT = { alpine: 1, desert: 0.55, salt: 0.7, forest: 1, industry: 0.7 };
    const STREAK = { harbour: 1, metro: 1, industry: 0.55, glacier: 0.45 };

    /* The depth based extras as one composer pass (no swap): it fills the AO, bright and lens targets from the
       depth texture of the beauty target; the grade pass reads them. */
    function createDepthPass(T, renderer, camera, fin, wantAO, wantLens, wantSSR) {
        const qScene = new T.Scene(), qCam = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
        const quad = new T.Mesh(new T.PlaneGeometry(2, 2));
        quad.frustumCulled = false; qScene.add(quad);
        const mk = (frag, uniforms) => new T.ShaderMaterial({ uniforms: uniforms, vertexShader: QUAD_VERT, fragmentShader: frag, depthTest: false, depthWrite: false });
        const rtOpt = { type: T.HalfFloatType, depthBuffer: false, minFilter: T.LinearFilter, magFilter: T.LinearFilter };
        const mkRT = () => new T.WebGLRenderTarget(4, 4, rtOpt);
        const aoA = wantAO ? mkRT() : null, aoB = wantAO ? mkRT() : null, bright = wantLens ? mkRT() : null, bright2 = wantLens ? mkRT() : null, lens = wantLens ? mkRT() : null, ssrRT = wantSSR ? mkRT() : null;
        const V2 = (x, y) => new T.Vector2(x, y);
        const aoMat = wantAO ? mk(AO_FRAG, { tDepth: { value: null }, uNF: { value: V2(0.3, 5000) }, uProj: { value: V2(1, 1) }, uTexel: { value: V2(1, 1) }, uRadius: { value: 1.3 }, uPx: { value: 500 } }) : null;
        const blurMat = wantAO ? mk(AOBLUR_FRAG, { tAO: { value: null }, uTexel: { value: V2(1, 1) } }) : null;
        const brightMat = wantLens ? mk(BRIGHT_FRAG, { tColor: { value: null }, uTexel: { value: V2(1, 1) }, uThr: { value: 2.6 } }) : null;
        const ssrMat = wantSSR ? mk(SSR_FRAG, { tColor: { value: null }, tDepth: { value: null }, uNF: { value: V2(0.3, 5000) }, uProj: { value: V2(1, 1) }, uUpV: { value: new T.Vector3(0, 1, 0) }, uK: { value: 1 }, uCamW: { value: new T.Matrix4() } }) : null;
        const ssrCMat = wantSSR ? mk(SSRC_FRAG, { tSsr: { value: null } }) : null;
        if (ssrCMat) Object.assign(ssrCMat, { transparent: true, blending: T.CustomBlending, blendEquation: T.AddEquation, blendSrc: T.OneMinusDstAlphaFactor, blendDst: T.OneFactor, blendSrcAlpha: T.ZeroFactor, blendDstAlpha: T.OneFactor });
        const hblurMat = wantLens ? mk(HBLUR_FRAG, { tSrc: { value: null }, uStep: { value: V2(1, 1) } }) : null;
        const lensMat = wantLens ? mk(LENS_FRAG, { tDepth: { value: null }, tBright: { value: null }, uSunUV: { value: V2(0.5, 0.5) }, uShaft: { value: 0 }, uSunCol: { value: new T.Vector3(1, 0.8, 0.5) }, uStreak: { value: 0 }, uTexel: { value: V2(1, 1) }, uAspect: { value: 1.7 } }) : null;
        const draw = (material, target) => { quad.material = material; renderer.setRenderTarget(target); renderer.render(qScene, qCam); };
        const pass = {
            enabled: true, needsSwap: false, clear: false, renderToScreen: false,
            shaft: 0, streak: 0, ssr: 0, sunUV: V2(0.5, 0.5), sunCol: new T.Vector3(1, 0.8, 0.5), w: 4, h: 4,
            setSize(w, h) {
                pass.w = w; pass.h = h;
                const hw = Math.max(2, Math.ceil(w / 2)), hh = Math.max(2, Math.ceil(h / 2)), qw = Math.max(2, Math.ceil(w / 4)), qh = Math.max(2, Math.ceil(h / 4));
                if (aoA) { aoA.setSize(hw, hh); aoB.setSize(hw, hh); fin.uniforms.uAoTexel.value.set(1 / hw, 1 / hh); }
                if (ssrRT) ssrRT.setSize(hw, hh);
                if (bright) { bright.setSize(qw, qh); bright2.setSize(qw, qh); lens.setSize(qw, qh); }
            },
            render(r, writeBuffer, readBuffer) {
                const depth = readBuffer.depthTexture;
                if (!depth) return;
                const U = fin.uniforms, e = camera.projectionMatrix.elements;
                U.tDepth.value = depth; U.uNF.value.set(camera.near, camera.far); U.uProj.value.set(e[0], e[5]);
                U.uAoOn.value = wantAO ? 1 : 0;
                U.uLensOn.value = wantLens && (pass.shaft > 0.002 || pass.streak > 0.002) ? 1 : 0;
                if (wantSSR && pass.ssr > 0.01) {
                    const su = ssrMat.uniforms, vm = camera.matrixWorldInverse.elements;
                    su.tColor.value = readBuffer.texture; su.tDepth.value = depth; su.uNF.value.set(camera.near, camera.far); su.uProj.value.set(e[0], e[5]);
                    su.uUpV.value.set(vm[4], vm[5], vm[6]); su.uK.value = pass.ssr; su.uCamW.value.copy(camera.matrixWorld);
                    draw(ssrMat, ssrRT);
                    ssrCMat.uniforms.tSsr.value = ssrRT.texture;
                    const ac = renderer.autoClear; renderer.autoClear = false;
                    draw(ssrCMat, readBuffer);
                    renderer.autoClear = ac;
                }
                if (wantAO) {
                    const u = aoMat.uniforms;
                    u.tDepth.value = depth; u.uNF.value.set(camera.near, camera.far); u.uProj.value.set(e[0], e[5]);
                    u.uTexel.value.set(1 / pass.w, 1 / pass.h); u.uPx.value = e[5] * 0.5 * pass.h;
                    draw(aoMat, aoA);
                    blurMat.uniforms.tAO.value = aoA.texture; blurMat.uniforms.uTexel.value.set(1 / aoA.width, 1 / aoA.height);
                    draw(blurMat, aoB);
                    U.tAO.value = aoB.texture;
                }
                if (U.uLensOn.value > 0.5) {
                    const lu = lensMat.uniforms;
                    if (pass.streak > 0.002) {
                        brightMat.uniforms.tColor.value = readBuffer.texture; brightMat.uniforms.uTexel.value.set(1 / pass.w, 1 / pass.h);
                        draw(brightMat, bright);
                        hblurMat.uniforms.tSrc.value = bright.texture; hblurMat.uniforms.uStep.value.set(1 / bright.width, 0);
                        draw(hblurMat, bright2);
                    }
                    lu.tDepth.value = depth; lu.tBright.value = bright2.texture; lu.uSunUV.value.copy(pass.sunUV); lu.uShaft.value = pass.shaft;
                    lu.uSunCol.value.copy(pass.sunCol); lu.uStreak.value = pass.streak; lu.uTexel.value.set(1 / bright.width, 1 / bright.height); lu.uAspect.value = pass.w / pass.h;
                    draw(lensMat, lens);
                    U.tLens.value = lens.texture;
                }
            },
            dispose() {
                for (const t of [aoA, aoB, bright, bright2, lens, ssrRT]) if (t) t.dispose();
                for (const m of [aoMat, blurMat, brightMat, hblurMat, lensMat, ssrMat, ssrCMat]) if (m) m.dispose();
                quad.geometry.dispose();
            }
        };
        return pass;
    }

    AD.createPost = function (T, renderer, scene, camera, glInitial) {
        let q = glInitial || AD.QUALITY.high.gl;
        let biome = 'none', g = NEUTRAL, bloomBase = 0.4;
        let view = { w: 960, h: 540, dpr: 1 };
        let composer = null, passes = null, failed = false, disposed = false;
        let ab = 0, kick = 0, blur = 0, blurCx = 0.5, time = 0;
        let manual = null;
        const holes = [new T.Vector4(), new T.Vector4()];
        const tmp = new T.Vector3(), tmp2 = new T.Vector3(), right = new T.Vector3();
        const savedClearColor = new T.Color(), sunLin = new T.Color();
        const hasPipeline = !!(T.EffectComposer && T.RenderPass && T.ShaderPass && T.OutputPass && T.UnrealBloomPass);

        function bloomStrength() { return bloomBase * g.bloom * (q.bloom === 'half' ? 1.25 : 1); }

        function dropComposer() {
            if (!composer) return;
            try {
                for (const p of composer.passes) if (p.dispose) p.dispose();
                composer.dispose();
            } catch (_) { /* partially built */ }
            composer = null; passes = null;
        }

        function build() {
            dropComposer();
            const wantAO = q.ao === 'half' && !q.gtao, wantLens = !!q.lens, wantSSR = !!q.ssr;
            const rt = new T.WebGLRenderTarget(4, 4, { type: T.HalfFloatType, samples: q.msaa | 0, depthTexture: wantAO || wantLens || wantSSR ? new T.DepthTexture(4, 4) : null });
            const cp = new T.EffectComposer(renderer, rt);
            cp.setPixelRatio(view.dpr);
            cp.setSize(view.w, view.h);
            const render = new T.RenderPass(scene, camera);
            cp.addPass(render);
            const fin = new T.ShaderPass({
                uniforms: {
                    tDiffuse: { value: null }, uAspect: { value: 1.7 }, uVig: { value: 0.25 }, uBlur: { value: 0 }, uBlurC: { value: new T.Vector2(0.5, 0.5) },
                    uAb: { value: 0 }, uSat: { value: 1 }, uCon: { value: 1 }, uLift: { value: new T.Vector3() }, uGain: { value: new T.Vector3(1, 1, 1) },
                    uShadow: { value: new T.Vector3(1, 1, 1) }, uHigh: { value: new T.Vector3(1, 1, 1) }, uSplit: { value: 0 }, uPink: { value: 0 },
                    uDesat: { value: 0 }, uWob: { value: 0 }, uTime: { value: 0 }, uH0: { value: new T.Vector4() }, uH1: { value: new T.Vector4() },
                    tAO: { value: null }, tLens: { value: null }, tDepth: { value: null }, uAoTexel: { value: new T.Vector2(1, 1) }, uAoOn: { value: 0 }, uLensOn: { value: 0 },
                    uNF: { value: new T.Vector2(0.3, 5000) }, uProj: { value: new T.Vector2(1, 1) }
                },
                vertexShader: FINAL_VERT, fragmentShader: FINAL_FRAG
            });
            const dp = wantAO || wantLens || wantSSR ? createDepthPass(T, renderer, camera, fin, wantAO, wantLens, wantSSR) : null;
            if (dp) cp.addPass(dp);
            let gtao = null;
            if (q.gtao && T.GTAOPass) {
                try {
                    gtao = new T.GTAOPass(scene, camera, view.w, view.h);
                    gtao.output = T.GTAOPass.OUTPUT.Default;
                    if (gtao.updateGtaoMaterial) gtao.updateGtaoMaterial({ radius: 9, distanceExponent: 1.5, thickness: 1, scale: 0.8, samples: 16, distanceFallOff: 1, screenSpaceRadius: true });
                    gtao.blendIntensity = 0.3;
                    /* The normal pass uses an override material that ignores transparency and depthWrite, so
                       sky domes, blob shadows and fx quads would count as occluders. Hide them for that pass. */
                    const baseRender = gtao.render.bind(gtao);
                    gtao.render = (r, wb, rb, dt, mask) => {
                        const visibility = [];
                        const shadowAutoUpdate = r.shadowMap.autoUpdate;
                        scene.traverse(o => {
                            if (!(o.isMesh || o.isPoints || o.isLine || o.isSprite)) return;
                            visibility.push([o, o.visible]);
                            const m = Array.isArray(o.material) ? o.material[0] : o.material;
                            if (m && (m.transparent || m.depthWrite === false)) o.visible = false;
                        });
                        // The preceding beauty pass already rendered this frame's shadows.
                        r.shadowMap.autoUpdate = false;
                        try { baseRender(r, wb, rb, dt, mask); } finally {
                            r.shadowMap.autoUpdate = shadowAutoUpdate;
                            for (const [o, visible] of visibility) o.visible = visible;
                        }
                    };
                    cp.addPass(gtao);
                } catch (_) { gtao = null; }
            }
            let bloom = null;
            if (q.bloom !== 'off') {
                bloom = new T.UnrealBloomPass(new T.Vector2(view.w, view.h), bloomStrength(), 0.55, g.thresh);
                if (q.bloom === 'half') {
                    const base = bloom.setSize.bind(bloom);
                    bloom.setSize = (w, h) => base(Math.max(2, w >> 1), Math.max(2, h >> 1));
                }
                const hp = bloom.materialHighPassFilter;
                if (hp) { hp.fragmentShader = HIGHPASS_FRAG; hp.needsUpdate = true; }
            }
            if (bloom) cp.addPass(bloom);
            cp.addPass(fin);
            cp.addPass(new T.OutputPass());
            let aa = null;
            if (q.aa === 'smaa' && T.SMAAPass) aa = new T.SMAAPass();
            else if (q.aa !== 'none' && T.FXAAPass) aa = new T.FXAAPass();
            if (aa) cp.addPass(aa);
            composer = cp;
            passes = { bloom: bloom, fin: fin, gtao: gtao, dp: dp };
            cp.setSize(view.w, view.h);
            applyGrade();
        }

        function applyGrade() {
            if (!passes) return;
            const u = passes.fin.uniforms;
            u.uSat.value = g.sat; u.uCon.value = g.con; u.uSplit.value = g.split; u.uPink.value = g.pink; u.uVig.value = g.vig;
            u.uGain.value.set(g.gain[0], g.gain[1], g.gain[2]);
            u.uLift.value.set(g.lift[0], g.lift[1], g.lift[2]);
            u.uShadow.value.set(g.shadow[0], g.shadow[1], g.shadow[2]);
            u.uHigh.value.set(g.high[0], g.high[1], g.high[2]);
            if (passes.bloom) { passes.bloom.strength = bloomStrength(); passes.bloom.threshold = g.thresh; }
        }

        /* Projects a black hole to screen: uv centre, radius in aspect corrected screen heights. */
        function holeTo(out, h, aspect) {
            tmp.set(h.x, 1.2, h.y);
            tmp2.copy(tmp).applyMatrix4(camera.matrixWorldInverse);
            if (tmp2.z > -0.5) return false;
            const dist = -tmp2.z;
            tmp.project(camera);
            if (Math.abs(tmp.x) > 1.8 || Math.abs(tmp.y) > 1.8) return false;
            right.setFromMatrixColumn(camera.matrixWorld, 0);
            tmp2.set(h.x, 1.2, h.y).addScaledVector(right, h.r * 0.45).project(camera);
            const R = Math.hypot((tmp2.x - tmp.x) * 0.5 * aspect, (tmp2.y - tmp.y) * 0.5);
            const age = h.age || 0, ttl = h.ttl === undefined ? 9 : h.ttl;
            const s = clamp(age / 0.35, 0, 1) * clamp(ttl / 0.5, 0, 1);
            if (s <= 0.01 || R < 0.01) return false;
            out.set(tmp.x * 0.5 + 0.5, tmp.y * 0.5 + 0.5, Math.min(R, 1.2), s);
            return dist > 0;
        }

        /* Sun shafts need the sun on the screen; the streak lives in the night biomes. Rain, snow and fog take the shafts away. */
        function updateLens(race) {
            const dp = passes.dp, look = AD.LOOK && AD.LOOK[biome];
            if (!look) { dp.shaft = dp.streak = 0; return; }
            const d = AD.sunDirection(look, AD.SUN_MIN_EL), st = race && race.conditions && race.conditions.state;
            const dim = st && /rain|snow|fog|mist/.test(st.kind || '') ? clamp(st.intensity || 0, 0, 1) * (st.blend === undefined ? 1 : clamp(st.blend, 0, 1)) : 0;
            tmp.set(d[0], d[1], d[2]);
            camera.getWorldDirection(tmp2);
            const facing = tmp2.dot(tmp);
            tmp2.copy(camera.position).addScaledVector(tmp, 1000).project(camera);
            dp.sunUV.set(tmp2.x * 0.5 + 0.5, tmp2.y * 0.5 + 0.5);
            dp.shaft = (SHAFT[biome] || 0) * clamp((facing - 0.05) / 0.45, 0, 1) * (1 - dim * 0.85) * 0.55;
            dp.streak = (STREAK[biome] || 0) * 0.2;
            /* The mirror pass only runs while the road can be wet (night biomes, rain, the glossy ice road). */
            const rain = st && /rain|storm|drizzle/.test(st.kind || '') ? clamp(st.intensity || 0, 0, 1) : 0;
            dp.ssr = biome === 'harbour' ? 1.3 : biome === 'metro' ? 1.7 : biome === 'glacier' ? 0.7 : rain > 0.05 ? 0.9 : 0;
            sunLin.set(look.sun);
            dp.sunCol.set(sunLin.r, sunLin.g, sunLin.b);
        }

        function updateUniforms(dt, race, reduced) {
            const u = passes.fin.uniforms;
            const aspect = view.w / Math.max(1, view.h);
            time += dt;
            const car = race && race.cars && race.cars[0] ? race.cars[0].v : null;
            ab = ab > 0.01 ? ab * Math.exp(-4 * dt) : 0;
            kick = kick > 0.01 ? kick * Math.exp(-3 * dt) : 0;
            const speed = car ? Math.hypot(car.vx || 0, car.vy || 0) : 0;
            const over = car && car.overdrive > 0 ? 1 : 0;
            const speedBlur = clamp((speed - 52) / 36, 0, 1) * 0.36;
            const nitro = (car && (car.boost > 0 || car.burst > 0 || over) ? 1 : 0) * 0.72 + speedBlur;
            blur += (clamp(nitro, 0, 1.1) - blur) * (1 - Math.exp(-(nitro > blur ? 7 : 3.5) * dt));
            const targetCx = 0.5 + (car ? clamp(-(car.r || 0) * 0.04, -0.08, 0.08) : 0);
            blurCx += (targetCx - blurCx) * (1 - Math.exp(-6 * dt));
            const calm = reduced ? 0 : 1;
            u.uAspect.value = aspect;
            u.uAb.value = ab * 0.05 * calm;
            u.uBlur.value = clamp(blur * 0.095 + kick * 0.05, 0, 0.14) * 0.6 * calm;
            u.uBlurC.value.set(blurCx, 0.56);
            u.uVig.value = g.vig + clamp(blur * 0.09 + over * 0.06, 0, 0.14) * calm;
            u.uWob.value = 0.5 * calm;
            u.uTime.value = time % 100;
            u.uDesat.value = car ? clamp((car.damage - 55) / 45, 0, 1) * 0.35 : 0;
            let n = 0;
            if (manual) {
                for (const h of manual) if (n < 2) holes[n++].set(h.x, h.y, h.r, h.s === undefined ? 1 : h.s);
            } else if (race && race.hazards) {
                let best = null;
                for (const h of race.hazards) {
                    if (h.type !== 'black_hole') continue;
                    (best || (best = [])).push(h);
                }
                if (best) {
                    best.sort((a, b) => Math.hypot(a.x - camera.position.x, a.y - camera.position.z) - Math.hypot(b.x - camera.position.x, b.y - camera.position.z));
                    for (const h of best) if (n < 2 && holeTo(holes[n], h, aspect)) n++;
                }
            }
            if (passes.dp) updateLens(race);
            for (let i = n; i < 2; i++) holes[i].set(0, 0, 1, 0);
            u.uH0.value.copy(holes[0]);
            u.uH1.value.copy(holes[1]);
        }

        const api = {
            available: hasPipeline,
            get enabled() { return hasPipeline && !!q.post && !failed && !disposed; },
            render(dt, race, pose, reduced) {
                if (!api.enabled) return false;
                const target = renderer.getRenderTarget(), face = renderer.getActiveCubeFace(), level = renderer.getActiveMipmapLevel();
                const autoClear = renderer.autoClear, alpha = renderer.getClearAlpha(), override = scene.overrideMaterial;
                renderer.getClearColor(savedClearColor);
                try {
                    if (!composer) build();
                    updateUniforms(dt, race, !!reduced);
                    composer.render(dt);
                    return true;
                } catch (err) {
                    failed = true;
                    console.warn('Aura Drift: the post chain failed, drawing without it', err);
                    dropComposer();
                    return false;
                } finally {
                    // A failed pass may leave its target/material active before the direct-render fallback.
                    scene.overrideMaterial = override;
                    renderer.autoClear = autoClear;
                    renderer.setClearColor(savedClearColor, alpha);
                    renderer.setRenderTarget(target, face, level);
                }
            },
            setQuality(next) {
                if (!next) return;
                const old = q;
                q = next;
                if (!q.post) { dropComposer(); return; }
                if (composer && (old.msaa !== q.msaa || old.aa !== q.aa || old.gtao !== q.gtao || old.bloom !== q.bloom || old.ao !== q.ao || old.lens !== q.lens || old.ssr !== q.ssr)) dropComposer();
                else if (composer) { composer.setPixelRatio(view.dpr); composer.setSize(view.w, view.h); applyGrade(); }
            },
            setBiome(id) {
                biome = id || 'none';
                const look = AD.LOOK && AD.LOOK[biome];
                g = GRADES[biome] || NEUTRAL;
                bloomBase = look && typeof look.bloom === 'number' ? look.bloom : 0.4;
                applyGrade();
            },
            resize(w, h, dpr) {
                view = { w: Math.max(2, Math.round(w)), h: Math.max(2, Math.round(h)), dpr: dpr || 1 };
                if (composer) { composer.setPixelRatio(view.dpr); composer.setSize(view.w, view.h); }
            },
            /* kind: 'impact' (alias 'hit') drives the aberration, 'boost' a short blur kick. */
            impulse(kind, amount) {
                const a = clamp(amount === undefined ? 1 : amount, 0, 1);
                if (kind === 'impact' || kind === 'hit') ab = Math.max(ab, a);
                else if (kind === 'boost') kick = Math.max(kick, a);
            },
            /* Manual lens override: [{x, y (uv), r (screen heights), s}] or null to follow race.hazards. */
            setHoles(list) { manual = list && list.length ? list : null; },
            restore() { dropComposer(); failed = false; },
            /* The target the scene is drawn into: a program is specific to it (tone mapping and colour space are left to the output pass), so the compile pass must run against it. */
            compileTarget() { return composer ? composer.readBuffer : null; },
            stats() { return { available: hasPipeline, enabled: api.enabled, degraded: false, quality: tierName(q), biome: biome }; },
            dispose() { disposed = true; dropComposer(); }
        };
        return api;
    };
})();
