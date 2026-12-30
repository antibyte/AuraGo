(function () {
    'use strict';

    // GLSL of the Voxel World harbour (voxel-harbour-scene.js). The city is a set of rendered pictures, one per light,
    // from one fixed camera (assets/voxel-harbour/world/render.py). `light` adds them up for the hour, `view` puts them
    // over a live sky and a live lagoon that is computed on the same camera, `sprite` draws ships and the garden wall,
    // `life` draws petals, gulls, smoke and floating lanterns, `blocks` draws the cubes of the window effects.

    const HEAD = '#version 300 es\nprecision highp float;\nprecision highp int;\n';

    // Camera of the pictures: eye (-12,-620,150) looking at (-12,300,98), 40 degrees wide, 16:9, sea level z = 0.
    const CAMERA = `
const vec3 EYE = vec3(-12., -620., 150.);
const vec3 FWD = vec3(0., .998407, -.056432);
const vec3 UPV = vec3(0., .056432, .998407);
const vec2 LENS = vec2(.363970, .204733);
const float HORIZON = .36196;
vec3 ray(vec2 p) { return FWD + vec3((p.x * 2. - 1.) * LENS.x, 0., 0.) + UPV * ((1. - 2. * p.y) * LENS.y); }
vec3 project(vec3 w) {
    vec3 q = w - EYE; float z = dot(q, FWD);
    return vec3(q.x / z / LENS.x * .5 + .5, .5 - dot(q, UPV) / z / LENS.y * .5, z);
}
`;
    const COLOUR = `
vec3 tone(vec3 x) {
    x = max(x, 0.) * .72;
    x = clamp((x * (2.51 * x + .03)) / (x * (2.43 * x + .59) + .14), 0., 1.);
    return mix(x * 12.92, 1.055 * pow(x, vec3(1. / 2.4)) - .055, step(.0031308, x));
}
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float reach(float code) { return 200. * pow(40., (code - 1.) / 62.); }
float haze(float z) { return 1. - exp(-max(z - 900., 0.) / 5200.); }
`;

    const FULL = HEAD + `
out vec2 vUv;
void main() { vec2 q = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); vUv = vec2(q.x, 1. - q.y); gl_Position = vec4(q * 2. - 1., 0., 1.); }
`;

    // Sum of sky, three suns and moon light for the current hour, with air in front of far things. Lamps stay separate.
    const LIGHT = HEAD + COLOUR + `
in vec2 vUv; out vec4 o;
uniform sampler2D uSky, uSunA, uSunB, uSunC, uData;
uniform vec4 uScale; uniform vec3 cSky, cA, cB, cC, cAir; uniform float uFar;
vec2 at() { return vec2(vUv.x, 1. - vUv.y); }                    // framebuffer rows run upwards, picture rows downwards
vec3 plate(sampler2D t, float s) { return pow(texture(t, at()).rgb, vec3(2.2)) * s; }
void main() {
    vec2 d = texture(uData, at()).rg;
    vec3 c = plate(uSky, uScale.x) * cSky + plate(uSunA, uScale.y) * cA + plate(uSunB, uScale.z) * cB + plate(uSunC, uScale.w) * cC;
    float z = d.g > 0. ? reach(floor(d.g * 255. / 4. + .5)) : 900.;
    c = mix(c, cAir, haze(z) * uFar);
    o = vec4(c * d.r, d.r);
}
`;

    const VIEW = HEAD + CAMERA + COLOUR + `
in vec2 vUv; out vec4 o;
uniform sampler2D uLit, uData, uMask, uLamp, uMirror, uMirrorLamp, uClouds, uShore;
uniform vec4 uCrop, uPlate, uCloudScale, uShoreBox, uBeam;
uniform vec3 cSky, cA, cB, cC, cLamp, cAir, uZenith, uHorizon, cGlow, cGlint, uGlint;
uniform float uTime, uExposure, uDusk, uStars, uMist, uRays, uLampScale, uMirrorLampScale, uDetail;
uniform vec4 uWake[4];

vec4 cloudLayer(vec2 q, float seed) {
    if (q.y < 0. || q.y > 1.) return vec4(0.);
    float v = clamp(q.y, .004, .996);
    #define BAND(b) texture(uClouds, vec2(q.x, (float(b) + v) / 5.)).r
    float a = BAND(4);
    if (a < .01) return vec4(0.);
    vec4 l = pow(vec4(BAND(0), BAND(1), BAND(2), BAND(3)), vec4(2.2)) * uCloudScale;
    vec3 c = l.x * cSky * 1.15 + l.y * cA + l.z * cB + l.w * cC;
    return vec4(c, a);
}

vec3 sky(vec2 p, bool full) {
    float h = clamp(p.y / .40, 0., 1.);
    vec3 c = mix(uZenith, uHorizon, pow(h, 1.35));
    c += cGlow * exp(-3.2 * length((p - vec2(1.02, .27)) * vec2(1., 1.9)));
    if (uStars > .01 && full) {
        vec2 g = p * uPlate.zw / 5.; vec2 i = floor(g); float r = hash(i);
        float s = step(.9972, r) * (.55 + .45 * sin(uTime * (.6 + r * 900. - 897.) + r * 5000.));
        c += vec3(.75, .85, 1.) * s * uStars * (1. - h) * .9;
        vec2 m = (p - vec2(.135, .125)) * vec2(16. / 9., 1.) / .046; m = (floor(m * 9.) + .5) / 9.;
        float d = length(m), disc = step(d, 1.);
        float crater = step(length(m - vec2(-.3, .25)), .26) + step(length(m - vec2(.38, -.2)), .2) + step(length(m - vec2(.1, .55)), .16);
        c += (disc * (vec3(1.5, 1.45, 1.25) - crater * .5) + vec3(.09, .13, .22) / (.35 + d * d * .32)) * uStars;
    }
    vec4 a = cloudLayer(vec2(p.x + .22 + uTime * .0005, 1. + (p.y - .315) / .379), 0.);   // strip is 4.69 times as wide as high

    vec3 far = mix(a.rgb, uHorizon * .82 + uZenith * .25, .42);
    c = mix(c, far, a.a * .8);
    if (full) {
        vec4 b = cloudLayer(vec2(p.x * .56 + .72 + uTime * .0010, 1. + (p.y - .345) / .677), 1.);
        c = mix(c, mix(b.rgb, uHorizon * .8 + uZenith * .2, .14), b.a * .96);
    }
    return c;
}

vec3 slope(vec2 P, float L, out float r) {                       // tilt of one flat water tile
    vec2 cell = vec2(3.7, 3.1) * L, id = floor(P / cell), c = (id + .5) * cell;
    id += L * 17.;
    vec2 s = vec2(0.);
    s += vec2(.55, .83) * .055 * cos(dot(c, vec2(.55, .83)) * .031 / L + uTime * .62);
    s += vec2(-.80, .60) * .045 * cos(dot(c, vec2(-.80, .60)) * .052 / L - uTime * .84 + 1.7);
    s += vec2(.96, .28) * .035 * cos(dot(c, vec2(.96, .28)) * .097 / L + uTime * 1.21 + .4);
    float k = uTime * .9 + hash(id) * 40., i = floor(k), f = smoothstep(0., 1., fract(k));
    vec2 a = vec2(hash(id + i * 7.1), hash(id - i * 3.7)), b = vec2(hash(id + (i + 1.) * 7.1), hash(id - (i + 1.) * 3.7));
    a = mix(a, b, f) - .5; s += a * vec2(.11, .17);
    r = mix(hash(id + i * 1.3), hash(id + (i + 1.) * 1.3), f);
    vec2 e = fract(P / cell);
    float edge = smoothstep(.0, .10, e.y) - smoothstep(.86, 1., e.y) * .5;
    return vec3(s, edge);
}

vec3 water(vec2 p, vec3 dir, out float far) {
    float t = -EYE.z / dir.z; vec3 P = EYE + dir * t; far = t;
    float lod = max(log2(t / 560.), 0.), lo = floor(lod), k = smoothstep(.55, 1., lod - lo), r1, r2 = 0.;
    vec3 w = slope(P.xy, exp2(lo), r1);
    if (k > 0.) { vec3 w2 = slope(P.xy, exp2(lo + 1.), r2); w = mix(w, w2, k); r1 = mix(r1, r2, k); }
    float near = 1. / (1. + t / 2600.);
    vec3 N = normalize(vec3(-w.xy * near, 1.)), D = normalize(dir), R = reflect(D, N);
    float fres = .03 + .97 * pow(1. - max(dot(-D, N), 0.), 5.);
    vec2 q = p + vec2(w.x * .16, w.y * .34 - .006) * near * vec2(1., .6);
    q = clamp(q, vec2(.002), vec2(.998));
    vec4 m = texture(uMirror, q);
    vec3 glass = sky(vec2(q.x, clamp(2. * HORIZON - q.y, 0., HORIZON)), false);
    glass = glass * (1. - m.a) + m.rgb;
    vec3 night = vec3(0.);                                       // window light runs down the water in long broken streaks
    for (int i = 0; i < 4; i++) night += pow(textureLod(uMirrorLamp, q + vec2(w.x * .05, (float(i) - 1.) * .022 + w.y * .05), 1.5).rgb, vec3(2.2));
    glass += night * .34 * uMirrorLampScale * cLamp;
    vec2 sh = (P.xy - uShoreBox.xy) / uShoreBox.zw;
    float d = 96.; if (sh.x > 0. && sh.x < 1. && sh.y > 0. && sh.y < 1.) { d = texture(uShore, sh).r; d = d * d * 96.; }
    vec3 day = cSky * .85 + cA * .30 + cB * .55 + cC * .34;
    vec3 body = mix(vec3(.004, .086, .108), vec3(.020, .330, .300), exp(-d / 26.)) * day * (1.5 + r1 * .55);
    vec3 c = mix(body, glass, clamp(fres * 1.12, 0., 1.));
    c *= 1. + (w.z - .8) * .11 * near;
    float spec = pow(max(dot(normalize(R * vec3(1., 1., 1.)), uGlint), 0.), 90.) * smoothstep(.55, .98, r1);
    c += cGlint * spec;
    float ring = sin(d * .62 + uTime * 1.1) * .5 + .5;            // surf at walls and rocks
    vec2 fc = floor(P.xy / 2.2); float fr = hash(fc + floor(uTime * 1.6 + hash(fc) * 6.));
    float foam = step(.62, fr) * smoothstep(5.5, .5, d) + step(.86, fr) * smoothstep(17., 6., d) * smoothstep(.72, .98, ring);
    for (int i = 0; i < 4; i++) {                                // wakes: x, y, heading, strength
        vec4 b = uWake[i]; if (b.w < .01) continue;
        vec2 e = P.xy - b.xy; float back = -e.x * b.z, side = abs(e.y);
        if (back > -4. && back < 190.) {
            float arm = abs(side - back * .15 - 1.5);
            foam += b.w * exp(-max(back, 0.) / 62.) * (step(.35, fr) * smoothstep(3.6 + back * .02, 0., arm) + step(.70, fr) * smoothstep(9., 0., side + back * .02) * .8);
        }
    }
    c = mix(c, day * .62 + glass * .25, clamp(foam, 0., 1.) * .82);
    return mix(c, cAir, haze(t));
}

float beamAt(vec3 dir, float z) {                                // two arms of the lighthouse against the ray of this pixel
    vec3 B = uBeam.xyz, D = normalize(dir); float sum = 0., stop = z * length(dir);
    for (int i = 0; i < 2; i++) {
        float a = uBeam.w + float(i) * 3.14159265; vec3 E = vec3(cos(a), sin(a), -.018), w = EYE - B;
        float b = dot(D, E), d = dot(D, w), e = dot(E, w), den = max(1. - b * b, .0004);
        float t = (b * e - d) / den, s = (e - b * d) / den;
        if (s < 0. || t < 0.) continue;
        t = min(t, stop); vec3 gap = EYE + D * t - (B + E * s); float r = 2.6 + s * .036;
        sum += exp(-dot(gap, gap) / (r * r)) / (1. + s * .0042) * min(1. / sqrt(den), 7.) * .34;
    }
    return sum;
}

void main() {
    vec2 p = uCrop.xy + vUv * uCrop.zw;                          // place on the 16:9 plate
    vec3 mask = texture(uMask, p).rgb;
    vec2 cell = floor(p * vec2(420., 236.));
    float gust = sin(uTime * 1.25 + p.x * 21. + p.y * 9.) * .6 + sin(uTime * 2.3 + hash(cell) * 6.283) * .4;
    vec2 q = p + vec2(gust, gust * .35) * (mask.g * .00052 + mask.b * .00085);
    vec4 lit = texture(uLit, q);
    vec2 data = texture(uData, q).rg;
    vec3 dir = ray(p); float z = 1e5; vec3 back;
    if (lit.a < .995) { if (dir.z < -.0009) back = water(p, dir, z); else back = sky(p, true); }
    else back = vec3(0.);
    float solid = step(.5, data.r); if (solid > .5) z = reach(floor(data.g * 255. / 4. + .5));
    vec3 c = lit.rgb;
    if (mask.r > .02) {                                          // falling water: bright threads that run down in steps
        vec2 g = floor(p * vec2(620., 300.)); float v = noise(vec2(g.x * .55, g.y * .10 - uTime * 3.4)) * .7 + hash(vec2(g.x, floor(g.y * .25 - uTime * 7.))) * .3;
        vec3 fall = (cSky * .95 + cA * .28 + cB * .34 + cC * .30) * (.24 + v * v * 1.45);
        c = mix(c, mix(fall, cAir, .06), mask.r * .86);
    }
    c += back * (1. - lit.a);
    for (int i = 0; i < 2; i++) {                                // spray at the foot of both falls
        vec2 f = (p - (i == 0 ? vec2(.7835, .752) : vec2(.7825, .548))) * vec2(16. / 9., 1.);
        float n = noise(vec2(p.x * 90., p.y * 70. + uTime * .9)) * noise(vec2(p.x * 40. - uTime * .3, p.y * 34. + uTime * .5));
        c = mix(c, cSky * .9 + (cA + cB + cC) * .16, clamp(exp(-dot(f, f) * (i == 0 ? 900. : 2600.)) * n * 2.4, 0., .8));
    }
    float shut = hash(floor(p * vec2(150., 84.)) + 3.1);         // windows light up one after the other at dusk
    float on = smoothstep(shut * .82, shut * .82 + .16, uDusk) * (.94 + .06 * sin(uTime * (2. + shut * 5.) + shut * 90.));
    vec3 lamp = pow(texture(uLamp, q).rgb, vec3(2.2)) * uLampScale;
    c += lamp * cLamp * on;
    c += (pow(textureLod(uLamp, p, 4.).rgb, vec3(2.2)) * .55 + pow(textureLod(uLamp, p, 6.).rgb, vec3(2.2)) * .65) * uLampScale * cLamp * uDusk;
    float veil = noise(vec2(p.x * 3.1 - uTime * .013, p.y * 11.)) * .65 + noise(vec2(p.x * 7.3 + uTime * .021, p.y * 23.)) * .35;
    float band = smoothstep(.30, .43, p.y) * smoothstep(.60, .47, p.y) * smoothstep(950., 1900., z);
    c = mix(c, cAir * 1.08, clamp(band * smoothstep(.34, .85, veil) * uMist, 0., .85));
    if (uRays > .01) {
        vec2 s = (p - vec2(1.06, -.10)) * vec2(16. / 9., 1.); float a = atan(s.y, -s.x);
        float n = noise(vec2(a * 15. + uTime * .03, 1.)) * noise(vec2(a * 33. - uTime * .05, 7.));
        c += cGlow * smoothstep(.12, .62, n) * exp(-length(s) * 1.25) * uRays * smoothstep(500., 2000., z);
    }
    if (uBeam.z > 0. && uDusk > .3) c += vec3(1., .80, .46) * beamAt(dir, z) * uDusk * .40;
    c += max(textureLod(uLit, p, 5.).rgb - .35, 0.) * .10;
    c = tone(c * uExposure);
    float g = dot(c, vec3(.3, .59, .11)); c = mix(vec3(g), c, 1.07);
    vec2 e = vUv - .5; c *= 1. - dot(e, e) * .30;
    c *= 1. - smoothstep(.13, 0., vUv.x) * .20;                   // quieter ground behind the icon column
    o = vec4(c + (hash(gl_FragCoord.xy + fract(uTime)) - .5) / 255., 1.);
}
`;

    // Ships and the wall in front: one cut-out with all lights side by side. uBox = centre, half size on the plate.
    const SPRITE_VS = HEAD + `
uniform vec4 uBox, uCrop; uniform vec2 uTurn; uniform float uFlip, uPivot; out vec2 vUv, vPlate;
void main() {
    vec2 q = vec2(gl_VertexID & 1, gl_VertexID >> 1); vUv = q;
    vec2 k = (q * 2. - 1.) * uBox.zw; k.y -= uPivot * uBox.w;
    k *= vec2(16. / 9., 1.); k = vec2(k.x * uTurn.x - k.y * uTurn.y, k.x * uTurn.y + k.y * uTurn.x); k /= vec2(16. / 9., 1.);
    k.y += uPivot * uBox.w;
    if (uFlip > .5) { vUv.y = 1. - q.y; }
    vPlate = uBox.xy + k; vec2 s = (vPlate - uCrop.xy) / uCrop.zw;
    gl_Position = vec4(s.x * 2. - 1., 1. - s.y * 2., 0., 1.);
}
`;
    const SPRITE = HEAD + COLOUR + `
in vec2 vUv, vPlate; out vec4 o;
uniform sampler2D uSheet, uData; uniform float uScale[5]; uniform vec3 uLight[5], cAir;
uniform float uSwap, uZ, uTime, uExposure, uFlip, uWater, uFade, uDepth;
void main() {
    vec2 uv = vUv; float fade = uFade;
    if (uDepth > .5) {
        vec2 d = texture(uData, vPlate).rg;
        if (d.r > .5 && reach(floor(d.g * 255. / 4. + .5)) < uZ) discard;
    }
    if (uFlip > .5) {                                            // mirror image on moving water
        if (uv.y > uWater) discard;
        float k = uWater - uv.y, row = floor(vPlate.y * 300.);
        uv.x += (sin(row * 1.7 + uTime * 2.1) * .6 + (hash(vec2(row, floor(uTime * 3.))) - .5) * .7) * (.010 + k * .030);
        uv.y = uWater - k * 1.06; fade *= .62 * smoothstep(.95, .1, k / uWater) * (.72 + .28 * sin(row * 2.3 + uTime * 1.3));
    } else if (uWater > 0. && uv.y > uWater + .012 + .006 * sin(uv.x * 60. + uTime * 2.)) discard;
    if (uv.x < 0. || uv.x > 1. || uv.y < 0.) discard;
    if (uSwap > .5) uv.x = 1. - uv.x;
    uv.x = clamp(uv.x, .003, .997);
    vec3 c = vec3(0.); float a = 0.;
    for (int i = 0; i < 5; i++) {
        vec4 t = texture(uSheet, vec2((float(i) + uv.x) / 5., uv.y));
        c += pow(t.rgb, vec3(2.2)) * uScale[i] * uLight[i]; if (i == 0) a = t.a;
    }
    c = tone(mix(c, cAir, haze(uZ)) * uExposure); a *= fade;
    o = vec4(c * a, a);
}
`;

    // Small living things: a = place on the plate, size (plate heights), turn; b = kind, alpha, seed, depth.
    const LIFE_VS = HEAD + `
layout(location = 0) in vec4 a; layout(location = 1) in vec4 b; layout(location = 2) in vec3 c;
uniform vec4 uCrop; out vec2 vQ, vPlate; flat out vec4 vB; flat out vec3 vC;
void main() {
    vec2 q = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2. - 1.; vQ = q; vB = b; vC = c;
    float s = sin(a.w), k = cos(a.w); q = vec2(q.x * k - q.y * s, q.x * s + q.y * k) * a.z;
    vPlate = a.xy + q / vec2(16. / 9., 1.); vec2 e = (vPlate - uCrop.xy) / uCrop.zw;
    gl_Position = vec4(e.x * 2. - 1., 1. - e.y * 2., 0., 1.);
}
`;
    const LIFE = HEAD + COLOUR + `
in vec2 vQ, vPlate; flat in vec4 vB; flat in vec3 vC; out vec4 o; uniform sampler2D uData; uniform float uTime, uExposure;
void main() {
    vec2 d = texture(uData, vPlate).rg; if (d.r > .5 && reach(floor(d.g * 255. / 4. + .5)) < vB.w) discard;
    float a = 0.; vec3 c = vC; int kind = int(vB.x + .5);
    if (kind == 0) { a = step(max(abs(vQ.x), abs(vQ.y)), .72); c *= 1. + .35 * step(vQ.y, 0.) * step(vQ.x, .1); }
    else if (kind == 1) {                                        // gull: a few cubes that beat their wings
        vec2 g = (floor(vQ * 7.) + .5) / 7.; float beat = sin(uTime * (5. + vB.z * 2.) + vB.z * 30.) * smoothstep(.2, .8, sin(uTime * .35 + vB.z * 9.) * .5 + .6);
        float x = abs(g.x), wing = -.10 - x * (.75 * beat + .15) + x * x * .55;
        a = step(abs(g.y - wing), .17 - x * .08) * step(x, .96); a = max(a, step(abs(g.y + .02), .2) * step(x, .16));
        c *= mix(1., .38, step(.74, x)) * (1. - .25 * step(wing, g.y));
    } else if (kind == 2) {                                      // smoke puff made of cubes
        vec2 g = (floor(vQ * 5.) + .5) / 5.; float n = hash(g * 9. + vB.z * 77.); a = step(length(g) + n * .4, .95) * (.55 + n * .45);
    } else if (kind == 4) {                                      // its light on the water: broken bars that shiver
        float row = floor(vQ.y * 14.), n = hash(vec2(row, floor(uTime * 2.6 + vB.z * 9.))), w = mix(.03, .13, n) * (1. - max(vQ.y, 0.) * .55);
        c = tone(c * uExposure * .62); a = step(abs(vQ.x + (n - .5) * .12), w) * step(.30, n) * smoothstep(-.42, -.30, vQ.y) * smoothstep(1., -.2, vQ.y);
        o = vec4(c * a, a * .12) * vB.y; return;
    } else {                                                     // floating paper lantern: wooden frame, warm core, glow
        float r = length(vQ), fine = smoothstep(.9, .45, fwidth(vQ.x) / .026); vec2 g = floor(vQ / .026 + .5), e = abs(g);
        float box = step(e.x, 3.) * step(-4., g.y) * step(g.y, 4.), cap = step(e.x, 1.) * step(-5., g.y) * step(g.y, -5.);
        float wood = box * max(max(step(3., e.x), step(4., e.y)), step(e.x, 0.) * .55) + cap, core = exp(-dot(g - vec2(0., 1.5), g - vec2(0., 1.5)) * .11);
        vec3 paper = mix(vec3(1.05, .30, .05), vec3(1.55, .92, .34), core) * (1.35 + core * .9);
        vec3 lit = tone(mix(paper, vec3(.16, .055, .018), wood * fine) * uExposure), glow = tone(c * uExposure * .55);
        float solid = max(box, cap), halo = (.40 * exp(-r * r * 11.) + .10 * exp(-r * r * 3.)) * smoothstep(1., .75, r);
        c = mix(glow, lit, solid); a = mix(halo, 1., solid);
        o = vec4(c * a, a * solid) * vB.y; return;
    }
    c = tone(c * uExposure); a *= vB.y; o = vec4(c * a, a);
}
`;

    // Cubes of the window effects, in pixels: a = centre xyz and edge, r = rotation quaternion, c = colour and shine.
    const BLOCK_VS = HEAD + `
layout(location = 0) in vec4 a; layout(location = 1) in vec4 r; layout(location = 2) in vec4 c;
uniform vec2 uSize; uniform float uShade; out vec3 vN, vP; flat out vec4 vC;
const vec3 N[6] = vec3[6](vec3(0, 0, 1), vec3(0, 0, -1), vec3(1, 0, 0), vec3(-1, 0, 0), vec3(0, 1, 0), vec3(0, -1, 0));
vec3 turn(vec4 q, vec3 v) { return v + 2. * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
void main() {
    int f = gl_VertexID / 6, k = gl_VertexID % 6; vec3 n = N[f], u = abs(n.x) > .5 ? vec3(0, 1, 0) : vec3(1, 0, 0), v = cross(n, u);
    vec2 q = k == 0 ? vec2(-1, -1) : (k == 1 || k == 3) ? vec2(1, -1) : (k == 2 || k == 5) ? vec2(-1, 1) : vec2(1, 1);
    vec3 l = (n + u * q.x + v * q.y) * .5; vP = l; vN = turn(r, n); vC = c;
    vec3 w = turn(r, l) * a.w * mix(1., 1.35, uShade) + a.xyz;
    if (uShade > .5) w.xy += vec2(5. + a.z * .10, 9. + a.z * .16);
    float s = 900. / (900. - min(w.z, 600.)); vec2 p = (w.xy - uSize * .5) * s + uSize * .5;
    gl_Position = vec4(p.x / uSize.x * 2. - 1., 1. - p.y / uSize.y * 2., -w.z / 2000., 1.);
}
`;
    const BLOCK = HEAD + `
in vec3 vN, vP; flat in vec4 vC; out vec4 o; uniform float uShade; uniform vec3 uTint;
void main() {
    float a = clamp(vC.a, 0., 1.);
    if (uShade > .5) { a *= .10; o = vec4(vec3(.10, .06, .03) * a, a); return; }
    vec3 n = normalize(vN), L = normalize(vec3(-.45, -.72, .62)), e = abs(vP) * 2.;
    float metal = step(1.5, vC.a), rim = max(max(min(e.x, e.y), min(e.y, e.z)), min(e.x, e.z));
    float d = max(dot(n, L), 0.) * .72 + .42 + n.z * .08, s = pow(max(dot(n, normalize(L + vec3(0, 0, 1))), 0.), 28.);
    vec3 c = vC.rgb * d + s * mix(.10, .75, metal) * vec3(1., .93, .78);
    c += vC.rgb * smoothstep(.80, .97, rim) * .22;
    o = vec4(c * uTint, 1.) * a;
}
`;

    window.AuraVoxelHarbourShaders = Object.freeze({ FULL, LIGHT, VIEW, SPRITE_VS, SPRITE, LIFE_VS, LIFE, BLOCK_VS, BLOCK });
})();
