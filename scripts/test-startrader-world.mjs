// WP-C suite, part 2: world flows, player operations and saves. Runs without law, missions and sim; stubs stand in for them.
import assert from 'node:assert/strict';
import {
    SEED, loadCore, check as kitCheck, summary, jsonClone, fakeStorage, assertJsonSafe
} from './startrader-test-kit.mjs';

const check = async (name, fn) => {
    const t0 = process.hrtime.bigint();
    await kitCheck(name, fn);
    if (process.env.ST_TIME) console.log('  ' + name + ' ' + Number((process.hrtime.bigint() - t0) / 1000000n) + ' ms');
};
const ST = loadCore([], { need: ['core', 'rng', 'names', 'data-goods', 'data-hulls', 'data-equipment', 'data-species', 'galaxy', 'ships', 'economy', 'economy-trade', 'events', 'npc', 'player', 'player-services', 'world', 'save-clamp', 'save'] });
const { util, goods: G, hulls: H, equipment: EQ } = ST;
const SLOTS = ['primary', 'secondary', 'turret', 'utility'];
const eq = (a, b, msg) => assert.deepEqual(jsonClone(a), jsonClone(b), msg);
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, (msg || 'near') + ': ' + a + ' vs ' + b);
const gal27 = ST.galaxy.galaxy(SEED, 27);
const DOCKS = [];
gal27.systems.forEach((s) => s.bodies.forEach((b) => { if (b.dock) DOCKS.push(b.dock); }));
const base = ST.world.create({ seed: SEED, scenario: 'trader', name: 'Tester' });
const fresh = () => jsonClone(base);
const synth = (real, over) => Object.assign({}, real, over);
const withStub = (name, stub, fn) => {
    const keep = ST[name];
    ST[name] = stub;
    try { return fn(); } finally { if (keep) ST[name] = keep; else delete ST[name]; }
};
const dockWith = (pred) => DOCKS.find(pred);
const dock = (world, d) => { world.loc.s = ST.galaxy.parseId(d.id).s; world.loc.dock = d.id; return d; };
const money = (world, n) => { world.player.credits = n; return world; };
const UNDOCKED = () => { const w = fresh(); ST.world.launch(w); return w; };

// ---- creation ----------------------------------------------------------------------------------

const SCEN = { trader: ['sparrow', 2000, 0], smuggler: ['drifter', 1500, 6000], hunter: ['wasp', 1200, 0], pirate: ['corsair', 800, 0] };

await check('world-create-scenarios', () => {
    Object.keys(SCEN).forEach((scenario) => {
        for (let i = 0; i < 20; i++) {
            const seed = 'seed-' + scenario + '-' + i;
            const w = ST.world.create({ seed, scenario, name: '  Zed  ' });
            const dockId = ST.galaxy.startDock(seed, scenario);
            const p = ST.galaxy.parseId(dockId);
            assert.equal(w.loc.dock, dockId);
            assert.equal(w.loc.g, p.g);
            assert.equal(w.loc.s, p.s);
            assert.equal(w.loc.pos, null);
            const [hull, credits, debt] = SCEN[scenario];
            assert.equal(w.player.ship.hull, hull);
            assert.equal(w.player.credits, credits);
            assert.equal(w.player.debt, debt);
            assert.equal(w.player.name, 'Zed');
            eq(w.player.ship.fit, ST.ships.create(hull, { fit: 'default', scenario }).fit);
            assert.equal(w.day, 3200);
            assert.equal(w.v, 1);
            assert.equal(w.flags.lastDock, dockId);
            assert.equal(w.flags.startDay, 3200);
            assert.equal(w.settings.difficulty, 'normal');
            eq(w.known[p.g].visited, [p.s]);
            assert.ok(w.known[p.g].prices[dockId], 'start snapshot remembered');
            const gal = ST.galaxy.galaxy(seed, p.g);
            const owner = ST.diplomacy.ownerKey(seed, w.diplo[p.g], p.s);
            const rep = (k) => w.player.rep[k];
            if (scenario === 'trader') {
                if (owner) assert.equal(rep(owner), 20);
                gal.factions.forEach((f) => { if (f.key !== owner) assert.equal(rep(f.key), 5); });
                eq(w.player.legal, {});
            } else if (scenario === 'smuggler') {
                if (owner) assert.equal(rep(owner), -5);
                gal.clans.forEach((c) => assert.equal(rep(c.key), 10));
            } else if (scenario === 'hunter') {
                if (owner) assert.equal(rep(owner), 15);
                gal.factions.forEach((f) => { if (f.key !== owner) assert.equal(rep(f.key), 5); });
                gal.clans.forEach((c) => assert.equal(rep(c.key), -20));
            }
            assert.ok(w.log.length >= 1 && w.log[w.log.length - 1].text.key === 'startrader.log.start.' + scenario);
            assertJsonSafe(w, 'world');
        }
    });
    assert.throws(() => ST.world.create({ seed: '', scenario: 'trader' }), (e) => e.name === 'TypeError');
    assert.throws(() => ST.world.create({ seed: 'x'.repeat(65), scenario: 'trader' }), (e) => e.name === 'TypeError');
    assert.throws(() => ST.world.create({ scenario: 'trader' }), (e) => e.name === 'TypeError');
    assert.equal(ST.world.create({ seed: 'x'.repeat(64), scenario: 'trader', difficulty: 'hard' }).settings.difficulty, 'hard');
});

await check('world-pirate-foe', () => {
    for (let i = 0; i < 12; i++) {
        const seed = 'foe-' + i;
        const w = ST.world.create({ seed, scenario: 'pirate' });
        const gal = ST.galaxy.galaxy(seed, w.loc.g);
        const st = w.diplo[w.loc.g];
        const owner = ST.diplomacy.ownerKey(seed, st, w.loc.s);
        const foes = Object.keys(w.player.legal);
        assert.equal(foes.length, 1);
        const foe = foes[0];
        assert.notEqual(foe, owner, 'the foe never owns the start system');
        eq(w.player.legal[foe], { fine: 0, bounty: 2500, crimes: 1, last: w.day });
        assert.equal(w.player.rep[foe], -30);
        const dock = ST.galaxy.dock(seed, w.loc.dock);
        const home = dock.clan || gal.clans[0].key;
        assert.equal(w.player.rep[home], 30);
        gal.clans.forEach((c) => { if (c.key !== home) assert.equal(w.player.rep[c.key], 10); });
        // nearest owned system: nothing nearer is owned by a major other than the start owner
        let nearest = Infinity;
        for (let s = 0; s < gal.systems.length; s++) {
            const o = ST.diplomacy.ownerKey(seed, st, s);
            if (s !== w.loc.s && o && o !== owner) nearest = Math.min(nearest, ST.routes.distance(gal, w.loc.s, s));
        }
        const ownerOfFoe = Array.from({ length: gal.systems.length }, (v, s) => s).filter((s) => ST.diplomacy.ownerKey(seed, st, s) === foe)
            .map((s) => ST.routes.distance(gal, w.loc.s, s));
        assert.equal(Math.min(...ownerOfFoe), nearest);
        assert.equal(ST.player.ranks(w).notoriety, 2, 'bounty 2500 counts for notoriety');
    }
});

await check('world-create-deterministic', () => {
    eq(ST.world.create({ seed: SEED, scenario: 'hunter', name: 'A', difficulty: 'easy' }), ST.world.create({ seed: SEED, scenario: 'hunter', name: 'A', difficulty: 'easy' }));
    const a = ST.world.create({ seed: SEED, scenario: 'trader', shipName: 'Gull' });
    assert.equal(a.player.ship.name, 'Gull');
    assert.equal(a.player.name, 'Captain');
});

// ---- the clock ---------------------------------------------------------------------------------

await check('world-advance-order', () => {
    const w = fresh();
    w.player.debt = 1000;
    w.player.rep['g27-f0'] = -50;
    w.news = [{ id: 'old', day: w.day - 100, g: 27, kind: 'x', text: util.text('startrader.news.shortage', {}), art: null }];
    const order = [];
    const seen = {};
    const wrap = (obj, name, tag) => {
        const orig = obj[name];
        obj[name] = function () { order.push(tag); return orig.apply(this, arguments); };
        return () => { obj[name] = orig; };
    };
    const undo = [wrap(ST.diplomacy, 'advance', 'diplomacy'), wrap(ST.events, 'onDiplomacy', 'onDiplomacy'), wrap(ST.events, 'roll', 'roll'), wrap(ST.economy, 'advance', 'economy')];
    try {
        withStub('law', { decay: (world, days) => { order.push('law'); seen.lawDays = days; } }, () => withStub('missions', {
            tick: (world) => { order.push('missions'); seen.debt = world.player.debt; seen.rep = world.player.rep['g27-f0']; seen.news = world.news.some((n) => n.id === 'old'); }
        }, () => {
            const r = ST.world.advance(w, 10);
            assert.equal(r.wholeDays, 10);
        }));
    } finally { undo.forEach((f) => f()); }
    eq(order, ['diplomacy', 'onDiplomacy', 'roll', 'economy', 'law', 'missions']);
    assert.equal(seen.lawDays, 10);
    assert.equal(seen.debt, 1000, 'interest runs after the missions tick');
    assert.equal(seen.rep, -50, 'reputation drift runs after the missions tick');
    assert.equal(seen.news, true, 'news pruning runs last');
    assert.ok(w.player.debt > 1000);
    assert.equal(w.player.rep['g27-f0'], -48);
    assert.ok(!w.news.some((n) => n.id === 'old'));
    assert.equal(w.player.stats.days, 10);
    assert.equal(w.day, 3210);
    ST.world.advance(w, -5);
    ST.world.advance(w, 9999);
    assert.equal(w.day, 3610);
});

await check('world-rep-drift', () => {
    const w = fresh();
    Object.assign(w.player.rep, { a: 0 });
    w.player.rep = { 'g27-f0': -50, 'g27-f1': -10, 'g27-f2': -20, 'g27-f3': 40, 'g27-c0': -100 };
    for (let d = 0; d < 150; d++) ST.world.advance(w, 1);
    assert.equal(w.player.rep['g27-f0'], -20);
    assert.equal(w.player.rep['g27-f1'], -10, 'values above the floor are untouched');
    assert.equal(w.player.rep['g27-f2'], -20);
    assert.equal(w.player.rep['g27-f3'], 40);
    assert.equal(w.player.rep['g27-c0'], -70, 'a clan at -100 has climbed 30 steps');
    const v = fresh();
    v.player.rep = { 'g27-f0': -50 };
    ST.world.advance(v, 150);
    assert.equal(v.player.rep['g27-f0'], -20);
    ST.world.advance(v, 100);
    assert.equal(v.player.rep['g27-f0'], -20, 'drift never rises above the floor');
});

await check('world-loan-interest', () => {
    const w = fresh();
    w.player.debt = 12345;
    const rate = ST.player.loanRate(w);
    ST.world.advance(w, 10);
    assert.ok(Math.abs(w.player.debt - 12345 * Math.pow(1 + rate / 100, 10)) <= 1, 'the variable rate of the lender');
    const v = fresh();
    v.player.debt = 4999999;
    v.player.credits = 1e9;
    ST.world.advance(v, 30);
    assert.equal(v.player.debt, 5e6);
    const z = fresh();
    ST.world.advance(z, 30);
    assert.equal(z.player.debt, 0);
    const half = fresh();
    half.player.debt = 1000;
    half.day = 3200.2;
    ST.world.advance(half, 0.5);
    assert.equal(half.player.debt, 1000, 'no whole day passed, no interest');
});

// ---- flows -------------------------------------------------------------------------------------

await check('world-launch-land', () => {
    const w = fresh();
    const rec = [];
    withStub('missions', { onEvent: (world, ev) => rec.push(ev), tick: () => {} }, () => {
        const home = w.loc.dock;
        eq(ST.world.launch(w), { ok: true, reason: null, from: home });
        assert.equal(w.loc.dock, null);
        assert.equal(w.flags.launchFrom, home);
        assert.equal(w.flags.lastDock, home);
        assert.equal(ST.world.launch(w).reason, 'not_docked');
        eq(rec, [{ type: 'launched', dockId: home }]);
        const ok = { end: { kind: 'dock', dockId: home } };
        assert.equal(ST.world.land(w, {}, home).reason, 'not_ready');
        assert.equal(ST.world.land(w, { end: null }, home).reason, 'not_ready');
        assert.equal(ST.world.land(w, { end: { kind: 'dock', dockId: 'g27-s1-b0' } }, home).reason, 'not_ready');
        assert.equal(ST.world.land(w, { end: { kind: 'jump', toS: 1 } }, home).reason, 'not_ready');
        // the player ship syncs from the sim
        withStub('sim', { player: () => ({ hp: 33.4, mounts: [] }) }, () => {
            const r = ST.world.land(w, ok, home);
            eq(r, { ok: true, reason: null, dock: home, msgs: [], changed: false });
        });
        assert.equal(w.player.ship.hp, 33);
        assert.equal(w.loc.dock, home);
        assert.equal(w.flags.lastDock, home);
        assert.equal(ST.world.land(w, ok, home).reason, 'docked');
        eq(rec[1], { type: 'docked', dockId: home });
        // a refused dock leaves the world unchanged
        ST.world.launch(w);
        w.merchants[home] = { mood: 0.5, day: w.day, haggled: { water: 1 } };
        const before = jsonClone(w);
        withStub('law', { canDock: () => ({ ok: false, reason: util.text('startrader.law.deny.hostile', {}), warn: null }) }, () => {
            const r = ST.world.land(w, ok, home);
            assert.equal(r.ok, false);
            assert.equal(r.reason, 'refused');
            assert.equal(r.deny.key, 'startrader.law.deny.hostile');
        });
        eq(w, before, 'a refusal changes nothing');
        // haggled resets on every new docking (H8): a second visit on the same day can haggle again
        ST.world.land(w, null, home);
        eq(w.merchants[home].haggled, {}, 'a new docking resets the haggle');
        w.merchants[home].haggled = { water: -1 };
        // the captain stays docked: the day changes, the record is dead for readers and the next write starts fresh
        w.merchants[home].haggledDay = Math.floor(w.day);
        w.day += 2;
        assert.equal(ST.economy.market(w, ST.world.dock(w)).goods.water.haggled, null, 'a later day while docked reads as not haggled');
        ST.npc.setMood(w, home, 0);
        eq(w.merchants[home].haggled, {}, 'a later day while docked resets the record');
        assert.equal(w.merchants[home].haggledDay, Math.floor(w.day));
        ST.world.launch(w);
        ST.world.launch(w);
        assert.equal(ST.world.land(w, null, 'g27-s9999-b0').reason, 'invalid');
    });
});

const lanePartner = (world) => {
    const gal = ST.world.galaxy(world);
    const lane = gal.lanes.find((l) => l[0] === world.loc.s || l[1] === world.loc.s);
    return lane[0] === world.loc.s ? lane[1] : lane[0];
};

await check('world-jump-after-end', () => {
    const w = UNDOCKED();
    const to = lanePartner(w);
    const other = to === 0 ? 1 : 0;
    assert.equal(ST.world.jump(w, { end: { kind: 'jump', toS: other } }, to).reason, 'not_ready');
    assert.equal(ST.world.jump(w, { end: { kind: 'dock', dockId: 'x' } }, to).reason, 'not_ready');
    assert.equal(ST.world.jump(w, { end: null }, to).reason, 'not_ready');
    const docked = fresh();
    assert.equal(ST.world.jump(docked, null, to).reason, 'docked');
    const day0 = w.day;
    const r = ST.world.jump(w, { end: { kind: 'jump', toS: to } }, to);
    assert.equal(r.ok, true, r.reason);
    assert.equal(w.loc.s, to);
    assert.ok(r.days > 1 && w.day === day0 + r.days);
    assert.ok(r.fuel > 0 && r.distance > 0 && r.strained === false && r.damage === 0);
    assert.equal(w.player.stats.jumps, 1);
    assert.equal(w.flags.arriveFrom, ST.world.system(fresh()).s);
    const v = UNDOCKED();
    assert.equal(ST.world.jump(v, null, lanePartner(v)).ok, true, 'a null sim is accepted');
    const far = UNDOCKED();
    const gal = ST.world.galaxy(far);
    const farS = gal.systems.findIndex((s, i) => ST.routes.distance(gal, far.loc.s, i) > 150);
    assert.equal(ST.world.jump(far, null, farS).reason, 'range');
    assert.equal(ST.world.jump(far, null, far.loc.s).reason, 'same');
    assert.equal(ST.world.jump(far, null, 9999).reason, 'range');
    far.player.ship.fuel = 0;
    assert.equal(ST.world.jump(far, null, lanePartner(far)).reason, 'fuel');
});

await check('world-jump-enter-once', () => {
    const w = UNDOCKED();
    const rec = [];
    const to = lanePartner(w);
    withStub('missions', { onEvent: (world, ev) => rec.push(ev), tick: () => {} }, () => {
        ST.world.jump(w, null, to);
        const arrived = rec.filter((e) => e.type === 'arrived');
        assert.equal(arrived.length, 1);
        assert.equal(arrived[0].systemId, 'g27-s' + to);
        assert.equal(arrived[0].firstVisit, true);
        assert.equal(w.known[27].visited.filter((s) => s === to).length, 1);
        assert.equal(w.log.filter((l) => l.text.key === 'startrader.log.arrived').length, 1);
        const back = ST.world.jump(w, null, ST.galaxy.parseId(w.flags.lastDock).s);
        assert.equal(back.ok, true);
        assert.equal(rec.filter((e) => e.type === 'arrived').length, 2);
        assert.equal(rec[rec.length - 1].firstVisit, false, 'second visit is not a first visit');
        assert.equal(w.known[27].visited.length, 2);
    });
    const direct = ST.world.enter(UNDOCKED());
    assert.equal(direct.firstVisit, false);
});

await check('world-jump-strain', () => {
    const w = UNDOCKED();
    const to = lanePartner(w);
    const stats = ST.ships.stats(w.player.ship);
    const gal = ST.world.galaxy(w);
    const check1 = ST.routes.check(gal, w.loc.s, to, stats, 1e9);
    w.player.ship.fuel = check1.fuel * 0.25;
    const copy = jsonClone(w);
    const plain = ST.world.jump(w, null, to);
    assert.equal(plain.reason, 'fuel');
    eq(w, copy, 'a refused jump changes nothing');
    const day0 = w.day;
    const hp0 = w.player.ship.hp;
    const r = ST.world.jump(w, null, to, { strain: true });
    assert.equal(r.ok, true);
    assert.equal(r.strained, true);
    assert.equal(w.player.ship.fuel, 0);
    assert.equal(r.damage, Math.ceil(0.3 * stats.hp * (1 - 0.25)));
    assert.ok(w.player.ship.hp >= 1 && w.player.ship.hp === Math.max(1, hp0 - r.damage));
    near(w.day - day0, ST.routes.jumpDays(check1.distance) * 1.5, 1e-9);
    assert.equal(w.log.filter((l) => l.text.key === 'startrader.log.strain').length, 1);
    const z = UNDOCKED();
    z.player.ship.fuel = 0;
    const lowHp = ST.world.jump(z, null, lanePartner(z), { strain: true });
    assert.ok(lowHp.ok && z.player.ship.hp >= 1);
    // a non-lane hop cannot be strained: it fails on range or fuel without a lane
    const far = UNDOCKED();
    const g2 = ST.world.galaxy(far);
    const t = g2.systems.findIndex((s, i) => i !== far.loc.s && ST.routes.distance(g2, far.loc.s, i) > 150);
    assert.equal(ST.world.jump(far, null, t, { strain: true }).reason, 'range');
});

await check('world-jump-strain-from-sim-end', () => {
    // M7: the flow calls world.jump(world, sim, toS) without opts; the strain flag of the sim's end must be enough
    const mk = () => { const w = UNDOCKED(); const to = lanePartner(w); const c = ST.routes.check(ST.world.galaxy(w), w.loc.s, to, ST.ships.stats(w.player.ship), 1e9); w.player.ship.fuel = c.fuel * 0.25; return { w, to }; };
    const a = mk();
    assert.equal(ST.world.jump(a.w, { end: { kind: 'jump', toS: a.to } }, a.to).reason, 'fuel');
    const b = mk();
    const r = ST.world.jump(b.w, { end: { kind: 'jump', toS: b.to, strain: true } }, b.to);
    assert.equal(r.ok, true);
    assert.equal(r.strained, true);
    assert.equal(b.w.player.ship.fuel, 0);
});

await check('world-gate-jump', () => {
    const gate = gal27.gates[0];
    const make = () => { const w = fresh(); w.loc = { g: 27, s: gate.s, dock: null, pos: null }; w.known[27].visited.push(gate.s); return w; };
    const rec = [];
    withStub('missions', { onEvent: (world, ev) => rec.push(ev), tick: () => {} }, () => {
        const w = make();
        const fee = ST.routes.gateFee(SEED, 27, gate.toG);
        assert.ok(fee >= 400 && fee <= 900);
        assert.equal(ST.world.gateJump(w, { end: { kind: 'jump', toS: 1 } }).reason, 'not_ready');
        assert.equal(ST.world.gateJump(fresh(), null).reason, 'docked');
        const noGate = make();
        noGate.loc.s = gal27.systems.findIndex((s) => !s.gate);
        assert.equal(ST.world.gateJump(noGate, null).reason, 'no_gate');
        w.player.credits = fee - 1;
        const before = jsonClone(w);
        assert.equal(ST.world.gateJump(w, null).reason, 'no_credits');
        eq(w, before);
        w.player.credits = 5000;
        const day0 = w.day;
        const r = ST.world.gateJump(w, { end: { kind: 'gate', toS: null } });
        eq({ ok: r.ok, fee: r.fee, toG: r.toG, toS: r.toS }, { ok: true, fee, toG: gate.toG, toS: gate.toS });
        assert.equal(w.player.credits, 5000 - fee);
        assert.equal(w.loc.g, gate.toG);
        assert.equal(w.loc.s, gate.toS);
        assert.equal(w.loc.dock, null);
        assert.equal(w.flags.arriveFrom, 'gate');
        assert.equal(w.day, day0 + 1);
        assert.ok(w.diplo[gate.toG] && w.known[gate.toG].visited.includes(gate.toS));
        assert.equal(rec.filter((e) => e.type === 'arrived').length, 1);
        // a pass makes the gate free
        const p = make();
        p.player.passes.gate = true;
        p.player.credits = 0;
        assert.equal(ST.world.gateJump(p, null).fee, 0);
        // at most 8 galaxies keep a diplomacy state; the current one is never dropped
        const many = make();
        [1, 2, 3, 4, 5, 6, 7].forEach((g) => ST.world.diplo(many, g));
        assert.equal(Object.keys(many.diplo).length, 8);
        many.diplo[1].epoch = 0;
        ST.world.gateJump(many, null);
        assert.ok(Object.keys(many.diplo).length <= 8);
        assert.ok(many.diplo[gate.toG], 'the arrival galaxy is kept');
        assert.equal(many.diplo[1], undefined, 'the least recently visited goes');
    });
});

await check('world-death-difficulty', () => {
    const rec = [];
    withStub('missions', { onEvent: (world, ev) => rec.push(ev), tick: () => {} }, () => {
        const mk = (difficulty, escape) => {
            const w = ST.world.create({ seed: SEED, scenario: 'trader', difficulty });
            w.player.ship = ST.ships.create('mule', { fit: 'default', name: 'M' });
            if (escape) ST.ships.fit(w.player.ship, 'utility', 2, 'escape_pod');
            ST.player.addCargo(w, 'water', 5, 40, 0);
            ST.world.launch(w);
            w.loc.s = (w.loc.s + 1) % 60;
            return w;
        };
        const easy = mk('easy', false);
        easy.player.credits = 5000;
        easy.player.ship.hp = 3;
        const value = ST.ships.value(easy.player.ship);
        easy.player.ship.fuel = 1;
        const dock0 = easy.flags.lastDock;
        const re = ST.world.death(easy, null);
        eq({ outcome: re.outcome, dock: re.dock, lostCargo: re.lostCargo, fee: re.fee }, { outcome: 'rescued', dock: dock0, lostCargo: 5, fee: Math.min(5000, Math.round(0.1 * value)) });
        assert.equal(easy.player.credits, 5000 - re.fee);
        assert.equal(easy.loc.dock, dock0);
        eq(easy.player.cargo, {});
        assert.equal(easy.player.ship.hp, ST.ships.stats(easy.player.ship).hp);
        assert.equal(easy.player.ship.fuel, ST.ships.stats(easy.player.ship).fuel);
        eq(easy.player.ship.fit, ST.ships.create('mule', { fit: 'default' }).fit, 'the fit is kept');
        const pod = mk('normal', true);
        pod.player.insurance = pod.day + 10;
        pod.player.ship.fit.primary[0] = null;
        const day0 = pod.day;
        const rp = ST.world.death(pod, null);
        assert.equal(rp.outcome, 'pod');
        assert.equal(pod.player.ship.hull, 'mule');
        const fitted = ST.util.deepCopy(pod.player.ship.fit);
        assert.equal(fitted.primary[0], null);
        eq(pod.player.ship.fit, fitted, 'an insured hull comes back with its fittings (H3)');
        assert.equal(pod.player.insurance, 0);
        assert.equal(pod.loc.dock, pod.flags.lastDock);
        assert.equal(pod.day, day0 + 2);
        const poor = mk('hard', true);
        const rq = ST.world.death(poor, null);
        assert.equal(rq.outcome, 'pod');
        assert.equal(poor.player.ship.hull, 'sparrow', 'no insurance: a sparrow');
        const dead = mk('normal', false);
        assert.equal(ST.world.death(dead, null).outcome, 'dead');
        assert.equal(dead.flags.dead, true);
        const over = mk('hard', false);
        assert.equal(ST.world.death(over, null).outcome, 'gameover');
        assert.equal(over.flags.dead, true);
        assert.equal(rec.filter((e) => e.type === 'death').length, 5);
        eq(rec.filter((e) => e.type === 'death').map((e) => e.outcome), ['rescued', 'pod', 'pod', 'dead', 'gameover']);
        assert.ok(over.log[0].text.key === 'startrader.log.death.gameover');
    });
});

await check('world-summary-fields', () => {
    const w = fresh();
    const s = ST.world.summary(w);
    const types = {
        name: 'string', scenario: 'string', difficulty: 'string', day: 'number', days: 'number', credits: 'number', debt: 'number',
        netWorth: 'number', hull: 'string', shipName: 'string', systemName: 'string', systems: 'number', galaxies: 'number',
        tradeRank: 'number', combatRank: 'number', notoriety: 'number', trade: 'object', combat: 'object', insurance: 'object', stats: 'object'
    };
    Object.keys(types).forEach((k) => assert.equal(typeof s[k], types[k], k));
    assert.equal(typeof s.dockName, 'string');
    assert.equal(s.victory, null);
    assert.equal(s.systems, 1);
    assert.equal(s.galaxies, 1);
    assert.equal(s.trade.key, 'startrader.rank.trade.0');
    eq(s.insurance, { until: 0, value: 0 });
    w.player.insurance = w.day + 5;
    assert.equal(ST.world.summary(w).insurance.value, H.listPrice('sparrow'));
    w.day += 10;
    eq(ST.world.summary(w).insurance, { until: 3205, value: 0 });
    w.loc.dock = null;
    assert.equal(ST.world.summary(w).dockName, null);
    w.flags.victory = 3300;
    assert.equal(ST.world.summary(w).victory, 3300);
    assertJsonSafe(s, 'summary');
    assert.equal(s.netWorth, ST.player.netWorth(base));
});

// ---- player operations -------------------------------------------------------------------------

const SHIPYARD = DOCKS.find((d) => d.services.shipyard === 3 && d.tech >= 6 && d.services.outfitter >= 3);
const BARE = synth(SHIPYARD, { services: { shipyard: 0, outfitter: 0, cantina: false, admin: false, blackMarket: false } });
const at = (world, d) => { dock(world, d); return world; };
const reason = (r) => r.reason;

await check('player-ops-reasons', () => {
    const w = fresh();
    const D = SHIPYARD;
    at(w, D);
    money(w, 1e7);
    const yard = ST.player.shipyardStock(w, D);
    assert.ok(yard.length > 4);
    // buyShip
    const undocked = jsonClone(w);
    undocked.loc.dock = null;
    assert.equal(reason(ST.player.buyShip(undocked, D, 'mule')), 'not_docked');
    const nowhere = synth(D, { services: Object.assign({}, D.services, { shipyard: 0 }) });
    assert.equal(reason(ST.player.buyShip(w, nowhere, 'mule')), 'service');
    assert.equal(reason(ST.player.buyShip(w, D, 'zzz')), 'stock');
    const missing = yard.find((r) => r.reason === 'stock');
    assert.ok(missing, 'a hull is out of stock this month');
    assert.equal(reason(ST.player.buyShip(w, D, missing.id)), 'stock');
    const lowTech = synth(D, { tech: 0 });
    const lowRow = ST.player.shipyardStock(w, lowTech).find((r) => r.reason === 'tech');
    assert.ok(lowRow, 'a hull is too advanced for tech 0');
    assert.equal(reason(ST.player.buyShip(w, lowTech, lowRow.id)), 'tech');
    const owner = ST.economy.core.jurisdiction(w, D.systemId).owner;
    const factionRow = ST.player.shipyardStock(w, D).find((r) => H.get(r.id).repMin > 0);
    assert.ok(owner && factionRow, 'a faction hull is listed at an owned dock');
    w.player.rep[owner] = 0;
    assert.equal(reason(ST.player.buyShip(w, D, factionRow.id)), 'rep');
    const cheap = yard.find((r) => r.available && H.get(r.id).yardTier <= 1 && r.id !== 'sparrow');
    withStub('law', { status: () => ({ state: 'wanted' }) }, () => assert.equal(reason(ST.player.buyShip(w, D, cheap.id)), 'legal'));
    const full = jsonClone(w);
    full.player.cargo = { water: { qty: 10, cost: 0, hot: 0 } };
    setShip(full, 'leviathan');
    full.player.cargo = { water: { qty: 130, cost: 0, hot: 0 } };
    const smallRow = ST.player.shipyardStock(full, D).find((r) => r.available && r.id === 'sparrow');
    assert.ok(smallRow, 'the sparrow is for sale');
    assert.equal(reason(ST.player.buyShip(full, D, 'sparrow')), 'no_space');
    const broke = jsonClone(w);
    broke.player.credits = 10;
    assert.equal(reason(ST.player.buyShip(broke, D, cheap.id)), 'no_credits');
    // buyItem
    const out = ST.player.outfitterStock(w, D);
    const open = out.find((r) => r.available && EQ.get(r.id).slot === 'utility');
    assert.equal(reason(ST.player.buyItem(undocked, D, 'utility', 0, open.id)), 'not_docked');
    assert.equal(reason(ST.player.buyItem(w, BARE, 'utility', 0, open.id)), 'service');
    assert.equal(reason(ST.player.buyItem(w, D, 'utility', 0, 'zzz')), 'stock');
    const hard = ST.player.outfitterStock(w, lowTech).find((r) => r.reason === 'tech' && EQ.get(r.id).slot === 'utility');
    assert.ok(hard, 'an item is too advanced for tech 0');
    assert.equal(reason(ST.player.buyItem(w, lowTech, 'utility', 0, hard.id)), 'tech');
    assert.equal(reason(ST.player.buyItem(w, D, 'utility', 99, open.id)), 'index');
    assert.equal(reason(ST.player.buyItem(w, D, 'primary', 0, open.id)), 'slot');
    const shields = out.filter((r) => r.available && /^shield_/.test(r.id));
    assert.ok(shields.length >= 2, 'two shield tiers are for sale');
    const two = jsonClone(w);
    setShip(two, 'mule');
    two.player.ship.fit.utility = [null, null, null];
    assert.ok(ST.player.buyItem(two, D, 'utility', 0, shields[0].id).ok);
    assert.equal(reason(ST.player.buyItem(two, D, 'utility', 1, shields[1].id)), 'max');
    assert.equal(reason(ST.player.buyItem(broke, D, 'utility', 0, open.id)), 'no_credits');
    // sellItem
    assert.equal(reason(ST.player.sellItem(undocked, D, 'primary', 0)), 'not_docked');
    assert.equal(reason(ST.player.sellItem(w, BARE, 'primary', 0)), 'service');
    assert.equal(reason(ST.player.sellItem(w, D, 'utility', 1)), 'empty');
    const packed = jsonClone(w);
    setShip(packed, 'mule');
    ST.ships.fit(packed.player.ship, 'utility', 0, 'cargo_rack');
    packed.player.cargo = { water: { qty: 33, cost: 0, hot: 0 } };
    assert.equal(reason(ST.player.sellItem(packed, D, 'utility', 0)), 'no_space');
    // buyAmmo
    const armed = jsonClone(w);
    setShip(armed, 'corsair');
    armed.player.ship.ammo.seeker_missile = 2;
    assert.equal(reason(ST.player.buyAmmo(undocked, D, 'seeker_missile', 3)), 'not_docked');
    assert.equal(reason(ST.player.buyAmmo(armed, BARE, 'seeker_missile', 3)), 'service');
    assert.equal(reason(ST.player.buyAmmo(armed, D, 'torpedo', 3)), 'not_fitted');
    assert.equal(reason(ST.player.buyAmmo(armed, D, 'pulse_laser', 3)), 'not_fitted');
    armed.player.credits = 0;
    assert.equal(reason(ST.player.buyAmmo(armed, D, 'seeker_missile', 3)), 'no_credits');
    armed.player.credits = 1e6;
    const got = ST.player.buyAmmo(armed, D, 'seeker_missile', 100);
    eq({ ok: got.ok, n: got.n, paid: got.paid }, { ok: true, n: 6, paid: 6 * EQ.get('seeker_missile').weapon.ammoPrice });
    assert.equal(reason(ST.player.buyAmmo(armed, D, 'seeker_missile', 1)), 'full');
    // repair
    const hurt = jsonClone(w);
    assert.equal(reason(ST.player.repair(hurt, D)), 'full');
    hurt.player.ship.hp = 10;
    assert.equal(reason(ST.player.repair(undocked, D)), 'not_docked');
    assert.equal(reason(ST.player.repair(hurt, BARE)), 'service');
    hurt.player.credits = 0;
    assert.equal(reason(ST.player.repair(hurt, D)), 'no_credits');
    hurt.player.credits = 30;
    const part = ST.player.repair(hurt, D);
    eq({ ok: part.ok, reason: part.reason }, { ok: true, reason: 'partial' });
    assert.ok(hurt.player.ship.hp > 10 && hurt.player.credits < 30 && part.paid <= 30);
    hurt.player.credits = 1e6;
    const done = ST.player.repair(hurt, D);
    assert.ok(done.ok && done.reason === null && hurt.player.ship.hp === ST.ships.stats(hurt.player.ship).hp);
    // refuel
    const dry = jsonClone(w);
    assert.equal(reason(ST.player.refuel(dry, D)), 'full');
    dry.player.ship.fuel = 2;
    assert.equal(reason(ST.player.refuel(undocked, D)), 'not_docked');
    dry.player.credits = 0;
    assert.equal(reason(ST.player.refuel(dry, D)), 'no_credits');
    dry.player.credits = 15;
    const some = ST.player.refuel(dry, D);
    eq({ ok: some.ok, reason: some.reason }, { ok: true, reason: 'partial' });
    assert.ok(some.paid <= 15 && dry.player.ship.fuel > 2);
    dry.player.credits = 1e6;
    const tank = ST.player.refuel(dry, D);
    near(tank.paid, Math.ceil(tank.units * ST.economy.fuelPrice(dry, D)), 1);
    near(dry.player.ship.fuel, ST.ships.stats(dry.player.ship).fuel, 1e-9);
    // paint
    const pw = jsonClone(w);
    const col = { a: '#112233', b: '#445566', glow: '#778899' };
    assert.equal(reason(ST.player.paint(undocked, D, col)), 'not_docked');
    assert.equal(reason(ST.player.paint(pw, BARE, col)), 'service');
    assert.equal(reason(ST.player.paint(pw, D, { a: 'red', b: col.b, glow: col.glow })), 'livery');
    pw.player.credits = 10;
    assert.equal(reason(ST.player.paint(pw, D, col)), 'no_credits');
    pw.player.credits = 1e6;
    eq(ST.player.paint(pw, D, col), { ok: true, reason: null, paid: 1500 * H.get('sparrow').size });
    eq(pw.player.ship.livery, col);
    assert.ok(ST.player.paint(pw, D, null).ok);
    assert.equal(pw.player.ship.livery, null);
    // loans and repayment
    const lw = at(fresh(), DOCKS.find((d) => d.services.admin));
    assert.equal(reason(ST.player.loan(UNDOCKED(), 500)), 'not_docked');
    const noAdmin = at(fresh(), DOCKS.find((d) => !d.services.admin));
    assert.equal(reason(ST.player.loan(noAdmin, 500)), 'service');
    [50, 99, 100.5, 'x', NaN].forEach((n) => assert.equal(reason(ST.player.loan(lw, n)), 'qty'));
    const lim = ST.player.loanLimit(lw);
    assert.equal(reason(ST.player.loan(lw, lim + 1)), 'limit');
    const lr = ST.player.loan(lw, 1000);
    eq({ ok: lr.ok, debt: lr.debt }, { ok: true, debt: 1000 });
    assert.equal(lw.player.credits, 3000);
    assert.equal(ST.player.loanLimit(lw), lim - 500, 'the limit counts the new credits as net worth: +500, minus the new debt');
    assert.equal(reason(ST.player.repay(fresh(), 10)), 'debt');
    const rw = jsonClone(lw);
    rw.player.credits = 0;
    assert.equal(reason(ST.player.repay(rw, 10)), 'no_credits');
    rw.player.credits = 400;
    assert.equal(ST.player.repay(rw, 5000).paid, 400);
    assert.equal(rw.player.debt, 600);
    // insurance, gate pass, charter
    const adm = at(fresh(), DOCKS.find((d) => d.services.admin && d.tech >= 6));
    const A = ST.world.dock(adm);
    const noOffice = synth(A, { services: Object.assign({}, A.services, { admin: false }) });
    assert.equal(reason(ST.player.insure(UNDOCKED(), A)), 'not_docked');
    assert.equal(reason(ST.player.insure(adm, noOffice)), 'service');
    // the policy is only sold where it pays: Normal or Hard and an escape pod fitted (the core refuses otherwise)
    adm.player.credits = 1e6;
    const noPod = jsonClone(adm);
    assert.equal(noPod.settings.difficulty, 'normal');
    assert.equal(ST.player.insureBlock(noPod), 'insure_pod');
    { const r = ST.player.insure(noPod, A); eq({ ok: r.ok, reason: r.reason, paid: r.paid }, { ok: false, reason: 'insure_pod', paid: 0 }, 'no escape pod: refused'); }
    assert.equal(noPod.player.credits, 1e6, 'a refused policy charges nothing');
    assert.equal(noPod.player.insurance, adm.player.insurance);
    ST.ships.fit(adm.player.ship, 'utility', 0, 'escape_pod');
    const easyW = jsonClone(adm);
    easyW.settings.difficulty = 'easy';
    { const r = ST.player.insure(easyW, A); eq({ ok: r.ok, reason: r.reason, paid: r.paid }, { ok: false, reason: 'insure_easy', paid: 0 }, 'Easy: refused'); }
    assert.equal(easyW.player.credits, 1e6, 'a refused policy charges nothing');
    assert.equal(easyW.player.insurance, adm.player.insurance);
    adm.player.credits = 10;
    assert.equal(reason(ST.player.insure(adm, A)), 'no_credits');
    adm.player.credits = 1e6;
    const ins = ST.player.insure(adm, A);
    eq({ ok: ins.ok, paid: ins.paid, until: ins.until }, { ok: true, paid: ST.player.insuranceCost(adm), until: adm.day + 30 });
    { const r2 = ST.player.insure(adm, A); eq({ ok: r2.ok, reason: r2.reason, paid: r2.paid, until: r2.until }, { ok: false, reason: 'insured', paid: 0, until: adm.day + 30 }, 'a policy in force is not stacked'); }
    let insured = H.listPrice('sparrow');
    ST.ships.fittedItems(adm.player.ship).forEach((e) => { insured += e.item.price; });
    assert.equal(ST.player.insuranceCost(adm), Math.max(200, Math.round(0.05 * insured)), 'premium covers hull and fittings (H3)');
    adm.settings.difficulty = 'easy';
    assert.equal(ST.player.insureBlock(adm), 'insure_easy');
    adm.settings.difficulty = 'normal';
    assert.equal(ST.player.insureBlock(adm), null, 'Normal with an escape pod fitted: the policy pays');
    assert.equal(ST.player.insureBlock(noPod), 'insure_pod', 'Normal without an escape pod');
    const limRes = ST.player.loan(adm, 1e9 | 0);
    assert.equal(limRes.reason, 'limit');
    eq(limRes.params, { limit: { cr: ST.player.loanLimit(adm) } }, 'the limit travels with the refusal (H4)');
    assert.equal(ST.player.charterDock(adm).id, adm.loc.dock, 'charter conditions follow the current dock (H5)');
    const lowAdmin = synth(A, { tech: 3 });
    assert.equal(reason(ST.player.buyGatePass(adm, noOffice)), 'service');
    assert.equal(reason(ST.player.buyGatePass(adm, lowAdmin)), 'tech');
    adm.player.credits = 100;
    assert.equal(reason(ST.player.buyGatePass(adm, A)), 'no_credits');
    adm.player.credits = 1e7;
    eq(ST.player.buyGatePass(adm, A), { ok: true, reason: null, paid: 150000 });
    assert.equal(adm.player.passes.gate, true);
    assert.equal(reason(ST.player.buyGatePass(adm, A)), 'done');
    const cw = at(fresh(), DOCKS.find((d) => d.services.admin && d.tech >= 8));
    const C = ST.world.dock(cw);
    const noOfficeC = synth(C, { services: Object.assign({}, C.services, { admin: false }) });
    assert.equal(reason(ST.player.buyCharter(UNDOCKED(), C)), 'not_docked');
    assert.equal(reason(ST.player.buyCharter(cw, noOfficeC)), 'service');
    assert.equal(reason(ST.player.buyCharter(cw, synth(C, { tech: 3 }))), 'tech');
    const own = ST.economy.core.jurisdiction(cw, C.systemId).owner;
    if (own) {
        cw.player.rep[own] = -5;
        assert.equal(reason(ST.player.buyCharter(cw, C)), 'rep');
        cw.player.rep[own] = 10;
    }
    withStub('law', { status: () => ({ state: 'wanted' }) }, () => assert.equal(reason(ST.player.buyCharter(cw, C)), 'legal'));
    cw.player.debt = 5;
    assert.equal(reason(ST.player.buyCharter(cw, C)), 'debt');
    cw.player.debt = 0;
    cw.player.credits = 1e6;
    assert.equal(reason(ST.player.buyCharter(cw, C)), 'no_credits');
});

function setShip(world, hull) { world.player.ship = ST.ships.create(hull, { fit: 'default', name: 'S' }); }

await check('player-shipyard-a-rules', () => {
    const w = fresh();
    const docks = DOCKS.filter((d) => d.services.shipyard > 0).slice(0, 40);
    assert.ok(docks.length >= 20);
    const tiers = new Set();
    docks.forEach((d) => {
        tiers.add(d.services.shipyard);
        const owner = ST.economy.core.jurisdiction(w, d.systemId).owner;
        const rep = ST.player.rep(w, owner);
        const rows = ST.player.shipyardStock(w, d);
        const want = H.LIST.filter((h) => d.services.shipyard >= h.yardTier && H.saleOk(h.sale, d, owner));
        eq(rows.map((r) => r.id), want.map((h) => h.id), d.id + ' listing');
        rows.forEach((r) => {
            const h = H.get(r.id);
            assert.equal(r.kind, 'hull');
            near(r.price, H.listPrice(r.id) * (1 - 0.001 * Math.max(0, rep)), H.listPrice(r.id) * 0.1 + 1, 'price follows listPrice');
            const reasonWant = h.techMin > d.tech ? 'tech' : rep < h.repMin ? 'rep' : h.rankMin ? 'rank' : r.reason === 'stock' ? 'stock' : null;
            assert.equal(r.reason, reasonWant);
            if (r.reason === 'rank') assert.equal(r.rankNeed.index, h.rankMin.index);
            assert.equal(r.available, r.reason === null);
            if (h.yardTier <= 1 && h.sale === 'any' && h.techMin <= d.tech) assert.equal(r.available, true, 'basic hulls are always present');
        });
        eq(ST.player.shipyardStock(w, d), rows, 'stable for the month');
        const later = jsonClone(w);
        later.day += 60;
        assert.ok(ST.player.shipyardStock(later, d).length === rows.length);
    });
    assert.ok(tiers.size >= 2);
    eq(ST.player.shipyardStock(w, BARE), []);
    const shady = DOCKS.find((d) => d.services.shipyard >= 2 && d.government !== 'anarchy' && d.government !== 'pirate' && !d.services.blackMarket);
    if (shady) assert.ok(!ST.player.shipyardStock(w, shady).some((r) => H.get(r.id).sale === 'shady'));
    const pirateYard = DOCKS.find((d) => (d.government === 'pirate' || d.government === 'anarchy') && d.services.shipyard >= 1);
    if (pirateYard) assert.ok(ST.player.shipyardStock(w, pirateYard).every((r) => H.get(r.id).sale !== 'faction'));
    // outfitter
    const outs = DOCKS.filter((d) => d.services.outfitter > 0).slice(0, 30);
    outs.forEach((d) => {
        const rows = ST.player.outfitterStock(w, d);
        eq(rows.map((r) => r.id), EQ.LIST.filter((i) => i.tier <= d.services.outfitter && !i.unique).map((i) => i.id), 'everything of its tier, and never a trophy');
        rows.forEach((r) => {
            const item = EQ.get(r.id);
            near(r.price, item.price, item.price * 0.08 + 1);
            assert.equal(r.reason, item.techMin > d.tech ? 'tech' : r.reason === 'stock' ? 'stock' : null);
            if (item.tier <= 1 && item.techMin <= d.tech) assert.equal(r.available, true);
        });
    });
    eq(ST.player.outfitterStock(w, BARE), []);
});

await check('player-ship-carryover', () => {
    const w = at(fresh(), SHIPYARD);
    money(w, 1e7);
    const old = ST.ships.create('wasp', { fit: 'empty', name: 'Old' });
    old.fit.primary = ['plasma_cannon', 'railgun'];
    old.fit.secondary = ['seeker_missile'];
    old.fit.utility = ['shield_3', 'cargo_rack'];
    old.ammo = { seeker_missile: 3 };
    ST.ships.clamp(old);
    old.hp = ST.ships.stats(old).hp - 20;
    w.player.ship = old;
    w.player.stats.profit = 1e6; // trade rank 6 opens the argosy
    assert.ok(ST.player.shipyardStock(w, SHIPYARD).find((r) => r.id === 'argosy' && r.available), 'an argosy is for sale');
    const offer = ST.player.shipOffer(w, SHIPYARD, 'argosy');
    assert.equal(offer.ok, true, offer.reason);
    // (a) move into empty slots, (b) upgrade over a cheaper default item of the same kind
    const key = (list) => list.map((x) => x.slot + ':' + x.index + ':' + x.item).sort();
    eq(key(offer.moved), ['primary:0:railgun', 'primary:1:plasma_cannon', 'secondary:0:seeker_missile', 'utility:0:shield_3', 'utility:2:cargo_rack'].sort());
    eq(key(offer.sold), ['primary:0:beam_laser', 'utility:0:shield_2'].sort());
    assert.equal(offer.sold.find((s) => s.item === 'beam_laser').refund, Math.round(0.5 * EQ.get('beam_laser').price));
    assert.equal(offer.sold.find((s) => s.item === 'shield_2').refund, Math.round(0.5 * EQ.get('shield_2').price));
    const hullOnly = ST.ships.create('wasp', { fit: 'empty' });
    hullOnly.hp = old.hp > ST.ships.stats(hullOnly).hp ? ST.ships.stats(hullOnly).hp : old.hp;
    const stripped = ST.util.deepCopy(old);
    SLOTS.forEach((s) => stripped.fit[s].forEach((id, i) => { if (id) ST.ships.fit(stripped, s, i, null); }));
    const expectTradeIn = ST.ships.value(stripped) + Math.round(0.5 * EQ.get('beam_laser').price) + Math.round(0.5 * EQ.get('shield_2').price);
    assert.equal(offer.tradeIn, expectTradeIn);
    assert.equal(offer.net, offer.price - offer.tradeIn);
    const before = jsonClone(w);
    const r = ST.player.buyShip(w, SHIPYARD, 'argosy');
    assert.equal(r.ok, true);
    assert.equal(r.paid, offer.price);
    assert.equal(r.tradeIn, offer.tradeIn);
    eq(r.moved, offer.moved);
    eq(r.sold, offer.sold);
    assert.equal(w.player.credits, before.player.credits - offer.net, 'credits are conserved per the formula');
    const ship = w.player.ship;
    offer.moved.forEach((m) => assert.equal(ship.fit[m.slot][m.index], m.item));
    assert.equal(ship.hull, 'argosy');
    assert.equal(ship.name, 'Old');
    assert.equal(ship.livery, null);
    assert.equal(w.player.insurance, 0);
    assert.equal(ship.hp, ST.ships.stats(ship).hp);
    assert.equal(ship.fuel, ST.ships.stats(ship).fuel);
    assert.equal(ship.ammo.seeker_missile, 3, 'moved ammunition comes along');
    assert.equal(ship.ammo.railgun, undefined);
    SLOTS.forEach((s) => ship.fit[s].forEach((id, i) => {
        const probe = { hull: 'argosy', fit: jsonClone(ship.fit) };
        probe.fit[s][i] = null;
        assert.ok(!id || ST.ships.canFit(probe, s, i, id).ok, 'a legal fit');
    }));
    assert.ok(w.log.some((l) => l.text.key === 'startrader.log.ship_bought'));
    // (c) what finds no slot is sold at 50 %, and a trade-in above the price pays out
    const down = at(fresh(), SHIPYARD);
    down.player.ship = jsonClone(old);
    down.player.ship.hp = ST.ships.stats(down.player.ship).hp;
    money(down, 0);
    const o2 = ST.player.shipOffer(down, SHIPYARD, 'sparrow');
    eq(key(o2.sold), ['primary:0:pulse_laser', 'primary:1:railgun', 'secondary:0:seeker_missile']);
    assert.equal(o2.moved.length, 3, 'plasma cannon over the pulse laser, shield and rack into the free slots');
    assert.ok(o2.net < 0, 'the old ship is worth more than a sparrow');
    assert.equal(o2.ok, true, o2.reason);
    const c0 = down.player.credits;
    const done = ST.player.buyShip(down, SHIPYARD, 'sparrow');
    assert.equal(done.ok, true);
    assert.equal(down.player.credits, c0 - o2.net);
    assert.ok(down.player.credits > 0);
    // a hold that does not fit refuses
    const full = at(fresh(), SHIPYARD);
    money(full, 1e7);
    setShip(full, 'argosy');
    full.player.cargo = { water: { qty: 150, cost: 0, hot: 0 } };
    const tooSmall = ST.player.shipOffer(full, SHIPYARD, 'sparrow');
    assert.equal(tooSmall.cargoOk, false);
    assert.equal(tooSmall.reason, 'no_space');
});

await check('player-overdraft', () => {
    const w = fresh();
    w.player.credits = 100;
    const add = (n, reason, opts) => ST.player.addCredits(w, n, reason, opts);
    assert.equal(add(-60, 'shop'), true);
    assert.equal(w.player.credits, 40);
    assert.equal(add(-500, 'shop'), false);
    assert.equal(add(-500, 'shop', { overdraft: 'debt' }), false, 'only listed reasons may overdraw');
    assert.equal(w.player.credits, 40);
    ST.player.K.OVERDRAFT_REASONS.forEach((reason) => {
        const v = fresh();
        v.player.credits = 100;
        v.player.debt = 0;
        assert.equal(ST.player.addCredits(v, -350, reason, { overdraft: 'debt' }), true, reason);
        assert.equal(v.player.credits, 0);
        assert.equal(v.player.debt, 250);
        assert.equal(ST.player.addCredits(v, -350, reason), false, 'no overdraft without the option');
    });
    const cap = fresh();
    cap.player.credits = 0;
    cap.player.debt = 4999000;
    assert.equal(ST.player.addCredits(cap, -2000, 'fine', { overdraft: 'debt' }), false, 'the debt cap refuses');
    assert.equal(cap.player.debt, 4999000);
    assert.equal(ST.player.addCredits(cap, -1000, 'fine', { overdraft: 'debt' }), true);
    assert.equal(cap.player.debt, 5e6);
    for (let i = 0; i < 40; i++) { ST.player.addCredits(cap, -(i * 977) % 5000, i % 2 ? 'fine' : 'shop', { overdraft: 'debt' }); assert.ok(cap.player.credits >= 0 && cap.player.debt <= 5e6); }
    const rich = fresh();
    rich.player.credits = 2e9 - 5;
    ST.player.addCredits(rich, 100, 'x');
    assert.equal(rich.player.credits, 2e9);
    assert.equal(ST.player.addCredits(rich, 0.4, 'x'), true);
});

await check('player-emergency-fuel', () => {
    const w = at(fresh(), SHIPYARD);
    ST.world.launch(w);
    const stats = ST.ships.stats(w.player.ship);
    w.player.ship.fuel = 1;
    w.player.credits = 0;
    const price = ST.economy.fuelPrice(w, w.flags.lastDock);
    const r = ST.player.emergencyFuel(w, 5);
    assert.equal(r.ok, true);
    assert.equal(r.units, 5);
    assert.equal(r.paid, 3 * price * 5);
    assert.equal(w.player.credits, 0);
    assert.equal(w.player.debt, 3 * price * 5, 'paid through debt');
    assert.equal(w.player.ship.fuel, 6);
    const big = ST.player.emergencyFuel(w, 500);
    assert.equal(big.units, stats.fuel - 6, 'clipped to the tank');
    assert.equal(ST.player.emergencyFuel(w, 5).reason, 'full');
    const stuck = fresh();
    ST.world.launch(stuck);
    stuck.player.ship.fuel = 0;
    stuck.player.credits = 0;
    stuck.player.debt = 5e6;
    assert.equal(ST.player.emergencyFuel(stuck, 5).reason, 'debt');
    assert.equal(stuck.player.ship.fuel, 0);
});

await check('player-ranks-networth', () => {
    const w = fresh();
    const T = ST.player.K.RANKS.trade;
    const C = ST.player.K.RANKS.combat;
    T.forEach((t, i) => {
        w.player.stats.profit = t;
        const r = ST.player.ranks(w).trade;
        assert.equal(r.index, i);
        assert.equal(r.key, 'startrader.rank.trade.' + i);
        assert.equal(r.progress, i === T.length - 1 ? 1 : 0);
        if (i < T.length - 1) { w.player.stats.profit = t + (T[i + 1] - t) / 2 - 0.5; near(ST.player.ranks(w).trade.progress, 0.5, 0.01); assert.equal(ST.player.ranks(w).trade.next, T[i + 1]); }
    });
    w.player.stats.profit = -500;
    assert.equal(ST.player.ranks(w).trade.index, 0);
    C.forEach((t, i) => { w.player.stats.kills = t; assert.equal(ST.player.ranks(w).combat.index, i); });
    w.player.stats.kills = 5000;
    eq({ i: ST.player.ranks(w).combat.index, n: ST.player.ranks(w).combat.next }, { i: 9, n: null });
    w.player.stats.piracy = 3;
    w.player.legal = { 'g27-f0': { fine: 0, bounty: 5500, crimes: 1, last: 0 }, 'g27-f1': { fine: 0, bounty: 2600, crimes: 1, last: 0 } };
    w.player.heat = 12;
    assert.equal(ST.player.ranks(w).notoriety, 12 + 8);
    w.player.heat = 99;
    assert.equal(ST.player.ranks(w).notoriety, 100);
    // a legacy world without heat starts at 4 x piracy
    delete w.player.heat;
    assert.equal(ST.player.ranks(w).notoriety, 12 + 8);
    delete w.player.heat;
    w.player.stats.piracy = 99;
    assert.equal(ST.player.ranks(w).notoriety, 30 + 8, 'legacy start capped at 30, plus the bounty part');
    const n = fresh();
    n.player.credits = 1000;
    n.player.debt = 400;
    n.player.cargo = { water: { qty: 10, cost: 50, hot: 0 }, art: { qty: 3, cost: 0, hot: 0 } };
    assert.equal(ST.player.netWorth(n), 1000 + ST.ships.value(n.player.ship) + Math.floor(10 * 8 * 0.8) + Math.floor(3 * 2400 * 0.8) - 400);
    n.player.stats.profit = 20000;
    const lim = ST.player.loanLimit(n);
    assert.equal(lim, Math.max(0, util.clamp(2000 + Math.floor(0.5 * Math.max(0, ST.player.netWorth(n) + 400)) + 2500 * 2, 2000, 2e6) - 400));
});

await check('player-charter-victory', () => {
    const w = at(fresh(), DOCKS.find((d) => d.services.admin && d.tech >= 8));
    const D = ST.world.dock(w);
    const owner = ST.economy.core.jurisdiction(w, D.systemId).owner;
    if (owner) w.player.rep[owner] = 5;
    w.player.credits = 30000000;
    const r = ST.player.buyCharter(w, D);
    eq(r, { ok: true, reason: null, paid: 25000000 });
    assert.equal(w.player.credits, 5000000);
    assert.equal(w.flags.victory, w.day);
    assert.equal(w.flags.charterDock, D.id);
    assert.ok(w.log.some((l) => l.text.key === 'startrader.log.charter'));
    w.player.credits = 30000000;
    assert.equal(ST.player.buyCharter(w, D).reason, 'done');
    assert.equal(w.player.credits, 30000000, 'a second call costs nothing');
    assert.equal(ST.world.summary(w).victory, w.day);
});

await check('player-rep-spill', () => {
    const w = fresh();
    const st = w.diplo[27];
    const m = st.relations.length;
    assert.ok(m >= 4);
    const set = (a, b, v) => { st.relations[a][b] = v; st.relations[b][a] = v; };
    for (let i = 1; i < m; i++) set(0, i, 0);
    set(0, 1, 70);
    set(0, 2, -80);
    st.wars = [{ a: 0, b: 2, since: 300, exhaustion: 0 }];
    w.player.rep = {};
    assert.equal(ST.player.addRep(w, 'g27-f0', 20), 20);
    assert.equal(w.player.rep['g27-f1'], 5, 'ally +25 %');
    assert.equal(w.player.rep['g27-f2'], -5, 'enemy -25 %');
    assert.equal(w.player.rep['g27-f3'], undefined);
    ST.player.addRep(w, 'g27-f0', -20);
    assert.equal(w.player.rep['g27-f0'], 0);
    assert.equal(w.player.rep['g27-f1'], 0, 'allies follow a loss');
    assert.equal(w.player.rep['g27-f2'], -5, 'a loss spills to allies only');
    w.player.rep = { 'g27-f0': 95 };
    assert.equal(ST.player.addRep(w, 'g27-f0', 40), 100);
    assert.equal(ST.player.addRep(w, 'g27-f0', -500), -100);
    w.player.rep = { 'g27-f1': 99 };
    ST.player.addRep(w, 'g27-f0', 100);
    assert.equal(w.player.rep['g27-f1'], 100, 'spill is clamped');
    w.player.rep = {};
    ST.player.addRep(w, 'g27-c0', 10);
    eq(Object.keys(w.player.rep), ['g27-c0'], 'clans do not spill');
    assert.equal(ST.player.rep(w, null), 0);
    assert.equal(ST.player.rep(w, 'g27-f3'), 0);
    // cargo with marks, hot and spec units
    const c = fresh();
    c.player.ship = ST.ships.create('argosy', { fit: 'default' });
    assert.equal(ST.player.addCargo(c, 'water', 30, 300, false), 30);
    assert.equal(ST.player.addCargo(c, 'water', 10, 0, 4), 10);
    c.player.cargo.water.spec = { 'g27-s3-b0': 12 };
    assert.equal(ST.player.addCargo(c, 'water', 5, 0, 0, { mission: 'm1' }), 5);
    assert.equal(ST.player.cargoQty(c, 'water'), 40);
    const rem = ST.player.removeCargo(c, 'water', 45, { prefer: 'clean' });
    assert.equal(rem.qty, 45);
    assert.equal(c.player.cargo.water, undefined);
    assert.equal(rem.mission.m1, 5);
    const u = fresh();
    u.player.ship = ST.ships.create('argosy', { fit: 'default' });
    ST.player.addCargo(u, 'water', 20, 200, 8);
    assert.equal(ST.player.removeCargo(u, 'water', 6, { prefer: 'hot' }).hot, 6);
    assert.equal(u.player.cargo.water.hot, 2);
    assert.equal(ST.player.removeCargo(u, 'water', 3, { prefer: 'clean' }).hot, 0);
    const big = ST.player.removeCargo(u, 'water', 100, { unmarked: true });
    assert.equal(big.qty, 11);
    assert.equal(u.player.cargo.water, undefined);
    assert.equal(ST.player.addCargo(fresh(), 'nope', 3, 1, 0), 0);
    const sp = fresh();
    assert.equal(ST.player.addCargo(sp, 'water', 99, 1000, 0), 10, 'clipped to the free hold');
    assert.equal(sp.player.cargo.water.cost, 101, 'the cost scales with the clip');
});

// ---- saves -------------------------------------------------------------------------------------

function playedWorld() {
    const w = ST.world.create({ seed: SEED, scenario: 'trader', name: 'Round Trip', difficulty: 'normal' });
    const here = ST.world.dock(w);
    for (let i = 0; i < 6; i++) {
        const row = ST.economy.market(w, here).rows.filter((r) => r.available && r.buy < w.player.credits / 4)[i];
        if (row) ST.economy.trade(w, here, row.id, 2, 'buy');
        ST.economy.haggle(w, here, G.LIST[i].id);
        ST.world.advance(w, 1.5);
    }
    ST.player.loan(w, Math.min(1000, ST.player.loanLimit(w)));
    ST.world.launch(w);
    ST.world.jump(w, null, lanePartner(w));
    const d2 = ST.galaxy.dockables(ST.world.system(w))[0];
    ST.world.land(w, null, d2.id);
    ST.economy.trade(w, d2, G.LIST[0].id, 1, 'buy');
    ST.player.addRep(w, 'g27-f1', 7);
    ST.player.record(w, 'kills', 4);
    ST.player.record(w, 'profit', -250);
    w.player.claims = { 'g27-f1': 1500, any: 300 };
    w.player.legal['g27-f2'] = { fine: 250, bounty: 0, crimes: 2, last: w.day - 3 };
    w.player.marque['g27-f1'] = { vs: 'g27-f2', until: w.day + 20 };
    w.player.ship.livery = { a: '#112233', b: '#445566', glow: '#778899' };
    Object.assign(w.flags, { ['bribe.' + d2.id]: 640, 'forged.g27-f1': 3000, 'forgedDay.g27-f1': w.day - 4, ['rumour.' + d2.id]: '3210:2', 'cantina.rumour': w.day - 1, inFlight: false, debug: true });
    w.course = { g: 27, path: [w.loc.s, lanePartner(w)], toG: null, day: w.day };
    ST.events.pushNews(w, { kind: 'dlg.news', text: util.text('startrader.news.shortage', { dock: 'Port', goods: { commodity: 'water' }, days: { days: 4 }, list: [util.text('startrader.news.boom', {}), 'x'] }) });
    return w;
}

await check('save-roundtrip', () => {
    const w = playedWorld();
    const text = ST.save.export(w, { now: 1234567 });
    const r = ST.save.import(text);
    assert.equal(r.ok, true, r.reason);
    eq(r.world, w);
    assert.equal(ST.save.export(w, { now: 1234567 }), text, 'stable output');
    assert.equal(ST.save.export(r.world, { now: 1234567 }), text, 'stable output after a round trip');
    const file = JSON.parse(text);
    assert.equal(file.format, 'startrader-save');
    assert.equal(file.v, 1);
    assert.equal(file.savedAt, 1234567);
    assert.equal(file.summary.name, 'Round Trip');
    assert.ok(Array.isArray(Object.values(file.world.markets)[0].stock) && Object.values(file.world.markets)[0].stock.length === 36);
    const p = Object.values(file.world.known['27'].prices)[0];
    assert.equal(p.buy.length, 36);
    assert.ok(p.buy.includes(-1) || p.sell.includes(-1));
    assert.equal(ST.save.export(w).includes('"savedAt":null'), true);
    eq(ST.save.import(JSON.stringify(Object.assign({}, file, { v: 1 }))).world, w);
});

function maxedWorld() {
    const w = playedWorld();
    const list = G.LIST;
    DOCKS.slice(0, 130).forEach((d, i) => { w.markets[d.id] = { day: w.day - (i % 50), stock: Object.fromEntries(list.map((c, j) => [c.id, (i * 31 + j * 7) % 900])) }; });
    [27, 3, 5, 9].forEach((g) => {
        const gal = ST.galaxy.galaxy(SEED, g);
        const docks = [];
        gal.systems.forEach((s) => s.bodies.forEach((b) => { if (b.dock) docks.push(b.dock); }));
        w.known[g] = { visited: Array.from({ length: Math.min(110, gal.systems.length) }, (v, i) => i), prices: {} };
        docks.slice(0, 40).forEach((d, i) => { w.known[g].prices[d.id] = { day: w.day - i, buy: Object.fromEntries(list.map((c, j) => [c.id, 100 + i * 13 + j])), sell: Object.fromEntries(list.map((c, j) => [c.id, 90 + i * 11 + j])) }; });
    });
    for (let i = 0; i < 60; i++) ST.events.pushNews(w, { kind: 'dlg.news', text: util.text('startrader.news.shortage', { dock: 'Dock ' + i, system: 'System ' + i, goods: { commodity: 'water' }, days: { days: i } }) });
    for (let i = 0; i < 130; i++) ST.player.log(w, util.text('startrader.log.docked', { dock: 'A rather long station name number ' + i }));
    DOCKS.slice(0, 80).forEach((d) => { w.merchants[d.id] = { mood: 0.5, day: w.day, haggled: Object.fromEntries(list.map((c) => [c.id, 1])) }; });
    for (let i = 0; i < 300; i++) w.flags['cantina.' + i] = w.day - i;
    return w;
}

await check('save-size', () => {
    const typical = ST.save.export(playedWorld());
    assert.ok(typical.length <= 150000, 'typical ' + typical.length);
    const big = maxedWorld();
    const text = ST.save.export(big);
    assert.ok(text.length <= 400000, 'maxed ' + text.length);
    const r = ST.save.import(text);
    assert.equal(r.ok, true);
    assert.ok(r.world.log.length <= 120 && r.world.news.length <= 60);
    assert.ok(Object.keys(r.world.markets).length <= 120);
    assert.ok(Object.keys(r.world.flags).length <= 256);
});

function inRange(w) {
    const p = w.player;
    const int = (v, lo, hi, n) => assert.ok(Number.isInteger(v) && v >= lo && v <= hi, n + '=' + v);
    assert.ok(typeof w.seed === 'string' && w.seed.length >= 1 && w.seed.length <= 64);
    assert.ok(Number.isFinite(w.day) && w.day >= 0 && w.day <= 1e7);
    int(w.loc.g, 0, 63, 'g');
    assert.ok(w.loc.s < ST.galaxy.galaxy(w.seed, w.loc.g).systems.length);
    assert.ok(w.loc.dock === null ? !!w.flags.launchFrom : ST.galaxy.dock(w.seed, w.loc.dock).systemId === 'g' + w.loc.g + '-s' + w.loc.s);
    assert.ok(p.name.length >= 1 && p.name.length <= 24);
    int(p.credits, 0, 2e9, 'credits');
    int(p.debt, 0, 5e6, 'debt');
    assert.ok(p.insurance >= 0 && p.insurance <= 1e7);
    const st = ST.ships.stats(p.ship);
    assert.ok(p.ship.hp >= 1 && p.ship.hp <= st.hp && p.ship.fuel >= 0 && p.ship.fuel <= st.fuel);
    Object.keys(p.ship.ammo).forEach((id) => int(p.ship.ammo[id], 0, st.ammoCap[id], 'ammo'));
    let used = 0;
    Object.keys(p.cargo).forEach((cid) => {
        const e = p.cargo[cid];
        assert.ok(G.get(cid));
        int(e.qty, 1, 9999, 'qty');
        int(e.cost, 0, 1e9, 'cost');
        int(e.hot, 0, e.qty, 'hot');
        used += e.qty;
        if (e.spec) assert.ok(Object.values(e.spec).reduce((a, b) => a + b, 0) <= e.qty);
    });
    assert.ok(used <= st.cargo);
    Object.keys(p.rep).forEach((k) => { assert.match(k, /^g\d{1,2}-[fc]\d{1,2}$/); assert.ok(p.rep[k] >= -100 && p.rep[k] <= 100); });
    Object.keys(p.legal).forEach((k) => { int(p.legal[k].fine, 0, 1e7, 'fine'); int(p.legal[k].bounty, 0, 1e7, 'bounty'); int(p.legal[k].crimes, 0, 9999, 'crimes'); assert.ok(p.legal[k].last >= 0 && p.legal[k].last <= w.day); });
    Object.keys(p.claims).forEach((k) => int(p.claims[k], 0, 1e7, 'claim'));
    Object.keys(p.stats).forEach((k) => assert.ok(Number.isInteger(p.stats[k]) && Math.abs(p.stats[k]) <= 1e12));
    assert.ok(Object.keys(w.diplo).length <= 8);
    assert.ok(Object.keys(w.markets).length <= 120 && Object.keys(w.merchants).length <= 80 && Object.keys(w.known).length <= 64);
    Object.values(w.markets).forEach((m) => Object.values(m.stock).forEach((v) => assert.ok(v >= 0 && v <= 100000)));
    Object.values(w.merchants).forEach((m) => assert.ok(m.mood >= -1 && m.mood <= 1));
    Object.values(w.known).forEach((k) => { assert.ok(k.visited.length <= 110 && new Set(k.visited).size === k.visited.length); assert.ok(Object.keys(k.prices).length <= 40); });
    assert.ok(w.events.length <= 64 && w.news.length <= 60 && w.log.length <= 120 && Object.keys(w.flags).length <= 256);
    assert.ok(['easy', 'normal', 'hard'].includes(w.settings.difficulty));
    assertJsonSafe(w, 'world');
}

await check('save-clamp-fuzz', () => {
    const w = playedWorld();
    const file = JSON.parse(ST.save.export(w));
    const rng = ST.rng.stream('fuzz');
    const junk = [null, -1, 1e15, -1e15, 'x'.repeat(300), [], {}, [1, 2, 3], true, 0.5, NaN === 1 ? 0 : 7, '#zzzzzz', { a: { b: { c: {} } } }, 'g1-f1', -0.0001, 2 ** 40];
    const paths = [];
    const walk = (v, path, depth) => {
        if (depth > 6 || !v || typeof v !== 'object') return;
        Object.keys(v).slice(0, 12).forEach((k) => { paths.push(path.concat(k)); walk(v[k], path.concat(k), depth + 1); });
    };
    walk(file.world, [], 0);
    let ok = 0;
    for (let i = 0; i < 500; i++) {
        const copy = jsonClone(file);
        const n = 1 + rng.int(4);
        for (let j = 0; j < n; j++) {
            const path = rng.pick(paths);
            let node = copy.world;
            for (let k = 0; k < path.length - 1 && node && typeof node === 'object'; k++) node = node[path[k]];
            if (!node || typeof node !== 'object') continue;
            if (rng.chance(0.15)) delete node[path[path.length - 1]];
            else node[path[path.length - 1]] = jsonClone(rng.pick(junk));
        }
        let res;
        assert.doesNotThrow(() => { res = ST.save.import(JSON.stringify(copy)); }, 'mutation ' + i);
        assert.ok(['invalid', null].includes(res.reason));
        if (res.ok) { inRange(res.world); ok++; }
    }
    assert.ok(ok > 300, 'most mutated saves still load: ' + ok);
    ST.save.clamp(jsonClone(file.world), []);
});

await check('save-textref-params', () => {
    const w = fresh();
    const text = (key, params) => ({ day: w.day, text: { key, params } });
    w.log = [
        text('startrader.log.docked', { a: 'x', n: 3, b: true, list: [1, 'y', { commodity: 'water' }], c: { commodity: 'water' }, d: { cr: 1200 }, e: { list: ['a', { day: 3 }] },
            f: { key: 'startrader.goods.water.name', params: {} } }),
        text('startrader.log.docked', { bad: { cr: 1, day: 2 }, worse: { nonsense: 3 }, str: 'z'.repeat(200), many: Array.from({ length: 12 }, (v, i) => i), deep: { key: 'startrader.a.b', params: { x: { key: 'startrader.a.c', params: { y: { key: 'startrader.a.d', params: {} } } } } } }),
        text('NOT.a.key', {}),
        text('startrader.log.docked', Object.fromEntries(Array.from({ length: 12 }, (v, i) => ['p' + i, i])))
    ];
    const r = ST.save.import(ST.save.export(w));
    assert.equal(r.ok, true);
    const log = r.world.log;
    assert.equal(log.length, 3, 'a bad key drops the entry');
    const p = log[0].text.params;
    eq(Object.keys(p).sort(), ['a', 'b', 'c', 'd', 'e', 'f', 'list', 'n']);
    eq(p.list, [1, 'y', { commodity: 'water' }]);
    eq(p.e, { list: ['a', { day: 3 }] });
    eq(p.c, { commodity: 'water' });
    assert.equal(p.f.key, 'startrader.goods.water.name');
    const q = log[1].text.params;
    assert.ok(!('bad' in q) && !('worse' in q), 'typed params need exactly one known key');
    assert.equal(q.str.length, 80);
    assert.equal(q.many.length, 8);
    assert.ok(q.deep.params.x.params.y === undefined || Object.keys(q.deep.params.x.params).length === 0 || !('y' in q.deep.params.x.params), 'nesting deeper than 2 is dropped');
    assert.equal(Object.keys(log[2].text.params).length, 8);
    assert.ok(r.warnings.length >= 1 && r.warnings.every((x) => typeof x === 'string'));
    assert.equal(new Set(r.warnings).size, r.warnings.length, 'one warning per section');
});

await check('save-flags-overflow', () => {
    const w = fresh();
    for (let i = 0; i < 30; i++) w.flags['plain' + i] = i;
    for (let i = 0; i < 400; i++) w.flags['bribe.' + i] = 1000 + i;
    w.flags['rumour.x'] = '3200:1';
    w.flags['cantina.flag'] = true;
    const r = ST.save.import(JSON.stringify({ format: 'startrader-save', v: 1, savedAt: null, summary: {}, world: ST.save.export(w) && JSON.parse(ST.save.export(w)).world }));
    assert.equal(r.ok, true);
    const keys = Object.keys(r.world.flags);
    assert.equal(keys.length, 256);
    ['newsSeq', 'lastDock', 'startDay'].forEach((k) => assert.ok(keys.includes(k)));
    for (let i = 0; i < 30; i++) assert.ok(keys.includes('plain' + i), 'undotted keys are always kept');
    assert.ok(keys.includes('bribe.399') && !keys.includes('bribe.0'), 'the newest day stamps are kept');
    assert.ok(!keys.includes('rumour.x') && !keys.includes('cantina.flag'), 'strings and booleans go first');
    const bad = fresh();
    bad.flags['has space'] = 1;
    bad.flags.nan = 'x'.repeat(65);
    bad.flags.ok = 'fine';
    const rr = ST.save.import(ST.save.export(bad));
    assert.ok(!('has space' in rr.world.flags) && !('nan' in rr.world.flags) && rr.world.flags.ok === 'fine');
});

await check('save-reject', () => {
    assert.equal(ST.save.import('x'.repeat(1000001)).reason, 'too_big');
    assert.equal(ST.save.import('{nope').reason, 'json');
    assert.equal(ST.save.import('[]').reason, 'format');
    assert.equal(ST.save.import('{"format":"other"}').reason, 'format');
    assert.equal(ST.save.import(null).reason, 'format');
    const file = JSON.parse(ST.save.export(fresh()));
    assert.equal(ST.save.import(JSON.stringify(Object.assign({}, file, { v: 0 }))).reason, 'version');
    assert.equal(ST.save.import(JSON.stringify(Object.assign({}, file, { v: 2 }))).reason, 'version');
    assert.equal(ST.save.import(JSON.stringify(Object.assign({}, file, { world: { seed: 'x' } }))).reason, 'invalid');
    const noHull = jsonClone(file);
    noHull.world.player.ship.hull = 'nope';
    assert.equal(ST.save.import(JSON.stringify(noHull)).reason, 'invalid');
    const store = fakeStorage();
    const key = 'aurago.desktop.startrader.save.1.v1';
    store.set(key, '{broken');
    eq(ST.save.read(store, '1'), { ok: false, reason: 'json', world: null });
    assert.equal(store.get(key + '.bak'), '{broken');
    store.set(key, '{"format":"x"}');
    assert.equal(ST.save.read(store, '1').reason, 'format');
    assert.equal(store.get(key + '.bak'), '{broken', 'the backup is written only once');
    assert.equal(ST.save.read(store, '2').reason, 'empty');
    assert.equal(ST.save.read(store, 'zz').reason, 'slot');
});

await check('save-slots-ironman', () => {
    const w = fresh();
    const store = fakeStorage();
    assert.ok(ST.save.slots(store).every((s, i) => s.exists === false && s.slot === ['auto', '1', '2', '3'][i]));
    const wr = ST.save.write(store, '1', w, { now: 99 });
    assert.equal(wr.ok, true);
    assert.ok(wr.bytes > 1000);
    assert.equal(ST.save.write(store, 'x', w).reason, 'slot');
    const hard = fresh();
    hard.settings.difficulty = 'hard';
    assert.equal(ST.save.write(store, '2', hard).reason, 'ironman');
    assert.equal(ST.save.write(store, 'auto', hard).ok, true);
    const flying = fresh();
    flying.loc.dock = null;
    assert.equal(ST.save.write(store, '3', flying).reason, 'in_flight');
    flying.flags.launchFrom = 'x';
    assert.equal(ST.save.write(store, '3', flying).reason, 'in_flight', 'whenever the player is not docked');
    let list = ST.save.slots(store);
    assert.equal(list[1].exists, true);
    assert.equal(list[1].name, 'Tester');
    assert.equal(list[1].savedAt, 99);
    assert.equal(list[1].bytes, wr.bytes);
    assert.equal(list[2].exists, false);
    // a lost or damaged index is rebuilt from the saves
    store.remove('aurago.desktop.startrader.saves.v1');
    list = ST.save.slots(store);
    assert.equal(list[0].exists && list[1].exists, true);
    assert.equal(list[1].credits, w.player.credits);
    store.set('aurago.desktop.startrader.saves.v1', '{garbage');
    assert.equal(ST.save.slots(store)[1].exists, true);
    assert.equal(JSON.parse(store.get('aurago.desktop.startrader.saves.v1')).v, 1, 'the rebuilt index is stored');
    // read returns the world, remove clears the slot
    const rd = ST.save.read(store, '1');
    assert.equal(rd.ok, true);
    eq(rd.world, w);
    assert.equal(ST.save.remove(store, '1'), true);
    assert.equal(ST.save.read(store, '1').reason, 'empty');
    assert.equal(ST.save.slots(store)[1].exists, false);
    assert.equal(ST.save.remove(store, 'nope'), false);
    // a full or refusing storage reports quota
    const tiny = fakeStorage({}, { quotaBytes: 500 });
    assert.equal(ST.save.write(tiny, '1', w).reason, 'quota');
    const refusing = { get: () => null, set: () => false, remove: () => {} };
    assert.equal(ST.save.write(refusing, '1', w).reason, 'quota');
    assert.equal(tiny.get('aurago.desktop.startrader.save.1.v1'), null);
});

await check('world-mission-msgs', () => {
    const answer = { changed: [{ id: 'm1' }], msgs: [{ key: 'startrader.log.docked', params: {} }] };
    const none = { changed: [], msgs: [] };
    const seen = [];
    withStub('missions', { onEvent: (world, ev) => { seen.push(ev.type); return ev.type === 'death' || ev.type === 'docked' || ev.type === 'arrived' ? answer : none; }, tick: () => {} }, () => {
        const w = UNDOCKED();
        const to = lanePartner(w);
        const j = ST.world.jump(w, null, to);
        assert.equal(j.ok, true);
        eq(j.msgs, answer.msgs, 'jump returns the arrival messages');
        assert.equal(j.changed, true);
        const e = ST.world.enter(w);
        eq(e.msgs, answer.msgs);
        assert.equal(e.changed, true);
        const home = w.flags.lastDock;
        w.loc.s = ST.galaxy.parseId(home).s;
        const l = ST.world.land(w, null, home);
        assert.equal(l.ok, true);
        eq(l.msgs, answer.msgs, 'land returns the docking messages');
        assert.equal(l.changed, true);
        const refused = ST.world.land(w, null, home);
        assert.equal(refused.msgs, undefined, 'a refusal carries no messages');
        const d = ST.world.death(UNDOCKED(), null);
        eq(d.msgs, answer.msgs, 'death returns the messages');
        assert.equal(d.changed, true);
    });
    withStub('missions', { onEvent: () => none, tick: () => {} }, () => {
        const r = ST.world.enter(UNDOCKED());
        eq(r.msgs, []);
        assert.equal(r.changed, false);
    });
    withStub('missions', { onEvent: () => undefined, tick: () => {} }, () => {
        const r = ST.world.enter(UNDOCKED());
        eq(r.msgs, [], 'a module that answers nothing gives the empty answer');
        assert.equal(r.changed, false);
    });
    const bare = ST.missions;
    delete ST.missions;
    try { eq(ST.world.enter(UNDOCKED()).msgs, []); } finally { if (bare) ST.missions = bare; }
    assert.ok(seen.length >= 4);
});

await check('world-prototype-names', () => {
    ['__proto__', 'constructor', 'prototype', 'toString', 'hasOwnProperty'].forEach((name) => {
        const w = ST.world.create({ seed: SEED, scenario: name, name: 'P' });
        assert.equal(w.player.scenario, 'trader', 'scenario ' + name + ' falls back to trader');
        assert.equal(ST.player.isScenario(name), false);
        const f = fresh();
        f.player.scenario = name;
        const r = ST.save.import(ST.save.export(f));
        assert.equal(r.ok, true);
        assert.equal(r.world.player.scenario, 'trader');
    });
    assert.equal(ST.player.isScenario('pirate'), true);
    // text references: parameter names that hit the prototype are dropped
    const w = fresh();
    w.log = [{ day: w.day, text: { key: 'startrader.log.docked', params: { ok: 1 } } }];
    const file = JSON.parse(ST.save.export(w));
    const hostile = '{"__proto__":{"polluted":1},"constructor":2,"prototype":3,"ok":4}';
    file.world.log[0].text.params = JSON.parse(hostile);
    const r = ST.save.import(JSON.stringify(file));
    assert.equal(r.ok, true);
    const p = r.world.log[0].text.params;
    eq(Object.keys(p), ['ok']);
    assert.equal(p.polluted, undefined, "the parameter object was not re-parented");
    assert.equal({}.polluted, undefined);
});

await check('world-player-name-clean', () => {
    const dirty = 'A\u0000B\u001FC\u007FD\u009FE\u200EF\u200FG\u202AH\u202EI\u2066J\u2069K';
    assert.equal(ST.player.cleanName(dirty), 'A B C D E F G H I J K');
    assert.equal(ST.player.cleanName('\u202Eevil\u202C'), 'evil');
    assert.equal(ST.player.cleanName('  Zed   Ra  '), 'Zed Ra');
    assert.equal(ST.player.cleanName('x'.repeat(80)).length, 24);
    assert.equal(ST.player.cleanName(null), '');
    assert.equal(ST.player.cleanName(42), '42');
    const w = ST.world.create({ seed: SEED, scenario: 'trader', name: '\u202Ekcah\u0007\u2066' });
    assert.equal(w.player.name, 'kcah');
    assert.equal(ST.world.create({ seed: SEED, scenario: 'trader', name: '\u0000\u200E' }).player.name, 'Captain');
    const f = fresh();
    f.player.name = 'Ev\u0000il\u202E Name\u2067';
    const r = ST.save.import(ST.save.export(f));
    assert.equal(r.world.player.name, 'Ev il Name');
    f.player.name = 'y'.repeat(200);
    assert.equal(ST.save.import(ST.save.export(f)).world.player.name.length, 24);
    f.player.name = 12;
    assert.equal(ST.save.import(ST.save.export(f)).world.player.name, '12');
});

await check('save-slot-size-limits', () => {
    const w = fresh();
    const store = fakeStorage();
    assert.equal(ST.save.write(store, '1', w).ok, true);
    const idxKey = 'aurago.desktop.startrader.saves.v1';
    const good = store.get(idxKey);
    assert.ok(good.length < 10000);
    // a huge slot text is not parsed for its summary: the slot reads as broken and the import limit still applies
    const big = 'x'.repeat(ST.save.K.MAX_IMPORT + 1);
    store.set('aurago.desktop.startrader.save.2.v1', big);
    let parsed = 0;
    const parse = JSON.parse;
    JSON.parse = function (t, r) { if (typeof t === 'string' && t.length > ST.save.K.MAX_IMPORT) parsed++; return parse.call(JSON, t, r); };
    try {
        const slots = ST.save.slots(store);
        assert.equal(slots.find((s) => s.slot === '2').exists, true, 'a huge slot is broken, not empty');
        assert.equal(slots.find((s) => s.slot === '2').broken, true);
        store.set(idxKey, big);
        const again = ST.save.slots(store);
        assert.equal(again.find((s) => s.slot === '1').exists, true, 'a huge index is ignored and rebuilt');
    } finally { JSON.parse = parse; }
    assert.equal(parsed, 0, 'no stored string above the import limit reaches JSON.parse');
});

// ---- final review fixes (core) --------------------------------------------------------------------

await check('review-tradein-damage-fraction', () => {
    // C3: a damaged ship keeps its damage fraction when a hull-point multiplier is moved to the new ship
    const w = at(fresh(), SHIPYARD);
    money(w, 1e8);
    const tradeIn = (frac) => {
        const old = ST.ships.create('bastion', { fit: 'default', name: 'Old' });
        old.hp = Math.round(frac * ST.ships.stats(old).hp);
        w.player.ship = old;
        return ST.player.shipOffer(w, SHIPYARD, 'argosy');
    };
    const full = tradeIn(1);
    assert.ok(full.moved.some((m) => EQ.get(m.item).stats && EQ.get(m.item).stats.hpMul), 'a hull-point item moves along');
    const worn = tradeIn(0.3);
    const expect = Math.round(H.get('bastion').price * 0.6 * 0.5 * 0.7);
    near(full.tradeIn - worn.tradeIn, expect, 3, 'the damage costs 70 percent of the hull half of the value');
});

await check('review-insurance-survives-save', () => {
    // C6: stacked insurance is not cut back on load
    const adm = at(fresh(), DOCKS.find((d) => d.services.admin && d.tech >= 6));
    const A = ST.world.dock(adm);
    adm.day = 3300;
    adm.player.credits = 1e6;
    ST.ships.fit(adm.player.ship, 'utility', 0, 'escape_pod');
    ST.player.insure(adm, A);
    adm.player.insurance += 30; // an older save may still hold a stacked policy
    assert.equal(adm.player.insurance, 3360);
    adm.day = 3310;
    const back = ST.save.import(ST.save.export(adm, { now: 1 })).world;
    assert.equal(back.player.insurance, 3360);
});

await check('review-known-all-galaxies', () => {
    // C7: every galaxy of the universe keeps its exploration through a load
    const w = fresh();
    for (let g = 0; g < 64; g++) w.known[g] = { visited: [0, 1, 2], prices: {} };
    w.known[27].visited = [0, 1, 2, 3];
    const back = ST.save.import(ST.save.export(w, { now: 1 })).world;
    assert.equal(Object.keys(back.known).length, 64);
    eq(back.known[40].visited, [0, 1, 2]);
    eq(back.known[27].visited, [0, 1, 2, 3]);
    const hi = fresh();
    hi.known[63] = { visited: [0, 1, 2], prices: {} };
    const gate = ST.galaxy.galaxy(SEED, 63);
    assert.ok(gate.systems.length > 2);
    eq(ST.save.clamp(jsonClone(hi)).known[63].visited, [0, 1, 2]);
});

await check('review-save-broken-slot', () => {
    // M12: a slot with unreadable text is reported as broken, never as empty
    const store = fakeStorage();
    const key = 'aurago.desktop.startrader.save.1.v1';
    store.set(key, '{broken');
    const row = ST.save.slots(store).find((s) => s.slot === '1');
    assert.equal(row.exists, true);
    assert.equal(row.broken, true);
    assert.equal(row.savedAt, null);
    assert.equal(row.bytes, '{broken'.length);
    for (const k of ['name', 'hull', 'credits', 'day']) assert.equal(k in row, false, 'a broken slot has no ' + k);
    assert.equal(ST.save.slots(store).find((s) => s.slot === '2').exists, false);
    assert.equal(ST.save.write(store, '1', at(fresh(), SHIPYARD)).ok, true);
    const ok = ST.save.slots(store).find((s) => s.slot === '1');
    assert.equal(ok.exists, true);
    assert.equal(ok.broken, undefined, 'a rewritten slot is no longer broken');
});

await check('review-death-evicts-diplo', () => {
    // M11: moving to the last dock keeps at most 8 galaxy states
    const w = fresh();
    w.settings.difficulty = 'easy';
    [1, 2, 3, 4, 5, 6, 7].forEach((g) => ST.world.diplo(w, g));
    assert.equal(Object.keys(w.diplo).length, 8);
    const g2 = ST.galaxy.galaxy(SEED, 40);
    let target = null;
    g2.systems.forEach((s) => s.bodies.forEach((b) => { if (!target && b.dock) target = b.dock; }));
    w.flags.lastDock = target.id;
    ST.world.death(w, null);
    assert.ok(Object.keys(w.diplo).length <= 8, 'diplo cache ' + Object.keys(w.diplo).length);
    assert.ok(w.diplo[40], 'the arrival galaxy is kept');
});

await check('review-clamp-flags-and-names', () => {
    // M13: short-lived flag families go first on load, a story flag stays
    const w = fresh();
    for (let i = 0; i < 300; i++) w.flags['rumour.g27-s' + i + '-b0'] = '3200:1';
    for (let i = 0; i < 100; i++) w.flags['stsim.pk.g27-s' + i] = 320000 + 1;
    w.flags['story.keep'] = 'ok';
    w.flags['diploSeen.5'] = 3100;
    w.flags.mainFlag = true;
    const back = ST.save.clamp(jsonClone(w));
    assert.ok(Object.keys(back.flags).length <= 256);
    assert.equal(back.flags['story.keep'], 'ok');
    assert.equal(back.flags['diploSeen.5'], 3100);
    assert.equal(back.flags.mainFlag, true);
    // M14: a ship name gets the same filter as the player name
    const n = fresh();
    n.player.ship.name = 'Bad\x07\u202ename  x';
    assert.equal(ST.save.clamp(jsonClone(n)).player.ship.name, ST.player.cleanName('Bad\x07\u202ename  x').slice(0, 24));
    assert.ok(!/[\x00-\x1f\u202a-\u202e]/.test(ST.save.clamp(jsonClone(n)).player.ship.name));
});

await check('player-quotes-match-purchases', () => {
    let compared = 0, ammoSeen = 0, refundSeen = 0, unsupported = 0;
    for (const hull of ['mule', 'corsair', 'sparrow']) {
        for (const item of EQ.LIST) {
            const base0 = at(fresh(), SHIPYARD);
            setShip(base0, hull);
            const slots = base0.player.ship.fit[item.slot] || [];
            for (let i = 0; i < slots.length; i++) {
                for (const occupied of [false, true]) {
                    const a = jsonClone(base0);
                    money(a, 1e7);
                    if (!occupied) a.player.ship.fit[item.slot][i] = null;
                    for (const cr of [1e7, 0]) {
                        const w = jsonClone(a);
                        w.player.credits = cr === 0 ? 1 : cr;
                        const q = ST.player.quoteItem(w, item.slot, i, item.id);
                        assert.ok(q.total >= 0, 'total is never negative');
                        const before = w.player.credits;
                        const r = ST.player.buyItem(w, SHIPYARD.id, item.slot, i, item.id);
                        assert.equal(r.ok, q.ok, hull + ' ' + item.id + ' ok');
                        if (!q.ok) { assert.equal(r.reason, q.reason); assert.equal(w.player.credits, before); continue; }
                        compared++;
                        if (q.ammoCost > 0) ammoSeen++;
                        if (q.refund > 0) refundSeen++;
                        assert.equal(before - w.player.credits, q.total, hull + ' ' + item.id + ' pays the quoted total');
                        assert.equal(q.total, q.price + q.ammoCost - q.refund);
                    }
                    // removal
                    const w2 = jsonClone(a);
                    const rq = ST.player.quoteRemove(w2, item.slot, i);
                    const c0 = w2.player.credits;
                    const rs = ST.player.sellItem(w2, SHIPYARD.id, item.slot, i);
                    assert.equal(rs.ok, rq.ok);
                    if (rq.ok) { assert.equal(w2.player.credits - c0, rq.refund); unsupported++; } else assert.equal(rs.reason, rq.reason);
                }
            }
        }
    }
    assert.ok(compared > 20 && ammoSeen > 0 && refundSeen > 0 && unsupported > 20, 'the sweep covers ammunition, refunds and removals');
    const w = at(fresh(), SHIPYARD);
    w.loc.dock = null;
    assert.equal(ST.player.quoteItem(w, 'utility', 0, 'shield_1').reason, 'not_docked');
    assert.equal(ST.player.quoteRemove(w, 'utility', 0).reason, 'not_docked');
});

// ---- a planned course after the hull changed (course.js is optional for the core: decision H6) -------------

function longHopWorld(S) {
    const rangeOf = (id) => S.ships.stats(S.ships.create(id, { fit: 'default' })).range;
    const w = at(fresh(), SHIPYARD);
    money(w, 1e7);
    const yard = S.player.shipyardStock(w, SHIPYARD).filter((r) => r.available);
    const small = yard.slice().sort((x, y) => rangeOf(x.id) - rangeOf(y.id))[0];
    const big = H.LIST.slice().sort((x, y) => rangeOf(y.id) - rangeOf(x.id))[0];
    assert.ok(rangeOf(big.id) > rangeOf(small.id), 'a long-range and a short-range hull exist');
    w.player.ship = S.ships.create(big.id, { fit: 'default', name: 'Far' });
    const gal = S.galaxy.galaxy(SEED, w.loc.g);
    const shortStats = S.ships.stats(S.ships.create(small.id, { fit: 'default' }));
    const longStats = S.ships.stats(w.player.ship);
    const target = gal.systems.map((s, index) => index).find((index) => index !== w.loc.s && S.routes.check(gal, w.loc.s, index, shortStats).reason === 'range'
        && S.routes.check(gal, w.loc.s, index, longStats).reason !== 'range');
    assert.ok(target !== undefined, 'a hop only the long-range hull can fly');
    w.course = { g: w.loc.g, path: [w.loc.s, target], toG: null, day: w.day };
    return { w, small, gal };
}

await check('course-after-buy-ship-without-course-module', () => {
    assert.equal(typeof ST.course.step, 'function', 'course.js is part of the core load');
    const { w, small } = longHopWorld(ST);
    const keep = ST.course;
    delete ST.course;
    try {
    const kept = jsonClone(w.course);
    const r = ST.player.buyShip(w, SHIPYARD, small.id);
    assert.equal(r.ok, true, r.reason);
    eq(w.course, kept, 'without course.js the course is left as it is');
    const pod = jsonClone(w);
    pod.settings.difficulty = 'normal';
    ST.ships.fit(pod.player.ship, 'utility', 0, 'escape_pod');
    ST.world.launch(pod);
    assert.equal(ST.world.death(pod, null).outcome, 'pod');
    eq(pod.course, kept);
    } finally { ST.course = keep; }
});

await check('course-after-buy-ship-with-course-module', () => {
    const S = ST;
    const flyable = (world) => {
        const c = world.course;
        if (!c) return true;
        const gal = S.galaxy.galaxy(SEED, c.g);
        const stats = S.ships.stats(world.player.ship);
        for (let i = 0; i + 1 < c.path.length; i++) if (S.routes.check(gal, c.path[i], c.path[i + 1], stats).reason === 'range') return false;
        return true;
    };
    const a = longHopWorld(S);
    assert.equal(flyable(a.w), true, 'the long-range hull can fly the course');
    const r = S.player.buyShip(a.w, SHIPYARD, a.small.id);
    assert.equal(r.ok, true, r.reason);
    assert.equal(flyable(a.w), true, 'a course the new hull cannot fly is planned anew or dropped');
    assert.ok(!a.w.course || a.w.course.path.length > 2 || a.w.course.path[1] !== a.w.course.path[a.w.course.path.length - 1], 'not the old hop');
    // the escape pod brings the short-range sparrow back
    const b = longHopWorld(S);
    b.w.settings.difficulty = 'normal';
    b.w.player.insurance = 0;
    S.ships.fit(b.w.player.ship, 'utility', 0, 'escape_pod');
    S.world.launch(b.w);
    assert.equal(S.world.death(b.w, null).outcome, 'pod');
    assert.equal(b.w.player.ship.hull, 'sparrow');
    assert.equal(flyable(b.w), true, 'after the pod the course fits the sparrow');
});

// ---- variable loans ----------------------------------------------------------------------------

await check('loan-interest-uses-variable-rate', () => {
    const w = jsonClone(base);
    ST.world.diplo(w, 27).wars = [];
    w.player.debt = 100000;
    w.player.debtLender = 'g27-f0';
    w.player.credits = 0;
    const rate = ST.player.loanRate(w);
    const day = Math.floor(w.day);
    const res = ST.world.advance(w, 1);
    assert.equal(res.wholeDays, 1);
    assert.equal(Math.floor(w.day), day + 1);
    assert.equal(w.player.debt, 100000 + Math.floor(100000 * rate / 100 + 1e-9), 'one day at the quoted rate, whole credits only');
    assert.notEqual(rate, 0.4, 'not the old fixed rate');
    assert.equal(ST.player.K.INTEREST, undefined, 'the dead constant is gone (H4)');
    // a thousand credits over 100 days grow by the compounded amount, within one credit (the carry keeps the fractions)
    const v = jsonClone(base);
    ST.world.diplo(v, 27).wars = [];
    v.player.debt = 1000;
    v.player.debtLender = 'g27-f0';
    v.player.credits = 1e9;
    v.player.heat = 0;
    const r = ST.player.loanRate(v) / 100;
    let want = 1000;
    for (let i = 0; i < 100; i++) { ST.world.advance(v, 1); }
    want = 1000 * Math.pow(1 + r, 100);
    assert.ok(Math.abs(v.player.debt - want) <= 1.5, 'compounded: ' + v.player.debt + ' vs ' + want);
    // a small debt at a low rate does not gain a credit every day
    const s = jsonClone(base);
    ST.world.diplo(s, 27).wars = [];
    s.player.debt = 100;
    s.player.debtLender = 'g27-f0';
    s.player.rep['g27-f0'] = 100;
    s.player.stats.profit = 1e12;
    s.player.credits = 1e6;
    const low = ST.player.loanRate(s);
    assert.ok(low < 0.2, 'a low rate: ' + low);
    ST.world.advance(s, 1);
    assert.equal(s.player.debt, 100, 'a fraction of a credit is not charged');
    for (let i = 0; i < 99; i++) ST.world.advance(s, 1);
    assert.ok(s.player.debt <= 100 + Math.ceil(100 * (low / 100) * 100) + 1 && s.player.debt >= 100, 'about ' + (low) + ' % a day: ' + s.player.debt);
    assert.ok(s.player.debt < 100 + 100, 'not one credit a day');
    // no debt: no interest, no carry
    const z = jsonClone(base);
    z.flags.interestCarry = 0.5;
    ST.world.advance(z, 5);
    assert.equal(z.player.debt, 0);
    assert.ok(!z.flags.interestCarry);
    // the carry survives a save
    const c = jsonClone(base);
    c.flags.interestCarry = 0.25;
    assert.equal(ST.save.clamp(jsonClone(c)).flags.interestCarry, 0.25);
});

await check('save-clamp-num-digits-param', () => {
    const w = jsonClone(base);
    const num = { num: 3.25, digits: 2 };
    w.log = [{ day: 1, text: { key: 'startrader.log.refinanced', params: { rate: num } } }];
    const warn = [];
    const back = ST.save.clamp(jsonClone(w), warn);
    eq(back.log[0].text.params.rate, num, 'num/digits param survives');
    eq(warn, [], 'no damage note');
    const again = ST.save.clamp(jsonClone(back), []);
    eq(again.log, back.log, 'stable on a second pass');
    const dropped = (p) => {
        const x = jsonClone(w);
        x.log[0].text.params.rate = p;
        const wn = [];
        const r = ST.save.clamp(x, wn);
        return wn.length > 0 && !(r.log[0] && r.log[0].text.params.rate && r.log[0].text.params.rate.num !== undefined);
    };
    assert.ok(dropped({ num: 'x', digits: 2 }), 'non-numeric num rejected');
    assert.ok(dropped({ num: 1, digits: 2, extra: 1 }), 'extra key rejected');
    assert.ok(dropped({ num: 1 }), 'num alone rejected');
});

await check('loan-lender-set-and-refinance', () => {
    const dockOwned = (key) => DOCKS.find((d) => d.clan === null && d.services.admin && ST.player.officeOwner(base, d) === key);
    const w = jsonClone(base);
    ST.world.diplo(w, 27).wars = [];
    const a = dockOwned('g27-f0');
    const b = dockOwned('g27-f3');
    assert.ok(a && b, 'admin offices of two factions');
    const at = (d) => { w.loc.g = 27; w.loc.s = ST.galaxy.parseId(d.id).s; w.loc.dock = d.id; };
    at(b);
    w.player.rep['g27-f3'] = 0;
    w.player.rep['g27-f0'] = 0;
    assert.equal(ST.player.loan(w, 1000).ok, true);
    assert.equal(w.player.debtLender, 'g27-f3', 'the lender is the owner of the office');
    // the military bank asks more than the corporate one: refinance there
    at(b);
    assert.equal(ST.player.refinance(w, b.id).reason, 'rate', 'not cheaper at the same bank');
    at(a);
    const before = w.player.debt;
    const r = ST.player.refinance(w, a.id);
    assert.equal(r.ok, true, r.reason);
    assert.equal(w.player.debtLender, 'g27-f0');
    assert.equal(w.player.debt, before, 'no fee and no new money');
    assert.equal(ST.player.refinance(w, a.id).ok, false, 'no second move');
    // a free debt cannot be refinanced
    w.player.debt = 0;
    assert.equal(ST.player.refinance(w, a.id).reason, 'debt');
    // a loan elsewhere moves the whole debt
    w.player.debt = 500;
    w.player.debtLender = 'g27-f0';
    w.player.credits = 0;
    at(b);
    assert.equal(ST.player.loan(w, 1000).ok, true);
    assert.equal(w.player.debtLender, 'g27-f3');
    assert.equal(w.player.debt, 1500);
});

await check('loan-start-lender-smuggler', () => {
    const w = ST.world.create({ seed: SEED, scenario: 'smuggler', name: 'T' });
    assert.ok(w.player.debt > 0);
    const id = ST.galaxy.startDock(SEED, 'smuggler');
    const dock = typeof id === 'string' ? ST.galaxy.dock(SEED, id) : id;
    assert.equal(ST.player.debtLender(w), ST.player.officeOwner(w, dock) || null);
    assert.ok(ST.player.loanRate(w) >= 0.08);
    const t = jsonClone(base);
    t.player.debt = 100;
    delete t.player.debtLender;
    assert.equal(ST.player.debtLender(t), ST.player.officeOwner(t, ST.galaxy.dock(SEED, ST.galaxy.startDock(SEED, 'trader'))) || null);
});

await check('loan-save-keeps-lender-and-heat', () => {
    const w = jsonClone(base);
    w.player.debt = 700;
    w.player.debtLender = 'g27-f2';
    w.player.heat = 37.5;
    const back = ST.save.clamp(jsonClone(w));
    assert.equal(back.player.debtLender, 'g27-f2');
    assert.equal(back.player.heat, 37.5);
    const bad = jsonClone(w);
    bad.player.debtLender = 'nonsense';
    bad.player.heat = 900;
    const c = ST.save.clamp(bad);
    assert.equal(c.player.debtLender, null);
    assert.equal(c.player.heat, 100);
    const old = jsonClone(w);
    delete old.player.debtLender;
    delete old.player.heat;
    const o = ST.save.clamp(old);
    assert.ok(o.player.debtLender === undefined || o.player.debtLender === null, 'an old save has no lender');
    assert.ok(!('heat' in o.player) || typeof o.player.heat === 'number');
    assert.ok(ST.player.loanRate(o) >= 0.08);
});

await check('trip-flag-survives-save', () => {
    const w = playedWorld();
    ST.player.addTripGain(w, 777);
    const r = ST.save.import(ST.save.export(w, { now: 1 }));
    assert.equal(r.ok, true, r.reason);
    assert.equal(ST.player.tripGain(r.world), 777, 'the trip result is saved');
    const old = ST.save.import(ST.save.export(playedWorld(), { now: 1 }));
    assert.equal(ST.player.tripGain(old.world), 0, 'a save without the flag reads as zero');
});

// ---- round 2B: ranks, standing tiers, goal, debt ceiling, insolvency, insurance at the yard ----

const ADMIN_DOCK = DOCKS.find((d) => d.services.admin && d.tech >= 6);
const majorOwner = (w, d) => { const o = ST.economy.core.jurisdiction(w, d.systemId).owner; return typeof o === 'string' && o.includes('-f') ? o : null; };

await check('player-shipyard-rank-gate', () => {
    const rich = fresh();
    rich.player.stats.profit = 1.5e5;
    assert.equal(ST.player.ranks(rich).trade.index, 4);
    const yard = DOCKS.find((d) => d.services.shipyard >= 3 && d.tech >= 5 && ST.player.shipyardStock(rich, d).some((r) => r.id === 'leviathan' && r.available));
    assert.ok(yard, 'a yard sells the leviathan to a rank-4 trader');
    const low = at(fresh(), yard);
    const row = ST.player.shipyardStock(low, yard).find((r) => r.id === 'leviathan');
    assert.equal(row.reason, 'rank');
    assert.equal(row.available, false);
    eq(row.rankNeed, { kind: 'trade', index: 4, key: 'startrader.rank.trade.4' });
    eq(ST.player.rankBlock(low, 'bastion'), { kind: 'combat', index: 7, key: 'startrader.rank.combat.7' });
    assert.equal(ST.player.rankBlock(low, 'wasp'), null);
    assert.equal(ST.player.rankBlock(low, 'nope'), null);
    // tech and rep come before rank
    const techLow = ST.player.shipyardStock(low, synth(yard, { tech: 0 })).find((r) => r.id === 'leviathan');
    assert.equal(techLow.reason, 'tech');
    assert.equal(techLow.rankNeed, undefined);
    money(low, 1e8);
    assert.equal(ST.player.shipOffer(low, yard, 'leviathan').reason, 'rank');
    const refused = ST.player.buyShip(low, yard, 'leviathan');
    assert.equal(refused.ok, false);
    assert.equal(refused.reason, 'rank');
    assert.equal(low.player.ship.hull, 'sparrow');
    assert.equal(low.player.credits, 1e8, 'a refused purchase charges nothing');
    const ok = at(jsonClone(rich), yard);
    money(ok, 1e8);
    const bought = ST.player.buyShip(ok, yard, 'leviathan');
    assert.equal(bought.ok, true, bought.reason);
    assert.equal(ok.player.ship.hull, 'leviathan');
    // the combat gate follows combat rank
    const cw = fresh();
    cw.player.stats.kills = 16;
    assert.equal(ST.player.rankBlock(cw, 'marauder'), null);
    cw.player.stats.kills = 15;
    assert.equal(ST.player.rankBlock(cw, 'marauder').index, 3);
});

await check('player-progress-notices', () => {
    const w = fresh();
    eq(ST.player.progressNotices(w), [], 'first call sets the baselines silently');
    assert.equal(w.flags.rankTrade, 0);
    assert.equal(w.flags.rankCombat, 0);
    w.player.stats.profit = 2e4;
    const n = ST.player.progressNotices(w);
    assert.equal(n.length, 1);
    eq(n[0], { key: 'startrader.log.rank_up', params: { rank: { key: 'startrader.rank.trade.2' } } });
    eq(w.log[0].text, n[0]);
    eq(ST.player.progressNotices(w), [], 'a rank is announced once');
    w.player.stats.profit = 0;
    eq(ST.player.progressNotices(w), [], 'a fall is silent');
    assert.equal(w.flags.rankTrade, 2, 'the baseline is a high-water mark');
    w.player.stats.profit = 2e4;
    eq(ST.player.progressNotices(w), [], 'a re-rise to the old rank is not announced again');
    w.player.stats.kills = 8;
    assert.equal(ST.player.progressNotices(w)[0].params.rank.key, 'startrader.rank.combat.2');
    // goal and tycoon
    eq(ST.player.goal(w), { id: 'charter', target: 25000000, value: w.player.credits, reached: false, day: null });
    w.player.credits = 2e9;
    assert.equal(ST.player.progressNotices(w).length, 0, 'no tycoon before the charter');
    w.flags.victory = w.day;
    const t = ST.player.progressNotices(w);
    assert.equal(t.length, 1);
    assert.equal(t[0].key, 'startrader.log.tycoon');
    assert.equal(w.flags.tycoon, w.day);
    assert.ok(w.news.some((x) => x.kind === 'player.tycoon'));
    eq(ST.player.progressNotices(w), []);
    const g = ST.player.goal(w);
    assert.equal(g.id, 'tycoon');
    assert.equal(g.target, ST.player.K.TYCOON);
    assert.equal(g.reached, true);
    assert.equal(g.day, w.day);
    const early = fresh();
    early.flags.victory = 3200;
    early.player.credits = 1e6;
    assert.equal(ST.player.goal(early).reached, false);
    eq(ST.player.progressNotices(early), []);
    assert.equal(early.flags.tycoon, undefined);
});

await check('player-rep-tiers', () => {
    eq(ST.player.K.REP_TIERS, [25, 60, 85]);
    const w = fresh();
    const key = 'g27-f0';
    [[0, 0], [24.9, 0], [25, 1], [59, 1], [60, 2], [84, 2], [85, 3], [100, 3]].forEach(([v, tier]) => {
        w.player.rep[key] = v;
        assert.equal(ST.player.repTier(w, key), tier, 'rep ' + v);
    });
    assert.equal(ST.player.repTier(w, null), 0);
    // gate pass: 40 % off from tier 2 with the faction behind the office
    const gw = at(fresh(), ADMIN_DOCK);
    const owner = ST.player.officeOwner(gw, ADMIN_DOCK);
    assert.ok(owner);
    assert.equal(ST.player.gatePassPrice(gw, ADMIN_DOCK), 150000);
    gw.player.rep[owner] = 59;
    assert.equal(ST.player.gatePassPrice(gw, ADMIN_DOCK), 150000);
    gw.player.rep[owner] = 60;
    assert.equal(ST.player.gatePassPrice(gw, ADMIN_DOCK), 90000);
    assert.equal(ST.player.prices(gw, ADMIN_DOCK).gatePass, 90000);
    gw.player.credits = 100000;
    const bought = ST.player.buyGatePass(gw, ADMIN_DOCK);
    assert.equal(bought.ok, true, bought.reason);
    assert.equal(bought.paid, 90000);
    assert.equal(gw.player.credits, 10000);
    // faction quartermaster at tier 3
    const base0 = fresh();
    const qd = DOCKS.find((d) => d.services.outfitter >= 1 && d.services.outfitter < 3 && majorOwner(base0, d));
    assert.ok(qd, 'a small outfitter in a major faction system');
    const qm = at(fresh(), qd);
    const before = ST.player.outfitterStock(qm, qd);
    assert.ok(before.every((r) => r.elite === false));
    assert.ok(before.length < EQ.LIST.length);
    qm.player.rep[majorOwner(qm, qd)] = 84;
    assert.ok(ST.player.outfitterStock(qm, qd).every((r) => r.elite === false));
    qm.player.rep[majorOwner(qm, qd)] = 85;
    const rows = ST.player.outfitterStock(qm, qd);
    eq(rows.map((r) => r.id), EQ.LIST.filter((i) => !i.unique).map((i) => i.id), 'every item is listed, but no trophy');
    rows.forEach((r) => {
        assert.equal(r.elite, true);
        assert.equal(r.available, true);
        assert.equal(r.reason, null);
        assert.equal(r.price, Math.round(EQ.get(r.id).price * 0.9));
    });
    const hard = EQ.LIST.find((i) => i.techMin > qd.tech);
    if (hard) {
        const q = ST.player.quoteItem(qm, hard.slot, 0, hard.id);
        assert.notEqual(q.reason, 'tech', 'the quartermaster ignores the tech level');
    }
});

await check('player-debt-arrears', () => {
    const w = fresh();
    const ceil = ST.player.debtCeiling(w);
    assert.ok(ceil >= 20000);
    const assets = Math.max(0, ST.player.netWorth(w) + w.player.debt);
    const base = Math.min(2e6, Math.max(2000, 2000 + 2500 * ST.player.ranks(w).trade.index + Math.floor(0.5 * assets)));
    assert.equal(ceil, Math.min(ST.player.K.DEBT_CAP, Math.max(20000, 4 * base)));
    w.player.debt = ceil - 1;
    assert.equal(ST.player.debtCeiling(w), ceil, 'the ceiling does not move with the debt');
    assert.ok(ST.player.loanQuote(w).rate > 0);
    assert.equal(ST.player.loanQuote(w).factors.arrears, undefined);
    w.player.debt = ceil;
    const q = ST.player.loanQuote(w);
    assert.equal(q.rate, 0);
    assert.equal(q.factors.arrears, 0);
    assert.equal(ST.player.loanRate(w), 0);
    assert.ok(ST.player.loanQuote(w, 'g27-f0').rate > 0, 'a named lender still quotes its own rate');
    ST.world.advance(w, 20);
    assert.equal(w.player.debt, ceil, 'no interest above the ceiling');
    const rich = fresh();
    rich.player.credits = 1e7;
    assert.equal(ST.player.debtCeiling(rich), ST.player.K.DEBT_CAP, 'a rich captain hits the debt cap, so arrears can trigger');
    rich.player.debt = ST.player.K.DEBT_CAP;
    assert.equal(ST.player.loanQuote(rich).rate, 0);
});

await check('player-insolvency', () => {
    const mk = () => {
        const w = at(fresh(), ADMIN_DOCK);
        w.player.debt = 1000000;
        w.player.debtLender = ST.player.officeOwner(w, ADMIN_DOCK);
        w.player.credits = 500;
        w.player.ship = ST.ships.create('wasp', { fit: 'default', name: 'Old' });
        w.player.insurance = w.day + 10;
        return w;
    };
    const w = mk();
    const lender = w.player.debtLender;
    w.player.rep[lender] = 0;
    ST.player.addCargo(w, G.LIST[0].id, 3, 30, 0);
    const q = ST.player.insolvencyQuote(w, ADMIN_DOCK);
    assert.equal(q.ok, true, q.reason);
    assert.equal(q.debt, 1000000);
    assert.ok(q.assets < q.debt);
    const r = ST.player.declareInsolvency(w, ADMIN_DOCK);
    assert.equal(r.ok, true, r.reason);
    assert.equal(w.player.credits, 0);
    assert.equal(w.player.debt, 0);
    assert.equal(w.player.debtLender, undefined);
    assert.equal(w.player.insurance, 0);
    assert.equal(w.player.ship.hull, 'sparrow');
    assert.equal(w.player.ship.name, 'Old');
    assert.equal(Object.keys(w.player.cargo).length, 0);
    assert.equal(w.player.rep[lender], -15);
    assert.equal(w.flags.insolvent, w.day);
    assert.ok(w.news.some((n) => n.kind === 'player.insolvent'));
    assert.equal(w.log[0].text.key, 'startrader.log.insolvent');
    // no loans for 90 days
    assert.equal(ST.player.loanLimit(w), 0);
    assert.equal(ST.player.loan(w, 500).reason, 'limit');
    w.day += 89;
    assert.equal(ST.player.loanLimit(w), 0);
    w.day += 1;
    assert.ok(ST.player.loanLimit(w) > 0);
    // survives the save clamp, with the progress flags
    ST.player.progressNotices(w);
    w.flags.tycoon = 3300;
    const back = ST.save.clamp(jsonClone(w));
    ['insolvent', 'rankTrade', 'rankCombat', 'tycoon'].forEach((k) => assert.equal(back.flags[k], w.flags[k], k + ' survives the clamp'));
    // refusals
    assert.equal(ST.player.declareInsolvency(w, ADMIN_DOCK).reason, 'debt');
    // a fitted Sparrow is surrendered with its fit; unpaid bounty claims count as assets and are cleared
    const sp = mk();
    sp.player.ship = ST.ships.create('sparrow', { fit: 'default', name: 'Fitted' });
    ST.ships.fit(sp.player.ship, 'utility', 0, 'escape_pod');
    const bareValue = ST.ships.value(ST.ships.create('sparrow', { fit: 'default' }));
    assert.ok(ST.ships.value(sp.player.ship) > bareValue, 'the Sparrow carries a fit');
    sp.player.claims = { any: 1234 };
    const spBase = ST.player.insolvencyQuote(sp, ADMIN_DOCK);
    assert.equal(spBase.assets, sp.player.credits + (ST.ships.value(sp.player.ship) - bareValue) + 1234);
    const spr = ST.player.declareInsolvency(sp, ADMIN_DOCK);
    assert.equal(spr.ok, true, spr.reason);
    assert.equal(ST.ships.value(sp.player.ship), bareValue, 'the fit is gone');
    assert.equal(sp.player.ship.name, 'Fitted');
    eq(sp.player.claims, {});
    assert.equal(ST.player.unpaidClaims(sp), 0);
    const rich = mk();
    rich.player.credits = 2e6;
    assert.equal(ST.player.insolvencyQuote(rich, ADMIN_DOCK).reason, 'insolvency_solvent');
    assert.equal(ST.player.declareInsolvency(rich, ADMIN_DOCK).ok, false);
    assert.equal(rich.player.debt, 1000000, 'a refusal changes nothing');
    const jobs = mk();
    jobs.missions = { active: [{ id: 'x', state: 'active', data: { given: 4 } }] };
    assert.equal(ST.player.insolvencyQuote(jobs, ADMIN_DOCK).reason, 'insolvency_missions');
    const noOffice = synth(ADMIN_DOCK, { services: Object.assign({}, ADMIN_DOCK.services, { admin: false }) });
    assert.equal(ST.player.insolvencyQuote(mk(), noOffice).reason, 'service');
    assert.equal(ST.player.insolvencyQuote(fresh(), ADMIN_DOCK).reason, 'not_docked');
});

await check('player-insure-at-yard', () => {
    const w = at(fresh(), SHIPYARD);
    ST.ships.fit(w.player.ship, 'utility', 0, 'escape_pod');
    w.player.credits = 1e6;
    const offer = ST.player.insuranceOffer(w, SHIPYARD);
    assert.equal(offer.ok, true, offer.reason);
    assert.equal(offer.cost, ST.player.insuranceCost(w));
    const r = ST.player.insure(w, SHIPYARD, { yard: true });
    assert.equal(r.ok, true, r.reason);
    assert.equal(r.paid, offer.cost);
    assert.equal(w.player.insurance, w.day + 30);
    assert.equal(ST.player.insuranceOffer(w, SHIPYARD).reason, 'insured');
    // without the yard option the admin gate applies
    const noAdmin = synth(SHIPYARD, { services: Object.assign({}, SHIPYARD.services, { admin: false }) });
    const v = at(fresh(), SHIPYARD);
    ST.ships.fit(v.player.ship, 'utility', 0, 'escape_pod');
    v.player.credits = 1e6;
    assert.equal(ST.player.insure(v, noAdmin).reason, 'service');
    assert.equal(ST.player.insure(v, noAdmin, { yard: true }).ok, true);
    // refusals
    assert.equal(ST.player.insuranceOffer(w, BARE).reason, 'service');
    assert.equal(ST.player.insuranceOffer(fresh(), SHIPYARD).reason, 'not_docked');
    const poor = at(fresh(), SHIPYARD);
    ST.ships.fit(poor.player.ship, 'utility', 0, 'escape_pod');
    poor.player.credits = 1;
    assert.equal(ST.player.insuranceOffer(poor, SHIPYARD).reason, 'no_credits');
    const noPod = at(fresh(), SHIPYARD);
    assert.equal(ST.player.insuranceOffer(noPod, SHIPYARD).reason, 'insure_pod');
    assert.equal(ST.player.insure(noPod, SHIPYARD, { yard: true }).reason, 'insure_pod');
    assert.equal(ST.player.insure(UNDOCKED(), SHIPYARD, { yard: true }).reason, 'not_docked');
});

summary();

