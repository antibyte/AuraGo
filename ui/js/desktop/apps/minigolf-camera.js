// Course intro flight (P2): pure math on [x, y, z] arrays so Node tests can run it.
const BEHIND = 2.2, ABOVE = 3.2, AHEAD = 2.5, PHASE_A = .6;
const smooth = t => t * t * (3 - 2 * t);
const distance = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);

export function pathLength(path) {
    let total = 0;
    for (let i = 1; i < (path?.length || 0); i++) total += distance(path[i - 1], path[i]);
    return total;
}

export const introDuration = path => Math.min(6, Math.max(2.5, .35 * pathLength(path)));

// Overview pose. Small islands (half axis up to 5.5 m, the P2 courses) keep the fixed view of the tee/cup midpoint
// at offset (10, 13, 14). A larger course is framed by its playable area: the bounding box of `path` and every
// corridor plus MARGIN on each side, looked at from `clamp(3.4 * half extent, 21.6, 90)` m (a course without routes
// falls back to its island). For the six shipped worlds fit the projected route to the viewport.
// The island sizes the shadow camera (`shadowHalf`, half-width of the sun shadow
// camera) and the open water disc (`waterRadius`), because both have to cover everything that is drawn.
// `fogScale` (at most 1) shrinks the fog density in step with the view distance beyond the fixed P2 distance, so
// the playable area is as clear as before.
const VIEW = [10, 13, 14], VIEW_LENGTH = Math.hypot(...VIEW), MARGIN = 2.5;
const clamp = (value, low, high) => Math.max(low, Math.min(high, value));

// Plan-view bounding box of every route of the course, or null without usable points.
function playableBox(course) {
    const lines = [course.path, ...(Array.isArray(course.corridors) ? course.corridors : [])];
    const box = { minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity };
    for (const line of lines) {
        if (!Array.isArray(line)) continue;
        for (const point of line) {
            if (!Array.isArray(point) || !Number.isFinite(point[0]) || !Number.isFinite(point[2])) continue;
            box.minX = Math.min(box.minX, point[0]); box.maxX = Math.max(box.maxX, point[0]);
            box.minZ = Math.min(box.minZ, point[2]); box.maxZ = Math.max(box.maxZ, point[2]);
        }
    }
    return Number.isFinite(box.minX) ? box : null;
}

export function hasLandscape(world) {
    return world === 'pirate' || world === 'temple' || world === 'moon' ||
        world === 'volcano' || world === 'frost' || world === 'mars';
}

// Fit the actual projected lines (both fork branches and the raised parts
// of loops) with clearance for the HUD. A long diagonal need not leave two
// thirds of the frame empty. Keep the established orbit direction.
function landscapeDistance(course, target, aspect) {
    const side = Math.hypot(VIEW[0], VIEW[2]);
    const sin = VIEW[0] / side, cos = VIEW[2] / side;
    const tan = Math.tan(43 * Math.PI / 360);
    // Keep a strip of water or sky in view on the compact opening holes.
    let distance = course.number <= 18 ? Math.max(28, 2.45 * Math.max(...course.island.half)) : VIEW_LENGTH;
    for (const line of [course.path, ...(Array.isArray(course.corridors) ? course.corridors : [])]) {
        if (!Array.isArray(line)) continue;
        for (const p of line) {
            if (!Array.isArray(p) || !p.slice(0, 3).every(Number.isFinite) || p.length < 3) continue;
            const [px, py, pz] = p;
            const x = px - target[0], y = py - target[1], z = pz - target[2];
            const forward = sin * x + cos * z;
            const depth = (forward * side + y * VIEW[1]) / VIEW_LENGTH;
            const horizontal = Math.abs(x * cos - z * sin);
            const vertical = Math.abs((y * side - forward * VIEW[1]) / VIEW_LENGTH);
            distance = Math.max(distance, depth + (horizontal + 2.6) / (tan * aspect * .72),
                depth + (vertical + 2.25) / (tan * .68));
        }
    }
    return Math.min(90, distance);
}

export function overviewFor(course, aspect = 16 / 9) {
    const { tee, cup } = course, island = course.island;
    const half = Array.isArray(island?.half) ? island.half : null;
    const islandSpan = half ? Math.max(Number(half[0]) || 0, Number(half[1]) || 0) : 0;
    if (islandSpan <= 5.5) {
        const target = [0, 1, 2].map(a => (tee[a] + cup[a]) / 2);
        return { position: target.map((value, a) => value + VIEW[a]), target, shadowHalf: 9, waterRadius: 60, fogScale: 1 };
    }
    const box = playableBox(course), centre = Array.isArray(island.center) ? island.center : [0, 0], height = (tee[1] + cup[1]) / 2;
    const target = box ? [(box.minX + box.maxX) / 2, height, (box.minZ + box.maxZ) / 2] : [centre[0], height, centre[1]];
    const span = box ? Math.max(box.maxX - box.minX, box.maxZ - box.minZ) / 2 + MARGIN : islandSpan;
    const distance = box && hasLandscape(course.world) ? landscapeDistance(course, target, aspect > 0 ? aspect : 16 / 9)
        : clamp(span * 3.4, 21.6, 90);
    return {
        position: target.map((value, a) => value + VIEW[a] / VIEW_LENGTH * distance), target,
        shadowHalf: Math.max(9, islandSpan + 1.5), waterRadius: Math.max(60, islandSpan * 5), fogScale: Math.min(1, VIEW_LENGTH / distance)
    };
}

export function createIntro(path, endPosition, endTarget) {
    if (!Array.isArray(path) || path.length < 2) return null;
    const cumulative = [0];
    for (let i = 1; i < path.length; i++) cumulative.push(cumulative[i - 1] + distance(path[i - 1], path[i]));
    const total = cumulative[cumulative.length - 1];
    if (!(total > .5)) return null;
    const duration = introDuration(path), here = [0, 0, 0], ahead = [0, 0, 0];
    function along(d, out) {
        let i = 1;
        while (i < path.length - 1 && cumulative[i] < d) i++;
        const span = cumulative[i] - cumulative[i - 1] || 1, k = Math.max(0, Math.min(1, (d - cumulative[i - 1]) / span));
        for (let a = 0; a < 3; a++) out[a] = path[i - 1][a] + (path[i][a] - path[i - 1][a]) * k;
        return out;
    }
    function poseA(u, position, target) {
        const d = smooth(Math.max(0, Math.min(1, u))) * total;
        along(d, here); along(Math.min(total, d + AHEAD), ahead);
        let hx = ahead[0] - here[0], hz = ahead[2] - here[2], length = Math.hypot(hx, hz);
        if (length < 1e-4) {
            const a = path[path.length - 2], b = path[path.length - 1];
            hx = b[0] - a[0]; hz = b[2] - a[2]; length = Math.hypot(hx, hz) || 1;
        }
        hx /= length; hz /= length;
        position[0] = here[0] - hx * BEHIND; position[1] = here[1] + ABOVE; position[2] = here[2] - hz * BEHIND;
        target[0] = ahead[0]; target[1] = ahead[1]; target[2] = ahead[2];
    }
    const endA = [[0, 0, 0], [0, 0, 0]];
    poseA(1, endA[0], endA[1]);
    return {
        duration,
        // Writes the camera pose for `time` seconds into position/target; returns true when finished.
        sample(time, position, target) {
            const t = Math.max(0, Math.min(1, time / duration));
            if (t <= PHASE_A) { poseA(t / PHASE_A, position, target); return false; }
            const k = smooth((t - PHASE_A) / (1 - PHASE_A));
            for (let a = 0; a < 3; a++) {
                position[a] = endA[0][a] + (endPosition[a] - endA[0][a]) * k;
                target[a] = endA[1][a] + (endTarget[a] - endA[1][a]) * k;
            }
            return t >= 1;
        }
    };
}

// Exact critically damped step: approaches the goal without ever passing it, at any frame time.
function damp(state, goal, omega, dt) {
    const decay = Math.exp(-omega * dt), gap = state.x - goal, push = (state.v + omega * gap) * dt;
    state.v = (state.v - omega * push) * decay;
    state.x = goal + (gap + push) * decay;
    return state.x;
}

// Look-ahead into the rolling direction (metres per m/s and its cap), the lens opening at speed and the cup close-up.
const LEAD = .15, LEAD_MAX = 1.25, FOV_OPEN = 4.5, FOV_FROM = 3.5, FOV_FULL = 11, DRAMA_DISTANCE = 4.2, DRAMA_FOV = 3, KICK_TIME = .25;

// Transient camera moves on top of the orbit camera: apply() right before rendering, restore() right after, so
// the controls, the follow camera and the HUD never adopt them.
export function createCameraFeel(camera) {
    const leadX = { x: 0, v: 0 }, leadZ = { x: 0, v: 0 }, open = { x: 0, v: 0 }, close = { x: 0, v: 0 }, tail = { x: 0, v: 0 };
    // The last pose that was really drawn, when it differed from the orbit camera.
    const seen = new Float64Array(6);
    let shown = false;
    let held = false, x = 0, y = 0, z = 0, qx = 0, qy = 0, qz = 0, qw = 1, fov = 0, kickTime = 0, kickStrength = 0;
    return {
        get drama() { return close.x; },
        get kicking() { return kickTime; },
        reset() { for (const state of [leadX, leadZ, open, close, tail]) state.x = state.v = 0; kickTime = 0; shown = false; },
        // Gives the orbit camera the drawn pose, so another camera move can start from what is on screen.
        // Only the lens keeps easing out; false when nothing was added on top of the orbit camera.
        handOver(target) {
            const had = shown;
            if (had) { camera.position.set(seen[0], seen[1], seen[2]); target.set(seen[3], seen[4], seen[5]); }
            tail.x = Math.max(tail.x, close.x); tail.v = close.v;
            for (const state of [leadX, leadZ, close]) state.x = state.v = 0;
            shown = false;
            return had;
        },
        kick(strength) { kickStrength = Math.max(kickTime > 0 ? kickStrength : 0, Math.min(1, strength)); kickTime = KICK_TIME; },
        // state: { target, ball, velocity, lead, cup, drama }
        apply(dt, state) {
            const velocity = state.lead ? state.velocity : null, speed = velocity ? Math.hypot(velocity[0], velocity[2]) : 0;
            const reach = speed > 0 ? Math.min(LEAD_MAX, speed * LEAD) / speed : 0;
            const ax = damp(leadX, velocity ? velocity[0] * reach : 0, 3.2, dt), az = damp(leadZ, velocity ? velocity[2] * reach : 0, 3.2, dt);
            const lens = damp(open, velocity ? Math.max(0, Math.min(1, (speed - FOV_FROM) / (FOV_FULL - FOV_FROM))) : 0, 3.5, dt);
            const near = damp(close, state.drama ? 1 : 0, state.drama ? 5.5 : 4, dt);
            let kx = 0, ky = 0;
            if (kickTime > 0) {
                kickTime = Math.max(0, kickTime - dt);
                const amount = .06 * kickStrength * (kickTime / KICK_TIME) ** 2, swing = (KICK_TIME - kickTime) * 75;
                kx = Math.sin(swing) * amount; ky = Math.sin(swing * 1.37) * amount * .7;
                if (!kickTime) kickStrength = 0;
            }
            const zoomed = Math.max(near, damp(tail, 0, 4, dt));
            shown = false;
            if (Math.abs(ax) + Math.abs(az) + lens + zoomed < 1e-3 && !kx && !ky) return;
            held = true;
            const p = camera.position, q = camera.quaternion, target = state.target;
            x = p.x; y = p.y; z = p.z; qx = q.x; qy = q.y; qz = q.z; qw = q.w; fov = camera.fov;
            let tx = target.x + ax, ty = target.y, tz = target.z + az;
            let ox = p.x - target.x, oy = p.y - target.y, oz = p.z - target.z;
            const cup = state.cup;
            if (cup && near > 0) {
                // Frame the ball and the cup together and move in along the current view direction.
                tx += ((state.ball.x + cup[0]) / 2 - tx) * near; ty += (cup[1] - ty) * near; tz += ((state.ball.z + cup[2]) / 2 - tz) * near;
                const distance = Math.hypot(ox, oy, oz) || 1, scale = 1 + (Math.min(distance, DRAMA_DISTANCE) / distance - 1) * near;
                ox *= scale; oy *= scale; oz *= scale;
            }
            p.x = tx + ox + kx; p.y = ty + oy + ky; p.z = tz + oz;
            camera.lookAt(tx + kx, ty + ky, tz);
            seen[0] = p.x; seen[1] = p.y; seen[2] = p.z; seen[3] = tx + kx; seen[4] = ty + ky; seen[5] = tz; shown = true;
            const next = fov + FOV_OPEN * lens - DRAMA_FOV * zoomed;
            if (Math.abs(next - fov) > 1e-3) { camera.fov = next; camera.updateProjectionMatrix(); }
        },
        restore() {
            if (!held) return;
            held = false;
            camera.position.set(x, y, z); camera.quaternion.set(qx, qy, qz, qw);
            if (camera.fov !== fov) { camera.fov = fov; camera.updateProjectionMatrix(); }
            camera.updateMatrixWorld();
        }
    };
}
