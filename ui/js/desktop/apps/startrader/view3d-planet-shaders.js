/* StarTrader view3d-planet-shaders: planet, gas giant, cloud, atmosphere and ring shaders, and the look of every planet kind. */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};

    // Shared noise (planets, star, belt): h31 is a hash without sin, vn is value noise with a smooth slope, 0..1.
    // The hashes are folded (|2x - 1|): two cells round their shared corner differently, and a bare fract would jump from 1 to 0 there.
    const NOISE = [
        'float h31(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return abs(2.0 * fract((p.x + p.y) * p.z) - 1.0); }',
        'float vn(vec3 x) {',
        '  vec3 i = floor(x), f = fract(x); f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);',
        '  return mix(mix(mix(h31(i), h31(i + vec3(1.0, 0.0, 0.0)), f.x), mix(h31(i + vec3(0.0, 1.0, 0.0)), h31(i + vec3(1.0, 1.0, 0.0)), f.x), f.y),',
        '    mix(mix(h31(i + vec3(0.0, 0.0, 1.0)), h31(i + vec3(1.0, 0.0, 1.0)), f.x), mix(h31(i + vec3(0.0, 1.0, 1.0)), h31(i + vec3(1.0, 1.0, 1.0)), f.x), f.y), f.z);',
        '}'
    ].join('\n');

    // gnd is gradient noise with its slope (x = value around 0, yzw = gradient), so relief needs no screen derivatives. RA turns the lattice.
    const SLOPE = [
        'const mat3 RA = mat3(0.0, 0.8, 0.6, -0.8, 0.36, -0.48, -0.6, -0.48, 0.64);',
        'const vec3 LUM = vec3(0.2126, 0.7152, 0.0722);',
        /* three numbers per lattice point; never stretch one hash into three: cells that share a corner would round it differently */
        'vec3 h33(vec3 p) { p = fract(p * vec3(0.1031, 0.103, 0.0973)); p += dot(p, p.yxz + 33.33); return abs(2.0 * fract((p.xxy + p.yxx) * p.zyx) - 1.0); }',
        'vec4 gc(vec3 i, vec3 f, vec3 o) { vec3 g = h33(i + o) * 2.0 - 1.0; return vec4(dot(g, f - o), g); }',
        'vec4 gnd(vec3 x) {',
        '  vec3 i = floor(x), f = x - i, u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0), du = 30.0 * f * f * (f * (f - 2.0) + 1.0);',
        '  vec4 a = gc(i, f, vec3(0.0)), b = gc(i, f, vec3(1.0, 0.0, 0.0)), c = gc(i, f, vec3(0.0, 1.0, 0.0)), d = gc(i, f, vec3(1.0, 1.0, 0.0));',
        '  vec4 e = gc(i, f, vec3(0.0, 0.0, 1.0)), g = gc(i, f, vec3(1.0, 0.0, 1.0)), k = gc(i, f, vec3(0.0, 1.0, 1.0)), m = gc(i, f, vec3(1.0));',
        '  vec4 ab = mix(a, b, u.x), cd = mix(c, d, u.x), eg = mix(e, g, u.x), km = mix(k, m, u.x), lo = mix(ab, cd, u.y), hi = mix(eg, km, u.y), r = mix(lo, hi, u.z);',
        '  r.yzw += du * vec3(mix(mix(b.x - a.x, d.x - c.x, u.y), mix(g.x - e.x, m.x - k.x, u.y), u.z), mix(cd.x - ab.x, km.x - eg.x, u.z), hi.x - lo.x);',
        '  return r * 1.5;',
        '}',
        'vec2 uvOf(vec3 p) { return vec2(atan(p.z, -p.x) * 0.15915494, asin(clamp(p.y, -1.0, 1.0)) * 0.31830989 + 0.5); }',
        /* 1 while a pattern of frequency f is wider than a pixel, 0 before it would shimmer */
        'float seen(float fw, float f) { return 1.0 - smoothstep(0.38, 0.85, fw * f); }',
        /* four B-spline weights */
        'vec4 bw(float f) { float g = 1.0 - f, f2 = f * f, f3 = f2 * f; return vec4(g * g * g, 4.0 - 6.0 * f2 + 3.0 * f3, 1.0 + 3.0 * f + 3.0 * f2 - 3.0 * f3, f3) / 6.0; }',
        /* a cubic read of one mip level through four bilinear taps */
        'vec4 soft(sampler2D tex, vec2 uv, float lod) {',
        '  vec2 sz = vec2(textureSize(tex, int(lod))), p = uv * sz - 0.5, i = floor(p), f = p - i;',
        '  vec4 x = bw(f.x), y = bw(f.y); vec2 g0 = vec2(x.x + x.y, y.x + y.y), g1 = 1.0 - g0;',
        '  vec2 h0 = (i - 0.5 + vec2(x.y, y.y) / g0) / sz, h1 = (i + 1.5 + vec2(x.w, y.w) / g1) / sz;',
        '  return g0.y * (g0.x * textureLod(tex, h0, lod) + g1.x * textureLod(tex, vec2(h1.x, h0.y), lod)) + g1.y * (g0.x * textureLod(tex, vec2(h0.x, h1.y), lod) + g1.x * textureLod(tex, h1, lod));',
        '}'
    ].join('\n');

    // The last step of every planet shader: highlights roll off below the bloom threshold of 1, sRGB without the composer.
    const TAIL = [
        'vec3 knee(vec3 c) { float m = max(c.r, max(c.g, c.b)); return m > 0.66 ? c * (0.66 + 0.29 * (1.0 - exp((0.66 - m) * 2.6))) / m : c; }',
        'vec3 enc(vec3 c) { return uSrgb > 0.5 ? pow(max(c, vec3(0.0)), vec3(0.4545)) : c; }'
    ].join('\n');

    // vP, vLo and vVo are the point, the way to the star and the way to the camera in the planet's own space.
    const SURF_VERT = [
        'uniform vec3 lightPos;',
        'varying vec2 vUv; varying vec3 vN; varying vec3 vVP; varying vec3 vP; varying vec3 vLo; varying vec3 vVo;',
        'void main() {',
        '  vUv = uv; vP = position; vN = normalize(normalMatrix * normal);',
        '  vec4 mv = modelViewMatrix * vec4(position, 1.0); vVP = mv.xyz;',
        '  vLo = (vec4(lightPos - mv.xyz, 0.0) * modelViewMatrix).xyz; vVo = (vec4(-mv.xyz, 0.0) * modelViewMatrix).xyz;',
        '  gl_Position = projectionMatrix * mv;',
        '}'
    ].join('\n');

    const SURF_HEAD = [
        'uniform sampler2D map; uniform sampler2D emissiveMap; uniform sampler2D uCloudMap; uniform vec3 lightPos; uniform float ambient;',
        'uniform vec3 uFlat; uniform float uHasMap; uniform float uHasEm; uniform vec3 uLightCol; uniform float uSrgb; uniform vec2 uTexSize;',
        'uniform float uOct; uniform float uDetail; uniform vec3 uSea; uniform vec4 uRel; uniform vec4 uTone; uniform float uWet; uniform float uGlow; uniform float uCalm; uniform vec2 uCloud; uniform vec4 uCell;',
        'uniform sampler2D uRingMap; uniform vec3 uRing; uniform vec3 uRingN;',
        'varying vec2 vUv; varying vec3 vN; varying vec3 vVP; varying vec3 vP; varying vec3 vLo; varying vec3 vVo;'
    ].join('\n');

    // The shadow the rings throw on the planet.
    const SHADE = [
        'float ringShade(vec3 P, vec3 L) {',
        '  if (uRing.z < 0.5) return 1.0;',
        '  float dn = dot(L, uRingN), t = -dot(P, uRingN) / (abs(dn) < 0.001 ? 0.001 : dn), r = (length(P + L * t) - uRing.x) / (uRing.y - uRing.x);',
        '  return t > 0.0 && r > 0.0 && r < 1.0 ? 1.0 - 0.8 * textureLod(uRingMap, vec2(r, 0.5), 0.0).a : 1.0;',
        '}'
    ].join('\n');

    // Low tier: the surface map as it is, one light term, no noise.
    const SURF_LOW = [
        'vec3 catmull(sampler2D tex, vec2 uv, vec2 sz) {',
        '  vec2 pos = uv * sz; vec2 c = floor(pos - 0.5) + 0.5; vec2 f = pos - c;',
        '  vec2 w0 = f * (-0.5 + f * (1.0 - 0.5 * f)); vec2 w1 = 1.0 + f * f * (-2.5 + 1.5 * f);',
        '  vec2 w2 = f * (0.5 + f * (2.0 - 1.5 * f)); vec2 w3 = f * f * (-0.5 + 0.5 * f);',
        '  vec2 w12 = w1 + w2; vec2 t12 = (c + w2 / w12) / sz; vec2 t0 = (c - 1.0) / sz; vec2 t3 = (c + 2.0) / sz;',
        '  vec3 r = textureLod(tex, vec2(t12.x, t0.y), 0.0).rgb * (w12.x * w0.y) + textureLod(tex, vec2(t0.x, t12.y), 0.0).rgb * (w0.x * w12.y)',
        '         + textureLod(tex, t12, 0.0).rgb * (w12.x * w12.y) + textureLod(tex, vec2(t3.x, t12.y), 0.0).rgb * (w3.x * w12.y)',
        '         + textureLod(tex, vec2(t12.x, t3.y), 0.0).rgb * (w12.x * w3.y);',
        '  return max(r, vec3(0.0));',
        '}',
        'void main() {',
        '  vec3 N = normalize(vN), L = normalize(lightPos - vVP), V = normalize(-vVP);',
        '  float ndl = dot(N, L), diff = smoothstep(-0.1, 0.34, ndl) * (0.45 + 0.55 * max(ndl, 0.0));',
        '  float mag = max(fwidth(vUv.x * uTexSize.x), fwidth(vUv.y * uTexSize.y));',
        '  vec3 base = uFlat;',
        '  if (uHasMap > 0.5) { base = texture2D(map, vUv).rgb; if (mag < 1.0) base = mix(catmull(map, vUv, uTexSize), base, smoothstep(0.5, 1.0, mag)); }',
        '  vec3 col = base * (ambient * vec3(0.7, 0.85, 1.25) + 1.12 * diff * uLightCol);',
        '  if (uHasEm > 0.5) {',
        '    vec3 em = texture2D(emissiveMap, vUv).rgb;',
        '    col += uGlow == 1.0 ? em * (1.0 - 0.6 * smoothstep(-0.05, 0.3, ndl)) * 1.3 : em * em * 1.3 * (1.0 - smoothstep(-0.12, 0.1, ndl));',
        '  }',
        '  col += vec3(1.0, 0.95, 0.85) * pow(max(dot(N, normalize(L + V)), 0.0), 50.0) * 0.3 * diff * uWet * step(0.0, dot(base, uSea) - 0.001);',
        '  gl_FragColor = vec4(enc(knee(col)), 1.0);',
        '}'
    ].join('\n');

    // Medium and above: coasts, relief, craters, dunes, cracks and city lights come from noise on the globe and appear with nearness.
    // The loops run to a uniform bound on purpose: the compiler keeps them as loops, and the program links in a fraction of the time.
    const SURF_FINE = [
        /* the 16 texels around a point, sorted into land and sea by colour: both keep their own colour up to the coast, m is the share of sea */
        'void around(vec2 uv, out vec3 land, out vec3 sea, out float m) {',
        '  ivec2 S = textureSize(map, 0); vec2 p = uv * vec2(S) - 0.5, i = floor(p), f = p - i;',
        '  vec4 wx = bw(f.x), wy = bw(f.y), A = vec4(0.0), B = vec4(0.0); int n = 16 + int(uHasMap) - 1;',
        '  for (int k = 0; k < n; k++) {',
        '    ivec2 o = ivec2(k & 3, k >> 2); vec3 c = texelFetch(map, ivec2((int(i.x) + o.x - 1 + 2 * S.x) % S.x, clamp(int(i.y) + o.y - 1, 0, S.y - 1)), 0).rgb;',
        '    vec4 w = vec4(c, 1.0) * wx[o.x] * wy[o.y]; if (dot(c, uSea) > 0.0) B += w; else A += w;',
        '  }',
        '  m = B.a; land = A.a > 0.004 ? A.rgb / A.a : B.rgb; sea = B.a > 0.004 ? B.rgb / B.a : A.rgb;',
        '}',
        /* one crater per lattice cell: bowl and rim (x = height, yzw = slope) */
        'vec4 crater(vec3 q, vec3 P, float dens, float fwq) {',
        '  vec3 i = floor(q); float r = h31(i + 7.3); if (r > dens) return vec4(0.0);',
        '  float rad = 0.14 + 0.3 * fract(r * 91.7) * fract(r * 53.1);',
        '  vec3 o = vec3(h31(i + 1.1), h31(i + 4.7), h31(i + 9.4)), d = q - i - mix(vec3(rad * 1.15), vec3(1.0 - rad * 1.15), o);',
        '  d -= P * dot(d, P) * 0.6;',
        '  float l = length(d), x = l / rad, w = max(0.16, 1.1 * fwq / rad), e = (x - 1.0) / w, rim = exp(-e * e) * 0.16 / w;',
        '  float s = (x < 1.0 ? 1.5 * x * smoothstep(0.0, 0.5, x) : 0.0) - 0.8 * e * rim / w;',
        '  return vec4((x < 1.0 ? x * x - 1.0 : 0.0) + 0.6 * rim, d / max(l, 0.001) * s);',
        '}',
        /* plates: x = distance to the nearest border (in cells), y = a number of their own for every plate; the eight nearest cells are enough */
        'vec2 plates(vec3 q) {',
        '  vec3 i = floor(q - 0.5), f = q - i; float a = 9.0, b = 9.0, id = 0.0; int n = 8 + int(uHasMap) - 1;',
        '  for (int k = 0; k < n; k++) {',
        '    vec3 o = vec3(k & 1, (k >> 1) & 1, k >> 2), r = h33(i + o), d = o + 0.2 + 0.6 * r - f; float l = dot(d, d);',
        '    if (l < a) { b = a; a = l; id = r.x + r.y; } else if (l < b) b = l;',
        '  }',
        '  return vec2(sqrt(b) - sqrt(a), fract(id * 3.7));',
        '}',
        /* one light per lattice cell, never smaller than a pixel; a wider one is dimmer, so nothing flickers while the planet turns */
        'float spark(vec3 q, float dens, float fwq) {',
        '  vec3 i = floor(q), c = fract(q) - 0.5; float r = h31(i + 11.7);',
        '  vec3 o = (vec3(h31(i + 3.1), h31(i + 5.7), h31(i + 9.2)) - 0.5) * 0.5;',
        '  float rad = clamp(1.15 * fwq, 0.22, 0.5), e = 0.22 / rad;',
        '  return smoothstep(0.0, 0.12, r - 1.0 + dens) * (1.0 - smoothstep(0.0, rad, length(c - o))) * 1.7 * e * (0.35 + 0.65 * fract(r * 37.0));',
        '}',
        'void main() {',
        '  vec3 P = normalize(vP), L = normalize(vLo), V = normalize(vVo);',
        '  float ndl = dot(P, L), fw = length(fwidth(P)), on = uDetail; int oct = int(uOct) + 1;',
        '  vec2 uv = uvOf(P), gx = dFdx(uv), gy = dFdy(uv);',
        '  float cl = sqrt(max(1.0 - P.y * P.y, 0.0)), mag = 0.225 * fw * uTexSize.y;',
        /* the seam jumps by one turn; towards the poles the texels crowd, but what they show does not */
        '  gx.x = (gx.x - floor(gx.x + 0.5)) * cl; gy.x = (gy.x - floor(gy.x + 0.5)) * cl;',
        /* relief: ridges in chains; steep ground takes less of the next octave, as erosion does. Wind stretches the ridges of a desert */
        '  float h = 0.0, a = 0.5, f = 23.0, m = 0.0; vec3 D = vec3(0.0), base = uFlat; mat3 R = RA; vec3 st = vec3(1.0, 1.0 + 1.3 * uRel.y, 1.0);',
        '  vec2 broad = vec2(0.0); for (int k = 0; k < min(oct, 2); k++) broad[k] = vn(P * (6.5 + 7.5 * float(k)) + 3.0 + 37.0 * float(k));',
        '  float chain = mix(0.35, 1.15, smoothstep(0.35, 0.68, broad.x));',
        '  int deep = ndl < -0.2 && uGlow != 1.0 ? 2 : oct + 1;',
        '  for (int k = 0; k < deep; k++) {',
        '    float w = on * seen(fw, f); if (w <= 0.0) break;',
        '    vec4 n = gnd(R * ((P + 0.002 * D) * st) * f + f); float s = n.x, c = sqrt(s * s + 0.0016 + fw * fw * f * f), r = uRel.x * (k > 1 ? 0.7 : 1.0), g = a * w / (1.0 + 0.22 * dot(D, D));',
        '    h += mix(s, 0.45 - 1.6 * c, r) * g; D += mix(1.0, -1.6 * s / c, r) * (n.yzw * R) * st * g;',
        '    f *= 2.13; a *= k == 0 ? 1.3 : 0.9; R = RA * R;',
        '  }',
        '  h *= chain; D *= chain;',
        '  vec3 warp = D * 0.003;',
        '  if (uHasMap > 0.5) {',
        '    vec3 far = textureGrad(map, uv, gx, gy).rgb; base = far; m = step(0.0001, dot(far, uSea));',
        '    if (mag < 1.0) {',
        '      vec3 land, sea; float s;',
        '      around(uvOf(normalize(P + warp)), land, sea, s);',
        '      float e = clamp(0.4 * mag, 0.03, 0.4), t = s + 0.22 * h * (1.0 - abs(2.0 * s - 1.0));',
        '      float k = smoothstep(0.5 - e, 0.5 + e, t), shelf = (1.0 - smoothstep(0.5, 1.0, t)) * uTone.y;',
        '      sea = sea * (1.0 + 0.2 * h * uTone.y + 0.7 * shelf) + vec3(0.0, 0.05, 0.05) * shelf * uWet;',
        '      vec3 near = mix(land, sea, k); float b = smoothstep(0.5, 1.0, mag);',
        '      base = mix(near, far, b); m = mix(k, m, b);',
        '    }',
        '  }',
        '  float dry = 1.0 - m * step(0.01, dot(abs(uSea), vec3(1.0)));',
        '  h *= dry; D *= dry;',
        '  if (uRel.y > 0.0) {',
        '    float ph = dot(P, vec3(66.0, 150.0, 43.0)) + 5.0 * broad.y + 4.0 * broad.x, w = on * seen(fw, 75.0) * uRel.y * (1.0 - smoothstep(0.42, 0.6, broad.x)) * smoothstep(0.35, 0.6, broad.y);',
        '    float s = sin(ph + 0.6 * sin(ph)); h += 0.4 * w * s; D += w * 1.1 * cos(ph) * vec3(0.4, 0.88, 0.26);',
        '  }',
        '  float cr = 0.0, night = 1.0 - smoothstep(-0.12, 0.08, ndl);',
        '  if (uRel.w > 0.0 && night < 1.0) {',
        '    f = 5.0; R = mat3(1.0); a = uRel.w * dry;',
        '    for (int k = 0; k < oct + 1; k++) {',
        '      float w = on * seen(fw, f * 2.0); if (w <= 0.0) break;',
        '      vec4 c = crater(R * P * f + f, R * P, 0.55, fw * f) * w * a; h += 0.4 * c.x; cr += c.x; D += 0.75 * c.yzw * R;',
        '      f *= 2.4; a *= 0.86; R = RA * R;',
        '    }',
        '  }',
        /* where people live: the map's own lights, spread (a small first map has fewer); without any the street work is skipped */
        '  vec4 em = vec4(0.0); float far = 0.0, towns = 0.0;',
        '  if (uHasEm > 0.5 && (night > 0.0 || uGlow == 1.0)) {',
        '    float size = float(textureSize(emissiveMap, 0).x), lod = max(log2(size / 256.0), 0.0), gain = clamp(1024.0 / size, 1.0, 2.5);',
        '    em = soft(emissiveMap, uvOf(normalize(P + warp)), uGlow == 1.0 ? 0.0 : lod); vec3 e = textureLod(emissiveMap, uv, lod + 2.0).rgb; far = max(e.r, e.b);',
        '    if (uGlow != 1.0) { far = min(6.0 * gain * far, 1.0); towns = min(2.8 * gain * max(em.r, em.b) + 0.12 * far, 1.0); if (uGlow > 1.5) towns = 0.2 + 0.8 * towns; }',
        '  }',
        /* plates: cracks in the ice, the crust of lava, streets and districts */
        '  vec2 edge = vec2(0.0), plate = vec2(0.5);',
        '  if (uCell.x > 0.0 && (uCell.w > 0.0 || towns > 0.004)) {',
        '    f = uCell.x; float wd = uCell.z; vec3 q = P + warp * 1.8;',
        '    for (int k = 0; k < min(oct, 3) - 1; k++) {',
        '      float w = on * seen(fw, f * 1.4); if (w <= 0.0) break;',
        '      vec2 c = plates(q * f + f); float px = max(wd, 1.5 * fw * f), l = (1.0 - smoothstep(0.2 * px, px, c.x)) * min(1.6 * wd / px, 1.0) * w;',
        '      if (k == 0) { edge.x = l; plate.x = mix(0.5, c.y, w); } else { edge.y = l; plate.y = mix(0.5, c.y, w); }',
        '      f = uCell.y; wd *= 0.8; q = RA * q;',
        '    }',
        '  }',
        '  float crack = min(edge.x + 0.7 * edge.y, 1.0) * uRel.z * dry, steep = clamp(0.5 * dot(D, D), 0.0, 1.0);',
        '  vec3 tint = mix(vec3(1.08, 1.0, 0.88), vec3(0.92, 1.0, 1.09), smoothstep(0.25, 0.75, broad.y + 0.12 * h));',
        '  base = mix(base, uFlat, uCalm * on);',
        '  base *= mix(vec3(1.0), tint * (0.84 + 0.32 * broad.x), uTone.x * dry) * clamp(1.0 + 0.32 * h, 0.5, 1.5);',
        '  base *= 1.0 + 0.3 * clamp(cr, -0.8, 0.8) * uRel.w; if (uGlow > 1.5) base *= mix(1.0, (0.78 + 0.22 * plate.x + 0.3 * plate.y) * (1.0 + 0.3 * edge.x + 0.4 * edge.y), dry);',
        '  base = mix(base, dot(base, LUM) * vec3(1.02, 0.96, 0.9), 0.4 * steep * uTone.x);',
        '  base = mix(base, base * vec3(0.45, 0.62, 0.8), 0.75 * crack);',
        '  vec3 Nb = normalize(P - uTone.z * (D - P * dot(D, P)));',
        '  float slope = mix(dot(Nb, L), ndl, m), diff = smoothstep(-0.08, 0.3, slope) * (0.4 + 0.6 * max(slope, 0.0)) * smoothstep(-0.14, 0.05, ndl);',
        /* the shadow of the clouds, where the ray to the star crosses their shell, and the shadow of the rings */
        '  if (uCloud.y > 0.0) {',
        '    vec2 cu = uvOf(normalize(P + L * 0.02 / max(ndl, 0.3))); cu.x -= uCloud.x;',
        '    diff *= 1.0 - uCloud.y * textureLod(uCloudMap, cu, 1.0).a * smoothstep(0.0, 0.25, ndl);',
        '  }',
        '  diff *= ringShade(P, L);',
        '  float lum = dot(base, LUM);',
        '  vec3 col = mix(base, vec3(lum), 0.5) / (1.0 + 1.3 * lum) * ambient * vec3(0.68, 0.95, 1.45) + 1.12 * base * diff * uLightCol;',
        '  vec3 H = normalize(L + V); float nh = max(dot(normalize(P - 4.0 * warp), H), 0.0), fres = 1.0 - max(dot(P, V), 0.0);',
        '  col += vec3(1.0, 0.94, 0.82) * diff * m * uWet * (0.22 * pow(nh, 300.0) + 0.1 * pow(nh, 60.0) + 0.05 * pow(nh, 12.0)) * (1.0 + fres * fres);',
        '  col += vec3(0.8, 0.92, 1.0) * diff * uTone.w * pow(max(dot(Nb, H), 0.0), 40.0) * 0.25;',
        '  if (uHasEm > 0.5) {',
        '    if (uGlow == 1.0) {',
        '      float zone = smoothstep(0.05, 0.05 + clamp(0.1 * mag + 0.04, 0.04, 0.12), em.r + 0.03 * h), flow = smoothstep(0.24, 0.7, em.r);',
        '      float web = max(edge.x, 0.6 * edge.y), crust = 0.05 + 0.34 * plate.x * plate.x * plate.x + 0.07 * plate.y + 0.05 * h;',
        '      float heat = mix(0.62 * edge.x * smoothstep(0.03, 0.35, far), max(max(crust, 0.8 * web), flow * (0.75 + 0.25 * plate.y + 0.2 * h)), zone);',
        '      vec3 glow = vec3(1.0, 0.16, 0.02) * smoothstep(0.0, 0.5, heat) + vec3(0.0, 0.34, 0.03) * smoothstep(0.35, 0.8, heat) + vec3(0.0, 0.25, 0.28) * smoothstep(0.75, 1.15, heat);',
        '      col = mix(col, col * 0.4, zone) + 0.92 * glow * (1.0 - 0.45 * smoothstep(-0.05, 0.3, ndl)) + base * vec3(2.6, 0.6, 0.1) * far * (1.0 - zone);',
        '    } else if (towns > 0.004) {',
        '      float t = 0.0, p = 0.0; f = 47.0; a = 0.8; R = RA;',
        '      for (int k = 0; k < oct; k++) { t += a * (vn(R * P * f) - 0.5) * seen(fw, 0.6 * f); f *= 2.3; a *= 0.7; R = RA * R; }',
        '      float I = smoothstep(0.12, 0.95, towns * (1.0 + 1.6 * t) + 0.35 * t * smoothstep(0.0, 0.2, towns));',
        /* the lights keep the size of a pixel: with distance the finest lattice gives way to the next coarser one */
        '      float fl = fw * sqrt(max(1.0 - fres, 0.05)), lv = max(log2(fl * 760.0) / 0.737, 0.0), j = floor(lv), fr = lv - j; f = 330.0 * pow(0.6, j);',
        '      for (int k = 0; k < oct; k++) {',
        '        float w = k == 0 ? 1.0 - fr : k < oct - 1 ? 1.0 : max(fr, j < 0.5 ? 0.6 * (1.0 - fr) : 0.0);',
        '        p += spark(RA * P * f + f, min(1.3 * I + 0.05 * far, 0.9) * w, fl * f); f *= 0.6;',
        '      }',
        '      vec3 hue = mix(vec3(1.0, 0.7, 0.32), em.rgb / max(max(em.r, em.b), 0.02), 0.55);',
        '      float lit = 0.025 * I + 0.1 * I * I * I + 1.9 * p * (0.35 + 0.9 * I) + (0.26 * edge.x + 0.36 * edge.y) * smoothstep(0.05, 0.8, I + 0.45 * far);',
        '      vec3 fine = min(hue * lit + vec3(0.9, 0.95, 1.0) * 0.5 * max(lit - 0.7, 0.0), vec3(0.95)), dots = textureGrad(emissiveMap, uv, gx, gy).rgb;',
        '      col += mix(dots * (0.25 + max(dots.r, dots.b)), fine, on) * night * (1.0 - 0.9 * m) * smoothstep(0.03, 0.4, 1.0 - fres);',
        '    }',
        '  }',
        '  gl_FragColor = vec4(enc(knee(col)), 1.0);',
        '}'
    ].join('\n');

    // Gas giants: one column of the map is the colour of every band; wind, eddies and the storm are noise that flows with the jets.
    const GAS_FINE = [
        'uniform float uTime; uniform vec4 uStorm; uniform vec4 uJet;',
        'vec3 turnY(vec3 p, float a) { float c = cos(a), s = sin(a); return vec3(c * p.x + s * p.z, p.y, c * p.z - s * p.x); }',
        /* colour of the band at one point of the flow; every octave is carried by the one before */
        'vec3 bands(vec3 P, float fw) {',
        '  vec3 st = vec3(0.85, 3.2, 0.85), D = vec3(0.0); float lat = asin(clamp(P.y, -1.0, 1.0)), f = 3.0, a = 1.0, h = 0.0; int n = int(uOct) + 3;',
        '  for (int k = 0; k < n; k++) {',
        '    float w = k < 2 ? 1.0 : uDetail * seen(fw, f * 2.0); if (w <= 0.0) break;',
        '    vec4 g = gnd(P * st * f + D * 0.38 + f); h += g.x * a * w; D += g.yzw * a * w; f *= 2.3; a *= 0.6;',
        '  }',
        '  float fine = vn(vec3(lat * 31.0 + 0.5 * h, 3.5, 7.5)) * 0.6 + vn(vec3(lat * 83.0 + 1.4 * h, 9.5, 1.5)) * 0.4;',
        '  float v = lat * 0.31830989 + 0.5 + 0.026 * h + 0.012 * (fine - 0.5);',
        '  return textureLod(map, vec2(uJet.z, clamp(v, 0.004, 0.996)), 0.0).rgb * (0.76 + 0.44 * fine) * (1.0 + 0.16 * h);',
        '}',
        'void main() {',
        '  vec3 P = normalize(vP), L = normalize(vLo), V = normalize(vVo), base = uFlat;',
        '  float ndl = dot(P, L), fw = length(fwidth(P));',
        '  if (uHasMap > 0.5) {',
        '    vec3 Q = P; float sd = 9.0, lat = asin(clamp(P.y, -1.0, 1.0));',
        /* the storm: a slanted oval that winds the bands around itself */
        '    if (uStorm.w > 0.0 && dot(P, uStorm.xyz) > 0.0) {',
        '      vec3 d = P - uStorm.xyz, ex = normalize(vec3(uStorm.z, 0.0, -uStorm.x)), ey = cross(uStorm.xyz, ex);',
        '      vec2 c = vec2(dot(d, ex) * 0.56, dot(d, ey)) / uStorm.w; sd = length(c);',
        '      if (sd < 1.7) {',
        '        float an = 2.2 * (1.0 - smoothstep(0.0, 1.6, sd)) * (2.4 - sd), cs = cos(an), sn = sin(an);',
        '        vec2 t = vec2(cs * c.x - sn * c.y, sn * c.x + cs * c.y) * uStorm.w; Q = normalize(uStorm.xyz * dot(P, uStorm.xyz) + ex * t.x / 0.56 + ey * t.y);',
        '      }',
        '    }',
        /* two phases of the same wind hide each other's restart */
        '    float jet = 0.6 * sin(lat * uJet.x + uJet.y) + 0.4 * sin(lat * uJet.x * 2.3 + 1.7 * uJet.y); vec3 sum = vec3(0.0); int two = 1 + int(uHasMap);',
        '    for (int k = 0; k < two; k++) { float a = fract(uTime / 40.0 + 0.5 * float(k)); sum += bands(turnY(Q, 0.1 * jet * (a - 0.5) + 0.3 * float(k)), fw) * (1.0 - abs(2.0 * a - 1.0)); }',
        '    base = sum;',
        '    if (sd < 1.7) {',
        '      float inner = 1.0 - smoothstep(0.55, 1.0, sd), r = (sd - 1.08) / 0.16;',
        '      vec3 warm = mix(dot(base, LUM) * vec3(1.55, 0.86, 0.56), base, 0.25);',
        '      base = mix(base, warm * (0.75 + 0.45 * smoothstep(0.0, 0.8, sd)), 0.85 * inner) * (1.0 + 0.35 * exp(-r * r));',
        '    }',
        '  }',
        '  float diff = smoothstep(-0.1, 0.34, ndl) * (0.36 + 0.64 * max(ndl, 0.0)) * ringShade(P, L);',
        '  vec3 col = base * (ambient * vec3(0.7, 0.85, 1.25) / (1.0 + 1.3 * dot(base, LUM)) + 1.12 * diff * uLightCol) * (0.62 + 0.38 * sqrt(max(dot(P, V), 0.0)));',
        '  gl_FragColor = vec4(enc(knee(col)), 1.0);',
        '}'
    ].join('\n');

    const CLOUD_HEAD = [
        'uniform sampler2D map; uniform vec3 lightPos; uniform float ambient; uniform vec3 uLightCol; uniform float uSrgb; uniform float uOct; uniform float uDetail; uniform vec4 uPuff;',
        'varying vec2 vUv; varying vec3 vN; varying vec3 vVP; varying vec3 vP; varying vec3 vLo; varying vec3 vVo;'
    ].join('\n');

    const CLOUD_LOW = [
        'void main() {',
        '  float ndl = dot(normalize(vN), normalize(lightPos - vVP)), diff = smoothstep(-0.1, 0.34, ndl) * (0.45 + 0.55 * max(ndl, 0.0));',
        '  vec4 t = texture2D(map, vUv);',
        '  gl_FragColor = vec4(enc(knee(t.rgb * (ambient + 0.95 * diff * uLightCol))), t.a);',
        '}'
    ].join('\n');

    // uPuff: how much the noise eats the edges, cover taken away, strength of the swirls inside, shade of the side away from the star.
    const CLOUD_FINE = [
        'void main() {',
        '  vec3 P = normalize(vP), L = normalize(vLo), V = normalize(vVo);',
        '  float ndl = dot(P, L), fw = length(fwidth(P));',
        '  vec2 uv = uvOf(P), gx = dFdx(uv), gy = dFdy(uv); float cl = sqrt(max(1.0 - P.y * P.y, 0.0));',
        '  gx.x = (gx.x - floor(gx.x + 0.5)) * cl; gy.x = (gy.x - floor(gy.x + 0.5)) * cl;',
        '  vec4 t = textureGrad(map, uv, gx, gy);',
        '  float a = t.a, shade = 1.0, near = uDetail * seen(fw, 14.0), n = 0.0, f = uPuff.z > 0.3 ? 5.0 : 14.0, k1 = 1.0; vec3 D = vec3(0.0); mat3 R = RA; float f0 = f; int oct = int(uOct) + 2;',
        '  if (near > 0.0 && textureLod(map, uv, 3.0).a > 0.004) {',
        '    for (int k = 0; k < oct; k++) {',
        '      float w = uDetail * seen(fw, f); if (w <= 0.0) break;',
        '      vec4 g = gnd(R * (P * vec3(1.0, 1.5, 1.0)) * f + 0.36 * D); n += g.x * k1 * w; D += (g.yzw * R) * k1 * w; f *= 2.2; k1 *= 0.62; R = RA * R;',
        '    }',
        '    a = mix(a, soft(map, uvOf(normalize(P + D * 0.05 / f0)), 0.0).a, near);',
        '    float eat = clamp(uPuff.x * (0.5 - 0.9 * n) * near + uPuff.y, 0.0, 0.95); a = min(clamp((a - eat) / (1.0 - eat), 0.0, 1.0) * 1.15, 0.96);',
        '    float toward = textureLod(map, uvOf(normalize(P + L * 0.016)), 1.0).a;',
        '    shade = clamp(1.0 - uPuff.w * (toward - a) - 0.2 * uPuff.w * dot(D, L), 0.45, 1.15) * (1.0 + uPuff.z * n);',
        '    t.rgb *= mix(vec3(1.0), mix(vec3(0.62, 0.5, 0.42), vec3(1.06, 1.04, 0.96), smoothstep(-0.55, 0.45, n)), smoothstep(0.2, 0.4, uPuff.z));',
        '  }',
        '  float diff = smoothstep(-0.1, 0.3, ndl) * (0.4 + 0.6 * max(ndl, 0.0)), x = (ndl - 0.06) / 0.13;',
        '  vec3 col = t.rgb * mix(vec3(0.8, 0.87, 1.0), vec3(1.0), clamp(shade, 0.0, 1.0)) * (ambient * vec3(0.7, 0.85, 1.25) + 0.92 * shade * diff * uLightCol * mix(vec3(1.0), vec3(1.25, 0.72, 0.42), 0.7 * exp(-x * x)));',
        '  float silver = pow(max(0.0, -dot(L, V)), 5.0) * smoothstep(-0.2, 0.26, ndl) * (1.0 - shade * 0.5);',
        '  col += vec3(1.0, 0.76, 0.52) * silver * (0.32 + 0.5 * (1.0 - a));',
        '  gl_FragColor = vec4(enc(knee(col)), a * smoothstep(0.04, 0.34, dot(P, V)));',
        '}'
    ].join('\n');

    // Air: b is how far the line of sight passes from the centre (1 = ground). It thickens towards the limb and thins out to nothing at uShell.
    const ATMO_FRAG = [
        'uniform vec3 lightPos; uniform vec3 uColor; uniform float uK; uniform float uSrgb; uniform float uShell; uniform float uHaze;',
        'varying vec2 vUv; varying vec3 vN; varying vec3 vVP; varying vec3 vP; varying vec3 vLo; varying vec3 vVo;',
        'void main() {',
        '  vec3 N = normalize(vN), L = normalize(lightPos - vVP), V = normalize(-vVP);',
        '  float nv = clamp(dot(N, V), 0.0, 1.0), b = uShell * sqrt(1.0 - nv * nv), h = clamp((b - 1.0) / (uShell - 1.0), 0.0, 1.0);',
        '  float path = b < 1.0 ? mix(uHaze, 1.0, pow(1.0 - sqrt(1.0 - b * b), 2.4)) : exp(-4.2 * h) * (1.0 - smoothstep(0.35, 1.0, h));',
        '  float s = dot(N, L), x = (s - 0.0) / 0.16, day = smoothstep(-0.3, 0.45, s), dusk = exp(-x * x);',
        /* A thin blue airglow behind the terminator, with a warmer forward-scattering layer on the sunlit limb. */
        '  float glow = exp(-abs(b - 1.001) * 112.0) * (1.0 - smoothstep(0.65, 1.0, h));',
        '  float forward = pow(max(-dot(L, V), 0.0), 4.0);',
        '  float a = clamp(uK * (path * (0.085 + day * (0.79 + forward)) + glow * (0.21 + 0.24 * dusk)), 0.0, 1.0);',
        '  vec3 scatter = mix(mix(uColor, vec3(0.08, 0.39, 0.95), 0.42), uColor * 1.12, day);',
        '  vec3 col = mix(scatter, vec3(1.0, 0.4, 0.14), 0.82 * dusk * path) + glow * day * vec3(0.18, 0.2, 0.25);',
        '  gl_FragColor = vec4(enc(min(col, vec3(0.96))) * a, 0.55 * a);',
        '}'
    ].join('\n');

    const RING_VERT = [
        'varying vec2 vL; varying vec3 vN; varying vec3 vVP; varying vec3 vC;',
        'void main() {',
        '  vL = position.xy; vN = normalize(normalMatrix * vec3(0.0, 0.0, 1.0)); vC = modelViewMatrix[3].xyz;',
        '  vec4 mv = modelViewMatrix * vec4(position, 1.0); vVP = mv.xyz;',
        '  gl_Position = projectionMatrix * mv;',
        '}'
    ].join('\n');

    // Rings: the fine grooves come with nearness, and the planet throws its shadow across them.
    const RING_FRAG = [
        'uniform sampler2D map; uniform vec3 lightPos; uniform float uRatio; uniform vec3 uLightCol; uniform float uSrgb; uniform float uR; uniform float uOct;',
        'varying vec2 vL; varying vec3 vN; varying vec3 vVP; varying vec3 vC;',
        'void main() {',
        '  float l = length(vL), t = (l - 1.0) / max(uRatio - 1.0, 0.001), fw = fwidth(t);',
        '  vec4 s = texture2D(map, vec2(clamp(t, 0.0, 1.0), 0.5));',
        '  vec3 L = normalize(lightPos - vVP), q = vC - vVP; float along = dot(q, L), off = length(q - L * along);',
        '  if (uOct > 0.5) s.a *= 0.86 + 0.3 * mix(0.5, 0.6 * vn(vec3(t * 210.0, 1.5, 3.5)) + 0.4 * vn(vec3(t * 520.0, 7.5, 1.5)), 1.0 - smoothstep(0.2, 0.7, fw * 520.0));',
        '  float lit = (0.3 + 0.7 * abs(dot(normalize(vN), L))) * (along > 0.0 ? 0.06 + 0.94 * smoothstep(0.97 * uR, 1.03 * uR, off) : 1.0);',
        '  vec3 col = s.rgb * lit * (0.6 + 0.5 * uLightCol);',
        '  gl_FragColor = vec4(enc(min(col, vec3(0.95))), s.a);',
        '}'
    ].join('\n');


    /* The look of every kind. sea: weights that make water texels positive (blue, or green on toxic worlds; the crevasses of ice count
       as sea). rel: ridges, dunes, cracks, craters. tone: colour variation, shallow water, height of the relief, ice glint.
       cell: size of the large and the small plates, width of their borders, 1 = by day as well. puff: see CLOUD_FINE. air: strength, haze over the middle of the disc, height of the shell. */
    const BLUE = [-1, 0, 0.4], NONE = [0, 0, 0];
    const LOOK = {
        terran: { sea: BLUE, rel: [0.9, 0, 0, 0], tone: [1, 1, 0.16, 0], wet: 1, cell: [19, 58, 0.03, 0], puff: [0.55, 0.02, 0.24, 0.5], air: [1, 0.07, 1.075] },
        ocean: { sea: BLUE, rel: [0.8, 0, 0, 0], tone: [1, 1, 0.14, 0], wet: 1, cell: [19, 58, 0.03, 0], puff: [0.6, 0.06, 0.24, 0.5], air: [1.05, 0.08, 1.08] },
        desert: { sea: NONE, rel: [0.7, 1, 0, 0.08], tone: [1, 0, 0.09, 0], wet: 0, cell: [19, 58, 0.03, 0], puff: [0.5, 0, 0.2, 0.4], air: [0.7, 0.05, 1.06] },
        jungle: { sea: BLUE, rel: [0.35, 0, 0, 0], tone: [1, 0.6, 0.15, 0], wet: 1, cell: [19, 58, 0.03, 0], puff: [0.7, 0.16, 0.26, 0.5], air: [0.95, 0.1, 1.085] },
        ice: { sea: BLUE, rel: [0.6, 0, 0.8, 0.25], tone: [0.5, 0, 0.13, 1], wet: 0, cell: [10, 28, 0.05, 1], puff: [0.55, 0, 0.2, 0.4], air: [0.6, 0.03, 1.055] },
        tundra: { sea: BLUE, rel: [0.75, 0, 0.35, 0.08], tone: [0.9, 0.7, 0.16, 0], wet: 1, cell: [14, 37, 0.04, 1], puff: [0.55, 0.02, 0.24, 0.5], air: [0.7, 0.05, 1.06] },
        lava: { sea: NONE, rel: [0.75, 0, 0, 0], tone: [0.7, 0, 0.17, 0], wet: 0, cell: [24, 62, 0.1, 1], puff: [0.5, 0, 0.2, 0.3], air: [0.6, 0.02, 1.065] },
        barren: { sea: NONE, rel: [0.6, 0, 0, 1], tone: [0.7, 0, 0.17, 0], wet: 0, cell: [0, 0, 0, 0], puff: [0, 0, 0, 0], air: [0, 0, 1.03] },
        toxic: { sea: [-1, 1, 0], rel: [0.5, 0, 0, 0], tone: [1, 0.5, 0.15, 0], wet: 0.4, cell: [0, 0, 0, 0], puff: [0.6, 0.02, 0.6, 0.8], air: [1, 0.07, 1.09] },
        gasgiant: { sea: NONE, rel: [0, 0, 0, 0], tone: [0, 0, 0, 0], wet: 0, cell: [0, 0, 0, 0], puff: [0, 0, 0, 0], air: [0.8, 0.05, 1.05] },
        city: { sea: BLUE, rel: [0.3, 0, 0, 0], tone: [0.7, 0.5, 0.1, 0], wet: 1, cell: [33, 96, 0.04, 1], puff: [0.55, 0.05, 0.24, 0.5], air: [0.75, 0.05, 1.065] }
    };

    const join = function () { return Array.prototype.join.call(arguments, '\n'); };
    const pick = function (low, fine) { return join('#if FINE == 1', NOISE, SLOPE, fine, '#else', low, '#endif'); };
    ST.view3dPlanetShaders = {
        NOISE: NOISE, LOOK: LOOK, SURF_VERT: SURF_VERT, SURF_FRAG: join(SURF_HEAD, TAIL, pick(SURF_LOW, join(SHADE, SURF_FINE))), GAS_FRAG: join(SURF_HEAD, TAIL, pick(SURF_LOW, join(SHADE, GAS_FINE))),
        CLOUD_FRAG: join(CLOUD_HEAD, TAIL, pick(CLOUD_LOW, CLOUD_FINE)), ATMO_FRAG: ATMO_FRAG.replace('void main', TAIL + '\nvoid main'),
        RING_VERT: RING_VERT, RING_FRAG: RING_FRAG.replace('void main', join(NOISE, TAIL) + '\nvoid main')
    };
})(typeof window !== 'undefined' ? window : globalThis);
