/* StarTrader sim-services: the player's own actions in flight: hail a ship, call for help, board a disabled ship and the cloak. DOM-free. */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};

    const H = function () { return ST.sim.H; };
    const C = function () { return ST.sim.C; };

    function toggleCloak(sim) {
        const p = sim.ents[0];
        if (p.cloaked) {
            p.cloaked = false;
            H().msg(sim, 'startrader.sim.cloak.off');
            return { ok: true, on: false, reason: null };
        }
        if (!p.stats.cloak) return { ok: false, on: false, reason: 'no_cloak' };
        if (p.disabled > 0) return { ok: false, on: false, reason: 'disabled' };
        if (p.energy <= 10) return { ok: false, on: false, reason: 'no_energy' };
        p.cloaked = true;
        p.flags.cloakT = sim.t;
        H().msg(sim, 'startrader.sim.cloak.on');
        return { ok: true, on: true, reason: null };
    }

    function hailTarget(sim) {
        const t = H().ent(sim, sim.target);
        return t && t.id !== 1 && t.hp > 0 ? t : null;
    }

    function hail(sim, world) {
        const t = hailTarget(sim);
        if (!t) return { ok: false, reason: 'no_target' };
        if (sim.hail) return { ok: false, reason: 'busy' };
        if (H().dist(t, sim.ents[0]) > C().COMM_RANGE) return { ok: false, reason: 'too_far' };
        if (t.flags.legend) return { ok: false, reason: 'no_answer' };
        const ok = ST.simHails.open(sim, world, t, 'player', { reason: 'open', role: t.role });
        return ok ? { ok: true, reason: null } : { ok: false, reason: 'busy' };
    }

    // A passing trader answers a call for fuel: a free trader appears HELP_DIST away and the conversation opens at once.
    // The trader's greeting offers fuel at the rescue price (ST.player.emergencyFuel); a call is possible whenever the
    // tank is not full and nothing hostile is near, and then once per HELP_COOL seconds.
    function callForHelp(sim, world) {
        const p = sim && sim.ents && sim.ents[0];
        if (!p || sim.end) return { ok: false, reason: 'ended' };
        // a docking or a charging jump cannot be interrupted by a hail: refuse before a helper is spawned and the cooldown starts
        if (sim.hail || sim.jump || p.flags.docking) return { ok: false, reason: 'busy' };
        if (ST.player.emergencyFuelQuote(world, 0).free < 0.5) return { ok: false, reason: 'full' };
        if (sim.t < (sim.flags.helpCool || 0)) return { ok: false, reason: 'cooldown' };
        if (H().shipContacts(sim, true).length) return { ok: false, reason: 'hostiles' };
        const helper = H().withRng(sim, function (r) {
            return ST.sim.spawnWith(sim, world, { role: 'trader', at: { kind: 'near', id: 1, dist: C().HELP_DIST }, stance: 'friendly' }, r, true);
        });
        if (!helper) return { ok: false, reason: 'busy' };
        sim.flags.helpCool = sim.t + C().HELP_COOL;
        ST.sim.setTarget(sim, helper.id);
        if (!ST.simHails.open(sim, world, helper, 'player', { reason: 'help', role: 'trader' })) return { ok: false, reason: 'busy' };
        return { ok: true, reason: null };
    }

    function board(sim, world) {
        const t = hailTarget(sim);
        const p = sim.ents[0];
        if (!t) return { ok: false, reason: 'no_target' };
        if (sim.hail) return { ok: false, reason: 'busy' };
        if (t.flags.legend) return { ok: false, reason: 'no_answer' };
        if (t.disabled <= 0) return { ok: false, reason: 'not_disabled' };
        if (H().dist(t, p) > t.stats.radius + p.stats.radius + C().BOARD_GAP) return { ok: false, reason: 'too_far' };
        if (Math.hypot(t.vx - p.vx, t.vy - p.vy) > C().BOARD_SPEED) return { ok: false, reason: 'too_fast' };
        if (ST.missions && !ST.missions.rescueFits(world, t.flags)) {
            return { ok: false, reason: 'no_space', deny: ST.util.text('startrader.mission.lock.space', {}) };
        }
        if (!ST.simHails.open(sim, world, t, 'player', { reason: 'board', role: t.role })) return { ok: false, reason: 'busy' };
        H().emit(sim, { type: 'board', id: 1, target: t.id, ok: true, flags: H().flagsOf(t) });
        return { ok: true, reason: null };
    }

    // Janus is optional. Only decisions and the transmitted record survive a flight.
    // The positions, timing and contact tests below are shared by both views.
    const JANUS = 'startrader.hub.janus.';
    const BONUS = 450;
    const TERM = 12;
    const BORE = 82;
    const WAVE_PERIOD = 6;
    const FRONT = 1860;

    function chapter(world) {
        const f = world.flags;
        return ['run', 'record', 'open', 'sold'].indexOf(f.janus) >= 0 ? f.janus : 'call';
    }

    function coolant(world) {
        const water = world.player.cargo.water;
        return !!water && ST.player.cargoQty(world, 'water') - water.hot >= 2;
    }

    function outcome(world, choice) {
        const bonus = world.flags.janusFast === true ? BONUS : 0;
        return choice === 'open' ? { pay: 950 + bonus, rep: 6 } : { pay: 1850 + bonus, rep: -4 };
    }

    function diary(world, key, params) {
        ST.player.log(world, ST.util.text(JANUS + key, params || {}));
    }

    function decide(world, choice) {
        const dock = world.loc.dock && ST.world.dock(world);
        if (!dock) return false;
        const f = world.flags;
        const stage = chapter(world);
        if (stage === 'call' && (choice === 'run' || choice === 'cool')) {
            if (choice === 'cool' && !f.janusCool) {
                if (!coolant(world)) return false;
                ST.player.removeCargo(world, 'water', 2, { unmarked: true });
            }
            f.janusCool = choice === 'cool' || f.janusCool === true;
            f.janus = 'run';
            diary(world, 'run');
            return true;
        }
        if (stage === 'run' && choice === 'pause') {
            f.janus = 'call';
            return true;
        }
        if (stage === 'open' || stage === 'sold') {
            if (choice !== 'trial' && choice !== 'pause') return false;
            f.janusTrial = choice === 'trial';
            return true;
        }
        if (stage !== 'record' || (choice !== 'open' && choice !== 'sold')) return false;
        const owner = dock.clan || ST.economy.core.ctxOf(world, dock).owner;
        const reward = outcome(world, choice);
        f.janus = choice;
        f.janusDock = dock.id;
        f.janusDay = world.day;
        ST.player.addCredits(world, reward.pay, 'mission');
        if (owner) ST.player.addRep(world, owner, reward.rep);
        diary(world, choice, { place: dock.name, pay: reward.pay });
        ST.economy.remember(world, dock);
        return true;
    }

    // Only the settling port feels the release or hoarding of the missing reserve.
    function reserve(world, id, cid) {
        const f = world.flags;
        if (!f || f.janusDock !== id || (cid !== 'water' && cid !== 'grain') || !Number.isFinite(f.janusDay)) return 1;
        const age = world.day - f.janusDay;
        if (age < 0 || age >= TERM) return 1;
        return 1 + (f.janus === 'open' ? -0.32 : f.janus === 'sold' ? 0.48 : 0) * (1 - age / TERM);
    }

    function clearPath(sim, from, to) {
        const dx = to.x - from.x, dy = to.y - from.y;
        return sim.bodies.every(function (body) {
            const k = ST.util.clamp(((body.x - from.x) * dx + (body.y - from.y) * dy) / (dx * dx + dy * dy), 0, 1);
            return Math.hypot(body.x - from.x - dx * k, body.y - from.y - dy * k) > body.r + 168;
        });
    }

    // Fly out along the dock normal, then slalom. Try both sides of any intervening body.
    function depart(sim, world) {
        const p = sim.ents[0];
        const stage = chapter(world);
        const trial = (stage === 'open' || stage === 'sold') && world.flags.janusTrial === true;
        const active = trial || stage === 'run';
        const side = ST.rng.stream(world.seed, 'janus-lane', sim.info.systemId, Math.floor(world.day)).chance(0.5) ? 1 : -1;
        const pattern = active ? [[340, 0], [860, 163 * side], [1450, -89 * side]] : [[340, 0]];
        if (trial) pattern.push([1990, 195 * side], [2580, -50 * side]);
        const source = trial ? 2890 : FRONT;
        for (const offset of [0, .35, -.35, .7, -.7, 1.1, -1.1, 1.5, -1.5]) {
            const angle = p.heading + offset;
            const ux = Math.cos(angle), uy = Math.sin(angle);
            const gates = [];
            let prev = p;
            for (const pair of pattern) {
                const x = p.x + pair[0] * ux - pair[1] * uy;
                const y = p.y + pair[0] * uy + pair[1] * ux;
                const g = { x: x, y: y, heading: Math.atan2(y - prev.y, x - prev.x) };
                if (!clearPath(sim, prev, g)) break;
                gates.push(g);
                prev = g;
            }
            if (gates.length !== pattern.length) continue;
            sim.janus = {
                x: p.x, y: p.y, ux: ux, uy: uy, gates: gates, next: 0, active: active,
                px: p.x, py: p.y, front: source, source, trial, wave: -1, hits: 0,
                shield: !trial && world.flags.janusCool === true,
                deadline: 18 + 1600 / Math.max(50, p.stats.speed), flash: -10, impact: -10
            };
            return;
        }
        if (active) H().msg(sim, JANUS + 'blocked');
    }

    function crossed(g, lane, p) {
        const ux = Math.cos(g.heading), uy = Math.sin(g.heading);
        const a = (lane.px - g.x) * ux + (lane.py - g.y) * uy;
        const b = (p.x - g.x) * ux + (p.y - g.y) * uy;
        if (a === b || (a < 0) === (b < 0)) return false;
        const k = a / (a - b);
        // Swept plane contact: neither a frame skip nor cruise can skip a valid pass.
        return Math.abs((lane.py + k * (p.y - lane.py) - g.y) * ux -
            (lane.px + k * (p.x - lane.px) - g.x) * uy) <= BORE - 0.45 * p.stats.radius;
    }

    function surge(sim, world, lane, p) {
        const cycle = Math.floor(sim.t / WAVE_PERIOD);
        const front = lane.source - (sim.t % WAVE_PERIOD) * (lane.source + 180) / WAVE_PERIOD;
        const x = p.x - lane.x, y = p.y - lane.y;
        const along = x * lane.ux + y * lane.uy;
        const across = y * lane.ux - x * lane.uy;
        const last = lane.front;
        lane.front = front;
        if (lane.wave === cycle || front > last || Math.abs(across) > 500) return;
        const before = (lane.px - lane.x) * lane.ux + (lane.py - lane.y) * lane.uy - last;
        if ((before < 0) === (along < front)) return;
        lane.wave = cycle;
        if (Math.hypot(p.vx, p.vy) >= p.stats.speed * 0.75) return;
        if (lane.shield) {
            lane.shield = false;
            world.flags.janusCool = false;
            H().msg(sim, JANUS + 'absorbed');
            return;
        }
        lane.hits++;
        lane.impact = sim.t;
        p.shield = Math.max(0, p.shield - p.maxShield * .18);
        p.energy = Math.max(0, p.energy - p.maxEnergy * .22);
        const impulse = Math.min(42, p.stats.speed * .25);
        p.vx -= lane.ux * impulse;
        p.vy -= lane.uy * impulse;
        H().msg(sim, JANUS + 'shock', {}, 'warn');
    }

    function trialTime(sim) {
        return Math.round((sim.t + 3 * sim.janus.hits) * 100) / 100;
    }

    function finishTrial(sim, world) {
        const f = world.flags;
        const time = trialTime(sim);
        f.janusTrial = false;
        if (!(Number.isFinite(f.janusBest) && f.janusBest > 0 && f.janusBest <= time)) f.janusBest = time;
        const result = { time: time.toFixed(2), best: f.janusBest.toFixed(2) };
        H().msg(sim, JANUS + 'finish', result);
        diary(world, 'finish', result);
    }

    function fly(sim, world) {
        const lane = sim.janus;
        if (!lane || !lane.active || sim.end) return;
        const p = sim.ents[0];
        if (p.hp > 0 && !p.flags.docking && !sim.jump && !sim.travel && p.disabled <= 0) {
            surge(sim, world, lane, p);
            if (crossed(lane.gates[lane.next], lane, p)) {
                lane.next++;
                lane.flash = sim.t;
                p.energy = Math.min(p.maxEnergy, p.energy + .2 * p.maxEnergy);
                if (!lane.trial) H().msg(sim, JANUS + 'signal' + lane.next);
                if (lane.next === lane.gates.length) {
                    lane.active = false;
                    if (lane.trial) finishTrial(sim, world);
                    else {
                        world.flags.janus = 'record';
                        world.flags.janusFast = sim.t <= lane.deadline && lane.hits === 0;
                        diary(world, 'signal3');
                    }
                }
            }
        }
        lane.px = p.x;
        lane.py = p.y;
    }

    ST.janus = { chapter, coolant, decide, outcome, reserve, depart, fly, trialTime, BONUS, TERM };

    ST.simServices = {
        toggleCloak: toggleCloak,
        hailTarget: hailTarget,
        hail: hail,
        callForHelp: callForHelp,
        board: board
    };
})(typeof window !== 'undefined' ? window : globalThis);
