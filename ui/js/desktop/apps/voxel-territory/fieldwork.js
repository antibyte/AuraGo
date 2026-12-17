// Work belongs to one actor and one target. Duplicate calls in a simulation
// tick cannot accelerate it. A depot interaction is sampled at 20 Hz.
export const seconds = { syringe: 3.5, bomb: 7, defuse: 7, mine: 2.5, wagon: 6, tank: 8, repair: 12 };

export function hold(g, a, kind, target, point = target) {
    let task = a.task;
    if (!task || task.kind !== kind || task.target !== target || task.life !== target?.life ||
        g.time - task.last > 0.051 || (point && Math.hypot(point.x - task.x, point.z - task.z) > 0.65)) {
        task = a.task = {
            kind, target, life: target?.life, x: point?.x, z: point?.z,
            until: g.time + seconds[kind],
        };
    }
    task.last = g.time;
    if (g.time + 1e-8 < task.until) return false;
    a.task = null;
    return true;
}

// Match the eased kneel in motion.js without importing the renderer in
// the worker. Use the same patient throughout the uninterrupted hold.
export function treatment(a) {
    if (a.task?.kind !== 'syringe' || a.height < 1) return 0;
    const t = Math.max(0, Math.min(1, (seconds.syringe - (a.task.until - a.task.last)) * 2.2));
    return t * t * (3 - 2 * t);
}

export function workView(g, a) {
    if (!a.hp) return null;
    if (a.task) {
        const { kind, until, target } = a.task;
        const view = { kind, left: Math.max(0, until - g.time) };
        if (kind === 'syringe') view.patient = target.id;
        return view;
    }
    if (a.role !== 2) return null;
    if (a.scan && a.focusMine) {
        const duration = a.focusMine.kind === 'mine' ? seconds.mine : seconds.defuse;
        return { kind: 'defuse', left: (1 - a.scan) * duration };
    }
    const o = g.objective;
    if (o.broken && o.worker === a.id && a.using)
        return { kind: 'repair', left: (1 - o.service) * (o.tank ? seconds.tank : seconds.wagon) };
    return null;
}
