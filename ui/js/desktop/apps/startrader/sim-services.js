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
        sim.target = helper.id;
        sim.flags.targetOut = 0;
        if (!ST.simHails.open(sim, world, helper, 'player', { reason: 'help', role: 'trader' })) return { ok: false, reason: 'busy' };
        return { ok: true, reason: null };
    }

    function board(sim, world) {
        const t = hailTarget(sim);
        const p = sim.ents[0];
        if (!t) return { ok: false, reason: 'no_target' };
        if (sim.hail) return { ok: false, reason: 'busy' };
        if (t.disabled <= 0) return { ok: false, reason: 'not_disabled' };
        if (H().dist(t, p) > t.stats.radius + p.stats.radius + C().BOARD_GAP) return { ok: false, reason: 'too_far' };
        if (Math.hypot(t.vx - p.vx, t.vy - p.vy) > C().BOARD_SPEED) return { ok: false, reason: 'too_fast' };
        if (!ST.simHails.open(sim, world, t, 'player', { reason: 'board', role: t.role })) return { ok: false, reason: 'busy' };
        H().emit(sim, { type: 'board', id: 1, target: t.id, ok: true, flags: H().flagsOf(t) });
        return { ok: true, reason: null };
    }

    ST.simServices = {
        toggleCloak: toggleCloak,
        hailTarget: hailTarget,
        hail: hail,
        callForHelp: callForHelp,
        board: board
    };
})(typeof window !== 'undefined' ? window : globalThis);
