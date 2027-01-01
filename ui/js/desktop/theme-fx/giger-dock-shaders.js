(function () {
    'use strict';

    // Shaders of the Giger dock (giger-dock-scene.js). World in metres: x right, y into the hall, z up, floor at z = 0.
    // "Plate" coordinates run over the rendered picture of the hall, origin at the top left.
    // The hall is a picture with one exposure per light, distance and direction of every surface. Craft and hoses are real geometry.

    const HEAD = `#version 300 es
    precision highp float; precision highp int; precision highp sampler2D;
    `;
    const VIEW_BLOCK = `
    uniform vec4 uCrop;                                                  // part of the plate on the screen: x, y, width, height
    uniform vec4 uLens;                                                  // half extents of the picture at distance 1, horizon, log(far / near)
    uniform vec3 uEye; uniform vec2 uShift;                              // place of the camera and its small sideways movement
    uniform float uNear; uniform sampler2D uData;
    vec3 ray(vec2 p) { return vec3((p.x * 2. - 1.) * uLens.x, 1., (uLens.z - p.y) * 2. * uLens.y); }
    float span(vec2 p) { return uNear * exp(textureLod(uData, p, 0.).r * uLens.w); }
    vec2 warp(vec2 q) {                                                  // which plate pixel the shifted camera sees at q; the mean depth stretches edges instead of tearing them
        vec2 p = q;
        for (int i = 0; i < 3; i++) p = q + vec2(uShift.x, -uShift.y) / (2. * uLens.xy) * length(ray(p)) / (uNear * exp(textureLod(uData, p, 4.2).r * uLens.w));
        return clamp(p, .0005, .9995);
    }
    float hash(vec2 p) { vec3 a = fract(vec3(p.xyx) * .1031); a += dot(a, a.yzx + 33.33); return fract((a.x + a.y) * a.z); }
    float hash3(vec3 p) { p = fract(p * .1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
    float noise3(vec3 p) {
        vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
        return mix(mix(mix(hash3(i), hash3(i + vec3(1, 0, 0)), f.x), mix(hash3(i + vec3(0, 1, 0)), hash3(i + vec3(1, 1, 0)), f.x), f.y),
                   mix(mix(hash3(i + vec3(0, 0, 1)), hash3(i + vec3(1, 0, 1)), f.x), mix(hash3(i + vec3(0, 1, 1)), hash3(i + vec3(1)), f.x), f.y), f.z);
    }
    `;
    const FULL = `#version 300 es
    precision highp float; out vec2 vUv;
    void main() { vec2 p = vec2(gl_VertexID == 1 ? 3. : -1., gl_VertexID == 2 ? 3. : -1.); vUv = p * .5 + .5; gl_Position = vec4(p, 0., 1.); }`;

    // The day: one picture out of four exposures; the amber lamps stay apart in alpha.
    const LIGHT = HEAD + `
    in vec2 vUv; out vec4 o;
    uniform sampler2D uSunL, uSunR, uKey, uFill, uAmber; uniform vec3 cSunL, cSunR, cKey, cFill; uniform float uTop[5], uGamma;
    vec3 get(sampler2D s, float top) { return pow(texture(s, vUv).rgb, vec3(uGamma)) * top; }
    void main() {
        vec3 c = get(uSunL, uTop[0]) * cSunL + get(uSunR, uTop[1]) * cSunR + get(uKey, uTop[2]) * cKey + get(uFill, uTop[3]) * cFill;
        o = vec4(c, get(uAmber, uTop[4]).r);
    }`;

    const PROJECT = `
    vec4 project(vec3 P) {                                               // level camera with a shifted picture, then the crop
        vec3 q = P - uEye - vec3(uShift.x, 0., uShift.y);
        vec2 p = vec2(q.x / uLens.x, (1. - 2. * uLens.z) * q.y + q.z / uLens.y) * .5 + vec2(.5 * q.y);
        p = vec2(p.x - uCrop.x * q.y, p.y - (1. - uCrop.y - uCrop.w) * q.y) / uCrop.zw;
        return vec4(p * 2. - q.y, q.y * 1.1 - 6.6, q.y);
    }`;
    const SHINE = `
    uniform sampler2D uEnv; uniform vec3 uHome; uniform vec3 cAmber, cKeyLight; uniform float uGlow, uMirror, uTime;
    vec3 room(vec3 P, vec3 R, float lod) {                               // the hall as the lacquer sees it, corrected for the place in the room
        vec3 Q = P - vec3(0., uHome.y, 0.);
        vec3 a = (vec3(12., 34., 27.) * sign(R) - vec3(Q.x, P.y - uHome.y, 0.)) / (R + sign(R) * 1e-4);
        float down = R.z < 0. ? P.z / max(-R.z, 1e-3) : (27. - P.z) / max(R.z, 1e-3);
        vec3 d = normalize(P + R * min(min(a.x, a.y), down) - uHome);
        vec2 uv = vec2(.5 + atan(d.x, d.y) / 6.2831853, .5 - asin(clamp(d.z, -1., 1.)) / 3.1415927);
        vec2 gx = dFdx(uv), gy = dFdy(uv); gx.x = fract(gx.x + .5) - .5; gy.x = fract(gy.x + .5) - .5;
        float own = .5 * log2(max(max(dot(gx, gx), dot(gy, gy)) * 786432., 1.));
        vec4 c = textureLod(uEnv, uv, max(lod, own));
        return c.rgb + c.a * cAmber;
    }
    float oval(vec3 P, vec3 R, vec3 c, vec3 n, vec3 u, vec2 half_, float soft) {   // reflection of an elliptic lamp
        float t = dot(c - P, n) / dot(R, n); if (t < 0.) return 0.;
        vec3 h = P + R * t - c; vec2 q = vec2(dot(h, u), dot(h, cross(n, u))) / half_;
        return 1. - smoothstep(1. - soft, 1. + soft, length(q));
    }
    vec3 lamps(vec3 P, vec3 R, float soft) {
        return cKeyLight * (9. * oval(P, R, vec3(1.5, -3., 24.), normalize(vec3(2.5, 5., -20.)), normalize(vec3(20., 0., 2.5)), vec2(3., 5.5), soft)
                          + 5. * oval(P, R, vec3(-8.5, -13., 12.), normalize(vec3(12.5, 15., -7.)), normalize(vec3(15., -12.5, 0.)), vec2(1.1, 4.), soft));
    }`;

    const CRAFT_VS = HEAD + VIEW_BLOCK + PROJECT + `
    layout(location = 0) in vec4 aPos; layout(location = 1) in vec2 aOct; layout(location = 2) in vec4 aLight; layout(location = 3) in vec4 aMore;
    uniform mat4 uModel; uniform vec3 uLo, uSize; uniform float uMirror;
    centroid out vec3 vP, vN; out vec3 vL; centroid out vec4 vLight; centroid out vec2 vMore;
    void main() {
        vec3 p = uLo + aPos.xyz * uSize, n = vec3(aOct, 1. - abs(aOct.x) - abs(aOct.y)); float t = max(-n.z, 0.);
        n.xy += vec2(n.x >= 0. ? -t : t, n.y >= 0. ? -t : t);
        vL = p; vP = (uModel * vec4(p, 1.)).xyz; vN = mat3(uModel) * n; vLight = aLight * aLight; vMore = vec2(aMore.x * aMore.x, aPos.w);
        vec3 q = vP; if (uMirror > .5) q.z = -q.z;
        gl_Position = project(q);
    }`;
    const CRAFT = HEAD + VIEW_BLOCK + SHINE + `
    centroid in vec3 vP, vN; in vec3 vL; centroid in vec4 vLight; centroid in vec2 vMore; out vec4 o;
    uniform int uPart; uniform vec3 cSunL, cSunR, cKey, cFill; uniform float uPeak[5], uFlare; uniform vec2 uScreen;
    // The same formulas as in assets/giger-dock/craft.py, per pixel: edge of the glass, joints and the orange line stay sharp.
    float lens(vec3 p) { float y = p.y + 1.1; vec3 a = vec3(p.x, y, p.z - .60 + .05 * y), r = vec3(1.10 * (1. - .15 * y / 2.2), 2.2, .80); float k = length(a / r); return k * (k - 1.) / max(length(a / (r * r)), 1e-5); }
    // d is signed: taken from abs(d), the derivative would vanish on the line itself and break it into dots.
    float line(float d, float w) { float a = fwidth(d) + 1e-5; return (1. - smoothstep(w - a * .5, w + a, abs(d))) * min(1., w * 1.6 / a); }
    void main() {
        vec2 s = gl_FragCoord.xy / uScreen, q = vec2(uCrop.x + s.x * uCrop.z, uCrop.y + (1. - s.y) * uCrop.w);
        vec3 eye = uEye + vec3(uShift.x, 0., uShift.y); if (uMirror > .5) eye.z = -eye.z;
        vec3 V = vP - eye; float far = length(V); V /= far; float glass = lens(vL);
        if (uMirror < .5) { vec2 w = warp(q); if (span(w) * 1.012 < far) discard; }
        vec3 N = normalize(vN); if (dot(N, V) > 0.) N = normalize(N - V * dot(N, V) * 1.02);
        float NV = clamp(-dot(N, V), 0., 1.), ao = vMore.y;
        vec3 R = reflect(V, N);
        vec3 E = vLight.x * uPeak[0] * cSunL + vLight.y * uPeak[1] * cSunR + vLight.z * uPeak[2] * cKey + vLight.w * uPeak[3] * cFill;
        float am = vMore.x * uPeak[4] * uGlow;
        vec3 c;
        if (uPart == 0) {
            if (glass < .006) discard;
            float x = abs(vL.x), u = min(x / 6., 1.), front = -3.35 + 4.75 * pow(u, 1.5) + 1.05 * pow(u, 6.) + .46 * pow(u, 22.), back = 3.25 - 5.3 * u * (1. - u) - .25 * u;
            float chord = back - front, k = (vL.y - front) / chord, flap = .66 + .05 * sin(3. * u), camber = -.22 * (1. - cos(3.1415927 * u)) + 1.35 * u * u * u, upper = step(camber, vL.z);
            float cut = abs(vL.x) - 3.05 - .26 * (vL.y - .2) + .07 * (vL.y - .2) * (vL.y - .2);
            float joint = max(line(glass, .030), line(glass - .15, .0085));
            joint = max(joint, line((k - flap) * chord, .0085) * upper * smoothstep(.27, .30, u) * (1. - smoothstep(.95, .975, u)));
            joint = max(joint, line(cut, .0085) * upper * step(k, flap) * smoothstep(.30, .34, k));
            float rim = vL.z - camber + .30 * pow(1. - u, 1.3) + .02 + .11 * smoothstep(.72, 1., u) - .22 * (1. - smoothstep(-4.4, -2.4, vL.y));
            float seam = 1. - joint, stripe = line(rim - .105, .016);
            float grime = smoothstep(.45, .95, noise3(vL * vec3(1.1, 2.2, 1.1)) * .6 + noise3(vL * 5.) * .4);
            E /= 1. + dot(E, vec3(.33)) * .42;                           // the lacquer keeps its drawing in full light
            vec3 base = mix(vec3(.56, .545, .515), vec3(.38, .35, .30), grime * .26);
            base = mix(base * mix(.34, 1., ao), vec3(.60, .62, .64), pow(1. - NV, 3.) * .20);
            base = mix(base, vec3(.72, .085, .012), stripe); base = mix(vec3(.035, .030, .026), base, seam);
            float F = (.072 + .928 * pow(1. - NV, 5.)) * mix(.25, 1., seam) * smoothstep(-.1, .55, ao);
            c = base * (E + am * vec3(1., .30, .055) * 1.15) * (1. - F);
            c += F * (room(vP, R, .4) + lamps(vP, R, .30)) + .035 * (1. - F) * base * room(vP, normalize(R + N * .5), 4.5);
        } else if (uPart == 2) {
            vec3 base = mix(vec3(.030, .029, .026), vec3(.11, .095, .072), smoothstep(.3, .8, noise3(vL * 3.)));
            float F = .30 + .55 * pow(1. - NV, 4.);
            c = base * (E + am * vec3(1., .32, .06)) + F * ao * vec3(.62, .58, .50) * (room(vP, R, 3.2) + lamps(vP, R, .35) * .35 * smoothstep(.0, .25, vLight.z));
        } else if (uPart == 3) {
            float beat = .80 + .20 * sin(uTime * 1.15 - vL.y * 1.3);
            float deep = smoothstep(.05, .95, NV);
            c = mix(vec3(.75, .10, .006), vec3(1.5, .52, .10), deep * beat) * (.62 + .30 * uGlow) * (1. + uFlare * 2.4) * beat;
        } else if (uPart == 4) {
            c = vec3(.42, .065, .012) * (E + vec3(.10, .045, .018) * uGlow) + .05 * room(vP, R, 3.);
        } else {                                                         // the inside of the glass closes every gap behind it
            c = vec3(.006, .004, .003) + vec3(.030, .010, .002) * uGlow;
        }
        o = vec4(c, 1.);
    }`;
    // Smoked glass over the cabin: reflection plus a warm brown view through.
    const GLASS = CRAFT.replace(/vec3 c;[\s\S]*\}$/, `
        if (glass > .02) discard;
        float F = .05 + .95 * pow(1. - NV, 5.);
        vec3 c = F * (room(vP, R, .2) + lamps(vP, R, .62) * .55) + .006 * E;
        float edge = smoothstep(.30, .0, NV);
        o = vec4(c, mix(.34, .03, edge));
    }`);

    // Corrugated supply hoses: a grid (ring, angle) laid along the curve in uCurve, one row of points with frames per hose.
    const HOSE_VS = HEAD + VIEW_BLOCK + PROJECT + `
    layout(location = 0) in vec2 aGrid;
    uniform sampler2D uCurve; uniform int uHose; uniform float uLength, uMirror;
    out vec3 vP, vN; out vec2 vAt;
    vec3 get(int i, int k) { return texelFetch(uCurve, ivec2(i, uHose * 3 + k), 0).xyz; }
    void main() {
        float f = aGrid.x * 63.; int i = min(int(f), 62); float w = f - float(i), a = aGrid.y * 6.2831853;
        vec3 c = mix(get(i, 0), get(i + 1, 0), w), u = normalize(mix(get(i, 1), get(i + 1, 1), w)), t = normalize(mix(get(i, 2), get(i + 1, 2), w)), v = cross(t, u);
        float ring = aGrid.x * uLength * 9. * 6.2831853, s = sin(ring), wave = sign(s) * pow(abs(s), .6);
        vec3 n = u * cos(a) + v * sin(a);
        vP = c + n * .20 * (1. + .13 * wave + .75 * smoothstep(1.6, .1, (1. - aGrid.x) * uLength)); vN = normalize(n - t * cos(ring) * .95); vAt = vec2(aGrid.x, wave);
        vec3 q = vP; if (uMirror > .5) q.z = -q.z;
        gl_Position = project(q);
    }`;
    const HOSE = HEAD + VIEW_BLOCK + SHINE + `
    in vec3 vP, vN; in vec2 vAt; out vec4 o;
    uniform vec3 cSunL, cSunR, cKey, cFill; uniform float uFlare; uniform vec4 uPulse; uniform vec2 uScreen; uniform int uHose;
    void main() {
        vec2 s = gl_FragCoord.xy / uScreen, q = vec2(uCrop.x + s.x * uCrop.z, uCrop.y + (1. - s.y) * uCrop.w);
        vec3 eye = uEye + vec3(uShift.x, 0., uShift.y); if (uMirror > .5) eye.z = -eye.z;
        vec3 V = vP - eye; float far = length(V); V /= far;
        float gap = 9.;                                                  // distance to the bank or floor the hose sinks into
        if (uMirror < .5) { vec2 w = warp(q); gap = span(w) * 1.02 - far; if (gap < 0.) discard; } else if (vP.z < 0.) discard;
        vec3 N = normalize(vN); float NV = clamp(-dot(N, V), 0., 1.);
        float groove = smoothstep(-.9, .5, vAt.y), up = N.z * .5 + .5, under = mix(.30, 1., smoothstep(.0, .45, vAt.x));
        vec3 E = cKey * (.10 + 1.0 * pow(up, 1.5)) * under + cFill * .25 * (N.y * .5 + .5) + (cSunL + cSunR) * .06 * up;
        vec3 c = vec3(.036, .034, .031) * (E + cAmber * uGlow * .10 * (1. - up)) * mix(.25, 1., groove);
        float F = (.045 + .6 * pow(1. - NV, 4.)) * groove * under;
        vec3 R = reflect(V, N);
        c += F * (room(vP, R, 4.) + lamps(vP, R, .5) * .22);
        float root = smoothstep(.0, .9, gap + .25 * smoothstep(.9, .7, vAt.x)); c *= mix(.22, 1., root);
        float beat = exp(-pow((fract(vAt.x - uPulse[uHose]) - .5) * 15., 2.)) * (1. - groove * .72) * root;
        c += vec3(1.25, .36, .05) * beat * (.34 * uGlow + uFlare * 1.6);
        o = vec4(c, 1.);
    }`;

    // Sunlight through the lancet windows, dust in it, mist over the floor; the craft throws its shadow into the shafts.
    const AIR = HEAD + VIEW_BLOCK + `
    in vec2 vUv; out vec4 o;
    uniform vec3 cSunL, cSunR, cFill, cAmber; uniform float uTime, uGlow, uSteps; uniform mat4 uInverse;
    float window_(float y, float z) {
        float m = mod(y, 14.); if (m > 7.) return 0.;
        float e = abs(z - 12.6) / 6.4; if (e >= 1.) return 0.;
        float w = .385 * sqrt(1. - pow(e, 2.6)), k = clamp((w - abs(m / 7. - .5)) / .09, 0., 1.), b = (m / 7. - .5) / .045;
        return k * (1. - .8 * exp(-b * b));
    }
    float shade(vec3 P, vec3 L) {                                        // shadow of the craft: a flat ellipsoid
        vec3 a = (uInverse * vec4(P, 1.)).xyz / vec3(5.4, 3.5, .62), d = mat3(uInverse) * L / vec3(5.4, 3.5, .62);
        float t = max(-dot(a, d) / dot(d, d), 0.); return smoothstep(.75, 1.25, length(a + d * t));
    }
    void main() {
        vec2 q = vec2(uCrop.x + vUv.x * uCrop.z, uCrop.y + (1. - vUv.y) * uCrop.w), p = warp(q);
        vec3 r = ray(q); float len = length(r), far = min(span(p), 72.), dt = far / uSteps;
        ivec2 g = ivec2(gl_FragCoord.xy) & 3; float j = (float((((g.x ^ g.y) & 1) << 3) | ((g.y & 1) << 2) | (((g.x ^ g.y) >> 1) << 1) | (g.y >> 1)) + .5) / 16.;
        vec3 D = r / len, E = uEye + vec3(uShift.x, 0., uShift.y), sum = vec3(0.);
        for (float i = 0.; i < uSteps; i++) {
            float t = (i + j) * dt; vec3 P = E + D * t; if (P.z < 0.) break;
            float T = exp(-.0072 * t) * dt;
            float dust = .35 + 1.3 * noise3(P * vec3(.42, .42, .36) + vec3(uTime * .05, -uTime * .035, uTime * .03)); dust *= .55 + .9 * noise3(P * 1.7 - uTime * vec3(.05, .02, -.09));
            if (abs(P.x) < 13.) {
                float a = (13. - P.x) / .92, b = (P.x + 13.) / .90;
                float l = window_(P.y + .36 * b, P.z + .60 * b), m = window_(P.y + .40 * a, P.z + .66 * a);
                if (l > .004) sum += cSunR * l * dust * T * shade(P, vec3(.92, .36, .60)) * .0034;
                if (m > .004) sum += cSunL * m * dust * T * shade(P, vec3(-.90, .40, .66)) * .0034;
            }
            float low = exp(-P.z * 1.05) * smoothstep(-24., 10., P.y);
            if (low > .02) { float f = smoothstep(.42, .95, noise3(vec3(P.xy * .34 + vec2(uTime * .10, uTime * .04), P.z * .8 - uTime * .05))); sum += (cFill * .20 + cAmber * uGlow * .012) * f * low * T * .060; }
        }
        o = vec4(sqrt(sum * .25), 1.);
    }`;

    // The steps of the march repeat every 4 x 4 pixels: their exact mean is smooth.
    const CALM = HEAD + `
    in vec2 vUv; out vec4 o; uniform sampler2D uAir;
    void main() { ivec2 a = ivec2(gl_FragCoord.xy) - 2, n = textureSize(uAir, 0) - 1; vec3 s = vec3(0.); for (int i = 0; i < 16; i++) s += texelFetch(uAir, clamp(a + ivec2(i & 3, i >> 2), ivec2(0), n), 0).rgb; o = vec4(s / 16., 1.); }`;

    // Everything together: warped hall, wet floor with its mirror, craft, air, glow and film response.
    const VIEW = HEAD + VIEW_BLOCK + `
    in vec2 vUv; out vec4 o;
    uniform sampler2D uLit, uNormal, uMirrorHall, uMirrorCraft, uCraft, uAir;
    uniform vec3 cAmber, cPulse; uniform float uTime, uGlow, uExposure, uBurst; uniform vec2 uCanvas;
    uniform vec4 uRing[6]; uniform vec4 uLamp; uniform vec3 uLampColor; uniform vec4 uDrop[3];
    vec3 hall(vec2 p, float lod) { vec4 c = lod > 0. ? textureLod(uLit, p, lod) : texture(uLit, p); return c.rgb + c.a * cAmber * uGlow; }
    vec3 tone(vec3 x) { x *= .9; return pow(clamp(x * (2.51 * x + .03) / (x * (2.43 * x + .59) + .14), 0., 1.), vec3(1. / 2.2)); }
    void main() {
        vec2 q = vec2(uCrop.x + vUv.x * uCrop.z, uCrop.y + (1. - vUv.y) * uCrop.w), p = warp(q);
        vec3 r = ray(p), d = textureLod(uData, p, 0.).rgb; float len = length(r), dist = span(p);
        vec3 D = r / len, P = uEye + D * dist, N = normalize(textureLod(uNormal, p, 0.).rgb * 2. - 1.);
        vec3 c = hall(p, 0.);
        float flicker = .93 + .07 * sin(uTime * 1.9 + floor((P.y + 5.5) / 7. + .5) * 2.4 + step(0., P.x) * 1.7);
        c += texture(uLit, p).a * cAmber * uGlow * (flicker - 1.);

        if (d.g > .8) {                                                  // black wet plates
            vec2 F = uEye.xy + r.xy * (uEye.z / max(-r.z, .002));
            float away = uEye.z / max(-r.z, .002), puddle = smoothstep(.30, .66, noise3(vec3(F * .33, 1.)) * .65 + noise3(vec3(F * 1.1, 4.)) * .35);
            vec2 bump = N.xy * mix(.66, .035, puddle) + (vec2(noise3(vec3(F * 2.3, uTime * .35)), noise3(vec3(F * 2.3 + 9., uTime * .35))) - .5) * .030;
            for (int i = 0; i < 6; i++) {
                vec4 g = uRing[i]; if (g.w <= 0.) continue;
                vec2 v = F - g.xy; float R = length(v) + 1e-4, k = R - g.z * 1.5;
                bump += v / R * sin(k * 11.) * exp(-k * k * 7.) * g.w * .34;
            }
            float cosine = -D.z, fres = .10 + .90 * pow(1. - cosine, 3.4), rough = mix(.018, .0035, puddle);
            vec2 m = bump * vec2(.55, .9) / max(away, 6.) * 3.2, mir = vec2(0.);
            vec3 s = vec3(0.);
            for (int i = -2; i <= 2; i++) {
                vec2 a = p + m + vec2(float(i) * .0008, float(i) * rough);
                vec4 h = texture(uMirrorHall, a), b = texture(uMirrorCraft, (vec2(a.x, 1. - a.y) - vec2(uCrop.x, 1. - uCrop.y - uCrop.w)) / uCrop.zw);
                s += (i == 0 ? .30 : i * i == 1 ? .22 : .13) * mix(h.rgb + h.a * cAmber * uGlow, b.rgb, b.a);
            }
            c = c * mix(.62, .34, puddle) + s * fres * mix(.50, 1.0, puddle);
        }

        float vein = smoothstep(.25, .6, d.g) * step(d.g, .8) * step(.4, P.z);           // light runs up the thin hoses of the arches
        if (vein > 0.) {                                                 // the filter blends floor and rib into the value of a hose: no light next to the floor
            vec2 e1 = 1.6 / vec2(textureSize(uData, 0));
            float wetEdge = max(max(textureLod(uData, p + vec2(e1.x, 0.), 0.).g, textureLod(uData, p - vec2(e1.x, 0.), 0.).g), max(textureLod(uData, p + vec2(0., e1.y), 0.).g, textureLod(uData, p - vec2(0., e1.y), 0.).g));
            vein *= 1. - smoothstep(.66, .80, wetEdge);
            float w = fract(P.z * .055 + floor(P.y / 14.) * .31 + step(0., P.x) * .47 - uTime * .085), beat = exp(-pow((w - .5) * 17., 2.));
            c += cPulse * vein * (beat * .85 + uBurst * .8 * exp(-pow(P.z * .05 - (1. - uBurst) * 1.5, 2.) * 60.)) * exp(-dist * .012);
        }

        if (uLamp.w > .001) {                                            // the small lamp that follows the pointer
            vec3 L = uLamp.xyz - P; float l = length(L); L /= l; vec3 H = normalize(L - D);
            float wet = d.b > .3 ? 26. : 46., nl = max(dot(N, L), 0.), fall = uLamp.w / (1.1 + l * l * .55);
            vec3 body = mix(vec3(.085, .076, .060), vec3(.50, .44, .34), d.b);
            c += uLampColor * fall * (body * nl + pow(max(dot(N, H), 0.), wet) * mix(.85, .35, d.b) * step(0., nl)) * exp(-dist * .007) * (d.r > .985 ? 0. : 1.);
        }

        vec4 craft = texture(uCraft, vUv); c = c * (1. - craft.a) + craft.rgb;
        vec3 a = texture(uAir, vUv).rgb; c += a * a * 4.;
        for (int i = 0; i < 3; i++) {
            vec4 g = uDrop[i]; if (g.w <= 0.) continue;
            vec2 v = (q - g.xy) * uCanvas / uCrop.zw; c += vec3(.55, .62, .66) * g.w * exp(-v.x * v.x * 1.4) * smoothstep(g.z, 0., -v.y) * step(v.y, 0.) * .5;
        }
        vec3 halo = max(hall(p, 4.5) * .45 + hall(p, 6.) * .40 - .05, 0.) + max(textureLod(uCraft, vUv, 4.).rgb - .25, 0.) * .5 + max(textureLod(uCraft, vUv, 6.).rgb - .10, 0.) * .7;
        c += halo * .22;
        vec2 e = (vUv - .5) * vec2(1.05, .95); c *= 1. - dot(e, e) * .85;
        c *= uExposure; c = mix(vec3(dot(c, vec3(.3, .5, .2))), c, 1.06); c = pow(c * 1.22, vec3(1.20)); vec3 t = tone(c); t += (hash(gl_FragCoord.xy + fract(uTime) * 61.) - .5) * .014;
        o = vec4(t, 1.);
    }`;

    // Dust in the light and the lamp itself.
    const MOTE_VS = HEAD + VIEW_BLOCK + PROJECT + `
    uniform float uTime, uPixel; uniform vec4 uLamp; out float vA; flat out int vKind;
    void main() {
        float i = float(gl_VertexID); vec3 P; float size;
        vKind = gl_VertexID == 0 ? 1 : 0;
        if (gl_VertexID == 0) { P = uLamp.xyz; vA = min(uLamp.w * .4, 1.); size = 1.1; }
        else {
            vec3 h = fract(sin(vec3(i * 12.9898, i * 78.233, i * 37.719)) * 43758.5453);
            P = vec3(mix(-9., 11., h.x), mix(-13., 14., h.y * h.y), mix(.4, 11., h.z));
            P += vec3(sin(uTime * .13 + i) * 1.1, cos(uTime * .09 + i * 1.7) * .8, mod(uTime * (.05 + h.x * .05) + h.z * 11., 11.) - h.z * 11.);
            vA = (.5 + .5 * sin(uTime * (.5 + h.y) + i * 4.)) * smoothstep(.2, 1.4, P.z) * smoothstep(11.4, 9., P.z); size = .018 + .030 * h.x;
        }
        gl_Position = project(P); gl_Position.z = 0.;
        gl_PointSize = clamp(size / gl_Position.w / uLens.x * uPixel, 1.6, 180.);
    }`;
    const MOTE = HEAD + `
    in float vA; flat in int vKind; out vec4 o; uniform vec3 uMote, uLampColor;
    void main() {
        vec2 v = gl_PointCoord * 2. - 1.; float r = dot(v, v); if (r > 1.) discard;
        vec3 c = vKind == 1 ? uLampColor * (exp(-r * 60.) * 1.4 + exp(-r * 7.) * .17) : uMote * (1. - r) * .30;
        o = vec4(c * vA * (1. - r), 0.);
    }`;

    window.AuraGigerDockShaders = { FULL, LIGHT, CRAFT_VS, CRAFT, GLASS, HOSE_VS, HOSE, AIR, CALM, VIEW, MOTE_VS, MOTE };
})();
