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
