import RAPIER from '@dimforge/rapier3d-compat';
import { FLOOR_SURFACES } from './minigolf-shared.js';
import { MAX_PUDDLES } from './minigolf-weather.js';
import { TERMINAL_EVENTS, applyBumpers, createZoneState, obstaclePose, resetZoneState, stepZones, validateMechanic, validateObstacle } from './minigolf-mechanics.js';

const BALL_RADIUS = 0.16;
const FIXED_STEP = 1 / 120;
const MAX_STEPS = 16;
const GRAVITY = 9.81;
const MAX_GRAVITY = 20;
const CONTACT_SKIN = 0.005;
const GROUND_PROBE = BALL_RADIUS + 0.04;
const DOWN = { x: 0, y: -1, z: 0 };
// Flat-grass roll distance of a full-power shot; `power` is a fraction of it.
export const MAX_ROLL = 28;
// Rolling resistance per floor surface: constant deceleration a (m/s²) plus
// speed-proportional drag k (1/s). Grass is the distance reference.
export const ROLLING = Object.freeze({
    grass: Object.freeze({ a: 0.8, k: 0.45 }),
    sand: Object.freeze({ a: 2.6, k: 1.3 }),
    wood: Object.freeze({ a: 0.7, k: 0.42 }),
    stone: Object.freeze({ a: 0.65, k: 0.4 })
});
// Max horizontal speed at which the cup still takes the ball; a shot is forced to rest after SHOT_TIMEOUT s.
export const CUP_SPEED = 2.4;
export const SHOT_TIMEOUT = 20;
// Most the cup rim may lift a ball that crosses the opening (m); the sharp rim corner otherwise throws fast balls off the course.
export const LIP_HOP = 0.03;
const LIP_MARGIN = 0.02;
const WALL_RESTITUTION = { wood: 0.78, stone: 0.82, metal: 0.80 };
// Weather: wet grass rolls shorter, a puddle brakes hard. `wetness` is 0..1.
// BRAKE adds constant deceleration (m/s²), DRAG adds speed-proportional drag (1/s),
// both on top of the surface. A firm shot that crosses a puddle keeps about three
// quarters of its speed, a slow putt stops in it, and a ball at rest in one leaves
// with a light tap.
const WET_BRAKE = 0.5, WET_DRAG = 0.35;
const PUDDLE_BRAKE = 1.0, PUDDLE_DRAG = 2.2, PUDDLE_EDGE = 0.1;
// A puddle needs flat floor: its centre and eight rim points on grass or sand, level within 2 cm and at least this upright.
const PUDDLE_RING = 8, PUDDLE_FLATNESS = 0.02, PUDDLE_MIN_NORMAL = 0.985;
// The cap belongs to the weather layout (minigolf-weather.js); a physics world never takes more.
export { MAX_PUDDLES };

export function rollDistance(speed, surface = 'grass', wetness = 0) {
    const base = ROLLING[surface] || ROLLING.grass;
    const a = base.a * (1 + WET_BRAKE * wetness), k = base.k * (1 + WET_DRAG * wetness);
    return speed / k - a / (k * k) * Math.log(1 + k * speed / a);
}

export function launchSpeedFor(power) {
    const target = Math.max(0, Math.min(1, power)) * MAX_ROLL;
    let low = 0, high = 60;
    for (let i = 0; i < 48; i++) {
        const middle = (low + high) / 2;
        if (rollDistance(middle) < target) low = middle; else high = middle;
    }
    return (low + high) / 2;
}

// UI strength (drag, slider, keys) to physics power: fine control for short putts.
export const strengthToPower = strength => Math.max(0, Math.min(1, strength)) ** 1.5;
let initialized;

const vec3 = value => ({ x: value[0], y: value[1], z: value[2] });
const quat = value => ({ x: value[0], y: value[1], z: value[2], w: value[3] });
const array3 = value => [value.x, value.y, value.z];
const array4 = value => [value.x, value.y, value.z, value.w];
const speed = value => Math.hypot(value.x, value.y, value.z);
const finiteVec3 = value => Array.isArray(value) && value.length === 3 && value.every(Number.isFinite);
// Mesh data arrives as plain arrays (manifest v1) or typed arrays (read from the course GLB).
const numbers = value => Array.isArray(value) || value instanceof Float32Array;
const integers = value => Array.isArray(value) || value instanceof Uint32Array;
const lerp = (a, b, amount) => a + (b - a) * amount;

function slerpQuaternion(a, b, amount) {
    let dot = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
    const target = b.slice();
    if (dot < 0) {
        dot = -dot;
        for (let i = 0; i < 4; i++) target[i] = -target[i];
    }
    if (dot > 0.9995) {
        const value = a.map((component, index) => lerp(component, target[index], amount));
        const length = Math.hypot(...value) || 1;
        return value.map(component => component / length);
    }
    const angle = Math.acos(Math.max(-1, Math.min(1, dot)));
    const denominator = Math.sin(angle);
    const fromWeight = Math.sin((1 - amount) * angle) / denominator;
    const toWeight = Math.sin(amount * angle) / denominator;
    return a.map((component, index) => component * fromWeight + target[index] * toWeight);
}

function contains(bounds, position) {
    return position[0] >= bounds.min[0] && position[0] <= bounds.max[0]
        && position[1] >= bounds.min[1] && position[1] <= bounds.max[1]
        && position[2] >= bounds.min[2] && position[2] <= bounds.max[2];
}

const validShot = (direction, power) => finiteVec3([direction?.[0], 0, direction?.[1]])
    && Number.isFinite(power) && power > 0 && power <= 1 && Math.hypot(direction[0], direction[1]) >= 1e-6;

// 1 inside a puddle, 0 outside it, linear across its last PUDDLE_EDGE metres.
function puddleDepth(puddles, x, z) {
    let depth = 0;
    for (const puddle of puddles) {
        const distance = Math.hypot(x - puddle.x, z - puddle.z);
        if (distance < puddle.r) depth = Math.max(depth, (puddle.r - distance) / PUDDLE_EDGE);
    }
    return Math.min(1, depth);
}

// Rolling without slipping on the floor under the ball. Rapier contact
// friction is disabled on the ball, so this is the only tangential force.
// Without weather this is the dry path; wetness and puddles only scale a and k.
function applyRolling(world, body, collider, surfaceOf, weather = null) {
    const origin = body.translation();
    const hit = world.castRayAndGetNormal(new RAPIER.Ray(origin, DOWN), GROUND_PROBE, true, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, undefined, collider);
    if (!hit || hit.normal.y < 0.55) return;
    const n = hit.normal;
    const base = ROLLING[surfaceOf(hit.collider.handle)] || ROLLING.grass;
    let a = base.a, k = base.k;
    if (weather) {
        a *= 1 + WET_BRAKE * weather.wetness;
        k *= 1 + WET_DRAG * weather.wetness;
        const depth = puddleDepth(weather.puddles, origin.x, origin.z);
        if (depth > 0) { a += PUDDLE_BRAKE * depth; k += PUDDLE_DRAG * depth; }
    }
    const v = body.linvel();
    const along = v.x * n.x + v.y * n.y + v.z * n.z;
    const tx = v.x - along * n.x, ty = v.y - along * n.y, tz = v.z - along * n.z;
    const tangential = Math.hypot(tx, ty, tz);
    if (tangential <= 1e-9) return;
    const scale = Math.max(0, tangential - (a * n.y + k * tangential) * FIXED_STEP) / tangential;
    const rx = tx * scale, ry = ty * scale, rz = tz * scale;
    body.setLinvel({ x: rx + along * n.x, y: ry + along * n.y, z: rz + along * n.z }, true);
    body.setAngvel({ x: (n.y * rz - n.z * ry) / BALL_RADIUS, y: (n.z * rx - n.x * rz) / BALL_RADIUS, z: (n.x * ry - n.y * rx) / BALL_RADIUS }, true);
}

function launch(body, direction, power) {
    const length = Math.hypot(direction[0], direction[1]);
    const dx = direction[0] / length, dz = direction[1] / length, velocity = launchSpeedFor(power);
    body.setBodyType(RAPIER.RigidBodyType.Dynamic, true);
    body.wakeUp();
    body.setLinvel({ x: dx * velocity, y: 0, z: dz * velocity }, true);
    body.setAngvel({ x: dz * velocity / BALL_RADIUS, y: 0, z: -dx * velocity / BALL_RADIUS }, true);
}

// The ball as the shared mechanics see it (live ball and preview ghost); `moved` runs after a jump in place.
function ballControl(body, moved = () => {}) {
    const zero = { x: 0, y: 0, z: 0 };
    return {
        position: () => array3(body.translation()),
        velocity: () => array3(body.linvel()),
        // `spin` re-aligns the roll with the new horizontal velocity, like a launch.
        setVelocity(v, spin = false) {
            body.setLinvel(vec3(v), true);
            if (spin) body.setAngvel({ x: v[2] / BALL_RADIUS, y: 0, z: -v[0] / BALL_RADIUS }, true);
        },
        place(position) { body.setTranslation(vec3(position), true); moved(); },
        hold(position) {
            body.setLinvel(zero, true); body.setAngvel(zero, true);
            body.setBodyType(RAPIER.RigidBodyType.Fixed, true);
            body.setTranslation(vec3(position), true);
            moved();
        },
        release(v) {
            body.setBodyType(RAPIER.RigidBodyType.Dynamic, true);
            body.wakeUp();
            body.setLinvel(vec3(v), true); body.setAngvel(zero, true);
        }
    };
}

export async function createPhysics(course, { onEvent = () => {}, weather: initialWeather = null } = {}) {
    initialized ||= RAPIER.init();
    await initialized;
    const gravity = course?.gravity ?? GRAVITY;
    if (!course || !finiteVec3(course.tee) || !finiteVec3(course.cup) || !finiteVec3(course.bounds?.min) || !finiteVec3(course.bounds?.max) || course.bounds.min.some((value, index) => value > course.bounds.max[index]) || !(Number.isFinite(gravity) && gravity > 0 && gravity <= MAX_GRAVITY)) throw new TypeError('Invalid minigolf course');

    const world = new RAPIER.World({ x: 0, y: -gravity, z: 0 });
    world.timestep = FIXED_STEP;
    const events = new RAPIER.EventQueue(true);
    const fixed = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
    const obstacleBodies = [];
    const surfaces = new Map();
    const bumpers = new Map();
    const zoneState = createZoneState();
    let zones = [];
    let ballBody;
    let ballCollider;
    let previousPosition;
    let currentPosition;
    let previousRotation;
    let currentRotation;
    let accumulator = 0;
    let time = 0;
    let activeShot = false;
    let shotLocked = false;
    let quietSteps = 0;
    let overCup = false;
    let lipped = false;
    let resolvedShots = 0;
    let disposed = false;
    let ghost = null;
    const cupOpening = Number.isFinite(course.cupRadius) ? course.cupRadius : 0.32;
    const activeSurfaceContacts = new Map();
    const lipHopSpeed = Math.sqrt(2 * gravity * LIP_HOP);
    // The far rim of the cup is a sharp corner that turns forward speed into a high hop; cap the lift of a ball that was over the opening.
    function capLipHop(before, body) {
        const across = Math.hypot(before[0] - course.cup[0], before[2] - course.cup[2]);
        if (!(across < cupOpening && before[1] > course.cup[1] && before[1] <= course.cup[1] + BALL_RADIUS + 0.04)) return;
        const v = body.linvel();
        if (v.y > lipHopSpeed) body.setLinvel({ x: v.x, y: lipHopSpeed, z: v.z }, true);
    }
    const dropsIn = (position, across, v) => position[1] < course.cup[1] - 0.1 && across < cupOpening - BALL_RADIUS * 0.1 && Math.hypot(v.x, v.z) <= CUP_SPEED;

    const surfaceFriction = { grass: 0.82, sand: 1.1, wood: 0.52, stone: 0.68, metal: 0.5 };
    // Floors keep a dead bounce; every other collider (rails, gates) is a wall.
    const asWall = (desc, surface) => FLOOR_SURFACES.has(surface) ? desc
        : desc.setRestitution(WALL_RESTITUTION[surface] ?? 0.78).setRestitutionCombineRule(RAPIER.CoefficientCombineRule.Max);
    const addSurface = (collider, surface) => surfaces.set(collider.handle, surface || 'grass');
    const finish = (desc, position, rotation, surface, body) => {
        desc.setTranslation(...position).setFriction(surfaceFriction[surface] ?? 0.75).setRestitution(0.03).setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS);
        if (rotation) desc.setRotation(quat(rotation));
        const collider = world.createCollider(asWall(desc, surface || 'grass'), body);
        addSurface(collider, surface);
        return collider;
    };
    const addBox = (position, halfExtents, rotation, surface, body = fixed) => {
        if (!finiteVec3(position) || !finiteVec3(halfExtents) || halfExtents.some(v => v <= 0)) throw new TypeError('Invalid minigolf box collider');
        return finish(RAPIER.ColliderDesc.cuboid(...halfExtents), position, rotation, surface, body);
    };
    // Obstacle parts are boxes (default), balls or Y-axis cylinders, posed relative to their kinematic body.
    const addPart = (part, surface, body) => {
        const position = part.position || [0, 0, 0];
        if (part.shape === 'ball') return finish(RAPIER.ColliderDesc.ball(part.radius), position, part.rotation, surface, body);
        if (part.shape === 'cylinder') return finish(RAPIER.ColliderDesc.cylinder(part.halfHeight, part.radius), position, part.rotation, surface, body);
        return addBox(position, part.halfExtents, part.rotation, surface, body);
    };

    try {
        for (const shape of course.colliders || []) {
            if (shape.type === 'box') addBox(shape.position, shape.halfExtents, shape.rotation, shape.surface);
            else if (shape.type === 'mesh') {
                if (!numbers(shape.vertices) || shape.vertices.length < 9 || shape.vertices.length > 3_000_000 || shape.vertices.length % 3 || shape.vertices.some(value => !Number.isFinite(value)) || !integers(shape.indices) || !shape.indices.length || shape.indices.length % 3 || shape.indices.some(index => !Number.isInteger(index) || index < 0 || index >= shape.vertices.length / 3)) throw new TypeError('Invalid minigolf mesh collider');
                const desc = RAPIER.ColliderDesc.trimesh(Float32Array.from(shape.vertices), Uint32Array.from(shape.indices), RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES)
                    .setFriction(surfaceFriction[shape.surface] ?? 0.75).setRestitution(0.02).setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS);
                const collider = world.createCollider(asWall(desc, shape.surface || 'grass'), fixed);
                addSurface(collider, shape.surface);
            } else throw new TypeError('Unsupported minigolf collider');
        }

        const cupRadius = Number.isFinite(course.cupRadius) ? course.cupRadius : 0.32;
        const cupSensor = world.createCollider(RAPIER.ColliderDesc.cylinder(0.11, Math.max(0.05, cupRadius - 0.03)).setTranslation(course.cup[0], course.cup[1] - 0.27, course.cup[2]).setSensor(true), fixed);
        void cupSensor;
        for (const volume of course.water || []) {
            if (!finiteVec3(volume.min) || !finiteVec3(volume.max) || volume.min.some((value, index) => value > volume.max[index])) throw new TypeError('Invalid minigolf water volume');
        }

        const obstacleIds = new Set();
        for (const obstacle of course.obstacles || []) {
            validateObstacle(obstacle);
            if (obstacleIds.has(obstacle.id)) throw new TypeError('Duplicate minigolf obstacle id');
            obstacleIds.add(obstacle.id);
            const body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(...obstacle.position).setRotation(obstacle.rotation ? quat(obstacle.rotation) : { x: 0, y: 0, z: 0, w: 1 }));
            // Obstacle collider poses are relative to their kinematic body. The
            // manifest's optional pieces describe the visible compound gate;
            // legacy/single-box entries still work through halfExtents.
            const parts = Array.isArray(obstacle.colliders) && obstacle.colliders.length
                ? obstacle.colliders
                : [{ position: [0, 0, 0], halfExtents: obstacle.halfExtents }];
            const colliders = parts.map(part => addPart(part, obstacle.surface || 'wood', body));
            obstacleBodies.push({ spec: obstacle, body, colliders });
        }

        // Bumpers are solid cylinders that bounce with restitution 1; boost, teleport and
        // cannon are pure zones evaluated by stepZones (cannon first, then teleporters, then boost).
        const mechanicIds = new Set();
        for (const mechanic of course.mechanics || []) {
            validateMechanic(mechanic);
            if (mechanicIds.has(mechanic.id)) throw new TypeError('Duplicate minigolf mechanic id');
            mechanicIds.add(mechanic.id);
            if (mechanic.kind !== 'bumper') continue;
            const collider = world.createCollider(RAPIER.ColliderDesc.cylinder(mechanic.height / 2, mechanic.radius)
                .setTranslation(mechanic.position[0], mechanic.position[1] + mechanic.height / 2, mechanic.position[2])
                .setFriction(0).setRestitution(1).setRestitutionCombineRule(RAPIER.CoefficientCombineRule.Max)
                .setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS), fixed);
            addSurface(collider, mechanic.surface || 'stone');
            bumpers.set(collider.handle, mechanic);
        }
        zones = ['cannon', 'teleport', 'boost'].flatMap(kind => (course.mechanics || []).filter(mechanic => mechanic.kind === kind));

        ballBody = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(...course.tee).setLinearDamping(0).setAngularDamping(0).setCcdEnabled(true));
        // Frictionless ball: rolling resistance and spin come from applyRolling.
        // The contact skin stops penetration recovery from braking on trimesh seams.
        ballCollider = world.createCollider(RAPIER.ColliderDesc.ball(BALL_RADIUS).setContactSkin(CONTACT_SKIN).setMass(0.22)
            .setFriction(0).setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min).setRestitution(0.12)
            .setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS), ballBody);
        ballBody.setBodyType(RAPIER.RigidBodyType.Fixed, true);
        previousPosition = array3(ballBody.translation());
        currentPosition = previousPosition.slice();
        previousRotation = array4(ballBody.rotation());
        currentRotation = previousRotation.slice();
    } catch (error) {
        events.free();
        world.free();
        throw error;
    }

    const control = ballControl(ballBody, () => resetRenderPose());
    // { wetness, puddles: [{ x, y, z, r }] } or null for a dry lane.
    let weather = null;

    // Keeps the first `count` candidates that lie on flat floor. The probe runs in its
    // own throwaway world with a single step, so the live world never sees a ray query
    // before its first step and stays bit-identical.
    function probePuddles(specs, count) {
        const accepted = [];
        if (!specs.length || !count) return accepted;
        const probe = new RAPIER.World({ x: 0, y: -gravity, z: 0 });
        try {
            const body = probe.createRigidBody(RAPIER.RigidBodyDesc.fixed());
            const kinds = new Map();
            for (const shape of course.colliders || []) {
                let collider = null;
                if (shape.type === 'box' && finiteVec3(shape.position) && finiteVec3(shape.halfExtents) && shape.halfExtents.every(value => value > 0)) {
                    const desc = RAPIER.ColliderDesc.cuboid(...shape.halfExtents).setTranslation(...shape.position);
                    collider = probe.createCollider(shape.rotation ? desc.setRotation(quat(shape.rotation)) : desc, body);
                } else if (shape.type === 'mesh' && numbers(shape.vertices) && integers(shape.indices) && shape.vertices.length >= 9 && shape.indices.length >= 3) {
                    collider = probe.createCollider(RAPIER.ColliderDesc.trimesh(Float32Array.from(shape.vertices), Uint32Array.from(shape.indices)), body);
                }
                if (collider) kinds.set(collider.handle, shape.surface || 'grass');
            }
            probe.step();
            const top = course.bounds.max[1] + 1, reach = top - course.bounds.min[1] + 2;
            const heightAt = (x, z) => {
                const hit = probe.castRayAndGetNormal(new RAPIER.Ray({ x, y: top, z }, DOWN), reach, true);
                if (!hit || hit.normal.y < PUDDLE_MIN_NORMAL || !FLOOR_SURFACES.has(kinds.get(hit.collider.handle))) return null;
                return top - hit.timeOfImpact;
            };
            for (const spec of specs) {
                if (accepted.length >= count) break;
                if (!spec || !Number.isFinite(spec.x) || !Number.isFinite(spec.z) || !(spec.r >= 0.15 && spec.r <= 1)) continue;
                const y = heightAt(spec.x, spec.z);
                if (y === null) continue;
                let flat = true;
                for (let i = 0; i < PUDDLE_RING && flat; i++) {
                    const angle = i / PUDDLE_RING * Math.PI * 2;
                    const rim = heightAt(spec.x + Math.cos(angle) * spec.r, spec.z + Math.sin(angle) * spec.r);
                    flat = rim !== null && Math.abs(rim - y) <= PUDDLE_FLATNESS;
                }
                if (flat) accepted.push({ x: spec.x, y, z: spec.z, r: spec.r });
            }
        } finally {
            probe.free();
        }
        return accepted;
    }

    // next: { wetness: 0..1, puddles: [{ x, z, r }], count? } or null for a dry lane.
    function setWeather(next) {
        if (disposed) return false;
        weather = null;
        if (!next) return true;
        const wetness = Number.isFinite(next.wetness) ? Math.max(0, Math.min(1, next.wetness)) : 0;
        const specs = Array.isArray(next.puddles) ? next.puddles : [];
        const count = Number.isInteger(next.count) ? Math.max(0, Math.min(MAX_PUDDLES, next.count)) : MAX_PUDDLES;
        const puddles = probePuddles(specs, count);
        if (wetness > 0 || puddles.length) weather = { wetness, puddles };
        return true;
    }
    function getPuddles() { return weather ? weather.puddles.map(puddle => ({ ...puddle })) : []; }

    function emit(type, position, extra = {}) {
        if (TERMINAL_EVENTS.has(type)) {
            activeShot = false;
            quietSteps = 0;
            shotLocked = type !== 'rest';
            resolvedShots++;
            activeSurfaceContacts.clear();
            resetZoneState(zoneState);
            ballBody.setLinvel({ x: 0, y: 0, z: 0 }, true);
            ballBody.setAngvel({ x: 0, y: 0, z: 0 }, true);
            ballBody.setBodyType(RAPIER.RigidBodyType.Fixed, true);
            resetRenderPose();
        }
        onEvent({ type, position: position.slice(), ...extra });
    }

    function updateObstacles() {
        for (const { spec, body } of obstacleBodies) {
            const { position, rotation } = obstaclePose(spec, time);
            body.setNextKinematicTranslation(vec3(position));
            body.setNextKinematicRotation(quat(rotation));
        }
    }

    function resolveConditions() {
        if (!activeShot) return;
        const position = getBall();
        const inWater = (course.water || []).some(volume => contains(volume, position));
        if (inWater) { emit('water', position, { speed: speed(ballBody.linvel()) }); return; }
        if (!contains(course.bounds, position)) { emit('out', position, { speed: speed(ballBody.linvel()) }); return; }
        const dx = position[0] - course.cup[0];
        const dz = position[2] - course.cup[2];
        const across = Math.hypot(dx, dz);
        const velocity = ballBody.linvel();
        if (dropsIn(position, across, velocity)) {
            emit('cup', position, { speed: speed(velocity) });
            return;
        }
        if (across < cupOpening) overCup = true;
        else if (overCup && !lipped && across >= cupOpening + LIP_MARGIN) { lipped = true; emit('lip', position, { speed: Math.hypot(velocity.x, velocity.z) }); }
        if (!zoneState.captured && time - shotStartedAt >= SHOT_TIMEOUT - 1e-9) { emit('rest', position, { forced: true }); return; }
        const angular = ballBody.angvel();
        // A held (cannon) or just teleported ball is not at rest.
        if (!zoneState.captured && time >= zoneState.teleportUntil && time > shotStartedAt + 0.15 && speed(velocity) < 0.075 && speed(angular) < 0.075 / BALL_RADIUS + 0.05) quietSteps++;
        else quietSteps = 0;
        if (quietSteps >= 30) emit('rest', position);
    }

    let shotStartedAt = 0;
    function getBall() { return array3(ballBody.translation()); }
    function resetRenderPose() {
        currentPosition = getBall();
        previousPosition = currentPosition.slice();
        currentRotation = array4(ballBody.rotation());
        previousRotation = currentRotation.slice();
    }
    function getObstacles() {
        return obstacleBodies.map(({ spec, body }) => ({ id: spec.id, position: array3(body.translation()), rotation: array4(body.rotation()) }));
    }
    function getSnapshot() {
        const velocity = ballBody.linvel();
        const alpha = Math.max(0, Math.min(1, accumulator / FIXED_STEP));
        const position = currentPosition.map((value, index) => lerp(previousPosition[index], value, alpha));
        return { position, rotation: slerpQuaternion(previousRotation, currentRotation, alpha), velocity: array3(velocity), moving: activeShot && (!!zoneState.captured || speed(velocity) > 0.075), time };
    }
    function step(dt) {
        if (disposed) throw new Error('Minigolf physics has been disposed');
        if (!Number.isFinite(dt) || dt <= 0) return { ...getSnapshot(), obstacles: getObstacles() };
        accumulator += Math.min(dt, FIXED_STEP * MAX_STEPS);
        let count = 0;
        while (accumulator + 1e-10 >= FIXED_STEP && count < MAX_STEPS) {
            const resolvedBeforeStep = resolvedShots;
            updateObstacles();
            previousPosition = currentPosition.slice();
            previousRotation = currentRotation.slice();
            world.step(events);
            currentPosition = getBall();
            currentRotation = array4(ballBody.rotation());
            time += FIXED_STEP;
            accumulator -= FIXED_STEP;
            count++;
            const bumped = [];
            events.drainCollisionEvents((first, second, started) => {
                if (first !== ballCollider.handle && second !== ballCollider.handle) return;
                const other = first === ballCollider.handle ? second : first;
                if (!started) { activeSurfaceContacts.delete(other); return; }
                activeSurfaceContacts.set(other, surfaces.get(other));
                if (bumpers.has(other)) bumped.push(bumpers.get(other));
                emit('impact', getBall(), { speed: speed(ballBody.linvel()), surface: surfaces.get(other) });
            });
            if (activeShot) {
                applyBumpers(bumped, control, emit);
                if (!zoneState.captured) applyRolling(world, ballBody, ballCollider, handle => surfaces.get(handle), weather);
                stepZones(zones, zoneState, control, time, { emit });
                if (!zoneState.captured) capLipHop(previousPosition, ballBody);
            }
            resolveConditions();
            if (resolvedShots !== resolvedBeforeStep) {
                // An event handler may already have positioned or launched the next ball.
                // Discard this frame's remaining time so that new turn never consumes it.
                accumulator = 0;
                break;
            }
        }
        if (accumulator >= FIXED_STEP) accumulator %= FIXED_STEP;
        return { ...getSnapshot(), obstacles: getObstacles() };
    }
    function shoot(direction, power) {
        if (disposed || activeShot || shotLocked || !validShot(direction, power)) return false;
        launch(ballBody, direction, power);
        resetZoneState(zoneState);
        activeShot = true;
        quietSteps = 0;
        overCup = lipped = false;
        shotStartedAt = time;
        return true;
    }
    function setBall(position) {
        if (disposed || !finiteVec3(position)) return false;
        ballBody.setBodyType(RAPIER.RigidBodyType.Fixed, true);
        ballBody.setTranslation(vec3(position), true);
        ballBody.setRotation({ x: 0, y: 0, z: 0, w: 1 }, true);
        ballBody.setLinvel({ x: 0, y: 0, z: 0 }, true);
        ballBody.setAngvel({ x: 0, y: 0, z: 0 }, true);
        resetRenderPose();
        activeSurfaceContacts.clear();
        resetZoneState(zoneState);
        activeShot = false;
        shotLocked = false;
        quietSteps = 0;
        overCup = lipped = false;
        return true;
    }
    function resetTime() {
        time = 0; accumulator = 0; shotStartedAt = 0;
        resetZoneState(zoneState);
        for (const { spec, body } of obstacleBodies) {
            const pose = obstaclePose(spec, 0), rotation = quat(pose.rotation);
            body.setTranslation(vec3(pose.position), true);
            body.setRotation(rotation, true);
            body.setNextKinematicTranslation(vec3(pose.position));
            body.setNextKinematicRotation(rotation);
        }
    }
    // Simulates the aimed shot in a lazily cloned world with the same rolling
    // code. The live world, time and events stay untouched.
    function predict(direction, power) {
        if (disposed || activeShot || shotLocked || !validShot(direction, power)) return null;
        if (!ghost) {
            const copy = RAPIER.World.restoreSnapshot(world.takeSnapshot());
            copy.timestep = FIXED_STEP;
            ghost = {
                world: copy, events: new RAPIER.EventQueue(true),
                ball: copy.getRigidBody(ballBody.handle), collider: copy.getCollider(ballCollider.handle),
                obstacles: obstacleBodies.map(({ spec, body }) => ({ spec, body: copy.getRigidBody(body.handle) })),
                zones: createZoneState()
            };
            ghost.control = ballControl(ghost.ball);
        }
        const { world: copy, events: queue, ball, collider, obstacles, control: ghostControl, zones: ghostZones } = ghost;
        resetZoneState(ghostZones);
        let atTime = time;
        // Mirror the live step order: after a step the obstacles sit at pose(t - dt),
        // and each step moves them to pose(t) before t advances.
        for (const { spec, body } of obstacles) {
            const pose = obstaclePose(spec, atTime - FIXED_STEP);
            body.setTranslation(vec3(pose.position), true);
            body.setRotation(quat(pose.rotation), true);
        }
        const start = getBall();
        ball.setBodyType(RAPIER.RigidBodyType.Fixed, true);
        ball.setTranslation(vec3(start), true);
        ball.setRotation({ x: 0, y: 0, z: 0, w: 1 }, true);
        launch(ball, direction, power);
        const limit = Math.max(1.5, 0.45 * power * MAX_ROLL);
        const points = [start];
        let before = start, last = start, travelled = 0, contactAt = -1, contactIndex = -1, hazard = null, zone = null, quiet = 0, cup = false;
        for (let stepIndex = 0; stepIndex < 360; stepIndex++) {
            for (const { spec, body } of obstacles) {
                const pose = obstaclePose(spec, atTime);
                body.setNextKinematicTranslation(vec3(pose.position));
                body.setNextKinematicRotation(quat(pose.rotation));
            }
            copy.step(queue);
            atTime += FIXED_STEP;
            let touchedWall = false, stopped = null;
            const bumped = [];
            queue.drainCollisionEvents((first, second, started) => {
                const other = first === collider.handle ? second : second === collider.handle ? first : null;
                if (!started || other === null) return;
                if (!FLOOR_SURFACES.has(surfaces.get(other))) touchedWall = true;
                if (bumpers.has(other)) bumped.push(bumpers.get(other));
            });
            // Same order as the live step; teleporters and cannons end the path.
            applyBumpers(bumped, ghostControl);
            applyRolling(copy, ball, collider, handle => surfaces.get(handle), weather);
            stepZones(zones, ghostZones, ghostControl, atTime, { stop: kind => { stopped = kind; } });
            if (!ghostZones.captured) capLipHop(before, ball);
            const position = array3(ball.translation());
            before = position;
            const stepLength = Math.hypot(position[0] - last[0], position[1] - last[1], position[2] - last[2]);
            if (contactAt >= 0 && travelled + stepLength - contactAt >= 0.9) {
                // End exactly 0.9 m after the first wall contact.
                const keep = stepLength > 0 ? (contactAt + 0.9 - travelled) / stepLength : 0;
                last = last.map((value, axis) => value + (position[axis] - value) * keep);
                break;
            }
            travelled += stepLength;
            const previous = points[points.length - 1];
            if (touchedWall && contactAt < 0) {
                contactAt = travelled;
                points.push(position);
                contactIndex = points.length - 1;
            } else if (Math.hypot(position[0] - previous[0], position[2] - previous[2]) >= 0.08) points.push(position);
            last = position;
            if (stopped) { zone = stopped; break; }
            if ((course.water || []).some(volume => contains(volume, position))) { hazard = 'water'; break; }
            if (!contains(course.bounds, position)) { hazard = 'out'; break; }
            const across = Math.hypot(position[0] - course.cup[0], position[2] - course.cup[2]);
            if (dropsIn(position, across, ball.linvel())) { cup = true; break; }
            if (travelled >= limit && across >= cupOpening) break;
            quiet = speed(ball.linvel()) < 0.075 ? quiet + 1 : 0;
            if (quiet >= 30) break;
        }
        if (points[points.length - 1] !== last) points.push(last);
        ball.setBodyType(RAPIER.RigidBodyType.Fixed, true);
        return { points, contactIndex, hazard, zone, cup };
    }

    function dispose() {
        if (disposed) return;
        disposed = true;
        if (ghost) { ghost.events.free(); ghost.world.free(); ghost = null; }
        events.free();
        world.free();
    }

    setWeather(initialWeather);
    return { step, shoot, predict, setBall, getBall, getSnapshot, getObstacles, resetTime, setWeather, getPuddles, dispose };
}
