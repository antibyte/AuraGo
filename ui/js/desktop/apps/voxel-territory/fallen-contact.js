import { clamp } from './maps.js';
import { forwardLanding, woundPose } from './wound-fall.js';
import { crawls } from './crawl-pace.js';
import { clear, floorAt } from './world.js';

// Use the same fall side and space alongside walls in both the worker and the rig.
export function fallDirection(a) {
    const prone = a.height < 1;
    const run = clamp((a.fall?.speed || 0) / 5.8, 0, 1);
    const angle = (a.fall?.from ?? a.yaw) - a.yaw;
    const variation = (a.id * 7 + a.deaths * 3) % 11;
    const side = Math.abs(Math.sin(angle)) > 0.18 ? -Math.sign(Math.sin(angle)) : variation % 2 ? 1 : -1;
    const back = !prone && Math.cos(angle) > run * 0.72 - 0.08;
    return { prone, run, variation, side, back };
}

// Prefer the direction of impact, but roll along a wall instead of through it.
// Both the head and the boots must fit on the same level of a walkway.
export function heading(a, motion, ground, clear) {
    const { floor, side, back, run } = motion;
    const angle = (a.fall?.from ?? a.yaw) - a.yaw;
    const turn = (back ? 1 : -1) * side * (0.17 + Math.abs(Math.sin(angle)) * 0.74 + run * 0.12);
    if (!clear) return turn;
    for (const offset of [0, 0.36, -0.36, 0.77, -0.77, 1.17, -1.17, 1.55, -1.55]) {
        const yaw = a.yaw - turn - offset;
        const fits = (d) => {
            const x = a.x + Math.cos(yaw) * d, z = a.z + Math.sin(yaw) * d;
            const y = ground(x, z, floor);
            return Math.abs(y - floor) < 0.58 && clear(x, z, y);
        };
        if (fits(0.52) && fits(-0.52) && fits(0.95) && fits(-0.95)) return turn + offset;
    }
    return turn;
}

// A casualty's game position is the rescue point. The shoulders and head
// can land more than a metre away. Test the shot segment against low volumes
// in the fallen figure's frame, independently of camera and render quality.
export function fallenContact(g, a, b, dx, dy, dz, range) {
    const rx = b.x - a.x, rz = b.z - a.z, ry = b.y - a.y - a.height * 0.9;
    const t = clamp(rx * dx + (ry + 0.3) * dy + rz * dz, 0, range);
    if ((rx - dx * t) ** 2 + (ry + 0.3 - dy * t) ** 2 + (rz - dz * t) ** 2 > 2 ** 2) return;

    const motion = fallDirection(b), crawl = b.fall?.crawl;
    const { prone, run, side, back } = motion;
    const crawling = crawl && g.time >= crawl.start + crawls[crawl.style].brace * 0.5;
    const forward = forwardLanding(b.fall);
    let yaw = b.yaw;
    if (crawling) yaw = crawl.yaw;
    else if (!prone && !forward) {
        const ground = (x, z, y) => floorAt(g.world, x, z, y);
        const room = (x, z, y) => clear(g.world, x, z, y, 0.28, 0.55);
        motion.floor = ground(b.x, b.z, b.y);
        yaw -= heading(b, motion, ground, room);
    }
    const cos = Math.cos(yaw), sin = Math.sin(yaw);
    const fx = rx * cos + rz * sin, fz = rz * cos - rx * sin;
    const vx = dx * cos + dz * sin, vz = dz * cos - dx * sin;
    let nearest = range;
    function volume(forward, height, lateral, length, up, width) {
        const x = (fx + forward) / length, y = (ry + height) / up, z = (fz + lateral) / width;
        const u = vx / length, v = dy / up, w = vz / width;
        const k = u * u + v * v + w * w, dot = x * u + y * v + z * w;
        const disc = dot * dot - k * (x * x + y * y + z * z - 1);
        if (dot > 0 && disc >= 0) nearest = Math.min(nearest, Math.max(0, (dot - Math.sqrt(disc)) / k));
    }

    // Retain the pelvis/feet target used by nearby bots during a fall.
    volume(0, 0.19, 0, 0.45, 0.24, 0.32);
    if (forward) {
        // Follow the chest until the knees or both boots plant. Then
        // approximate the short physics handoff in this same local frame.
        const plan = b.fall.wound;
        const age = Math.max(0, g.time - b.hitAt);
        const t = clamp((age - plan.release) / 0.4, 0, 1);
        const pose = t < 1 && woundPose(plan, Math.min(age, plan.release));
        const hip = pose ? pose.advance + (forward - pose.advance) * t : forward;
        const h = pose ? pose.height + (0.21 - pose.height) * t : 0.21;
        const angle = pose ? pose.lean + (1.51 - pose.lean) * Math.min(1, t * 1.5) : 1.51;
        const x = Math.sin(angle), y = Math.cos(angle);
        volume(hip * 0.5, h * 0.5, 0, 0.42, 0.28, 0.29);
        volume(hip, h, 0, 0.34, 0.23, 0.31);
        volume(hip + 0.35 * x, h + 0.35 * y, 0, 0.32, 0.27, 0.35);
        volume(hip + 0.68 * x, h + 0.68 * y, 0, 0.24, 0.24, 0.24);
    } else if (crawling) {
        const raised = clamp((crawl.end - g.time) / Math.max(0.01, crawl.end - crawl.stop), 0, 1);
        volume(0.18, 0.25 + 0.23 * raised, 0, 0.56, 0.26, 0.33);
        volume(-0.49, 0.17, 0, 0.52, 0.19, 0.3);
    } else if (prone) {
        volume(0.58, 0.19, 0, 0.55, 0.2, 0.3);
        volume(1.25, 0.27, 0, 0.49, 0.24, 0.34);
    } else {
        const settle = clamp((g.time - b.hitAt - 0.22) / 0.58, 0, 1);
        const duck = b.height < 1.6 ? 1 : 0;
        const hip = back ? -0.5 - duck * 0.14 + run * 0.4 : 0.13 + run * 0.08;
        const offset = side * (back ? 0.2 : 0.08) * settle;
        const chest = hip + (back ? -0.34 : 0.38);
        const h = (1 - settle) * (duck ? 0.8 : 1.14) + settle * (back ? 0.39 : 0.27);
        volume(chest * settle, h, back ? offset : -side * 0.12 * run * settle, 0.52, 0.29, 0.38);
        volume(hip * settle, 0.21, offset, 0.4, 0.24, 0.32);
        volume((hip + (back ? 0.52 : -0.57)) * settle, 0.2, side * 0.18 * settle, 0.51, 0.24, 0.32);
    }
    if (nearest < range) return { zone: 'down', range: nearest };
}
