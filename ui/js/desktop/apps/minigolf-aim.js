// What the player sees while aiming and striking: the flowing aim ribbon with its bounce and end
// marks, the ring around the ball, the pull line, the putter swing and the squash of the ball.
import * as THREE from 'three';

const POWER_GREEN = new THREE.Color(0x14d65c), POWER_YELLOW = new THREE.Color(0xffa800), POWER_RED = new THREE.Color(0xf52208);
const HAZARD_COLOR = new THREE.Color(0xff3d33);
const powerTint = new THREE.Color();
// Saturated stops for the glow on the lane; the pastel stops of the HUD vanish on snow and sand.
function powerColor(value, out = powerTint) {
    if (value <= .5) return out.copy(POWER_GREEN).lerp(POWER_YELLOW, value * 2);
    return out.copy(POWER_YELLOW).lerp(POWER_RED, value * 2 - 1);
}

// Ribbon: one sample every RIBBON_STEP metres of the preview; the half width grows with the power
// and never drops below RIBBON_MIN_PX on screen.
const RIBBON_STEP = .1, RIBBON_MAX = 320, RIBBON_HALF = .095, RIBBON_GROW = .08, RIBBON_MIN_PX = 5, RIBBON_START = .2;
const RING_MIN_PX = 14, END_MIN_PX = 11, BOUNCE_MIN_PX = 8;
// Height of the lane under a preview point (the ball centre) plus a small lift against z-fighting.
const FLOOR = .16, LIFT = .022;

export const SWING_DURATION = .36;
const SWING_IMPACT = .16, PUTTER_GRIP_Y = .82;
const CONTACT = SWING_DURATION * SWING_IMPACT;
const hitStop = strength => .04 + .03 * Math.max(0, Math.min(1, strength));
// Real seconds the ball waits after the click: the putter comes down, then the hit-stop.
export const strikeHold = strength => CONTACT + hitStop(strength);

const RIBBON_VERT = `attribute vec3 golfRib; varying vec3 vRib;
void main() { vRib = golfRib; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
// golfRib: metres along the path, side -1..1, 1 on the rebound after the first rail.
const RIBBON_FRAG = `uniform vec3 uColor; uniform vec3 uHazard; uniform float uLength; uniform float uTime; uniform float uDanger;
varying vec3 vRib;
void main() {
    float side = abs(vRib.y), s = vRib.x;
    float phase = fract((s + side * 0.24 - uTime * 0.95) / 0.62);
    float chevron = smoothstep(0.0, 0.07, phase) * smoothstep(0.42, 0.30, phase) * (1.0 - smoothstep(0.55, 0.68, side));
    float edge = smoothstep(0.60, 0.72, side);
    vec3 color = mix(uColor, uHazard, uDanger * smoothstep(0.55, 0.95, s / max(uLength, 0.001)));
    color *= 1.0 - 0.22 * vRib.z;
    color = mix(color * 0.96, vec3(1.0, 0.98, 0.9), chevron * 0.82);
    color = mix(color, vec3(0.012, 0.02, 0.03), edge);
    float alpha = mix(0.56 + 0.4 * chevron + 0.12 * (1.0 - side), 0.62, edge) * (1.0 - smoothstep(0.86, 1.0, side));
    alpha *= smoothstep(uLength, uLength - 0.9, s) * smoothstep(0.0, 0.12, s - ${RIBBON_START.toFixed(2)} + 0.06) * (1.0 - 0.18 * vRib.z);
    gl_FragColor = vec4(color, alpha);
    #include <colorspace_fragment>
}`;
const MARK_VERT = `varying vec2 vPlane; void main() { vPlane = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
// A soft ring with a dark rim on both sides, so it reads on snow, felt and dark rock alike.
const MARK_FRAG = `uniform vec3 uColor; uniform float uOpacity; uniform float uWidth; uniform float uDot; uniform float uGlow;
varying vec2 vPlane;
void main() {
    float d = length(vPlane);
    float off = abs(d - 0.72);
    float ring = 1.0 - smoothstep(uWidth, uWidth + 0.035, off);
    float rim = (1.0 - smoothstep(uWidth + 0.07, uWidth + 0.14, off)) * (1.0 - ring);
    float halo = uGlow * (1.0 - smoothstep(0.0, 0.28, off));
    float dot = uDot * (1.0 - smoothstep(0.13, 0.2, d));
    float light = max(ring, dot);
    float alpha = max(max(light, rim * 0.55), halo * 0.4) * uOpacity;
    if (alpha < 0.004) discard;
    gl_FragColor = vec4(mix(uColor * (1.0 - rim), mix(uColor, vec3(1.0), 0.35), light), alpha);
    #include <colorspace_fragment>
}`;

// vPlane.x runs -1 (ball) .. 1 (hand), vPlane.y across.
const PULL_FRAG = `uniform vec3 uColor; uniform float uReach; varying vec2 vPlane;
void main() {
    float k = vPlane.x * 0.5 + 0.5, along = k * uReach;
    float cell = (fract(along / 0.27) - 0.5) * 0.27;
    float size = mix(0.115, 0.06, k);
    float d = length(vec2(cell, vPlane.y * 0.14)) / size;
    float bead = 1.0 - smoothstep(0.62, 0.78, d);
    float rim = (1.0 - smoothstep(0.92, 1.1, d)) * (1.0 - bead);
    float alpha = (bead * 0.95 + rim * 0.6) * smoothstep(0.14, 0.26, k);
    if (alpha < 0.004) discard;
    gl_FragColor = vec4(mix(vec3(0.012, 0.02, 0.03), mix(uColor, vec3(1.0), 0.2), bead), alpha);
    #include <colorspace_fragment>
}`;

function createMark({ width = .07, dot = 0, glow = 1 } = {}) {
    const material = new THREE.ShaderMaterial({
        uniforms: { uColor: { value: new THREE.Color() }, uOpacity: { value: 1 }, uWidth: { value: width }, uDot: { value: dot }, uGlow: { value: glow } },
        vertexShader: MARK_VERT, fragmentShader: MARK_FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), material);
    mesh.renderOrder = 2; mesh.visible = false;
    return mesh;
}

export function createAim(parent, pixelsPerMeter) {
    const geometry = new THREE.BufferGeometry();
    const position = new THREE.BufferAttribute(new Float32Array(RIBBON_MAX * 6), 3).setUsage(THREE.DynamicDrawUsage);
    const rib = new THREE.BufferAttribute(new Float32Array(RIBBON_MAX * 6), 3).setUsage(THREE.DynamicDrawUsage);
    const index = [];
    for (let i = 0; i < RIBBON_MAX - 1; i++) { const a = i * 2; index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    geometry.setIndex(index); geometry.setAttribute('position', position); geometry.setAttribute('golfRib', rib); geometry.setDrawRange(0, 0);
    const uniforms = { uColor: { value: new THREE.Color() }, uHazard: { value: HAZARD_COLOR }, uLength: { value: 1 }, uTime: { value: 0 }, uDanger: { value: 0 } };
    const ribbon = new THREE.Mesh(geometry, new THREE.ShaderMaterial({ uniforms, vertexShader: RIBBON_VERT, fragmentShader: RIBBON_FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3 }));
    ribbon.frustumCulled = false; ribbon.renderOrder = 2; ribbon.visible = false;
    const end = createMark({ width: .09, dot: 1 }), bounce = createMark({ width: .08, glow: .6 }), ring = createMark({ width: .042, glow: .8 });
    // The pull band behind the ball while dragging: beads that shrink towards the hand.
    const pull = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(.5, 0, 0), new THREE.ShaderMaterial({
        uniforms: { uColor: { value: new THREE.Color() }, uReach: { value: 1 } }, vertexShader: MARK_VERT, fragmentShader: PULL_FRAG, transparent: true, depthWrite: false, depthTest: false, side: THREE.DoubleSide
    }));
    pull.renderOrder = 3; pull.frustumCulled = false; pull.visible = false;
    parent.add(ribbon, end, bounce, ring, pull);

    // Sampled path: centre x, ground y, z, unit side x/z and metres travelled.
    const centre = new Float32Array(RIBBON_MAX * 3), across = new Float32Array(RIBBON_MAX * 2), along = new Float32Array(RIBBON_MAX), tail = new Uint8Array(RIBBON_MAX);
    const at = new THREE.Vector3();
    let preview = null, dirty = false, count = 0, length = 0;

    function sample() {
        const points = preview.points, contact = preview.contactIndex;
        let n = 0, walked = 0, next = RIBBON_START;
        for (let i = 1; i < points.length && n < RIBBON_MAX; i++) {
            const a = points[i - 1], b = points[i], size = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
            if (size < 1e-6) continue;
            while (n < RIBBON_MAX && (next <= walked + size || (i === points.length - 1 && next - RIBBON_STEP < walked + size - .02))) {
                const k = Math.min(1, (next - walked) / size);
                centre[n * 3] = a[0] + (b[0] - a[0]) * k; centre[n * 3 + 1] = a[1] + (b[1] - a[1]) * k - FLOOR + LIFT; centre[n * 3 + 2] = a[2] + (b[2] - a[2]) * k;
                along[n] = Math.min(next, walked + size); tail[n] = contact >= 0 && i - 1 >= contact ? 1 : 0;
                n++; next += RIBBON_STEP;
            }
            walked += size;
        }
        for (let i = 0; i < n; i++) {
            const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1);
            const dx = centre[b * 3] - centre[a * 3], dz = centre[b * 3 + 2] - centre[a * 3 + 2], size = Math.hypot(dx, dz) || 1;
            across[i * 2] = -dz / size; across[i * 2 + 1] = dx / size;
        }
        count = n; length = n ? along[n - 1] : 0;
    }
    // The camera moves, so the screen-size floor of the width is applied every frame.
    function build(power) {
        const base = RIBBON_HALF + RIBBON_GROW * power;
        for (let i = 0; i < count; i++) {
            const x = centre[i * 3], y = centre[i * 3 + 1], z = centre[i * 3 + 2];
            const half = Math.min(.34, Math.max(base, (RIBBON_MIN_PX + 2.6 * power) / pixelsPerMeter(at.set(x, y, z))));
            const taper = half * (1 - .25 * (length ? along[i] / length : 0));
            const px = across[i * 2] * taper, pz = across[i * 2 + 1] * taper;
            position.setXYZ(i * 2, x + px, y, z + pz); position.setXYZ(i * 2 + 1, x - px, y, z - pz);
            rib.setXYZ(i * 2, along[i], 1, tail[i]); rib.setXYZ(i * 2 + 1, along[i], -1, tail[i]);
        }
        geometry.setDrawRange(0, Math.max(0, (count - 1) * 6));
        position.needsUpdate = true; rib.needsUpdate = true;
    }
    const fit = (mesh, radius, minPx, pulse = 1) => mesh.scale.setScalar(Math.max(radius, minPx / pixelsPerMeter(mesh.position)) * pulse);

    return {
        get count() { return ribbon.visible ? count : 0; },
        // The end of the previewed path, for things that must not stand in front of the line.
        get points() { return ribbon.visible ? preview.points : null; },
        setPreview(result) { preview = result && Array.isArray(result.points) ? result : null; dirty = true; },
        clear() { preview = null; dirty = true; count = 0; ribbon.visible = false; },
        // state: { ball, power, direction, aiming, cancel, hover, pulling, time, motion }
        update(state) {
            const { ball, power, aiming, cancel, time, motion } = state;
            const points = aiming && !cancel && preview?.points?.length >= 2 ? preview.points : null;
            if (points && dirty) { sample(); dirty = false; }
            ribbon.visible = !!points && count > 1;
            const color = powerColor(power);
            if (ribbon.visible) {
                build(power);
                uniforms.uColor.value.copy(color); uniforms.uLength.value = length + .06;
                uniforms.uDanger.value = preview.hazard ? 1 : 0;
                if (motion) uniforms.uTime.value = time;
            }
            end.visible = ribbon.visible && !preview.cup;
            if (end.visible) {
                const last = points[points.length - 1];
                end.position.set(last[0], last[1] - FLOOR + LIFT + .004, last[2]);
                end.material.uniforms.uColor.value.copy(color);
                if (preview.zone === 'teleport') end.material.uniforms.uColor.value.setHex(0x46dcff);
                else if (preview.zone === 'cannon') end.material.uniforms.uColor.value.setHex(0xffaa33);
                else if (preview.hazard) end.material.uniforms.uColor.value.copy(HAZARD_COLOR);
                fit(end, .22, END_MIN_PX, motion ? 1 + (preview.zone || preview.hazard ? .16 : .06) * Math.sin(time * (preview.hazard ? 7 : 3.5)) : 1);
            }
            bounce.visible = ribbon.visible && preview.contactIndex >= 0;
            if (bounce.visible) {
                const hit = points[preview.contactIndex];
                bounce.position.set(hit[0], hit[1] - FLOOR + LIFT + .006, hit[2]);
                bounce.material.uniforms.uColor.value.copy(color);
                fit(bounce, .2, BOUNCE_MIN_PX);
            }
            ring.visible = aiming;
            if (ring.visible) {
                ring.position.set(ball.x, ball.y - FLOOR + .014, ball.z);
                const pulse = (motion ? 1 + .055 * Math.sin(time * 3.2) : 1) * (state.hover ? 1.1 : 1);
                if (cancel) ring.material.uniforms.uColor.value.setHex(0x9fb0a8); else ring.material.uniforms.uColor.value.copy(color);
                ring.material.uniforms.uOpacity.value = cancel ? .45 : state.hover ? 1 : .92;
                fit(ring, cancel ? .34 : .38 + .14 * power, RING_MIN_PX, pulse);
            }
            pull.visible = aiming && !cancel && state.pulling;
            if (pull.visible) {
                const reach = .7 + power * 1.3;
                pull.position.set(ball.x, ball.y - .04, ball.z);
                pull.rotation.y = Math.atan2(state.direction[1], -state.direction[0]);
                pull.scale.set(reach, 1, .28);
                pull.material.uniforms.uReach.value = reach; pull.material.uniforms.uColor.value.copy(color);
            }
        },
        dispose() {
            for (const mesh of [ribbon, end, bounce, ring, pull]) { mesh.removeFromParent(); mesh.geometry.dispose(); mesh.material.dispose(); }
        }
    };
}

// The swing after a shot: putter down to contact, hit-stop, follow-through, and the ball squashed along the shot.
export function createStrike() {
    let time = Infinity, stop = 0, power = .35, hit = null, dir = [0, -1];
    const origin = new THREE.Vector3(), offset = new THREE.Vector3(), squashed = new THREE.Matrix4(), turn = new THREE.Matrix4(), stretch = new THREE.Matrix4(), back = new THREE.Matrix4();
    let shaped = null;
    // Swing clock: stands still for the hit-stop at contact.
    const swingClock = () => time < CONTACT ? time : time < CONTACT + stop ? CONTACT : time - stop;
    const backswing = strength => .08 + strength * .62;
    function release() {
        if (!shaped) return;
        shaped.matrixAutoUpdate = true; shaped.matrixWorldNeedsUpdate = true; shaped = null;
    }
    return {
        get swinging() { return swingClock() < SWING_DURATION; },
        reset() { time = Infinity; hit = null; release(); },
        start(strength, direction, ball, onHit) {
            power = Math.max(.02, Math.min(1, strength)); dir = [direction[0], direction[1]]; origin.copy(ball);
            time = 0; stop = hitStop(power); hit = onHit;
        },
        update(dt, ball) {
            if (time === Infinity) return;
            time += dt;
            if (hit && time >= CONTACT) { const run = hit; hit = null; run(); }
            const since = time - CONTACT;
            if (since < 0 || since > stop + .4) { release(); if (since > SWING_DURATION + stop) time = Infinity; return; }
            // Held flat against the club, then a damped wobble with a small overshoot.
            const after = Math.max(0, since - stop);
            const k = (.14 + .2 * power) * Math.cos(after * 30) * Math.exp(-after * 12);
            const yaw = Math.atan2(dir[0], dir[1]);
            shaped = ball; ball.matrixAutoUpdate = false;
            turn.makeRotationY(yaw); back.makeRotationY(-yaw);
            stretch.makeScale(1 + k * .55, 1 + k * .25, 1 - k);
            squashed.makeTranslation(ball.position.x, ball.position.y, ball.position.z).multiply(turn).multiply(stretch).multiply(back);
            ball.updateMatrix();
            stretch.makeTranslation(-ball.position.x, -ball.position.y, -ball.position.z);
            ball.matrix.premultiply(stretch).premultiply(squashed);
            ball.matrixWorldNeedsUpdate = true;
        },
        // Places the putter behind the ball while aiming (pulled back with the power) or runs the swing.
        pose(putter, { ball, aiming, direction, strength, cancel, reduced, lean }) {
            const swinging = !reduced && this.swinging;
            putter.visible = aiming || swinging;
            if (!putter.visible) return;
            putter.rotation.order = 'YXZ';
            // Open the sightline down the middle of the ball at address.
            putter.rotation.z = lean;
            const facing = swinging ? dir : direction;
            let pitch;
            if (swinging) {
                const u = swingClock() / SWING_DURATION, from = backswing(power), through = -(.18 + power * .52);
                if (u < SWING_IMPACT) { const k = u / SWING_IMPACT; pitch = from * (1 - k * k); }
                else if (u < .62) { const k = (u - SWING_IMPACT) / (.62 - SWING_IMPACT); pitch = through * (1 - (1 - k) * (1 - k)); }
                else { const k = (u - .62) / .38; pitch = through * (1 - .5 * k * k * (3 - 2 * k)); }
            } else pitch = reduced ? 0 : cancel ? .1 : backswing(strength);
            const clear = (swinging ? .24 : .26) + Math.sin(pitch) * PUTTER_GRIP_Y, lift = (1 - Math.cos(pitch)) * PUTTER_GRIP_Y;
            putter.position.copy(swinging ? origin : ball).add(offset.set(-facing[0] * clear, -.13 + lift, -facing[1] * clear));
            putter.rotation.y = Math.atan2(facing[0], facing[1]);
            putter.rotation.x = pitch;
        }
    };
}
