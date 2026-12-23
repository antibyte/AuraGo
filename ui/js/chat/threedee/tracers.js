// Shots of the ThreeDee duel: laser streaks, plasma balls, rocket and grenade lights with their trails, the beam
// and the star-shaped muzzle flash. All of it is one instanced draw call. S moves the shots, this only draws.

import * as THREE from 'three';
import { SHAPE, createBatch } from './effect-noise.js';

const TRAIL = 16;               // remembered points of an arc or exhaust trail
const FLASH_LIFE = 0.08;
const AFTERGLOW = 0.1;
const FLASHES = 12;

export function createTracers(options = {}) {
    const max = options.max || 18;
    const batch = createBatch(max * (TRAIL + 4) + FLASHES * 2);
    const slots = [];
    for (let i = 0; i < max; i++) {
        slots.push({
            index: i, kind: 'laser', color: new THREE.Color(), position: new THREE.Vector3(), origin: new THREE.Vector3(),
            direction: new THREE.Vector3(1, 0, 0), speed: 0, age: 0, fade: 0, used: false, placed: false, seed: 0,
            trail: new Float32Array(TRAIL * 3), times: new Float32Array(TRAIL), head: 0, count: 0, handle: null
        });
        slots[i].handle = { slot: i, stamp: 0 };
    }
    const flashes = [];
    for (let i = 0; i < FLASHES; i++) flashes.push({ age: 9, position: new THREE.Vector3(), color: new THREE.Color(), size: 0.3, seed: 0 });
    const muzzle = new THREE.Vector3();
    let nextFlash = 0;
    let serial = 0;
    let clock = 0;
    const s = batch.args;
    let disposed = false;

    // Returns a handle or null when all are busy. A released slot may still glow out; it is taken last.
    function acquire(kind, color) {
        if (disposed) return null;
        let slot = null;
        for (let i = 0; i < max; i++) {
            const s = slots[i];
            if (s.used) continue;
            if (s.fade <= 0) { slot = s; break; }
            if (!slot) slot = s;
        }
        if (!slot) return null;
        slot.used = true;
        slot.placed = false;
        slot.kind = kind || 'laser';
        slot.color.set(color === undefined ? 0x22d3ee : color);
        slot.age = 0;
        slot.fade = 0;
        slot.count = 0;
        slot.head = 0;
        serial++;
        slot.seed = (serial * 0.618034) % 1;
        slot.handle = { slot: slot.index, stamp: serial };
        return slot.handle;
    }

    function find(handle) {
        if (!handle) return null;
        const slot = slots[handle.slot];
        return slot && slot.used && slot.handle === handle ? slot : null;
    }

    function flash(position, color, size, seed, power) {
        const f = flashes[nextFlash];
        nextFlash = (nextFlash + 1) % FLASHES;
        f.age = 0;
        f.position.copy(position);
        f.color.copy(color);
        f.size = size;
        f.seed = seed;
        f.power = power;
    }

    // position: head of the shot; for kind 'beam' the far end, and speed is the length of the beam.
    function set(handle, position, direction, speed, t) {
        const slot = find(handle);
        if (!slot) return;
        slot.position.copy(position);
        if (direction && direction.lengthSq() > 1e-8) slot.direction.copy(direction).normalize();
        slot.speed = speed || 0;
        if (!slot.placed) {
            slot.placed = true;
            slot.origin.copy(position);
            if (slot.kind === 'beam') slot.origin.addScaledVector(slot.direction, -slot.speed);
            // the muzzle empty sits inside the fist: the star burns just beyond the knuckles
            muzzle.copy(slot.origin).addScaledVector(slot.direction, slot.kind === 'beam' ? 0.05 : 0.1);
            const soft = slot.kind === 'plasma' || slot.kind === 'rocket';
            flash(muzzle, slot.color, slot.kind === 'laser' ? 0.3 : soft ? 0.24 : slot.kind === 'grenade' ? 0.27 : 0.42, slot.seed,
                soft ? 0.4 : 1);
        }
        if (slot.kind === 'rocket' || slot.kind === 'grenade') {
            const now = t === undefined ? clock : t;
            const last = (slot.head + TRAIL - 1) % TRAIL;
            if (!slot.count || now - slot.times[last] > 0.028 || now < slot.times[last]) {
                slot.trail[slot.head * 3] = position.x;
                slot.trail[slot.head * 3 + 1] = position.y;
                slot.trail[slot.head * 3 + 2] = position.z;
                slot.times[slot.head] = now;
                slot.head = (slot.head + 1) % TRAIL;
                if (slot.count < TRAIL) slot.count++;
            }
        }
    }

    function release(handle) {
        const slot = find(handle);
        if (!slot) return;
        slot.used = false;
        slot.fade = slot.placed ? AFTERGLOW : 0;
    }

    function draw(slot, full) {
        // plasma and rocket light up as they leave: at the fist they would wash out the robot
        const power = slot.kind === 'plasma' || slot.kind === 'rocket' ? full * Math.min(1, 0.3 + slot.age * 3.5) : full;
        const p = slot.position, d = slot.direction, c = slot.color;
        const travelled = p.distanceTo(slot.origin);
        const kind = slot.kind;
        if (kind === 'laser' || kind === 'beam') {
            // a shot shows about a third of its way; the beam is the whole way by definition
            const length = kind === 'beam' ? slot.speed : Math.min(travelled, Math.max(0.35, Math.min(2.0, slot.speed * 0.26)));
            const tx = p.x - d.x * length, ty = p.y - d.y * length, tz = p.z - d.z * length;
            const flicker = 0.93 + 0.07 * Math.sin(clock * 71 + slot.seed * 40);
            if (kind === 'beam') {
                s[0] = p.x; s[1] = p.y; s[2] = p.z; s[3] = 0.075; s[4] = tx; s[5] = ty; s[6] = tz; s[7] = 0.075;
                s[8] = 0.5 * power; s[9] = slot.seed; s[10] = 0.35;
                batch.push(SHAPE.STREAK, c);
                s[0] = tx; s[1] = ty; s[2] = tz; s[3] = 0.008; s[4] = p.x; s[5] = p.y; s[6] = p.z; s[7] = 0.066;
                s[8] = power * flicker; s[9] = slot.seed; s[10] = 1;
                batch.push(SHAPE.STREAK, c);
            } else {
                // two pieces whose light runs on evenly: thinning to nothing behind, bright only in front
                const mx = p.x - d.x * length * 0.38, my = p.y - d.y * length * 0.38, mz = p.z - d.z * length * 0.38;
                s[0] = tx; s[1] = ty; s[2] = tz; s[3] = 0.003; s[4] = mx; s[5] = my; s[6] = mz; s[7] = 0.026;
                s[8] = 0.32 * power; s[9] = 0; s[10] = 0.85;
                batch.push(SHAPE.TRAIL, c);
                s[0] = mx; s[1] = my; s[2] = mz; s[3] = 0.026; s[4] = p.x; s[5] = p.y; s[6] = p.z; s[7] = 0.062;
                s[8] = power * flicker; s[9] = 0.32; s[10] = 0.85;
                batch.push(SHAPE.TRAIL, c);
            }
            s[0] = p.x; s[1] = p.y; s[2] = p.z; s[3] = 0.15; s[4] = p.x; s[5] = p.y; s[6] = p.z; s[7] = 0;
            s[8] = 0.9 * power * flicker; s[9] = slot.seed; s[10] = 0.8;
            batch.push(SHAPE.GLOW, c);
        } else if (kind === 'plasma') {
            const length = Math.min(travelled, 0.62);
            s[0] = p.x - d.x * length; s[1] = p.y - d.y * length; s[2] = p.z - d.z * length; s[3] = 0.015; s[4] = p.x;
            const grown = Math.min(1, 0.15 + slot.age * 5);
            s[5] = p.y; s[6] = p.z; s[7] = 0.13 * grown; s[8] = 0.75 * power * grown; s[9] = slot.seed; s[10] = 0.25;
            batch.push(SHAPE.STREAK, c);
            // the ball swells as it leaves the fist, so that it does not swallow the hand
            s[0] = p.x; s[1] = p.y; s[2] = p.z; s[3] = 0.21 * grown; s[4] = p.x; s[5] = p.y; s[6] = p.z; s[7] = 0;
            s[8] = power; s[9] = slot.seed; s[10] = 1;
            batch.push(SHAPE.PLASMA, c);
        } else {
            const rocket = kind === 'rocket';
            const keep = rocket ? 0.3 : 0.45;
            // newest to oldest, one piece per remembered step; the light runs on evenly across the joints
            let ax = p.x, ay = p.y, az = p.z, leftA = 1;
            const newest = slot.count ? slot.times[(slot.head + TRAIL - 1) % TRAIL] : 0;
            const strength = (rocket ? 0.85 : 0.6) * power;
            for (let i = 1; i <= slot.count; i++) {
                const at = (slot.head + TRAIL - i) % TRAIL;
                const left = Math.max(0, 1 - (newest - slot.times[at]) / keep);
                const bx = slot.trail[at * 3], by = slot.trail[at * 3 + 1], bz = slot.trail[at * 3 + 2];
                if ((bx - ax) * (bx - ax) + (by - ay) * (by - ay) + (bz - az) * (bz - az) > 1e-6) {
                    const wa = rocket ? 0.016 + 0.05 * leftA : 0.006 + 0.008 * leftA;
                    const wb = rocket ? 0.016 + 0.05 * left : 0.006 + 0.008 * left;
                    s[0] = bx; s[1] = by; s[2] = bz; s[3] = wb; s[4] = ax; s[5] = ay; s[6] = az; s[7] = wa;
                    s[8] = strength * leftA; s[9] = i < slot.count && leftA > 0 ? left / leftA : 0;
                    s[10] = rocket ? 0.3 * leftA * leftA : 0.14;
                    batch.push(SHAPE.TRAIL, c);
                    ax = bx; ay = by; az = bz;
                    leftA = left;
                }
                if (left <= 0) break;
            }
            if (rocket) {
                s[0] = p.x - d.x * 0.34; s[1] = p.y - d.y * 0.34; s[2] = p.z - d.z * 0.34; s[3] = 0.012;
                s[4] = p.x - d.x * 0.08; s[5] = p.y - d.y * 0.08; s[6] = p.z - d.z * 0.08; s[7] = 0.075; s[8] = 1.2 * power;
                s[9] = slot.seed; s[10] = 1;
                batch.push(SHAPE.STREAK, c);
                s[0] = p.x; s[1] = p.y; s[2] = p.z; s[3] = 0.17; s[4] = p.x; s[5] = p.y;
                s[6] = p.z; s[7] = 0; s[8] = power; s[9] = slot.seed; s[10] = 0.7;
                batch.push(SHAPE.GLOW, c);
            } else {
                const blink = Math.pow(0.5 + 0.5 * Math.sin(clock * 22 + slot.seed * 6), 4);
                s[0] = p.x; s[1] = p.y; s[2] = p.z; s[3] = 0.1 + 0.09 * blink; s[4] = p.x; s[5] = p.y; s[6] = p.z; s[7] = 0;
                s[8] = (0.45 + 0.85 * blink) * power; s[9] = slot.seed; s[10] = 0.35 + 0.65 * blink;
                batch.push(SHAPE.GLOW, c);
            }
        }
    }

    function update(dt) {
        if (disposed) return;
        const step = dt > 0 ? Math.min(dt, 0.1) : 0;
        clock = (clock + step) % 600;
        batch.uniforms.uTime.value = clock;
        batch.begin();
        for (let i = 0; i < max; i++) {
            const slot = slots[i];
            if (slot.used) {
                slot.age += step;
                if (slot.placed) draw(slot, 1);
            } else if (slot.fade > 0) {
                slot.fade -= step;
                if (slot.fade > 0) draw(slot, slot.fade / AFTERGLOW);
            }
        }
        for (let i = 0; i < FLASHES; i++) {
            const f = flashes[i];
            if (f.age >= FLASH_LIFE) continue;
            const left = 1 - f.age / FLASH_LIFE;
            const p = f.position;
            s[0] = p.x; s[1] = p.y; s[2] = p.z; s[3] = f.size * (0.7 + 0.5 * (1 - left)); s[4] = p.x; s[5] = p.y; s[6] = p.z;
            s[7] = 0; s[8] = Math.min(1, left * 1.5) * f.power; s[9] = f.seed; s[10] = 0.85 * f.power;
            batch.push(SHAPE.STAR, f.color);
            f.age += step;
        }
        batch.end();
    }

    function dispose() {
        if (disposed) return;
        disposed = true;
        batch.dispose();
    }

    batch.end();
    return { object: batch.mesh, acquire, set, release, update, dispose };
}
