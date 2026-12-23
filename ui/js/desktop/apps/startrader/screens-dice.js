/* StarTrader screens-dice: the dice table of the cantina (game Comet). The rules, odds and results come from ST.dice; this file throws the
   dice: a small rigid body simulation runs ahead of the picture, then the faces are named so that the dice come to rest on the numbers of
   the core. The table is ray traced in WebGL2; without a graphics card a plain 2D table takes over. */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};
    ST.screens = ST.screens || {};

    const KEY = 'startrader.dice.';

    // ==== throwing =====================================================================================================
    // A die has the edge length 1, z points up, y away from the captain. Quaternions are [x, y, z, w].

    const HALF = 0.5;
    const ROUND = 0.1;
    const GRAVITY = 62;
    const DT = 1 / 240;
    const FRAME = 4;
    const STEPS_MAX = 820;
    const ROW = { you: -2, them: 1.75 };
    const GAP = 1.72;
    const RIM = 4.1;
    const NORMALS = [null, [0, 0, 1], [1, 0, 0], [0, 1, 0], [0, -1, 0], [-1, 0, 0], [0, 0, -1]];

    function qMul(a, b) {
        return [
            a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
            a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]
        ];
    }

    function qNorm(q) {
        const n = Math.hypot(q[0], q[1], q[2], q[3]) || 1;
        return [q[0] / n, q[1] / n, q[2] / n, q[3] / n];
    }

    function qTurn(q, v) {
        const x = q[0], y = q[1], z = q[2], w = q[3];
        const tx = 2 * (y * v[2] - z * v[1]), ty = 2 * (z * v[0] - x * v[2]), tz = 2 * (x * v[1] - y * v[0]);
        return [v[0] + w * tx + y * tz - z * ty, v[1] + w * ty + z * tx - x * tz, v[2] + w * tz + x * ty - y * tx];
    }

    function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }

    // The shortest turn that brings the direction a onto b.
    function qArc(a, b) {
        const d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
        if (d < -0.99999) return qNorm(cross(a, Math.abs(a[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0]).concat(0));
        return qNorm(cross(a, b).concat(1 + d));
    }

    function qMix(a, b, k) {
        const s = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3] < 0 ? -1 : 1;
        return qNorm([a[0] + (b[0] * s - a[0]) * k, a[1] + (b[1] * s - a[1]) * k, a[2] + (b[2] * s - a[2]) * k, a[3] + (b[3] * s - a[3]) * k]);
    }

    function qZ(a) { return [0, 0, Math.sin(a / 2), Math.cos(a / 2)]; }

    function slot(i) { return [((i % 3) - 1) * GAP, i < 3 ? ROW.you : ROW.them, HALF]; }

    // A die at rest in its row, the wanted number on top, turned a little like a real one.
    function placed(i, value) {
        const lift = qArc(NORMALS[value], [0, 0, 1]);
        const twist = ((i * 37 + value * 53) % 11 - 5) * 0.022;
        return { p: slot(i), q: qMul(qZ(twist), lift) };
    }

    const CORNERS = [];
    for (let i = 0; i < 8; i++) CORNERS.push([(i & 1 ? 1 : -1) * (HALF - ROUND), (i & 2 ? 1 : -1) * (HALF - ROUND), (i & 4 ? 1 : -1) * (HALF - ROUND)]);

    function push(b, r, n, j) {
        const c = cross(r, n);
        for (let k = 0; k < 3; k++) {
            b.v[k] += n[k] * j;
            // a cube of mass 1 and edge 1: the inverse inertia is 6 about every axis
            b.w[k] += 6 * c[k] * j;
        }
    }

    function soft(r, n) {
        const c = cross(r, n);
        return 1 / (1 + 6 * (c[0] * c[0] + c[1] * c[1] + c[2] * c[2]));
    }

    // One corner against the table: bounce, then friction.
    function ground(b, r) {
        const v = b.v, w = b.w;
        const vz = v[2] + w[0] * r[1] - w[1] * r[0];
        if (vz >= 0) return;
        const bounce = vz < -2.2 ? 0.46 : 0;
        const n = [0, 0, 1];
        const j = -(1 + bounce) * vz * soft(r, n);
        push(b, r, n, j);
        const tx = v[0] + w[1] * r[2] - w[2] * r[1];
        const ty = v[1] + w[2] * r[0] - w[0] * r[2];
        const len = Math.hypot(tx, ty);
        if (len < 1e-6) return;
        const t = [-tx / len, -ty / len, 0];
        push(b, r, t, Math.min(0.34 * j, len * soft(r, t)));
    }

    function pair(a, b) {
        const d = [b.p[0] - a.p[0], b.p[1] - a.p[1], b.p[2] - a.p[2]];
        const len = Math.hypot(d[0], d[1], d[2]);
        const reach = 1.24;
        if (len >= reach || len < 1e-6) return;
        const n = [d[0] / len, d[1] / len, d[2] / len];
        const share = b.fixed ? 1 : 0.5;
        const gap = (reach - len) * 0.35;
        for (let k = 0; k < 3; k++) {
            a.p[k] -= n[k] * gap * share;
            if (!b.fixed) b.p[k] += n[k] * gap * share;
        }
        const rel = (b.v[0] - a.v[0]) * n[0] + (b.v[1] - a.v[1]) * n[1] + (b.v[2] - a.v[2]) * n[2];
        if (rel >= 0) return;
        const j = -1.35 * rel * share;
        const ra = [n[0] * 0.5, n[1] * 0.5, n[2] * 0.5 - 0.12];
        push(a, ra, n, -j);
        if (!b.fixed) push(b, [-ra[0], -ra[1], -n[2] * 0.5 + 0.12], n, j);
    }

    // The padded edge of the round table throws a die back in. A die on its way in from the hand passes over it.
    function edge(b) {
        const r = Math.hypot(b.p[0], b.p[1]);
        if (r < RIM || r > RIM + 1.2 || b.p[2] > 1.5) return;
        const n = [-b.p[0] / r, -b.p[1] / r, 0];
        const out = b.v[0] * n[0] + b.v[1] * n[1];
        if (out >= 0) return;
        push(b, [-n[0] * HALF, -n[1] * HALF, 0.15], n, -1.45 * out);
    }

    // Lets the dice fall until they lie still. bodies: [{ p, q, v, w }], fixed: places of dice that stay. Returns one row of poses per picture.
    function tumble(bodies, fixed) {
        const rocks = fixed.map(function (p) { return { p: p.slice(), v: [0, 0, 0], w: [0, 0, 0], fixed: true }; });
        const frames = [];
        let calm = 0;
        for (let step = 0; step < STEPS_MAX && calm < 30; step++) {
            if (step % FRAME === 0) frames.push(bodies.map(function (b) { return { p: b.p.slice(), q: b.q.slice() }; }));
            let quiet = true;
            for (let i = 0; i < bodies.length; i++) {
                const b = bodies[i];
                b.v[2] -= GRAVITY * DT;
                for (let k = 0; k < 3; k++) {
                    b.p[k] += b.v[k] * DT;
                    b.w[k] *= 0.9985;
                }
                const spin = qMul([b.w[0], b.w[1], b.w[2], 0], b.q);
                b.q = qNorm([b.q[0] + spin[0] * DT / 2, b.q[1] + spin[1] * DT / 2, b.q[2] + spin[2] * DT / 2, b.q[3] + spin[3] * DT / 2]);
                if (b.p[2] < 1) {
                    let deep = 0;
                    const arms = CORNERS.map(function (c) { return qTurn(b.q, c); });
                    for (let pass = 0; pass < 3; pass++) {
                        for (let c = 0; c < 8; c++) {
                            const low = b.p[2] + arms[c][2] - ROUND;
                            if (low > 0.002) continue;
                            if (low < deep) deep = low;
                            ground(b, [arms[c][0], arms[c][1], arms[c][2] - ROUND]);
                        }
                    }
                    b.p[2] -= deep * 0.5;
                }
                edge(b);
                for (let o = i + 1; o < bodies.length; o++) pair(b, bodies[o]);
                for (let o = 0; o < rocks.length; o++) pair(b, rocks[o]);
                if (Math.hypot(b.v[0], b.v[1], b.v[2]) > 0.45 || Math.hypot(b.w[0], b.w[1], b.w[2]) > 0.9) quiet = false;
            }
            calm = quiet ? calm + 1 : 0;
        }
        frames.push(bodies.map(function (b) { return { p: b.p.slice(), q: b.q.slice() }; }));
        return frames;
    }

    // The local axis of a lying die that points up, and how upright it lies (1 = flat on the table).
    function topOf(q) {
        let best = null;
        for (let v = 1; v <= 6; v++) {
            const z = qTurn(q, NORMALS[v])[2];
            if (!best || z > best.z) best = { z: z, axis: NORMALS[v] };
        }
        return best;
    }

    function good(frames, fixed) {
        const last = frames[frames.length - 1];
        return last.every(function (d, i) {
            if (topOf(d.q).z < 0.997 || Math.hypot(d.p[0], d.p[1]) > 4.35 || d.p[1] < -3.45 || d.p[2] > 0.56) return false;
            const far = function (p) { return Math.hypot(p[0] - d.p[0], p[1] - d.p[1]) > 1.12; };
            return last.every(function (o, k) { return k === i || far(o.p); }) && fixed.every(far);
        });
    }

    function hand(mine, k, n, r) {
        const s = mine ? 1 : -1;
        return {
            p: [(r() - 0.5) * 1.2 + (k - (n - 1) / 2) * 1.4, s * (-6.2 - r() * 0.9), 2.4 + k * 0.7 + r()], q: qNorm([r() - 0.5, r() - 0.5, r() - 0.5, r() - 0.5]),
            v: [(r() - 0.5) * 3.4, s * ((mine ? 13 : 11) + r() * 4), 1 + r() * 4], w: [(r() - 0.5) * 26 - s * 9, (r() - 0.5) * 24, (r() - 0.5) * 18]
        };
    }

    // A throw of the dice with these numbers (0 to 2 the captain's, 3 to 5 the other side's); values are the six results of the core.
    // Returns the way of every die: { seconds, at(index, t) -> { p, q } }.
    function throwDice(free, values, r) {
        const fixed = [0, 1, 2, 3, 4, 5].filter(function (i) { return free.indexOf(i) < 0; }).map(slot);
        const sides = [free.filter(function (i) { return i < 3; }), free.filter(function (i) { return i >= 3; })];
        let frames = null;
        for (let t = 0; t < 14; t++) {
            const bodies = [];
            sides.forEach(function (list, s) { list.forEach(function (i, k) { bodies.push(hand(s === 0, k, list.length, r)); }); });
            const tried = tumble(bodies, fixed);
            if (!frames || good(tried, fixed)) frames = tried;
            if (good(tried, fixed)) break;
        }
        const last = frames[frames.length - 1];
        const ways = {};
        let from = 0;
        sides.forEach(function (list) {
            // the leftmost die goes to the leftmost free place, so no die crosses another on the way to its row
            const order = list.map(function (i, k) { return from + k; }).sort(function (a, b) { return last[a].p[0] - last[b].p[0]; });
            list.forEach(function (i, k) {
                const body = order[k];
                const end = last[body];
                const name = qArc(NORMALS[values[i]], topOf(end.q).axis);
                const q = qMul(end.q, name);
                const flat = qMul(qArc(qTurn(q, NORMALS[values[i]]), [0, 0, 1]), q);
                const side = qTurn(flat, NORMALS[values[i] === 1 || values[i] === 6 ? 2 : 1]);
                const angle = Math.atan2(side[1], side[0]);
                const off = angle - Math.round(angle / (Math.PI / 2)) * (Math.PI / 2);
                ways[i] = { body: body, name: name, end: { p: end.p, q: q }, rest: { p: slot(i), q: qMul(qZ(-off * 0.85), flat) } };
            });
            from += list.length;
        });
        const fall = (frames.length - 1) * FRAME * DT;
        return {
            seconds: fall + HOLD + GLIDE,
            fall: fall,
            at: function (i, t) {
                const w = ways[i];
                if (t >= fall + HOLD) {
                    const k = Math.min(1, (t - fall - HOLD) / GLIDE);
                    const e = k * k * (3 - 2 * k);
                    const a = w.end, b = w.rest;
                    return { p: [a.p[0] + (b.p[0] - a.p[0]) * e, a.p[1] + (b.p[1] - a.p[1]) * e, HALF], q: qMix(a.q, b.q, e) };
                }
                const x = Math.min(frames.length - 1, Math.max(0, t) / (FRAME * DT));
                const f = Math.min(frames.length - 2, Math.floor(x));
                const a = frames[f][w.body], b = frames[f + 1][w.body], k = x - f;
                return { p: [a.p[0] + (b.p[0] - a.p[0]) * k, a.p[1] + (b.p[1] - a.p[1]) * k, a.p[2] + (b.p[2] - a.p[2]) * k], q: qMul(qMix(a.q, b.q, k), w.name) };
            }
        };
    }

    const HOLD = 0.12;
    const GLIDE = 0.4;
    const SCOOP = 0.26;

    // ==== the eye ======================================================================================================

    const EYE = [0, -8.6, 9.2];
    const FWD = (function () { const l = Math.hypot(8.25, 9.2); return [0, 8.25 / l, -9.2 / l]; })();
    const UP = [0, -FWD[2], FWD[1]];

    // Where a point of the table lies in a picture of w x h pixels: [x, y, pixels per unit].
    function lens(w, h) {
        const f = Math.min(w * 1.26, h * 1.78);
        const cx = w / 2;
        const cy = h * 0.665;
        return {
            f: f, cx: cx, cy: cy,
            at: function (p) {
                const d = [p[0] - EYE[0], p[1] - EYE[1], p[2] - EYE[2]];
                const z = d[1] * FWD[1] + d[2] * FWD[2];
                return [cx + f * d[0] / z, cy - f * (d[1] * UP[1] + d[2] * UP[2]) / z, f / z];
            }
        };
    }

    // ==== the ray traced table =========================================================================================

    const VERT = '#version 300 es\nin vec2 a;void main(){gl_Position=vec4(a,0.,1.);}';
    const FRAG = `#version 300 es
precision highp float;
uniform vec2 uCenter; uniform float uFocal; uniform vec3 uEye; uniform vec3 uFwd; uniform vec3 uUp;
uniform vec3 uPos[6]; uniform mat3 uRot[6]; uniform vec4 uMark[6]; uniform float uLamp; uniform int uFine;
out vec4 color;
const vec3 LAMP = vec3(-2.2, 2.6, 9.5);
float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1., 0.)), f.x), mix(hash(i + vec2(0., 1.)), hash(i + vec2(1.)), f.x), f.y); }
float die(vec3 q){ return length(max(abs(q) - .39, 0.)) - .11; }
vec3 room(vec3 d){
  vec3 c = mix(vec3(.035, .03, .05), vec3(.17, .10, .085), smoothstep(-.1, 1., d.z));
  c += vec3(2.9, 2.35, 1.6) * smoothstep(.885, .945, dot(d, normalize(LAMP)));
  float band = smoothstep(.16, .2, d.z) * smoothstep(.40, .36, d.z) * smoothstep(.1, .5, d.y);
  c += band * mix(vec3(1., .55, .14), vec3(.8, .16, .1), smoothstep(-.5, .5, d.x)) * .75;
  c += vec3(.10, .38, .42) * smoothstep(.35, .8, -d.x) * smoothstep(.05, .5, d.z);
  c += vec3(1.5, 1.2, .85) * smoothstep(.90, .985, dot(d, vec3(.21, .70, .68)));
  return c; }
float dim(vec3 p, vec3 l, float far, int skip){
  float r = 1.;
  for (int i = 0; i < 6; i++) { if (i == skip) continue;
    vec3 o = p - uPos[i]; float b = -dot(o, l); if (b < 0.) continue;
    float d2 = dot(o, o) - b * b; if (d2 > 2.6) continue;
    vec3 lo = o * uRot[i], ld = l * uRot[i]; float t = max(b - 1.25, .03);
    for (int s = 0; s < 22; s++) { float h = die(lo + ld * t); r = min(r, .5 + .5 * clamp(8. * h / max(t, .35), -1., 1.)); if (r < .02 || t > b + 1.3) break; t += clamp(h * .8, .035, .22); } }
  r = clamp(r, 0., 1.); return r * r * (3. - 2. * r); }
float near(vec3 p, int skip){ float a = 1.; for (int i = 0; i < 6; i++) { if (i == skip) continue; vec3 o = p - uPos[i]; if (dot(o, o) > 5.) continue; a *= 1. - .62 * exp(-4.2 * max(die(o * uRot[i]), 0.)); } return a; }
vec3 pips(vec3 q, vec3 n, out float inside, out vec2 lean, float px){
  vec3 a = abs(q); vec2 u; float v;
  if (a.z > a.x && a.z > a.y) { u = q.xy; v = q.z > 0. ? 1. : 6.; } else if (a.x > a.y) { u = q.yz; v = q.x > 0. ? 2. : 5.; } else { u = q.xz; v = q.y > 0. ? 3. : 4.; }
  float r = v == 1. ? .125 : .088, d = 9.; vec2 c = vec2(0.);
  for (int i = 0; i < 7; i++) { vec2 o; bool on;
    if (i == 0) { o = vec2(0.); on = mod(v, 2.) == 1.; } else if (i < 3) { o = vec2(.245) * (i == 1 ? 1. : -1.); on = v > 1.; }
    else if (i < 5) { o = vec2(.245, -.245) * (i == 3 ? 1. : -1.); on = v > 3.; } else { o = vec2(.245, 0.) * (i == 5 ? 1. : -1.); on = v == 6.; }
    float e = length(u - o); if (on && e < d) { d = e; c = o; } }
  inside = 1. - smoothstep(r - px, r + px, d); lean = (u - c) / r; return vec3(v, d, r); }
vec3 felt(vec2 p, float px){
  float r = length(p);
  vec3 c = vec3(.010, .076, .088) * (.82 + .3 * noise(p * 34.) + .16 * noise(p * vec2(120., 90.)));
  vec3 amber = vec3(.62, .27, .03), orange = vec3(.46, .085, .016), red = vec3(.27, .024, .016), cream = vec3(.56, .46, .29);
  float s = r - 4.02, w = .085;
  float ring = smoothstep(-px, px, s) * smoothstep(3. * w + px, 3. * w - px, s);
  c = mix(c, s < w ? amber : (s < 2. * w ? orange : red), ring * .8);
  // the printed comet between the two rows
  vec2 q = p - vec2(1.55, -.12); float head = length(q) - .3; float tail = 0.; vec3 tc = amber;
  for (int i = 0; i < 3; i++) { float y = (float(i) - 1.) * .2; float len = 3.1 - .5 * abs(float(i) - 1.) - float(i) * .25;
    float t = clamp(-q.x / len, 0., 1.); float h = .088 * (1. - t * .92); float m = smoothstep(px, -px, abs(q.y - y * (1. - t * .55)) - h) * step(q.x, 0.) * step(-len, q.x);
    if (m > tail) { tail = m; tc = i == 0 ? red : (i == 1 ? orange : amber); } }
  c = mix(c, tc, tail * .72); c = mix(c, cream, smoothstep(px, -px, head) * .85); c = mix(c, vec3(.02, .1, .12), smoothstep(px, -px, abs(head + .09) - .022) * .8);
  return c; }
vec4 trace(vec2 at){
  vec3 rd = normalize(uFwd * uFocal + vec3(1., 0., 0.) * at.x + uUp * at.y); vec3 ro = uEye;
  float best = 1e9; int hit = -1; vec3 hq;
  for (int i = 0; i < 6; i++) { vec3 o = ro - uPos[i]; float b = -dot(o, rd); if (dot(o, o) - b * b > .78 || b < 0.) continue;
    vec3 lo = o * uRot[i], ld = rd * uRot[i], m = 1. / ld, k = abs(m) * .501, ta = -m * lo - k, tb = -m * lo + k;
    float t = max(max(ta.x, ta.y), ta.z), te = min(min(tb.x, tb.y), tb.z); if (t > te) continue;
    float h = 1.; for (int s = 0; s < 28; s++) { h = die(lo + ld * t); if (h < .001 || t > te) break; t += h; }
    if (h < .004 && t < best) { best = t; hit = i; hq = lo + ld * t; } }
  float tz = -ro.z / rd.z; float px = 0.;
  if (hit < 0) {
    if (rd.z > -.01) return vec4(0.);
    vec3 p = ro + rd * tz; px = 1.1 * tz / uFocal; float r = length(p.xy); float edge = 5.35;
    float a = 1. - smoothstep(edge - px, edge + px, r); if (a <= 0.) return vec4(0.);
    vec3 l = normalize(LAMP - p); vec3 n = vec3(0., 0., 1.), c; float spec = .02, gloss = 14.;
    float rim = smoothstep(4.72 - px, 4.72 + px, r);
    if (rim > 0.) { float k = clamp((r - 4.78) / .57, 0., 1.) * 2. - 1.; vec2 o = p.xy / r; float seam = smoothstep(.012, .03, abs(fract(atan(p.y, p.x) * 4.4563) - .5) / 4.4563 * r * .5);
      n = normalize(vec3(o * k * 1.15, 1.)); c = mix(vec3(.05, .016, .012), vec3(.20, .052, .032) * (.75 + .5 * noise(p.xy * 9.)), seam); spec = .5; gloss = 26.;
      float brass = 1. - smoothstep(.03, .03 + px, abs(r - 4.75)); c = mix(c, vec3(.85, .52, .17), brass); if (brass > .5) n = vec3(0., 0., 1.); }
    else c = felt(p.xy, px);
    float sh = dim(p, l, 9., -1), ao = near(p, -1);
    float cone = exp(-.034 * dot(p.xy - vec2(0., -.3), p.xy - vec2(0., -.3)));
    float hal = pow(max(dot(n, normalize(l - rd)), 0.), gloss);
    vec3 lit = c * (vec3(2.7, 2.2, 1.6) * max(dot(n, l), 0.) * sh * cone + vec3(.13, .15, .23)) * ao + spec * hal * vec3(1., .85, .6) * sh * cone;
    if (rim > 0.) lit += room(reflect(rd, n)) * .05;
    for (int i = 0; i < 6; i++) { if (uMark[i].a <= 0.) continue; float d = length(p.xy - uPos[i].xy);
      float g = uMark[i].a > 1. ? .34 * exp(-d * d * .85) : exp(-pow((d - .92) / .05, 2.)) + .26 * exp(-pow((d - .92) / .26, 2.)); lit += uMark[i].rgb * uMark[i].a * g * .7; }
    return vec4(lit * uLamp, 1.) * a; }
  px = .8 * best / uFocal; vec3 p = ro + rd * best; vec3 nl = normalize(sign(hq) * max(abs(hq) - .39, 0.) + 1e-5); float inside; vec2 lean;
  vec3 info = pips(hq, nl, inside, lean, px); bool mine = hit < 3;
  vec3 a = abs(hq); vec3 dent = a.z > a.x && a.z > a.y ? vec3(lean, 0.) : (a.x > a.y ? vec3(0., lean) : vec3(lean.x, 0., lean.y));
  nl = normalize(nl - dent * inside * .75); vec3 n = uRot[hit] * nl;
  vec3 body = mine ? vec3(.60, .49, .31) * (.94 + .06 * noise(hq.xy * 7. + hq.z * 5.)) : vec3(.33, .012, .012);
  vec3 ink = mine ? (info.x == 1. ? vec3(.50, .06, .015) : vec3(.014, .011, .02)) : vec3(.66, .54, .34);
  vec3 base = mix(body, ink, inside);
  vec3 l = normalize(LAMP - p); float sh = dim(p + n * .02, l, 9., hit), ao = near(p + n * .04, hit); float wrap = max((dot(n, l) + .18) / 1.18, 0.);
  float cone = exp(-.034 * dot(p.xy, p.xy)); vec3 bounce = felt(p.xy, .05) * 1.3 * max(-n.z * .5 + .5, 0.) * exp(-p.z * 1.2);
  vec3 lit = base * (vec3(2.0, 1.66, 1.22) * wrap * sh * cone + vec3(.20, .20, .27) * (.6 + .4 * n.z) * ao + vec3(.62, .46, .30) * max(dot(n, vec3(.25, -.83, .5)), 0.) * ao + bounce * 2.);
  float deep = mix(.55, 1., smoothstep(0., .5, p.z)); lit *= mix(deep, 1., max(n.z, 0.));
  float f = (mine ? .05 : .085) + .91 * pow(1. - max(dot(n, -rd), 0.), 5.); vec3 rf = reflect(rd, n);
  vec3 mirror = rf.z < 0. ? felt(p.xy + rf.xy * (p.z / max(-rf.z, .08)), .1) * 1.6 : room(rf);
  lit += mirror * f * (mine ? 1.15 : 1.7) * mix(1., .6, inside) * (.35 + .65 * sh);
  if (!mine) lit += vec3(.30, .015, .01) * pow(1. - max(dot(n, -rd), 0.), 2.) * .7;
  return vec4(lit * uLamp, 1.); }
void main(){
  vec4 sum = vec4(0.); vec2 at = gl_FragCoord.xy - uCenter; int n = uFine;
  for (int y = 0; y < n; y++) for (int x = 0; x < n; x++) { vec4 s = trace(at + (vec2(float(x), float(y)) + .5) / float(n) - .5); s.rgb = s.rgb / (1. + s.rgb * .32); sum += s; }
  sum /= float(n * n); vec3 c = pow(max(sum.rgb, 0.), vec3(1. / 2.2)); c = mix(c, c * c * (3. - 2. * c), .38); c += (hash(gl_FragCoord.xy) - .5) / 160. * sum.a;
  color = vec4(min(c, vec3(sum.a)), sum.a); }`;

    function shader(gl, type, src) {
        const s = gl.createShader(type);
        gl.shaderSource(s, src);
        gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error('dice shader: ' + gl.getShaderInfoLog(s));
        return s;
    }

    // The painter on the graphics card, or null when there is none (or only a slow one in software).
    function glPainter(canvas) {
        const gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, powerPreference: 'high-performance' });
        if (!gl) return null;
        const info = gl.getExtension('WEBGL_debug_renderer_info');
        const free = function () { const x = gl.getExtension('WEBGL_lose_context'); if (x) x.loseContext(); };
        if (/swiftshader|llvmpipe|software|basic render/i.test(String(info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : ''))) {
            free();
            return null;
        }
        const prog = gl.createProgram();
        gl.attachShader(prog, shader(gl, gl.VERTEX_SHADER, VERT));
        gl.attachShader(prog, shader(gl, gl.FRAGMENT_SHADER, FRAG));
        gl.linkProgram(prog);
        if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error('dice shader: ' + gl.getProgramInfoLog(prog));
        gl.useProgram(prog);
        gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
        const loc = gl.getAttribLocation(prog, 'a');
        gl.enableVertexAttribArray(loc);
        gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
        const u = {};
        ['uCenter', 'uFocal', 'uEye', 'uFwd', 'uUp', 'uPos', 'uRot', 'uMark', 'uLamp', 'uFine'].forEach(function (n) { u[n] = gl.getUniformLocation(prog, n); });
        return {
            ray: true,
            draw: function (dice, w, h, scale, fine, lamp) {
                if (gl.isContextLost()) return false;
                const pw = Math.max(2, Math.round(w * scale)), ph = Math.max(2, Math.round(h * scale));
                if (canvas.width !== pw || canvas.height !== ph) {
                    canvas.width = pw;
                    canvas.height = ph;
                }
                const cam = lens(pw, ph);
                const pos = [], rot = [], mark = [];
                dice.forEach(function (d) {
                    pos.push(d.p[0], d.p[1], d.p[2]);
                    [[1, 0, 0], [0, 1, 0], [0, 0, 1]].forEach(function (a) { qTurn(d.q, a).forEach(function (x) { rot.push(x); }); });
                    const m = d.mark || [0, 0, 0, 0];
                    mark.push(m[0], m[1], m[2], m[3]);
                });
                gl.viewport(0, 0, pw, ph);
                gl.uniform2f(u.uCenter, cam.cx, ph - cam.cy);
                [['uEye', EYE], ['uFwd', FWD], ['uUp', UP], ['uPos', pos]].forEach(function (x) { gl.uniform3fv(u[x[0]], x[1]); });
                [['uFocal', cam.f], ['uLamp', lamp]].forEach(function (x) { gl.uniform1f(u[x[0]], x[1]); });
                gl.uniformMatrix3fv(u.uRot, false, rot);
                gl.uniform4fv(u.uMark, mark);
                gl.uniform1i(u.uFine, fine);
                gl.drawArrays(gl.TRIANGLES, 0, 3);
                return true;
            },
            dispose: free
        };
    }

    // ==== the plain table ==============================================================================================

    const PIPS = { 1: [[0, 0]], 2: [[1, 1], [-1, -1]], 3: [[0, 0], [1, 1], [-1, -1]], 4: [[1, 1], [-1, -1], [1, -1], [-1, 1]], 5: [[0, 0], [1, 1], [-1, -1], [1, -1], [-1, 1]], 6: [[1, 1], [-1, -1], [1, -1], [-1, 1], [1, 0], [-1, 0]] };

    function shade(rgb, k) { return 'rgb(' + rgb.map(function (c) { return Math.round(Math.max(0, Math.min(255, c * k))); }).join(',') + ')'; }

    function flatDie(g, cam, d, mine) {
        const spot = cam.at([d.p[0] + d.p[2] * 0.22, d.p[1] - d.p[2] * 0.3, 0]);
        g.fillStyle = 'rgba(0,0,0,' + Math.max(0.08, 0.5 - d.p[2] * 0.12) + ')';
        g.beginPath();
        g.ellipse(spot[0], spot[1], spot[2] * 0.72, spot[2] * 0.5, 0, 0, Math.PI * 2);
        g.fill();
        if (d.mark && d.mark[3] > 0) {
            const c = cam.at([d.p[0], d.p[1], 0]);
            g.strokeStyle = 'rgba(' + d.mark.slice(0, 3).map(function (x) { return Math.round(255 * Math.min(1, x)); }).join(',') + ',' + d.mark[3] + ')';
            g.lineWidth = 3;
            g.beginPath();
            g.ellipse(c[0], c[1], c[2] * 0.92, c[2] * 0.68, 0, 0, Math.PI * 2);
            g.stroke();
        }
        for (let v = 1; v <= 6; v++) {
            const n = qTurn(d.q, NORMALS[v]);
            const eye = [EYE[0] - d.p[0], EYE[1] - d.p[1], EYE[2] - d.p[2]];
            if (n[0] * eye[0] + n[1] * eye[1] + n[2] * eye[2] < 0.5) continue;
            const a = qTurn(d.q, v === 2 || v === 5 ? [0, 1, 0] : [1, 0, 0]);
            const b = qTurn(d.q, v === 1 || v === 6 ? [0, 1, 0] : [0, 0, 1]);
            const spotOf = function (x, y) { return cam.at([0, 1, 2].map(function (k) { return d.p[k] + n[k] * HALF + a[k] * x + b[k] * y; })); };
            const light = 0.52 + 0.5 * Math.max(0, n[2] * 0.86 - n[0] * 0.24 + n[1] * 0.12);
            const box = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(function (c) { return spotOf(c[0] * 0.42, c[1] * 0.42); });
            g.fillStyle = g.strokeStyle = shade(mine ? [240, 226, 194] : [186, 38, 30], light);
            g.lineJoin = 'round';
            g.lineWidth = box[0][2] * 0.16;
            g.beginPath();
            box.forEach(function (c, i) { if (i) g.lineTo(c[0], c[1]); else g.moveTo(c[0], c[1]); });
            g.closePath();
            g.fill();
            g.stroke();
            const o = spotOf(0, 0), ax = spotOf(0.1, 0), ay = spotOf(0, 0.1);
            g.fillStyle = mine ? (v === 1 ? '#c9502a' : '#1b1626') : '#f3e4c0';
            PIPS[v].forEach(function (c) {
                const m = spotOf(c[0] * 0.245, c[1] * 0.245);
                g.save();
                g.transform((ax[0] - o[0]) * 10, (ax[1] - o[1]) * 10, (ay[0] - o[0]) * 10, (ay[1] - o[1]) * 10, m[0], m[1]);
                g.beginPath();
                g.arc(0, 0, v === 1 ? 0.125 : 0.09, 0, Math.PI * 2);
                g.restore();
                g.fill();
            });
        }
    }

    function flatPainter(canvas) {
        const g = canvas.getContext('2d');
        return {
            ray: false,
            draw: function (dice, w, h, scale, fine, lamp) {
                if (!g) return true;
                canvas.width = Math.max(2, Math.round(w * scale));
                canvas.height = Math.max(2, Math.round(h * scale));
                const cam = lens(canvas.width, canvas.height);
                const disc = function (r, ink) {
                    g.beginPath();
                    for (let i = 0; i <= 72; i++) {
                        const c = cam.at([Math.cos(i / 36 * Math.PI) * r, Math.sin(i / 36 * Math.PI) * r, 0]);
                        if (i) g.lineTo(c[0], c[1]);
                        else g.moveTo(c[0], c[1]);
                    }
                    g.fillStyle = ink;
                    g.fill();
                };
                const mid = cam.at([0, 0, 0]);
                const glow = g.createRadialGradient(mid[0], mid[1], mid[2] * 0.5, mid[0], mid[1], mid[2] * 5);
                glow.addColorStop(0, shade([46, 122, 128], lamp));
                glow.addColorStop(1, shade([12, 40, 48], lamp));
                disc(5.35, shade([74, 28, 22], lamp));
                disc(4.75, shade([210, 150, 70], lamp));
                disc(4.68, glow);
                [[4.27, '#c23c2c'], [4.19, '#e0662d'], [4.1, '#f2a93b'], [4.02, glow]].forEach(function (r) { disc(r[0], r[1]); });
                dice.map(function (d, i) { return { d: d, mine: i < 3 }; }).sort(function (a, b) { return b.d.p[1] - a.d.p[1]; }).forEach(function (x) { flatDie(g, cam, x.d, x.mine); });
                return true;
            },
            dispose: function () {}
        };
    }

    // Three dice on a small canvas, for the door in the cantina.
    function still(g, w, h) {
        const cam = lens(w * 3.6, h * 3.6);
        const at = function (p) { const c = cam.at(p); return [c[0] - w * 1.3, c[1] - h * 1.62, c[2]]; };
        [[-0.95, 0.35, 5, 0.3], [1.05, 0.4, 2, -0.5], [0.1, -0.2, 6, 0.12]].forEach(function (d, i) {
            flatDie(g, { at: at }, { p: [d[0], d[1], HALF], q: qMul(qZ(d[3]), qArc(NORMALS[d[2]], [0, 0, 1])) }, i !== 1);
        });
    }

    // ==== the screen ===================================================================================================

    const RING = { keep: [1, 0.62, 0.16, 0.95], look: [0.95, 0.9, 0.75, 0.4], win: [1, 0.72, 0.22, 2.4], lose: [1, 0.16, 0.08, 1.7], tie: [0.9, 0.85, 0.7, 1.1] };

    function resting() { return [1, 2, 3, 4, 5, 6].map(function (v, i) { return placed(i, v); }); }

    function create(ctx) {
        const G = ST.screensG;
        const L = ST.screensLife;
        const el = ctx.el;
        const t = ctx.t;
        const st = {
            shown: false, world: null, dock: null, phase: 'stake', stake: 0, game: null, keep: [false, false, false], hover: -1, seen: 0, dirty: false, small: false,
            dice: resting(), painter: null, lamp: 1, fine: 2, scale: 1, skip: null, rival: null, focus: null
        };

        const them = el('p', { className: 'stt-dice__hand stt-dice__hand--them' });
        const you = el('p', { className: 'stt-dice__hand stt-dice__hand--you' });
        const seat = el('div', { className: 'stt-dice__rival' });
        const speech = el('p', { className: 'stt-dice__speech', attrs: { 'aria-live': 'polite' } });
        const left = el('p', { className: 'stt-dice__left' });
        const table = el('div', { className: 'stt-dice__table', attrs: { 'aria-hidden': 'true' } });
        const coins = G.canvas(ctx, 10, 10, 'stt-dice__coins');
        const hold = el('div', { className: 'stt-dice__hold', attrs: { role: 'group', 'aria-label': t(KEY + 'you') } });
        const panel = el('div', { className: 'stt-dice__panel stt-scroll' });
        const money = el('p', { className: 'stt-dice__money' });
        const upBtn = ctx.kit.button({ labelKey: KEY + 'leave', kind: 'ghost', size: 'sm', onClick: function () { ctx.actions.closeOverlay(); } });
        const sh = L.shell(ctx, {
            name: 'dice', labelKey: KEY + 'title', onKey: onKey, onEscape: function () { if (st.skip) st.skip(); else ctx.actions.closeOverlay(); },
            children: el('div', { className: 'stt-dice' }, [
                el('section', { className: 'stt-dice__scene' }, [
                    el('div', { className: 'stt-dice__room', attrs: { 'aria-hidden': 'true' } }), seat, table, coins.el,
                    el('header', { className: 'stt-dice__head' }, [el('h2', { className: 'stt-life__title', text: t(KEY + 'title') }), left]),
                    speech, them, you, hold
                ]),
                el('section', { className: 'stt-dice__side' }, [panel, el('p', { className: 'stt-dice__rule', text: t(KEY + 'rule') }), el('footer', { className: 'stt-dice__foot' }, [money, upBtn])])
            ])
        });
        const scene = sh.root.querySelector('.stt-dice__scene');
        const room = L.picture(ctx, 'stt-dice__roompic', sh.signal);
        sh.root.querySelector('.stt-dice__room').appendChild(room.el);
        const people = L.faces(ctx);
        let face = null;
        scene.addEventListener('click', function () { if (st.skip) st.skip(); }, { signal: sh.signal });

        const holders = [0, 1, 2].map(function (i) {
            const tag = el('span', { className: 'stt-die__tag' });
            const b = el('button', {
                className: 'stt-die', attrs: { type: 'button', 'aria-keyshortcuts': String(i + 1) }, signal: sh.signal,
                on: {
                    click: function () { toggle(i); }, pointerenter: function () { look(i); }, pointerleave: function () { look(-1); },
                    focus: function () { look(i); }, blur: function () { look(-1); }
                }
            }, tag);
            hold.appendChild(b);
            return { b: b, tag: tag };
        });

        // ---- drawing ----

        function paint() {
            if (!st.shown || !st.painter) return;
            const w = scene.clientWidth, h = scene.clientHeight;
            if (!(w > 0) || !(h > 0)) return;
            const dpr = Math.min(2, root.devicePixelRatio || 1);
            if (!st.painter.draw(st.dice, w, h, dpr * st.scale, dpr > 1.4 ? 1 : st.fine, st.lamp)) usePainter(true);
        }

        // plain: the graphics card gave up (or never was there): the 2D table on a fresh canvas
        function usePainter(plain) {
            if (st.painter) st.painter.dispose();
            L.clear(table);
            let canvas = el('canvas', { className: 'stt-dice__canvas' });
            st.painter = plain ? null : L.safe(function () { return glPainter(canvas); }, null);
            if (!st.painter) {
                canvas = el('canvas', { className: 'stt-dice__canvas' });
                st.painter = flatPainter(canvas);
            } else {
                canvas.addEventListener('webglcontextlost', function (ev) { ev.preventDefault(); if (st.shown) usePainter(true); }, { signal: sh.signal, once: true });
            }
            table.appendChild(canvas);
            table.dataset.painter = st.painter.ray ? 'ray' : 'flat';
            paint();
        }

        function marks() {
            const end = st.phase === 'done' && st.game ? st.game.result : '';
            st.dice.forEach(function (d, i) {
                const mine = i < 3;
                if (st.phase === 'keep') d.mark = !mine ? null : (st.keep[i] ? RING.keep : (st.hover === i ? RING.look : null));
                else d.mark = end && (end === 'tie' || (end === 'win') === mine) ? RING[end] : null;
            });
        }

        function look(i) {
            st.hover = i;
            if (st.phase !== 'keep') return;
            marks();
            paint();
        }

        // Lays the labels and the invisible buttons over the dice.
        function lay() {
            const w = scene.clientWidth, h = scene.clientHeight;
            if (!(w > 0) || !(h > 0)) return;
            const cam = lens(w, h);
            const small = w < 460;
            if (small !== st.small) {
                st.small = small;
                scene.dataset.small = small ? 'yes' : 'no';
                if (st.phase === 'keep') render();
            }
            holders.forEach(function (x, i) {
                const c = cam.at(slot(i));
                const size = Math.round(c[2] * 1.5);
                x.b.style.left = Math.round(c[0] - size / 2) + 'px';
                x.b.style.top = Math.round(c[1] - size / 2) + 'px';
                x.b.style.width = size + 'px';
                x.b.style.height = size + 'px';
            });
            const a = cam.at([0, ROW.them + HALF, 1]);
            const b = cam.at([0, ROW.you + HALF, 1]);
            them.style.left = you.style.left = Math.round(a[0]) + 'px';
            them.style.top = Math.round(a[1] - 20) + 'px';
            you.style.top = Math.round(b[1] - 22) + 'px';
            coins.resize(w, h);
        }

        // ---- throwing ----

        function throwNow(free, values, then) {
            const way = throwDice(free, values, Math.random);
            const old = st.dice.slice();
            const lift = st.game && st.seen ? SCOOP : 0;
            const total = lift + way.seconds;
            let rolled = false;
            let last = L.nowMs();
            let slow = 0;
            const pose = function (s) {
                free.forEach(function (i) {
                    if (s < lift) {
                        // the hand takes the dice off the table
                        const k = s / lift;
                        const o = old[i];
                        st.dice[i] = { p: [o.p[0] * (1 - 0.3 * k), o.p[1] + (i < 3 ? -4.6 : 7) * k * k, o.p[2] + 2.4 * k], q: o.q };
                    } else st.dice[i] = way.at(i, s - lift);
                });
            };
            const end = function () { st.skip = null; pose(total); then(); };
            st.skip = function () { sh.clock.stop(); end(); };
            sh.clock.run(total * 1000, function (k) {
                const now = L.nowMs();
                slow = slow * 0.8 + (now - last) * 0.2;
                last = now;
                // a slow graphics card gets a coarser picture while the dice move
                if (slow > 30 && st.fine > 1) { st.fine = 1; slow = 0; } else if (slow > 34 && st.scale > 0.6) { st.scale = Math.max(0.6, st.scale - 0.15); slow = 0; }
                if (!rolled && k * total >= lift) {
                    rolled = true;
                    G.play(ctx, 'dice_roll');
                }
                pose(k * total);
                paint();
            }, end);
        }

        function go(free, values, then) {
            st.seen += 1;
            if (!G.motion(ctx)) {
                G.play(ctx, 'dice_roll');
                free.forEach(function (i) { st.dice[i] = placed(i, values[i]); });
                then();
            } else throwNow(free, values, then);
        }

        // ---- the panel ----

        function say(ref, mood) {
            speech.textContent = ref ? ctx.text(ref) : '';
            speech.hidden = !speech.textContent;
            if (!face) return;
            face.setMood(mood || 'neutral');
            if (ref) face.talk(1500);
        }

        function odds(c) {
            const part = function (name, v) { return el('i', { className: 'stt-odds__' + name, style: { 'flex-grow': String(Math.round(v * 1000)) } }); };
            return el('span', { className: 'stt-odds', attrs: { 'aria-hidden': 'true' } }, [part('win', c.win), part('tie', c.tie), part('lose', c.lose)]);
        }

        function stakeRow(cr, win) {
            return el('dl', { className: 'stt-dice__pot' }, [
                el('div', null, [el('dt', { text: t(KEY + 'stake') }), el('dd', { text: ctx.fill(KEY + 'ui.cr', { cr: { cr: cr } }) })]),
                el('div', null, [el('dt', { text: t(KEY + 'ui.win') }), el('dd', { className: 'stt-is-good', text: ctx.fill(KEY + 'ui.cr', { cr: { cr: win } }) })])
            ]);
        }

        function button(labelKey, kind, id, onClick) {
            const b = ctx.kit.button({ labelKey: labelKey, kind: kind, size: 'lg', silent: true, onClick: onClick });
            b.dataset.act = id;
            return b;
        }

        function limits() { return ST.dice.limits(st.world, st.dock.id); }

        function panelStake() {
            const l = limits();
            const open = l.stakes.filter(function (s) { return s.ok; });
            if (!open.some(function (s) { return s.cr === st.stake; })) st.stake = open.length ? open[0].cr : 0;
            const now = l.stakes.find(function (s) { return s.cr === st.stake; });
            const shut = l.stakes.find(function (s) { return !s.ok; });
            panel.appendChild(el('h3', { className: 'stt-dice__step', text: t(KEY + 'stake') }));
            if (!l.ok) {
                panel.appendChild(el('p', { className: 'stt-dice__note', text: ctx.text(l.text) }));
                return;
            }
            panel.appendChild(el('div', { className: 'stt-dice__chips', attrs: { role: 'group', 'aria-label': t(KEY + 'stake') } }, l.stakes.map(function (s, i) {
                return el('button', {
                    className: ['stt-chip', s.cr === st.stake ? 'stt-is-on' : null],
                    attrs: { type: 'button', disabled: !s.ok, 'aria-pressed': s.cr === st.stake ? 'true' : 'false', 'aria-label': ctx.fill(KEY + 'ui.cr', { cr: { cr: s.cr } }), title: s.ok ? ctx.fill(KEY + 'stake_win', { cr: { cr: s.win } }) : ctx.text(s.text) },
                    data: { step: i, act: 'chip' + s.cr }, signal: sh.signal,
                    on: { click: function () { G.play(ctx, 'click'); st.stake = s.cr; st.focus = 'chip' + s.cr; render(); } }
                }, el('span', { text: ctx.fmt.num(s.cr, 0) }));
            })));
            if (now) panel.appendChild(stakeRow(now.cr, now.win));
            panel.appendChild(button(KEY + 'start', 'primary', 'start', begin));
            panel.appendChild(el('p', { className: 'stt-dice__small', text: ctx.fill(KEY + 'house', { n: Math.round(ST.dice.K.CUT * 100) }) }));
            if (shut) panel.appendChild(el('p', { className: 'stt-dice__small', text: ctx.text(shut.text) }));
        }

        function choice(labelKey, id, c, best, can, fn) {
            const pct = c ? ctx.fill(KEY + 'odds', { pct: { pct: c.win } }) : t(KEY + 'ui.pick_one');
            return el('button', {
                className: ['stt-choose', best ? 'stt-is-best' : null], signal: sh.signal, on: { click: function () { if (can) fn(); } },
                attrs: { type: 'button', disabled: !can, 'aria-label': t(labelKey) + '. ' + pct }, data: { act: id }
            }, [el('strong', { text: t(labelKey) }), c ? odds(c) : null, el('span', { text: pct })]);
        }

        function panelKeep() {
            const g = st.game;
            const h = ST.dice.hint(g);
            const all = h.keep.every(Boolean);
            const every = st.keep.every(Boolean);
            panel.appendChild(el('h3', { className: 'stt-dice__step', text: t(KEY + 'choose') }));
            panel.appendChild(stakeRow(g.stake, Math.floor(g.stake * (1 - ST.dice.K.CUT) + 1e-9)));
            panel.appendChild(choice(KEY + 'reroll', 'reroll', every ? null : ST.dice.chance(g, st.keep), !all, !every, function () { decide(st.keep); }));
            panel.appendChild(choice(KEY + 'stand', 'stand', ST.dice.chance(g, [true, true, true]), all, true, function () { decide([true, true, true]); }));
            panel.appendChild(el('p', { className: 'stt-dice__note', text: ctx.text(h.text) }));
        }

        function panelRoll() {
            const g = st.game;
            panel.appendChild(el('h3', { className: 'stt-dice__step', text: t(KEY + 'ui.rolling') }));
            panel.appendChild(stakeRow(g.stake, Math.floor(g.stake * (1 - ST.dice.K.CUT) + 1e-9)));
            panel.appendChild(el('p', { className: 'stt-dice__small', text: t(KEY + 'ui.skip') }));
        }

        function panelDone() {
            const g = st.game;
            const again = function () {
                G.play(ctx, 'click');
                Object.assign(st, { phase: 'stake', focus: 'start', lamp: 1 });
                render();
            };
            const big = el('p', { className: 'stt-dice__result', data: { result: g.result }, text: ctx.text(g.text) });
            panel.appendChild(big);
            panel.appendChild(el('p', { className: 'stt-dice__why', text: ctx.text(g.why) }));
            if (limits().ok) panel.appendChild(button(KEY + 'again', 'primary', 'again', again));
            else panel.appendChild(el('p', { className: 'stt-dice__note', text: ctx.text(limits().text) }));
            return big;
        }

        function purse(from) {
            const to = st.world.player.credits;
            const ref = { key: 'startrader.comm.you_have', params: { credits: { cr: to } } };
            if (from === undefined || from === to || !G.motion(ctx)) {
                money.textContent = ctx.text(ref);
                return;
            }
            sh.clock.run(900, function (k) { money.textContent = ctx.text({ key: ref.key, params: { credits: { cr: Math.round(from + (to - from) * k) } } }); }, function () { money.textContent = ctx.text(ref); });
        }

        function render() {
            if (!st.shown) return;
            const g = st.game;
            const l = limits();
            const held = sh.active();
            const act = st.focus || (held && panel.contains(held) ? held.dataset.act : null);
            const table_ = st.phase === 'keep' || st.phase === 'done';
            st.focus = null;
            sh.root.dataset.phase = st.phase;
            L.clear(panel);
            let big = null;
            if (st.phase === 'stake') panelStake();
            else if (st.phase === 'keep') panelKeep();
            else if (st.phase === 'done') big = panelDone();
            else panelRoll();
            left.textContent = ctx.fill(KEY + 'left', { n: l.left });
            them.hidden = you.hidden = !table_;
            if (table_) {
                them.textContent = ctx.fill(KEY + 'them', { name: st.rival.name }) + ': ' + ctx.text(g.hands.them.text);
                you.textContent = t(KEY + 'you') + ': ' + ctx.text(g.hands.you.text);
            }
            hold.hidden = st.phase !== 'keep';
            if (st.phase === 'keep') {
                holders.forEach(function (x, i) {
                    x.b.setAttribute('aria-pressed', st.keep[i] ? 'true' : 'false');
                    x.b.setAttribute('aria-label', ctx.fill(KEY + 'ui.die', { n: g.you[i] }));
                    x.tag.textContent = t(KEY + (st.keep[i] ? (st.small ? 'ui.kept_short' : 'kept') : (st.small ? 'ui.fresh_short' : 'ui.fresh')));
                });
            }
            marks();
            paint();
            if (act) {
                const next = panel.querySelector('[data-act="' + act + '"]:not([disabled])') || panel.querySelector('.stt-is-best:not([disabled])') || panel.querySelector('.stt-btn, .stt-choose:not([disabled])');
                L.focus(next || upBtn);
            }
            return big;
        }

        // ---- the game ----

        function told() {
            if (!st.dirty) return;
            st.dirty = false;
            ctx.actions.changed('dice');
        }

        function begin() {
            const r = ST.dice.start(st.world, st.dock.id, st.stake);
            if (!r.ok) {
                G.play(ctx, 'error');
                G.toast(ctx, ctx.text(r.text), 'warn');
                render();
                return;
            }
            G.play(ctx, 'click');
            // saved with the stake on the table: loading the game does not show the throws in advance
            ctx.actions.autosave('dice');
            Object.assign(st, { game: r.game, dirty: true, phase: 'roll' });
            purse();
            render();
            L.focus(sh.root);
            go([0, 1, 2, 3, 4, 5], r.game.you.concat(r.game.them), function () {
                Object.assign(st, { keep: ST.dice.hint(st.game).keep, phase: 'keep', focus: 'best' });
                render();
            });
        }

        function toggle(i) {
            if (st.phase !== 'keep') return;
            G.play(ctx, 'click');
            st.keep[i] = !st.keep[i];
            render();
        }

        function decide(keep) {
            if (st.phase !== 'keep') return;
            const from = st.world.player.credits;
            G.play(ctx, 'click');
            ST.dice.reroll(st.world, st.game, keep);
            ctx.actions.autosave('dice');
            st.dirty = true;
            const g = st.game;
            const free = [0, 1, 2].filter(function (i) { return !g.keep[i]; }).concat([3, 4, 5].filter(function (i) { return !g.keepThem[i - 3]; }));
            st.phase = 'roll';
            render();
            L.focus(sh.root);
            if (free.length) go(free, g.you.concat(g.them), function () { payoff(from); });
            else payoff(from);
        }

        function payoff(from) {
            const g = st.game;
            Object.assign(st, { phase: 'done', focus: 'again', lamp: g.result === 'lose' ? 0.72 : 1 });
            const big = render();
            const cr = g.text && g.text.params ? g.text : null;
            if (big && cr && G.motion(ctx) && g.result !== 'tie') L.countIn(ctx, sh.clock, big, cr, 800);
            G.play(ctx, g.result === 'lose' ? 'dice_lose' : (g.result === 'win' ? 'dice_win' : 'buy'));
            if (g.result === 'win' && G.motion(ctx)) L.coins(sh.clock, coins, 0.72);
            say(g.line, g.result === 'win' ? 'annoyed' : (g.result === 'lose' ? 'pleased' : 'neutral'));
            purse(from);
            told();
        }

        // ---- keys ----

        function onKey(ev) {
            const k = ev.key;
            if (ev.repeat) return true;
            if (st.skip) {
                if (k === 'Enter' || k === ' ') st.skip();
                return k !== 'Escape';
            }
            if (st.phase === 'keep' && /^[1-3]$/.test(k)) {
                toggle(Number(k) - 1);
                return true;
            }
            const at = sh.active();
            const own = holders.map(function (x) { return x.b; });
            if (st.phase === 'keep' && own.indexOf(at) >= 0 && (k === 'ArrowLeft' || k === 'ArrowRight')) return sh.walk(ev, own, 1);
            const list = (st.phase === 'keep' ? own : []).concat(Array.prototype.slice.call(panel.querySelectorAll('button:not([disabled])')), [upBtn]);
            if (at && at.classList.contains('stt-chip') && /^Arrow(Left|Right)$/.test(k)) return sh.walk(ev, list.filter(function (b) { return b.classList.contains('stt-chip'); }), 1);
            return sh.walk(ev, list, 1);
        }

        // ---- screen interface ----

        const again = G.scheduler(function () { if (st.shown) { lay(); paint(); } }, sh.signal);
        G.observe(scene, again, sh.signal);

        function show() {
            const world = ctx.world();
            const dock = ctx.dock ? ctx.dock() : null;
            if (!world || !dock) throw new Error('no table');
            sh.remember();
            Object.assign(st, { shown: true, world: world, dock: dock, game: null, phase: 'stake', seen: 0, lamp: 1, dirty: false, skip: null, dice: resting() });
            st.rival = limits().rival;
            room.set(ST.screens.crew.roomArt(ctx));
            people.clear();
            L.clear(seat);
            face = null;
            if (st.rival) {
                face = people.add(st.rival.char, 300, 'bust', 'neutral', st.rival.name);
                seat.appendChild(face.root);
                say(st.rival.line, 'neutral');
            }
            st.focus = 'start';
            usePainter(false);
            lay();
            purse();
            render();
        }

        function hide() {
            if (!st.shown) return;
            const g = st.game;
            const open = !!g && (g.phase === 'keep' || !!st.skip);
            if (g && g.phase === 'keep') {
                L.safe(function () { ST.dice.finish(st.world, g); });
                ctx.actions.autosave('dice');
                st.dirty = true;
            }
            // whoever gets up in the middle of a throw still hears how it ended
            if (open && g.text) G.toast(ctx, ctx.text(g.text), g.result === 'lose' ? 'warn' : 'good');
            Object.assign(st, { shown: false, skip: null });
            sh.clock.stop();
            told();
            if (st.painter) st.painter.dispose();
            Object.assign(st, { painter: null, game: null, world: null });
            L.clear(table);
            people.clear();
            face = null;
            sh.restore();
        }

        return {
            root: sh.root, show: show, hide: hide, refresh: function () { if (st.shown && st.phase === 'stake') { purse(); render(); } }, key: sh.key,
            dispose: function () { hide(); sh.dispose(); }
        };
    }

    ST.screens.dice = { create: create, still: still, throwDice: throwDice, topOf: topOf, turn: qTurn, NORMALS: NORMALS };
})(typeof window !== 'undefined' ? window : globalThis);
