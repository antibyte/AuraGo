/* StarTrader sim-ai-roles: decisions every 15 ticks for traders, civilians, police, navy, pirates and hunters. DOM-free. */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};

    const H = function () { return ST.sim.H; };
    const K = function () { return ST.sim.C; };
    const FIGHT = { hothead: 0.8, shrewd: 1.3, greedy: 1.5, generous: 1.5, jovial: 1.5, naive: Infinity };
    const FLEE_HP = { trader: 0.6, civ: 1.0, police: 0.2, pirate: 0.35, navy: 0.15, hunter: 0.25 };
    const FLEE_RATIO = { pirate: 0.6, police: 0.35, navy: 0.2, hunter: 0.4 };
    const TWO_PI = Math.PI * 2;

    function dist(a, b) {
        return Math.hypot(a.x - b.x, a.y - b.y);
    }

    function setState(sim, e, state, opts) {
        ST.simAi.setState(sim, e, state, opts);
    }

    function dockBodies(sim) {
        return sim.bodies.filter(function (b) { return b.dock; });
    }

    function nearestDockWithin(sim, e, range) {
        const b = H().nearestDock(sim, e.x, e.y);
        return b && Math.hypot(b.x - e.x, b.y - e.y) <= range ? b : null;
    }

    function ccFlag(sim, e) {
        e.ai.data.cc = ST.simFlight.cruiseAllowed(sim, e).ok;
    }

    function armed(e) {
        return e.mounts.some(function (m) {
            if (m.slot === 'secondary') return m.ammo > 0;
            return !m.pd;
        });
    }

    function lockedNpc(sim, e) {
        for (let i = 0; i < sim.ents.length; i++) {
            const o = sim.ents[i];
            if (o === e || o.disabled > 0 || o.cloaked) continue;
            if (Math.hypot(o.x - e.x, o.y - e.y) <= K().MASS_LOCK && ST.sim.hostile(sim, e, o)) return true;
        }
        return false;
    }

    function startFlee(sim, e, threat) {
        e.flags.fleeing = true;
        const dock = nearestDockWithin(sim, e, 3000);
        if (dock && !lockedNpc(sim, e)) {
            setState(sim, e, 'dock', { dest: { kind: 'body', id: dock.id, x: dock.x, y: dock.y } });
            return;
        }
        setState(sim, e, 'flee', { target: threat ? threat.id : 0 });
        ccFlag(sim, e);
    }

    // A legend never runs and never gives up (trySurrender).
    function fleeWanted(sim, e, th, P) {
        if (!th || e.flags.legend) return false;
        const hurt = e.flags.lastHit !== undefined && sim.t - e.flags.lastHit < 10;
        const low = hurt && e.hp / e.maxHp < FLEE_HP[e.role];
        const weak = FLEE_RATIO[e.role] !== undefined && ST.simAi.ratio(sim, e, th) < FLEE_RATIO[e.role] * P.fleeMul;
        return low || weak;
    }

    // ---- destinations ---------------------------------------------------------------------------------------------

    function ringDest(sim, r, angle) {
        const p = H().ringPoint(sim, angle === undefined ? r.range(0, TWO_PI) : angle);
        return { kind: 'jump', id: null, x: p.x, y: p.y };
    }

    function dockDest(b) {
        return { kind: 'body', id: b.id, x: b.x, y: b.y };
    }

    function pickTravel(sim, e, r) {
        const docks = dockBodies(sim);
        let dest;
        if (e.ai.data.from === 'dock' && docks.length && !r.chance(0.6)) {
            const origin = H().nearestDock(sim, e.x, e.y);
            const others = docks.filter(function (b) { return !origin || b.id !== origin.id; });
            dest = others.length ? dockDest(r.pick(others)) : ringDest(sim, r);
        } else if (e.ai.data.from === 'dock' || !docks.length) {
            dest = ringDest(sim, r);
        } else {
            dest = dockDest(r.pick(docks));
        }
        setState(sim, e, 'travel', { dest: dest });
    }

    function travelStep(sim, e, r) {
        const ai = e.ai;
        if (ai.state === 'idle' || (ai.state === 'travel' && !ai.dest)) pickTravel(sim, e, r);
        if (ai.state !== 'travel' || !ai.dest) return;
        const d = Math.hypot(ai.dest.x - e.x, ai.dest.y - e.y);
        if (ai.dest.kind === 'body' && d < 3000) setState(sim, e, 'dock');
        else if (ai.dest.kind !== 'body' && d < 1500) setState(sim, e, 'jumpout');
        else ccFlag(sim, e);
    }

    // ---- trader and civ ------------------------------------------------------------------------------------------------

    function raiseDistress(sim, e, attacker) {
        if (e.flags.distressed) return;
        e.flags.distressed = true;
        const p = sim.ents[0];
        if (dist(e, p) <= H().scanRange(p)) H().msgEvery(sim, 'distress', 10, 'startrader.sim.distress_call', {}, 'warn');
        for (let i = 1; i < sim.ents.length; i++) {
            const o = sim.ents[i];
            if ((o.role !== 'police' && o.role !== 'navy') || o.disabled > 0 || o.flags.fleeing || dist(o, e) > 5000) continue;
            if (o.ai.state === 'attack' || o.ai.state === 'wait') continue;
            o.flags.chaseUntil = sim.t + 30;
            setState(sim, o, 'pursue', { target: attacker.id });
        }
    }

    function trader(sim, world, e, r, P) {
        const st = e.ai.state;
        if (e.flags.fleeing || st === 'flee' || st === 'leave' || st === 'loot' || st === 'escort') return;
        const tid = ST.simAi.threatOf(sim, e);
        const th = tid ? H().ent(sim, tid) : null;
        if (th) {
            if (e.flags.lastHit !== undefined && sim.t - e.flags.lastHit < 10) {
                raiseDistress(sim, e, th);
                if (e.hp / e.maxHp < FLEE_HP.trader) {
                    startFlee(sim, e, th);
                    return;
                }
            }
            const fight = FIGHT[(e.npc && e.npc.temper) || 'greedy'];
            if (armed(e) && ST.simAi.ratio(sim, e, th) >= fight) {
                if (st !== 'attack' || e.ai.target !== th.id) setState(sim, e, 'attack', { target: th.id });
            } else {
                startFlee(sim, e, th);
            }
            return;
        }
        if (st === 'attack') setState(sim, e, 'travel', { dest: null });
        travelStep(sim, e, r);
    }

    function civ(sim, world, e, r) {
        const st = e.ai.state;
        if (e.flags.fleeing || st === 'flee' || st === 'leave') return;
        let bad = null;
        for (let i = 0; i < sim.ents.length && !bad; i++) {
            const o = sim.ents[i];
            if (o !== e && o.hp > 0 && o.disabled <= 0 && !o.cloaked && dist(o, e) <= 1500 && ST.sim.hostile(sim, e, o)) bad = o;
        }
        if (bad || (e.flags.lastHit !== undefined && sim.t - e.flags.lastHit < 5)) {
            const tid = bad ? bad.id : ST.simAi.threatOf(sim, e);
            startFlee(sim, e, tid ? H().ent(sim, tid) : null);
            return;
        }
        travelStep(sim, e, r);
    }

    // ---- police and navy -----------------------------------------------------------------------------------------------------

    function pickWaypoint(sim, e, r) {
        const list = [];
        dockBodies(sim).forEach(function (b) {
            const a = r.range(0, TWO_PI);
            list.push({ x: b.x + Math.cos(a) * (b.land + 800), y: b.y + Math.sin(a) * (b.land + 800) });
        });
        for (let k = 0; k < 2; k++) list.push(H().ringPoint(sim, r.range(0, TWO_PI)));
        const belt = sim.info.belt;
        if (belt) {
            const a = r.range(0, TWO_PI);
            const rad = (belt.r0 + belt.r1) / 2;
            list.push({ x: Math.cos(a) * rad, y: Math.sin(a) * rad });
        }
        const w = r.pick(list);
        setState(sim, e, 'patrol', { dest: { kind: 'point', id: null, x: w.x, y: w.y } });
    }

    function nearestEnemy(sim, e, range) {
        let best = null;
        let bd = range;
        for (let i = 1; i < sim.ents.length; i++) {
            const o = sim.ents[i];
            if (o === e || o.hp <= 0 || o.disabled > 0 || (o.cloaked && ST.simAi.lostCloaked(sim, e, o))) continue;
            const d = dist(o, e);
            if (d < bd && ST.sim.hostile(sim, e, o)) { bd = d; best = o; }
        }
        return best;
    }

    function engage(sim, world, e, tgt, r) {
        const near = dist(e, tgt) < 1500;
        // the player's own flags.wanted stays unset (it changes hostility); a wanted captain is read from the law record toward this ship's faction
        const ls = tgt.role === 'player' ? H().lawState(world, e.faction) : '';
        e.flags.ionFirst = tgt.role === 'player' ? (ls === 'wanted' || ls === 'fugitive') : !!tgt.flags.wanted;
        if (near) {
            if (e.ai.state !== 'attack' || e.ai.target !== tgt.id) setState(sim, e, 'attack', { target: tgt.id });
        } else if (e.ai.state !== 'pursue' || e.ai.target !== tgt.id) {
            setState(sim, e, 'pursue', { target: tgt.id });
        }
    }

    function scanChance(sim, world, e, state) {
        const f = e.faction;
        if (ST.law && typeof ST.law.scanChance === 'function') return ST.law.scanChance(world, f, sim.info.security);
        const hull = world.player.ship.hull;
        const susp = (state === 'offender' ? 1 : 0) + (hull === 'drifter' || hull === 'corsair' ? 1 : 0) +
            (sim.info.security >= 4 ? 1 : 0) + (H().repOf(world, f) < 0 ? 1 : 0);
        return Math.min(0.9, 0.15 * (1 + susp));
    }

    function scanTrigger(sim, world, e, r, P, state) {
        const f = e.faction;
        const p = sim.ents[0];
        if (!f || sim.hail || sim.flags.scanned[f] || (state !== 'clean' && state !== 'offender')) return false;
        // a patrol's cargo scanner reaches further when the hold is heavy with forbidden goods
        const d = dist(e, p);
        if (d > K().SCAN_TRIGGER * K().SCAN_REACH_HOLD || sim.t < (sim.flags.scanRoll[e.id] || 0)) return false;
        const loaded = !!(ST.law && typeof ST.law.carriesContraband === 'function' && ST.law.carriesContraband(world, f));
        if (d > K().SCAN_TRIGGER && !loaded) return false;
        const busy = sim.flags.scanBusy ? H().ent(sim, sim.flags.scanBusy) : null;
        if (busy && busy.ai.state === 'scan') return false;
        sim.flags.scanRoll[e.id] = sim.t + (loaded ? K().SCAN_PERIOD / 3 : K().SCAN_PERIOD);
        // a customs patrol (waiting at a dock for a loaded ship) always looks; any other patrol rolls
        if (!(e.flags.customs && loaded) && !r.chance(Math.min(0.95, scanChance(sim, world, e, state) * P.scanMul))) return false;
        sim.flags.scanBusy = e.id;
        e.ai.data.scanT = sim.t;
        e.ai.data.scanD0 = d;
        e.ai.data.scanR = loaded ? K().SCAN_HAIL * 2 : K().SCAN_HAIL;
        H().msg(sim, 'startrader.sim.scan_request', {}, 'warn');
        setState(sim, e, 'scan', { target: 1 });
        return true;
    }

    function scanStep(sim, world, e) {
        const p = sim.ents[0];
        const f = e.faction;
        const dp = dist(e, p);
        const age = sim.t - (e.ai.data.scanT === undefined ? sim.t : e.ai.data.scanT);
        const clear = function () { if (sim.flags.scanBusy === e.id) sim.flags.scanBusy = 0; };
        if (e.flags.hailed.police) {
            clear();
            setState(sim, e, 'patrol', { dest: null });
        } else if (dp > Math.max(3000, 1.15 * (e.ai.data.scanD0 || 0)) && age >= 5) {
            clear();
            sim.flags.scanned[f] = true;
            ST.simHit.reportCrime(sim, world, 'scan_refusal', e.id);
            e.flags.chaseUntil = sim.t + 30;
            setState(sim, e, 'pursue', { target: 1 });
        } else if (dp <= (e.ai.data.scanR || K().SCAN_HAIL)) {
            if (ST.simHails.request(sim, world, e, 'police', { faction: f, reason: 'scan' })) clear();
            else if (age > 20) { clear(); setState(sim, e, 'patrol', { dest: null }); }
        } else if (age > 40) {
            clear();
            setState(sim, e, 'patrol', { dest: null });
        }
    }

    function patrolStep(sim, e, r) {
        const st = e.ai.state;
        if (st === 'idle' && e.ai.timer <= 0) pickWaypoint(sim, e, r);
        else if (st === 'patrol' && !e.ai.dest) pickWaypoint(sim, e, r);
        else if (st !== 'patrol' && st !== 'idle') pickWaypoint(sim, e, r);
    }

    function maybeBackup(sim, world, e, r, tgt) {
        if (e.ai.state !== 'attack' || !e.faction || !tgt) return;
        if ((sim.traffic.backup[e.faction] || 0) > sim.t) return;
        if (ST.simAi.ratio(sim, e, tgt) >= 1) return;
        ST.simTraffic.backup(sim, world, e, r);
    }

    function lawEnforcer(sim, world, e, r, P) {
        const st = e.ai.state;
        const f = e.faction;
        const p = sim.ents[0];
        const dp = dist(e, p);
        if (e.flags.fleeing || st === 'flee' || st === 'leave' || st === 'loot') return;
        if (st === 'escort') {
            const leader = e.ai.target === 1 ? p : H().ent(sim, e.ai.target);
            if (!leader || leader.hp <= 0) {
                delete e.flags.leader;
                setState(sim, e, 'patrol', { dest: null, target: 0 });
            }
            return;
        }
        const state = H().lawState(world, f);
        if (e.flags.sightedT === undefined && dp <= H().scanRange(e)) e.flags.sightedT = sim.t;
        if (st === 'scan') return scanStep(sim, world, e);
        let tgt = null;
        const lost = ST.simAi.lostCloaked(sim, e, p);
        if (e.stance === 'hostile' && !lost) tgt = p;
        if (!tgt) tgt = nearestEnemy(sim, e, 4000);
        if (tgt) {
            engage(sim, world, e, tgt, r);
            maybeBackup(sim, world, e, r, tgt);
            const th = ST.simAi.threatOf(sim, e);
            if (fleeWanted(sim, e, th ? H().ent(sim, th) : tgt, P)) startFlee(sim, e, tgt);
            return;
        }
        if (e.role === 'navy') navyWarn(sim, world, e, dp);
        if (e.role === 'police' && state === 'wanted' && dp <= 6000 && !e.flags.hailed.police && !lost) {
            if (dp <= 1250) ST.simHails.request(sim, world, e, 'police', { faction: f, reason: 'surrender' });
            if (st !== 'pursue' || e.ai.target !== 1) setState(sim, e, 'pursue', { target: 1 });
            return;
        }
        if (e.role === 'police' && scanTrigger(sim, world, e, r, P, state)) return;
        if (st === 'pursue' && !lost && (e.flags.chaseUntil || 0) > sim.t && H().ent(sim, e.ai.target)) return;
        if ((st === 'attack' || st === 'pursue') && !tgt) setState(sim, e, 'patrol', { dest: null, target: 0 });
        patrolStep(sim, e, r);
    }

    function navyWarn(sim, world, e, dp) {
        const f = e.faction;
        if (!sim.info.frontline || sim.flags.navyWarned || sim.hail || dp > 2500 || H().repOf(world, f) >= 10) return;
        if (ST.simHails.request(sim, world, e, 'navy', { faction: f, reason: 'warning' })) sim.flags.navyWarned = true;
    }

    // ---- pirate ------------------------------------------------------------------------------------------------------------

    function cargoValue(cargo) {
        let v = 500;
        Object.keys(cargo || {}).forEach(function (id) {
            const g = ST.goods.get(id);
            const q = typeof cargo[id] === 'object' ? cargo[id].qty : cargo[id];
            if (g && q > 0) v += q * g.base;
        });
        return v;
    }

    function lurkPoint(sim, r) {
        const docks = dockBodies(sim);
        for (let n = 0; n < 8; n++) {
            let p;
            const belt = sim.info.belt;
            if (belt && (docks.length === 0 || r.chance(0.5))) {
                const a = r.range(0, TWO_PI);
                const rad = (belt.r0 + belt.r1) / 2;
                p = { x: Math.cos(a) * rad, y: Math.sin(a) * rad };
            } else if (docks.length) {
                const d = r.pick(docks);
                const rp = H().ringPoint(sim, r.range(0, TWO_PI));
                const t = r.range(0.3, 0.7);
                p = { x: d.x + (rp.x - d.x) * t, y: d.y + (rp.y - d.y) * t };
            } else {
                p = H().ringPoint(sim, r.range(0, TWO_PI));
            }
            if (docks.every(function (d) { return Math.hypot(d.x - p.x, d.y - p.y) >= 2000; })) return p;
        }
        return H().ringPoint(sim, r.range(0, TWO_PI));
    }

    function lurk(sim, e, r) {
        const p = lurkPoint(sim, r);
        e.flags.fleeing = false;
        setState(sim, e, 'travel', { dest: { kind: 'point', id: null, x: p.x, y: p.y }, target: 0 });
        e.ai.data.lurk = true;
        ccFlag(sim, e);
    }

    function candidateValue(sim, world, o) {
        return o.id === 1 ? cargoValue(world.player.cargo) : cargoValue(o.cargo);
    }

    // Strength ratio as a pirate sees it: a notorious player looks stronger by n/200 (pirates respect a name).
    function perceivedRatio(sim, world, e, o) {
        const ratio = ST.simAi.ratio(sim, e, o);
        if (o !== sim.ents[0] || !ST.player || typeof ST.player.notoriety !== 'function') return ratio;
        return ratio / (1 + ST.player.notoriety(world) / 200);
    }

    // Would this pirate go for the player: reputation, calm, earlier demand and the strength ratio (the player branch of chooseTarget).
    function engagesPlayer(sim, world, e, P) {
        const p = sim.ents[0];
        if (!(H().repOf(world, e.faction) < 20) || e.flags.calm || e.flags.hailed.pirate || sim.t < (e.flags.quietUntil || 0)) return false;
        return perceivedRatio(sim, world, e, p) >= 1.1 * P.pirateNerve;
    }

    function chooseTarget(sim, world, e, P) {
        let best = null;
        let bestScore = 0;
        const p = sim.ents[0];
        const rep = H().repOf(world, e.faction);
        const consider = function (o) {
            if (o.hp <= 0 || o.disabled > 0 || o.cloaked || o.flags.docking || o.ai.state === 'dock' || dist(o, e) > 3500) return;
            const ratio = perceivedRatio(sim, world, e, o);
            if (ratio < 1.1 * P.pirateNerve) return;
            const score = candidateValue(sim, world, o) * ratio;
            if (score > bestScore) { bestScore = score; best = o; }
        };
        for (let i = 1; i < sim.ents.length; i++) {
            const o = sim.ents[i];
            if ((o.role === 'trader' || o.role === 'civ') && o.faction !== e.faction) consider(o);
        }
        if (rep < 20 && !e.flags.calm && !e.flags.hailed.pirate && sim.t >= (e.flags.quietUntil || 0)) consider(p);
        return best;
    }

    function demandHail(sim, world, e) {
        const value = cargoValue(world.player.cargo);
        const credits = Math.round(ST.util.clamp(0.25 * value, 200, 20000) / 50) * 50;
        return ST.simHails.request(sim, world, e, 'pirate', { reason: 'demand', credits: credits, share: 0.5 });
    }

    function afterKill(sim, e, r) {
        let near = false;
        for (let i = 0; i < sim.pods.length && !near; i++) near = Math.hypot(sim.pods[i].x - e.x, sim.pods[i].y - e.y) <= 2000;
        if (near) {
            e.flags.lootUntil = sim.t + 25;
            setState(sim, e, 'loot', { target: 0 });
        } else {
            lurk(sim, e, r);
        }
    }

    function lootStep(sim, e, r) {
        const full = ST.util.sum(Object.keys(e.cargo || {}), function (k) { return e.cargo[k]; }) >= 0.8 * e.stats.cargo && e.stats.cargo > 0;
        const bt = e.ai.data.bt ? H().ent(sim, e.ai.data.bt) : null;
        if (e.flags.leaveAfter && !bt) {
            const near = sim.pods.some(function (p) { return Math.hypot(p.x - e.x, p.y - e.y) <= 2000; });
            if (!(near && sim.t < (e.flags.lootUntil || 0))) {
                setState(sim, e, 'leave', { dest: ringDest(sim, r, Math.atan2(e.y, e.x)), target: 0 });
                e.flags.fleeing = true;
            }
            return;
        }
        if (bt && bt.disabled > 0 && bt.hp > 0 && sim.t >= (e.flags.lootUntil || 0)) {
            e.ai.data.bt = 0;
            e.ai.data.boardT = 0;
            return lurk(sim, e, r);
        }
        if (bt && bt.disabled > 0 && bt.hp > 0) {
            if (dist(e, bt) <= K().BOARD_GAP) {
                e.ai.data.boardT = (e.ai.data.boardT || 0) + K().DECIDE * K().DT;
                if (e.ai.data.boardT >= 4) {
                    ST.simHit.jettison(sim, bt, bt.cargo || {}, !!bt.flags.hot, r);
                    bt.cargo = {};
                    e.flags.lootUntil = sim.t + 25;
                    e.ai.data.bt = 0;
                }
            }
            return;
        }
        let near = false;
        for (let i = 0; i < sim.pods.length && !near; i++) near = Math.hypot(sim.pods[i].x - e.x, sim.pods[i].y - e.y) <= 2000;
        if (near && sim.t < (e.flags.lootUntil || 0)) return;
        if (full) {
            const d = ringDest(sim, r, Math.atan2(e.y, e.x));
            e.flags.fleeing = true;
            setState(sim, e, 'jumpout', { dest: d });
        } else {
            lurk(sim, e, r);
        }
    }

    // C7: a beaten pirate (hull < 25 %, hit within 10 s, outgunned) may give up once: the sim rng is drawn once per ship.
    function trySurrender(sim, e, r) {
        const f = e.flags;
        if (f.legend || f.surrenderRolled || e.hp / e.maxHp >= 0.25 || f.lastHit === undefined || sim.t - f.lastHit >= 10) return false;
        const thId = ST.simAi.threatOf(sim, e) || (f.attackedBy[1] !== undefined && sim.t - f.attackedBy[1] < 10 ? 1 : 0);
        const th = thId ? H().ent(sim, thId) : null;
        if (!th || ST.simAi.ratio(sim, e, th) >= 1) return false;
        f.surrenderRolled = true;
        if (!r.chance(0.5)) return false;
        e.disabled = 45;
        f.stanceSet = { stance: 'neutral', until: sim.t + 45 };
        f.fleeing = true;
        f.surrenderUntil = sim.t + 45;
        e.stance = 'neutral';
        setState(sim, e, 'flee', { target: th.id });
        const pl = sim.ents[0];
        if (th.id === 1 || dist(e, pl) <= H().scanRange(pl)) H().msg(sim, 'startrader.sim.surrender', { hull: { hull: e.hull } }, 'info');
        return true;
    }

    // C7: a pirate within 4 km of a packmate in a fight (same faction or group, hit within 8 s) joins the same target; two helpers at most.
    function packHelp(sim, world, e, P) {
        const f = e.flags;
        const mates = [];
        for (let i = 1; i < sim.ents.length; i++) {
            const o = sim.ents[i];
            if (o === e || o.role !== 'pirate' || o.hp <= 0 || o.disabled > 0 || o.ai.state !== 'attack' || !o.ai.target) continue;
            if (!(o.flags.group && o.flags.group === f.group) && !(o.faction && o.faction === e.faction)) continue;
            if (o.flags.lastHit === undefined || sim.t - o.flags.lastHit >= 8) continue;
            const d = dist(o, e);
            if (d < 4000) mates.push({ o: o, d: d });
        }
        // nearest mate first; a mate whose target is no use (gone, down, a pirate, protected, too strong) falls through to the next one
        mates.sort(function (a, b) { return a.d - b.d || a.o.id - b.o.id; });
        let tgt = null;
        for (let m = 0; m < mates.length && !tgt; m++) {
            const c = H().ent(sim, mates[m].o.ai.target);
            if (!c || c.hp <= 0 || c.disabled > 0 || c.role === 'pirate') continue;
            if (c.id === 1 && (H().starterProtected(sim) || e.stance === 'friendly')) continue;
            if (perceivedRatio(sim, world, e, c) < 0.5) continue;
            tgt = c;
        }
        if (!tgt) return false;
        let helpers = 0;
        for (let i = 1; i < sim.ents.length; i++) {
            const o = sim.ents[i];
            if (o !== e && o.hp > 0 && o.ai.state === 'attack' && o.ai.target === tgt.id && o.flags.helpFor === tgt.id) helpers += 1;
        }
        if (helpers >= 2) return false;
        f.helpFor = tgt.id;
        setState(sim, e, 'attack', { target: tgt.id });
        if (tgt.id === 1) H().msgEvery(sim, 'pack', 20, 'startrader.sim.pack_call', {}, 'warn');
        return true;
    }

    // C7: after the 45 s the surrendered pirate recovers and leaves the system for good (jumpout, never attack again, stays neutral).
    function endSurrender(sim, e, r) {
        const f = e.flags;
        if (f.surrenderUntil === undefined || sim.t < f.surrenderUntil || e.disabled > 0) return false;
        delete f.surrenderUntil;
        f.fleeing = true;
        f.stanceSet = { stance: 'neutral', until: 1e9 };
        e.stance = 'neutral';
        setState(sim, e, 'jumpout', { dest: ringDest(sim, r, Math.atan2(e.y, e.x)), target: 0 });
        return true;
    }

    function pirate(sim, world, e, r, P) {
        const st = e.ai.state;
        if (st !== 'attack' && e.flags.helpFor !== undefined) delete e.flags.helpFor;
        if (e.flags.surrenderUntil !== undefined) {
            endSurrender(sim, e, r);
            return;
        }
        if (trySurrender(sim, e, r)) return;
        if (e.flags.fleeing || st === 'flee' || st === 'leave') return;
        const p = sim.ents[0];
        const tgt = e.ai.target ? H().ent(sim, e.ai.target) : null;
        // E2: a cloaked target that has been out of sight for the lock time is given up: the pirate lurks again
        if ((st === 'attack' || st === 'pursue') && tgt && tgt.hp > 0 && ST.simAi.lostCloaked(sim, e, tgt)) return lurk(sim, e, r);
        if (st === 'attack') {
            if (!tgt || tgt.hp <= 0) return afterKill(sim, e, r);
            if (tgt.disabled > 0 && tgt.id !== 1) {
                if (e.hull === 'marauder') {
                    e.flags.lootUntil = sim.t + 40;
                    setState(sim, e, 'loot', { target: 0 });
                    e.ai.data.bt = tgt.id;
                    return;
                }
                return afterKill(sim, e, r);
            }
            if (fleeWanted(sim, e, tgt, P)) startFlee(sim, e, tgt);
            return;
        }
        if (st === 'pursue') {
            if (!tgt || tgt.hp <= 0 || tgt.disabled > 0) return lurk(sim, e, r);
            if (tgt.id === 1) {
                if (e.stance === 'hostile') return setState(sim, e, 'attack', { target: 1 });
                if (H().repOf(world, e.faction) >= 20 || e.flags.calm) return lurk(sim, e, r);
                if (dist(e, tgt) <= 900 && !e.flags.hailed.pirate) demandHail(sim, world, e);
            } else if (dist(e, tgt) < 1500) {
                setState(sim, e, 'attack', { target: tgt.id });
            }
            return;
        }
        if (e.stance === 'hostile' && dist(e, p) <= 5000 && !ST.simAi.lostCloaked(sim, e, p)) return setState(sim, e, 'attack', { target: 1 });
        if (packHelp(sim, world, e, P)) return;
        const th = nearestEnemy(sim, e, 2500);
        if (th) {
            if (fleeWanted(sim, e, th, P)) startFlee(sim, e, th);
            else setState(sim, e, 'attack', { target: th.id });
            return;
        }
        if (st === 'travel' && e.ai.data.lurk && e.ai.dest && Math.hypot(e.ai.dest.x - e.x, e.ai.dest.y - e.y) < 300) setState(sim, e, 'idle');
        if (st === 'idle' && !e.ai.data.lurk && (e.ai.data.from === 'jump' || e.ai.data.from === 'dock')) lurk(sim, e, r);
        const pick = chooseTarget(sim, world, e, P);
        if (pick) setState(sim, e, pick.id === 1 ? 'pursue' : 'attack', { target: pick.id });
        else if (st === 'travel' && !e.ai.dest) lurk(sim, e, r);
        else if (st === 'travel') ccFlag(sim, e);
    }

    // ---- hunter ----------------------------------------------------------------------------------------------------------------

    function maxBounty(world) {
        let best = 0;
        const legal = world.player.legal || {};
        Object.keys(legal).sort().forEach(function (k) { best = Math.max(best, legal[k].bounty || 0); });
        return best;
    }

    function hunter(sim, world, e, r, P) {
        const st = e.ai.state;
        if (e.flags.fleeing || st === 'flee' || st === 'leave') return;
        const p = sim.ents[0];
        const dp = dist(e, p);
        if (ST.simAi.lostCloaked(sim, e, p)) {
            if (st === 'attack' || st === 'pursue') setState(sim, e, 'patrol', { dest: null, target: 0 });
            return patrolStep(sim, e, r);
        }
        if (st === 'attack') {
            if (fleeWanted(sim, e, p, P)) startFlee(sim, e, p);
            return;
        }
        if (e.flags.mission || e.flags.hailed.hunter) return setState(sim, e, 'attack', { target: 1 });
        if (st !== 'pursue' || e.ai.target !== 1) setState(sim, e, 'pursue', { target: 1 });
        if (dp <= 1500 && !sim.hail) {
            const ok = ST.simHails.request(sim, world, e, 'hunter', { bounty: maxBounty(world) });
            if (!ok && dp <= 900) setState(sim, e, 'attack', { target: 1 });
        }
    }

    // ---- entry ------------------------------------------------------------------------------------------------------------------------

    function decide(sim, world, e, r) {
        const P = ST.simAi.params(sim.info.difficulty);
        const st = e.ai.state;
        if (st === 'wait') return;
        if (st === 'flee' || st === 'leave' || st === 'travel') ccFlag(sim, e);
        if (st === 'loot') return lootStep(sim, e, r);
        switch (e.role) {
            case 'trader': return trader(sim, world, e, r, P);
            case 'civ': return civ(sim, world, e, r);
            case 'police': case 'navy': return lawEnforcer(sim, world, e, r, P);
            case 'pirate': return pirate(sim, world, e, r, P);
            case 'hunter': return hunter(sim, world, e, r, P);
            default: return undefined;
        }
    }

    ST.simAiRoles = {
        decide: decide,
        FIGHT: FIGHT,
        FLEE_HP: FLEE_HP,
        FLEE_RATIO: FLEE_RATIO,
        startFlee: startFlee,
        engagesPlayer: engagesPlayer,
        lurkPoint: lurkPoint,
        armed: armed
    };
})(typeof window !== 'undefined' ? window : globalThis);
