(function () {
    'use strict';

    // Object scenes of the music visualizer.
    //   bars    - an arena of glass towers; every ring is one moment of sound
    //   mandala - a kaleidoscope that feeds on its own picture
    //   cover   - the album art as a living relief

    const GL = window.AudioPlayerGL;

    // Unit cube with one normal per face; y runs from 0 to 1.
    function cube() {
        const positions = [];
        const normals = [];
        const indices = [];
        const faces = [
            [[1, 0, 0], [0, 1, 0], [0, 0, 1]], [[-1, 0, 0], [0, 0, 1], [0, 1, 0]],
            [[0, 1, 0], [0, 0, 1], [1, 0, 0]], [[0, -1, 0], [1, 0, 0], [0, 0, 1]],
            [[0, 0, 1], [1, 0, 0], [0, 1, 0]], [[0, 0, -1], [0, 1, 0], [1, 0, 0]]
        ];
        faces.forEach(([n, u, v], face) => {
            [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([a, b]) => {
                const p = [0, 1, 2].map(i => (n[i] + u[i] * a + v[i] * b) * 0.5);
                positions.push(p[0], p[1] + 0.5, p[2]);
                normals.push(...n);
            });
            const base = face * 4;
            indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
        });
        return { positions: new Float32Array(positions), normals: new Float32Array(normals), indices: new Uint32Array(indices) };
    }

    function cubeMesh(kit) {
        const box = cube();
        return kit.mesh([{ data: box.positions, size: 3 }, { data: box.normals, size: 3 }], box.indices);
    }

    function cameraRays(look) {
        return new Float32Array([-look[2], -look[6], -look[10], look[0], look[4], look[8], look[1], look[5], look[9]]);
    }

    GL.scene('bars', kit => {
        const gl = kit.gl;
        const COLUMNS = 96;
        const ROWS = 34;
        const SKY = `
vec3 hall(vec3 d, float rough) {
    vec3 col = mix(vec3(.004, .005, .010), pal(.55) * .035, sat(d.y + .25));
    // Light sails under the ceiling give the glass something to mirror.
    if (d.y > .03) {
        vec2 roof = rot(uTime.x * .05) * (d.xz / d.y);
        float w = .05 + rough;
        for (int i = 0; i < 5; i++) {
            vec2 c = rot(float(i) * TAU / 5.) * roof - vec2(1.25, 0.);
            vec2 e = abs(c) - vec2(.05, .72);
            col += pal(float(i) / 5.) * smoothstep(w, -w, max(e.x, e.y)) * (1.7 + spec(.05 + float(i) * .18) * 3.4);
        }
        float ring = abs(length(roof) - .34);
        col += vec3(1.3, 1.35, 1.45) * smoothstep(w + .05, 0., ring - .02) * (.45 + KICK * .8);
    }
    float line = exp(-pow((d.y - .03) * 30., 2.));
    col += pal(.62) * line * (.10 + uBand.w * .4);
    return col;
}
`;
        const towers = kit.program('arena towers', kit.HEADER + `
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNormal;
uniform mat4 uViewProj; uniform float uFlip;
out vec3 vWorld; out vec3 vNormal; out vec3 vLocal; flat out vec4 vBar; flat out vec3 vSize;
void main() {
    float id = float(gl_InstanceID);
    float col = mod(id, ${COLUMNS}.), row = floor(id / ${COLUMNS}.);
    float phase = fract(uMix.w * 64.);
    // Row 0 is live; the others carry their sound outward, one step in 4 rows.
    float step0 = row < .5 ? 0. : row - 1. + phase;
    float around = abs((col + .5) / ${COLUMNS}. * 2. - 1.);
    float x = .015 + pow(around, 1.15) * .86;
    float level = row < .5 ? spec(x) : hist(x, step0 * 4.);
    float far = step0 / ${ROWS}.;
    float born = row < .5 ? 1. : smoothstep(0., .9, step0);
    float dying = 1. - smoothstep(${ROWS}. - 5., ${ROWS}. - 1., step0);
    float h = (.05 + (level * level * 2.9 + level * .30) * uMix.x * mix(1., .34, sqrt(far))) * born * dying + .012;
    if (row < .5) h *= 1.22;
    float r = row < .5 ? 1.72 : 2.12 + step0 * .272;
    float a = (col + .5) / ${COLUMNS}. * TAU;
    float wide = TAU * r / ${COLUMNS}. * .80, deep = row < .5 ? .25 : .205;
    vec3 p = vec3(aPos.x * wide * (1. + aPos.z * deep / r), aPos.y * h, aPos.z * deep);
    float c = cos(a), s = sin(a);
    // Local z points outward, local x runs along the ring.
    vec3 outward = vec3(s, 0., c), along = vec3(c, 0., -s);
    vWorld = outward * (r + p.z) + along * p.x + vec3(0., p.y, 0.);
    vNormal = outward * aNormal.z + along * aNormal.x + vec3(0., aNormal.y, 0.);
    vLocal = vec3(aPos.x + .5, aPos.y, aPos.z + .5);
    vBar = vec4(around, level, far, row);
    vSize = vec3(wide, h, deep);
    vWorld.y *= uFlip; vNormal.y *= uFlip;
    gl_Position = uViewProj * vec4(vWorld, 1.);
}`, kit.HEADER + SKY + `
in vec3 vWorld; in vec3 vNormal; in vec3 vLocal; flat in vec4 vBar; flat in vec3 vSize; out vec4 o;
uniform vec3 uEye; uniform float uFlip;
void main() {
    vec3 n = normalize(vNormal), v = normalize(uEye - vWorld);
    vec3 m = min(vLocal, 1. - vLocal) * vSize;
    // Distance to the nearest edge of this face, in world units.
    float top = step(.5, abs(vNormal.y));
    float edge = top > .5 ? min(m.x, m.z) : min(min(m.x < 1e-4 ? 9. : m.x, m.z < 1e-4 ? 9. : m.z), (1. - vLocal.y) * vSize.y);
    float rim = smoothstep(.030, .004, edge);
    float level = vBar.y, live = step(vBar.w, .5);
    vec3 hue = pal(.02 + vBar.x * .62 + uTime.x * .008);
    vec3 r = reflect(-v, n);
    if (uFlip < 0.) r.y = -r.y;
    float fres = .06 + .94 * pow(1. - sat(dot(n, v)), 4.);
    vec3 col = hall(normalize(r), .10) * (fres * .75 + .05);
    // Light climbs inside the glass.
    float climb = vLocal.y * vLocal.y;
    float power = level * level;
    float past = exp(-vBar.z * 1.6);
    col += hue * climb * (.010 + power * 1.25 * past + live * power * 1.2) * (1. - top) * uMix.x;
    col += mix(hue, vec3(1.), .25 * power) * top * (.008 + power * power * 3.4 * past + live * power * 2.6) * uMix.x;
    col += hue * rim * (.035 + power * 1.7 * past + kickHist(max(0., vBar.z * ${ROWS}. * 4.)) * .9 * past) * (.15 + climb) * uMix.x;
    // Ground contact shade.
    col *= mix(.25, 1., smoothstep(0., .22, vLocal.y * vSize.y + .02));
    float fog = exp(-pow(length(vWorld.xz) * .092, 4.));
    col *= fog;
    if (uFlip < 0.) col *= .34 * exp(-abs(vWorld.y) * 1.25);
    o = vec4(col, 1.);
}`);
        const caps = kit.program('arena caps', kit.HEADER + `
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNormal;
uniform mat4 uViewProj;
out vec3 vHue; out float vTop;
void main() {
    float col = float(gl_InstanceID);
    float around = abs((col + .5) / ${COLUMNS}. * 2. - 1.);
    float x = .015 + pow(around, 1.15) * .86;
    float level = peak(x);
    float h = (.05 + (level * level * 2.9 + level * .30) * uMix.x) * 1.22 + .07;
    float a = (col + .5) / ${COLUMNS}. * TAU, r = 1.72, wide = TAU * r / ${COLUMNS}. * .80;
    vec3 outward = vec3(sin(a), 0., cos(a)), along = vec3(cos(a), 0., -sin(a));
    vec3 at = outward * (r + aPos.z * .25) + along * aPos.x * wide + vec3(0., h + aPos.y * .022, 0.);
    vHue = mix(pal(.02 + around * .62 + uTime.x * .008), vec3(1.), .45) * (.25 + level * 1.5);
    vTop = aNormal.y;
    gl_Position = uViewProj * vec4(at, 1.);
}`, kit.HEADER + `
in vec3 vHue; in float vTop; out vec4 o;
void main() { o = vec4(vHue * (.65 + .35 * vTop) * uMix.x, 1.); }`);
        const stage = kit.program('arena floor', null, kit.HEADER + SKY + `
out vec4 o; uniform vec3 uDir[3]; uniform vec3 uEye; uniform float uLens;
void main() {
    vec2 uv = (gl_FragCoord.xy - .5 * uRes.xy) / uRes.y;
    vec3 rd = normalize(uDir[0] * uLens + uDir[1] * uv.x + uDir[2] * uv.y);
    vec3 col = rd.y > 0. ? hall(rd, .16) * .35 : vec3(0.);
    if (rd.y < 0.) {
        vec3 p = uEye + rd * (-uEye.y / rd.y);
        float d = length(p.xz);
        float fres = .05 + .95 * pow(1. - sat(-rd.y), 5.);
        vec3 r = vec3(rd.x, -rd.y, rd.z);
        col = hall(r, .22) * fres * .55;
        // The reactor in the middle of the arena.
        float core = smoothstep(1.52, 1.40, d);
        float rings = pow(.5 + .5 * cos(d * 26. - uTime.z * 7.), 10.);
        float az = atan(p.x, p.z);
        float w = wave(fract(az / TAU + .5));
        float trace = exp(-pow((d - .78 - w * .42 * uMix.x) * 22., 2.));
        col += core * (pal(.05 + d * .3) * (rings * (.10 + uBand.x * 1.1) + .03 + uBand.x * .22) + mix(pal(.40), vec3(1.), .4) * trace * (1.3 + uBand.w * 2.5)) * uMix.x;
        col += pal(.12) * exp(-abs(d - 1.56) * 30.) * (.5 + KICK * 3.);
        // Seams of light between the rings run outward with every kick.
        float ring = smoothstep(.10, .0, abs(fract((d - 2.12 + .136) / .272 - fract(uMix.w * 64.)) - .5) - .40);
        col += pal(.10 + d * .05) * kickHist(max(0., (d - 2.12) / .272 * 4.)) * .55 * step(2., d) * exp(-d * .13) * uMix.x;
        col *= exp(-pow(d * .092, 4.));
    }
    o = vec4(col, 1.);
}`);
        let box = null;
        return {
            programs: [towers, caps, stage], scale: 0.95,
            look: { bloom: 0.55, threshold: 0.95, exposure: 1.05, fringe: 0.6, vignette: 0.55 },
            render(target, frame, view) {
                if (!box) box = cubeMesh(kit);
                const az = frame.time * 0.11 + view.orbitX * 3;
                const el = Math.max(0.10, 0.50 + 0.12 * Math.sin(frame.time * 0.15) + view.orbitY * 0.75);
                const dist = 9.6 - view.zoom * 4.6 - frame.kick * 0.12 * view.intensity;
                const eye = [Math.cos(el) * Math.sin(az) * dist, Math.sin(el) * dist, Math.cos(el) * Math.cos(az) * dist];
                const look = kit.math.lookAt(eye, [0, 0.35, 0], Math.sin(frame.time * 0.09) * 0.04);
                const lens = 1.32;
                const uniforms = {
                    uViewProj: kit.math.multiply(kit.math.perspective(2 * Math.atan(0.5 / lens), view.width / view.height, 0.1, 60), look),
                    uEye: eye, uDir: cameraRays(look), uLens: lens, uFlip: 1
                };
                const count = COLUMNS * (view.detail > 0.4 ? ROWS : 22);
                kit.geometry(target, surface => {
                    gl.disable(gl.DEPTH_TEST);
                    kit.pass(stage, surface, uniforms);
                    // Mirror image first, added to the floor.
                    gl.enable(gl.DEPTH_TEST);
                    gl.enable(gl.BLEND);
                    gl.blendFunc(gl.ONE, gl.ONE);
                    kit.use(towers, Object.assign({}, uniforms, { uFlip: -1 }));
                    box.draw(count);
                    gl.disable(gl.BLEND);
                    gl.clear(gl.DEPTH_BUFFER_BIT);
                    kit.use(towers, uniforms);
                    box.draw(count);
                    kit.use(caps, uniforms);
                    box.draw(COLUMNS);
                });
            },
            dispose() { if (box) box.free(); box = null; }
        };
    });

    GL.scene('mandala', kit => {
        const LAYERS = 27;
        const lotus = kit.program('mandala', null, kit.HEADER + `
out vec4 o; uniform float uPetals[32]; uniform float uSpin;

// Outline of one petal layer: t is 0 on the petal's axis and 1 between two.
float outline(float t, float age, float open) {
    float tip = pow(1. - t, 1.55);
    float s = hist(.02 + t * .78, age);
    return mix(.60, 1., tip) + (s * s * .42 + s * .05) * uMix.x * open - t * t * .04;
}

void main() {
    vec2 p = (gl_FragCoord.xy - .5 * uRes.xy) / uRes.y;
    p *= 1.04 - uPtr.w * .4 - KICK * .010;
    // A shallow bowl: the flower leans with the pointer and on its own.
    vec2 lean = vec2(sin(uTime.x * .19), cos(uTime.x * .15)) * .07 + uPtr.xy * vec2(.30, -.30);
    float r = length(p);
    vec3 col = pal(.55) * .02 * exp(-r * 1.5);
    vec3 lamp = normalize(vec3(cos(uTime.x * .31), sin(uTime.x * .31), .75));
    float q = uMix.w * 32., phase = fract(q), head = floor(q);
    int layers = uRes.w > .5 ? ${LAYERS} : 18;
    for (int i = ${LAYERS} - 1; i >= 0; i--) {
        if (i >= layers) continue;
        float k = float(i) + phase;
        float size = .030 * exp(k * (${LAYERS}. / float(layers)) * .140);
        float id = mod(head - float(i) + 32., 32.);
        float n = uPetals[int(id)];
        float age = k * 8.;
        float depth = 1. - k / float(layers);
        vec2 c = p - lean * depth * (1. - size) * .55;
        float d = length(c);
        if (d > size * 1.75) continue;
        float open = smoothstep(0., 2.5, k);
        float a = atan(c.y, c.x) + uSpin * mix(1., .35, depth) + mod(id, 2.) * PI / n;
        float sector = TAU / n;
        float local = mod(a, sector) - sector * .5;
        float t = abs(local) / (sector * .5);
        float rad = size * outline(t, age, open);
        float e = .02;
        float slope = size * (outline(min(t + e, 1.), age, open) - outline(max(t - e, 0.), age, open)) / ((min(t + e, 1.) - max(t - e, 0.)) * sector * .5 * max(d, 1e-3));
        float dist = (rad - d) / sqrt(1. + slope * slope);
        float px = 1.2 / uRes.y;
        float inside = smoothstep(-px, px, dist);
        // Every layer throws a soft shadow on the one below.
        col *= 1. - .82 * exp(-max(-dist, 0.) / (size * .085 + .002)) * (1. - inside) * open;
        if (inside <= 0.) continue;
        float level = hist(.02 + t * .78, age);
        float power = level * level * uMix.x;
        float along = sat(d / rad);
        vec3 hue = pal(id / 32. * 2. + t * .10 + uTime.x * .010);
        // Curved petal: lit across its width and rolled at the edge.
        vec2 out2 = c / max(d, 1e-4), side = vec2(-out2.y, out2.x) * sign(local);
        float roll = exp(-dist / (size * .055 + .0012));
        vec3 nrm = normalize(vec3(side * (t - .35) * .9 + out2 * (roll * 1.7 - (1. - along) * .35) - side * slope * roll, 1.));
        float diff = sat(dot(nrm, lamp)), gloss = pow(sat(dot(nrm, normalize(lamp + vec3(0., 0., 1.)))), 34.);
        float veins = pow(.5 + .5 * cos(t * PI * 11.), 14.) * smoothstep(.35, .95, along) + .7 * exp(-t * t * 900. * d / size);
        vec3 body = hue * (.012 + diff * .055) + hue * smoothstep(.35, 1., along) * (.03 + power * .95);
        body += hue * veins * (.03 + power * 1.8 + uHit.z * .10 * uMix.x);
        body += mix(hue, vec3(1.), .35) * gloss * .16;
        float line = exp(-dist / (.0011 + size * .0045));
        body += mix(hue, vec3(1.), .25 + power * .4) * line * (.35 + power * 5. + kickHist(age) * 1.5) * uMix.x;
        col = mix(col, body, inside * open);
    }
    // The heart of the flower.
    vec2 c = p - lean * .55;
    float d = length(c);
    float ring = .036 + uBand.x * .020 * uMix.x + KICK * .010;
    float w = wave(abs(atan(c.x, c.y)) / PI * .5 + .2);
    col += mix(pal(uTime.x * .05), vec3(1.), .5) * exp(-pow((d - ring - w * .022 * uMix.x) * 420., 2.)) * 1.6;
    col += mix(pal(uTime.x * .05), vec3(1.), .35) * exp(-d * d * 2600.) * (.7 + uBand.x * 3.5) * uMix.x;
    col *= smoothstep(1.55, .55, r);
    o = vec4(col, 1.);
}`);
        const COUNTS = [8, 12, 10, 16, 6, 14];
        const petals = new Float32Array(32).fill(COUNTS[0]);
        let choice = 0;
        let last = -1;
        let nextChange = 24;
        let spin = 0;
        return {
            programs: [lotus], scale: 1,
            look: { bloom: 0.5, threshold: 0.8, exposure: 1.08, fringe: 0.7, vignette: 0.35 },
            render(target, frame) {
                if (frame.beats >= nextChange || nextChange - frame.beats > 24) {
                    if (frame.beats >= nextChange) choice = (choice + 1) % COUNTS.length;
                    nextChange = frame.beats + 24;
                }
                // A new petal count grows out of the centre with the next layer.
                const id = Math.floor((((frame.rows - 1 + frame.rowPhase) % 256) + 256) % 256 / 8);
                if (id !== last) { petals[id] = COUNTS[choice]; last = id; }
                spin += frame.dt * (0.05 + frame.mid * 0.22 + frame.kick * 0.10) * (choice % 2 ? -1 : 1);
                kit.pass(lotus, target, { uPetals: petals, uSpin: spin });
            }
        };
    });

    GL.scene('cover', kit => {
        const gl = kit.gl;
        const SIZE = 512;
        const relief = kit.program('cover relief', kit.HEADER + `
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNormal;
uniform mat4 uViewProj; uniform sampler2D uOld; uniform sampler2D uNew; uniform float uMorph; uniform float uGrid; uniform float uFlip;
out vec3 vWorld; out vec3 vNormal; out vec2 vUv; out float vHigh; out float vMix; out vec2 vLocal; flat out vec2 vCell;
vec3 art(sampler2D t, vec2 uv) { vec3 c = textureLod(t, uv, 2.).rgb; return c * c; }
void main() {
    float id = float(gl_InstanceID);
    vec2 cell = vec2(mod(id, uGrid), floor(id / uGrid));
    vec2 uv = (cell + .5) / uGrid;
    vec2 at = uv * 2. - 1.;
    float d = length(at), h1 = hash1(cell + .7), h2 = hash1(cell + 31.3), h3 = hash1(cell + 77.7);
    // A new record: the picture bursts, turns and lands as the next one.
    float delay = d * .22 + h1 * .16;
    float m = sat((uMorph * 1.10 - delay) / .62);
    float fly = sin(m * PI);
    vMix = smoothstep(.42, .58, m);
    vec3 c = mix(art(uOld, uv), art(uNew, uv), vMix);
    float light = sqrt(lum(c));
    float a = abs(atan(at.x, at.y)) / PI;
    // Sound runs from the middle to the frame.
    float level = hist(.02 + a * .66, d * 34.);
    float beat = kickHist(d * 26.);
    float high = (.015 + light * .10 + level * level * .62 * (.30 + light) + beat * .10) * uMix.x + .02;
    float px = 2. / uGrid;
    vec3 p = vec3((aPos.x) * px * .94, (aPos.z) * px * .94, aPos.y * (high + .10) - .10);
    float spin = fly * (h2 - .5) * 9.;
    p.xz = rot(spin) * p.xz;
    p.yz = rot(spin * .7) * p.yz;
    vec3 n = vec3(aNormal.x, aNormal.z, aNormal.y);
    n.xz = rot(spin) * n.xz;
    n.yz = rot(spin * .7) * n.yz;
    vec3 burst = vec3(at * (.35 + h2 * 1.1), (h3 - .35) * 2.6 + .5) * fly;
    burst.xy = rot(fly * (.5 + h1 * .8)) * burst.xy;
    vWorld = vec3(at, 0.) + p + burst;
    vNormal = n;
    vUv = uv + aPos.xz / uGrid;
    vHigh = (aPos.y) * high;
    vLocal = aPos.xz + .5;
    vCell = vec2(level, beat);
    if (uFlip < 0.) { vWorld.y = -2.36 - vWorld.y; vNormal.y = -vNormal.y; }
    gl_Position = uViewProj * vec4(vWorld, 1.);
}`, kit.HEADER + `
in vec3 vWorld; in vec3 vNormal; in vec2 vUv; in float vHigh; in float vMix; in vec2 vLocal; flat in vec2 vCell; out vec4 o;
uniform sampler2D uOld; uniform sampler2D uNew; uniform vec3 uEye; uniform float uFlip;
void main() {
    vec3 a = textureGrad(uOld, vUv, dFdx(vUv), dFdy(vUv)).rgb, b = textureGrad(uNew, vUv, dFdx(vUv), dFdy(vUv)).rgb;
    vec3 c = mix(a, b, vMix); c = c * c * (c * .3 + .7);
    vec3 n = normalize(vNormal), v = normalize(uEye - vWorld);
    vec3 l1 = normalize(vec3(-1.6 + sin(uTime.x * .35) * 1.2, 1.9, 2.0) - vWorld);
    vec3 l2 = normalize(vec3(2.4, -.4 + cos(uTime.x * .27), 1.2) - vWorld);
    float front = sat(n.z);
    float edge = min(min(vLocal.x, 1. - vLocal.x), min(vLocal.y, 1. - vLocal.y));
    float bevel = smoothstep(.10, .0, edge) * front;
    float d1 = sat(dot(n, l1)), s1 = pow(sat(dot(n, normalize(l1 + v))), 60.);
    vec3 col = c * (.28 + d1 * .95);
    col += c * pal(.42) * sat(dot(n, l2)) * 1.1;
    col += (c * .6 + .4) * s1 * .30;
    // Raised blocks glow in their own colour.
    float power = vCell.x * vCell.x;
    col += c * front * (power * 1.9 + vCell.y * .55) * uMix.x;
    col += mix(c, pal(.10), .5) * bevel * (.03 + power * 1.5) * uMix.x;
    col *= mix(.35, 1., sat(front + smoothstep(-.02, .16, vHigh)));
    if (uFlip < 0.) col *= .22 * smoothstep(-2.55, -1.18, vWorld.y);
    o = vec4(col, 1.);
}`);
        const room = kit.program('cover room', null, kit.HEADER + `
out vec4 o; uniform sampler2D uOld; uniform sampler2D uNew; uniform float uMorph;
vec3 soft(vec2 uv) {
    vec3 s = vec3(0.);
    uv = clamp(uv, .08, .92);
    for (int i = 0; i < 6; i++) {
        vec2 d = vec2(cos(float(i) * 1.047), sin(float(i) * 1.047)) * .13;
        s += mix(textureLod(uOld, uv + d, 6.).rgb, textureLod(uNew, uv + d, 6.).rgb, smoothstep(.2, .8, uMorph));
    }
    s /= 6.; return s * s;
}
void main() {
    vec2 uv = (gl_FragCoord.xy - .5 * uRes.xy) / uRes.y;
    float r = length(uv);
    vec3 col = soft(uv * .55 + .5) * (.16 + uBand.w * .34) * exp(-r * r * .75);
    // Rays from behind the picture carry the spectrum.
    float a = abs(atan(uv.x, uv.y)) / PI;
    float s = slow(.03 + a * .8);
    float ray = noise2(vec2(a * 60., uTime.x * .25)) * .6 + noise2(vec2(a * 17. + 5., -uTime.x * .18)) * .4;
    col += pal(.08 + a * .5) * pow(ray, 2.2) * s * s * 1.5 * exp(-r * 1.7) * uMix.x;
    float floorY = -.40;
    col *= mix(.55, 1., smoothstep(floorY - .06, floorY + .20, uv.y));
    o = vec4(col, 1.);
}`);
        let box = null;
        let current = null;
        let previous = null;
        let morph = 1;

        // Mip levels feed the block heights and the blurred room light.
        function upload(source) {
            const picture = document.createElement('canvas');
            picture.width = picture.height = SIZE;
            const ctx = picture.getContext('2d');
            const w = source && (source.videoWidth || source.naturalWidth || source.width);
            const h = source && (source.videoHeight || source.naturalHeight || source.height);
            if (w && h) {
                const side = Math.min(w, h);
                ctx.imageSmoothingQuality = 'high';
                ctx.drawImage(source, (w - side) / 2, (h - side) / 2, side, side, 0, 0, SIZE, SIZE);
            } else {
                const fill = ctx.createRadialGradient(SIZE * 0.35, SIZE * 0.3, 20, SIZE * 0.5, SIZE * 0.5, SIZE * 0.75);
                fill.addColorStop(0, '#8fa7ff'); fill.addColorStop(0.5, '#4a2c8f'); fill.addColorStop(1, '#0b1030');
                ctx.fillStyle = fill;
                ctx.fillRect(0, 0, SIZE, SIZE);
            }
            const tex = gl.createTexture();
            gl.activeTexture(gl.TEXTURE9);
            gl.bindTexture(gl.TEXTURE_2D, tex);
            gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, SIZE, SIZE, 0, gl.RGBA, gl.UNSIGNED_BYTE, picture);
            gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
            gl.generateMipmap(gl.TEXTURE_2D);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
            return tex;
        }

        return {
            programs: [relief, room], scale: 1,
            look: { bloom: 0.42, threshold: 0.95, exposure: 1.06, fringe: 0.4, vignette: 0.5 },
            cover(source) {
                const next = upload(source);
                if (previous) gl.deleteTexture(previous);
                previous = current;
                current = next;
                morph = previous ? 0 : 1;
            },
            render(target, frame, view) {
                if (!box) box = cubeMesh(kit);
                if (!current) current = upload(null);
                morph = Math.min(1, morph + frame.dt / 2.1);
                const grid = view.detail > 0.7 ? 128 : view.detail > 0.4 ? 96 : 64;
                const yaw = Math.sin(frame.time * 0.21) * 0.40 + view.orbitX * 1.5;
                const el = 0.10 + 0.10 * Math.sin(frame.time * 0.17) + view.orbitY * 0.8;
                const dist = 4.35 - view.zoom * 1.7 - frame.kick * 0.06 * view.intensity;
                const eye = [Math.sin(yaw) * Math.cos(el) * dist, Math.sin(el) * dist, Math.cos(yaw) * Math.cos(el) * dist];
                const look = kit.math.lookAt(eye, [0, -0.10, 0.1], Math.sin(frame.time * 0.13) * 0.02);
                const uniforms = {
                    uViewProj: kit.math.multiply(kit.math.perspective(2 * Math.atan(0.5 / 1.52), view.width / view.height, 0.1, 40), look),
                    uEye: eye, uOld: previous || current, uNew: current, uMorph: morph, uGrid: grid, uFlip: 1
                };
                kit.geometry(target, surface => {
                    gl.disable(gl.DEPTH_TEST);
                    kit.pass(room, surface, uniforms);
                    gl.enable(gl.DEPTH_TEST);
                    kit.use(relief, Object.assign({}, uniforms, { uFlip: -1 }));
                    box.draw(grid * grid);
                    gl.clear(gl.DEPTH_BUFFER_BIT);
                    kit.use(relief, uniforms);
                    box.draw(grid * grid);
                });
            },
            dispose() {
                if (box) box.free();
                [current, previous].forEach(tex => { if (tex) gl.deleteTexture(tex); });
                box = current = previous = null;
                morph = 1;
            }
        };
    });
})();
