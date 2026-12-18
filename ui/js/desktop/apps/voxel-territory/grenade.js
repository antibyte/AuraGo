import { groundSurface } from './footsteps.js';
import { streetHeight } from './erosion.js';
import { softGround } from './verges.js';
import { trace } from './world.js';

export const fuse = 3;
export const interval = 1 / 30;
const radius = 0.0875;

// Test the actual supporting face. A crate above a grassy patch is still hard.
function yielding(w, box, x, y, z) {
    if (box?.kind === 'hill') return true;
    if (box && (box.kind !== 'tunnel' || Math.abs(y) > 0.001)) return false;
    if (y < -0.001) return true; // Exposed earth inside a crater.
    if (w.site.blocks.some(([cx, cz, width, depth]) =>
        Math.abs(cx - x) < width / 2 && Math.abs(cz - z) < depth / 2)) return false;
    return groundSurface(w.index) !== 'stone' || softGround(w.index, x, 0, z);
}

// One fixed sweep for the live throw and the bot's private prediction.
// Keep testing support after settling, since a floor may disappear under us.
export function bounce(w, p) {
    p.vy -= 17 * interval;
    const speed = Math.hypot(p.vx, p.vy, p.vz);
    const dx = p.vx / speed, dy = p.vy / speed, dz = p.vz / speed;
    const edge = dy < 0 ? -radius : radius;
    const hit = {};
    const length = speed * interval;
    const d = trace(w, p.x, p.y + edge, p.z, dx, dy, dz, length, hit);
    p.x += dx * d;
    p.y += dy * d;
    p.z += dz * d;
    if (d >= length) return;
    const y = p.y + edge;
    const box = hit.distance === d ? hit.box : null;
    const axis = box ? hit.axis : Math.abs(y - streetHeight(w, p.x, p.z)) < 0.001 ? 1 :
        Math.abs(dx) > Math.abs(dz) ? 0 : 2;
    if (axis !== 1) {
        const key = axis === 0 ? 'x' : 'z';
        p[key] -= Math.sign(p['v' + key]) * radius;
        p['v' + key] *= -0.31;
        return;
    }
    p.y -= Math.sign(dy) * 0.001;
    if (dy > 0) {
        p.vy *= -0.24;
        return;
    }
    const soft = yielding(w, box, p.x, y, p.z);
    const first = !p.landed;
    p.landed = true;
    const friction = soft ? 0.1 : 0.34;
    p.vx *= friction;
    p.vz *= friction;
    p.vy *= soft ? -0.065 : -0.24;
    if (p.vy < 0.8) p.vy = 0;
    if (Math.hypot(p.vx, p.vz) < 0.2) p.vx = p.vz = 0;
    if (first) return { x: p.x, y, z: p.z, groundImpact: true, soft };
}
