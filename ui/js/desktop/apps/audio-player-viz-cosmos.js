(function () {
    'use strict';

    // Cosmic scenes of the music visualizer.
    //   singularity - light paths bent around a black hole; the accretion disc
    //                 carries the spectrum outward as rings
    //   nebula      - a quarter million GPU particles that keep regrouping

    const GL = window.AudioPlayerGL;

    GL.scene('singularity', kit => {
        const program = kit.program('singularity', null, kit.HEADER + `
out vec4 o;

// Gas on Kepler orbits. Two phases fade into each other, so the inner disc
// never winds up into noise.
float gas(vec2 p, float r, float t) {
    float speed = 3.4 / pow(r, 1.5);
    float sum = 0.;
    for (int k = 0; k < 2; k++) {
        float life = fract(t * .09 + float(k) * .5);
        float a = speed * (life - .5) * 11.;
        vec2 q = rot(a) * p;
        float ang = atan(q.y, q.x);
        vec3 s = vec3(cos(ang) * 2.1, sin(ang) * 2.1, r * 2.6 + float(k) * 17.);
        float n = noise3(s * 1.3) * .55 + noise3(s * vec3(2.6, 2.6, 3.4) + 4.) * .3 + noise3(s * vec3(5., 5., 7.) + 9.) * .2;
        sum += n * (1. - abs(life * 2. - 1.));
    }
    return sum;
}

vec4 disc(vec3 c, vec3 v, float r) {
    float x = (r - 2.4) / 7.6;
    float edge = smoothstep(0., .07, x) * smoothstep(1., .52, x);
    float n = gas(c.xz, r, uTime.x + uTime.z * .35);
    // Sound leaves the hole as rings: bass at the rim, treble far out, older = further.
    float s = hist(pow(x, .8) * .86, x * 34.);
    float ring = hist(.05 + x * .25, x * 46.);
    float dens = smoothstep(.34, .98, n + s * .26);
    float power = (.35 + 2.7 * s * s + 1.1 * ring * ring) * uMix.x + .30;
    vec3 hot = mix(vec3(1., .93, .84), pal(.02) * 1.5, .32);
    vec3 col = mix(hot * 2.4, pal(.06) * 1.7, smoothstep(0., .24, x));
    col = mix(col, pal(.30) * 1.25, smoothstep(.20, .60, x));
    col = mix(col, pal(.52) * .85, smoothstep(.55, 1., x));
    // Doppler beaming: the side that turns toward the camera burns brighter.
    vec3 orbit = normalize(vec3(-c.z, 0., c.x));
    float beta = .60 / sqrt(r * .55);
    float shift = 1. / (1. + beta * dot(orbit, normalize(v)));
    float beam = pow(clamp(shift, .3, 2.6), 3.);
    vec3 e = col * dens * dens * power * beam * edge * (1.45 / (.55 + x * 2.2));
    e *= 1. + kickHist(x * 40.) * 1.1 * uMix.x;
    return vec4(e, sat(dens * edge * .92));
}

vec3 sky(vec3 rd) {
    vec3 col = stars(rd, 1.);
    float band = exp(-pow(dot(rd, normalize(vec3(.35, .85, .25))) * 2.4, 2.));
    float cloud = fbm3(rd * 2.6 + 3.);
    float dust = fbm3(rd * 5.2 + 11.);
    col += pal(.45 + cloud * .4) * band * pow(cloud, 2.2) * .95 * (.6 + uBand.y * .8);
    col += pal(.75) * pow(dust, 4.) * .30;
    return col;
}

void main() {
    vec2 uv = (gl_FragCoord.xy - .5 * uRes.xy) / uRes.y;
    float az = uTime.x * .045 + uPtr.x * 2.2;
    float el = .19 + .07 * sin(uTime.x * .061) + uPtr.y * .9;
    float dist = 19.5 - KICK * .6 - uPtr.w * 7.;
    vec3 ro = dist * vec3(cos(el) * sin(az), sin(el), cos(el) * cos(az));
    vec3 fw = normalize(-ro), rt = normalize(cross(fw, vec3(sin(.24), cos(.24), 0.))), up = cross(rt, fw);
    vec3 rd = normalize(fw * 1.62 + rt * uv.x + up * uv.y);

    vec3 pos = ro, vel = rd;
    vec3 h = cross(pos, vel);
    float h2 = dot(h, h);
    vec3 col = vec3(0.);
    float through = 1.;
    bool fell = false;
    int steps = int(mix(80., 150., uRes.w));
    float jitter = hash1(gl_FragCoord.xy + fract(uTime.x) * 61.);
    pos += vel * max(0., dist - 12.5);
    for (int i = 0; i < 150; i++) {
        if (i >= steps) break;
        float r2 = dot(pos, pos), r = sqrt(r2);
        if (r < 1.02) { fell = true; break; }
        if (r > 16. && dot(pos, vel) > 0.) break;
        float dt = clamp((r - .85) * .13, .035, .85) * (i == 0 ? jitter : 1.);
        vel += -1.5 * h2 * pos / (r2 * r2 * r) * dt;
        vec3 next = pos + vel * dt;
        if (pos.y * next.y < 0.) {
            vec3 c = mix(pos, next, pos.y / (pos.y - next.y));
            float rc = length(c.xz);
            if (rc > 2.4 && rc < 10.) {
                vec4 d = disc(c, vel, rc);
                col += through * d.rgb;
                through *= 1. - d.a;
            }
        }
        // Haze above the disc, and jets that every kick feeds.
        float flat2 = exp(-abs(pos.y) * 2.6) * smoothstep(9.5, 3., r) * smoothstep(1.4, 2.8, r);
        col += through * pal(.12) * flat2 * dt * (.018 + uBand.x * .055 * uMix.x);
        float axis = length(pos.xz), reach = abs(pos.y);
        float cone = axis / (.16 + reach * .085);
        float feed = kickHist(reach * 4.2) * uMix.x + .10 * uBand.x;
        float jet = exp(-cone * cone * 1.8) * smoothstep(1., 2., reach) * exp(-reach * .16);
        col += through * mix(pal(.68), vec3(1.), exp(-cone * cone * 7.) * .6) * jet * feed * dt * (.55 + noise3(vec3(pos.xz * 3., reach * 1.6 - uTime.x * 6.)) * .9);
        pos = next;
        if (through < .02) break;
    }
    if (!fell) col += through * sky(normalize(vel));
    o = vec4(col, 1.);
}`);
        return {
            programs: [program], scale: 0.74,
            look: { bloom: 0.62, threshold: 0.85, exposure: 0.92, fringe: 0.9, vignette: 0.55 },
            render(target) { kit.pass(program, target); }
        };
    });

    GL.scene('nebula', kit => {
        const gl = kit.gl;
        const SHAPES = 6;
        const COMMON = kit.HEADER + `
uniform sampler2D uPos; uniform sampler2D uVel;
uniform float uSide;
`;
        const simulate = kit.program('particle motion', null, COMMON + `
layout(location = 0) out vec4 oPos;
layout(location = 1) out vec4 oVel;
uniform vec3 uMorph; // from, to, blend
uniform float uBlast;

vec3 shape(int kind, vec4 h, float id) {
    float a = h.x * TAU, t = uTime.x;
    if (kind == 0) { // spiral galaxy
        float r = min(6.6, -log(1. - h.y * .985) * 1.55) + .06;
        float arm = floor(h.x * 4.) * TAU / 4.;
        float loose = step(.66, h.w);                   // a third of the stars fill the disc
        float bell = (h.z + fract(h.x * 57.) + fract(h.y * 91.) - 1.5) * 1.25;
        float w = arm + log(r + .35) * 2.6 + bell * mix(.62 / (.55 + r * .30), 3.2, loose) + t * .10;
        float lift = (fract(h.w * 37.) - .5) * (1.35 * exp(-r * 1.25) + .12);
        return vec3(cos(w) * r, lift + spec(r / 5.6) * .7 * (h.w - .3), sin(w) * r);
    }
    if (kind == 1) { // breathing sphere
        float z = h.y * 2. - 1., s = sqrt(1. - z * z);
        vec3 d = vec3(cos(a) * s, z, sin(a) * s);
        float bump = spec(abs(z) * .85 + .03) * 1.5 * uMix.x;
        return d * (2.35 + bump + (h.z - .5) * .12 + noise3(d * 3. + t * .3) * .4);
    }
    if (kind == 2) { // torus knot
        float u = h.x * TAU, p = 2., q = 3.;
        vec3 c = vec3(cos(p * u) * (2.3 + cos(q * u)), sin(q * u) * 1.25, sin(p * u) * (2.3 + cos(q * u)));
        float v = h.y * TAU, tube = (.30 + spec(fract(h.x * 3.)) * .75 * uMix.x) * sqrt(h.z);
        return c + vec3(cos(v) * tube, sin(v) * tube, cos(v + u * 5.) * tube);
    }
    if (kind == 3) { // spectrum sea
        vec2 g = vec2(h.x * 2. - 1., h.y) ;
        float y = hist(abs(g.x) * .9, g.y * 150.) * 2.6 * uMix.x;
        return vec3(g.x * 5.6, y - 1.35 + (h.z - .5) * .05, g.y * 9. - 5.2);
    }
    if (kind == 4) { // double helix
        float y = h.y * 9. - 4.5, strand = floor(h.x * 2.) * PI;
        float w = y * 1.05 + strand + t * .35;
        float rung = step(.80, h.z);
        float r = mix(1.45 + spec(h.y) * .9 * uMix.x, (h.w * 2. - 1.) * 1.45, rung);
        if (rung > .5) w = floor(y * 3.) / 3. * 1.05 + t * .35;
        vec3 j = (vec3(h.w, h.z * 7.3 - 5.8, fract(h.x * 91.)) - .5) * .16 * (1. - rung);
        return vec3(cos(w) * r, (rung > .5 ? floor(y * 3.) / 3. : y), sin(w) * r).yxz * vec3(1., 1., 1.) + j;
    }
    // vortex funnel
    float y = h.y, r = .25 + pow(y, 1.9) * 4.4;
    float w = a + (1. - y) * 9. + t * (1.6 - y);
    return vec3(cos(w) * r, y * 4.6 - 2.5 + spec(y) * .6, sin(w) * r) + (h.zwx - .5) * .22;
}

vec3 curl(vec3 p) {
    const float e = .16;
    float a = noise3(p + vec3(0., e, 0.)) - noise3(p - vec3(0., e, 0.));
    float b = noise3(p + vec3(0., 0., e) + 31.) - noise3(p - vec3(0., 0., e) + 31.);
    float c = noise3(p + vec3(e, 0., 0.) + 67.) - noise3(p - vec3(e, 0., 0.) + 67.);
    float d = noise3(p + vec3(0., 0., e)) - noise3(p - vec3(0., 0., e));
    float f = noise3(p + vec3(e, 0., 0.) + 31.) - noise3(p - vec3(e, 0., 0.) + 31.);
    float g = noise3(p + vec3(0., e, 0.) + 67.) - noise3(p - vec3(0., e, 0.) + 67.);
    return vec3(g - b, d - c, f - a) / (2. * e);
}

void main() {
    ivec2 at = ivec2(gl_FragCoord.xy);
    vec4 pos = texelFetch(uPos, at, 0), vel = texelFetch(uVel, at, 0);
    vec2 cell = gl_FragCoord.xy;
    vec4 h = vec4(hash2(cell * .731 + 3.1), hash2(cell * 1.37 + 71.3));
    float id = h.x;
    float lag = sat(uMorph.z * 1.7 - h.w * .7);
    vec3 goal = mix(shape(int(uMorph.x), h, id), shape(int(uMorph.y), h, id), smoothstep(0., 1., lag));
    float dt = min(uTime.y, .034);
    vec3 pull = goal - pos.xyz;
    float moving = 1. - abs(uMorph.z * 2. - 1.);
    vec3 acc = pull * mix(15., 5.5, moving);
    acc += curl(pos.xyz * .42 + vec3(0., uTime.z * .22, uTime.x * .05)) * (1.3 + uBand.y * 5.5 * uMix.x + moving * 6.);
    vec3 away = pos.xyz / max(length(pos.xyz), .25);
    acc += away * uBlast * (9. + h.z * 26.) * uMix.x;
    // The pointer is a gravity well while it is pressed.
    vel.xyz = (vel.xyz + acc * dt) * exp(-dt * 4.6);
    pos.xyz += vel.xyz * dt;
    if (pos.w < .5) { pos.xyz = goal; vel.xyz = vec3(0.); }
    oPos = vec4(pos.xyz, 1.);
    oVel = vec4(vel.xyz, 0.);
}`);
        const points = kit.program('particles', COMMON.replace('precision highp sampler2D;', 'precision highp sampler2D;') + `
uniform mat4 uView; uniform mat4 uProj; uniform float uGlow;
out vec3 vColor; out float vSoft;
void main() {
    int side = int(uSide);
    ivec2 at = ivec2(gl_VertexID % side, gl_VertexID / side);
    vec4 p = texelFetch(uPos, at, 0);
    vec3 v = texelFetch(uVel, at, 0).xyz;
    vec2 cell = vec2(at) + .5;
    vec4 h = vec4(hash2(cell * .731 + 3.1), hash2(cell * 1.37 + 71.3));
    vec4 eye = uView * vec4(p.xyz, 1.);
    gl_Position = uProj * eye;
    float depth = max(-eye.z, .2);
    float blur = abs(depth - 9.) * .22;                 // depth of field
    float hero = step(.9965, h.w);
    float size = (.62 + h.z * .6 + hero * 1.7) * uRes.y / 900. * (11. / depth) + blur * uRes.y / 900.;
    gl_PointSize = clamp(size, 1., 46.);
    float band = spec(fract(h.x * 5.) * .8);
    float speed = length(v);
    float tone = length(p.xyz) * .085 + h.y * .13 + uTime.x * .011;
    vec3 col = mix(pal(tone), pal(tone + .36), sat(speed * .16));
    col = mix(col, vec3(1.), hero * .5 + sat(speed * .035) * .5);
    float light = (.075 + band * band * .80 * uMix.x + hero * 2.8 + uHit.x * .08) * uGlow;
    float area = max(size, 1.);
    vColor = col * light / (area * area) * 5.2 * smoothstep(.4, 2.2, depth);
    vSoft = blur;
    if (depth > 60.) gl_Position = vec4(2., 2., 2., 1.);
}`, `#version 300 es
precision highp float;
in vec3 vColor; in float vSoft; out vec4 o;
void main() {
    vec2 d = gl_PointCoord * 2. - 1.;
    float r = dot(d, d);
    if (r > 1.) discard;
    float disc = vSoft > .9 ? mix(1., 1.25, smoothstep(.5, .95, r)) * smoothstep(1., .8, r) : exp(-r * 2.6) * 1.35;
    o = vec4(vColor * disc, 1.);
}`);
        const backdrop = kit.program('particle sky', null, kit.HEADER + `
out vec4 o; uniform vec3 uDir[3];
void main() {
    vec2 uv = (gl_FragCoord.xy - .5 * uRes.xy) / uRes.y;
    vec3 rd = normalize(uDir[0] * 1.7 + uDir[1] * uv.x + uDir[2] * uv.y);
    float n = fbm3(rd * 2.2 + vec3(0., uTime.x * .01, 0.));
    float m = fbm3(rd * 4.6 + n * 2.);
    vec3 col = pal(.08 + n * .3) * pow(n, 3.2) * .26 + pal(.62) * pow(m, 4.) * .16;
    col *= .55 + uBand.w * .9;
    o = vec4(col * smoothstep(1.3, .1, length(uv)) + stars(rd, .75) * .5, 1.);
}`);
        let side = 0;
        let state = null;
        let from = 0;
        let to = 0;
        let blend = 1;
        let hold = 0;
        let beats = 0;
        let blast = 0;
        let order = 1;

        function allocate(detail) {
            const wanted = detail > 0.85 ? 512 : detail > 0.55 ? 416 : detail > 0.3 ? 288 : 192;
            if (wanted === side) return;
            side = wanted;
            if (state) state.free();
            state = kit.pair(side, side, { internal: gl.RGBA32F, type: gl.FLOAT, filter: gl.NEAREST, count: 2 });
        }

        return {
            programs: [simulate, points, backdrop], scale: 1,
            look: { bloom: 0.72, threshold: 0.6, exposure: 1.05, fringe: 1, vignette: 0.5 },
            render(target, frame, view) {
                allocate(view.detail);
                hold += frame.dt;
                if (frame.onKick) { beats += 1; blast = 1; }
                blast *= Math.exp(-frame.dt / 0.07);
                if (blend < 1) blend = Math.min(1, blend + frame.dt / 2.6);
                // Regroup on a drop, or after a long phrase.
                else if ((frame.onDrop && hold > 6) || (beats >= 32 && hold > 9) || hold > 24) {
                    from = to;
                    to = order % SHAPES;
                    order += 1;
                    blend = 0; hold = 0; beats = 0;
                }
                kit.pass(simulate, state.write, { uPos: state.read.textures[0], uVel: state.read.textures[1], uMorph: [from, to, blend], uBlast: blast, uSide: side });
                state.swap();

                const az = frame.time * 0.09 + view.orbitX * 2.6;
                const el = 0.36 + 0.2 * Math.sin(frame.time * 0.08) + view.orbitY * 1.2;
                const dist = 10.6 - view.zoom * 5 - frame.kick * 0.35 * view.intensity;
                const eye = [Math.cos(el) * Math.sin(az) * dist, Math.sin(el) * dist, Math.cos(el) * Math.cos(az) * dist];
                const look = kit.math.lookAt(eye, [0, 0, 0], 0.08 * Math.sin(frame.time * 0.11));
                const project = kit.math.perspective(0.92, view.width / view.height, 0.1, 90);
                kit.pass(backdrop, target, { uDir: new Float32Array([-look[2], -look[6], -look[10], look[0], look[4], look[8], look[1], look[5], look[9]]) });
                gl.enable(gl.BLEND);
                gl.blendFunc(gl.ONE, gl.ONE);
                kit.use(points, { uPos: state.read.textures[0], uVel: state.read.textures[1], uSide: side, uView: look, uProj: project, uGlow: 262144 / (side * side) });
                gl.drawArrays(gl.POINTS, 0, side * side);
                gl.disable(gl.BLEND);
            },
            dispose() { if (state) state.free(); state = null; side = 0; }
        };
    });
})();
