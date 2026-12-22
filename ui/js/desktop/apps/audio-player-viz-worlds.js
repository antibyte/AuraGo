(function () {
    'use strict';

    // Landscape scenes of the music visualizer.
    //   horizon - a flight over terrain that is the last seconds of music
    //   aurora  - northern lights over a mirror lake
    //   tunnel  - a city of spectrum blocks wrapped around the camera

    const GL = window.AudioPlayerGL;

    GL.scene('horizon', kit => {
        const gl = kit.gl;
        const SKY = `
vec3 dusk(vec3 rd) {
    float y = rd.y;
    vec3 low = pal(.38) * .26 + pal(.58) * .10, high = pal(.15) * .040 + vec3(.004, .005, .012);
    vec3 col = mix(low * (.50 + uBand.w * .5), high, smoothstep(-.02, .42, y));
    col += pal(.55) * .20 * exp(-max(y, 0.) * 13.);
    // The sun breathes with the bass and is cut into rising bands.
    vec3 at = normalize(vec3(0., .150, 1.));
    float size = .150 + uBand.x * .024 * uMix.x + KICK * .008;
    float d = length((rd - at * dot(rd, at)).xy);
    float disc = smoothstep(size, size - .0035, d);
    float h = (y - at.y) / size;
    float cut = smoothstep(.42, .50, abs(fract((h + uTime.x * .035) * 5.5) - .5) + (h + .72) * .34);
    vec3 sun = mix(pal(.42) * .95, mix(pal(.62), vec3(1., .90, .70), .35) * 1.35, smoothstep(-.9, .9, h));
    col = mix(col, sun * (.75 + uBand.w * .6), disc * cut);
    col += pal(.50) * exp(-max(d - size, 0.) * 7.5) * (.14 + uBand.x * .26) * uMix.x;
    // Long clouds catch the light from below.
    if (y > 0.) {
        vec2 c = rd.xz / (y + .10);
        float n = fbm2(vec2(c.x * .9 + uTime.x * .012, c.y * 2.6) + 4.);
        float veil = smoothstep(.50, .86, n) * smoothstep(.0, .12, y) * smoothstep(.75, .18, y);
        col = mix(col, pal(.45) * .55 + pal(.62) * .5 * exp(-d * 3.), veil * .55);
        col += stars(rd, .8) * smoothstep(.10, .5, y) * (1. - veil);
    }
    return col;
}
`;
        const sky = kit.program('horizon sky', null, kit.HEADER + SKY + `
out vec4 o; uniform vec3 uDir[3];
void main() {
    vec2 uv = (gl_FragCoord.xy - .5 * uRes.xy) / uRes.y;
    vec3 rd = normalize(uDir[0] * 1.35 + uDir[1] * uv.x + uDir[2] * uv.y);
    if (rd.y < 0.) rd.y = -rd.y * .35;
    o = vec4(dusk(rd), 1.);
}`);
        const land = kit.program('horizon land', kit.HEADER + `
layout(location = 0) in vec2 aPos;
uniform mat4 uViewProj; uniform float uDrift;
out vec3 vWorld; out float vLevel; out vec3 vNormal; out vec2 vGrid;
const float DEPTH = 46.;
float rise(vec2 p) {
    float side = abs(p.x), valley = smoothstep(1.35, 5.2, side);
    float x = sat((side - 1.2) / 15.);
    float age = p.y * 4.9;
    float s = hist(.02 + x * .82, age);
    // Rows are fixed to the ground: the terrain scrolls with the music.
    float rough = noise2(vec2(p.x * .55, p.y * .55 + uDrift)) * 1.15 + noise2(vec2(p.x * 1.6, p.y * 1.6 + uDrift * 2.909)) * .35;
    return valley * (s * s * 6.6 * uMix.x + s * .8 + rough * (.55 + x * 2.3));
}
void main() {
    vec2 p = vec2(aPos.x * 17., pow(aPos.y, 1.45) * DEPTH);
    float e = .11 + aPos.y * .22;
    float h = rise(p), hx = rise(p + vec2(e, 0.)), hz = rise(p + vec2(0., e));
    vNormal = normalize(vec3(h - hx, e, h - hz));
    vLevel = h;
    vWorld = vec3(p.x, h, p.y);
    vGrid = vec2(p.x, p.y + uDrift);
    gl_Position = uViewProj * vec4(vWorld, 1.);
}`, kit.HEADER + SKY + `
in vec3 vWorld; in float vLevel; in vec3 vNormal; in vec2 vGrid; out vec4 o;
uniform vec3 uEye;
float line(float v, float w) { float f = fwidth(v); float d = abs(fract(v - .5) - .5) / max(f, 1e-4); return smoothstep(w, w - 1., d) * smoothstep(1., .25, f); }
void main() {
    vec3 n = normalize(vNormal), v = normalize(uEye - vWorld);
    vec3 sunDir = normalize(vec3(0., .16, 1.));
    float dist = length(uEye - vWorld), side = abs(vWorld.x);
    float water = smoothstep(1.75, 1.15, side + noise2(vGrid * .9) * .5);
    vec3 rock = vec3(.010, .011, .018) + pal(.55) * .016;
    float back = sat(dot(n, sunDir));
    vec3 col = rock + pal(.48) * back * .26 + pal(.15) * .03 * sat(n.y);
    float rim = pow(1. - sat(dot(n, v)), 3.);
    col += pal(.45) * rim * .24;
    // Height lines glow where the music was loud.
    float heat = sat(vLevel / 5.2);
    vec3 glow = mix(pal(.05 + heat * .55), vec3(1.), heat * heat * .35);
    float rings = line(vLevel * 2.6, 1.7);
    float mesh = line(vGrid.y * 2.5, 1.5);
    col += glow * rings * (.015 + heat * heat * 1.1) * uMix.x;
    col += glow * mesh * (.05 + heat * 1.5 + heat * heat * 3. + kickHist(vWorld.z * 3.2) * .5) * uMix.x * exp(-dist * .012);
    // The valley floor is still water.
    if (water > 0.) {
        float t = uTime.x;
        vec2 q = vGrid * vec2(5.5, 2.2);
        float calm = .34 / (1. + dist * .22);
        vec3 wn = normalize(vec3((noise2(q + t * .9) + noise2(q * 2.7 - t) * .6 - .8) * .16 * calm, 1., (noise2(q * 1.3 - t * .8 + 7.) + noise2(q * 3.1 + t * 1.2) * .6 - .8) * (.30 + uBand.x * .55) * calm));
        vec3 r = reflect(-v, wn);
        r.y = abs(r.y);
        float f = .12 + .88 * pow(1. - sat(dot(wn, v)), 4.);
        vec3 lake = dusk(r) * f + pal(.12) * kickHist(vWorld.z * 3.2) * .16 * uMix.x;
        col = mix(col, lake, water);
    }
    float fog = 1. - exp(-pow(dist * .030, 2.));
    vec3 haze = pal(.38) * .40 + pal(.55) * .24 * exp(-abs(vWorld.x) * .12);
    o = vec4(mix(col, haze * (.50 + uBand.w * .5), fog), 1.);
}`);
        let mesh = null;
        let columns = 0;
        let drift = 0;
        function build(detail) {
            const wanted = detail > 0.7 ? 300 : detail > 0.4 ? 220 : 140;
            if (wanted === columns) return;
            if (mesh) mesh.free();
            columns = wanted;
            const rows = Math.round(wanted * 0.9);
            const positions = new Float32Array((columns + 1) * (rows + 1) * 2);
            const indices = new Uint32Array(columns * rows * 6);
            let at = 0;
            for (let z = 0; z <= rows; z++) for (let x = 0; x <= columns; x++) {
                positions[at++] = x / columns * 2 - 1;
                positions[at++] = z / rows;
            }
            at = 0;
            for (let z = 0; z < rows; z++) for (let x = 0; x < columns; x++) {
                const i = z * (columns + 1) + x;
                indices.set([i, i + columns + 1, i + 1, i + 1, i + columns + 1, i + columns + 2], at);
                at += 6;
            }
            mesh = kit.mesh([{ data: positions, size: 2 }], indices);
        }
        return {
            programs: [sky, land], scale: 0.92,
            look: { bloom: 0.62, threshold: 0.9, exposure: 1.02, fringe: 0.6, vignette: 0.5 },
            render(target, frame, view) {
                build(view.detail);
                // The spectrogram moves 60 rows a second; the ground keeps step.
                drift = (drift + frame.dt * 60 / 4.9) % 2816;
                const sway = Math.sin(frame.time * 0.17);
                const eye = [sway * 0.55 + view.orbitX * 2.2, 1.75 + 0.25 * Math.sin(frame.time * 0.23) + Math.max(-0.6, view.orbitY) * 1.9 - view.zoom * 0.5, -1.7 + view.zoom * 3];
                const look = kit.math.lookAt(eye, [sway * 0.2 + view.orbitX * 5, 1.72 + view.orbitY * 0.8, 8], -sway * 0.035);
                const uniforms = {
                    uViewProj: kit.math.multiply(kit.math.perspective(2 * Math.atan(0.5 / 1.35), view.width / view.height, 0.1, 120), look),
                    uEye: eye, uDrift: drift,
                    uDir: new Float32Array([-look[2], -look[6], -look[10], look[0], look[4], look[8], look[1], look[5], look[9]])
                };
                // The world looks down +z, so mirror x once to keep left on the left.
                kit.geometry(target, surface => {
                    gl.disable(gl.DEPTH_TEST);
                    kit.pass(sky, surface, uniforms);
                    gl.enable(gl.DEPTH_TEST);
                    kit.use(land, uniforms);
                    mesh.draw();
                });
            },
            dispose() { if (mesh) mesh.free(); mesh = null; columns = 0; }
        };
    });

    GL.scene('aurora', kit => {
        const program = kit.program('aurora', null, kit.HEADER + `
out vec4 o;
float ridge(float n) { return 1. - abs(n * 2. - 1.); }

// Folded sheets of light: thin where two noise fields cross.
float curtain(vec2 p, float t) {
    vec2 q = p + vec2(noise2(p * .55 + t * .10), noise2(p * .55 + 17. - t * .08)) * 1.9;
    float a = ridge(noise2(q * .62 + vec2(t * .05, 0.)));
    float b = ridge(noise2(q * 1.25 + vec2(-t * .07, 9.)));
    return pow(a, 26.) + pow(a * .45 + b * .55, 22.) * .8;
}

vec3 lights(vec3 rd, float dither) {
    if (rd.y < .02) return vec3(0.);
    vec3 sum = vec3(0.);
    float t = uTime.x * .55 + uTime.z * .9;
    int steps = int(mix(22., 52., uRes.w));
    float az = atan(rd.x, rd.z) / PI;
    for (int i = 0; i < 52; i++) {
        if (i >= steps) break;
        float f = (float(i) + dither) / float(steps);
        float h = 1. + f * f * 2.6;
        vec2 p = rd.xz / (rd.y + .10) * h * .95;
        float side = abs(p.x) * .115;
        // Each part of the sky listens to its own band; height shows the level.
        float level = slow(.03 + sat(side) * .8) * .55 + spec(.03 + sat(side) * .8) * .75;
        float sheet = curtain(p + vec2(0., t * .16), t);
        float reach = .16 + level * .62 * uMix.x;
        float fall = exp(-f / reach * 1.9) * smoothstep(0., .05, f);
        // Fine rays run along the field lines.
        float rays = .62 + .38 * noise2(vec2(p.x * 7. + p.y * 3.5, t * 1.4));
        vec3 hue = mix(mix(pal(.90), pal(.02), .25) * 1.2, pal(.22), smoothstep(.03, .34, f));
        hue = mix(hue, pal(.42), smoothstep(.30, .85, f));
        sum += hue * sheet * fall * rays * (.28 + uMix.y * .75 + level * level * 3.2 * uMix.x + uHit.x * .16);
    }
    return sum / float(steps) * 10.5 * smoothstep(.02, .20, rd.y);
}

float range(float x, float seed, float rough) {
    return noise2(vec2(x * 1.9 + seed, seed)) * .55 + noise2(vec2(x * 4.7 + seed * 2., 3.)) * .27 + noise2(vec2(x * 11.3 + seed, 7.)) * .12 * rough + noise2(vec2(x * 27. + seed, 11.)) * .05 * rough;
}

vec3 world(vec3 rd, float dither) {
    vec3 light = lights(rd, dither);
    vec3 night = mix(pal(.55) * .045 + vec3(.004, .007, .014), vec3(.0015, .002, .006), smoothstep(0., .6, rd.y));
    vec3 col = night + pal(.02) * .05 * exp(-rd.y * 7.) * (1. + uBand.w * 2.) + stars(rd, .42) * smoothstep(.02, .25, rd.y) * exp(-lum(light) * 5.);
    col += light;
    float az = atan(rd.x, rd.z);
    vec3 glow = pal(.95) * .045 + pal(.05) * .10 * uBand.w;
    for (int i = 0; i < 3; i++) {
        float k = float(i);
        float top = range(az * (1.6 + k * .5), 3. + k * 13., 1.) * (.165 - k * .042) + .010 - k * .010;
        float inside = smoothstep(.0028, -.0028, rd.y - top);
        float snow = smoothstep(.055, .0, top - rd.y) * smoothstep(.35, .85, fbm2(vec2(az * 70. + rd.y * 40., rd.y * 120.) + k * 7.));
        vec3 rock = mix(vec3(.010, .015, .026), vec3(.0025, .0035, .007), k * .5) + glow * (.55 - k * .22) * (.25 + snow * 1.1) + (light * .02 + glow * .5) * smoothstep(.010, .0, abs(rd.y - top));
        col = mix(col, rock, inside);
    }
    return col;
}

void main() {
    vec2 uv = (gl_FragCoord.xy - .5 * uRes.xy) / uRes.y;
    float yaw = sin(uTime.x * .035) * .30 + uPtr.x * 1.5, pitch = .235 + uPtr.y * .4;
    vec3 rd = normalize(vec3(uv.x, uv.y, 1.18 + uPtr.w * .6));
    rd.yz = rot(pitch) * rd.yz;
    rd.xz = rot(yaw) * rd.xz;
    float dither = hash1(gl_FragCoord.xy + fract(uTime.x) * 47.);
    vec3 col;
    if (rd.y > 0.) col = world(rd, dither);
    else {
        // Lake: a mirrored sky, torn by wind and by rings that kicks send out.
        float d = .16 / max(-rd.y, .004);
        vec2 p = rd.xz * d;
        float t = uTime.x;
        float near = exp(-d * .10);
        vec2 slope = vec2(noise2(p * vec2(9., 24.) + t * .9) - .5, noise2(p * vec2(9., 24.) + vec2(40., -t * 1.1)) - .5) * .070 * near;
        float rd2 = length(p - vec2(.0, 1.5));
        float ring = kickHist(rd2 * 17.);
        slope += normalize(p - vec2(0., 1.5) + 1e-4) * sin(rd2 * 34. - t * 9.) * ring * .085 * near * uMix.x;
        vec3 r = normalize(vec3(rd.x + slope.x, -rd.y + abs(slope.y) * .6 + .004, rd.z));
        float fres = .30 + .70 * pow(1. - sat(-rd.y), 6.);
        col = world(r, dither) * fres * vec3(.80, .90, 1.);
        col += vec3(.0015, .003, .006);
    }
    // A little ground fog where water meets rock.
    col += (pal(.95) * .05 + vec3(.004, .006, .010)) * exp(-abs(rd.y) * 42.) * (1. + uBand.w * 2.2);
    o = vec4(col, 1.);
}`);
        return {
            programs: [program], scale: 0.7,
            look: { bloom: 0.6, threshold: 0.55, exposure: 1.22, fringe: 0.4, vignette: 0.45 },
            render(target) { kit.pass(program, target); }
        };
    });

    GL.scene('tunnel', kit => {
        const program = kit.program('tunnel', null, kit.HEADER + `
out vec4 o; uniform float uTravel;
const float RADIUS = 2.05;
const float CELLS = 28.;
const float PITCH = .46;

vec2 path(float z) { return vec2(sin(z * .115) * 1.45 + sin(z * .043) * 1.7, cos(z * .093) * 1.05 + sin(z * .061 + 2.) * .9); }

// How far a block stands out of the wall: the ring at depth z shows the sound
// of the moment it entered, so music runs away from the listener.
float block(vec2 cell, float camera) {
    float around = abs(fract((cell.x + .5) / CELLS + .25) * 2. - 1.);
    float age = max(0., (cell.y * PITCH - camera) * 6.5 - 5.);
    float s = hist(.02 + around * .84, age);
    float r = hash1(cell + 3.3);
    return .035 + r * .16 + s * s * 1.02 * uMix.x * (.55 + r * .65);
}

float map(vec3 p, float camera, out vec3 info) {
    vec2 c = p.xy - path(p.z);
    float r = length(c), a = atan(c.y, c.x) + p.z * .055;
    float cx = a / TAU * CELLS, cz = p.z / PITCH;
    vec2 cell = vec2(floor(cx), floor(cz));
    vec2 f = vec2(cx, cz) - cell - .5;
    vec2 id = vec2(mod(cell.x, CELLS), cell.y);
    float h = block(id, camera);
    float wide = TAU * r / CELLS;
    vec3 q = vec3(f.x * wide, f.y * PITCH, r - RADIUS);
    vec3 b = vec3(max(wide * .5 - .034, .01), PITCH * .5 - .030, h);
    vec3 d = abs(q) - b;
    float shape = length(max(d, 0.)) + min(max(d.x, max(d.y, d.z)), 0.) - .012;
    // Stay clear of the neighbour cell, whose block may stand higher.
    float guard = min(wide * .5 - abs(q.x), PITCH * .5 - abs(q.y)) + .030;
    info = vec3(h, id.x, id.y);
    return min(min(shape, RADIUS + .02 - r), max(guard, r > RADIUS - 1.25 ? 0. : RADIUS - 1.25 - r + .05));
}

void main() {
    vec2 uv = (gl_FragCoord.xy - .5 * uRes.xy) / uRes.y;
    float cam = uTravel;
    vec3 ro = vec3(path(cam), cam);
    vec3 at = vec3(path(cam + 3.2), cam + 3.2);
    vec3 fw = normalize(at - ro);
    float roll = sin(uTime.x * .13) * .45 + uPtr.x * .9 + (path(cam + 4.).x - path(cam).x) * .10;
    vec3 rt = normalize(cross(vec3(sin(roll), cos(roll), 0.), fw)), up = cross(fw, rt);
    float lens = .92 + uPtr.w * .5 - KICK * .035;
    vec2 aim = uv + vec2(uPtr.x * .15, uPtr.y * .5);
    vec3 rd = normalize(fw * lens + rt * aim.x + up * aim.y);

    float t = .10 + hash1(gl_FragCoord.xy + fract(uTime.x) * 31.) * .08;
    vec3 col = vec3(0.), info = vec3(0.);
    float glow = 0.; vec3 lightSum = vec3(0.);
    int steps = int(mix(64., 128., uRes.w));
    bool hit = false;
    for (int i = 0; i < 128; i++) {
        if (i >= steps) break;
        vec3 p = ro + rd * t;
        float d = map(p, cam, info);
        if (d < .0022 * (1. + t * .5)) { hit = true; break; }
        // Light that sits in the gaps bleeds into the tube.
        float depth = p.z - cam;
        float k = kickHist(depth * 6.5);
        lightSum += pal(info.y / CELLS * .6 + p.z * .012) * (.0030 / (.02 + d * d * 6.)) * min(d, .3) * (.03 + info.x * .22 + k * .9) * uMix.x;
        t += d * .82;
        if (t > 34.) break;
    }
    if (hit) {
        vec3 p = ro + rd * t;
        vec2 e = vec2(.0035, 0.); vec3 ig;
        vec3 n = normalize(vec3(map(p + e.xyy, cam, ig) - map(p - e.xyy, cam, ig), map(p + e.yxy, cam, ig) - map(p - e.yxy, cam, ig), map(p + e.yyx, cam, ig) - map(p - e.yyx, cam, ig)));
        vec2 c = p.xy - path(p.z);
        float r = length(c), depth = p.z - cam;
        vec3 inward = vec3(-c / max(r, 1e-3), 0.);
        float a = atan(c.y, c.x) + p.z * .055;
        vec2 f = abs(fract(vec2(a / TAU * CELLS, p.z / PITCH)) - .5);
        float cap = smoothstep(.55, .92, dot(n, inward));
        float rimSoft = smoothstep(.10, .48, max(f.x, f.y));
        float h = info.x, seed = hash1(info.yz + 9.1);
        vec3 hue = pal(info.y / CELLS * .6 + p.z * .012);
                float rim = smoothstep(.36, .47, max(f.x, f.y));
        float power = sat((h - .22) * 1.25);
        // Travelling lamp ahead of the camera plus polished blocks.
        vec3 l = normalize(vec3(path(cam + 7.), cam + 7.) - p);
        float diff = sat(dot(n, l)), sp = pow(sat(dot(reflect(rd, n), l)), 36.);
        col = vec3(.010, .011, .018) + pal(.55) * .020 + hue * diff * .05 + (hue * .8 + .2) * sp * .09;
        col += hue * cap * (power * power * .95 + .02) * (.18 + rimSoft * rimSoft) + mix(hue, vec3(1.), .3) * cap * step(.955, seed) * (.25 + power * 2.6) * (1. - rim * .7);
        col += hue * cap * rim * (.10 + power * power * 4.2 + kickHist(depth * 6.5) * 1.3) * uMix.x;
        float fres = pow(1. - sat(-dot(rd, n)), 4.);
        col += pal(.42) * fres * .30;
        float wall = smoothstep(RADIUS - .10, RADIUS, r);
        col = mix(col, hue * (.05 + kickHist(depth * 6.5) * 1.1 * uMix.x), wall * .8);
    }
    col += lightSum;
    // The far end is where the music is heading.
    float fog = 1. - exp(-pow(t * .060, 2.2));
    vec3 far = pal(.12 + uTime.x * .013) * (.14 + uBand.w * .60) + vec3(.75) * KICK * .20;
    col = mix(col, far * uMix.x, fog);
    o = vec4(col, 1.);
}`);
        let travel = 0;
        return {
            programs: [program], scale: 0.72,
            look: { bloom: 0.66, threshold: 0.85, exposure: 1, fringe: 1.2, vignette: 0.55 },
            render(target, frame) {
                travel = (travel + frame.dt * (2.1 + frame.energy * 4.2 + frame.kick * 1.4)) % 100000;
                kit.pass(program, target, { uTravel: travel });
            }
        };
    });
})();
