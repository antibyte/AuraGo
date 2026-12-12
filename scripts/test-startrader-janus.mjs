#!/usr/bin/env node
// Run regular input through the real fixed-step sim, without teleporting between rings.
import assert from 'node:assert/strict';
import { loadCore, check, summary, jsonClone, assertJsonSafe } from './startrader-test-kit.mjs';

const ST = loadCore();
const fresh = (seed = 'ANDROMEDA', scenario = 'trader') => ST.world.create({ seed, scenario, name: 'Nera', difficulty: 'normal' });
const launch = w => {
    const dockId = w.loc.dock;
    assert.ok(ST.world.launch(w).ok);
    return ST.sim.create(w, { from: 'dock', dockId });
};
const restore = w => {
    const saved = ST.save.import(ST.save.export(w, { now: 17 }));
    assert.ok(saved.ok, saved.reason);
    return saved.world;
};

await check('janus-legacy-opt-in-and-protected-cargo', () => {
    const w = fresh();
    assert.equal(ST.janus.chapter(restore(w)), 'call');
    assert.equal(ST.janus.decide(w, 'cool'), false);
    assert.equal(ST.janus.decide(w, 'sold'), false);
    assert.equal(ST.player.addCargo(w, 'water', 3, 24, 0), 3);
    w.player.cargo.water.mission = { courier: 2 };
    assert.equal(ST.janus.decide(w, 'cool'), false);
    assert.equal(w.player.cargo.water.qty, 3);
    ST.player.addCargo(w, 'water', 1, 8, 0);
    assert.ok(ST.janus.decide(w, 'cool'));
    assert.equal(w.player.cargo.water.qty, 2);
    assert.equal(w.player.cargo.water.mission.courier, 2);
    assert.equal(ST.janus.decide(w, 'cool'), false);
    assert.ok(ST.janus.decide(w, 'pause'));
    const sim = launch(w);
    assert.equal(sim.janus.active, false);
    assert.equal(ST.janus.decide(w, 'run'), false);
});

function trial(seed, scenario) {
    const w = fresh(seed, scenario);
    const dock = w.loc.dock;
    assert.ok(ST.janus.decide(w, 'run'));
    const sim = launch(w);
    assert.ok(sim.janus.active);
    const events = [];
    for (let i = 0; i < 2400 && sim.janus.active; i++) {
        const g = sim.janus.gates[sim.janus.next];
        ST.sim.step(sim, w, { thrust: 1, aim: true, aimX: g.x, aimY: g.y });
        for (const e of ST.sim.drain(sim)) if (e.type === 'msg' && e.text.key.includes('.janus.')) events.push(e.text.key);
    }
    assert.equal(sim.janus.next, 3, scenario + ' in ' + seed);
    assert.equal(w.flags.janus, 'record');
    assert.equal(ST.janus.decide(w, 'open'), false);
    assert.equal(events.filter(x => x.includes('signal')).length, 3);
    assertJsonSafe(sim.janus, 'lane');
    sim.end = { kind: 'dock', dockId: dock };
    assert.ok(ST.world.land(w, sim, dock).ok);
    return restore(w);
}

await check('janus-fly-and-settle-once', () => {
    const w = trial('ANDROMEDA', 'trader');
    assert.equal(w.flags.janusFast, true);
    for (const choice of ['open', 'sold']) {
        const run = jsonClone(w);
        const dock = ST.world.dock(run);
        const price = () => ST.economy.priceLevel(run, dock, 'water').mid;
        const before = price(), credits = run.player.credits;
        assert.ok(ST.janus.decide(run, choice));
        assert.equal(run.player.credits - credits, (choice === 'open' ? 950 : 1850) + ST.janus.BONUS);
        assert.ok(choice === 'open' ? price() < before : price() > before);
        assert.equal(ST.janus.reserve(run, dock.id, 'ore'), 1);
        assert.equal(ST.janus.reserve(run, 'elsewhere', 'water'), 1);
        assert.equal(ST.janus.decide(restore(run), choice), false);
        assert.equal(ST.janus.decide(run, 'run'), false);
        run.day += ST.janus.TERM;
        assert.equal(ST.janus.reserve(run, dock.id, 'water'), 1);
    }
});

await check('janus-repeatable-course-does-not-resettle', () => {
    let w = trial('ANDROMEDA', 'trader');
    const dock = w.loc.dock;
    assert.ok(ST.janus.decide(w, 'open'));
    const money = w.player.credits, date = w.flags.janusDay;
    for (let attempt = 0; attempt < 2; attempt++) {
        assert.ok(ST.janus.decide(w, 'trial'));
        const sim = launch(w);
        assert.equal(sim.janus.gates.length, 5);
        const best = w.flags.janusBest;
        for (let i = 0; i < 3600 && sim.janus.active; i++) {
            const g = sim.janus.gates[sim.janus.next];
            ST.sim.step(sim, w, attempt && i < 350 ? {} : { thrust: 1, aim: true, aimX: g.x, aimY: g.y });
        }
        assert.equal(sim.janus.next, 5);
        assert.equal(w.flags.janus, 'open');
        assert.equal(w.flags.janusTrial, false);
        assert.equal(w.flags.janusDay, date);
        assert.equal(w.flags.janusBest, Math.min(best || Infinity, ST.janus.trialTime(sim)));
        if (attempt) {
            assert.ok(sim.janus.hits > 0);
            assert.ok(ST.janus.trialTime(sim) - sim.t > 2.99);
        }
        assert.equal(w.player.credits, money);
        sim.end = { kind: 'dock', dockId: dock };
        assert.ok(ST.world.land(w, sim, dock).ok);
        w = restore(w);
        assert.ok(w.flags.janusBest > 0);
        assert.equal(ST.janus.decide(w, 'sold'), false);
    }
});

await check('janus-four-careers', () => {
    for (const scenario of ['trader', 'hunter', 'pirate', 'smuggler']) trial('SUNRISE', scenario);
});

await check('janus-overload-once-per-front', () => {
    for (const cooled of [false, true]) {
        const w = fresh();
        if (cooled) ST.player.addCargo(w, 'water', 2, 16, 0);
        ST.janus.decide(w, cooled ? 'cool' : 'run');
        const sim = launch(w);
        for (let i = 0; i < 350; i++) ST.sim.step(sim, w, {});
        assert.equal(sim.janus.shield, false);
        assert.equal(w.flags.janusCool, false);
        assert.equal(sim.janus.hits, cooled ? 0 : 1);
        assert.equal(sim.janus.next, 0);
        assert.equal(w.flags.janus, 'run');
    }
});

await check('janus-mass-and-market-depth', () => {
    function speed(qty) {
        const w = fresh();
        if (qty) ST.player.addCargo(w, 'water', qty, qty * 8, 0);
        const sim = launch(w);
        for (let i = 0; i < 24; i++) ST.sim.step(sim, w, { thrust: 1 });
        return Math.hypot(sim.ents[0].vx, sim.ents[0].vy);
    }
    assert.ok(speed(10) < speed(0));
    const w = fresh(), dock = ST.world.dock(w);
    const snapshot = JSON.stringify(w);
    const q = ST.economy.quote(w, dock, 'water', 10, 'buy');
    const book = ST.economy.depth(w, dock, 'water', 10);
    assert.equal(book.points[0].ask, q.first);
    assert.equal(book.points.at(-1).ask, q.last);
    assert.equal(JSON.stringify(w), snapshot);
    assert.ok(ST.economy.trade(w, dock, 'water', 10, 'buy').ok);
    assert.equal(ST.economy.quote(w, book.best.dock, 'water', 10, 'sell').total, book.best.revenue);
    assert.equal(book.best.revenue - q.total, book.best.margin);
});

await check('carrier-itineraries-isolate-hops-and-drive-settings', () => {
    const w = fresh(), gal = ST.galaxy.galaxy(w.seed, w.loc.g);
    const drive = { range: 90, fuelRate: 1 };
    const plan = () => ST.routes.plan(gal, 0, 20, drive);
    const a = plan(), pristine = jsonClone(a);
    assert.ok(a.ok && a.hops.length);
    a.hops[0].fuel = -1;
    assert.deepEqual(jsonClone(plan()), pristine);
    drive.fuelRate = 2;
    assert.ok(plan().fuel > pristine.fuel);
    drive.fuelRate = 1;
    drive.range = 0;
    assert.ok(plan().hops.every(h => h.lane));
    drive.range = 90;
    assert.deepEqual(jsonClone(plan()), pristine);
});

summary();
