(function () {
    'use strict';

    // Matter scenes of the music visualizer.
    //   ferro - black magnetic liquid; every spike answers one frequency
    //   fluid - ink in a real incompressible flow, stirred by the music

    const GL = window.AudioPlayerGL;

    function icosphere(levels) {
        const t = (1 + Math.sqrt(5)) / 2;
        const unit = v => { const l = Math.hypot(v[0], v[1], v[2]); return [v[0] / l, v[1] / l, v[2] / l]; };
        const vertices = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]].map(unit);
        let faces = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
        for (let level = 0; level < levels; level++) {
            const middle = new Map();
            const half = (a, b) => {
                const key = a < b ? a * 1e6 + b : b * 1e6 + a;
                if (!middle.has(key)) {
                    const p = vertices[a];
                    const q = vertices[b];
                    middle.set(key, vertices.push(unit([p[0] + q[0], p[1] + q[1], p[2] + q[2]])) - 1);
                }
                return middle.get(key);
            };
            const next = [];
            for (const [a, b, c] of faces) {
                const ab = half(a, b);
                const bc = half(b, c);
                const ca = half(c, a);
                next.push([a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]);
            }
            faces = next;
        }
        return { positions: new Float32Array(vertices.flat()), indices: new Uint32Array(faces.flat()) };
    }

    // Studio light shared by the liquid, its droplets and the floor.
    const STUDIO = `
float box(vec2 p, vec2 b, float soft) { vec2 d = abs(p) - b; return smoothstep(soft, -soft, max(d.x, d.y)); }
vec3 studio(vec3 d, float rough) {
    vec3 col = mix(vec3(.004, .005, .008), pal(.55) * .05, sat(d.y * .5 + .5));
    float az = atan(d.x, d.z);
    // A large overhead softbox and two coloured strips.
    if (d.y > .02) {
        vec2 roof = d.xz / d.y;
        col += vec3(1.55, 1.6, 1.7) * box(roof - vec2(.15, -.25), vec2(.72, .34), .03 + rough) * 1.15;
        col += pal(.40) * box(rot(.6) * roof - vec2(-1.7, 1.1), vec2(.22, 1.0), .04 + rough) * 3.;
    }
    float swing = sin(uTime.x * .23) * .35;
    col += pal(.02) * box(vec2(az - 1.15 - swing, d.y - .12), vec2(.13, .52), .02 + rough) * 6.5;
    col += pal(.42) * box(vec2(az + 1.35 - swing, d.y - .10), vec2(.17, .48), .02 + rough) * 5.5;
    col += pal(.62) * box(vec2(abs(az) - 2.75, d.y - .2), vec2(.22, .30), .05 + rough) * 3.2;
    // The light ring around the fluid carries the live spectrum.
    float s = spec(abs(az) / PI * .92);
    float line = exp(-pow((d.y + .19) * mix(34., 9., sat(rough * 6.)), 2.));
    col += mix(pal(.12 + abs(az) * .1), vec3(1.), .25) * line * (.25 + s * s * 7.) * uMix.x;
    return col;
}
`;

    GL.scene('ferro', kit => {
        const gl = kit.gl;
        const BODY = kit.HEADER + `
uniform mat4 uViewProj; uniform vec3 uEye;
`;
        const liquid = kit.program('ferrofluid', BODY + `
layout(location = 0) in vec3 aPos;
out vec3 vWorld; out vec3 vNormal; out float vRise;
uniform float uCount;

// Nearest points of a spherical Fibonacci lattice give an even field of spikes.
const float PHI = 1.61803398875;
vec3 lattice(float i, float n) {
    float phi = TAU * fract(i * (PHI - 1.)), z = 1. - (2. * i + 1.) / n, s = sqrt(max(0., 1. - z * z));
    return vec3(cos(phi) * s, sin(phi) * s, z);
}
float field(vec3 p) {
    float n = uCount;
    float k = max(2., floor(log2(n * PI * sqrt(5.) * max(1e-4, 1. - p.z * p.z)) / log2(PHI + 1.)));
    float fk = pow(PHI, k) / sqrt(5.);
    vec2 f = vec2(round(fk), round(fk * PHI));
    vec2 ka = 2. * f / n;
    vec2 kb = TAU * (fract((f + 1.) * PHI) - (PHI - 1.));
    mat2 inv = mat2(ka.y, -ka.x, kb.y, -kb.x) / (ka.y * kb.x - ka.x * kb.y);
    vec2 c = floor(inv * vec2(atan(p.y, p.x), p.z - 1. + 1. / n));
    float rise = 0.;
    // Magnetic poles wander over the drop; spikes only stand where the field is strong.
    float t = uTime.x * .21 + uTime.z * .16;
    vec3 m1 = normalize(vec3(sin(t * 1.3), cos(t * .9) * .7, cos(t * 1.1)));
    vec3 m2 = normalize(vec3(cos(t * .7 + 2.), sin(t * 1.2 + 1.), sin(t * .8 + 4.)));
    float pull = smoothstep(-.35, 1., dot(p, m1)) * .75 + smoothstep(.0, 1., dot(p, m2)) * .65 + .10;
    for (int s = -1; s < 3; s++) for (int q = -1; q < 3; q++) {
        float id = clamp(dot(f, vec2(s, q) + c), 0., n - 1.);
        vec3 a = lattice(id, n);
        vec3 d = a - p;
        float dist2 = dot(d, d) * n * .25;
        if (dist2 > 3.5) continue;
        float tone = fract(id * .61803 + .11);
        float level = spec(.02 + tone * tone * .82);
        float force = (level * level * 1.15 + level * .18 + KICK * .30 * (1. - tone)) * pull * uMix.x;
        rise = max(rise, force * exp(-dist2 * 2.4) * (1.25 - .25 * dist2));
    }
    return rise;
}
float surface(vec3 p) {
    float wobble = (noise3(p * 1.35 + vec3(0., uTime.x * .32, uTime.z * .25)) - .5) * (.22 + uBand.x * .30);
    return 1.12 + wobble + field(p) * .82 + uHit.x * .035 * uMix.x;
}
void main() {
    vec3 p = normalize(aPos);
    vec3 side = normalize(cross(p, abs(p.y) < .9 ? vec3(0., 1., 0.) : vec3(1., 0., 0.))), up = cross(side, p);
    float e = .012;
    float r = surface(p);
    vec3 a = normalize(p + side * e), b = normalize(p + up * e);
    vec3 here = p * r;
    vNormal = normalize(cross(b * surface(b) - here, a * surface(a) - here));
    vRise = r - 1.12;
    vWorld = here;
    gl_Position = uViewProj * vec4(here, 1.);
}`, BODY + STUDIO + `
in vec3 vWorld; in vec3 vNormal; in float vRise; out vec4 o;
void main() {
    vec3 n = normalize(vNormal), v = normalize(uEye - vWorld);
    if (dot(n, v) < 0.) n = normalize(n - 1.04 * dot(n, v) * v);
    vec3 r = reflect(-v, n);
    float fres = pow(1. - sat(dot(n, v)), 5.);
    float ao = mix(.30, 1., smoothstep(-.10, .34, vRise)) * mix(.55, 1., sat(n.y * .5 + .72));
    // A thin oil film: the reflection colour drifts with the viewing angle.
    float film = sat(dot(n, v));
    vec3 tint = mix(vec3(.62, .66, .74), pal(film * .9 + vRise * .55 + uTime.x * .02), .34);
    vec3 col = studio(r, .012) * mix(tint * .62, vec3(1.), fres) * ao;
    col += pal(.08 + vRise * .6) * smoothstep(.34, .98, vRise) * (.32 + uBand.z * 1.3) * uMix.x;
    col += pal(.4) * fres * .22;
    o = vec4(col, 1.);
}`);
        const drops = kit.program('ferrofluid droplets', BODY + `
layout(location = 0) in vec3 aPos;
out vec3 vWorld; out vec3 vNormal;
void main() {
    float i = float(gl_InstanceID), a = hash1(vec2(i, 3.7)), b = hash1(vec2(i, 9.1)), c = hash1(vec2(i, 21.3));
    // Droplets leave on a hit and fall back along the field.
    float jump = kickHist(8. + a * 46.) * uMix.x;
    float w = uTime.x * (.18 + b * .3) * (c > .5 ? 1. : -1.) + a * TAU;
    float r = 1.95 + b * 1.25 + jump * .55;
    vec3 at = vec3(cos(w) * r, (c - .5) * 2.1 + sin(uTime.x * .7 + a * 9.) * .18, sin(w) * r);
    float size = (.022 + .05 * a * a) * (1. + spec(b) * 1.2);
    vNormal = normalize(aPos);
    vWorld = at + aPos * size;
    gl_Position = uViewProj * vec4(vWorld, 1.);
}`, BODY + STUDIO + `
in vec3 vWorld; in vec3 vNormal; out vec4 o;
void main() {
    vec3 n = normalize(vNormal), v = normalize(uEye - vWorld);
    float fres = pow(1. - sat(dot(n, v)), 4.);
    o = vec4(studio(reflect(-v, n), .02) * mix(.55, 1., fres), 1.);
}`);
        const room = kit.program('ferrofluid room', null, BODY + STUDIO + `
out vec4 o; uniform vec3 uDir[3];
void main() {
    vec2 uv = (gl_FragCoord.xy - .5 * uRes.xy) / uRes.y;
    vec3 rd = normalize(uDir[0] * 2.05 + uDir[1] * uv.x + uDir[2] * uv.y);
    float r = length(uv);
    vec3 col = pal(.55) * .055 * exp(-r * r * 2.2) * (1. + uBand.w * 2.) + pal(.05) * .035 * exp(-pow(length(uv - vec2(.5, .3)), 2.) * 2.);
    // Glossy floor below the drop: light pool, ring reflection, grazing sheen.
    float t = (-1.95 - uEye.y) / rd.y;
    if (t > 0.) {
        vec3 p = uEye + rd * t;
        float d = length(p.xz), az = atan(p.x, p.z);
        float s = spec(abs(az) / PI * .92);
        float ring = exp(-pow((d - 2.35 - s * .55 * uMix.x) * 7.5, 2.));
        float halo = exp(-pow((d - 2.35) * 1.15, 2.));
        vec3 hue = pal(.12 + abs(az) * .1);
        float pulse = kickHist(max(0., d - 2.35) * 13.) * smoothstep(9., 2.5, d);
        vec3 floorCol = hue * (ring * (.6 + s * 3.8) + halo * .10 * (1. + uBand.x * 4.)) * uMix.x + hue * pulse * .20 * uMix.x;
        floorCol += studio(reflect(rd, normalize(vec3((noise2(p.xz * 22.) - .5) * .02, 1., (noise2(p.xz * 22. + 9.) - .5) * .02))), .10) * .035;
        floorCol *= smoothstep(.75, 1.6, d) * .85 + .15;
        col = mix(col, floorCol + col * .4, exp(-d * .10));
    }
    o = vec4(col, 1.);
}`);
        let sphere = null;
        let droplet = null;
        let built = -1;
        return {
            programs: [liquid, drops, room], scale: 1,
            look: { bloom: 0.5, threshold: 1.05, exposure: 1.02, fringe: 0.5, vignette: 0.6 },
            render(target, frame, view) {
                const levels = view.detail > 0.9 ? 7 : view.detail > 0.4 ? 6 : 5;
                if (built !== levels) {
                    if (sphere) sphere.free();
                    const ball = icosphere(levels);
                    sphere = kit.mesh([{ data: ball.positions, size: 3 }], ball.indices);
                    if (!droplet) {
                        const small = icosphere(3);
                        droplet = kit.mesh([{ data: small.positions, size: 3 }], small.indices);
                    }
                    built = levels;
                }
                const az = frame.time * 0.12 + view.orbitX * 2.6;
                const el = 0.17 + 0.09 * Math.sin(frame.time * 0.13) + Math.max(-0.35, view.orbitY) * 0.9;
                const dist = 6.7 - view.zoom * 2.6 - frame.kick * 0.10 * view.intensity;
                const eye = [Math.cos(el) * Math.sin(az) * dist, Math.max(-1.5, Math.sin(el) * dist), Math.cos(el) * Math.cos(az) * dist];
                const look = kit.math.lookAt(eye, [0, -0.12, 0], 0);
                const uniforms = {
                    uViewProj: kit.math.multiply(kit.math.perspective(2 * Math.atan(0.5 / 2.05), view.width / view.height, 0.1, 60), look),
                    uEye: eye, uCount: 210,
                    uDir: new Float32Array([-look[2], -look[6], -look[10], look[0], look[4], look[8], look[1], look[5], look[9]])
                };
                kit.geometry(target, surface => {
                    gl.disable(gl.DEPTH_TEST);
                    kit.pass(room, surface, uniforms);
                    gl.enable(gl.DEPTH_TEST);
                    kit.use(liquid, uniforms);
                    sphere.draw();
                    kit.use(drops, uniforms);
                    droplet.draw(46);
                });
            },
            dispose() {
                if (sphere) sphere.free();
                if (droplet) droplet.free();
                sphere = droplet = null;
                built = -1;
            }
        };
    });

    GL.scene('fluid', kit => {
        const gl = kit.gl;
        const SPLATS = 14;
        const base = `#version 300 es
precision highp float; precision highp sampler2D;
in vec2 vUv; out vec4 o; uniform vec2 uTexel;
`;
        const advect = kit.program('ink advect', null, base + `
uniform sampler2D uVelocity; uniform sampler2D uSource; uniform float uStep; uniform float uKeep;
void main() {
    vec2 from = vUv - uStep * textureLod(uVelocity, vUv, 0.).xy * uTexel;
    o = textureLod(uSource, from, 0.) * uKeep;
}`);
        const splat = kit.program('ink splat', null, base + `
uniform sampler2D uSource; uniform vec4 uPoint[${SPLATS}]; uniform vec4 uValue[${SPLATS}]; uniform float uAspect;
void main() {
    vec4 sum = textureLod(uSource, vUv, 0.);
    for (int i = 0; i < ${SPLATS}; i++) {
        vec2 d = (vUv - uPoint[i].xy) * vec2(uAspect, 1.);
        float g = exp(-dot(d, d) / uPoint[i].z);
        // w > 0 turns the push into a ring that opens outward.
        vec4 v = uPoint[i].w > 0. ? vec4(normalize(d + 1e-5) * uValue[i].x, 0., 0.) : uValue[i];
        sum += g * v;
    }
    o = sum;
}`);
        const curl = kit.program('ink curl', null, base + `
uniform sampler2D uVelocity;
void main() {
    float l = textureLod(uVelocity, vUv - vec2(uTexel.x, 0.), 0.).y, r = textureLod(uVelocity, vUv + vec2(uTexel.x, 0.), 0.).y;
    float b = textureLod(uVelocity, vUv - vec2(0., uTexel.y), 0.).x, t = textureLod(uVelocity, vUv + vec2(0., uTexel.y), 0.).x;
    o = vec4(.5 * (r - l - t + b), 0., 0., 1.);
}`);
        const swirl = kit.program('ink vorticity', null, base + `
uniform sampler2D uVelocity; uniform sampler2D uCurl; uniform float uStrength; uniform float uStep;
void main() {
    float l = textureLod(uCurl, vUv - vec2(uTexel.x, 0.), 0.).x, r = textureLod(uCurl, vUv + vec2(uTexel.x, 0.), 0.).x;
    float b = textureLod(uCurl, vUv - vec2(0., uTexel.y), 0.).x, t = textureLod(uCurl, vUv + vec2(0., uTexel.y), 0.).x;
    float c = textureLod(uCurl, vUv, 0.).x;
    vec2 f = .5 * vec2(abs(t) - abs(b), abs(l) - abs(r));
    f = f / (length(f) + 1e-4) * uStrength * c;
    vec2 v = textureLod(uVelocity, vUv, 0.).xy + f * uStep;
    o = vec4(clamp(v, -900., 900.), 0., 1.);
}`);
        const divergence = kit.program('ink divergence', null, base + `
uniform sampler2D uVelocity;
void main() {
    vec2 c = textureLod(uVelocity, vUv, 0.).xy;
    float l = vUv.x - uTexel.x < 0. ? -c.x : textureLod(uVelocity, vUv - vec2(uTexel.x, 0.), 0.).x;
    float r = vUv.x + uTexel.x > 1. ? -c.x : textureLod(uVelocity, vUv + vec2(uTexel.x, 0.), 0.).x;
    float b = vUv.y - uTexel.y < 0. ? -c.y : textureLod(uVelocity, vUv - vec2(0., uTexel.y), 0.).y;
    float t = vUv.y + uTexel.y > 1. ? -c.y : textureLod(uVelocity, vUv + vec2(0., uTexel.y), 0.).y;
    o = vec4(.5 * (r - l + t - b), 0., 0., 1.);
}`);
        const pressure = kit.program('ink pressure', null, base + `
uniform sampler2D uPressure; uniform sampler2D uDivergence;
void main() {
    float l = textureLod(uPressure, vUv - vec2(uTexel.x, 0.), 0.).x, r = textureLod(uPressure, vUv + vec2(uTexel.x, 0.), 0.).x;
    float b = textureLod(uPressure, vUv - vec2(0., uTexel.y), 0.).x, t = textureLod(uPressure, vUv + vec2(0., uTexel.y), 0.).x;
    o = vec4((l + r + b + t - textureLod(uDivergence, vUv, 0.).x) * .25, 0., 0., 1.);
}`);
        const project = kit.program('ink project', null, base + `
uniform sampler2D uPressure; uniform sampler2D uVelocity;
void main() {
    float l = textureLod(uPressure, vUv - vec2(uTexel.x, 0.), 0.).x, r = textureLod(uPressure, vUv + vec2(uTexel.x, 0.), 0.).x;
    float b = textureLod(uPressure, vUv - vec2(0., uTexel.y), 0.).x, t = textureLod(uPressure, vUv + vec2(0., uTexel.y), 0.).x;
    o = vec4(textureLod(uVelocity, vUv, 0.).xy - .5 * vec2(r - l, t - b), 0., 1.);
}`);
        const show = kit.program('ink light', null, kit.HEADER + `
in vec2 vUv; out vec4 o; uniform sampler2D uInk; uniform vec2 uTexel;
float height(vec2 p) { vec3 c = textureLod(uInk, p, 0.).rgb; return 1. - exp(-lum(c) * 1.15); }
void main() {
    vec3 ink = textureLod(uInk, vUv, 0.).rgb;
    float h = height(vUv);
    vec2 e = uTexel * 2.6;
    vec2 g = vec2(height(vUv + vec2(e.x, 0.)) - height(vUv - vec2(e.x, 0.)), height(vUv + vec2(0., e.y)) - height(vUv - vec2(0., e.y)));
    // Folds stand out against the ink around them, like silk under a lamp.
    float near = 0.;
    for (int i = 0; i < 8; i++) {
        float a = float(i) * TAU / 8.;
        near += height(vUv + vec2(cos(a), sin(a)) * uTexel * (i % 2 == 0 ? 9. : 18.));
    }
    float fold = h - near / 8.;
    vec3 n = normalize(vec3(-g * 3.4, .34));
    vec2 p = (vUv - .5) * vec2(uRes.z, 1.);
    vec3 l = normalize(vec3(.45 + .25 * sin(uTime.x * .3), .7, .62) - vec3(p * .4, 0.));
    vec3 half0 = normalize(l + vec3(0., 0., 1.));
    float diff = sat(dot(n, l)), shine = pow(sat(dot(n, half0)), 90.);
    float edge = pow(1. - n.z, 2.2);
    vec3 body = ink / (1. + lum(ink) * .9);
    vec3 col = body * (.10 + h * .30 + diff * .22) + body * max(fold, 0.) * 9. + body * max(-fold, 0.) * 1.2;
    col += (vec3(1.) * .8 + pal(.1) * .7) * shine * h * .22;
    col += body * edge * 1.1;
    col += pal(.55) * .012 * (1. - h) * (1. + 2. * fbm2(p * 2. + uTime.x * .03));
    o = vec4(col, 1.);
}`);
        const parts = [advect, splat, curl, swirl, divergence, pressure, project, show];
        const points = new Float32Array(SPLATS * 4);
        const force = new Float32Array(SPLATS * 4);
        const colour = new Float32Array(SPLATS * 4);
        let velocity = null;
        let ink = null;
        let curlMap = null;
        let divergenceMap = null;
        let pressureMap = null;
        let shape = '';
        let spin = 1;
        let burst = 0;

        function allocate(view) {
            const aspect = view.width / view.height;
            const cells = view.detail > 0.7 ? 224 : view.detail > 0.4 ? 176 : 128;
            const pixels = Math.min(view.height, view.detail > 0.7 ? 900 : view.detail > 0.4 ? 640 : 420);
            const key = cells + ':' + pixels + ':' + aspect.toFixed(1);
            if (key === shape) return;
            shape = key;
            free();
            const w = Math.round(cells * aspect);
            const plain = { internal: gl.RG16F, format: gl.RG };
            const single = { internal: gl.R16F, format: gl.RED };
            velocity = kit.pair(w, cells, plain);
            pressureMap = kit.pair(w, cells, single);
            curlMap = kit.target(w, cells, single);
            divergenceMap = kit.target(w, cells, single);
            ink = kit.pair(Math.round(pixels * aspect), pixels);
        }

        function free() {
            [velocity, ink, curlMap, divergenceMap, pressureMap].forEach(item => { if (item) item.free(); });
            velocity = ink = curlMap = divergenceMap = pressureMap = null;
        }

        // Five voices travel on slow orbits; each paints with one palette colour
        // at the strength of its own frequency band.
        function stir(frame, view, dt) {
            points.fill(0); force.fill(0); colour.fill(0);
            for (let i = 0; i < SPLATS; i++) points[i * 4 + 2] = 1;
            const t = frame.flow * 0.62;
            const push = 60 * dt * view.intensity;
            for (let i = 0; i < 5; i++) {
                const level = Math.pow(frame.spectrum[Math.round(8 + i * 46)], 1.35);
                const a = t * (0.9 + i * 0.13) * (i % 2 ? -1 : 1) + i * Math.PI * 2 / 5;
                const r = 0.20 + 0.13 * Math.sin(t * 0.7 + i * 1.7);
                const x = 0.5 + Math.cos(a) * r * 1.15;
                const y = 0.5 + Math.sin(a * 1.17 + 0.6) * r * 1.35;
                const heading = a + Math.PI / 2 * (i % 2 ? -1 : 1) + Math.sin(t * 2.1 + i) * 0.9;
                const p = view.palette[i];
                points.set([x, y, 0.00022 + level * 0.0007, 0], i * 4);
                points.set([1 - x, 1 - y, 0.00022 + level * 0.0007, 0], (i + 8) * 4);
                const f = (34 + level * 330) * push;
                force.set([Math.cos(heading) * f, Math.sin(heading) * f, 0, 0], i * 4);
                force.set([-Math.cos(heading) * f, -Math.sin(heading) * f, 0, 0], (i + 8) * 4);
                const c = (0.05 + level * 0.9) * push * 0.42;
                colour.set([p[0] * c, p[1] * c, p[2] * c, 0], i * 4);
                colour.set([p[0] * c, p[1] * c, p[2] * c, 0], (i + 8) * 4);
            }
            if (frame.onKick) {
                // A kick opens a ring from the centre of the picture.
                burst = (burst + 1) % 5;
                spin = -spin;
                const p = view.palette[burst];
                const x = 0.5;
                const y = 0.5;
                const f = 105 * frame.kick * view.intensity;
                points.set([x, y, 0.010, 1], 5 * 4);
                force.set([f, 0, 0, 0], 5 * 4);
                points.set([x, y, 0.0016, 0], 6 * 4);
                const c = 0.60 * frame.kick * view.intensity;
                colour.set([p[0] * c, p[1] * c, p[2] * c, 0], 6 * 4);
            }
            const pointer = view.pointer;
            if (pointer.inside && (Math.abs(pointer.dx) + Math.abs(pointer.dy)) > 0.0004) {
                const p = view.palette[Math.floor(frame.time * 0.7) % 5];
                points.set([pointer.x, pointer.y, 0.0016, 0], 7 * 4);
                force.set([pointer.dx * 5200, pointer.dy * 5200, 0, 0], 7 * 4);
                const c = pointer.down ? 0.42 : 0.07;
                colour.set([p[0] * c, p[1] * c, p[2] * c, 0], 7 * 4);
            }
            pointer.dx = pointer.dy = 0;
        }

        return {
            programs: parts, scale: 1, warm: 90,
            look: { bloom: 0.55, threshold: 0.75, exposure: 1.05, fringe: 0.6, vignette: 0.45 },
            render(target, frame, view) {
                allocate(view);
                const dt = Math.min(0.033, Math.max(0.008, frame.dt));
                const cell = [1 / velocity.read.width, 1 / velocity.read.height];
                const fine = [1 / ink.read.width, 1 / ink.read.height];
                const aspect = view.width / view.height;
                stir(frame, view, dt);
                // Colour splats live in the slots after the force ring.
                const inkPoints = new Float32Array(points);
                inkPoints[5 * 4 + 3] = 0;
                kit.pass(splat, velocity.write, { uSource: velocity.read, uPoint: points, uValue: force, uAspect: aspect });
                velocity.swap();
                kit.pass(splat, ink.write, { uSource: ink.read, uPoint: inkPoints, uValue: colour, uAspect: aspect });
                ink.swap();
                kit.pass(curl, curlMap, { uVelocity: velocity.read, uTexel: cell });
                kit.pass(swirl, velocity.write, { uVelocity: velocity.read, uCurl: curlMap, uTexel: cell, uStrength: 3 + frame.mid * 7, uStep: dt });
                velocity.swap();
                kit.pass(divergence, divergenceMap, { uVelocity: velocity.read, uTexel: cell });
                const rounds = view.detail > 0.6 ? 22 : 14;
                for (let i = 0; i < rounds; i++) {
                    kit.pass(pressure, pressureMap.write, { uPressure: pressureMap.read, uDivergence: divergenceMap, uTexel: cell });
                    pressureMap.swap();
                }
                kit.pass(project, velocity.write, { uPressure: pressureMap.read, uVelocity: velocity.read, uTexel: cell });
                velocity.swap();
                kit.pass(advect, velocity.write, { uVelocity: velocity.read, uSource: velocity.read, uTexel: cell, uStep: dt, uKeep: Math.exp(-dt * 0.55) });
                velocity.swap();
                kit.pass(advect, ink.write, { uVelocity: velocity.read, uSource: ink.read, uTexel: cell, uStep: dt, uKeep: Math.exp(-dt * (0.78 - frame.idle * 0.3)) });
                ink.swap();
                kit.pass(show, target, { uInk: ink.read, uTexel: fine });
            },
            dispose() { free(); shape = ''; }
        };
    });
})();
