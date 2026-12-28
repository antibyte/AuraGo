import { clamp, random, STEP } from './maps.js';
import { clear, floorAt, trace } from './world.js';
import { event, suffer, joinWave } from './rules.js';
import { haltCrawl } from './crawl-pace.js';

// Damage, throw previews and evacuation must agree on what stops a blast.
export function endpoint(w, p, x, y, z) {
    const dx = x - p.x,
        dy = y - p.y,
        dz = z - p.z;
    const d = Math.hypot(dx, dy, dz);
    return d < 0.05 || trace(w, p.x, p.y, p.z, dx / d, dy / d, dz / d, d) >= d - 0.04;
}

// Horizontal travel on open, level ground at a one-metre separation.
// Spread and strength are game tuning parameters, independent of the VFX.
const travel = { launcher: 2, mortar: 2, bomb: 2, grenade: 0.26, mine: 0.52, fuel: 1.15, support: 10, satchel: 1.52 };
export const pressureRadius = 10;
export const airRadius = 50;
const intensity = (p, d) => p.kind === 'support' ? clamp(1 - d / airRadius, 0, 1)
    : clamp((pressureRadius - d) / (pressureRadius - 1), 0, 1.08);
const gravity = 18;
const fatalGrenade = (p, d) => p.kind === 'grenade' && d < 1;

// Ground contact dissipates most of a second pulse. The remaining
// horizontal momentum is spent against friction, with only a short hop.
// A point-blank grenade can end a revive window. Never award a second
// kill, reset a respawn clock or restart the death animation.
export function slideBody(g, a, p, d) {
    if (a.down && fatalGrenade(p, d) && (g.friendly || (p.owner === a.id && !p.formerOwner) || p.team !== a.team)) joinWave(g, a);
    if (p.kind === 'support' && a.shock?.topple && !a.shock.slide && !a.shock.landed) return;
    const exposure = intensity(p, d);
    const reach = 0.32 * travel[p.kind] * exposure ** 2;
    const edge = a.fall?.ledge;
    if (edge && !edge.released) {
        if (reach > 0.06) edge.drop ??= Math.max(edge.at + 0.58, g.time);
        return;
    }
    const friction = 7.5, hop = Math.sqrt(reach) * 0.108;
    const speed = Math.sqrt((friction * hop) ** 2 + 2 * friction * reach) - friction * hop;
    const dir = Math.atan2(a.z - p.z, a.x - p.x);
    const vx = speed * Math.cos(dir), vz = speed * Math.sin(dir);
    const vy = gravity * hop / 2;
    const slide = { at: g.time, x: a.x, y: a.y, z: a.z, vx, vy, vz };
    haltCrawl(a, g.time, true);
    a.fall = { ...a.fall, slide };
    a.shock = { slide: true, topple: true, vx, vz, friction };
    a.vy = vy;
}

export function pressure(g, a, owner, p, range, power, d) {
    const exposure = intensity(p, d);
    // Keep the original close damage. The outer wave decays continuously
    // all the way to the cutoff, even for effects with a small visual radius.
    const loss = power * (0.84 * clamp((range - d) / (range - 1), 0, 1) + 0.16 * exposure ** 2);
    suffer(g, a, owner, Math.max(1, loss), false, p, fatalGrenade(p, d));
    const dist = travel[p.kind] * exposure ** 2;
    if (p.kind === 'support' && a.shock?.remaining > dist) return;
    const topple = !a.hp || a.fall?.launch || dist >= 0.19;
    const airtime = topple ? Math.max(0.125, Math.sqrt(dist / 8)) : 0.1;
    const angle = a.hitYaw + Math.PI;
    const vx = Math.cos(angle) * dist / airtime, vz = Math.sin(angle) * dist / airtime;
    // Small sways don't lock inputs, drop a ladder grip or restart a pose.
    if (!topple && a.climbing) return;
    const vy = topple ? gravity * airtime / 2 + Math.min(0, a.vy * 0.35) : 0;
    a.shock = { vx, vz, until: g.time + airtime, topple, owner: owner.id };
    if (g.online && g.actors[owner.id] !== owner) a.shock.formerOwner = owner;
    if (p.kind === 'support') a.shock.remaining = dist;
    if (!topple) return;
    startTumble(g, a, vy, a.hitYaw);
    // Only a lethal high-energy throw can detach a limb. Keep the
    // outcome stable across renderers and observers.
    if (!a.hp && power >= 115 && d <= 2.2 && dist >= 1.25 && p.kind !== 'mine') {
        const roll = random(g.seed ^ Math.imul(g.tick + 1, 0x85ebca6b) ^ Math.imul(a.id + 1, 0x7f4a7c15));
        if (roll() < 0.3) {
            joinWave(g, a);
            a.fall.fragment = 1 + Math.floor(roll() * 5);
            a.crawlAt = 0;
        }
    }
}

// Explosions and close contact share the same recovery, clearance and
// landing damage. A shove carries no blast damage or weapon effects.
export function startTumble(g, a, vy, from) {
    const { vx, vz } = a.shock;
    const launch = { at: g.time, x: a.x, y: a.y, z: a.z, vx, vy, vz, height: a.height };
    a.fall = { from, speed: a.speed, using: a.using, launch };
    a.apex = Math.max(a.apex ?? a.y, a.y);
    a.vy = vy;
    a.climbing = a.using = a.zoom = a.prone = false;
    a.task = a.focusMine = null;
    a.scan = 0;
    if (a.plan?.kind === 'sentry') a.plan = null;
    a.rungs = a.way = a.crossing = a.landingAt = a.topOut = a.perch = null;
    a.speed = a.lean = a.landingDelay = 0;
    a.strideX = a.strideZ = a.headingX = a.headingZ = 0;
}

// Authoritative at 120 Hz, including incapacitated actors. The view solves
// the joints locally from the same launch, even after a late first frame.
export function pressureStep(g, a) {
    const w = g.world, s = a.shock;
    if (s.remaining !== undefined) {
        const step = Math.hypot(s.vx, s.vz) * STEP;
        if (step > s.remaining) {
            s.vx *= s.remaining / step;
            s.vz *= s.remaining / step;
        }
        s.remaining = Math.max(0, s.remaining - step);
    }
    if (!s.topple) {
        const x = a.x + s.vx * STEP, z = a.z + s.vz * STEP;
        if (clear(w, x, z, a.y, 0.34, a.height)) { a.x = x; a.z = z; }
        if (g.time + 1e-8 >= s.until || !a.hp) a.shock = null;
        return false;
    }
    const launch = a.fall.launch;
    const height = s.slide ? 0.39 : Math.min(launch.height, Math.max(0.56, 1.75 - (g.time - launch.at) * 3.1));
    if (!s.slide) a.height = height;
    // Leave room to recover to a crouch. Only the player can choose to
    // crawl out. A knocked-down bot has not claimed the team's sentry post.
    const clearance = a.hp && !a.human ? Math.max(height, 1.18) : height;
    const dy = (a.vy - gravity * STEP / 2) * STEP;
    a.vy -= gravity * STEP;
    if (dy > 0) {
        if (clear(w, a.x, a.z, a.y + dy, 0.34, clearance)) a.y += dy;
        else a.vy = 0;
    }
    a.apex = Math.max(a.apex ?? a.y, a.y);
    const x = a.x + s.vx * STEP, z = a.z + s.vz * STEP;
    if (clear(w, x, a.z, a.y, 0.34, clearance)) a.x = x;
    else s.vx = 0;
    if (clear(w, a.x, z, a.y, 0.34, clearance)) a.z = z;
    else s.vz = 0;
    const floor = floorAt(w, a.x, a.z, a.y, false, 0.34);
    if (dy <= 0) a.y += dy;
    if (a.y > floor + 1e-7 || a.vy > 0) {
        // A floor may disappear while the actor is still on it.
        if (s.landed) {
            s.landed = false;
            delete launch.riseAt;
        }
        return true;
    }
    const drop = a.apex - floor;
    a.apex = a.y = floor;
    a.vy = 0;
    if (s.slide) {
        const speed = Math.hypot(s.vx, s.vz);
        if (speed <= s.friction * STEP) a.shock = null;
        else {
            const drag = 1 - s.friction * STEP / speed;
            s.vx *= drag;
            s.vz *= drag;
        }
        return true;
    }
    s.vx = s.vz = 0;
    if (!s.landed) {
        s.landed = true;
        if (a.hp && drop > 1.65) {
            const loss = drop >= 7.6 ? a.hp : Math.round((drop - 1.65) * (8 + drop * 1.52));
            suffer(g, a, s.formerOwner ?? g.actors[s.owner], loss, false, a);
            event(g, 'land', a, 'fall', { loss });
        }
        if (a.hp) {
            // Draw once at contact, independently of tactics and display rate.
            const rand = random(g.seed ^ Math.imul(a.id + 1, 0x9e3779b1) ^ Math.imul(Math.round(g.time / STEP), 65537));
            launch.riseAt = g.time + (84 + Math.floor(rand() * 97)) * STEP;
            launch.riseTime = (198 + Math.floor(rand() * 49)) * STEP;
            s.until = launch.riseAt + launch.riseTime;
        }
    }
    if (a.hp && g.time + 1e-8 >= launch.riseAt) {
        launch.stance = clear(w, a.x, a.z, a.y) ? 1.75 : clear(w, a.x, a.z, a.y, 0.34, 1.18) ? 1.18 : 0.56;
        const t = clamp(((g.time - launch.riseAt) / launch.riseTime - 0.12) / 0.8, 0, 1);
        a.height = height + (launch.stance - height) * t * t * (3 - 2 * t);
    }
    if (!a.hp || g.time + 1e-8 >= s.until) {
        a.shock = null;
        if (a.hp) {
            a.fall = null;
            a.height = launch.stance;
            a.prone = a.human && a.height < 1;
        }
    }
    return true;
}
