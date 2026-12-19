import { clear, floorAt } from './world.js';
import { insideConvoy } from './convoy.js';
import { STEP } from './maps.js';
import { crawlCycle, crawls, haltCrawl } from './crawl-pace.js';
import { forwardLanding } from './wound-fall.js';
import { fallDirection, heading } from './fallen-contact.js';

// The worker has no rendered skeleton. Orient a torso/leg footprint using
// the same wall-aware fall direction as the casualty hit volumes.
function footprint(g, a) {
    const motion = fallDirection(a), c = a.fall?.crawl;
    const turned = c && g.time >= c.start + crawls[c.style].brace * 0.5;
    let yaw = turned ? c.yaw : a.yaw;
    const forward = forwardLanding(a.fall);
    if (!turned && !motion.prone && !forward) {
        const ground = (x, z, y) => floorAt(g.world, x, z, y);
        motion.floor = ground(a.x, a.z, a.y);
        yaw -= heading(a, motion, ground, (x, z, y) => clear(g.world, x, z, y, 0.28, 0.55));
    }
    const u = Math.cos(yaw), v = Math.sin(yaw);
    // A prone actor's rescue point is near the boots. A moving casualty's
    // point travels with the pelvis instead.
    const offset = forward || (turned ? -0.08 : motion.prone ? 0.82 : motion.back ? -0.34 + 0.4 * motion.run : 0.08);
    return { x: a.x + u * offset, z: a.z + v * offset, u, v };
}

function pinned(g, a) {
    let self;
    for (const b of g.actors) {
        if (b.id === a.id || !(b.fall?.launch || (!b.hp && (b.fall || b.down)))) continue;
        if (Math.abs(b.y - a.y) > 0.95 || (b.x - a.x) ** 2 + (b.z - a.z) ** 2 > 3.6 ** 2) continue;
        self ??= footprint(g, a);
        const other = footprint(g, b), x = other.x - self.x, z = other.z - self.z;
        // Test both axes of both oriented bodies. Parallel neighbours on
        // the same floor still have space to move independently.
        const along = Math.abs(self.u * other.u + self.v * other.v);
        const across = Math.abs(self.u * other.v - self.v * other.u);
        const length = 0.91 * (1 + along) + 0.33 * across;
        const width = 0.33 * (1 + along) + 0.91 * across;
        if (Math.abs(x * self.u + z * self.v) < length && Math.abs(z * self.u - x * self.v) < width &&
            Math.abs(x * other.u + z * other.v) < length && Math.abs(z * other.u - x * other.v) < width) return true;
    }
    return false;
}

function medicClose(g, a) {
    for (const b of g.actors) {
        if (b.role !== 1 || b.team !== a.team || !b.hp || !b.syringes || Math.abs(a.y - b.y) > 0.85) continue;
        if ((b.x - a.x) ** 2 + (b.z - a.z) ** 2 < 2.45 ** 2) return true;
    }
    return false;
}

function safe(w, x, y, z) {
    if (!clear(w, x, z, y, 0.39, 0.98) || insideConvoy(w.convoy, x, z, y, 0.98, 0.45)) return false;
    if (Math.abs(floorAt(w, x, z, y) - y) > 0.045) return false;
    for (const fires of [w.burning, w.debris]) for (const f of fires) {
        if (Math.abs(f.y - y) < 1.25 && (f.x - x) ** 2 + (f.z - z) ** 2 < (f.size + 0.55) ** 2) return false;
    }
    return true;
}

function choose(g, a) {
    const w = g.world;
    // Keep casualties in the active escort group available to its medics.
    // Once the vehicle parks at the depot, only its actual hull blocks a route.
    const escort = g.objective;
    if (escort.tank && Math.hypot(a.x - escort.x, a.z - escort.z) < 18) return;
    if (medicClose(g, a) || !safe(w, a.x, a.y, a.z)) return;
    const style = (Math.floor(a.seed * 4) + a.deaths) & 3;
    const p = crawls[style], stop = g.time + p.brace + p.cycles * p.seconds;
    const away = (a.fall.from ?? a.yaw) + Math.PI, bias = 0.48 * (a.tempo - 0.5);
    // Leave room for the trailing boots and the head beyond the last
    // hand placement. Sample both sides to reject narrow, broken ledges.
    for (const turn of [0, 0.48, -0.48, 0.96, -0.96, 1.32, -1.32]) {
        const yaw = away + bias + p.lead * turn;
        const dx = Math.cos(yaw), dz = Math.sin(yaw);
        let fits = true;
        for (let d = -0.6; d < p.stride * p.cycles + 0.83; d += 0.2) {
            const x = a.x + dx * d, z = a.z + dz * d;
            if (!safe(w, x, a.y, z) ||
                Math.abs(floorAt(w, x - dz * 0.26, z + dx * 0.26, a.y) - a.y) > 0.045 ||
                Math.abs(floorAt(w, x + dz * 0.26, z - dx * 0.26, a.y) - a.y) > 0.045) {
                fits = false;
                break;
            }
        }
        if (fits) return { style, x: a.x, y: a.y, z: a.z, yaw, start: g.time, stop, end: stop + p.rest };
    }
}

export function crawlTick(g, a) {
    const c = a.fall?.crawl;
    if (!c) {
        if (a.down - g.time < 8 || !a.fall) { a.crawlAt = 0; return; }
        if (a.shock || g.time - (a.fall.slide?.at ?? -10) < 3) return;
        if (pinned(g, a)) {
            // A revival or respawn can free the casualty. Do not start a
            // pose clock or spend the single attempt while pinned.
            a.crawlAt = g.time + 0.5;
            return;
        }
        const plan = choose(g, a);
        if (plan) a.fall = { ...a.fall, crawl: plan };
        else a.crawlAt = 0;
        return;
    }
    if (a.shock) {
        haltCrawl(a, g.time - STEP, true);
        return;
    }
    const d = crawls[c.style].stride * crawlCycle(c, g.time);
    const dx = Math.cos(c.yaw), dz = Math.sin(c.yaw);
    const x = c.x + dx * d, z = c.z + dz * d;
    const recheck = (g.tick + a.id) % 8 === 0;
    if ((recheck && (pinned(g, a) || medicClose(g, a) || !safe(g.world, x + dx * 0.61, a.y, z + dz * 0.61))) ||
        insideConvoy(g.world.convoy, x, z, a.y, 0.98, 0.4) || !clear(g.world, x, z, a.y, 0.36, 0.98) ||
        Math.abs(floorAt(g.world, x, z, a.y) - a.y) > 0.045) {
        haltCrawl(a, g.time - STEP);
        return;
    }
    a.x = x;
    a.z = z;
    if (g.time >= c.stop) a.crawlAt = 0;
}
