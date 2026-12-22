/* StarTrader sim-mining: the mining field: rocks, veins, volatile rocks, the rock lock and the pod sweep. DOM-free. */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};

    // sim.field is null or { x, y, r, window, rocks: [rock] }; sim.rockTarget is null or the id string of a rock.

    // ST.simTraffic.init calls this once, after the points of interest.
    function place(sim, world) {}

    // Once per simulation tick, after the traffic.
    function tick(sim, world) {}

    function rayTest(sim, ox, oy, dx, dy, range) {
        return null;
    }

    function segTest(sim, x0, y0, dx, dy, pad) {
        return null;
    }

    function damage(sim, world, rock, dmg, item, hx, hy) {
        return { broke: false, vein: false };
    }

    function blast(sim, world, x, y, radius, dmg, item) {}

    // ST.sim.setTarget hands every string id over. True when the rock is locked (sim.rockTarget = id, sim.target = 0).
    function target(sim, id) {
        return false;
    }

    // The nearest rock the lock can reach: { id, dist } or null (ST.sim.cycleTarget compares dist with the nearest ship).
    function nearest(sim) {
        return null;
    }

    function aimPoint(sim) {
        return null;
    }

    function targetInfo(sim) {
        return null;
    }

    // The navigation point 'field' or 'lair': { id, x, y, r, stand } or null.
    function navPoint(sim, id) {
        return null;
    }

    function cluster(sim, kind, n, x, y) {
        return 0;
    }

    // Steers the player's ship while sim.sweep is true; the autopilot calls it instead of its own work.
    function sweep(sim, world) {
        sim.sweep = false;
    }

    function setSweep(sim, on) {
        sim.sweep = false;
        return { ok: !on, reason: on ? 'no_pods' : null };
    }

    ST.simMining = {
        place: place,
        tick: tick,
        rayTest: rayTest,
        segTest: segTest,
        damage: damage,
        blast: blast,
        target: target,
        nearest: nearest,
        aimPoint: aimPoint,
        targetInfo: targetInfo,
        navPoint: navPoint,
        cluster: cluster,
        sweep: sweep,
        setSweep: setSweep
    };
})(typeof window !== 'undefined' ? window : globalThis);
