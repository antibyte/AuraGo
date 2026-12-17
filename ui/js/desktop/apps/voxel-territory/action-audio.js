// Small world sounds share a bounded secondary channel. Keep their clock
// and pitch variations out of the simulation and its random stream.
const gestures = {
    jump: ['kit', 0.19, 6, 1.14],
    land: ['body', 0.26, 10, 1.25],
    empty: ['switch', 0.38, 4, 0.81],
    revive: ['syringe', 0.36, 7, 0.93],
    mount: ['latch', 0.39, 8, 0.81],
    overheat: ['vent', 0.83, 22, 1.12],
    vent: ['vent', 0.48, 19, 0.79],
};
const equipment = {
    grenade: 'pin', smoke: 'pin', tool: 'pliers', spot: 'click', medic: 'syringe',
    mine: 'latch', bomb: 'latch', support: 'switch', satchel: 'latch', scout: 'draw',
    engineer: 'pliers', soldier: 'draw', field: 'switch',
};
const wood = new Set(['crate', 'tree', 'timber', 'log', 'shed', 'furniture', 'wood']);
const metal = new Set(['gate', 'vehicle', 'rail', 'steel', 'tank', 'barrel', 'wagon']);

export function actionAudio() {
    const poses = new Map(), next = new Map(), rockets = new Map();
    let last = -1, listener, stage, point, post, flag, broken;
    function reset() {
        poses.clear();
        next.clear();
        rockets.clear();
        last = -1;
        listener = stage = point = post = flag = broken = undefined;
    }
    function update(s, ear, world, events, indoor, emit) {
        const t = s.time;
        if (!Number.isFinite(t)) return;
        if (t < last) reset();
        const switched = last < 0 || ear.id !== listener || t - last > 0.65;
        last = t;
        listener = ear.id;
        const cos = Math.cos(ear.yaw), sin = Math.sin(ear.yaw);
        function at(p, name, volume, radius, pitch = 1, delay = 0, gap = 0.075, key = name) {
            if (!p || next.get(key) > t) return;
            const x = p.x - ear.x, z = p.z - ear.z;
            const d = Math.hypot(x, (p.y ?? 0) - (ear.y ?? 0), z);
            if (!(d < radius)) return;
            const floor = world.tunnel && (p.y < -1) !== (ear.y < -1);
            const level = volume * (floor ? 0.1 : 1) * (1 - d / radius) / (1 + d * 0.11);
            if (level < 0.005) return;
            const variation = ((Math.floor(t * 17) + (p.id ?? 0)) % 7 - 3) * 0.017;
            const pan = (z * cos - x * sin) / (d + 0.65);
            emit('foley/' + name, level, pan, delay, pitch + variation, indoor, !s.camera && p.id === ear.id && d < 0.6);
            next.set(key, t + gap);
        }
        for (const e of events) {
            if (t - e.time > 0.6) continue;
            const own = e.id === ear.id && !s.camera;
            if (e.type === 'action' && gestures[e.code]) {
                at(e, ...gestures[e.code]);
                if (e.code === 'overheat') at(e, 'latch', 0.46, 11, 0.73);
                if (e.code === 'land') at(e, 'kit', 0.12, 5, 0.9, 0.035);
            } else if (e.type === 'skill' && equipment[e.code]) {
                if (e.code === 'spot' && !own) continue;
                if (e.code === 'mine' && e.team !== ear.team) continue;
                at(e, equipment[e.code], 0.31, 8, 1, 0, 0.12, 'skill-' + e.code);
                if (e.code === 'grenade' || e.code === 'smoke') at(e, 'kit', 0.15, 7, 1.15, 0.048);
            } else if (e.type === 'pickup') {
                at(e, e.code === 'health' ? 'first-aid' : 'draw', own ? 0.3 : 0.17, 5);
            } else if (e.type === 'uniform') {
                if (e.code === 'disguise') at(e, 'kit', 0.31, 5, 0.75);
                else if (own) at(e, 'latch', 0.21, 4, 1.25);
            } else if (e.type === 'down' || e.type === 'crush') {
                const crush = e.type === 'crush';
                at(e, 'body', crush ? 0.53 : 0.39, 13, crush ? 0.72 : 0.94, crush ? 0 : 0.32, 0.16);
            } else if (e.type === 'blast' && e.plaster) {
                at(e.plaster, 'plaster', 0.39, 9, 0.93, Math.sqrt(e.plaster.drop / 4.905), 0.55);
            } else if (e.type === 'launch') {
                at(e, e.code === 'mortar' ? 'latch' : 'draw', 0.34, 11, 0.69, 0.08);
            } else if (e.type === 'shot') {
                const end = { x: e.tx, y: e.ty, z: e.tz };
                if (e.slot && e.ty != null) at(e, 'brass', own ? 0.13 : 0.09, 6, 1.28, 0.22, 0.18);
                if (e.victim != null) {
                    if (e.victim === ear.id && !s.camera)
                        at(ear, e.helmetHit ? 'helmet' : 'hit', e.helmetHit ? 0.48 : 0.23, 3, 0.89, 0, 0.12);
                    else if (!own) at(end, 'hit', 0.2, 8, 0.87);
                } else if (e.surface || e.metal) {
                    const clip = e.cut === 'shattered' ? 'glass' : e.cut === 'cracked' ? 'glass-chip' :
                        e.metal || metal.has(e.surface) ? 'deflect' : wood.has(e.surface) ? 'smash' : 'chip';
                    at(end, clip, clip === 'glass' ? 0.55 : 0.28, 16, clip === 'smash' ? 1.48 : 1, 0, 0.105);
                }
                // A bullet passing close to the head can strike a distant wall.
                if (!own && !e.hit && e.ty != null) {
                    const x = e.tx - e.x, y = e.ty - e.y - 1.45, z = e.tz - e.z;
                    const u = ((ear.x - e.x) * x + (ear.y + (ear.height || 0) * 0.9 - e.y - 1.45) * y +
                        (ear.z - e.z) * z) / (x * x + y * y + z * z);
                    if (u > 0.05 && u < 0.94) at({ x: e.x + x * u, y: e.y + 1.45 + y * u - (ear.height || 0) * 0.9,
                        z: e.z + z * u }, 'whip', 0.42, 2.4, 1.16, 0, 0.36);
                }
            }
        }
        for (const shell of s.shells || []) {
            if (shell.kind !== 'launcher' || shell.owner === ear.id) continue;
            const key = shell.owner + '/' + shell.born;
            if (rockets.has(key) || Math.hypot(shell.x - ear.x, shell.y - ear.y, shell.z - ear.z) > 8) continue;
            rockets.set(key, t);
            at(shell, 'flyby', 0.72, 12, 0.83, 0, 0.3);
        }
        for (const [key, time] of rockets) if (t - time > 5) rockets.delete(key);
        for (const a of s.actors) {
            const own = !s.camera && ear.id === a.id;
            const old = poses.get(a.id);
            if (!a.hp) {
                poses.delete(a.id);
                continue;
            }
            const pose = old || {};
            if (old && old.life === a.life && !switched) {
                if (a.climbing) {
                    if (!old.climbing || Math.abs(a.y - old.rung) >= 0.43) {
                        at(a, 'rung', own ? 0.22 : 0.19, 9, 0.88, 0, 0.16);
                        pose.rung = a.y;
                    }
                } else if (old.climbing) at(a, 'kit', 0.16, 6, 1.05);
                if (old.work !== a.work?.kind && a.work && a.work.kind !== 'repair') {
                    const syringe = a.work.kind === 'syringe';
                    at(a, syringe ? 'first-aid' : 'latch', 0.32, 7, 0.93);
                } else if (a.work && old.left > 1.2 && a.work.left <= 1.2 && a.work.kind !== 'repair') {
                    at(a, a.work.kind === 'syringe' ? 'first-aid' : 'pliers', 0.2, 6, 1.12);
                }
                if (old.slot !== a.slot && !a.work && !old.work && a.slot)
                    at(a, a.slot === 7 ? 'kit' : 'draw', own ? 0.29 : 0.15, 6, a.slot === 2 ? 1.21 : 0.94, 0, 0.25);
                if (a.height && Math.abs(old.height - a.height) > 0.33 && !a.climbing)
                    at(a, 'kit', 0.12, 4.8, a.height < 1 ? 0.78 : 1, 0, 0.48);
                if (own && old.energy >= 0.24 && a.energy < 0.24)
                    at(a, 'winded', 0.18, 3, 1, 0, 9);
            }
            pose.slot = a.slot;
            pose.life = a.life;
            pose.energy = a.energy;
            pose.climbing = a.climbing;
            pose.work = a.work?.kind;
            pose.left = a.work?.left;
            pose.height = a.height;
            poses.set(a.id, pose);
        }
        const o = s.objective;
        if (!switched && o && stage === s.stage) {
            if (broken !== undefined && broken !== !!o.broken) {
                at(o, o.broken ? 'blast-metal' : 'latch', 0.54, 17, 0.78);
                if (!o.broken) at(o, 'metal', 0.3, 12, 0.7, 0.18);
            }
            if (point !== s.progress && o.working && !o.path && !o.tank && s.progress > point)
                at(o, o.kind === 'build' ? 'metal' : 'switch', 0.17, 7, 0.87, 0, 1.4, 'work');
            if (post !== s.post?.owner && s.post) at(s.post, 'latch', 0.36, 10);
            if (flag !== s.flag && world.site.flag) {
                const [x, z] = world.site.flag;
                at({ x, z }, 'kit', 0.42, 14, 0.7);
            }
        }
        stage = s.stage;
        point = s.progress;
        post = s.post?.owner;
        flag = s.flag;
        broken = o && !!o.broken;
    }
    return { reset, update };
}
