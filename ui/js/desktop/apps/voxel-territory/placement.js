import { clamp, wrap, STEP } from './maps.js';
import { hold, seconds } from './fieldwork.js';
import { event } from './rules.js';
import { floorAt, clear, trace, focusHeight } from './world.js';
import { seesEnemy } from './perception.js';
import { yieldGun } from './depot.js';

const period = Math.round(5 / STEP);
const traverse = 1.08;

export function emplacement(world) {
    if (!world.pedestal || world.pedestal.gone) return null;
    const [x, z, home] = world.site.emplacement;
    return { x, z, y: world.pedestal.y, home, yaw: home, pitch: 0, user: -1, heat: 0, unlock: 0, broken: false };
}

function exposed(world, from, gun) {
    const dx = gun.x - from.x, dy = gun.y + 1.2 - from.y, dz = gun.z - from.z;
    const d = Math.hypot(dx, dy, dz), hit = {};
    return d < 0.1 || trace(world, from.x, from.y, from.z, dx / d, dy / d, dz / d, d, hit) >= d - 0.01 ||
        hit.box === world.pedestal;
}

function reachable(g, a) {
    const m = g.gun;
    return m && a.hp && !a.climbing && !a.shock && !a.launcherOnly && !a.fall?.launch &&
        Math.abs(m.y - a.y) < 0.65 && Math.hypot(m.x - a.x, m.z - a.z) < 1.75 &&
        exposed(g.world, { x: a.x, y: a.y + a.height * 0.7, z: a.z }, m);
}

export function gunView(g, player) {
    const m = g.gun;
    let service = 0;
    if (m?.broken) for (const a of g.actors) {
        if (a.hp && a.task?.kind === 'repair' && a.task.target === m)
            service = Math.max(service, 1 - (a.task.until - g.time) / seconds.repair);
    }
    return m && { x: m.x, y: m.y, z: m.z, yaw: m.yaw, pitch: m.pitch, broken: m.broken, user: m.user, service,
        heat: m.heat / period, cool: Math.max(0, m.unlock - g.tick) * STEP,
        near: m.user < 0 && !!reachable(g, player) };
}

export function leaveGun(g, a) {
    if (!a?.mounted) return;
    g.gun.user = -1;
    a.mounted = false;
    a.slot = a.stowed;
    a.releaseFire = a.human;
    a.using = false;
    a.path = null;
}

function station(g, a, yaw) {
    const m = g.gun, x = m.x - Math.cos(yaw) * 0.84, z = m.z - Math.sin(yaw) * 0.84;
    const y = floorAt(g.world, x, z, m.y);
    if (Math.abs(y - m.y) > 0.38 || !clear(g.world, x, z, y) ||
        g.actors.some(b => b !== a && b.hp && Math.abs(y - b.y) < 1.5 && (b.x - x) ** 2 + (b.z - z) ** 2 < 0.65 ** 2))
        return false;
    a.x = x;
    a.z = z;
    a.y = y;
    m.yaw = yaw;
    return true;
}

function enter(g, a) {
    const m = g.gun;
    if (m.user >= 0 || m.broken || !reachable(g, a) || !station(g, a, m.yaw)) return false;
    m.user = a.id;
    m.contact = g.time;
    a.stowed = a.slot;
    a.mounted = true;
    a.slot = 3;
    a.height = 1.75;
    a.crouched = a.prone = a.using = false;
    a.recoil = null;
    a.task = null;
    a.lean = a.speed = a.reload = a.vy = a.scan = a.showUntil = 0;
    a.yaw = m.yaw;
    a.pitch = m.pitch;
    event(g, 'action', a, 'mount');
    return true;
}

export function gunBlast(g, p, radius) {
    const m = g.gun;
    if (!m || m.broken || !['launcher', 'mortar', 'support'].includes(p.kind)) return;
    if (Math.hypot(m.x - p.x, m.z - p.z, m.y + 1 - p.y) > radius * 0.6 || !exposed(g.world, p, m)) return;
    leaveGun(g, g.actors[m.user]);
    m.broken = true;
    m.heat = m.unlock = 0;
    g.world.pedestal.h = Math.min(1.02, g.world.pedestal.intact);
}

// Heat belongs to the hardware. Changing gunners never clears a lockout.
export function gunTick(g) {
    const m = g.gun;
    if (!m) return;
    const a = g.actors[m.user];
    if (a && (!a.hp || a.shock || a.fall?.launch || Math.abs(a.y - m.y) > 0.4 ||
        Math.hypot(a.x - m.x, a.z - m.z) > 1.05)) leaveGun(g, a);
    if (m.unlock >= g.tick) m.heat = m.unlock - g.tick;
    else if (m.heat > 0 && m.trigger < g.tick - 1) m.heat--;
}

function aim(g, a, trigger, fire) {
    const m = g.gun;
    const yaw = wrap(m.home + clamp(wrap(a.yaw - m.home), -traverse, traverse));
    if (yaw !== m.yaw) station(g, a, yaw);
    a.yaw = m.yaw;
    a.pitch = m.pitch = clamp(a.pitch, g.world.pass ? -0.54 : -0.27, 0.38);
    if (!trigger || g.tick < m.unlock) return;
    const ticks = a.human ? 1 : 4;
    m.trigger = g.tick + ticks - 1;
    fire(g, a, a.human ? 0.012 : 0.046, a.human ? undefined : a.target);
    m.heat = Math.min(period, m.heat + ticks);
    if (m.heat === period) {
        m.unlock = g.tick + period;
        event(g, 'action', a, 'overheat');
    }
}

function repair(g, a) {
    const m = g.gun;
    a.using = false;
    a.speed = a.lean = 0;
    if (hold(g, a, 'repair', m)) {
        m.broken = false;
        m.yaw = m.home;
        m.pitch = 0;
        g.world.pedestal.h = g.world.pedestal.intact;
        for (const b of g.actors) if (b.task?.target === m) b.task = null;
        event(g, 'action', a, 'mount');
    }
}

export function operate(g, a, c, fire) {
    const tap = c.usePressed || (c.use && !a.wasUsing);
    a.wasUsing = !!c.use;
    c.usePressed = false;
    if (!g.gun) return false;
    if (a.mounted) {
        if (tap || c.jump) leaveGun(g, a);
        else aim(g, a, c.shoot, fire);
    } else if (g.gun.broken && a.role === 2 && (c.use || (a.slot === 5 && c.shoot)) && reachable(g, a)) {
        repair(g, a);
    } else if (!tap || !enter(g, a)) return false;
    c.prone = c.jump = c.reload = c.skill = false;
    c.slot = 0;
    return true;
}

export function crewGun(g, a, dt, fire) {
    const m = g.gun, t = a.target;
    if (!m || a.escape || a.climbing || (a.task && a.task.target !== m)) return false;
    if (m.broken && a.role === 2 && (!t || a.task) && reachable(g, a)) {
        a.yaw = Math.atan2(m.z - a.z, m.x - a.x);
        a.showSlot = 5;
        a.showUntil = g.time + 0.1;
        repair(g, a);
        return true;
    }
    if (a.task?.target === m) a.task = null;
    const watch = g.world.pass && a.job === 'gunner' && !g.world.open && a.role === 0;
    if (g.world.pass && (a.mounted || watch || (t && a.role === 0)) && yieldGun(g, a)) {
        leaveGun(g, a);
        return false;
    }
    if (!a.mounted && ((!watch && !t) || a.role !== 0 || m.user >= 0 || m.broken || m.unlock > g.tick || !reachable(g, a))) return false;
    const yaw = t && Math.atan2(t.z - m.z, t.x - m.x);
    const contact = t && t.hp && Math.abs(wrap(yaw - m.home)) <= traverse && seesEnemy(g, a, t);
    if (!a.mounted && ((!contact && !watch) || !enter(g, a))) return false;
    if (contact) m.contact = g.time;
    if (!watch && (g.time - m.contact > 1.1 || m.unlock > g.tick)) {
        leaveGun(g, a);
        return false;
    }
    let aligned = false;
    if (contact) {
        a.yaw += clamp(wrap(yaw - a.yaw), -3 * dt, 3 * dt);
        const pitch = Math.atan2(focusHeight(t) - a.y - 1.575, Math.hypot(t.x - a.x, t.z - a.z));
        a.pitch += clamp(pitch - a.pitch, -2 * dt, 2 * dt);
        aligned = Math.abs(wrap(a.yaw - yaw)) < 0.05 &&
            (!watch || (g.time >= a.ready && Math.abs(pitch - a.pitch) < 0.055 && pitch >= -0.54));
    } else if (watch && g.time - m.contact > 0.55) {
        const scan = m.home + Math.sin(g.time * 0.72) * 0.28;
        a.yaw += clamp(wrap(scan - a.yaw), -dt, dt);
        a.pitch += clamp(-0.2 - a.pitch, -dt, dt);
    }
    aim(g, a, aligned, fire);
    return true;
}
