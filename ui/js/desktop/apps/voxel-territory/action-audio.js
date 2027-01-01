import { bodyHits, contactRotations, takeRotation } from './audio-takes.js';
import { groundSurface } from './footsteps.js';
import { softGround } from './verges.js';
import { armourTakes } from './mechanical.js';

// Small world sounds share a bounded secondary channel. Keep their clock
// and pitch variations out of the simulation and its random stream.
const gestures = {
    'shutter-up': ['mechanical/shutter-up', 0.63, 16],
    'shutter-down': ['mechanical/shutter-down', 0.67, 16],
    'mine-pressure': ['mine-pressure', 0.96, 7, 1],
    jump: ['kit', 0.19, 6, 1.14],
    land: ['body', 0.26, 10, 1.25],
    shove: ['body', 0.58, 7, 1.09],
    reach: ['kit', 0.25, 4, 1.28],
    revive: ['syringe', 0.36, 7, 0.93],
    mount: ['latch', 0.39, 8, 0.81],
    overheat: ['vent', 0.83, 22, 1.12],
};
const equipment = {
    grenade: 'pin', smoke: 'pin', tool: 'pliers', spot: 'click', medic: 'syringe',
    mine: 'latch', bomb: 'latch', support: 'switch', satchel: 'latch', scout: 'draw',
    engineer: 'pliers', soldier: 'draw', field: 'switch',
};
const wood = new Set(['crate', 'tree', 'timber', 'log', 'shed', 'furniture', 'wood', 'plank', 'wheel', 'loft', 'landing', 'stairs']);
const metal = new Set(['gate', 'raisedGate', 'vehicle', 'rail', 'steel', 'tank', 'barrel', 'wagon',
    'reservoir', 'emplacement', 'shutter', 'convoy', 'trim']);

function impactMaterial(e, world) {
    if (e.cut === 'cracked' || e.cut === 'shattered') return 'glass';
    const part = world.walls?.[e.part] ?? world.fragile?.[e.cover];
    if (part && e.surface === 'trim' && world.decks?.some(a => a.walkway === part)) return 'wood';
    if (e.metal || metal.has(e.surface)) return 'metal';
    const prop = part?.parent?.decor ?? part?.decor;
    if (prop?.model === 'snowman') return 'snow';
    if (part?.assembly?.wood || prop?.wood || wood.has(e.surface) || world.frames?.[part?.member]?.kind === 'tower')
        return 'wood';
    const ground = e.surface === 'floor' || (e.surface === 'tunnel' && Math.abs(e.ty) < 0.001);
    if (!ground && e.surface !== 'hill') return 'stone';
    if (ground && e.tz >= world.site?.water) return 'water';
    if (ground && world.exposure?.ceiling(e.tx, e.tz) > 0.34) return 'stone';
    const terrain = groundSurface(world.index);
    if (terrain === 'snow') return 'snow';
    if (terrain === 'sand' || !ground || e.ty < -0.01 ||
        (world.index != null && softGround(world.index, e.tx, 0, e.tz))) return 'dirt';
    return 'stone';
}

export function actionAudio() {
    const bodyHit = takeRotation(bodyHits);
    const ricochet = takeRotation(armourTakes);
    const impacts = contactRotations();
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
        function at(p, name, volume, radius, pitch = 1, delay = 0, gap = 0.075, key = name, fullRange = 0) {
            if (!p || next.get(key) > t) return;
            const x = p.x - ear.x, z = p.z - ear.z;
            const d = Math.hypot(x, (p.y ?? 0) - (ear.y ?? 0), z);
            if (!(d < radius)) return;
            const floor = world.tunnel && (p.y < -1) !== (ear.y < -1);
            const fade = Math.max(0, d - fullRange);
            const level = volume * (floor ? 0.1 : 1) * (1 - fade / (radius - fullRange)) / (1 + fade * 0.11);
            if (level < 0.005) return;
            const variation = ((Math.floor(t * 17) + (p.id ?? 0)) % 7 - 3) * 0.017;
            const pan = (z * cos - x * sin) / (d + 0.65);
            // Draw only after distance, floor and burst gating. Each selector
            // also serves as its own stable cooldown key.
            const path = typeof name === 'function' ? name() : name.startsWith('mechanical/') ? name : 'foley/' + name;
            emit(path, level, pan, delay, pitch + variation, indoor, !s.camera && p.id === ear.id && d < 0.6);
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
            } else if (e.type === 'launch' && e.code !== 'mortar') {
                at(e, 'draw', 0.34, 11, 0.69, 0.08);
            } else if (e.type === 'shot' || (e.type === 'distant' && e.code === 'shot')) {
                const end = { x: e.tx, y: e.ty, z: e.tz };
                if (e.slot && e.ty != null) at(e, 'brass', own ? 0.13 : 0.09, 6, 1.28, 0.22, 0.18);
                if (e.victim != null) {
                    if (e.victim === ear.id && !s.camera) {
                        if (e.helmetHit) at(ear, 'helmet', 0.48, 3, 0.89, 0, 0.12);
                        else if (!(next.get('body-hit') > t))
                            at(ear, bodyHit(), 0.39, 3, 1, 0, 0.055, 'body-hit');
                    } else if (!own) at(end, 'hit', 0.2, 8, 0.87);
                } else if (e.armour) {
                    at(end, ricochet, 0.2, 10, 1, 0, 0.065);
                } else if (e.surface || e.metal || e.cut === 'cracked' || e.cut === 'shattered') {
                    const material = impactMaterial(e, world);
                    if (material === 'glass') {
                        // The contact is immediate. The pane gives way just after it.
                        at(end, impacts.glass, 0.18, 10, 1, 0, 0.065);
                        if (e.cut === 'shattered') at(end, 'glass', 0.76, 20, 1, 0.035, 0.12);
                        else at(end, 'glass-chip', 0.43, 10, 1.12, 0.012);
                    } else {
                        const hard = material === 'wood' || material === 'metal' || material === 'stone';
                        at(end, impacts[material], hard ? 0.28 : 0.2, 10, 1, 0, 0.065, impacts[material], hard ? 2.5 : 0);
                    }
                }
                if (e.pass != null && !own && ear.human && ear.hp && !s.camera &&
                    e.victim !== ear.id && !(next.get('bullet-pass') > t)) {
                    emit(e.headPass ? impacts.headPass() : 'foley/bullet-pass', 0.19, e.pass, 0, 1, false, true);
                    next.set('bullet-pass', t + 0.16);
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
                at({ x, z, y: s.flagY }, 'kit', 0.42, 14, 0.7);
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
