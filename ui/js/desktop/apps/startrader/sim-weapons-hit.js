/* StarTrader sim-weapons-hit: damage, shields, ion disabling, regeneration, destruction with pods, crime detection, scooping and collisions. DOM-free. */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};

    const H = function () { return ST.sim.H; };
    const K = function () { return ST.sim.C; };
    const LAWFUL = { trader: 1, civ: 1, police: 1, navy: 1 };
    const WITNESS_ROLES = { police: 1, navy: 1, trader: 1, civ: 1 };

    // ---- legality ---------------------------------------------------------------------------------------------

    function marqueIssuer(sim, world, victim) {
        if (!ST.law || typeof ST.law.hasMarque !== 'function' || !victim.faction) return null;
        const keys = Object.keys(world.player.marque || {}).sort();
        for (let i = 0; i < keys.length; i++) if (ST.law.hasMarque(world, keys[i], victim.faction)) return keys[i];
        return null;
    }

    function legalReason(sim, world, victim) {
        if (victim.role === 'pirate') return 'pirate';
        if (victim.flags.wanted) return 'wanted';
        const p = sim.ents[0];
        const pf = p.flags.firstHitBy[victim.id];
        if (victim.role === 'hunter' && pf !== undefined) return 'hunter';
        const vf = victim.flags.firstHitBy[1];
        if (pf !== undefined && (vf === undefined || vf > pf)) {
            const police = victim.role === 'police' || victim.role === 'navy';
            const state = H().lawState(world, victim.faction);
            if (!(police && (state === 'wanted' || state === 'fugitive'))) return 'defence';
        }
        return marqueIssuer(sim, world, victim) ? 'marque' : null;
    }

    function legalKill(sim, world, victim) {
        return legalReason(sim, world, victim) !== null;
    }

    // ---- crimes (rule 6) -------------------------------------------------------------------------------------------

    function witnessesOf(sim, victim, x, y) {
        const out = [];
        const add = function (e) { if (out.indexOf(e.faction) < 0) out.push(e.faction); };
        for (let i = 1; i < sim.ents.length; i++) {
            const e = sim.ents[i];
            if (e.disabled > 0 || e.hp <= 0 || !WITNESS_ROLES[e.role] || !e.faction || H().isClan(e.faction)) continue;
            if (e === victim) {
                if ((e.role === 'police' || e.role === 'navy') && victim.hp > 0) add(e);
                continue;
            }
            if (Math.hypot(e.x - x, e.y - y) <= K().WITNESS_RANGE) add(e);
        }
        return out;
    }

    function crimeEvent(rec, witnessed, survived, witnesses) {
        return {
            type: 'crime', by: 1, crime: rec.crime, victimId: rec.victimId, victimFaction: rec.victimFaction,
            victimRole: rec.victimRole, victimHull: rec.victimHull, value: rec.value, witnessed: witnessed,
            victimSurvived: survived, witnesses: witnesses, marque: rec.marque || null, x: rec.x, y: rec.y, flags: rec.flags
        };
    }

    function dropPending(sim, victimId) {
        sim.flags.pending = sim.flags.pending.filter(function (p) { return p.victimId !== victimId; });
    }

    function reportCrime(sim, world, crime, victimId, opts) {
        const v = H().ent(sim, victimId);
        if (!v) return 'none';
        if (v.role === 'pirate' || v.flags.wanted || H().isClan(v.faction)) return 'none';
        const o = opts || {};
        const hull = ST.hulls.get(v.hull);
        const x = o.x !== undefined ? o.x : v.x;
        const y = o.y !== undefined ? o.y : v.y;
        let value = 0;
        if (crime === 'piracy') value = Math.max(0, Math.round(o.value || 0));
        else if (crime !== 'scan_refusal') value = hull ? hull.price : 0;
        const marque = crime === 'assault' || crime === 'murder' || crime === 'piracy' ? marqueIssuer(sim, world, v) : null;
        const rec = {
            crime: crime, victimId: v.id, victimFaction: v.faction, victimRole: v.role, victimHull: v.hull, value: value,
            x: x, y: y, t: sim.t, flags: H().flagsOf(v), marque: marque
        };
        if (crime === 'murder') dropPending(sim, v.id);
        const witnesses = witnessesOf(sim, v, x, y);
        if (witnesses.length) {
            H().emit(sim, crimeEvent(rec, true, v.hp > 0, witnesses));
            H().recompute(sim, world, null);
            return 'now';
        }
        if (v.hp <= 0) {
            dropPending(sim, v.id);
            return 'none';
        }
        const dup = sim.flags.pending.some(function (p) { return p.victimId === v.id && p.crime === crime; });
        if (!dup) sim.flags.pending.push(rec);
        return 'pending';
    }

    function emitPending(sim, world, rec) {
        H().emit(sim, crimeEvent(rec, false, true, []));
        H().recompute(sim, world, null);
    }

    function flushPending(sim, world) {
        const list = sim.flags.pending;
        if (!list.length) return;
        const keep = [];
        for (let i = 0; i < list.length; i++) {
            const rec = list[i];
            if (sim.t - rec.t >= 30 && H().ent(sim, rec.victimId)) emitPending(sim, world, rec);
            else keep.push(rec);
        }
        sim.flags.pending = keep;
    }

    // ---- damage (rules 1-3) -------------------------------------------------------------------------------------------

    function playerHit(sim, world, victim) {
        const reason = legalReason(sim, world, victim);
        victim.flags.provoked = true;
        delete victim.flags.stanceSet;
        victim.stance = 'hostile';
        if (reason && reason !== 'marque') return;
        const last = victim.flags.assaultT;
        if (last !== undefined && sim.t - last < 30) return;
        victim.flags.assaultT = sim.t;
        reportCrime(sim, world, victim.role === 'police' || victim.role === 'navy' ? 'attack_police' : 'assault', victim.id);
    }

    function disableFor(sim, t, by) {
        const R = ST.equipment.RULES;
        const secs = ST.util.clamp(t.flags.ionLoad / R.ionDecay, K().ION_DISABLE_MIN, K().ION_DISABLE_MAX);
        t.flags.ionLoad = 0;
        t.energy = 0;
        if (t.disabled > 0) return false;
        t.disabled = secs;
        H().emit(sim, { type: 'disabled', id: t.id, by: by || 0, time: secs, x: t.x, y: t.y });
        if (t.id === 1) {
            ST.simFlight.cancelJump(sim, 'ion');
            ST.simFlight.dropCruise(sim, 'disabled');
            sim.autopilot = false;
            H().msg(sim, 'startrader.sim.disabled_self', {}, 'alert');
        }
        return true;
    }

    function addIon(sim, world, t, ion, attackerId) {
        if (!(ion > 0) || t.hp <= 0) return false;
        // a legend shrugs off three quarters of the ion load: she can be stunned, but not kept stunned
        t.flags.ionLoad = (t.flags.ionLoad || 0) + ion * (t.shield > 0 ? 0.5 : 1) * (t.flags.legend ? 0.25 : 1);
        if (t.flags.ionLoad < ST.equipment.RULES.ionDisableFrac * t.maxHp) {
            if (t.id === 1) ST.simFlight.cancelJump(sim, 'ion');
            return false;
        }
        return disableFor(sim, t, attackerId);
    }

    function damage(sim, world, t, amount, ion, attackerId, kind) {
        const res = { shield: 0, hull: 0, disabled: false };
        if (t.hp <= 0) return res;
        const real = kind !== 'collide' && kind !== 'star';
        let amt = Math.max(0, amount);
        if (t.id === 1 && attackerId !== 1 && real) amt *= ST.simAi.params(sim.info.difficulty).dmgMul;
        if (attackerId === 1 && t.id !== 1 && real) playerHit(sim, world, t);
        const hadShield = t.shield > 0;
        res.shield = Math.min(t.shield, amt);
        res.hull = amt - res.shield;
        t.shield -= res.shield;
        t.hp -= res.hull;
        const f = t.flags;
        f.lastHit = sim.t;
        if (attackerId) {
            f.killer = attackerId;
            if (real) {
                f.attackedBy[attackerId] = sim.t;
                if (f.firstHitBy[attackerId] === undefined) f.firstHitBy[attackerId] = sim.t;
            }
        } else if (f.attackedBy[f.killer] === undefined) {
            f.killer = 0; // whoever only bumped into the ship some time ago does not answer for a later accident
        }
        if (amt > 0) {
            if (t.cloaked) {
                t.cloaked = false;
                if (t.id === 1) H().msg(sim, 'startrader.sim.cloak.off');
            }
            if (t.id === 1) ST.simFlight.dropCruise(sim, 'hit');
        }
        if (hadShield && t.shield <= 0) {
            t.shield = 0;
            f.shieldDown = true;
            H().emit(sim, { type: 'shield', id: t.id, state: 'down', x: t.x, y: t.y });
            if (t.id === 1) H().msg(sim, 'startrader.sim.shield_down', {}, 'warn');
        }
        if (ion > 0) res.disabled = addIon(sim, world, t, ion, attackerId);
        return res;
    }

    // ---- regeneration (rule 5) --------------------------------------------------------------------------------------------

    function regen(sim, e, dt) {
        const f = e.flags;
        const st = e.stats;
        const R = ST.hulls.RULES;
        if (f.ionLoad > 0) f.ionLoad = Math.max(0, f.ionLoad - ST.equipment.RULES.ionDecay * dt);
        if (e.disabled > 0) {
            if (e.disabled < 1e8) e.disabled = Math.max(0, e.disabled - dt);
            return;
        }
        const quiet = f.lastHit === undefined ? Infinity : sim.t - f.lastHit;
        if (quiet >= R.shieldDelay && e.shield < e.maxShield) {
            const rate = typeof st.shieldRegen === 'number' ? st.shieldRegen : R.shieldRegenFrac * e.maxShield;
            e.shield = Math.min(e.maxShield, e.shield + rate * dt);
            if (e.shield >= e.maxShield && f.shieldDown) {
                f.shieldDown = false;
                H().emit(sim, { type: 'shield', id: e.id, state: 'up', x: e.x, y: e.y });
            }
        }
        if (e.energy < e.maxEnergy) e.energy = Math.min(e.maxEnergy, e.energy + (st.energyRegen || 0) * dt);
        if (st.repair > 0 && quiet >= 10 && e.hp < e.maxHp && e.hp > 0) e.hp = Math.min(e.maxHp, e.hp + st.repair * dt);
    }

    // ---- pods ---------------------------------------------------------------------------------------------------------------

    function addPod(sim, from, cid, qty, hot, vx, vy, x, y) {
        if (sim.pods.length >= K().MAX_PODS) sim.pods.shift();
        const flags = from ? H().flagsOf(from) : { mission: null, mrole: null };
        const pod = {
            id: sim.nextId, x: x, y: y, vx: vx, vy: vy, commodity: cid, qty: qty, hot: !!hot,
            life: flags.mission ? K().POD_LIFE_MISSION : K().POD_LIFE, from: from ? from.id : 0, flags: flags
        };
        sim.nextId += 1;
        sim.pods.push(pod);
        H().emit(sim, { type: 'pod', id: pod.id, x: x, y: y, commodity: cid, qty: qty, hot: pod.hot, from: pod.from, flags: flags });
        return pod;
    }

    function jettison(sim, ent, cargoMap, hot, r) {
        const out = [];
        const fx = Math.cos(ent.heading);
        const fy = Math.sin(ent.heading);
        const lines = ST.goods.LIST;
        for (let i = 0; i < lines.length; i++) {
            let left = Math.floor((cargoMap && cargoMap[lines[i].id]) || 0);
            while (left > 0) {
                const q = Math.min(8, left);
                left -= q;
                const a = r.range(0, Math.PI * 2);
                const sp = r.range(0, 20);
                const back = ent.stats.radius + 20;
                out.push(addPod(sim, ent, lines[i].id, q, hot, ent.vx - fx * 30 + Math.cos(a) * sp, ent.vy - fy * 30 + Math.sin(a) * sp,
                    ent.x - fx * back, ent.y - fy * back));
            }
        }
        return out;
    }

    function wreckPods(sim, e, hot, r) {
        let made = 0;
        const lines = ST.goods.LIST;
        for (let i = 0; i < lines.length && made < 8; i++) {
            let left = Math.floor(((e.cargo && e.cargo[lines[i].id]) || 0) * r.range(0.35, 0.65));
            while (left > 0 && made < 8) {
                const q = Math.min(8, left);
                left -= q;
                made += 1;
                const a = r.range(0, Math.PI * 2);
                const sp = r.range(20, 60);
                addPod(sim, e, lines[i].id, q, hot, e.vx * 0.5 + Math.cos(a) * sp, e.vy * 0.5 + Math.sin(a) * sp, e.x, e.y);
            }
        }
    }

    function scoopPlayer(sim, world, p, pod) {
        const st = p.stats;
        const reach = p.stats.radius + 25 + (st.cargoScoop > 0 ? 60 : 0);
        const d = Math.hypot(pod.x - p.x, pod.y - p.y);
        if (st.tractor > 0 && d <= st.tractor && ST.ships.cargoFree(world.player, world) >= 1 && d > 1) {
            pod.vx = (p.x - pod.x) / d * 150;
            pod.vy = (p.y - pod.y) / d * 150;
        } else if (!(st.tractor > 0) && d > 1 && d <= 300 && Math.hypot(p.vx, p.vy) < 80 && ST.ships.cargoFree(world.player, world) >= 1) {
            // C8: a slow ship draws the pods in close by: they drift toward it at 70 u/s relative to the ship
            pod.vx = p.vx + (p.x - pod.x) / d * 70;
            pod.vy = p.vy + (p.y - pod.y) / d * 70;
        }
        if (d > reach || (!(st.cargoScoop > 0) && Math.hypot(pod.vx - p.vx, pod.vy - p.vy) > 150)) return;
        const n = Math.min(pod.qty, ST.ships.cargoFree(world.player, world));
        if (n < 1) {
            H().msgEvery(sim, 'cargo_full', 3, 'startrader.sim.cargo_full', {}, 'warn');
            return;
        }
        const got = ST.player.addCargo(world, pod.commodity, n, 0, pod.hot);
        if (!(got > 0)) {
            H().msgEvery(sim, 'cargo_full', 3, 'startrader.sim.cargo_full', {}, 'warn');
            return;
        }
        pod.qty -= got;
        // C1: the first salvage pod of a debris field sets this system's 5-day salvage mark
        if (pod.flags && pod.flags.poi && world.flags) world.flags['salvage.' + sim.info.systemId] = Math.floor(world.day / 5);
        H().emit(sim, { type: 'scoop', id: pod.id, by: 1, commodity: pod.commodity, qty: got, hot: pod.hot, x: pod.x, y: pod.y, flags: pod.flags });
        H().msg(sim, 'startrader.sim.scooped', { qty: got, commodity: pod.commodity });
    }

    function scoopNpc(sim, e, pod) {
        if (Math.hypot(pod.x - e.x, pod.y - e.y) > e.stats.radius + 25) return;
        let used = 0;
        const cargo = e.cargo || (e.cargo = {});
        Object.keys(cargo).forEach(function (k) { used += cargo[k]; });
        const n = Math.min(pod.qty, Math.max(0, e.stats.cargo - used));
        if (n < 1) return;
        cargo[pod.commodity] = (cargo[pod.commodity] || 0) + n;
        pod.qty -= n;
        if (pod.hot) e.flags.hot = true;
        H().emit(sim, { type: 'scoop', id: pod.id, by: e.id, commodity: pod.commodity, qty: n, hot: pod.hot, x: pod.x, y: pod.y, flags: pod.flags });
    }

    function pods(sim, world) {
        const DT = K().DT;
        const p = sim.ents[0];
        const looters = sim.ents.filter(function (e) { return e.ai.state === 'loot' && e.hp > 0 && e.disabled <= 0; });
        const drag = Math.exp(-0.5 * DT);
        for (let i = 0; i < sim.pods.length; i++) {
            const pod = sim.pods[i];
            pod.life -= DT;
            pod.vx *= drag;
            pod.vy *= drag;
            pod.x += pod.vx * DT;
            pod.y += pod.vy * DT;
            if (p.hp > 0 && !sim.end && pod.qty > 0) scoopPlayer(sim, world, p, pod);
            for (let k = 0; k < looters.length && pod.qty > 0; k++) scoopNpc(sim, looters[k], pod);
        }
        sim.pods = sim.pods.filter(function (pod) { return pod.qty > 0 && pod.life > 0; });
    }

    // ---- removal and destruction (rule 7) -------------------------------------------------------------------------------------------

    function pruneUltimatums(sim) {
        const list = sim.flags.ultimatums;
        if (!list || !list.length) return;
        sim.flags.ultimatums = list.filter(function (u) {
            return sim.t < u.at + 60 && u.group.some(function (id) { return !!H().ent(sim, id); });
        });
    }

    function sweepRemoved(sim, world) {
        pruneUltimatums(sim);
        let any = false;
        for (let i = 1; i < sim.ents.length; i++) if (sim.ents[i].flags.remove) any = true;
        if (!any) return;
        const gone = [];
        sim.ents = sim.ents.filter(function (e) {
            if (e.id === 1 || !e.flags.remove) return true;
            gone.push(e);
            return false;
        });
        gone.forEach(function (e) {
            const reason = e.flags.remove;
            H().emit(sim, { type: 'despawn', id: e.id, reason: reason, x: e.x, y: e.y, flags: H().flagsOf(e) });
            const mine = sim.flags.pending.filter(function (rec) { return rec.victimId === e.id; });
            if (mine.length) {
                dropPending(sim, e.id);
                if (reason === 'dock' || reason === 'jump' || reason === 'far') mine.forEach(function (rec) { emitPending(sim, world, rec); });
            }
            if (sim.target === e.id) sim.target = 0;
            delete sim.flags.scanRoll[e.id];
        });
    }

    function countPirateKill(sim, world) {
        const key = 'stsim.pk.' + sim.info.systemId;
        const today = Math.floor(world.day);
        const prev = Number(world.flags[key]) || 0;
        const count = Math.floor(prev / 100) === today ? (prev % 100) + 1 : 1;
        world.flags[key] = today * 100 + count;
        sim.flags.pirateKills += 1;
        sim.flags.piratePauseUntil = sim.t + K().PIRATE_PAUSE;
    }

    function killEnt(sim, world, e, r) {
        const killer = e.flags.killer || 0;
        const fl = H().flagsOf(e);
        const size = ST.hulls.get(e.hull).size;
        const byPlayer = killer === 1;
        const legal = legalKill(sim, world, e);
        H().emit(sim, { type: 'explode', id: e.id, x: e.x, y: e.y, size: size, hull: e.hull, role: e.role, killer: killer, flags: fl });
        // Contract rule 7 and scenario 8 disagree for player kills of hot-flagged pirates; scenario 8 (clean pods for a legal kill) wins.
        if (e.cargo) wreckPods(sim, e, byPlayer ? !legal : !!e.flags.hot, r);
        H().emit(sim, {
            type: 'kill', id: e.id, killer: killer, byPlayer: byPlayer, role: e.role, hull: e.hull, faction: e.faction, name: e.name,
            size: size, bounty: e.bounty || 0, bountyFaction: e.bountyFaction || null, legal: legal, flags: fl, x: e.x, y: e.y
        });
        if (byPlayer && !legal && LAWFUL[e.role]) reportCrime(sim, world, 'murder', e.id);
        else dropPending(sim, e.id);
        if (byPlayer && e.role === 'pirate') countPirateKill(sim, world);
        if (byPlayer && ST.legends) ST.legends.killed(sim, world, e);
        if (sim.hail && sim.hail.from === e.id) H().recompute(sim, world, null);
        e.flags.remove = 'destroyed';
    }

    function killPlayer(sim, p) {
        const killer = p.flags.killer || 0;
        H().emit(sim, { type: 'explode', id: 1, x: p.x, y: p.y, size: ST.hulls.get(p.hull).size, hull: p.hull, role: 'player', killer: killer, flags: H().flagsOf(p) });
        // pod: an escape capsule leaves the wreck (the same rule as ST.world.death: fitted and not on the easy rescue tow).
        H().emit(sim, { type: 'death', id: 1, killer: killer, pod: p.stats.escape > 0 && sim.info.difficulty !== 'easy', x: p.x, y: p.y, vx: p.vx, vy: p.vy, heading: p.heading });
        sim.end = { kind: 'death', killer: killer };
    }

    function resolveDeaths(sim, world, r) {
        const p = sim.ents[0];
        // a jump or docking that completed earlier in this tick does not save a player who died in the same tick
        if (p.hp <= 0 && (!sim.end || sim.end.kind !== 'death')) killPlayer(sim, p);
        const list = sim.ents.slice();
        for (let i = 1; i < list.length; i++) {
            if (list[i].hp <= 0 && !list[i].flags.remove) killEnt(sim, world, list[i], r);
        }
        sweepRemoved(sim, world);
    }

    // ---- collisions (rule 10) ----------------------------------------------------------------------------------------------------------

    // A ram prow (stat ram, 0..1) takes the blow out of a collision for its own ship and doubles it for the other one.
    function ramFactor(own, other) {
        return (1 - 0.8 * (own.stats.ram || 0)) * (1 + (other.stats.ram || 0));
    }

    // Who answers for a collision. A lawful ship that flew into the player, and not the other way round, has itself to blame (0 = nobody).
    function blameOf(hitter, victim, own, other) {
        return hitter.id === 1 && LAWFUL[victim.role] && victim.stance !== 'hostile' && own < other ? 0 : hitter.id;
    }

    function shipPair(sim, world, a, b) {
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const min = a.stats.radius + b.stats.radius;
        const d2 = dx * dx + dy * dy;
        if (d2 >= min * min) return;
        const d = Math.sqrt(d2) || 0.001;
        const nx = d2 > 1e-6 ? dx / d : 1;
        const ny = d2 > 1e-6 ? dy / d : 0;
        const ma = a.stats.mass;
        const mb = b.stats.mass;
        const pen = min - d;
        a.x -= nx * pen * mb / (ma + mb);
        a.y -= ny * pen * mb / (ma + mb);
        b.x += nx * pen * ma / (ma + mb);
        b.y += ny * pen * ma / (ma + mb);
        const j = -((b.vx - a.vx) * nx + (b.vy - a.vy) * ny);
        if (j <= 0) return;
        const va = a.vx * nx + a.vy * ny;    // how fast each of them flew towards the other
        const vb = -(b.vx * nx + b.vy * ny);
        const imp = 1.3 * j / (1 / ma + 1 / mb);
        a.vx -= nx * imp / ma; a.vy -= ny * imp / ma;
        b.vx += nx * imp / mb; b.vy += ny * imp / mb;
        if (j <= 40) return;
        damage(sim, world, a, (j - 40) * 0.4 * 2 * mb / (ma + mb) * ramFactor(a, b), 0, blameOf(b, a, vb, va), 'collide');
        damage(sim, world, b, (j - 40) * 0.4 * 2 * ma / (ma + mb) * ramFactor(b, a), 0, blameOf(a, b, va, vb), 'collide');
        H().emit(sim, { type: 'collide', a: a.id, b: b.id, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, impact: j });
    }

    function shipBody(sim, world, e, b) {
        const dx = e.x - b.x;
        const dy = e.y - b.y;
        const min = b.r + e.stats.radius;
        const d2 = dx * dx + dy * dy;
        if (b.kind === 'star') {
            if (d2 < Math.pow(1.3 * b.r, 2)) damage(sim, world, e, 30 * K().DT, 0, 0, 'star');
        }
        if (d2 >= min * min) return;
        const d = Math.sqrt(d2) || 0.001;
        const nx = d2 > 1e-6 ? dx / d : 1;
        const ny = d2 > 1e-6 ? dy / d : 0;
        e.x = b.x + nx * min;
        e.y = b.y + ny * min;
        const j = -(e.vx * nx + e.vy * ny);
        if (j <= 0) return;
        e.vx += nx * j;
        e.vy += ny * j;
        if (j > 60) {
            damage(sim, world, e, (j - 60) * 0.5, 0, 0, 'collide');
            H().emit(sim, { type: 'collide', a: e.id, b: b.id, x: e.x, y: e.y, impact: j });
        }
    }

    function collide(sim, world) {
        const ents = sim.ents;
        // Between spool and drop-out the player's coordinates still point at the departure site.
        const first = sim.travel && sim.travel.phase === 'travel' ? 1 : 0;
        for (let i = first; i < ents.length; i++) {
            if (ents[i].hp <= 0) continue;
            for (let k = i + 1; k < ents.length; k++) {
                if (ents[k].hp > 0 && !ents[i].flags.remove && !ents[k].flags.remove) shipPair(sim, world, ents[i], ents[k]);
            }
        }
        for (let i = first; i < ents.length; i++) {
            const e = ents[i];
            if (e.hp <= 0 || e.flags.docking) continue;
            for (let b = 0; b < sim.bodies.length; b++) {
                if (sim.bodies[b].kind !== 'gate') shipBody(sim, world, e, sim.bodies[b]);
            }
        }
        if (first) return;
        const p = ents[0];
        const star = sim.bodies[0];
        if (p.stats.scoop > 0 && p.hp > 0 && Math.hypot(p.x - star.x, p.y - star.y) <= 2.5 * star.r) {
            const ship = world.player.ship;
            ship.fuel = Math.min(p.stats.fuel, ship.fuel + 0.5 * K().DT);
        }
    }

    ST.simHit = {
        damage: damage,
        regen: regen,
        resolveDeaths: resolveDeaths,
        pods: pods,
        collide: collide,
        jettison: jettison,
        addPod: addPod,
        reportCrime: reportCrime,
        flushPending: flushPending,
        legalKill: legalKill,
        addIon: addIon,
        sweepRemoved: sweepRemoved,
        marqueIssuer: marqueIssuer
    };
})(typeof window !== 'undefined' ? window : globalThis);
