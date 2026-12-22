/* StarTrader sim-ai: per-tick steering of every AI state, threat and strength ratios, state changes and difficulty parameters. DOM-free. */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};

    const H = function () { return ST.sim.H; };
    const K = function () { return ST.sim.C; };
    const DEG = Math.PI / 180;

    const STATES = Object.freeze(['idle', 'travel', 'dock', 'jumpout', 'patrol', 'scan', 'pursue', 'attack', 'flee', 'escort', 'loot', 'leave', 'wait']);
    const PARAMS = Object.freeze({
        easy: Object.freeze({ dmgMul: 0.7, aimSigma: 4.0 * DEG, fleeMul: 1.2, pirateNerve: 1.3, scanMul: 0.7, piratePop: 0.7 }),
        normal: Object.freeze({ dmgMul: 1.0, aimSigma: 2.5 * DEG, fleeMul: 1.0, pirateNerve: 1.1, scanMul: 1.0, piratePop: 1.0 }),
        hard: Object.freeze({ dmgMul: 1.25, aimSigma: 1.2 * DEG, fleeMul: 0.85, pirateNerve: 0.95, scanMul: 1.5, piratePop: 1.3 })
    });
    const STANDOFF = { pirate: 900, police: 1200, hunter: 1450, navy: 1100 };

    function params(difficulty) {
        return Object.prototype.hasOwnProperty.call(PARAMS, difficulty) ? PARAMS[difficulty] : PARAMS.normal;
    }

    function setState(sim, ent, state, opts) {
        const o = opts || {};
        if (state === 'wait' && ent.ai.state !== 'wait') ent.flags.prevAi = ent.ai.state;
        // a patrol pulled out of its scan (distress, reinforcement) no longer holds the system's single scan slot
        if (ent.ai.state === 'scan' && state !== 'scan' && sim.flags && sim.flags.scanBusy === ent.id) sim.flags.scanBusy = 0;
        ent.ai.state = state;
        // the ion-first order belongs to a fight that is being engaged (sim-ai-roles engage sets it just after this)
        if (state !== 'attack' && state !== 'pursue' && ent.flags) ent.flags.ionFirst = false;
        if (o.target !== undefined) ent.ai.target = o.target;
        if (o.dest !== undefined) ent.ai.dest = o.dest;
        ent.ai.timer = o.timer || 0;
        ent.ai.data.cc = false;
    }

    function resume(sim, ent) {
        if (ent.ai.state !== 'wait') return;
        const prev = ent.flags.prevAi || (ent.role === 'police' || ent.role === 'navy' ? 'patrol' : 'travel');
        delete ent.flags.prevAi;
        setState(sim, ent, prev === 'wait' ? 'idle' : prev);
    }

    // ---- relations and strength ---------------------------------------------------------------------------------

    function alliesOf(sim, a, skip) {
        const out = [a];
        for (let i = 0; i < sim.ents.length; i++) {
            const o = sim.ents[i];
            if (o === a || o === skip || o.hp <= 0 || o.disabled > 0) continue;
            const mate = a.id === 1 ? (o.ai.state === 'escort' && o.flags.leader === 1)
                : (a.faction && o.faction === a.faction && o.id !== 1 && !o.flags.wanted);
            if (mate && Math.hypot(o.x - a.x, o.y - a.y) <= 2000) out.push(o);
        }
        return out;
    }

    function ratio(sim, e, threat) {
        let mine = 0;
        let theirs = 0;
        alliesOf(sim, e, threat).forEach(function (o) { mine += ST.simWeapons.strength(o); });
        alliesOf(sim, threat, e).forEach(function (o) { theirs += ST.simWeapons.strength(o); });
        return mine / Math.max(1, theirs);
    }

    // E2: a cloaked target is still tracked for CLOAK_LOCK seconds; after that the lock is lost until it uncloaks.
    const CLOAK_LOCK = 3.0;

    function lostCloaked(sim, e, tgt) {
        const data = e.ai.data;
        if (!tgt || !tgt.cloaked) {
            if (data.cloakSeen !== undefined) delete data.cloakSeen;
            return false;
        }
        const since = tgt.flags && tgt.flags.cloakT !== undefined ? tgt.flags.cloakT : sim.t;
        if (data.cloakSeen === undefined || data.cloakSeen < since) data.cloakSeen = since;
        return sim.t - data.cloakSeen >= CLOAK_LOCK;
    }

    function threatOf(sim, ent) {
        const t = sim.t;
        if ((ent.ai.state === 'attack' || ent.ai.state === 'pursue') && ent.ai.target) {
            const cur = H().ent(sim, ent.ai.target);
            if (cur && cur.hp > 0 && cur.disabled <= 0 && !lostCloaked(sim, ent, cur)) return cur.id;
        }
        let best = 0;
        let bd = 2500;
        for (let i = 0; i < sim.ents.length; i++) {
            const o = sim.ents[i];
            if (o === ent || o.hp <= 0 || o.disabled > 0 || (o.cloaked && lostCloaked(sim, ent, o))) continue;
            const d = Math.hypot(o.x - ent.x, o.y - ent.y);
            if (d >= bd) continue;
            const bad = o.id === 1
                ? (ent.stance === 'hostile' && (ent.ai.state === 'attack' || ent.flags.attackedBy[1] !== undefined)) ||
                  (ent.flags.attackedBy[1] !== undefined && t - ent.flags.attackedBy[1] < 30)
                : ST.sim.hostile(sim, ent, o);
            if (bad) { bd = d; best = o.id; }
        }
        return best;
    }

    // ---- movement helpers ------------------------------------------------------------------------------------------

    function brake(e) {
        const vf = e.vx * Math.cos(e.heading) + e.vy * Math.sin(e.heading);
        e.ctl.thrust = vf > 5 ? -1 : 0;
        e.ctl.turn = 0;
        e.ctl.face = null;
    }

    function drift(e, speed) {
        const sp = Math.hypot(e.vx, e.vy);
        e.ctl.thrust = sp < speed ? 0.25 : 0;
        e.ctl.turn = 0;
        e.ctl.face = null;
    }

    function seek(sim, e, x, y, stop) {
        return ST.simFlight.steer(sim, e, { kind: 'point', x: x, y: y }, stop || 0);
    }

    function seekDest(sim, e) {
        const d = e.ai.dest;
        if (!d) {
            brake(e);
            return Infinity;
        }
        if (d.kind === 'body') {
            const b = H().body(sim, d.id);
            if (!b) {
                brake(e);
                return Infinity;
            }
            return ST.simFlight.steer(sim, e, { kind: 'body', id: b.id, x: b.x, y: b.y }, b.land - 100);
        }
        return ST.simFlight.steer(sim, e, { kind: d.kind || 'point', id: d.id, x: d.x, y: d.y }, 0);
    }

    function shortestPrimary(e) {
        const cached = e.ai.data.pr;
        if (cached) return cached;
        let range = 0;
        let speed = 0;
        let longest = 0;
        for (let i = 0; i < e.mounts.length; i++) {
            const m = e.mounts[i];
            if (m.slot !== 'primary') continue;
            const w = ST.equipment.get(m.item).weapon;
            range = range === 0 ? w.range : Math.min(range, w.range);
            longest = Math.max(longest, w.range);
            if (!speed && w.speed) speed = w.speed;
        }
        e.ai.data.pr = { Rp: range ? 0.55 * range : 400, range: longest || 400, speed: speed || 900 };
        return e.ai.data.pr;
    }

    function missileMount(e) {
        for (let i = 0; i < e.mounts.length; i++) {
            const m = e.mounts[i];
            if (m.slot !== 'secondary' || m.ammo <= 0) continue;
            const w = ST.equipment.get(m.item).weapon;
            if (w.kind === 'missile') return w;
        }
        return null;
    }

    function hasMine(e) {
        return e.mounts.some(function (m) { return m.slot === 'secondary' && m.ammo > 0 && ST.equipment.get(m.item).weapon.kind === 'mine'; });
    }

    function attackMove(sim, e, tgt, r) {
        const t = sim.t;
        const info = shortestPrimary(e);
        const d = Math.hypot(tgt.x - e.x, tgt.y - e.y);
        const data = e.ai.data;
        const L = ST.simWeapons.leadAngle(e.x, e.y, e.vx, e.vy, tgt, info.speed);
        if (data.strafe === undefined) data.strafe = 1;
        if (data.strafeT === undefined || t >= data.strafeT) {
            data.strafe = -data.strafe;
            data.strafeT = t + r.range(2.5, 4);
        }
        e.ctl.turn = 0;
        // a planet or station on the line holds the fire (shots stop at bodies); the strafing and break moves free the line again
        const blocked = ST.simWeapons.bodyInLine(sim, e.x, e.y, L, d);
        if (data.breakT > t) {
            e.ctl.face = L + 2.4 * data.strafe;
            e.ctl.thrust = 1;
        } else if (d < 0.5 * info.Rp) {
            data.breakT = t + 1.5;
            e.ctl.face = L + 2.4 * data.strafe;
            e.ctl.thrust = 1;
        } else if (d > 1.3 * info.Rp) {
            e.ctl.face = L;
            e.ctl.thrust = 1;
        } else {
            e.ctl.face = L + data.strafe * 0.35;
            e.ctl.thrust = 0.5;
        }
        const err = Math.abs(ST.util.wrapAngle(L - e.heading));
        e.ctl.fire = err < 6 * DEG && d < info.range && !blocked && !ST.simWeapons.friendlyInLine(sim, e, e, L, d, tgt);
        e.ctl.fire2 = false;
        e.flags.secKind = null;
        if (blocked || t - (data.f2 === undefined ? -99 : data.f2) < 3 || !e.mounts.some(function (m) { return m.slot === 'secondary'; })) return;
        const mw = t - (data.f2 === undefined ? -99 : data.f2) >= 6 ? missileMount(e) : null;
        const shieldLow = tgt.maxShield <= 0 || tgt.shield < 0.5 * tgt.maxShield;
        if (mw && d < 0.9 * mw.range && (shieldLow || e.role === 'hunter' || e.role === 'navy') &&
            Math.abs(ST.util.wrapAngle(Math.atan2(tgt.y - e.y, tgt.x - e.x) - e.heading)) < 0.52) {
            data.f2 = t;
            e.ctl.fire2 = true;
            e.flags.secKind = 'missile';
        } else if (e.hull === 'marauder' && d < 400 && hasMine(e) &&
            Math.abs(ST.util.wrapAngle(Math.atan2(tgt.y - e.y, tgt.x - e.x) - e.heading)) > 2.6) {
            data.f2 = t;
            e.ctl.fire2 = true;
            e.flags.secKind = 'mine';
        }
    }

    function fleeMove(sim, e, threat) {
        const radial = Math.atan2(e.y, e.x);
        let face = radial;
        if (threat) {
            const away = Math.atan2(e.y - threat.y, e.x - threat.x);
            face = Math.atan2(Math.sin(away) + Math.sin(radial), Math.cos(away) + Math.cos(radial));
        }
        e.ctl.face = face;
        e.ctl.turn = 0;
        e.ctl.thrust = 1;
        e.ctl.boost = e.stats.boost > 1 && e.energy > 10;
    }

    function escortPoint(sim, e, leader) {
        const side = (e.id % 2 === 0 ? 1 : -1);
        const behind = -(leader.stats.radius + 60);
        const lateral = side * (leader.stats.radius + 60);
        const c = Math.cos(leader.heading);
        const s = Math.sin(leader.heading);
        return { x: leader.x + c * behind - s * lateral, y: leader.y + s * behind + c * lateral };
    }

    // ---- per-tick actions by state --------------------------------------------------------------------------------------

    function npcCruise(sim, e, d) {
        e.ctl.cruise = !!e.ai.data.cc && d > 3000;
    }

    function actPursue(sim, e, tgt) {
        const stand = STANDOFF[e.role] || 600;
        const d = seek(sim, e, tgt.x, tgt.y, stand);
        // C7: a pursuer with an afterburner closes a long gap with it (never against a protected starter, never below 40 % energy)
        e.ctl.boost = e.stats.boost > 1 && d > 2 * stand && e.energy > 0.4 * e.maxEnergy && !(tgt.id === 1 && H().starterProtected(sim));
    }

    function actLoot(sim, e) {
        let best = null;
        let bd = 2000;
        for (let i = 0; i < sim.pods.length; i++) {
            const p = sim.pods[i];
            const d = Math.hypot(p.x - e.x, p.y - e.y);
            if (d < bd) { bd = d; best = p; }
        }
        const bt = e.ai.data.bt ? H().ent(sim, e.ai.data.bt) : null;
        if (bt && bt.hp > 0 && bt.disabled > 0) seek(sim, e, bt.x, bt.y, 20);
        else if (best) seek(sim, e, best.x, best.y, 0);
        else drift(e, 15);
    }

    function act(sim, world, e, r) {
        const ctl = e.ctl;
        ctl.fire = false;
        ctl.fire2 = false;
        ctl.boost = false;
        ctl.cruise = false;
        const st = e.ai.state;
        const tgt = e.ai.target ? H().ent(sim, e.ai.target) : null;
        const live = tgt && tgt.hp > 0 && !lostCloaked(sim, e, tgt) ? tgt : null;
        switch (st) {
            case 'idle':
                if (e.role === 'pirate') drift(e, 15);
                else brake(e);
                break;
            case 'travel': case 'dock': case 'jumpout': case 'leave': case 'patrol': {
                const d = seekDest(sim, e);
                if (st === 'travel' || st === 'leave') npcCruise(sim, e, d);
                if (st === 'patrol' && d < 300) setState(sim, e, 'idle', { timer: 3 });
                break;
            }
            case 'scan':
                if (live) seek(sim, e, live.x, live.y, e.ai.data.scanR || K().SCAN_HAIL);
                else brake(e);
                break;
            case 'pursue':
                if (live) actPursue(sim, e, live);
                else brake(e);
                break;
            case 'attack':
                if (live) attackMove(sim, e, live, r);
                else brake(e);
                break;
            case 'flee': {
                const threat = live || H().ent(sim, ST.simAi.threatOf(sim, e));
                fleeMove(sim, e, threat);
                ctl.cruise = !!e.ai.data.cc;
                break;
            }
            case 'escort': {
                const leader = e.ai.target === 1 ? sim.ents[0] : live;
                if (!leader || leader.hp <= 0) {
                    delete e.flags.leader;
                    const law = e.role === 'police' || e.role === 'navy';
                    const civil = e.role === 'trader' || e.role === 'civ';
                    setState(sim, e, law ? 'patrol' : (civil ? 'travel' : 'idle'), { dest: null, target: 0 });
                    brake(e);
                    break;
                }
                const p = escortPoint(sim, e, leader);
                const d = seek(sim, e, p.x, p.y, 0);
                if (d < 80) {
                    e.ctl.thrust = 0;
                    e.ctl.face = leader.heading;
                }
                let lt = null;
                if (leader.id === 1) {
                    lt = sim.target ? H().ent(sim, sim.target) : null;
                    if (lt && (lt.hp <= 0 || lt.id === e.id || !ST.sim.hostile(sim, e, lt))) lt = null;
                } else if (leader.ai.state === 'attack' && leader.ai.target) {
                    lt = H().ent(sim, leader.ai.target);
                }
                if (lt && lt.hp > 0) attackMove(sim, e, lt, r);
                break;
            }
            case 'loot':
                actLoot(sim, e);
                break;
            default:
                brake(e);
        }
    }

    // ---- step (phase 3) -------------------------------------------------------------------------------------------------------

    function faceAndHold(sim, e) {
        const p = sim.ents[0];
        e.ctl.thrust = 0;
        e.ctl.turn = 0;
        e.ctl.fire = false;
        e.ctl.fire2 = false;
        e.ctl.boost = false;
        e.ctl.cruise = false;
        e.ctl.face = Math.atan2(p.y - e.y, p.x - e.x);
    }

    function step(sim, world, r) {
        const hailFrom = sim.hail ? sim.hail.from : 0;
        const roles = ST.simAiRoles;
        for (let i = 1; i < sim.ents.length; i++) {
            const e = sim.ents[i];
            if (e.hp <= 0 || e.flags.remove) continue;
            if (e.disabled > 0) {
                ST.simFlight.zeroCtl(e.ctl);
                continue;
            }
            if (e.ai.timer > 0) e.ai.timer = Math.max(0, e.ai.timer - K().DT);
            if (e.id === hailFrom) {
                faceAndHold(sim, e);
                continue;
            }
            if (e.ai.state === 'wait') {
                if (e.flags.hold && e.ai.timer > 0) {
                    faceAndHold(sim, e);
                    continue;
                }
                e.flags.hold = false;
                resume(sim, e);
            }
            if ((sim.tick + e.id) % K().DECIDE === 0 && roles) roles.decide(sim, world, e, r);
            act(sim, world, e, r);
            if (e.flags.legend && ST.legends) ST.legends.step(sim, world, e, r);
        }
    }

    ST.simAi = {
        STATES: STATES,
        step: step,
        setState: setState,
        threatOf: threatOf,
        lostCloaked: lostCloaked,
        params: params,
        resume: resume,
        ratio: ratio,
        alliesOf: alliesOf,
        seek: seek,
        brake: brake,
        drift: drift,
        shortestPrimary: shortestPrimary,
        STANDOFF: STANDOFF,
        PARAMS: PARAMS
    };
})(typeof window !== 'undefined' ? window : globalThis);
