import * as THREE from 'three';
import { TIERS } from './minigolf-looks.js';

const POINT_VERT = `attribute float golfSize; attribute float golfAlpha; attribute vec3 golfColor; uniform float golfScale;
varying vec3 vGolfColor; varying float vGolfAlpha;
void main() {
    vGolfColor = golfColor; vGolfAlpha = golfAlpha;
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = golfSize * golfScale / max(0.1, -mvPosition.z);
    gl_Position = projectionMatrix * mvPosition;
}`;
const POINT_FRAG = `varying vec3 vGolfColor; varying float vGolfAlpha;
void main() {
    vec2 c = gl_PointCoord - 0.5; float d = dot(c, c);
    if (d > 0.25) discard;
    gl_FragColor = vec4(vGolfColor, vGolfAlpha * smoothstep(0.25, 0.04, d));
    #include <colorspace_fragment>
}`;
const TRAIL_POINTS = 34;
const tint = new THREE.Color();
const between = (a, b) => a + Math.random() * (b - a);
const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
const scaledOut = (o, k) => ({ ...o, out: [o.out[0] * k, o.out[1] * k] });

function createPool(max, blending, scale) {
    const geometry = new THREE.BufferGeometry();
    const attribute = (size) => new THREE.BufferAttribute(new Float32Array(max * size), size).setUsage(THREE.DynamicDrawUsage);
    const position = attribute(3), color = attribute(3), size = attribute(1), alpha = attribute(1);
    geometry.setAttribute('position', position); geometry.setAttribute('golfColor', color); geometry.setAttribute('golfSize', size); geometry.setAttribute('golfAlpha', alpha);
    geometry.setDrawRange(0, 0);
    const material = new THREE.ShaderMaterial({ uniforms: { golfScale: scale }, vertexShader: POINT_VERT, fragmentShader: POINT_FRAG, transparent: true, depthWrite: false, blending });
    const points = new THREE.Points(geometry, material);
    points.frustumCulled = false; points.renderOrder = 4;
    const velocity = new Float32Array(max * 3), life = new Float32Array(max), span = new Float32Array(max), base = new Float32Array(max);
    const grow = new Float32Array(max), gravity = new Float32Array(max), drag = new Float32Array(max), opacity = new Float32Array(max);
    let count = 0, limit = max;
    function move(from, to) {
        position.setXYZ(to, position.getX(from), position.getY(from), position.getZ(from));
        color.setXYZ(to, color.getX(from), color.getY(from), color.getZ(from));
        for (let a = 0; a < 3; a++) velocity[to * 3 + a] = velocity[from * 3 + a];
        life[to] = life[from]; span[to] = span[from]; base[to] = base[from]; grow[to] = grow[from]; gravity[to] = gravity[from]; drag[to] = drag[from]; opacity[to] = opacity[from];
    }
    return {
        points,
        get count() { return count; },
        setLimit(value) { limit = Math.max(0, Math.min(max, value)); count = Math.min(count, limit); },
        clear() { count = 0; geometry.setDrawRange(0, 0); },
        emit(x, y, z, vx, vy, vz, hex, sizeValue, lifeValue, g = 0, d = 0, growValue = 0, opacityValue = 1) {
            if (count >= limit) return false;
            const i = count++;
            tint.set(hex);
            position.setXYZ(i, x, y, z); color.setXYZ(i, tint.r, tint.g, tint.b);
            velocity[i * 3] = vx; velocity[i * 3 + 1] = vy; velocity[i * 3 + 2] = vz;
            base[i] = sizeValue; life[i] = span[i] = lifeValue; gravity[i] = g; drag[i] = d; grow[i] = growValue; opacity[i] = opacityValue;
            return true;
        },
        update(dt) {
            for (let i = 0; i < count; i++) {
                life[i] -= dt;
                if (life[i] <= 0) { move(--count, i); i--; continue; }
                const keep = Math.max(0, 1 - drag[i] * dt);
                velocity[i * 3] *= keep; velocity[i * 3 + 1] = velocity[i * 3 + 1] * keep - gravity[i] * dt; velocity[i * 3 + 2] *= keep;
                position.setXYZ(i, position.getX(i) + velocity[i * 3] * dt, position.getY(i) + velocity[i * 3 + 1] * dt, position.getZ(i) + velocity[i * 3 + 2] * dt);
                const t = life[i] / span[i];
                size.setX(i, base[i] * (1 + grow[i] * (1 - t)));
                alpha.setX(i, opacity[i] * Math.min(1, t * 3));
            }
            geometry.setDrawRange(0, count);
            position.needsUpdate = true; color.needsUpdate = true; size.needsUpdate = true; alpha.needsUpdate = true;
        },
        dispose() { geometry.dispose(); material.dispose(); }
    };
}

// Tumbling instanced flakes: confetti by default, wood chips, turf fibres and gold rain with their own style.
function createFlakes(max, { width = .075, height = .045, gravity = 2.4, drag = 1.6, flutter = .6, lifeMin = 2.2, lifeMax = 3.2 } = {}) {
    const mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(width, height), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, transparent: true, depthWrite: false }), max);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); mesh.frustumCulled = false; mesh.count = 0; mesh.renderOrder = 4;
    mesh.setColorAt(0, tint.set(0xffffff));
    const pos = new Float32Array(max * 3), vel = new Float32Array(max * 3), axis = new Float32Array(max * 3), angle = new Float32Array(max), spin = new Float32Array(max), life = new Float32Array(max), phase = new Float32Array(max), size = new Float32Array(max);
    const colors = new Array(max).fill(0xffffff), matrix = new THREE.Matrix4(), quaternion = new THREE.Quaternion(), vector = new THREE.Vector3(), scale = new THREE.Vector3(), turn = new THREE.Vector3();
    let count = 0, limit = max;
    return {
        mesh,
        get count() { return count; },
        setLimit(value) { limit = Math.max(0, Math.min(max, value)); count = Math.min(count, limit); },
        clear() { count = 0; mesh.count = 0; },
        emit(x, y, z, vx, vy, vz, hex, scaled = 1) {
            if (count >= limit) return;
            const i = count++, o = i * 3;
            pos[o] = x; pos[o + 1] = y; pos[o + 2] = z; vel[o] = vx; vel[o + 1] = vy; vel[o + 2] = vz;
            turn.set(between(-1, 1), between(-1, 1), between(-1, 1)).normalize(); axis[o] = turn.x; axis[o + 1] = turn.y; axis[o + 2] = turn.z;
            angle[i] = between(0, Math.PI * 2); spin[i] = between(4, 11); life[i] = between(lifeMin, lifeMax); size[i] = scaled; phase[i] = between(0, 6.28); colors[i] = hex;
        },
        update(dt, elapsed) {
            for (let i = 0; i < count; i++) {
                life[i] -= dt;
                if (life[i] <= 0) {
                    const last = --count;
                    for (let a = 0; a < 3; a++) { pos[i * 3 + a] = pos[last * 3 + a]; vel[i * 3 + a] = vel[last * 3 + a]; axis[i * 3 + a] = axis[last * 3 + a]; }
                    angle[i] = angle[last]; spin[i] = spin[last]; life[i] = life[last]; phase[i] = phase[last]; size[i] = size[last]; colors[i] = colors[last]; i--; continue;
                }
                const keep = Math.max(0, 1 - drag * dt);
                vel[i * 3] = vel[i * 3] * keep + Math.sin(elapsed * 7 + phase[i]) * flutter * dt;
                vel[i * 3 + 1] = vel[i * 3 + 1] * keep - gravity * dt;
                vel[i * 3 + 2] = vel[i * 3 + 2] * keep + Math.cos(elapsed * 6 + phase[i]) * flutter * dt;
                for (let a = 0; a < 3; a++) pos[i * 3 + a] += vel[i * 3 + a] * dt;
                angle[i] += spin[i] * dt;
                quaternion.setFromAxisAngle(vector.fromArray(axis, i * 3), angle[i]);
                const fade = Math.min(1, life[i] * 2);
                matrix.compose(vector.fromArray(pos, i * 3), quaternion, scale.setScalar(fade * size[i]));
                mesh.setMatrixAt(i, matrix); mesh.setColorAt(i, tint.set(colors[i]));
            }
            mesh.count = count;
            mesh.instanceMatrix.needsUpdate = true;
            if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
        },
        dispose() { mesh.geometry.dispose(); mesh.material.dispose(); mesh.dispose(); }
    };
}

function createRing() {
    const mesh = new THREE.Mesh(new THREE.RingGeometry(.86, 1, 64).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
    mesh.visible = false; mesh.renderOrder = 3;
    let time = 0, duration = 0, size = 1, still = false;
    return {
        mesh,
        get progress() { return duration > 0 ? time / duration : 0; },
        play(x, y, z, hex, reduced, maxSize = 1.6, length = .8) {
            mesh.position.set(x, y, z); mesh.material.color.set(hex); mesh.visible = true;
            time = 0; duration = reduced ? 1 : length; size = maxSize; still = reduced;
        },
        update(dt) {
            if (!mesh.visible) return;
            time += dt;
            const t = Math.min(1, time / duration);
            mesh.scale.setScalar(still ? size * .6 : Math.max(.01, size * t));
            mesh.material.opacity = still ? Math.sin(Math.PI * t) * .8 : (1 - t) * .9;
            if (t >= 1) mesh.visible = false;
        },
        dispose() { mesh.geometry.dispose(); mesh.material.dispose(); }
    };
}

function createTrail() {
    const geometry = new THREE.BufferGeometry();
    const position = new THREE.BufferAttribute(new Float32Array(TRAIL_POINTS * 6), 3).setUsage(THREE.DynamicDrawUsage);
    // x: fade along the ribbon, y: side -1..1
    const fade = new THREE.BufferAttribute(new Float32Array(TRAIL_POINTS * 4), 2).setUsage(THREE.DynamicDrawUsage);
    const index = [];
    for (let i = 0; i < TRAIL_POINTS - 1; i++) { const a = i * 2; index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    geometry.setIndex(index); geometry.setAttribute('position', position); geometry.setAttribute('golfFade', fade); geometry.setDrawRange(0, 0);
    const material = new THREE.ShaderMaterial({
        uniforms: { golfColor: { value: new THREE.Color() } },
        vertexShader: 'attribute vec2 golfFade; varying vec2 vGolfFade; void main(){ vGolfFade = golfFade; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: 'uniform vec3 golfColor; varying vec2 vGolfFade; void main(){ float soft = 1.0 - smoothstep(0.55, 1.0, abs(vGolfFade.y)); float core = 1.0 - smoothstep(0.0, 0.42, abs(vGolfFade.y)); gl_FragColor = vec4(mix(golfColor * 1.1, vec3(1.0), core * vGolfFade.x * 0.75), vGolfFade.x * soft * 0.92);\n#include <colorspace_fragment>\n}',
        transparent: true, depthWrite: false, blending: THREE.NormalBlending, side: THREE.DoubleSide
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.frustumCulled = false; mesh.renderOrder = 3;
    const points = new Float32Array(TRAIL_POINTS * 3), widths = new Float32Array(TRAIL_POINTS);
    let count = 0, shrink = 0, shown = null;
    function reset() { count = 0; geometry.setDrawRange(0, 0); }
    return {
        mesh,
        get count() { return count; },
        reset,
        update(dt, ball, moving, speed, hex, enabled) {
            if (!enabled) { if (count) reset(); return; }
            // The colour often arrives as a CSS string; parse it only when it changes (a Color object may mutate in place).
            if (hex !== shown || typeof hex === 'object') { material.uniforms.golfColor.value.set(hex); shown = hex; }
            const width = .06 + .13 * clamp(speed / 9, 0, 1);
            if (moving && speed > .6) {
                shrink = 0;
                if (!count || Math.hypot(ball.x - points[0], ball.z - points[2]) > .06) {
                    points.copyWithin(3, 0, (TRAIL_POINTS - 1) * 3); widths.copyWithin(1, 0, TRAIL_POINTS - 1);
                    points[0] = ball.x; points[1] = ball.y - .12; points[2] = ball.z; widths[0] = width;
                    count = Math.min(TRAIL_POINTS, count + 1);
                }
            } else {
                shrink += dt;
                while (shrink > 1 / 60 && count) { shrink -= 1 / 60; count--; }
            }
            for (let i = 0; i < count; i++) {
                const a = Math.max(0, i - 1), b = Math.min(count - 1, i + 1);
                const dx = points[a * 3] - points[b * 3], dz = points[a * 3 + 2] - points[b * 3 + 2], length = Math.hypot(dx, dz) || 1;
                const k = 1 - i / Math.max(2, count), w = widths[i] * Math.sqrt(k), px = -dz / length * w, pz = dx / length * w;
                position.setXYZ(i * 2, points[i * 3] + px, points[i * 3 + 1], points[i * 3 + 2] + pz);
                position.setXYZ(i * 2 + 1, points[i * 3] - px, points[i * 3 + 1], points[i * 3 + 2] - pz);
                const alpha = k * clamp((widths[i] - .05) / .06, .35, 1);
                fade.setXY(i * 2, alpha, 1); fade.setXY(i * 2 + 1, alpha, -1);
            }
            geometry.setDrawRange(0, Math.max(0, (count - 1) * 6));
            position.needsUpdate = true; fade.needsUpdate = true;
        },
        dispose() { geometry.dispose(); material.dispose(); }
    };
}

// Short ring flash at a contact point, always facing the camera.
function createFlash() {
    const size = 64, data = new Uint8Array(size * size * 4);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
        const d = Math.hypot(x + .5 - size / 2, y + .5 - size / 2) / (size / 2);
        const ring = Math.max(0, 1 - Math.abs(d - .72) / .16), core = Math.max(0, 1 - d / .45) ** 2;
        data.set([255, 255, 255, Math.round(255 * Math.min(1, ring + core * .9))], (y * size + x) * 4);
    }
    const texture = new THREE.DataTexture(data, size, size);
    texture.needsUpdate = true; texture.magFilter = texture.minFilter = THREE.LinearFilter;
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    sprite.visible = false; sprite.renderOrder = 5;
    let time = 0, reach = 1;
    return {
        sprite,
        play(x, y, z, hex, maxSize) { sprite.position.set(x, y, z); sprite.material.color.set(hex); sprite.visible = true; time = 0; reach = maxSize; },
        update(dt) {
            if (!sprite.visible) return;
            time += dt;
            const t = Math.min(1, time / .2);
            sprite.scale.setScalar(reach * (.3 + .7 * Math.sqrt(t)));
            sprite.material.opacity = (1 - t) * .85;
            if (t >= 1) sprite.visible = false;
        },
        dispose() { texture.dispose(); sprite.material.dispose(); }
    };
}

// Light column out of the cup after a hole-out, in the gold of the world.
function createColumn() {
    const material = new THREE.ShaderMaterial({
        uniforms: { golfColor: { value: new THREE.Color() }, golfAlpha: { value: 0 }, golfTime: { value: 0 } },
        vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: 'uniform vec3 golfColor; uniform float golfAlpha; uniform float golfTime; varying vec2 vUv; void main(){ float rise = pow(1.0 - vUv.y, 1.7); float streak = 0.72 + 0.28 * sin(vUv.x * 62.83 + golfTime * 3.0) * sin(vUv.x * 25.13 - golfTime * 5.0 + vUv.y * 9.0); gl_FragColor = vec4(golfColor, golfAlpha * rise * streak);\n#include <colorspace_fragment>\n}',
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide
    });
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 40, 1, true).translate(0, .5, 0), material);
    mesh.visible = false; mesh.renderOrder = 4;
    let time = 0, duration = 1, radius = .3, height = 2, strength = 1;
    return {
        mesh,
        play(x, y, z, hex, size, tall, seconds, power, delay = 0) {
            mesh.position.set(x, y, z); material.uniforms.golfColor.value.set(hex); mesh.visible = true;
            time = -delay; radius = size; height = tall; duration = seconds; strength = power;
        },
        update(dt) {
            if (!mesh.visible) return;
            time += dt;
            if (time < 0) { material.uniforms.golfAlpha.value = 0; mesh.scale.set(radius, .01, radius); return; }
            const t = Math.min(1, time / duration), grow = 1 - (1 - Math.min(1, time / .28)) ** 3;
            mesh.scale.set(radius * (1 + .35 * t), Math.max(.01, height * grow), radius * (1 + .35 * t));
            material.uniforms.golfAlpha.value = strength * Math.min(1, time / .08) * (1 - t * t);
            material.uniforms.golfTime.value = time;
            if (t >= 1) mesh.visible = false;
        },
        dispose() { mesh.geometry.dispose(); material.dispose(); }
    };
}

// A copy of the ball that circles into the cup: the physics ball is already decided when the cup takes it.
function createSwirl(parent) {
    const TIME = .6;
    let ghost = null, materials = [], time = 0, radius = .2, angle = 0, top = 0, cup = [0, 0, 0];
    function clear() {
        if (!ghost) return;
        ghost.removeFromParent(); ghost = null;
        for (const material of materials) material.dispose();
        materials = [];
    }
    return {
        clear,
        get active() { return !!ghost; },
        play(ball, from, target, cupRadius) {
            clear();
            ghost = ball.clone(); ghost.visible = true; ghost.matrixAutoUpdate = true;
            // Own materials: the next player's colour must not repaint the sinking ball.
            ghost.traverse(node => { if (node.isMesh) { node.material = node.material.clone(); materials.push(node.material); } });
            cup = [target[0], target[1], target[2]]; time = 0; top = Math.max(from[1], cup[1] + .14);
            radius = Math.max(cupRadius * .62, Math.min(cupRadius * .8, Math.hypot(from[0] - cup[0], from[2] - cup[2])));
            angle = Math.atan2(from[2] - cup[2], from[0] - cup[0]);
            ghost.position.set(cup[0] + Math.cos(angle) * radius, top, cup[2] + Math.sin(angle) * radius);
            parent.add(ghost);
        },
        update(dt) {
            if (!ghost) return;
            time += dt;
            const t = Math.min(1, time / TIME), r = radius * (1 - t * t * .85), a = angle + Math.PI * 3.4 * t * (.6 + .4 * t);
            ghost.position.set(cup[0] + Math.cos(a) * r, top + (cup[1] - .3 - top) * t * t, cup[2] + Math.sin(a) * r);
            ghost.rotateX(dt * 14); ghost.rotateZ(dt * 9);
            if (time >= TIME + .15) clear();
        }
    };
}

// Particles, trail, cup celebration and win fireworks for one scene.
export function createFx(parent, initialLook) {
    let look = initialLook, cfg = TIERS.medium, reduced = false, flagBoost = 0, ambientAt = 0, sandAt = 0, elapsed = 0;
    const rockets = [], scale = { value: 300 };
    const soft = createPool(320, THREE.NormalBlending, scale), glow = createPool(320, THREE.AdditiveBlending, scale);
    const confetti = createFlakes(260), rings = Array.from({ length: 6 }, createRing), trail = createTrail();
    // Solid bits knocked off the rails and the turf.
    const chips = createFlakes(90, { width: .085, height: .034, gravity: 9, drag: .7, flutter: 0, lifeMin: .45, lifeMax: .85 });
    const flashes = Array.from({ length: 3 }, createFlash), column = createColumn(), swirl = createSwirl(parent);
    const nodes = [soft.points, glow.points, confetti.mesh, chips.mesh, ...rings.map(r => r.mesh), ...flashes.map(f => f.sprite), column.mesh, trail.mesh];
    parent.add(...nodes);
    let nextFlash = 0, rain = null, slowRest = 0, onRocket = null;
    function playRing(x, y, z, hex, isReduced, maxSize = 1.6, length = .8) {
        let slot = rings.find(r => !r.mesh.visible);
        if (!slot) slot = rings.reduce((oldest, r) => r.progress > oldest.progress ? r : oldest, rings[0]);
        slot.play(x, y, z, hex, isReduced, maxSize, length);
    }
    function setTier(next) { cfg = next; soft.setLimit(next.particles); glow.setLimit(next.particles); confetti.setLimit(Math.round(next.particles * .8)); chips.setLimit(Math.round(next.particles * .28)); }
    function quiet() { soft.clear(); glow.clear(); confetti.clear(); chips.clear(); swirl.clear(); rockets.length = 0; rain = null; slowRest = 0; column.mesh.visible = false; for (const f of flashes) f.sprite.visible = false; }
    function clear() { quiet(); trail.reset(); flagBoost = 0; for (const r of rings) r.mesh.visible = false; }
    setTier(cfg);
    function spray(pool, count, x, y, z, hex, o) {
        for (let i = 0; i < count; i++) {
            const angle = Math.random() * Math.PI * 2, out = between(o.out[0], o.out[1]);
            pool.emit(x, y, z, Math.cos(angle) * out, between(o.up[0], o.up[1]), Math.sin(angle) * out, Array.isArray(hex) ? hex[i % hex.length] : hex,
                between(o.size[0], o.size[1]), between(o.life[0], o.life[1]), o.gravity ?? 0, o.drag ?? 0, o.grow ?? 0, o.opacity ?? 1);
        }
    }
    function confettiBurst(x, y, z, count) {
        for (let i = 0; i < count; i++) {
            const angle = Math.random() * Math.PI * 2, out = between(.6, 2.2);
            confetti.emit(x, y, z, Math.cos(angle) * out, between(2.5, 5), Math.sin(angle) * out, look.fx.confetti[i % look.fx.confetti.length]);
        }
    }
    function flakes(pool, count, x, y, z, hex, up, out, size = 1) {
        for (let i = 0; i < count; i++) {
            const angle = Math.random() * Math.PI * 2, away = between(out[0], out[1]);
            pool.emit(x, y, z, Math.cos(angle) * away, between(up[0], up[1]), Math.sin(angle) * away, Array.isArray(hex) ? hex[i % hex.length] : hex, size * between(.7, 1.3));
        }
    }
    function flash(x, y, z, hex, size) { flashes[nextFlash = (nextFlash + 1) % flashes.length].play(x, y, z, hex, size); }
    // What flies off a contact: the surface first, then the habit of the world (chips, dust or sparks).
    function impact(position, k, surface) {
        const [x, y, z] = position, fx = look.fx, ground = y - .14;
        const count = Math.round(5 + 14 * k), throwOut = [.5, 1 + 1.9 * k], throwUp = [.7, 1.4 + 1.8 * k];
        const spark = hex => spray(glow, count, x, y, z, hex, { up: throwUp, out: [1.4, 2 + 2.4 * k], size: [.045, .08], life: [.22, .5], gravity: 6, drag: 1.2 });
        const puff = (hex, amount, size = 1) => spray(soft, amount, x, y, z, hex, { up: [.1, .55], out: [.3, .5 + k], size: [.11 * size, .2 * size], life: [.45, .85], gravity: -.15, drag: 3, grow: 1.3, opacity: .6 });
        if (surface === 'grass' || surface === 'sand') {
            const hex = surface === 'sand' ? fx.sand : fx.grass;
            if (surface === 'grass') flakes(chips, Math.round(2 + 5 * k), x, ground, z, hex, [.6, 1.4], [.2, .8], .55);
            return spray(soft, Math.round(2 + 5 * k), x, ground, z, hex, { up: [.2, .6], out: [.2, .7], size: [.06, .12], life: [.3, .6], gravity: 3, drag: 1.5, opacity: .7 });
        }
        flash(x, y + .02, z, surface === 'metal' || fx.wall === 'sparks' ? 0xfff1b0 : 0xffffff, .34 + .7 * k);
        const material = surface === 'wood' || surface === 'stone' || surface === 'metal' ? surface : fx.wall === 'sparks' ? 'metal' : fx.wall === 'dust' ? 'stone' : 'wood';
        if (material === 'wood') { flakes(chips, count, x, y, z, [fx.wood, 0xd8a867, 0x6e4224], throwUp, throwOut); puff(0xe8d2a8, Math.round(2 + 3 * k), .7); }
        else if (material === 'metal') spark([0xfff1b0, 0xffffff, 0xffc04a]);
        else { puff(fx.stone, count); flakes(chips, Math.round(count / 2), x, y, z, fx.stone, throwUp, throwOut, .6); }
        // The habit of the place: snow off the frost rails, embers on the volcano.
        if (look.water.mode === 'ice') spray(soft, count, x, y + .06, z, [0xffffff, 0xd6efff], { up: [.4, 1.3 + k], out: [.3, 1.2 + k], size: [.06, .12], life: [.5, .9], gravity: 4, drag: 1.4, grow: .4, opacity: .9 });
        else if (look.water.mode === 'lava') spray(glow, Math.round(3 + 8 * k), x, y, z, [0xff8a2a, 0xffc94a], { up: [.5, 1.8], out: [.2, 1], size: [.035, .07], life: [.5, 1.1], gravity: -.3, drag: 1 });
    }

    function burst(type, position, speed = 1, info = {}) {
        if (!position) return;
        const [x, y, z] = position, fx = look.fx, ground = y - .15, space = look.water.mode === 'void';
        if (type === 'cup' || type === 'ace') flagBoost = 2;
        // 0 over par, 1 par, 2 under par, 3 ace.
        const rank = type === 'ace' ? 3 : info.grade === 'eagle' || info.grade === 'birdie' ? 2 : info.grade === 'bogey' || info.grade === 'over' ? 0 : 1;
        if (type === 'cup' || type === 'ace' || type === 'win') {
            playRing(x, y + .012, z, fx.gold, reduced, [1.1, 1.6, 2.1, 2.8][type === 'win' ? 2 : rank], .8);
            if (type !== 'win' && rank >= 2) playRing(x, y + .016, z, fx.gold, reduced, rank === 3 ? 4.2 : 1.3, rank === 3 ? 1.5 : .95);
        }
        if (type === 'teleport') playRing(x, y + .04, z, info.color ?? 0x46dcff, reduced, .95, .45);
        if (type === 'boost') playRing(x, y + .03, z, fx.gold, reduced, .85, .32);
        if (type === 'cannon') playRing(x, y + .03, z, fx.gold, reduced, 1.05, .35);
        if (reduced) return;
        if (type === 'strike') {
            // speed is the stroke strength times two: k 0..1 scales the count and the throw.
            const k = clamp(speed / 2, 0, 1), n = base => Math.round(base * (.5 + k)), out = .6 + .8 * k;
            if (space) return spray(soft, n(10), x, ground, z, fx.sand, scaledOut({ up: [.3, .8], out: [.4, 1.1], size: [.12, .22], life: [.6, 1], gravity: .2, drag: 2.5, grow: 1.2, opacity: .6 }, out));
            if (info.surface === 'sand') return spray(soft, n(16), x, ground, z, fx.sand, scaledOut({ up: [.5, 1.2], out: [.5, 1.4], size: [.1, .2], life: [.6, 1.1], gravity: 2, drag: 2, grow: 1, opacity: .75 }, out));
            flakes(chips, n(12), x, ground, z, fx.grass, [1, 1.6 + 1.6 * k], [.4, .8 + k], .6);
            return spray(soft, n(5), x, ground, z, fx.grass, scaledOut({ up: [.3, .8], out: [.4, 1], size: [.09, .15], life: [.3, .55], gravity: 1, drag: 2, grow: 1, opacity: .55 }, out));
        }
        if (type === 'impact') return impact(position, clamp(speed, 0, 1), info.surface);
        if (type === 'dust') return spray(soft, 14, x, y, z, fx.stone, { up: [.2, .6], out: [.4, 1.2], size: [.14, .26], life: [.5, .9], gravity: -.2, drag: 3, grow: 1.4, opacity: .6 });
        if (type === 'bumper') {
            const k = clamp(speed / 8, .4, 1);
            playRing(x, y + .03, z, fx.gold, false, (Number(info.radius) || 0) + .35, .3);
            return spray(glow, 10, x, y + .05, z, [fx.gold, 0xffffff], { up: [.6, 1.8 * k], out: [.8 * k, 2.2 * k], size: [.04, .07], life: [.3, .55], gravity: 4, drag: 1 });
        }
        if (type === 'teleport') {
            return spray(glow, 20, x, y + .08, z, [0x46dcff, fx.gold, 0xffffff], { up: [.8, 2.4], out: [.4, 1.5], size: [.045, .085], life: [.35, .65], gravity: 1.5, drag: 1.2 });
        }
        if (type === 'boost') {
            const k = Math.max(.6, Math.min(1.8, speed / 8));
            return spray(glow, 16, x, y + .05, z, [fx.gold, fx.ambientColor, 0xffffff], { up: [.5, 1.8 * k], out: [.7 * k, 2.0 * k], size: [.04, .075], life: [.3, .6], gravity: 3, drag: 1.1 });
        }
        if (type === 'cannon') {
            spray(soft, 14, x, y + .06, z, [0xe6e0d4, 0xb8b2a6], { up: [.6, 1.8], out: [.4, 1.5], size: [.14, .28], life: [.5, 1.0], gravity: -.15, drag: 2.2, grow: 1.3, opacity: .55 });
            return spray(glow, 22, x, y + .06, z, [fx.gold, 0xff8a3d, 0xffffff], { up: [1.0, 3.2], out: [.8, 2.6], size: [.045, .09], life: [.3, .65], gravity: 4.5, drag: 1.0 });
        }
        if (type === 'spark') {
            // Mechanic flash (fallback): 18 glow particles in the look's palette; speed scales the throw.
            const k = Math.max(.5, Math.min(2, speed));
            return spray(glow, 18, x, y + .05, z, [fx.gold, fx.ambientColor, 0xffffff], { up: [.8, 2.6 * k], out: [.5 * k, 1.8 * k], size: [.04, .08], life: [.35, .7], gravity: 3, drag: 1 });
        }
        if (type === 'water') {
            if (space) return spray(soft, 26, x, y, z, fx.splash, { up: [-.2, .4], out: [.3, 1], size: [.16, .3], life: [.8, 1.4], gravity: 0, drag: 1.5, grow: 1.5, opacity: .5 });
            const level = look.water.level + .02, mode = look.water.mode;
            playRing(x, level, z, mode === 'lava' ? fx.splash : 0xffffff, false, .9, .6);
            // Lava throws glowing blobs and ice bright shards; every other liquid keeps the lagoon splash.
            if (mode === 'lava') return spray(glow, 26, x, level, z, [fx.splash, 0xffd27a, 0xffffff], { up: [2, 4.5], out: [.4, 1.4], size: [.07, .14], life: [.6, 1], gravity: 9.8, drag: .2 });
            if (mode === 'ice') return spray(soft, 26, x, level, z, [fx.splash, 0xffffff], { up: [2, 4.5], out: [.5, 1.6], size: [.05, .1], life: [.6, 1], gravity: 9.8, drag: .2 });
            return spray(soft, 26, x, level, z, fx.splash, { up: [2, 4.5], out: [.4, 1.4], size: [.06, .12], life: [.6, 1], gravity: 9.8, drag: .2 });
        }
        if (type === 'cup' || type === 'ace') {
            const radius = Number(info.radius) || .32;
            column.play(x, y, z, fx.gold, radius * [.8, .95, 1.1, 1.5][rank], [1, 1.8, 2.8, 5.5][rank], [.7, 1.1, 1.5, 2.8][rank], [.35, .55, .75, .95][rank], .42);
            flash(x, y + .12, z, fx.gold, [.6, 1, 1.5, 2.6][rank]);
            confettiBurst(x, y + .1, z, Math.round(cfg.particles * [0, .2, .42, .5][rank]));
            if (rank === 2) spray(glow, 14, x, y + .05, z, [fx.gold, 0xffffff], { up: [1.8, 3.6], out: [.2, .7], size: [.06, .1], life: [.7, 1.2], gravity: -.2, drag: .4 });
            if (rank === 3) {
                // The big moment: time stands a little still, gold rains and three volleys of rockets follow.
                slowRest = .7; rain = { x, y, z, time: 0, due: 0 };
                [.05, .2, .35, .8, .95, 1.45, 1.55, 1.65].forEach((delay, i) => rockets.push({ delay, time: 0, x: x + Math.cos(i * 2.4) * (1.7 + .3 * (i % 4)), y: y - 1.5 + .4 * (i % 3), z: z + Math.sin(i * 2.4) * (1.3 + .3 * (i % 3)), hex: fx.confetti[i % fx.confetti.length], done: false }));
            }
            return spray(glow, [8, 16, 24, 40][rank], x, y, z, fx.gold, { up: [1.2, 3], out: [.05, .3 + .15 * rank], size: [.05, .1], life: [.6, 1.1], gravity: -.3, drag: .4 });
        }
        if (type === 'win') {
            for (const [dx, dz] of [[-1.2, .4], [1.1, -.3], [0, 1.2]]) confettiBurst(x + dx, y + .2, z + dz, Math.round(cfg.particles * .2));
            [0, .35, .7, 1.2, 1.35, 1.5].forEach((delay, i) => rockets.push({ delay, time: 0, x: x + (i % 3 - 1) * 1.6, y, z: z - 1 + (i % 3) * .5 - (i > 2 ? .8 : 0), hex: fx.confetti[i % fx.confetti.length], done: false }));
        }
    }
    function ambient(dt, ctx) {
        ambientAt += dt;
        if (ambientAt < .25) return;
        ambientAt = 0;
        const angle = Math.random() * Math.PI * 2, fx = look.fx;
        const cx = Number(ctx.island?.center?.[0]) || 0, cz = Number(ctx.island?.center?.[1]) || 0;
        const hx = Math.max(1, Number(ctx.island?.half?.[0]) || 5), hz = Math.max(1, Number(ctx.island?.half?.[1]) || 5);
        if (fx.ambient === 'glint') {
            const rx = hx + between(1.2, 6.5), rz = hz + between(1.2, 6.5);
            glow.emit(cx + Math.cos(angle) * rx, ctx.waterLevel + .05, cz + Math.sin(angle) * rz, 0, 0, 0, fx.ambientColor, .06, .6);
        } else if (fx.ambient === 'fireflies') {
            glow.emit(cx + between(-hx * .82, hx * .82), ctx.groundY + between(.25, 1.8), cz + between(-hz * .82, hz * .82), between(-.1, .1), between(-.05, .1), between(-.1, .1), fx.ambientColor, .05, 2.5);
        } else if (fx.ambient === 'embers') {
            // Glowing embers rise from the lava sea around and under the island.
            glow.emit(cx + between(-hx * .9, hx * .9), ctx.waterLevel + between(.05, .5), cz + between(-hz * .9, hz * .9), between(-.2, .2), between(.4, 1.2), between(-.2, .2), fx.ambientColor, between(.04, .07), between(1.6, 3.2), -.12, .3);
        } else if (fx.ambient === 'snow') {
            // Slow flakes drift down over the whole island; the weather streaks add the denser snowfall.
            soft.emit(cx + between(-hx * .95, hx * .95), ctx.groundY + between(2.5, 7), cz + between(-hz * .95, hz * .95), between(-.25, .25), between(-.9, -.4), between(-.25, .25), fx.ambientColor, between(.05, .09), between(3.5, 6), 0, .1, 0, .55);
        } else {
            soft.emit(cx + between(-hx * .85, hx * .85), ctx.groundY + between(-.3, 2), cz + between(-hz * .85, hz * .85), between(-.05, .05), between(0, .05), between(-.05, .05), fx.ambientColor, .12, 3, 0, 0, 0, .25);
        }
    }
    return {
        burst,
        // Ends the glow trail, for example when the ball jumps through a teleporter.
        resetTrail: () => trail.reset(),
        // Opens the flag cloth wider for a moment (near miss); the wave in the scene reads flagBoost.
        kickFlag(amount = 1.2) { flagBoost = Math.max(flagBoost, amount); },
        get flagBoost() { return flagBoost; },
        setLook(next) { look = next; clear(); },
        setTier,
        setReduced(value) { reduced = !!value; if (reduced) quiet(); },
        // Reports every bursting rocket, for its sound.
        onRocket(listener) { onRocket = listener; },
        swirl: (ball, from, cup, cupRadius) => { if (!reduced) swirl.play(ball, from, cup, cupRadius); },
        get swirling() { return swirl.active; },
        setScale(height, fovDegrees) { scale.value = height / (2 * Math.tan(fovDegrees * Math.PI / 360)); },
        clear,
        // ctx: { ball: Vector3, moving, speed, color, surface, waterLevel, groundY }
        update(realDt, ctx) {
            swirl.update(realDt);
            const dt = slowRest > 0 ? realDt * .4 : realDt;
            slowRest = Math.max(0, slowRest - realDt);
            elapsed += dt;
            flagBoost = Math.max(0, flagBoost - dt);
            if (!reduced && cfg.motion) {
                ambient(dt, ctx);
                if (ctx.moving && ctx.surface === 'sand' && ctx.speed > .8 && (sandAt += dt) > 1 / 30) {
                    sandAt = 0;
                    soft.emit(ctx.ball.x, ctx.ball.y - .12, ctx.ball.z, between(-.2, .2), between(.2, .5), between(-.2, .2), look.fx.sand, between(.08, .14), between(.4, .7), 1, 2, 1, .6);
                }
            }
            for (const rocket of rockets) {
                if (rocket.done || (rocket.time += dt) < rocket.delay) continue;
                const t = rocket.time - rocket.delay;
                if (t < .7) glow.emit(rocket.x, rocket.y + 3 * t / .7, rocket.z, 0, 0, 0, 0xfff1d0, .12, .3);
                else {
                    rocket.done = true;
                    const top = [rocket.x, rocket.y + 3, rocket.z];
                    onRocket?.(top);
                    flash(top[0], top[1], top[2], rocket.hex, 2.4);
                    for (let i = 0; i < 50; i++) {
                        const u = Math.random() * 2 - 1, theta = Math.random() * Math.PI * 2, r = Math.sqrt(1 - u * u), speed = between(2.4, 4.4);
                        glow.emit(rocket.x, rocket.y + 3, rocket.z, Math.cos(theta) * r * speed, u * speed, Math.sin(theta) * r * speed, i % 5 ? rocket.hex : 0xffffff, between(.08, .125), between(1.1, 1.6), 1.5, .8);
                    }
                }
            }
            for (let i = rockets.length - 1; i >= 0; i--) if (rockets[i].done) rockets.splice(i, 1);
            if (rain && !reduced) {
                rain.time += dt;
                while (rain.time > rain.due && rain.due < 2.2) {
                    rain.due += .035;
                    const angle = Math.random() * Math.PI * 2, out = Math.sqrt(Math.random()) * 2.4;
                    const x = rain.x + Math.cos(angle) * out, z = rain.z + Math.sin(angle) * out;
                    confetti.emit(x, rain.y + between(2.2, 3.6), z, 0, between(-.9, -.2), 0, [0xffd35a, 0xffe9a0, 0xf2a922][Math.floor(Math.random() * 3)], 1.25);
                    if (rain.due % .14 < .035) glow.emit(x, rain.y + between(1, 2.8), z, 0, -.5, 0, look.fx.gold, .08, 1, 0, 0, 0, .9);
                }
                if (rain.time >= 2.2) rain = null;
            }
            soft.update(dt); glow.update(dt); confetti.update(dt, elapsed); chips.update(dt, elapsed); for (const r of rings) r.update(dt);
            for (const f of flashes) f.update(realDt);
            column.update(dt);
            trail.update(dt, ctx.ball, ctx.moving, ctx.speed, ctx.color, cfg.trail);
        },
        stats() { return { particles: soft.count + glow.count + confetti.count + chips.count, trail: trail.count }; },
        dispose() {
            swirl.clear(); soft.dispose(); glow.dispose(); confetti.dispose(); chips.dispose(); column.dispose(); trail.dispose();
            for (const r of rings) r.dispose();
            for (const f of flashes) f.dispose();
            for (const item of nodes) item.removeFromParent();
        }
    };
}
