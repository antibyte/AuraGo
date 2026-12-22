// Ocean aquarium: how the animals bend and how they are lit.
//
// Meshes are unit length (nose +Z, Y up). COLOR_0 (attribute aPart): r = 0 nose .. 1 tail, g = flex weight,
// b = part (0 body and tail fin, .25 left pectoral, .5 right pectoral, .75 dorsal/anal/pelvic or rear
// flipper, 1 wing or front flipper). Every instance brings position, orientation and its beat state.

import { WATER_GLSL } from './water-common.js';

const DEFORM = /* glsl */`
vec3 rotX(vec3 p, float a) { float c = cos(a), s = sin(a); return vec3(p.x, c * p.y - s * p.z, s * p.y + c * p.z); }
vec3 rotY(vec3 p, float a) { float c = cos(a), s = sin(a); return vec3(c * p.x + s * p.z, p.y, c * p.z - s * p.x); }
vec3 rotZ(vec3 p, float a) { float c = cos(a), s = sin(a); return vec3(c * p.x - s * p.y, s * p.x + c * p.y, p.z); }

// sideways position of the spine at s (0 nose .. 1 tail)
float spine(float s) {
    float amp = aAnim.y;
    float bend = aAnim.z;
#if defined(RIG_SHARK) || defined(RIG_WHALE)
    float tail = max(s - 0.26, 0.0);
    float env = uWave.x + uWave.y * tail * tail;
#else
    float env = uWave.x + s * (uWave.y + s * uWave.z);
#endif
    // the tail fin trails a little behind the peduncle
    float lag = smoothstep(0.8, 1.0, s) * 0.55;
    return env * amp * sin(s * uWave.w - aAnim.x - lag) + bend * (s - 0.36) * (s - 0.36);
}

// bend the body sideways, cross sections stay rigid so nothing stretches
vec3 swim(vec3 p) {
    float s = clamp(0.5 - p.z, 0.0, 1.0);
    float slope = -(spine(s + 0.02) - spine(s - 0.02)) / 0.04;
    float a = atan(slope);
    return vec3(spine(s) + p.x * cos(a), p.y, p.z - p.x * sin(a));
}

vec3 deform(vec3 p) {
#ifdef SILVER
    p.y *= 0.82;
#endif
    float flex = aPart.g;
    float code = aPart.b;
    bool finL = abs(code - 0.25) < 0.11;
    bool finR = abs(code - 0.5) < 0.11;
    bool other = abs(code - 0.75) < 0.11;
    bool wing = code > 0.89;
    float side = p.x < 0.0 ? -1.0 : 1.0;

#if defined(RIG_FISH)
    if (finL || finR) {
        vec3 pivot = finL ? uPivotL : uPivotR;
        float beat = aAnim2.x + (finL ? 0.0 : 1.9);
        float amount = aAnim2.y;
        float w = clamp(flex * 1.7, 0.0, 1.0);
        // fold against the body when not rowing, scull with a wave running out to the tip
        float open = mix(-0.12, 0.16 + 0.5 * sin(beat - flex * 1.9), amount) - uFold;
        float feather = 0.34 * sin(beat + 1.4 - flex * 2.3) * amount;
        vec3 r = p - pivot;
        r = rotZ(rotY(r, -side * open * w), side * feather * w);
        p = pivot + r;
    } else if (other) {
        float w = flex * sqrt(flex);
        p.x += w * uRipple * sin(aAnim2.z * 2.0 - p.z * 17.0 + p.y * 4.0) * (0.6 + 0.4 * aAnim.y);
    }
    p = swim(p);
#elif defined(RIG_SHARK) || defined(RIG_WHALE)
    if (finL || finR) {
        vec3 pivot = finL ? uPivotL : uPivotR;
        float w = clamp(flex * 2.0, 0.0, 1.0);
        // long wings stay out; in turns one tip lifts and the other drops
        float tilt = -aAnim.z * 0.55 + side * 0.028 * sin(aAnim.x * 0.5);
        p = pivot + rotZ(p - pivot, tilt * w);
    }
    p = swim(p);
#elif defined(RIG_MANTA)
    float phase = aAnim.x;
    float amp = aAnim.y;
    float x = abs(p.x);
    float w = smoothstep(0.035, 0.33, x);
    float s = clamp(0.5 - p.z, 0.0, 1.0);
    // the stroke starts at the leading edge, runs back and arrives last at the tips
    float stroke = phase + p.z * 3.2 - w * 1.25;
    float angle = amp * (0.45 * pow(w, 0.75) * sin(stroke) + 0.24 * w * w * sin(stroke - 0.85))
        + 0.07 * w - aAnim.z * 0.35 * side * w;
    float root = 0.035;
    if (x > root) {
        float r = x - root;
        p.x = side * (root + r * cos(angle));
        p.y += r * sin(angle);
    }
    // the body rides against the wings
    float body = 1.0 - w;
    p.y -= 0.03 * amp * sin(phase - 0.15) * body;
    float trail = smoothstep(0.62, 1.0, s);
    p.y += trail * (0.05 * amp * sin(phase - 1.4 - (s - 0.6) * 5.0));
    p.x += aAnim.z * (s - 0.34) * (s - 0.34) * 0.7 + trail * trail * 0.02 * sin(aAnim2.z * 0.6 - s * 6.0);
    // cephalic lobes move on their own
    float lobe = smoothstep(0.36, 0.5, p.z);
    p.y += lobe * 0.012 * sin(aAnim2.z * 0.9 + side);
#elif defined(RIG_TURTLE)
    float phi = aAnim.x;
    // slow power stroke, quick recovery
    float warped = phi + 0.42 * sin(phi);
    float amp = aAnim.y;
    if (wing) {
        vec3 pivot = side < 0.0 ? uPivotL : uPivotR;
        float w = smoothstep(0.0, 0.3, flex);
        vec3 r = p - pivot;
        float lift = amp * (0.62 * sin(warped - flex * 0.7) + 0.06 * sin(2.0 * warped)) + (1.0 - amp) * 0.08;
        float sweep = amp * 0.36 * cos(warped - flex * 0.5) + (1.0 - amp) * 0.35;
        float twist = amp * 0.55 * cos(warped - 0.3 - flex * 0.9);
        r = rotX(r, -twist * w);
        r = rotY(r, side * sweep * w);
        r = rotZ(r, side * lift * w);
        p = pivot + r;
    } else if (other) {
        vec3 pivot = side < 0.0 ? uPivotRearL : uPivotRearR;
        float w = smoothstep(0.0, 0.3, flex);
        vec3 r = p - pivot;
        r = rotY(r, (aAnim.z * 1.4 + side * 0.07 * sin(phi * 0.5 + 1.0)) * w);
        r = rotZ(r, side * 0.16 * sin(warped - 1.8) * amp * w);
        p = pivot + r;
    } else {
        float head = smoothstep(0.24, 0.38, p.z);
        vec3 neck = vec3(0.0, 0.0, 0.24);
        vec3 r = p - neck;
        r = rotY(r, 0.13 * sin(aAnim2.z * 0.23 + aAnim2.w * 9.0) + aAnim.z * 0.6);
        r = rotX(r, 0.07 * sin(aAnim2.z * 0.31) - 0.05 * sin(warped) * amp);
        p = mix(p, neck + r, head);
    }
#endif
    return p;
}
`;

const VERTEX = /* glsl */`
attribute vec3 aPos;
attribute vec4 aQuat, aAnim, aAnim2, aPart;
uniform vec3 uPivotL, uPivotR, uPivotRearL, uPivotRearR;
uniform vec4 uWave;
uniform float uRipple, uFold;
varying vec3 vWorld, vNormal, vLocal;
varying vec2 vUv;
varying vec4 vPart;
varying float vSeed, vDown;

vec3 turn(vec4 q, vec3 v) { return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
${DEFORM}
void main() {
    // normals follow the deformation: bend two tangents along with the vertex
    vec3 n = normalize(normal);
    vec3 t1 = normalize(cross(n, abs(n.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0)));
    vec3 t2 = cross(n, t1);
    const float e = 0.003;
    vec3 p = deform(position);
    vec3 moved = cross(deform(position + t1 * e) - p, deform(position + t2 * e) - p);
    vNormal = turn(aQuat, normalize(moved));
    vec3 world = aPos + turn(aQuat, p * aAnim.w);
    vWorld = world;
    vLocal = position;
    vDown = -n.y;
    vUv = uv;
    vPart = aPart;
    vSeed = aAnim2.w;
    gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
}
`;

const FRAGMENT = /* glsl */`
uniform sampler2D uMap, uNormalMap;
uniform float uRough, uGain, uFogScale;
uniform vec4 uEye;
varying vec3 vWorld, vNormal, vLocal;
varying vec2 vUv;
varying vec4 vPart;
varying float vSeed, vDown;
${WATER_GLSL}

// what a wet surface mirrors: the water, and the bright rippled ceiling above
vec3 surroundings(vec3 r) {
    float up = smoothstep(0.15, 0.98, r.y);
    return waterBody(r) * 1.15 + (uWaterTop * 1.3 + uSunLight * 0.22) * up * up
        + uSunLight * pow(max(dot(r, uSunDir), 0.0), 24.0) * 0.8;
}

// Like applyWater, with its own fog strength: the big animals of the open water keep their shape. They are
// seen against light from above, so they may never end up brighter than the water behind them.
vec3 throughWater(vec3 lit, vec3 p) {
    float dist = length(p);
    vec3 dir = p / max(dist, 1e-4);
    vec3 through = exp(-uAbsorb * max(dist - 1.7, 0.0) * uFogScale);
    float fog = 1.0 - exp(-uFogDensity * max(dist - 1.7, 0.0) * uFogScale);
    vec3 behind = waterBody(dir);
    vec3 c = lit * through + behind * fog;
#ifdef CAPPED
    vec3 limit = behind * 0.84 + vec3(0.002);
    vec3 r = c / limit;
    r *= r;
    c = mix(c, c / sqrt(sqrt(1.0 + r * r)), smoothstep(3.0, 6.5, dist));
#endif
    return c;
}

#ifdef RIG_MANTA
float grain(vec2 p) {
    vec2 i = floor(p), q = fract(p);
    q = q * q * (3.0 - 2.0 * q);
    vec4 h = fract(sin(vec4(dot(i, vec2(127.1, 311.7)), dot(i + vec2(1.0, 0.0), vec2(127.1, 311.7)),
        dot(i + vec2(0.0, 1.0), vec2(127.1, 311.7)), dot(i + vec2(1.0), vec2(127.1, 311.7)))) * 43758.5453);
    return mix(mix(h.x, h.y, q.x), mix(h.z, h.w, q.x), q.y);
}
float cloudy(vec2 p) { return grain(p) * 0.5 + grain(p * 2.17 + 3.1) * 0.29 + grain(p * 4.6 + 7.7) * 0.21; }

// The underside of a reef manta: pale belly, smoky grey wing margins that dissolve inwards, a few spots and
// two rows of gill slits. Only the skin is painted here, the light of the scene does the rest.
vec3 mantaSkin(vec3 albedo, vec3 local, float under) {
    float x = abs(local.x), z = local.z;
    float n = cloudy(local.xz * 26.0 + 5.0) - 0.5;
    float tips = smoothstep(0.098, 0.180, x + n * 0.080);
    float trailing = smoothstep(0.10, -0.05, z + 0.62 * x + n * 0.10) * smoothstep(0.05, 0.13, x + n * 0.03);
    float dusky = max(tips, trailing * 0.85);
    dusky *= 0.86 + 0.28 * n;
    // spots of different size, not a grid
    float spots = 0.0;
    for (int i = 0; i < 7; i++) {
        float k = float(i);
        vec2 c = vec2(fract(sin(k * 12.98 + 1.7) * 4375.85) * 0.11 - 0.055, 0.025 + fract(sin(k * 78.23 + 0.4) * 2375.31) * 0.115);
        float r = 0.0032 + 0.0048 * fract(sin(k * 39.42) * 917.7);
        spots = max(spots, smoothstep(r * 1.35, r * 0.55, length(local.xz - c) + n * 0.004));
    }
    float g = (z - 0.192 + x * x * 5.0) / 0.0235;
    float row = step(0.0, g) * step(g, 5.0) * smoothstep(0.026, 0.036, x) * smoothstep(0.076, 0.060, x);
    float slit = smoothstep(0.17, 0.03, abs(fract(g) - 0.5)) * row;
    float tail = smoothstep(-0.12, -0.2, z) * smoothstep(0.045, 0.02, x);
    vec3 pale = vec3(0.53, 0.55, 0.545) * (0.80 + 0.32 * smoothstep(0.1, 0.5, dot(albedo, vec3(0.33)))) * (0.94 + 0.16 * n);
    vec3 dark = vec3(0.034, 0.038, 0.044);
    vec3 skin = mix(pale, dark, clamp(max(dusky, tail), 0.0, 1.0));
    skin *= 1.0 - 0.62 * spots;
    skin *= 1.0 - 0.42 * slit;
    // the back is near black, its white shoulder patches stay
    vec3 top = mix(vec3(0.020, 0.024, 0.030), albedo * 0.8, smoothstep(0.25, 0.6, dot(albedo, vec3(0.33)))
        * smoothstep(0.125, 0.085, x) * smoothstep(0.02, 0.09, z));
    return mix(top, skin, under);
}
#endif

void main() {
    vec3 albedo = texture(uMap, vUv).rgb * uGain;
    float blueness = 0.0;
#ifdef RIG_MANTA
    float under = smoothstep(0.02, 0.5, vDown);
    albedo = mantaSkin(albedo, vLocal, under);
#endif
#ifdef TANG_BLUE
    // the baked blue is pure ultramarine: the living fish is a softer royal blue with a touch of cyan
    blueness = smoothstep(0.015, 0.16, albedo.b - max(albedo.r, albedo.g));
    albedo = mix(albedo, vec3(0.024, 0.135, 0.5) * clamp(albedo.b / 0.72, 0.2, 1.2), blueness);
#endif
#ifdef YELLOW
    float yellow = smoothstep(0.08, 0.32, min(albedo.r, albedo.g) - albedo.b);
    albedo = mix(albedo, mix(vec3(dot(albedo, vec3(0.3, 0.6, 0.1))), albedo, 0.84) * vec3(1.12, 0.8, 0.82), yellow);
#endif
    float back = 0.0;
#ifdef SILVER
    // counter shading of an open water fish: dark blue green back above the yellow line, silver flank
    back = smoothstep(-0.004, 0.04, vLocal.y + 0.012 * sin(vLocal.z * 70.0)) * (1.0 - smoothstep(0.02, 0.3, vPart.g))
        * smoothstep(-0.4, -0.3, vLocal.z);
    albedo *= mix(vec3(1.0), vec3(0.04, 0.17, 0.24), back);
    albedo *= 1.0 - 0.25 * smoothstep(0.0, 0.04, vLocal.y) * (1.0 - back);
#endif
#ifdef CLOWN
    {
        // the baked pectorals carry pieces of the body stripes: paint them as they are on the fish
        float pectoral = step(0.14, vPart.b) * step(vPart.b, 0.62);
        float ray = 0.9 + 0.2 * sin(atan(vLocal.y + 0.03, vLocal.z - 0.24) * 70.0);
        vec3 paint = mix(vec3(0.72, 0.13, 0.008) * ray, vec3(0.012, 0.008, 0.008), smoothstep(0.78, 0.92, vPart.g));
        albedo = mix(albedo, paint, pectoral * smoothstep(0.04, 0.2, vPart.g));
    }
#endif
    vec3 V = normalize(cameraPosition - vWorld);
    float face = gl_FrontFacing ? 1.0 : -1.0;
    vec3 Ng = normalize(vNormal) * face;
    vec3 N = Ng;
#ifdef NORMAL_MAP
    {
        vec3 q0 = dFdx(vWorld), q1 = dFdy(vWorld);
        vec2 st0 = dFdx(vUv), st1 = dFdy(vUv);
        vec3 q1p = cross(q1, Ng), q0p = cross(Ng, q0);
        vec3 T = q1p * st0.x + q0p * st1.x;
        vec3 B = q1p * st0.y + q0p * st1.y;
        float det = max(dot(T, T), dot(B, B));
        if (det > 0.0) {
            float k = face * inversesqrt(det);
            vec3 m = texture(uNormalMap, vUv).xyz * 2.0 - 1.0;
            // OpenGL convention map, glTF texture coordinates run downwards
            N = normalize(T * k * m.x - B * k * m.y + Ng * m.z);
        }
    }
#endif
    // how large the animal is on screen: model units per pixel (the models are one unit long)
    float detail = 1.0;
#ifdef SILVER
    // a school fish is only a few pixels thick: sparkle and fine relief would break it into dots
    detail = 1.0 - smoothstep(0.006, 0.024, length(fwidth(vLocal)));
    N = normalize(mix(Ng, N, detail));
#endif
    // Kaplanyan / Tokuyoshi: a normal that changes inside one pixel means a rougher surface
    vec3 nx = dFdx(N), ny = dFdy(N);
    float variance = min(0.5 * (dot(nx, nx) + dot(ny, ny)), 0.35);

    vec3 L = uSunDir;
    float ndl = dot(N, L);
    float wrap = max((ndl + 0.16) / 1.16, 0.0);
    float upward = smoothstep(-0.1, 0.75, N.y);
    vec3 caustic = causticsAt(vWorld, 0.6);
    vec3 sun = uSunLight * mix(vec3(1.0), caustic, 0.25 + 0.75 * upward);
    // light from above, the blue of the water from below
    vec3 hemi = uAmbientLight * mix(vec3(0.2, 0.4, 0.7), vec3(1.08), N.y * 0.5 + 0.5);
    // pale sand throws light back up
    float nearSand = smoothstep(0.6, -1.5, vWorld.y);
    hemi += vec3(0.42, 0.42, 0.33) * max(-N.y, 0.0) * nearSand;
    float belly = 1.0 - BELLY * smoothstep(0.35, -0.8, Ng.y);

    vec3 lit = albedo * (hemi * belly * 0.55 + sun * wrap * 0.74);
#ifdef RIG_MANTA
    // the wide pale belly gathers the light that the whole water scatters upwards
    lit += albedo * under * uAmbientLight * vec3(0.30, 0.46, 0.56) * (0.62 + 0.38 * smoothstep(-1.0, 0.1, Ng.y));
    // and the thin wing edges let the light from above pass
    float rim = smoothstep(0.55, 0.96, 1.0 - abs(dot(Ng, V))) * smoothstep(0.09, 0.2, abs(vLocal.x));
    lit += vec3(0.010, 0.050, 0.080) * rim;
#endif
    lit += vec3(0.004, 0.09, 0.13) * blueness * pow(max(dot(N, normalize(L + V * 0.6)), 0.0), 6.0) * upward * 1.6;

    float eye = 0.0;
    if (uEye.w > 0.0) {
        vec3 d = vec3(abs(vLocal.x) - uEye.x, vLocal.y - uEye.y, vLocal.z - uEye.z);
        eye = 1.0 - smoothstep(0.75, 1.1, length(d.yz) / uEye.w);
    }

    // one glossy lobe: wet skin
    float rough = mix(uRough, 0.09, eye);
    vec3 H = normalize(L + V);
    float nh = max(dot(N, H), 0.0), nv = max(dot(N, V), 0.02), nl = max(ndl, 0.0);
    float a2 = min(rough * rough * rough * rough + variance, 1.0);
    float den = nh * nh * (a2 - 1.0) + 1.0;
    float D = a2 / (3.14159 * den * den);
    float k = sqrt(a2) * 0.5;
    float G = 1.0 / ((nv * (1.0 - k) + k) * (nl * (1.0 - k) + k) * 4.0);
    float F = 0.035 + 0.965 * pow(1.0 - max(dot(V, H), 0.0), 5.0);
    lit += sun * min(D * G * F * nl * 3.14159, 1.0 + 5.0 * detail) * 0.85 * (0.25 + 0.75 * detail);

    // grazing angles mirror the water around
    vec3 R = reflect(-V, N);
    float fres = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 4.0) * detail * detail / (1.0 + variance * 12.0);
    lit += surroundings(R) * (0.03 + 0.55 * fres) * (1.0 - 0.6 * rough) * SHEEN;

    // fins are thin: light from behind shines through them
    float code = vPart.b;
    float thin = max(smoothstep(0.03, 0.5, vPart.g) * step(0.12, code),
        smoothstep(0.84, 0.95, vPart.r) * step(code, 0.12));
    float through = max(dot(-V, L), 0.0);
#ifdef RIG_MANTA
    thin *= 0.22;
#endif
#ifdef SILVER
    // the little fins of a school fish are dusky and do not glow, or they read as rows of white dots
    float finlet = max(thin, smoothstep(0.02, 0.2, vPart.g)) * smoothstep(-0.02, 0.08, albedo.b - 0.5 * albedo.r);
    lit *= mix(vec3(1.0), vec3(0.3, 0.55, 0.7), finlet);
    lit += albedo * thin * uSunLight * 0.08 * through;
#else
    lit += albedo * thin * (uSunLight * (0.34 * max(-ndl, 0.0) + 0.5 * through * through) + uWaterTop * 0.55);
#endif

#ifdef SILVER
    // mirror scales: the flank shows the bright surface as soon as the fish rolls or turns
    float lum = dot(albedo, vec3(0.3, 0.55, 0.15));
    float silver = smoothstep(0.1, 0.45, lum) * (1.0 - smoothstep(0.25, 0.8, N.y)) * (1.0 - eye) * (1.0 - thin) * (1.0 - back);
    // at small size the mirror looks more head on: broad and soft, no bright outline
    vec3 Rs = reflect(-V, normalize(N + V * mix(1.4, 0.1, detail)));
    silver *= mix(smoothstep(0.1, 0.6, abs(dot(Ng, V))), 1.0, detail);
    vec3 mirror = surroundings(Rs) * 1.35 + uSunLight * 0.05 + hemi * 0.06;
    lit = mix(lit, mirror * (0.22 + albedo * 0.85), silver * 0.55);
    vec3 lamp = normalize(vec3(-0.22 + 0.34 * (vSeed - 0.5), 0.68, 0.62));
    float flash = max(dot(Rs, lamp), 0.0);
    lit += uSunLight * silver * (pow(flash, mix(6.0, 22.0, detail)) * mix(0.3, 1.0, detail) + pow(flash, 5.0) * 0.14) * (0.55 + 0.9 * fract(vSeed * 13.7));
    // glitter: single fish catch the light, and bands of it run through the school
    float own = pow(max(sin(uTime * (1.3 + fract(vSeed * 7.3)) + vSeed * 90.0), 0.0), 24.0);
    float band = pow(max(sin(vWorld.x * 1.25 + vWorld.y * 0.8 - uTime * 1.5 + vSeed * 1.4), 0.0), 10.0);
    lit += (uSunLight * 0.75 + uWaterTop * 0.5) * silver * (own * 0.4 + band * 0.18);
#endif

    // the eye keeps a small sharp catch light
    if (eye > 0.0) {
        vec3 lamp = normalize(V * 0.75 + vec3(0.05, 0.65, 0.0));
        lit = mix(lit, lit * 0.75, eye * 0.5);
        lit += uSunLight * eye * pow(max(dot(N, lamp), 0.0), 90.0) * 1.4;
    }

    vec3 color = throughWater(lit, vWorld);
    gl_FragColor = vec4(color, 1.0);
}
`;

// wave: head amplitude, linear and quadratic growth (shark: constant and quadratic tail part), wave number
const WAVES = {
    reef: [0.018, -0.075, 0.165, 5.9],
    clown: [0.028, -0.07, 0.175, 6.4],
    scad: [0.018, -0.11, 0.185, 6.2],
    shark: [0.012, 0.2, 0, 5.8],
    whale: [0.008, 0.15, 0, 5.2]
};

// a few colour maps are brighter than the animal in water should be
const GAIN = { manta: 0.85, turtle: 0.84, scad: 0.9, 'tang-yellow': 0.92, 'shark-reef': 0.92, 'shark-hammer': 0.9, 'whale-shark': 0.85 };

// how strongly the water swallows an animal (1 = like the reef)
const FOG = { manta: 0.4, turtle: 0.34, 'shark-reef': 0.34, 'shark-hammer': 0.38, 'whale-shark': 0.46, scad: 0.42 };

export function createAnimalMaterial(THREE, { water, rig, id, map, normalMap, roughness, pivots, eye }) {
    const defines = { ['RIG_' + rig.toUpperCase()]: '' };
    if (normalMap) defines.NORMAL_MAP = '';
    if (id === 'scad') defines.SILVER = '';
    if (id === 'clownfish') defines.CLOWN = '';
    if (id === 'tang-blue') defines.TANG_BLUE = '';
    if (id === 'tang-yellow' || id === 'butterflyfish') defines.YELLOW = '';
    if (rig !== 'fish' && rig !== 'manta') defines.CAPPED = '';
    // shark and ray skin is matte compared with scales
    defines.SHEEN = rig === 'fish' || rig === 'turtle' ? '1.0' : '0.55';
    // large animals are seen from below against the bright surface: their undersides stay in shade
    defines.BELLY = id === 'manta' ? '0.58' : rig === 'shark' || rig === 'whale' ? '0.36' : id === 'scad' ? '0.15' : '0.42';
    if (id === 'manta') defines.BELLY = '0.3';
    const wave = id === 'scad' ? WAVES.scad : id === 'clownfish' ? WAVES.clown : WAVES[rig] || WAVES.reef;
    const vec = (v) => new THREE.Vector3(...(v || [0, 0, 0]));
    const uniforms = Object.assign({}, water, {
        uMap: { value: map },
        uNormalMap: { value: normalMap || null },
        uRough: { value: roughness },
        uGain: { value: GAIN[id] || 1 },
        uFogScale: { value: FOG[id] || 1 },
        uEye: { value: new THREE.Vector4(...(eye || [0, 0, 0, 0])) },
        uWave: { value: new THREE.Vector4(...wave) },
        uRipple: { value: id === 'scad' ? 0.008 : 0.026 },
        // schooling fish carry their long pectorals close to the body
        uFold: { value: id === 'scad' ? 0.36 : 0 },
        uPivotL: { value: vec(pivots.left) },
        uPivotR: { value: vec(pivots.right) },
        uPivotRearL: { value: vec(pivots.rearLeft) },
        uPivotRearR: { value: vec(pivots.rearRight) }
    });
    return new THREE.ShaderMaterial({
        name: 'ocean-animal-' + id,
        defines,
        uniforms,
        vertexShader: VERTEX,
        fragmentShader: FRAGMENT,
        side: THREE.DoubleSide
    });
}
