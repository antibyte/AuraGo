import { clamp } from './maps.js';
import { cell } from './world.js';
import { streetHeight } from './erosion.js';

// Keep the near plane clear even at wide FOV. The camera can climb a single
// terrain course, but flying into a cliff must never snap it to the summit.
const radius = 0.12, clearance = 0.28, step = 0.32;
const ridges = new WeakMap();

// The skyline and the upper part of Frostpass exist only in the renderer.
// Index the actual boxes once, alongside the mesh, without adding AI colliders.
export function terrainBoxes(world, box) {
    const rows = [], tops = world.summits = [];
    ridges.set(world, rows);
    return (x, y, z, width, height, depth, ...finish) => {
        // Bright ledges carry loose snow. Bare rock and the caps of the trees do not.
        if (y + height / 2 > 11 && finish[0] >> 16 > 0xc8 && finish[0] !== 0xd4e1e4) tops.push([x, y + height / 2, z]);
        const rx = width / 2 + radius, rz = depth / 2 + radius;
        if (Math.abs(x) <= 59 + rx && Math.abs(z) <= 39 + rz) {
            const bounds = { x0: x - rx, x1: x + rx, z0: z - rz, z1: z + rz,
                bottom: y - height / 2, top: y + height / 2 };
            const end = Math.min(39, Math.round(bounds.z1));
            for (let i = Math.max(-39, Math.round(bounds.z0)); i <= end; i++)
                (rows[i + 40] ??= []).push(bounds);
        }
        return box(x, y, z, width, height, depth, ...finish);
    };
}

function ground(w, x, z) {
    if (!w?.paving) return 0;
    const y = streetHeight(w, x, z);
    if (!y) return 0;
    return Math.max(y, streetHeight(w, x - radius, z - radius), streetHeight(w, x + radius, z - radius),
        streetHeight(w, x - radius, z + radius), streetHeight(w, x + radius, z + radius));
}

function attempt(w, camera, x, y, z) {
    let floor = ground(w, x, z), roof = Infinity;
    if (w) {
        for (const b of w.bins[cell(x, z)]) {
            if (b.gone || (b.kind !== 'hill' && b.kind !== 'rock')) continue;
            if (x < b.x0 - radius || x > b.x1 + radius || z < b.z0 - radius || z > b.z1 + radius) continue;
            // Only a bored rock vault has traversable space under the mountain.
            if (b.kind === 'rock' && b.y > 0 && camera.y <= b.y) roof = Math.min(roof, b.y);
            else if (b.solids) {
                for (const s of b.solids)
                    if (x >= s[0] - radius && x <= s[3] + radius && z >= s[2] - radius && z <= s[5] + radius)
                        floor = Math.max(floor, s[4]);
            } else floor = Math.max(floor, b.y + b.h);
        }
        // Join stacked decorative ledges into one face so the camera cannot
        // get caught between slivers of snow. Preserve the open space under
        // the overhang projecting beyond both tunnel mouths.
        const row = ridges.get(w)?.[Math.round(z) + 40];
        let bottom = Infinity, top = -Infinity;
        if (row) for (const b of row) {
            if (x < b.x0 || x > b.x1 || z < b.z0 || z > b.z1) continue;
            bottom = Math.min(bottom, b.bottom);
            top = Math.max(top, b.top);
        }
        if (bottom > 0 && camera.y <= bottom) roof = Math.min(roof, bottom);
        else floor = Math.max(floor, top);
    }
    const low = floor + clearance, high = Math.min(38, roof - clearance);
    if (low > high || ((x !== camera.x || z !== camera.z) &&
        (low > camera.y + step || high < camera.y - step))) return false;
    camera.x = x;
    camera.z = z;
    camera.y = clamp(y, low, high);
    return true;
}

export function flySurface(world, camera, x, y, z) {
    if (attempt(world, camera, x, y, z)) return;
    // Slide along the face while retaining vertical control against steep rock.
    if (x !== camera.x && z !== camera.z &&
        (attempt(world, camera, x, y, camera.z) || attempt(world, camera, camera.x, y, z))) return;
    attempt(world, camera, camera.x, y, camera.z);
}
