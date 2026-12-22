// Celebration effects: spark streaks, fireworks, rings that lie on the lane, the light column out
// of the cup and the flashes. Each family is one draw call with preallocated buffers.
import * as THREE from 'three';

const between = (a, b) => a + Math.random() * (b - a);
const tint = new THREE.Color(), hsl = { h: 0, s: 0, l: 0 };

// Premultiplied output: rgb may exceed alpha, so one draw both covers (readable on snow and sand) and glows.
function premultiplied(options) {
    return new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide,
        blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
        ...options
    });
}

const STREAK_VERT = `attribute vec3 golfHead; attribute vec3 golfTail; attribute vec3 golfColor; attribute vec3 golfShape;
uniform float golfScale; uniform float golfHeight; uniform float golfAspect;
varying vec3 vColor; varying vec4 vLine; varying vec2 vLight;
void main() {
    vec4 head = projectionMatrix * modelViewMatrix * vec4(golfHead, 1.0);
    vec4 tail = projectionMatrix * modelViewMatrix * vec4(golfHead + golfTail, 1.0);
    vec2 aspect = vec2(golfAspect, 1.0);
    vec2 h = head.xy / head.w * aspect, t = tail.xy / tail.w * aspect;
    vec2 span = h - t; float len = length(span);
    vec2 dir = len > 1e-5 ? span / len : vec2(0.0, 1.0);
    float radius = max(1.3, golfShape.x * golfScale / max(0.1, head.w));
    float r = radius * 2.0 / golfHeight;
    vec4 end = position.x > 0.5 ? head : tail;
    vec2 p = (position.x > 0.5 ? h + dir * r : t - dir * r) + vec2(-dir.y, dir.x) * position.y * r;
    float pixels = len * golfHeight * 0.5;
    vLine = vec4(position.x > 0.5 ? pixels + radius : -radius, position.y * radius, pixels, radius);
    vColor = golfColor; vLight = golfShape.yz;
    gl_Position = vec4(p / aspect * end.w, end.z, end.w);
    if (head.w < 0.2 || golfShape.y <= 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}`;
// A tapered streak: hot core at the head, saturated body, darker rim for contrast on bright ground.
const STREAK_FRAG = `varying vec3 vColor; varying vec4 vLine; varying vec2 vLight;
void main() {
    float along = vLine.x, len = vLine.z;
    // A negative heat marks a rocket trail segment: even along its length, so the segments join into one line.
    float k = len > 1.0 && vLight.y >= 0.0 ? clamp(along / len, 0.0, 1.0) : 1.0;
    float radius = vLine.w * mix(0.3, 1.0, k);
    float d = length(vec2(along - clamp(along, 0.0, len), vLine.y)) / radius;
    float body = 1.0 - smoothstep(0.55, 1.0, d);
    float core = (1.0 - smoothstep(0.0, 0.6, d)) * k * k * k * abs(vLight.y);
    float alpha = body * mix(0.08, 1.0, k * sqrt(k)) * vLight.x;
    // Trail segments have butt ends and no dark rim, or every joint would show as a bead.
    if (alpha < 0.004 || (vLight.y < 0.0 && (along < 0.0 || along >= len))) discard;
    vec3 color = vColor * (vLight.y < 0.0 ? 1.1 : mix(1.15, 0.5, smoothstep(0.3, 0.9, d)));
    // Converted before it is weighted: the low tier encodes to sRGB right here.
    gl_FragColor = vec4(color + vec3(1.0, 0.92, 0.72) * core * vLight.x / alpha, alpha * 0.86);
    #include <colorspace_fragment>
    gl_FragColor.rgb *= alpha;
}`;

// Sparks as streaks along their flight. `trail` is the tail in seconds of velocity; a negative trail keeps a fixed tail.
export function createStreaks(max, uniforms) {
    const geometry = new THREE.InstancedBufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute([0, -1, 0, 1, -1, 0, 1, 1, 0, 0, 1, 0], 3));
    geometry.setIndex([0, 1, 2, 0, 2, 3]);
    const attribute = () => new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3).setUsage(THREE.DynamicDrawUsage);
    const head = attribute(), tail = attribute(), color = attribute(), shape = attribute();
    geometry.setAttribute('golfHead', head); geometry.setAttribute('golfTail', tail); geometry.setAttribute('golfColor', color); geometry.setAttribute('golfShape', shape);
    geometry.instanceCount = 0;
    const material = premultiplied({ uniforms, vertexShader: STREAK_VERT, fragmentShader: STREAK_FRAG });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.frustumCulled = false; mesh.renderOrder = 5; mesh.visible = false;
    // velocity, fixed tail, colour, then: life, span, drag, gravity, width, trail, delay, hot, twinkle phase
    const velocity = new Float32Array(max * 3), fixed = new Float32Array(max * 3), rgb = new Float32Array(max * 3), STRIDE = 9;
    const state = new Float32Array(max * STRIDE);
    let count = 0, limit = max;
    function move(from, to) {
        for (let a = 0; a < 3; a++) {
            head.array[to * 3 + a] = head.array[from * 3 + a];
            velocity[to * 3 + a] = velocity[from * 3 + a]; fixed[to * 3 + a] = fixed[from * 3 + a]; rgb[to * 3 + a] = rgb[from * 3 + a];
        }
        for (let a = 0; a < STRIDE; a++) state[to * STRIDE + a] = state[from * STRIDE + a];
    }
    return {
        mesh,
        get count() { return count; },
        setLimit(value) { limit = Math.max(0, Math.min(max, value)); count = Math.min(count, limit); },
        clear() { count = 0; geometry.instanceCount = 0; mesh.visible = false; },
        emit(x, y, z, vx, vy, vz, hex, width, life, drag, gravity, trail, delay = 0, hot = 1, tx = 0, ty = 0, tz = 0) {
            if (count >= limit) return;
            const i = count++, o = i * 3, s = i * STRIDE;
            head.array[o] = x; head.array[o + 1] = y; head.array[o + 2] = z;
            velocity[o] = vx; velocity[o + 1] = vy; velocity[o + 2] = vz; fixed[o] = tx; fixed[o + 1] = ty; fixed[o + 2] = tz;
            tint.set(hex); rgb[o] = tint.r; rgb[o + 1] = tint.g; rgb[o + 2] = tint.b;
            state[s] = life; state[s + 1] = life; state[s + 2] = drag; state[s + 3] = gravity;
            state[s + 4] = width; state[s + 5] = trail; state[s + 6] = delay; state[s + 7] = hot; state[s + 8] = Math.random() * 6.28;
        },
        update(dt) {
            for (let i = 0; i < count; i++) {
                const o = i * 3, s = i * STRIDE;
                if (state[s + 6] > 0) { state[s + 6] -= dt; shape.array[o + 1] = 0; continue; }
                state[s] -= dt;
                if (state[s] <= 0) { move(--count, i); i--; continue; }
                const decay = Math.exp(-state[s + 2] * dt), trail = state[s + 5], left = state[s] / state[s + 1], age = state[s + 1] - state[s];
                velocity[o] *= decay; velocity[o + 1] = velocity[o + 1] * decay - state[s + 3] * dt; velocity[o + 2] *= decay;
                // Sparks cool while they die: green and blue go first, the rest ends as a dim ember.
                const heat = Math.min(1, left / .6);
                // The tail never reaches behind the birth place of a fresh spark.
                const reach = -Math.min(trail, age);
                for (let a = 0; a < 3; a++) {
                    head.array[o + a] += velocity[o + a] * dt;
                    tail.array[o + a] = trail < 0 ? fixed[o + a] : velocity[o + a] * reach;
                    color.array[o + a] = rgb[o + a] * (a === 0 ? .6 + .4 * heat : a === 1 ? .25 + .75 * heat : .35 + .65 * heat);
                }
                // Fades out at the end and twinkles while it does.
                const twinkle = left < .4 && trail >= 0 && trail < .2 ? .55 + .45 * Math.sign(Math.sin(age * 38 + state[s + 8])) : 1;
                shape.array[o] = state[s + 4] * (.45 + .55 * Math.min(1, left * 2));
                shape.array[o + 1] = Math.min(1, left * 2.2) * twinkle;
                shape.array[o + 2] = state[s + 7] * (state[s + 7] < 0 ? left * left : Math.min(1, left * 1.6));
            }
            geometry.instanceCount = count; mesh.visible = count > 0;
            head.needsUpdate = tail.needsUpdate = color.needsUpdate = shape.needsUpdate = true;
        },
        dispose() { geometry.dispose(); material.dispose(); }
    };
}

// World palette made loud: pale confetti colours vanish on snow and sand.
function rocketColors(look) {
    const out = [new THREE.Color(0xffb01f)];
    for (const hex of look.fx.confetti) {
        const color = new THREE.Color(hex);
        color.getHSL(hsl, THREE.SRGBColorSpace);
        if (hsl.s < .35 || out.some(other => other.getHexString() === color.getHexString())) continue;
        out.push(color.setHSL(hsl.h, .95, Math.max(.46, Math.min(.58, hsl.l)), THREE.SRGBColorSpace));
    }
    return out;
}

const RISE = .62;
export const ACE_VOLLEY = Object.freeze([[.05, 'peony'], [.22, 'willow'], [.4, 'peony'], [.95, 'crackle'], [1.15, 'peony'], [1.7, 'willow'], [1.85, 'peony'], [2.05, 'crackle'], [2.9, 'peony'], [3.35, 'willow'], [3.9, 'peony']]);
// A birdie gets two shells of its own, an eagle the same.
export const BIRDIE_VOLLEY = Object.freeze([[.12, 'peony'], [.42, 'crackle']]);
export const WIN_VOLLEY = Object.freeze([[0, 'peony'], [.3, 'willow'], [.65, 'peony'], [1.15, 'crackle'], [1.4, 'peony'], [1.75, 'willow']]);

export function createFireworks(streaks, flash) {
    const rockets = [], from = new THREE.Vector3(), now = new THREE.Vector3(), right = new THREE.Vector3(), forward = new THREE.Vector3();
    let view = null, listener = null, quality = 1;
    // Places the shell where the camera can see it: spread sideways, behind the cup and above it.
    function aim(rocket) {
        const [x, y, z] = rocket.origin, i = rocket.index;
        if (view) {
            right.setFromMatrixColumn(view.matrixWorld, 0); right.y = 0; right.normalize();
            forward.set(right.z, 0, -right.x);
        } else { right.set(1, 0, 0); forward.set(0, 0, -1); }
        const near = rocket.reach;
        const side = [-.8, .9, -.15, .55, -.55, .2, 1, -1][i % 8] * 2.5 * near, deep = [.4, .7, 1.3, 0, 1, .5, -.2, .8][i % 8] * near;
        rocket.apex.set(x, y + (1.1 + [.4, .7, .1, .9][i % 4]) * near, z).addScaledVector(right, side).addScaledVector(forward, deep);
        rocket.start.set(x, y, z).addScaledVector(right, side * .55).addScaledVector(forward, deep * .5);
        rocket.bend.copy(rocket.start).lerp(rocket.apex, .5).addScaledVector(right, side * .25);
        rocket.bend.y = y + 1.1 * near;
        rocket.last.copy(rocket.start);
    }
    function burst(rocket) {
        const { x, y, z } = rocket.apex, hex = rocket.color, k = quality, size = .4 + .6 * rocket.reach;
        flash(x, y, z, hex, (rocket.type === 'willow' ? 4.2 : 5.5) * size);
        listener?.(rocket.apex);
        const sphere = (count, emit) => {
            const n = Math.max(8, Math.round(count * k));
            // An even spiral over the sphere with a little jitter: a round shell without visible rows.
            for (let i = 0; i < n; i++) {
                const u = 1 - 2 * (i + .5) / n + between(-.04, .04), r = Math.sqrt(Math.max(0, 1 - u * u)), a = i * 2.39996 + between(-.15, .15);
                emit(Math.cos(a) * r, u, Math.sin(a) * r, i);
            }
        };
        if (rocket.type === 'willow') {
            sphere(52, (dx, dy, dz) => {
                const v = between(2.6, 3.4) * size;
                streaks.emit(x, y, z, dx * v, dy * v + .6, dz * v, Math.random() < .3 ? 0xffd66b : 0xff8f0a, between(.018, .032), between(1.4, 2.3), 1.7, 1.3, .46, 0, .5);
            });
            return;
        }
        sphere(70, (dx, dy, dz) => {
            const v = between(4.3, 4.9) * size;
            streaks.emit(x, y, z, dx * v, dy * v, dz * v, hex, between(.042, .065), between(.95, 1.5), 2.7, 1.7, .1);
        });
        sphere(18, (dx, dy, dz) => {
            const v = between(1.6, 2.2) * size;
            streaks.emit(x, y, z, dx * v, dy * v, dz * v, 0xffe6a3, between(.03, .045), between(.5, .9), 2.6, 1.2, .08);
        });
        if (rocket.type !== 'crackle') return;
        sphere(42, (dx, dy, dz) => {
            const r = between(.4, 1.6), px = x + dx * r, py = y + dy * r - .35, pz = z + dz * r;
            streaks.emit(px, py, pz, between(-.6, .6), between(-.3, .5), between(-.6, .6), Math.random() < .5 ? 0xfff4d0 : 0xffc04a, between(.05, .085), between(.07, .16), 1, 1, .04, between(.5, 1.15));
        });
    }
    return {
        get pending() { return rockets.length; },
        setView(camera) { view = camera; },
        setQuality(value) { quality = value; },
        onBurst(callback) { listener = callback; },
        clear() { rockets.length = 0; },
        // reach below 1 keeps the shells small and low, for a camera that stays close to the cup.
        launch(origin, volley, look, reach = 1) {
            if (rockets.length > 24) return;
            const colors = rocketColors(look);
            volley.forEach(([delay, type], index) => rockets.push({ delay, type, index, origin, reach, time: 0, aimed: false, color: colors[index % colors.length], start: new THREE.Vector3(), apex: new THREE.Vector3(), bend: new THREE.Vector3(), last: new THREE.Vector3() }));
        },
        update(dt) {
            for (let i = rockets.length - 1; i >= 0; i--) {
                const rocket = rockets[i];
                rocket.time += dt;
                if (rocket.time < rocket.delay) continue;
                if (!rocket.aimed) { rocket.aimed = true; aim(rocket); }
                const t = Math.min(1, (rocket.time - rocket.delay) / RISE), u = 1 - (1 - t) * (1 - t), v = 1 - u;
                // Quadratic curve; a wobble keeps the climb from looking ruled.
                now.set(0, 0, 0).addScaledVector(rocket.start, v * v).addScaledVector(rocket.bend, 2 * v * u).addScaledVector(rocket.apex, u * u);
                now.x += Math.sin(t * 17 + rocket.index) * .035 * (1 - t); now.z += Math.cos(t * 13 + rocket.index) * .035 * (1 - t);
                from.copy(rocket.last).sub(now);
                // The tail is the path itself: short segments that stay behind and die out.
                streaks.emit(now.x, now.y, now.z, 0, 0, 0, 0xffa52e, .02, .42, 0, 0, -1, 0, -.8, from.x, from.y, from.z);
                streaks.emit(now.x, now.y, now.z, 0, 0, 0, 0xfff1c0, .07, .02, 0, 0, 0);
                if (Math.random() < dt * 60) streaks.emit(now.x, now.y, now.z, between(-.5, .5), between(-.6, .2), between(-.5, .5), 0xffb53d, .022, between(.25, .55), 1.5, 3.5, .07);
                rocket.last.copy(now);
                if (t >= 1) { burst(rocket); rockets.splice(i, 1); }
            }
        }
    };
}

const RINGS = 3, SEGMENTS = 72, ROWS = 4, PROBE_ANGLES = 36, PROBE_RADII = 8;
const RING_VERT = `attribute vec3 golfRing; attribute vec4 golfTint; varying vec3 vRing; varying vec4 vTint;
void main() { vRing = golfRing; vTint = golfTint; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
// golfRing: angle, 0 inner .. 1 outer edge, lane coverage. Sharp inside, soft outside, a little grain.
const RING_FRAG = `varying vec3 vRing; varying vec4 vTint;
void main() {
    float v = vRing.y;
    float grain = 0.82 + 0.18 * sin(vRing.x * 23.0 + v * 5.0) * sin(vRing.x * 41.0 - v * 9.0 + 1.7);
    float band = smoothstep(0.0, 0.1, v) * (1.0 - smoothstep(0.2, 1.0, v));
    float line = smoothstep(0.02, 0.1, v) * (1.0 - smoothstep(0.14, 0.3, v));
    float alpha = (band * 0.75 + line * 0.5) * grain * vTint.a * clamp(vRing.z * 2.0 - 1.0, 0.0, 1.0);
    if (alpha < 0.004) discard;
    gl_FragColor = vec4(vTint.rgb * 1.1 + vec3(line * 0.45), alpha * 0.6);
    #include <colorspace_fragment>
    gl_FragColor.rgb *= alpha;
}`;

// Expanding rings that lie on the floor: the heights under a ring are probed once when it starts,
// and where there is no floor (off the lane) it is not drawn.
export function createRings() {
    const vertices = RINGS * (SEGMENTS + 1) * ROWS;
    const geometry = new THREE.BufferGeometry();
    const attribute = size => new THREE.BufferAttribute(new Float32Array(vertices * size), size).setUsage(THREE.DynamicDrawUsage);
    const position = attribute(3), ring = attribute(3), colour = attribute(4), index = [];
    for (let r = 0; r < RINGS; r++) for (let i = 0; i < SEGMENTS; i++) for (let row = 0; row < ROWS - 1; row++) {
        const a = r * (SEGMENTS + 1) * ROWS + i * ROWS + row, b = a + ROWS;
        index.push(a, b, a + 1, a + 1, b, b + 1);
    }
    geometry.setIndex(index); geometry.setAttribute('position', position); geometry.setAttribute('golfRing', ring); geometry.setAttribute('golfTint', colour);
    const material = premultiplied({ vertexShader: RING_VERT, fragmentShader: RING_FRAG, polygonOffset: true, polygonOffsetFactor: -4 });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.frustumCulled = false; mesh.renderOrder = 3; mesh.visible = false;
    const slots = Array.from({ length: RINGS }, () => ({ live: false, time: 0, duration: 1, size: 1, still: false, x: 0, y: 0, z: 0, color: new THREE.Color(), height: new Float32Array(PROBE_ANGLES * PROBE_RADII), cover: new Uint8Array(PROBE_ANGLES * PROBE_RADII) }));
    let probe = null;
    function write(slot, r) {
        const t = Math.min(1, slot.time / slot.duration), ease = 1 - (1 - t) * (1 - t);
        const radius = slot.live ? (slot.still ? slot.size * .6 : Math.max(.05, slot.size * ease)) : 0;
        const alpha = slot.live ? (slot.still ? Math.sin(Math.PI * t) * .85 : Math.min(1, (1 - t) * 1.5)) : 0;
        const width = .07 + .05 * Math.min(2, slot.size) * (1 - t * .5);
        for (let i = 0; i <= SEGMENTS; i++) {
            const angle = i / SEGMENTS * Math.PI * 2, cos = Math.cos(angle), sin = Math.sin(angle);
            const sector = i / SEGMENTS * PROBE_ANGLES, s0 = Math.floor(sector) % PROBE_ANGLES, s1 = (s0 + 1) % PROBE_ANGLES, sk = sector - Math.floor(sector);
            for (let row = 0; row < ROWS; row++) {
                const v = row === 0 ? 0 : row === 1 ? .16 : row === 2 ? .4 : 1, at = radius + width * (v - .16) * 1.6;
                const band = Math.max(0, Math.min(PROBE_RADII - 1, at / slot.size * PROBE_RADII - 1)), r0 = Math.floor(band), r1 = Math.min(PROBE_RADII - 1, r0 + 1), rk = band - r0;
                const a = s0 * PROBE_RADII + r0, b = s1 * PROBE_RADII + r0, c = s0 * PROBE_RADII + r1, d = s1 * PROBE_RADII + r1;
                const y = (slot.height[a] * (1 - sk) + slot.height[b] * sk) * (1 - rk) + (slot.height[c] * (1 - sk) + slot.height[d] * sk) * rk;
                const cover = (slot.cover[a] * (1 - sk) + slot.cover[b] * sk) * (1 - rk) + (slot.cover[c] * (1 - sk) + slot.cover[d] * sk) * rk;
                const n = r * (SEGMENTS + 1) * ROWS + i * ROWS + row;
                position.setXYZ(n, slot.x + cos * at, y + .014, slot.z + sin * at);
                ring.setXYZ(n, angle, v, cover);
                colour.setXYZW(n, slot.color.r, slot.color.g, slot.color.b, alpha);
            }
        }
    }
    return {
        mesh,
        // ground(x, y, z) returns the floor height under a point, or null beside the lane.
        setGround(value) { probe = value; },
        clear() { for (const slot of slots) slot.live = false; mesh.visible = false; },
        // `free` rings lie flat where they are asked for: on water there is no lane to follow.
        play(x, y, z, hex, still, size = 1.6, duration = .8, free = false) {
            const slot = slots.find(item => !item.live) || slots.reduce((a, b) => b.time / b.duration > a.time / a.duration ? b : a);
            Object.assign(slot, { live: true, time: 0, duration: still ? 1 : duration, size, still, x, y, z });
            slot.color.set(hex);
            for (let s = 0; s < PROBE_ANGLES; s++) for (let r = 0; r < PROBE_RADII; r++) {
                const angle = s / PROBE_ANGLES * Math.PI * 2, at = size * (r + 1) / PROBE_RADII, n = s * PROBE_RADII + r;
                const hit = probe && !free ? probe(x + Math.cos(angle) * at, y, z + Math.sin(angle) * at) : y;
                const on = hit !== null && Math.abs(hit - y) < .7;
                slot.height[n] = on ? hit : y - .15; slot.cover[n] = on ? 1 : 0;
            }
        },
        update(dt) {
            let any = false;
            for (const slot of slots) {
                if (slot.live && (slot.time += dt) >= slot.duration) slot.live = false;
                any ||= slot.live;
            }
            mesh.visible = any;
            if (!any) return;
            slots.forEach(write);
            position.needsUpdate = ring.needsUpdate = colour.needsUpdate = true;
        },
        dispose() { geometry.dispose(); material.dispose(); }
    };
}

const COLUMN_VERT = `attribute float golfPart; varying vec2 vUv; varying float vPart; varying float vFacing;
void main() {
    vUv = uv; vPart = golfPart;
    vec4 eye = modelViewMatrix * vec4(position, 1.0);
    // Faces seen edge-on fade away, so the column has no hard silhouette.
    vFacing = abs(dot(normalize(normalMatrix * normal), normalize(-eye.xyz)));
    gl_Position = projectionMatrix * eye;
}`;
const COLUMN_FRAG = `uniform vec3 golfColor; uniform float golfAlpha; uniform float golfTime; varying vec2 vUv; varying float vPart; varying float vFacing;
void main() {
    float alpha, hot;
    if (vPart < 0.5) {
        float a = vUv.x * 6.2831853, up = vUv.y;
        float streak = 0.62 + 0.38 * sin(a * 7.0 + sin(up * 6.0 - golfTime * 2.2) * 1.4 + golfTime * 0.9) * sin(a * 12.0 - golfTime * 1.6 - up * 3.0);
        float motes = smoothstep(0.86, 1.0, sin(a * 5.0 + 1.3) * sin(up * 17.0 - golfTime * 5.0 + a * 3.0));
        float rise = pow(max(0.0, 1.0 - up), 1.5) * smoothstep(0.0, 0.04, up + 0.02);
        alpha = golfAlpha * pow(vFacing, 2.2) * rise * (streak + motes * 0.7);
        hot = pow(max(0.0, 1.0 - up), 5.0) * 0.35 + motes * 0.3;
    } else {
        // Flare on the rim of the cup: vUv.x runs from the rim outwards.
        float out1 = vUv.x;
        float petals = 0.75 + 0.25 * sin(vUv.y * 6.2831853 * 9.0 + golfTime * 1.5);
        alpha = golfAlpha * (pow(max(0.0, 1.0 - out1), 2.5) * petals + (1.0 - smoothstep(0.0, 0.14, out1)) * 0.6) * smoothstep(0.0, 0.03, out1 + 0.02);
        hot = (1.0 - smoothstep(0.0, 0.2, out1)) * 0.5;
    }
    gl_FragColor = vec4(golfColor * 1.05 + vec3(hot), alpha * 0.45);
    #include <colorspace_fragment>
    gl_FragColor.rgb *= alpha;
}`;

// Soft light column out of the cup with a flare on its rim.
export function createColumn() {
    const wall = new THREE.CylinderGeometry(1.12, .92, 1, 48, 6, true).translate(0, .5, 0);
    const flare = new THREE.RingGeometry(1, 2.7, 48, 1).rotateX(-Math.PI / 2).translate(0, .004, 0);
    const uv = flare.attributes.uv, at = flare.attributes.position;
    for (let i = 0; i < uv.count; i++) {
        const radius = Math.hypot(at.getX(i), at.getZ(i));
        uv.setXY(i, (radius - 1) / 1.7, Math.atan2(at.getZ(i), at.getX(i)) / (Math.PI * 2) + .5);
    }
    const geometry = new THREE.BufferGeometry();
    for (const [name, size] of [['position', 3], ['normal', 3], ['uv', 2]]) {
        const data = new Float32Array((wall.attributes[name].count + flare.attributes[name].count) * size);
        data.set(wall.attributes[name].array); data.set(flare.attributes[name].array, wall.attributes[name].count * size);
        geometry.setAttribute(name, new THREE.BufferAttribute(data, size));
    }
    const part = new Float32Array(geometry.attributes.position.count).fill(1, wall.attributes.position.count);
    geometry.setAttribute('golfPart', new THREE.BufferAttribute(part, 1));
    geometry.setIndex([...wall.index.array, ...Array.from(flare.index.array, i => i + wall.attributes.position.count)]);
    wall.dispose(); flare.dispose();
    const material = premultiplied({ uniforms: { golfColor: { value: new THREE.Color() }, golfAlpha: { value: 0 }, golfTime: { value: 0 } }, vertexShader: COLUMN_VERT, fragmentShader: COLUMN_FRAG, forceSinglePass: true });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.visible = false; mesh.renderOrder = 4;
    let time = 0, duration = 1, radius = .3, height = 2, strength = 1;
    return {
        mesh,
        play(x, y, z, hex, size, tall, seconds, power, delay = 0) {
            mesh.position.set(x, y, z); material.uniforms.golfColor.value.set(hex); material.uniforms.golfAlpha.value = 0; mesh.visible = true;
            time = -delay; radius = size; height = tall; duration = seconds; strength = power;
            mesh.scale.set(radius, .01, radius);
        },
        update(dt) {
            if (!mesh.visible) return;
            time += dt;
            if (time < 0) return;
            const t = Math.min(1, time / duration), grow = 1 - (1 - Math.min(1, time / .35)) ** 3;
            mesh.scale.set(radius * (1 + .25 * t), Math.max(.01, height * grow), radius * (1 + .25 * t));
            const fade = t < .45 ? 1 : 1 - ((t - .45) / .55);
            material.uniforms.golfAlpha.value = strength * Math.min(1, time / .12) * fade * fade;
            material.uniforms.golfTime.value = time;
            if (t >= 1) mesh.visible = false;
        },
        dispose() { geometry.dispose(); material.dispose(); }
    };
}

// Camera-facing flashes. `ring` marks a contact point, `light` washes over the surroundings and
// `core` is the short hot point of a bursting shell.
const FLASH = { ring: { length: .2, opacity: .85 }, light: { length: .5, opacity: .3 }, core: { length: .14, opacity: 1 } };

export function createFlashes(count, kind) {
    const soft = kind !== 'ring';
    const size = 64, data = new Uint8Array(size * size * 4);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
        const d = Math.hypot(x + .5 - size / 2, y + .5 - size / 2) / (size / 2);
        const light = soft ? Math.max(0, 1 - d) ** 2.2 : Math.max(0, 1 - Math.abs(d - .72) / .16) + Math.max(0, 1 - d / .45) ** 2 * .9;
        data.set([255, 255, 255, Math.round(255 * Math.min(1, light))], (y * size + x) * 4);
    }
    const texture = new THREE.DataTexture(data, size, size);
    texture.needsUpdate = true; texture.magFilter = texture.minFilter = THREE.LinearFilter;
    const items = Array.from({ length: count }, () => {
        const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false, depthTest: !soft, blending: THREE.AdditiveBlending }));
        sprite.visible = false; sprite.renderOrder = 6;
        return { sprite, time: 0, reach: 1 };
    });
    let next = 0;
    const { length, opacity } = FLASH[kind];
    return {
        sprites: items.map(item => item.sprite),
        clear() { for (const item of items) item.sprite.visible = false; },
        play(x, y, z, hex, reach) {
            const item = items[next = (next + 1) % items.length];
            item.sprite.position.set(x, y, z); item.sprite.material.color.set(hex); item.sprite.material.opacity = 0;
            item.sprite.visible = true; item.time = 0; item.reach = reach; item.sprite.scale.setScalar(reach * .3);
        },
        update(dt) {
            for (const item of items) {
                if (!item.sprite.visible) continue;
                item.time += dt;
                const t = Math.min(1, item.time / length);
                item.sprite.scale.setScalar(item.reach * (.45 + .55 * Math.sqrt(t)));
                item.sprite.material.opacity = (1 - t) ** (kind === 'light' ? 2 : 1) * opacity;
                if (t >= 1) item.sprite.visible = false;
            }
        },
        dispose() { texture.dispose(); for (const item of items) item.sprite.material.dispose(); }
    };
}
