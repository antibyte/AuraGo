// WP-C suite, part 1: ships, economy, events and NPCs. Runs without law, missions and sim; stubs stand in for them.
import assert from 'node:assert/strict';
import {
    SEED, loadCore, check as kitCheck, summary, scanCore, lineCount, jsonClone, readFragment, assertJsonSafe
} from './startrader-test-kit.mjs';

const check = async (name, fn) => {
    const t0 = process.hrtime.bigint();
    await kitCheck(name, fn);
    if (process.env.ST_TIME) console.log('  ' + name + ' ' + Number((process.hrtime.bigint() - t0) / 1000000n) + ' ms');
};
const ST = loadCore([], { need: ['core', 'rng', 'names', 'data-goods', 'data-hulls', 'data-equipment', 'data-species', 'galaxy', 'ships', 'economy', 'economy-trade', 'events', 'npc', 'player', 'player-services', 'world', 'save-clamp'] });
const { util, rng: RNG, goods: G, hulls: H, equipment: EQ, species: SP } = ST;
const SLOTS = ['primary', 'secondary', 'turret', 'utility'];
const R = H.RULES;
const Q = EQ.RULES;
const eq = (a, b, msg) => assert.deepEqual(jsonClone(a), jsonClone(b), msg);
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, (msg || 'near') + ': ' + a + ' vs ' + b);
const round1 = (v) => Math.round(v * 10) / 10;
const round3 = (v) => Math.round(v * 1000) / 1000;

const base = ST.world.create({ seed: SEED, scenario: 'trader', name: 'Tester' });
const fresh = () => jsonClone(base);
const galaxyDocks = (g) => {
    const gal = ST.galaxy.galaxy(SEED, g);
    const out = [];
    gal.systems.forEach((s) => s.bodies.forEach((b) => { if (b.dock) out.push(b.dock); }));
    return out;
};
const DOCKS = galaxyDocks(27);
const synth = (real, over) => Object.assign({}, real, { specialties: [] }, over);
const dockAt = (world, dock) => { world.loc.g = 27; world.loc.s = ST.galaxy.parseId(dock.id).s; world.loc.dock = dock.id; return dock; };
const setHull = (world, hull, credits) => { world.player.ship = ST.ships.create(hull, { fit: 'default', name: 'T' }); if (credits !== undefined) world.player.credits = credits; };
const fitOf = (hull, spec) => {
    const h = H.get(hull);
    const fit = {};
    SLOTS.forEach((s) => { fit[s] = new Array(h.slots[s]).fill(null); });
    Object.keys(spec).forEach((s) => spec[s].forEach((id, i) => { fit[s][i] = id; }));
    return fit;
};

// ---- ships -------------------------------------------------------------------------------------

await check('ships-stats-deterministic', () => {
    ['sparrow', 'caravel', 'bastion'].forEach((id) => {
        const ship = ST.ships.create(id, { fit: 'default', name: 'X' });
        const a = ST.ships.stats(ship);
        const b = ST.ships.stats(jsonClone(ship));
        eq(a, b);
        a.hp = -1;
        a.mounts.length = 0;
        a.ammoCap.zzz = 5;
        eq(ST.ships.stats(ship), b, 'callers cannot corrupt the cache');
        assertJsonSafe(a, 'stats');
    });
    assert.equal(ST.ships.stats.length, 1, 'stats takes the ship only (no world)');
    assert.equal(ST.ships.stats({ hull: 'nope', fit: {} }), null);
});

await check('ships-stats-formulas', () => {
    const cases = [
        ['sparrow', { primary: ['pulse_laser'], utility: ['shield_1', 'armour_1'] }],
        ['packhorse', { primary: ['beam_laser'], secondary: ['seeker_missile'], turret: ['gun_turret'], utility: ['shield_2', 'cargo_rack', 'jump_drive_1', 'hidden_compartment'] }],
        ['bastion', { primary: ['railgun', 'railgun', 'plasma_cannon', 'pulse_laser'], secondary: ['torpedo'], turret: ['point_defence', 'gun_turret', 'gun_turret', 'gun_turret'], utility: ['shield_3', 'armour_2', 'scanner_3', 'engine_2', 'trade_computer', 'cargo_rack', 'ecm'] }]
    ];
    cases.forEach(([id, spec]) => {
        const hull = H.get(id);
        const ship = { hull: id, fit: fitOf(id, spec) };
        const st = ST.ships.stats(ship);
        const items = [].concat(...SLOTS.map((s) => ship.fit[s])).filter(Boolean).map((x) => EQ.get(x));
        const sum = (k) => items.reduce((a, it) => a + (it.stats[k] || 0), 0);
        const mul = (k) => items.reduce((a, it) => a * (it.stats[k] || 1), 1);
        const hp = Math.round((hull.hp + sum('hp')) * mul('hpMul'));
        const shield = Math.round(hull.shield + sum('shield'));
        const mass = hull.mass + items.reduce((a, it) => a + it.mass, 0);
        assert.equal(st.hp, hp);
        assert.equal(st.shield, shield);
        assert.equal(st.shieldRegen, round1(R.shieldRegenFrac * shield + sum('shieldRegen')));
        assert.equal(st.shieldDelay, R.shieldDelay);
        assert.equal(st.speed, Math.round(Math.min(1.6 * hull.speed, hull.speed * mul('speedMul'))));
        assert.equal(st.accel, round1(hull.accel * mul('accelMul') * hull.mass / mass));
        assert.equal(st.cargo, hull.cargo + sum('cargo'));
        assert.equal(st.hidden, Math.min(st.cargo, hull.hidden + sum('hidden')));
        assert.equal(st.range, util.clamp(hull.range + sum('range'), R.rangeMin, R.rangeMax));
        assert.equal(st.scan, R.sensor + sum('scan'));
        assert.equal(st.fuel, hull.fuel + sum('fuel'));
        assert.equal(st.ionDecay, Q.ionDecay);
        const dps = ['primary', 'turret'].reduce((a, s) => a + ship.fit[s].filter(Boolean).reduce((b, x) => {
            const w = EQ.get(x).weapon;
            return b + (w.kind === 'bolt' ? w.dmg * w.rate : w.kind === 'beam' ? w.dmg : 0);
        }, 0), 0);
        assert.equal(st.dps, round1(dps));
    });
    const bas = ST.ships.stats({ hull: 'bastion', fit: fitOf('bastion', { utility: ['scanner_3'] }) });
    assert.equal(bas.scanTier, 3);
    assert.equal(bas.scanHidden, 1);
    assert.equal(ST.ships.stats({ hull: 'sparrow', fit: fitOf('sparrow', {}) }).scanTier, 0);
    const mine = ST.ships.stats({ hull: 'mule', fit: fitOf('mule', { secondary: ['mine'] }) });
    assert.equal(mine.dps, 0, 'mines add no sustained damage');
    assert.equal(mine.ammoCap.mine, EQ.get('mine').weapon.ammo);
});

await check('ships-every-item-counts', () => {
    EQ.LIST.forEach((item) => {
        const hull = 'argosy';
        const empty = { hull, fit: fitOf(hull, {}) };
        const before = ST.ships.stats(empty);
        const ship = { hull, fit: fitOf(hull, {}) };
        assert.ok(ST.ships.canFit(ship, item.slot, 0, item.id).ok, item.id + ' fits an empty argosy');
        ship.fit[item.slot][0] = item.id;
        const after = ST.ships.stats(ship);
        const changed = Object.keys(after).filter((k) => JSON.stringify(after[k]) !== JSON.stringify(before[k]));
        assert.ok(changed.length > 0, item.id + ' changes nothing');
        if (Object.keys(item.stats).length) assert.ok(changed.some((k) => k !== 'mass'), item.id + ' has stats that show nowhere');
    });
});

await check('ships-stat-keys-covered', () => {
    const st = ST.ships.stats(ST.ships.create('sparrow'));
    const keys = EQ.STAT_KEYS;
    Object.keys(keys).forEach((k) => {
        if (keys[k] === 'mul') assert.ok(typeof st[k.replace(/Mul$/, '')] === 'number', 'mul key ' + k + ' has no base field');
        else assert.ok(Object.prototype.hasOwnProperty.call(st, k), 'stat key ' + k + ' is dropped');
    });
    const published = ['hull', 'size', 'radius', 'mass', 'hp', 'shield', 'shieldRegen', 'shieldDelay', 'energy', 'energyRegen', 'speed', 'accel', 'turn',
        'cruise', 'cargo', 'hidden', 'fuel', 'fuelRate', 'range', 'scan', 'scanTier', 'scanCargo', 'scanHidden', 'scoop', 'repair', 'ecm', 'pd',
        'tractor', 'cargoScoop', 'boost', 'boostEnergy', 'cloak', 'cloakEnergy', 'autodock', 'trade', 'escape', 'ionDecay', 'dmg', 'dps', 'mounts', 'ammoCap', 'feeCut', 'ram'];
    eq(Object.keys(st).sort(), published.slice().sort());
});

await check('ships-range-clamp', () => {
    H.LIST.forEach((h) => {
        ['jump_drive_1', 'jump_drive_2', 'jump_drive_3', null].forEach((id) => {
            const st = ST.ships.stats({ hull: h.id, fit: fitOf(h.id, id && h.slots.utility ? { utility: [id] } : {}) });
            assert.ok(st.range >= 60 && st.range <= 220, h.id + ' ' + id + ' range ' + st.range);
        });
    });
    const many = ST.ships.stats({ hull: 'argosy', fit: fitOf('argosy', { utility: ['jump_drive_3', 'jump_drive_3', 'jump_drive_3', 'jump_drive_3'] }) });
    assert.equal(many.range, 220);
});

await check('ships-canfit-reasons', () => {
    const ship = ST.ships.create('argosy', { fit: 'empty' });
    const c = (slot, i, id) => ST.ships.canFit(ship, slot, i, id);
    assert.equal(c('primary', -1, 'pulse_laser').reason, 'index');
    assert.equal(c('primary', 1.5, 'pulse_laser').reason, 'index');
    assert.equal(c('primary', 2, 'pulse_laser').reason, 'index');
    assert.equal(c('nonsense', 0, 'pulse_laser').reason, 'index');
    assert.equal(c('primary', 0, 'no_such_item').reason, 'item');
    ['gate_pass', 'paint_job', 'repair_kit'].forEach((id) => assert.equal(c('utility', 0, id).reason, 'item'));
    assert.equal(c('utility', 0, 'pulse_laser').reason, 'slot');
    eq(c('utility', 3, null), { ok: true, reason: null });
    ship.fit.utility[0] = 'shield_1';
    assert.equal(c('utility', 1, 'shield_2').reason, 'max');
    assert.equal(c('utility', 0, 'shield_2').ok, true, 'the replaced item is not counted');
    for (let i = 0; i < 4; i++) { assert.ok(c('utility', i + 1, 'cargo_rack').ok); ship.fit.utility[i + 1] = 'cargo_rack'; }
    assert.equal(c('utility', 5, 'cargo_rack').reason, 'max');
    ship.fit.utility = new Array(7).fill(null);
    ship.fit.utility[0] = 'hidden_compartment';
    ship.fit.utility[1] = 'hidden_compartment';
    assert.equal(c('utility', 2, 'hidden_compartment').reason, 'max');
    for (let i = 0; i < 3; i++) { assert.ok(c('turret', i, 'gun_turret').ok); ship.fit.turret[i] = 'gun_turret'; }
    assert.ok(c('primary', 0, 'pulse_laser').ok && c('primary', 1, 'pulse_laser').ok);
    ship.fit.primary = ['pulse_laser', null];
    assert.ok(c('primary', 1, 'pulse_laser').ok, 'weapons are unlimited');
});

await check('ships-fit-clamps', () => {
    const ship = ST.ships.create('marauder', { fit: 'default' });
    const full = ST.ships.stats(ship);
    assert.equal(ship.hp, full.hp);
    assert.ok(full.hp > H.get('marauder').hp, 'armour raises hp');
    const r = ST.ships.fit(ship, 'utility', 1, null);
    eq(r, { ok: true, reason: null, removed: 'armour_1' });
    assert.equal(ship.hp, ST.ships.stats(ship).hp);
    assert.ok(ship.ammo.seeker_missile > 0);
    ST.ships.fit(ship, 'secondary', 0, null);
    assert.equal(Object.prototype.hasOwnProperty.call(ship.ammo, 'seeker_missile'), false);
    const r2 = ST.ships.fit(ship, 'secondary', 0, 'torpedo');
    assert.equal(r2.ok, true);
    assert.equal(ship.ammo.torpedo, undefined, 'a newly fitted ammo weapon starts empty');
    const bad = ST.ships.fit(ship, 'primary', 0, 'shield_1');
    eq(bad, { ok: false, reason: 'slot', removed: null });
    ship.fuel = 999;
    ST.ships.fit(ship, 'utility', 3, null);
    assert.ok(ship.fuel <= ST.ships.stats(ship).fuel);
});

await check('ships-value-repair', () => {
    const ship = ST.ships.create('caravel', { fit: 'default' });
    const hull = H.get('caravel');
    const st = ST.ships.stats(ship);
    const items = [].concat(...SLOTS.map((s) => ship.fit[s])).filter(Boolean).map((x) => EQ.get(x));
    const ammo = Object.keys(ship.ammo).reduce((a, id) => a + Math.floor(ship.ammo[id] * EQ.get(id).weapon.ammoPrice * 0.5), 0);
    const expected = (hp) => Math.round(hull.price * 0.6 * (0.5 + 0.5 * hp / st.hp)) + items.reduce((a, it) => a + Math.round(it.price * 0.5), 0) + ammo;
    assert.equal(ST.ships.value(ship), expected(st.hp));
    ship.hp = Math.floor(st.hp / 2);
    assert.equal(ST.ships.value(ship), expected(ship.hp));
    const perHp = Math.max(2, Math.round(hull.price * 0.04 / hull.hp));
    assert.equal(ST.ships.repairCost(ship), Math.ceil((st.hp - ship.hp) * perHp));
    assert.equal(ST.ships.repairCost(ST.ships.create('caravel')), 0);
    H.LIST.forEach((h) => assert.ok(ST.ships.value(ST.ships.create(h.id)) < H.listPrice(h.id), h.id + ' new ship resale < list price'));
});

await check('ships-default-fit-is-fit0', () => {
    H.LIST.forEach((h) => {
        const ship = ST.ships.create(h.id, { fit: 'default' });
        eq(ship.fit, h.fit0, h.id);
        const st = ST.ships.stats(ship);
        assert.equal(ship.hp, st.hp);
        assert.equal(ship.fuel, st.fuel);
        eq(ship.ammo, st.ammoCap);
        SLOTS.forEach((s) => ship.fit[s].forEach((id, i) => {
            const probe = { hull: h.id, fit: jsonClone(ship.fit) };
            probe.fit[s][i] = null;
            assert.ok(!id || ST.ships.canFit(probe, s, i, id).ok, h.id + ' ' + id);
        }));
    });
    const hunter = ST.ships.create('wasp', { scenario: 'hunter' });
    assert.ok(hunter.fit.secondary.indexOf('seeker_missile') >= 0 && hunter.fit.utility.indexOf('scanner_1') >= 0);
    assert.ok(ST.ships.create('corsair', { scenario: 'pirate' }).fit.utility.indexOf('cargo_scoop') >= 0);
    eq(ST.ships.create('sparrow', { scenario: 'trader' }).fit, H.get('sparrow').fit0);
    ST.ships.create('wasp', { fit: 'empty' }).fit.primary.forEach((x) => assert.equal(x, null));
});

await check('ships-default-livery', () => {
    H.LIST.forEach((h) => assert.equal(ST.ships.defaultLivery(h.id), null, 'registry X1: the default livery is the untouched painting'));
});

await check('ships-loadout-valid', () => {
    const roles = ['trader', 'police', 'pirate', 'navy', 'hunter', 'civ'];
    let upgraded = 0;
    H.LIST.forEach((h) => roles.forEach((role) => [0, 1, 2, 3].forEach((tier) => {
        const fit = ST.ships.loadout(h.id, role, tier, RNG.stream('t', h.id, role, tier));
        SLOTS.forEach((s) => assert.equal(fit[s].length, h.slots[s]));
        const probe = { hull: h.id, fit: fitOf(h.id, {}) };
        SLOTS.forEach((s) => fit[s].forEach((id, i) => {
            if (!id) return;
            assert.ok(ST.ships.canFit(probe, s, i, id).ok, h.id + ' ' + role + ' ' + tier + ' ' + id);
            probe.fit[s][i] = id;
        }));
        if (JSON.stringify(fit) !== JSON.stringify(h.fit0)) upgraded++;
    })));
    assert.ok(upgraded > 60, 'tiers change fits: ' + upgraded);
    eq(ST.ships.loadout('lancer', 'trader', 3, RNG.stream('t')).primary, H.get('lancer').fit0.primary, 'traders keep their weapons');
    eq(ST.ships.loadout('lancer', 'trader', 0, RNG.stream('t')), H.get('lancer').fit0, 'tier 0 keeps the default fit');
    assert.ok(ST.ships.loadout('lancer', 'police', 1, RNG.stream('t')).primary.indexOf('ion_disruptor') >= 0);
});

await check('ships-hidden-split', () => {
    const world = fresh();
    setHull(world, 'drifter', 1e6);
    const hidden = ST.ships.stats(world.player.ship).hidden;
    assert.equal(hidden, 6);
    world.player.cargo = { dreamdust: { qty: 4, cost: 0, hot: 0 }, stolen_data: { qty: 5, cost: 0, hot: 0 }, water: { qty: 3, cost: 0, hot: 0 } };
    const bad = (cid) => cid === 'dreamdust' || cid === 'stolen_data';
    const split = ST.ships.hiddenSplit(world.player, bad);
    eq(split.hidden, { dreamdust: 4, stolen_data: 2 }, 'dreamdust (1600) fills the hold before stolen_data (1200)');
    eq(split.visible, { water: 3, stolen_data: 3 });
    eq(ST.ships.hiddenSplit(world.player, () => false).hidden, {});
});

await check('ships-cargo-reserved', () => {
    const world = fresh();
    world.player.cargo = { water: { qty: 4, cost: 0, hot: 0 } };
    assert.equal(ST.ships.cargoUsed(world.player), 4);
    const keep = ST.missions;
    ST.missions = { reserved: () => 3 };
    try {
        assert.equal(ST.ships.cargoUsed(world.player, world), 7);
        assert.equal(ST.ships.cargoFree(world.player, world), ST.ships.stats(world.player.ship).cargo - 7);
        assert.equal(ST.ships.cargoUsed(world.player), 4);
    } finally {
        if (keep) ST.missions = keep; else delete ST.missions;
    }
});

// ---- economy: stock and prices ----------------------------------------------------------------

const worldW = fresh();
const core = ST.economy.core;
const REAL = DOCKS.find((d) => d.services.blackMarket) || DOCKS[0];
const ctxFor = (world, dock) => core.ctxOf(world, dock);
const goodAt = (world, dock, cid) => { const ctx = ctxFor(world, dock); return { ctx, gs: core.goodState(ctx, G.get(cid)) }; };

await check('eco-s0-rules', () => {
    const agri = synth(REAL, { economy: 'agri', pop: 5, tech: 5 });
    const refinery = synth(REAL, { economy: 'refinery', pop: 5, tech: 5 });
    const s0a = ST.economy.equilibrium(SEED, agri);
    const s0r = ST.economy.equilibrium(SEED, refinery);
    assert.ok(s0a.water > s0r.water, 'producer (agri water 2) above consumer (refinery water 2)');
    const tourism = synth(REAL, { economy: 'tourism', pop: 5, tech: 5 });
    const s0t = ST.economy.equilibrium(SEED, tourism);
    assert.ok(s0t.water > s0t.art, 'value scaling: water S0 above art S0 at the same dock');
    const spec = synth(REAL, { economy: 'mining', pop: 5, tech: 5, specialties: [{ commodity: 'ore', localName: 'Test Ore', bonus: 0.3 }] });
    const plain = synth(REAL, { economy: 'mining', pop: 5, tech: 5 });
    const a = ST.economy.equilibrium(SEED, spec).ore;
    const b = ST.economy.equilibrium(SEED, plain).ore;
    near(a / b, 1.5, 0.05, 'specialty x1.5');
    const lowTech = synth(REAL, { economy: 'industrial', pop: 5, tech: 0 });
    assert.equal(ST.economy.equilibrium(SEED, lowTech).ai_cores, 0, 'techMin - 3 gates the stock');
    G.LIST.forEach((c) => { const v = ST.economy.equilibrium(SEED, agri)[c.id]; assert.ok(Number.isInteger(v) && v >= 0); });
});

await check('eco-ratio-targets', () => {
    const world = fresh();
    const level = (economy, cid) => {
        const d = synth(REAL, { economy, pop: 5, tech: 9, services: Object.assign({}, REAL.services, { blackMarket: true }) });
        const S0 = ST.economy.equilibrium(SEED, d)[cid];
        const stock = {};
        G.LIST.forEach((c) => { stock[c.id] = 0; });
        stock[cid] = S0;
        world.markets = { [d.id]: { day: world.day, stock } };
        world.merchants = {};
        return ST.economy.priceLevel(world, d, cid).mid / G.get(cid).base;
    };
    near(level('mining', 'ore'), 0.65, 0.01, 'producer weight 3');
    near(level('refinery', 'ore'), 1.40, 0.01, 'consumer weight 3');
});

await check('eco-no-demand', () => {
    const world = fresh();
    const none = synth(REAL, { economy: 'tourism', pop: 4, tech: 0 });
    dockAt(world, none);
    world.loc.dock = none.id;
    const q = ST.economy.quote(world, none, 'ai_cores', 1, 'sell');
    assert.equal(q.reason, 'no_demand');
    assert.equal(ST.economy.legality(world, none, 'ai_cores').canSell, false);
    const some = synth(REAL, { economy: 'industrial', pop: 4, tech: 0 });
    const m = ST.economy.market(world, some);
    const row = m.goods.ai_cores;
    assert.equal(row.s0, 0);
    assert.equal(row.canSell, true);
    assert.equal(row.reason, 'tech');
    const gs = goodAt(world, some, 'ai_cores').gs;
    assert.ok(row.level <= Math.pow(1.5, gs.el) + 1e-9, 'unstocked demand keeps r <= 1.5');
});

await check('eco-price-monotone', () => {
    const picks = [DOCKS[3], DOCKS[40], DOCKS[90], DOCKS[140], synth(REAL, { economy: 'hightech', pop: 8, tech: 9 })];
    picks.forEach((d) => G.LIST.forEach((c) => {
        const { gs } = goodAt(worldW, d, c.id);
        let prev = Infinity;
        for (let s = 0; s <= gs.S * 5; s += Math.max(1, gs.S / 20)) {
            const mid = core.midAt(gs, s, 1);
            assert.ok(mid <= prev + 1e-9, 'mid rises with stock at ' + d.id + ' ' + c.id);
            prev = mid;
        }
    }));
});

await check('eco-price-clamps', () => {
    DOCKS.slice(0, 60).forEach((d) => G.LIST.forEach((c) => {
        const { gs } = goodAt(worldW, d, c.id);
        [0, 0.4, 1, gs.S, gs.S * 10].forEach((s) => [0.4, 1, 2.5].forEach((ev) => {
            const mid = core.midAt(gs, s, ev);
            assert.ok(mid >= 0.25 * c.base - 1e-9 && mid <= 4 * c.base + 1e-9, c.id + ' ' + mid);
        }));
    }));
});

await check('eco-spread-range', () => {
    const byTemper = {};
    DOCKS.forEach((d) => { const t = ST.npc.merchant(SEED, d).temper; (byTemper[t] = byTemper[t] || []).push(d); });
    SP.TEMPERS.forEach((t) => assert.ok(byTemper[t], 'a dock with a ' + t + ' merchant exists'));
    SP.TEMPERS.forEach((t) => [-1, 1].forEach((mood) => [-100, 100].forEach((rep) => [-1, 0, 1].forEach((h) => {
        const d = byTemper[t][0];
        const world = fresh();
        const owner = ST.economy.core.jurisdiction(world, d.systemId).owner;
        world.merchants = { [d.id]: { mood: mood, day: world.day, haggled: { water: h } } };
        // mood0 pull is zero on the same day, so the stored mood is the live mood
        if (owner) world.player.rep[owner] = rep;
        const ctx = ctxFor(world, d);
        const gs = core.goodState(ctx, G.get('water'));
        const sp = core.spreadFor(ctx, gs);
        // a won haggle may undercut the 0.02 minimum, but never the haggle floor; an insult adds 0.03 but stays under SPREAD_MAX
        const lo = h === 1 ? ST.economy.K.HAGGLE_FLOOR : 0.02;
        assert.ok(sp >= lo - 1e-12 && sp <= ST.economy.K.SPREAD_MAX + 1e-12, t + ' ' + sp);
        assert.ok(ST.economy.market(world, d).spread >= 0.02 && ST.economy.market(world, d).spread <= 0.18);
    }))));
});

await check('eco-buy-gt-sell', () => {
    for (let i = 0; i < 20; i++) {
        const d = DOCKS[(i * 13) % DOCKS.length];
        const m = ST.economy.market(worldW, d);
        m.rows.forEach((r) => assert.ok(r.buy >= r.sell + 1, d.id + ' ' + r.id + ' ' + r.buy + '/' + r.sell));
    }
});

const bigWorld = (hull = 'argosy') => { const w = fresh(); setHull(w, hull, 1e8); return w; };

await check('eco-roundtrip-loses', () => {
    const start = bigWorld();
    let trips = 0;
    [DOCKS[10], DOCKS[60], DOCKS[100]].forEach((d) => {
        ['water', 'grain', 'ore', 'machinery', 'art'].forEach((cid) => [1, 10, 100].forEach((q) => {
            const w = jsonClone(start);
            dockAt(w, d);
            const qb = ST.economy.quote(w, d, cid, q, 'buy');
            if (!qb.ok) return;
            const before = w.player.credits;
            assert.ok(ST.economy.trade(w, d, cid, q, 'buy').ok);
            const qs = ST.economy.quote(w, d, cid, q, 'sell');
            if (!qs.ok) return;
            assert.ok(ST.economy.trade(w, d, cid, q, 'sell').ok);
            assert.ok(w.player.credits < before, d.id + ' ' + cid + ' ' + q + ': ' + w.player.credits + ' vs ' + before);
            trips++;
        }));
    });
    assert.ok(trips >= 9, 'only ' + trips + ' of 45 round trips executed');
});

// Best profitable run between docks near the start, with the quantity chosen by the player. Unit prices come from the same
// functions quote() uses; the winning run is checked against the real quotes at the end.
function bestRun(world, hull, credits, radius = 70) {
    const w = jsonClone(world);
    setHull(w, hull, credits);
    const gal = ST.galaxy.galaxy(w.seed, w.loc.g);
    const free = ST.ships.cargoFree(w.player, w);
    const sysList = [w.loc.s].concat(ST.galaxy.systemsNear(gal, w.loc.s, radius));
    const docks = [];
    sysList.forEach((s) => ST.galaxy.dockables(gal.systems[s]).forEach((d) => docks.push(d)));
    const states = docks.map((d) => {
        const ctx = core.ctxOf(w, d);
        const m = ST.economy.market(w, d);
        return { d, ctx, m, s: ST.galaxy.parseId(d.id).s };
    });
    let best = { profit: 0 };
    states.forEach((A) => states.forEach((B) => {
        if (A === B || ST.routes.distance(gal, A.s, B.s) > radius) return;
        const cands = A.m.rows.filter((r) => r.available && r.room === 'front' && B.m.goods[r.id].canSell && B.m.goods[r.id].room === 'front')
            .map((r) => ({ cid: r.id, margin: B.m.goods[r.id].sell - r.buy })).filter((x) => x.margin > 0).sort((a, b) => b.margin - a.margin).slice(0, 4);
        cands.forEach((c) => {
            const gA = core.goodState(A.ctx, G.get(c.cid));
            const gB = core.goodState(B.ctx, G.get(c.cid));
            const stockA = core.stockNow(A.ctx, gA);
            const stockB = core.stockNow(B.ctx, gB);
            const spA = core.spreadFor(A.ctx, gA);
            const spB = core.spreadFor(B.ctx, gB);
            const cap = Math.min(free, Math.floor(stockA), 999, Math.floor(3 * gB.S + 20 - stockB));
            let cost = 0;
            let revenue = 0;
            const sells = [];
            for (let k = 0; k < cap; k++) {
                cost += core.buyUnit(A.ctx, gA, stockA - k, spA);
                if (cost > credits) break;
                sells.push(core.sellUnit(B.ctx, gB, stockB + k, spB, 1));
                revenue = sells.reduce((a, b) => a + b, 0);
                if (revenue - cost > best.profit) best = { profit: revenue - cost, q: k + 1, a: A.d.id, b: B.d.id, cid: c.cid, cost };
            }
        });
    }));
    if (best.q) {
        const wa = jsonClone(w);
        dockAt(wa, ST.galaxy.dock(w.seed, best.a));
        const buy = ST.economy.quote(wa, best.a, best.cid, best.q, 'buy');
        assert.equal(buy.total, best.cost, 'the run matches the real buy quote');
    }
    return best;
}

await check('eco-loop-bounded', () => {
    const w = jsonClone(base);
    setHull(w, 'mule', 20000);
    const run = bestRun(w, 'mule', 20000);
    assert.ok(run.profit > 0, 'a profitable route exists');
    const A = ST.galaxy.dock(SEED, run.a);
    const B = ST.galaxy.dock(SEED, run.b);
    const gal = ST.galaxy.galaxy(SEED, w.loc.g);
    const days = ST.routes.jumpDays(ST.routes.distance(gal, ST.galaxy.parseId(run.a).s, ST.galaxy.parseId(run.b).s));
    const profits = [];
    const bankroll = w.player.credits;
    for (let trip = 0; trip < 200; trip++) {
        const before = w.player.credits;
        for (const [dock, side] of [[A, 'buy'], [B, 'sell']]) {
            ST.world.advance(w, days);
            dockAt(w, dock);
            if (side === 'buy') {
                const n = Math.min(run.q, ST.economy.quote(w, dock, run.cid, run.q, 'buy').max);
                if (n > 0) ST.economy.trade(w, dock, run.cid, n, 'buy');
            } else {
                const held = ST.player.cargoQty(w, run.cid);
                const n = Math.min(held, ST.economy.quote(w, dock, run.cid, Math.max(1, held), 'sell').max);
                if (n > 0) ST.economy.trade(w, dock, run.cid, n, 'sell');
            }
        }
        profits.push(w.player.credits - before);
    }
    const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
    const first = profits[0];
    assert.ok(first > 0);
    const late = mean(profits.slice(150, 200));
    assert.ok(late <= first * 0.7, 'repeating the loop erodes the margin: first ' + first + ' vs late ' + late);
    assert.ok(profits.slice(3).every((p) => p <= first * 2), 'no later trip beats a fresh market clearly (market noise only)');
    assert.ok(mean(profits.slice(100, 150)) <= first, 'the steady state does not grow past a fresh market');
    // analytic bound: a market refills by kc x S per day, so the flow of profitable units is bounded
    const gsA = goodAt(base, A, run.cid);
    const gsB = goodAt(base, B, run.cid);
    const rowA = ST.economy.market(base, A).goods[run.cid];
    const rowB = ST.economy.market(base, B).goods[run.cid];
    const rate = gsA.gs.kc * Math.max(gsA.gs.S, gsB.gs.S) * Math.max(0, rowB.sell - rowA.buy + 0.5 * G.get(run.cid).base);
    const total = profits.reduce((x, y) => x + y, 0);
    assert.ok(total <= first + rate * (w.day - 3200) * 1.5, 'total ' + total + ' within the refill bound ' + rate);
    assert.equal(w.player.credits - bankroll, total, 'bookkeeping');
});

await check('eco-hull-ladder', () => {
    const results = [];
    for (let i = 0; i < 10; i++) {
        const seedWorld = ST.world.create({ seed: 'ladder-' + i, scenario: 'trader', name: 'L' });
        const sp = bestRun(seedWorld, 'sparrow', 2000).profit;
        const mu = bestRun(seedWorld, 'mule', 20000).profit;
        const ph = bestRun(seedWorld, 'packhorse', 200000).profit;
        results.push({ sp, mu, ph });
    }
    const mean = (k) => results.reduce((a, r) => a + r[k], 0) / results.length;
    const sp = mean('sp');
    const mu = mean('mu');
    const ph = mean('ph');
    if (process.env.ST_DEBUG) console.log('ladder', sp, mu, ph, mu / sp, ph / mu, (H.get('mule').price - H.get('sparrow').price) / (mu - sp), (H.get('packhorse').price - H.get('mule').price) / (ph - mu));
    assert.ok(mu >= 1.8 * sp, 'mule ' + mu + ' vs sparrow ' + sp);
    assert.ok(ph >= 1.5 * mu, 'packhorse ' + ph + ' vs mule ' + mu);
    assert.ok((H.get('mule').price - H.get('sparrow').price) / (mu - sp) <= 12, 'mule payback');
    assert.ok((H.get('packhorse').price - H.get('mule').price) / (ph - mu) <= 20, 'packhorse payback');
});

await check('eco-bulk-impact', () => {
    const w = bigWorld();
    const d = DOCKS[10];
    dockAt(w, d);
    let tested = 0;
    ['grain', 'machinery', 'spirits'].forEach((cid) => {
        const row = ST.economy.market(w, d).goods[cid];
        if (!row.available || row.stock < 60) return;
        const one = ST.economy.quote(w, d, cid, 1, 'buy');
        const n = Math.floor(Math.min(50 * ST.economy.K.MARKET_SCALE, row.stock, 200));
        const fifty = ST.economy.quote(w, d, cid, n, 'buy');
        assert.ok(one.ok && fifty.ok);
        assert.ok(fifty.total > n * one.total, cid + ': the total for a big lot exceeds n x the price of one (markets are 5x deeper)');
        assert.ok(fifty.last > fifty.first, 'later units cost more');
        tested++;
    });
    assert.ok(tested >= 1, 'at least one bulk good was actually tested');
    const dear = ST.economy.market(w, d).rows.filter((r) => r.available && r.stock >= 12 && G.get(r.id).base >= 1000)[0];
    if (dear) {
        const a = ST.economy.quote(w, d, dear.id, 1, 'buy');
        const lot = Math.floor(Math.min(dear.stock, 10 * ST.economy.K.MARKET_SCALE));
        const b = ST.economy.quote(w, d, dear.id, lot, 'buy');
        assert.ok(b.total > lot * a.total * 1.05, 'luxuries move their price strongly');
    }
});

await check('eco-quote-reasons', () => {
    const w = bigWorld();
    const d = DOCKS.find((x) => !x.services.blackMarket && x.pop >= 4 && x.tech >= 4);
    dockAt(w, d);
    const q = (cid, n, side) => ST.economy.quote(w, d, cid, n, side);
    assert.equal(ST.economy.quote(w, 'g27-s0-b99', 'water', 1, 'buy').reason, 'no_market');
    assert.equal(q('no_such_good', 1, 'buy').reason, 'no_market');
    [0, 1.5, 1000, -3].forEach((n) => assert.equal(q('water', n, 'buy').reason, 'qty'));
    assert.equal(q('dreamdust', 1, 'buy').reason, 'illegal');
    assert.equal(ST.economy.quote(w, synth(d, { tech: 0 }), 'ai_cores', 1, 'buy').reason, 'tech');
    const scarce = ST.economy.market(w, d).rows.filter((r) => r.available && r.stock >= 1 && r.stock < 150).sort((a, b) => a.stock - b.stock)[0];
    assert.ok(scarce, 'a scarce good exists');
    const over = Math.floor(scarce.stock) + 1;
    assert.equal(q(scarce.id, over, 'buy').reason, 'no_stock');
    assert.equal(q(scarce.id, over, 'buy').max, Math.floor(scarce.stock));
    setHull(w, 'sparrow', 1e6);
    assert.equal(q('water', 40, 'buy').reason, 'no_space');
    assert.equal(q('water', 40, 'buy').max, 10);
    w.player.credits = 0;
    assert.equal(q('water', 5, 'buy').reason, 'no_credits');
    assert.equal(q('water', 5, 'buy').max, 0);
    w.player.credits = 30;
    const part = q('water', 5, 'buy');
    assert.ok(part.max >= 1 && part.max < 5, 'max is the affordable amount: ' + part.max);
    assert.ok(q('water', part.max, 'buy').ok && q('water', part.max + 1, 'buy').reason === 'no_credits');
    assert.equal(q('water', 1, 'sell').reason, 'no_cargo');
    w.player.cargo = { grain: { qty: 6, cost: 60, hot: 0, mission: { m1: 4 } } };
    assert.equal(q('grain', 5, 'sell').reason, 'mission_cargo');
    assert.equal(q('grain', 5, 'sell').max, 2);
    assert.equal(q('grain', 2, 'sell').ok, true);
    assert.equal(q('grain', 7, 'sell').reason, 'no_cargo');
    assert.equal(ST.player.cargoQty(w, 'grain'), 2, 'cargoQty counts unmarked units only');
    const big = bigWorld();
    dockAt(big, d);
    const sellable = ST.economy.market(big, d).rows.map((r) => ({ r, gs: goodAt(big, d, r.id).gs }))
        .filter((x) => x.r.canSell && 3 * x.gs.S + 20 - x.r.stock < 200).sort((a, b) => a.r.stock - b.r.stock)[0];
    assert.ok(sellable, 'a market that saturates exists');
    big.player.cargo = { [sellable.r.id]: { qty: 200, cost: 0, hot: 0 } };
    const sat = Math.floor(3 * sellable.gs.S + 20 - sellable.r.stock) + 1;
    assert.equal(ST.economy.quote(big, d, sellable.r.id, sat, 'sell').reason, 'saturated');
    assert.equal(ST.economy.quote(big, d, sellable.r.id, sat, 'sell').max, sat - 1);
    const keep = ST.law;
    ST.law = { contraband: () => ({ water: 'embargo' }) };
    try { assert.equal(ST.economy.quote(w, d, 'water', 1, 'buy').reason, 'embargo'); } finally { if (keep) ST.law = keep; else delete ST.law; }
});

await check('eco-trade-mutates', () => {
    const w = bigWorld();
    const d = DOCKS[30];
    dockAt(w, d);
    const before = jsonClone(w);
    ST.economy.market(w, d);
    ST.economy.quote(w, d, 'grain', 5, 'buy');
    ST.economy.legality(w, d, 'grain');
    ST.economy.priceLevel(w, d, 'grain');
    ST.economy.fuelPrice(w, d);
    eq(w, before, 'queries do not mutate');
    const stock0 = ST.economy.market(w, d).goods.grain.stock;
    const q = ST.economy.quote(w, d, 'grain', 12, 'buy');
    assert.ok(q.ok);
    const r = ST.economy.trade(w, d, 'grain', 12, 'buy');
    assert.equal(r.total, q.total);
    assert.equal(w.player.credits, before.player.credits - q.total);
    assert.equal(w.player.cargo.grain.qty, 12);
    assert.equal(w.player.cargo.grain.cost, q.total);
    near(ST.economy.market(w, d).goods.grain.stock, Math.round(stock0) - 12, 1);
    assert.equal(w.markets[d.id].day, w.day);
    assert.equal(Object.keys(w.markets[d.id].stock).length, 36);
    assert.equal(w.known[27].prices[d.id].day, w.day);
    assert.equal(w.player.stats.trades, 1);
    const sell = ST.economy.trade(w, d, 'grain', 12, 'sell');
    assert.equal(sell.profit, sell.total - q.total);
    assert.equal(w.player.stats.profit, sell.profit);
    assert.equal(w.player.cargo.grain, undefined);
    w.loc.dock = null;
    assert.equal(ST.economy.trade(w, d, 'grain', 1, 'buy').reason, 'not_docked');
    dockAt(w, d);
    const keep = ST.law;
    ST.law = { status: () => ({ state: 'fugitive' }) };
    try { assert.equal(ST.economy.trade(w, d, 'grain', 1, 'buy').reason, 'legal'); } finally { if (keep) ST.law = keep; else delete ST.law; }
});

await check('eco-market-rows-shape', () => {
    const m = ST.economy.market(worldW, DOCKS[55]);
    assert.equal(m.rows.length, 36);
    eq(m.order, G.LIST.map((c) => c.id));
    ['dockId', 'systemId', 'day', 'owner', 'government', 'tax', 'spread', 'backRoom', 'fuel', 'rows', 'goods', 'order'].forEach((k) => assert.ok(k in m, k));
    m.rows.forEach((r, i) => {
        assert.equal(r.id, G.LIST[i].id);
        assert.ok(m.goods[r.id] === r);
        ['stock', 'mid', 'level'].forEach((k) => assert.ok(typeof r[k] === 'number' && Number.isFinite(r[k]) && r[k] >= 0, k));
        ['s0', 'buy', 'sell', 'held', 'avgCost'].forEach((k) => assert.ok(Number.isInteger(r[k]) && r[k] >= 0, k + ' ' + r[k]));
        assert.ok([-1, 0, 1].includes(r.trend) && [-1, 0, 1].includes(r.liked));
        assert.ok(['legal', 'restricted', 'illegal', 'embargo'].includes(r.legal));
        assert.ok(['front', 'back', 'none'].includes(r.room));
        ['canBuy', 'canSell', 'available'].forEach((k) => assert.equal(typeof r[k], 'boolean'));
        assert.ok([null, 'illegal', 'embargo', 'tech', 'no_demand'].includes(r.reason));
        assert.ok(r.event === null || ST.events.KINDS.includes(r.event));
        assert.ok(r.specialty === null || typeof r.specialty.commodity === 'string');
        assert.ok(r.haggled === null || [-1, 0, 1].includes(r.haggled));
        assert.equal(r.available, r.canBuy && r.stock >= 1);
    });
    assert.ok(m.tax >= 0 && m.tax <= 0.12);
    assertJsonSafe(m, 'market');
});

await check('eco-lazy-relax', () => {
    const w = fresh();
    const d = DOCKS[44];
    dockAt(w, d);
    const ctx0 = ctxFor(w, d);
    const stock = {};
    G.LIST.forEach((c) => { stock[c.id] = Math.round(core.goodState(ctx0, c).S0 * 3); });
    w.markets = { [d.id]: { day: w.day, stock } };
    [1, 4, 9, 30].forEach((n) => {
        const w2 = jsonClone(w);
        w2.day += n;
        const ctx = ctxFor(w2, d);
        G.LIST.slice(0, 12).forEach((c) => {
            const gs = core.goodState(ctx, c);
            const target = core.untouchedStock(ctx, gs);
            let s = stock[c.id];
            for (let i = 0; i < Math.floor(w2.day) - Math.floor(w.day); i++) s += (target - s) * gs.kc;
            near(core.stockNow(ctx, gs), Math.max(0, s), 1e-9, c.id + ' after ' + n);
        });
    });
});

await check('eco-untouched-noise', () => {
    [DOCKS[7], DOCKS[70], DOCKS[120]].forEach((d) => {
        G.LIST.forEach((c) => {
            const w = fresh();
            const ctx = ctxFor(w, d);
            const gs = core.goodState(ctx, c);
            gs.ev = 1;
            if (gs.S0 === 0) return;
            let prev = null;
            for (let day = 3200; day < 3300; day += 1) {
                ctx.day = day;
                const v = core.untouchedStock(ctx, gs);
                assert.ok(v >= 0);
                if (prev !== null) assert.ok(Math.abs(v - prev) <= 0.3 * c.vol * gs.S0 * (2 * 1.5 / 7) + 1e-9, 'smooth ' + d.id + ' ' + c.id);
                prev = v;
            }
            ctx.day = 3217.4;
            const again = core.untouchedStock(ctx, gs);
            assert.equal(core.untouchedStock(ctx, gs), again, 'deterministic');
            assert.ok(again >= 0);
        });
    });
});

await check('eco-prune', () => {
    const w = fresh();
    const ids = DOCKS.slice(0, 140).map((d) => d.id);
    const ctxStock = (id, factor) => {
        const ctx = ctxFor(w, id);
        const stock = {};
        G.LIST.forEach((c) => { const gs = core.goodState(ctx, c); stock[c.id] = Math.round(Math.max(core.untouchedStock(ctx, gs), gs.S) * factor); });
        return stock;
    };
    // converged: stock at the untouched curve is dropped at once
    w.markets = { [ids[0]]: { day: w.day, stock: ctxStock(ids[0], 1) } };
    const c0 = ctxFor(w, ids[0]);
    G.LIST.forEach((c) => { w.markets[ids[0]].stock[c.id] = Math.round(core.untouchedStock(c0, core.goodState(c0, c))); });
    w.markets[ids[1]] = { day: w.day - 5, stock: ctxStock(ids[1], 4) };
    w.markets[ids[2]] = { day: w.day - 61, stock: ctxStock(ids[2], 4) };
    ST.economy.advance(w, w.day - 1, w.day);
    assert.equal(w.markets[ids[0]], undefined, 'converged entry dropped');
    assert.ok(w.markets[ids[1]], 'young deviating entry kept');
    assert.equal(w.markets[ids[2]], undefined, 'entry older than 60 days dropped');
    // soft cap: oldest entries of at least 20 days go first, younger ones always survive
    w.markets = {};
    ids.slice(0, 90).forEach((id, i) => { w.markets[id] = { day: w.day - (i < 40 ? 3 : 25 + (i % 10)), stock: ctxStock(id, 4) }; });
    ST.economy.advance(w, w.day - 1, w.day);
    const left = Object.keys(w.markets);
    assert.ok(left.length <= 80 && left.length >= 40, 'soft cap ' + left.length);
    ids.slice(0, 40).forEach((id) => assert.ok(w.markets[id], 'young entry kept'));
    // hard cap
    w.markets = {};
    ids.slice(0, 130).forEach((id, i) => { w.markets[id] = { day: w.day - 1 - (i % 5), stock: ctxStock(id, 4) }; });
    ST.economy.advance(w, w.day - 1, w.day);
    assert.ok(Object.keys(w.markets).length <= 120, 'hard cap');
    w.merchants = { [ids[0]]: { mood: 0.9, day: w.day - 3, haggled: {} }, [ids[1]]: { mood: ST.npc.mood0(w, ids[1]), day: w.day - 3, haggled: {} } };
    ST.economy.advance(w, w.day - 1, w.day);
    assert.ok(w.merchants[ids[0]] === undefined || Math.abs(ST.npc.mood(w, ids[0]) - ST.npc.mood0(w, ids[0])) >= 0.02);
    assert.equal(w.merchants[ids[1]], undefined, 'a mood back at its base is dropped');
});

// ---- economy: legality, haggling, snapshots ----------------------------------------------------

function lawStub() {
    const state = { crimes: [], status: 'clean' };
    const THEO = { small_arms: 'restricted', munitions: 'restricted', spirits: 'restricted', dreamdust: 'illegal', combat_drones: 'embargo' };
    const OPEN = { dreamdust: 'restricted' };
    return {
        state,
        contraband: (world, fk, gov) => Object.assign({}, gov === 'theocracy' ? THEO : gov === 'anarchy' || gov === 'pirate' ? {} : gov === 'commune' ? OPEN : { small_arms: 'restricted' }),
        jurisdiction: (world, systemId) => {
            const p = ST.galaxy.parseId(systemId);
            const st = world.diplo[p.g] || ST.diplomacy.init(world.seed, p.g);
            const sys = ST.galaxy.system(world.seed, p.g, p.s);
            let best = null;
            sys.bodies.forEach((b) => { if (b.dock && (!best || b.dock.pop > best.pop)) best = b.dock; });
            return { factionKey: ST.diplomacy.ownerKey(world.seed, st, p.s), government: best ? best.government : 'anarchy', security: 2 };
        },
        status: () => ({ state: state.status, fine: 0, bounty: 0, crimes: 0 }),
        crime: (world, fk, type, opts) => { state.crimes.push({ fk, type, opts }); return { counted: true }; }
    };
}

await check('eco-legality-from-law', () => {
    const keep = ST.law;
    const law = lawStub();
    ST.law = law;
    try {
        const w = fresh();
        const r = RNG.stream('legality');
        for (let i = 0; i < 200; i++) {
            const d = r.pick(DOCKS);
            const c = r.pick(G.LIST);
            const jur = law.jurisdiction(w, d.systemId);
            const want = law.contraband(w, jur.factionKey, jur.government)[c.id] || c.legal;
            assert.equal(ST.economy.legalState(w, jur.factionKey, jur.government, c.id), want);
            const l = ST.economy.legality(w, d, c.id);
            assert.equal(l.state, want);
            assert.ok(['front', 'back', 'none'].includes(l.room));
            if (l.room === 'back') assert.ok(d.services.blackMarket, 'back room needs a black market');
            if (!d.services.blackMarket) assert.notEqual(l.room, 'back');
            assert.equal(l.black, l.room === 'back');
            if (want === 'legal') assert.equal(l.room, 'front');
            if (want === 'embargo') assert.ok(l.room !== 'front');
            assert.equal(l.canBuy, l.room !== 'none' && ST.economy.market(w, d).goods[c.id].s0 > 0);
        }
    } finally { if (keep) ST.law = keep; else delete ST.law; }
});

await check('eco-front-never-contraband', () => {
    const keep = ST.law;
    ST.law = lawStub();
    try {
        const w = fresh();
        let fronts = 0;
        [27, 3, 40].forEach((g) => {
            const gal = ST.galaxy.galaxy(SEED, g);
            w.loc.g = g;
            gal.systems.slice(0, 40).forEach((sys) => {
                const docks = ST.galaxy.dockables(sys);
                if (docks.length < 2) return;
                const jur = ST.law.jurisdiction(w, sys.id);
                G.LIST.forEach((c) => {
                    const l = docks.map((d) => ST.economy.legality(w, d, c.id));
                    l.forEach((x, i) => {
                        assert.equal(x.state, l[0].state, 'one legality per system');
                        assert.equal(x.room === 'front', l[0].room === 'front', 'front-ness is shared by every dock of the system');
                        if (x.room !== 'front') return;
                        fronts++;
                        const lawful = x.state === 'legal' || (x.state === 'restricted' && (['anarchy', 'pirate'].includes(jur.government) || ST.law.contraband(w, jur.factionKey, jur.government)[c.id] !== 'restricted')) ||
                            (x.state === 'illegal' && ['anarchy', 'pirate'].includes(jur.government));
                        assert.ok(lawful, docks[i].id + ' ' + c.id + ' ' + x.state + ' ' + jur.government);
                    });
                });
            });
        });
        assert.ok(fronts > 1000);
    } finally { if (keep) ST.law = keep; else delete ST.law; }
});

await check('eco-haggle-moves-minimum-spread', () => {
    // at a dock whose base spread sits on the 0.02 minimum a won haggle still lowers the buy and raises the sell price
    const K = ST.economy.K;
    const withHaggle = (d, cid, h) => {
        const w = bigWorld();
        dockAt(w, d);
        w.merchants = { [d.id]: { mood: 0, day: w.day, haggled: h === undefined ? {} : { [cid]: h } } };
        return w;
    };
    let tested = 0;
    DOCKS.some((d) => {
        const w0 = withHaggle(d, 'art');
        const ctx0 = ctxFor(w0, d);
        if (ctx0.spreadRaw >= K.SPREAD_MIN) return false;
        const m0 = ST.economy.market(w0, d);
        const row = m0.rows.find((r) => r.room === 'front' && r.available && r.canSell && r.mid > 300);
        if (!row) return false;
        const cid = row.id;
        const sp = (h) => { const w = withHaggle(d, cid, h); const c = ctxFor(w, d); return core.spreadFor(c, core.goodState(c, G.get(cid))); };
        near(sp(undefined), K.SPREAD_MIN, 1e-12, 'base spread at the minimum');
        near(sp(1), K.HAGGLE_FLOOR, 1e-12, 'won haggle sits on the floor');
        near(sp(-1), K.SPREAD_MIN + 0.03, 1e-12, 'insult adds 0.03 to the clamped base');
        near(sp(0), K.SPREAD_MIN, 1e-12, 'same changes nothing');
        const won = ST.economy.market(withHaggle(d, cid, 1), d).goods[cid];
        const ins = ST.economy.market(withHaggle(d, cid, -1), d).goods[cid];
        assert.ok(won.buy < row.buy && won.sell > row.sell, 'won: buy ' + won.buy + ' < ' + row.buy + ', sell ' + won.sell + ' > ' + row.sell);
        assert.ok(ins.buy > row.buy && ins.sell < row.sell, 'insult worsens both sides');
        assert.ok(won.buy >= won.sell + 1, 'buy stays above sell');
        // no money pump: buying and selling one unit at the same market in one visit still loses money
        [1, 5].forEach((q) => {
            const w = withHaggle(d, cid, 1);
            const before = w.player.credits;
            assert.ok(ST.economy.trade(w, d, cid, q, 'buy').ok);
            assert.ok(ST.economy.trade(w, d, cid, q, 'sell').ok);
            assert.ok(w.player.credits < before, 'round trip x' + q + ': ' + w.player.credits + ' vs ' + before);
        });
        tested++;
        return true;
    });
    assert.equal(tested, 1, 'a dock at the minimum spread exists');
});

await check('eco-haggle-once-seeded', () => {
    const w = fresh();
    const d = DOCKS[22];
    dockAt(w, d);
    const r1 = ST.economy.haggle(w, d, 'grain');
    assert.ok(r1.ok && ['better', 'same', 'insult'].includes(r1.outcome));
    assert.ok(r1.text && r1.text.key.startsWith('startrader.npc.merchant.haggle_' + r1.outcome));
    assert.equal(ST.economy.haggle(w, d, 'grain').reason, 'done');
    const copy = jsonClone(base);
    dockAt(copy, d);
    eq(ST.economy.haggle(copy, d, 'grain'), r1, 'identical after a copy');
    w.loc.dock = null;
    assert.equal(ST.economy.haggle(w, d, 'tools').reason, 'not_docked');
    const row = (world) => ST.economy.market(world, d).goods.grain.haggled;
    assert.equal(row(w), r1.outcome === 'better' ? 1 : r1.outcome === 'insult' ? -1 : 0);
    // distribution over 3000 (dock, commodity, day) rolls against the TEMPER_INFO numbers
    const byTemper = {};
    DOCKS.forEach((x) => { const t = ST.npc.merchant(SEED, x).temper; if (!byTemper[t]) byTemper[t] = x; });
    SP.TEMPERS.forEach((t) => {
        const dk = byTemper[t];
        const info = SP.TEMPER_INFO[t];
        const counts = { better: 0, same: 0, insult: 0 };
        let better = 0;
        let insult = 0;
        const N = 1000;
        for (let i = 0; i < N; i++) {
            const world = fresh();
            world.day = 3200 + i;
            dockAt(world, dk);
            world.merchants = {};
            const mood = ST.npc.mood(world, dk.id);
            const owner = ST.economy.core.jurisdiction(world, dk.systemId).owner;
            const rep = owner ? ST.player.rep(world, owner) : 0;
            better = util.clamp(info.haggleWin + 0.15 * mood + (rep >= 50 ? 0.05 : 0), 0, 1);
            insult = util.clamp(info.haggleInsult - 0.10 * mood, 0, 1);
            if (better + insult > 1) { const s = better + insult; better /= s; insult /= s; }
            counts[ST.economy.haggle(world, dk, G.LIST[i % 36].id).outcome]++;
        }
        near(counts.better / N, better, 0.04, t + ' better share');
        near(counts.insult / N, insult, 0.04, t + ' insult share');
    });
});

await check('economy-haggle-odds-match', () => {
    // the outcome class equals the classification of the haggle stream's u against haggleOdds, for many goods and docks
    let n = 0;
    const words = {};
    for (let i = 0; i < 60; i++) {
        const w = fresh();
        const d = DOCKS[i % DOCKS.length];
        const cid = G.LIST[i % 36].id;
        w.day = 3300 + i;
        dockAt(w, d);
        const o = ST.economy.haggleOdds(w, d, cid);
        assert.ok(o && Math.abs(o.better + o.insult + o.same - 1) < 1e-9, 'odds sum to 1');
        words[o.word] = true;
        assert.equal(o.word, o.insult >= 0.35 ? 'risky' : o.better >= 0.55 ? 'good' : o.better >= 0.35 ? 'fair' : 'poor');
        const u = ST.rng.stream(w.seed, 'haggle', d.id, Math.floor(w.day), cid).next();
        const want = u < o.better ? 'better' : u < o.better + o.insult ? 'insult' : 'same';
        assert.equal(ST.economy.haggle(w, d, cid).outcome, want);
        n++;
    }
    assert.equal(n, 60);
    assert.equal(ST.economy.haggleOdds(fresh(), DOCKS[0], 'nonsense'), null);
    // golden values worked out by hand from the formula (better = win + 0.15 mood + 0.05 at standing >= 50, insult = base - 0.10 mood)
    const realCtx = ST.economy.core.ctxOf;
    try {
        const golden = [
            ['greedy', 0, 0, 0.20, 0.20, 'poor'],
            ['naive', 0.5, 60, 0.725, 0, 'good'],
            ['hothead', -0.5, 0, 0.275, 0.45, 'risky'],
            ['jovial', 0, 0, 0.45, 0.08, 'fair'],
            ['generous', 1, 50, 0.75, 0, 'good']
        ];
        golden.forEach(([temper, mood, repOwner, better, insult, word]) => {
            ST.economy.core.ctxOf = () => ({ merch: { temper }, mood, repOwner });
            const w = fresh();
            dockAt(w, DOCKS[0]);
            const o = ST.economy.haggleOdds(w, DOCKS[0], G.LIST[0].id);
            assert.ok(Math.abs(o.better - better) < 1e-9, temper + ' better ' + o.better);
            assert.ok(Math.abs(o.insult - insult) < 1e-9, temper + ' insult ' + o.insult);
            assert.ok(Math.abs(o.same - (1 - better - insult)) < 1e-9, temper + ' same ' + o.same);
            assert.equal(o.word, word, temper + ' word');
        });
    } finally {
        ST.economy.core.ctxOf = realCtx;
    }
});

await check('eco-hot-goods', () => {
    const keep = ST.law;
    const law = lawStub();
    ST.law = law;
    try {
        const probe = fresh();
        const govOf = (x) => law.jurisdiction(probe, x.systemId);
        const d = DOCKS.find((x) => govOf(x).factionKey && !['anarchy', 'pirate'].includes(govOf(x).government) && x.pop >= 5);
        const rough = DOCKS.find((x) => ['anarchy', 'pirate'].includes(govOf(x).government) && x.pop >= 3);
        const price = (dock, hot) => {
            const w = bigWorld();
            dockAt(w, dock);
            const cid = ST.economy.market(w, dock).rows.find((r) => r.canSell && r.room === 'front' && r.sell > 40).id;
            w.player.cargo = { [cid]: { qty: 20, cost: 0, hot: hot ? 20 : 0 } };
            return { q: ST.economy.quote(w, dock, cid, 1, 'sell'), cid, w };
        };
        const hot = price(d, true);
        const clean = price(d, false);
        assert.equal(hot.q.hotQty, 1);
        assert.equal(clean.q.hotQty, 0);
        near(hot.q.total / clean.q.total, 0.6, 0.05, 'hot units pay 0.6 on a lawful front counter');
        const sec = ST.diplomacy.security(SEED, hot.w.diplo[27], ST.galaxy.parseId(d.id).s);
        near(hot.q.reportChance, Math.min(0.5, 0.25 + 0.05 * sec), 1e-9);
        assert.equal(clean.q.reportChance, 0);
        const rh = price(rough, true);
        const rc = price(rough, false);
        near(rh.q.total / rc.q.total, 0.9, 0.06, 'hot units pay 0.9 at an anarchy dock');
        assert.equal(rh.q.reportChance, 0, 'no report at an anarchy dock');
        let reported = null;
        for (let day = 0; day < 60 && !reported; day++) {
            const world = bigWorld();
            world.day = 3200 + day;
            dockAt(world, d);
            world.player.cargo = { [hot.cid]: { qty: 20, cost: 0, hot: 20 } };
            law.state.crimes.length = 0;
            const res = ST.economy.trade(world, d, hot.cid, 5, 'sell');
            if (res.reported) reported = { crime: law.state.crimes[0], total: res.total };
        }
        assert.ok(reported, 'a report happens within 60 days');
        assert.equal(reported.crime.type, 'hot_goods');
        assert.equal(reported.crime.opts.value, reported.total, 'value = credits paid for the hot units');
        assert.equal(reported.crime.opts.dockId, d.id);
    } finally { if (keep) ST.law = keep; else delete ST.law; }
});

await check('eco-specialty-units', () => {
    const origin = DOCKS.find((d) => d.specialties.length && d.pop >= 4);
    const sp = origin.specialties[0];
    const w = bigWorld();
    dockAt(w, origin);
    const row = ST.economy.market(w, origin).goods[sp.commodity];
    assert.ok(row.specialty && row.specialty.commodity === sp.commodity, 'the row names the specialty');
    assert.ok(row.available, 'the specialty is on sale at home');
    const bought = ST.economy.trade(w, origin, sp.commodity, 8, 'buy');
    assert.equal(bought.ok, true, bought.reason);
    eq(w.player.cargo[sp.commodity].spec, { [origin.id]: 8 });
    // sold in the same system the units earn no bonus; in another system they do
    const originSys = ST.galaxy.parseId(origin.id).s;
    const gal = ST.galaxy.galaxy(SEED, 27);
    const there = DOCKS.find((d) => ST.galaxy.parseId(d.id).s !== originSys && ST.economy.market(w, d).goods[sp.commodity].canSell && ST.economy.market(w, d).goods[sp.commodity].room === 'front');
    assert.ok(there && gal);
    const local = ST.economy.quote(w, origin, sp.commodity, 8, 'sell');
    assert.equal(local.specQty, 0);
    const away = jsonClone(w);
    dockAt(away, there);
    const bonus = ST.economy.quote(away, there, sp.commodity, 8, 'sell');
    assert.equal(bonus.specQty, 8);
    const plain = jsonClone(away);
    delete plain.player.cargo[sp.commodity].spec;
    const flat = ST.economy.quote(plain, there, sp.commodity, 8, 'sell');
    assert.ok(bonus.total > flat.total, 'the specialty bonus raises the price: ' + bonus.total + ' vs ' + flat.total);
    assert.ok(bonus.total <= Math.ceil(flat.total * 1.61), 'the bonus is capped at 60 %');
    const sold = ST.economy.trade(away, there, sp.commodity, 5, 'sell');
    assert.equal(sold.ok, true);
    eq(away.player.cargo[sp.commodity].spec, { [origin.id]: 3 }, 'spec units leave first');
    assert.equal(away.player.cargo[sp.commodity].qty, 3);
});

await check('wpc-text-keys', () => {
    const frag = readFragment('c');
    const codes = ['no_credits', 'no_space', 'no_stock', 'no_cargo', 'no_market', 'no_demand', 'qty', 'illegal', 'embargo', 'tech', 'rep', 'legal', 'service', 'stock', 'saturated',
        'slot', 'index', 'item', 'max', 'empty', 'full', 'not_fitted', 'not_docked', 'not_ready', 'docked', 'range', 'fuel', 'same', 'no_gate', 'refused', 'done', 'debt', 'limit',
        'livery', 'partial', 'mission_cargo', 'ironman', 'in_flight', 'quota', 'json', 'format', 'version', 'too_big', 'invalid'];
    ['trader', 'smuggler', 'hunter', 'pirate'].forEach((sc) => ['name', 'desc', 'perk'].forEach((k) => assert.equal(typeof frag['startrader.scenario.' + sc + '.' + k], 'string', sc + k)));
    assert.equal(codes.length, 44);
    codes.forEach((c) => assert.equal(typeof frag['startrader.reason.' + c], 'string', c));
    const all = {};
    ['a', 'b', 'c', 'd', 'e', 'f1', 'f2', 'g1', 'g2', 'h', 'i', 'j', 'k1', 'k2', 'l'].forEach((f) => { try { Object.assign(all, readFragment(f)); } catch (e) { /* not delivered yet */ } });
    const w = ST.world.create({ seed: SEED, scenario: 'smuggler', name: 'Texts' });
    for (let i = 0; i < 40; i++) ST.world.advance(w, 7);
    ST.player.loan(w, 100);
    ST.player.repay(w, 50);
    const keys = new Set();
    const walk = (v) => {
        if (!v || typeof v !== 'object') return;
        if (typeof v.key === 'string' && v.key.startsWith('startrader.')) {
            keys.add(v.key);
            if (v.params) walk(v.params);
            return;
        }
        Object.values(v).forEach(walk);
    };
    walk(w.log);
    walk(w.news);
    assert.ok(keys.size >= 3);
    keys.forEach((k) => assert.ok(all[k] !== undefined, 'no English text for ' + k));
    ['start.trader', 'start.smuggler', 'start.hunter', 'start.pirate', 'docked', 'arrived', 'launched', 'jumped', 'strain', 'gate', 'charter', 'loan', 'repay', 'insured', 'ship_bought',
        'item_bought', 'emergency_fuel', 'death.rescued', 'death.pod', 'death.dead', 'death.gameover'].forEach((k) => assert.equal(typeof frag['startrader.log.' + k], 'string', k));
});

await check('eco-best-known', () => {
    const w = fresh();
    w.known = { 27: { visited: [], prices: {} }, 3: { visited: [1], prices: { 'g3-s2-b1': { day: 3199, buy: { water: 1 }, sell: { water: 2 } } } } };
    const ids = DOCKS.slice(0, 50).map((d) => d.id);
    ids.forEach((id, i) => { w.known[27].prices[id] = { day: w.day - (i % 30), buy: { water: 10 + (i % 7) }, sell: { water: 5 + (i % 11) } }; });
    const buy = ST.economy.bestKnown(w, 'water', 'buy');
    const sell = ST.economy.bestKnown(w, 'water', 'sell');
    assert.equal(buy.length, 5);
    for (let i = 1; i < 5; i++) assert.ok(buy[i].price >= buy[i - 1].price && sell[i].price <= sell[i - 1].price);
    assert.equal(buy[0].price, 10);
    assert.equal(sell[0].price, 15);
    assert.ok(buy.every((e) => e.age === w.day - e.day && e.stale === e.age > 20 && typeof e.distance === 'number' && typeof e.s === 'number'));
    for (let i = 1; i < 5; i++) if (buy[i].price === buy[i - 1].price) assert.ok(buy[i].day <= buy[i - 1].day, 'ties go to the younger entry');
    eq(ST.economy.bestKnown(w, 'ore', 'buy'), []);
    // remember caps: 40 docks per galaxy, price maps for 4 galaxies
    const w2 = fresh();
    DOCKS.slice(0, 60).forEach((d, i) => { w2.day += 1; ST.economy.remember(w2, d); });
    assert.equal(Object.keys(w2.known[27].prices).length, 40);
    assert.ok(w2.known[27].prices[DOCKS[59].id] && !w2.known[27].prices[DOCKS[0].id], 'the oldest snapshot goes first');
    const w3 = fresh();
    [1, 2, 3, 4, 5].forEach((g) => { w3.known[g] = { visited: [0], prices: { ['g' + g + '-s0-b0']: { day: 3000 + g, buy: {}, sell: {} } } }; });
    ST.economy.remember(w3, DOCKS[0]);
    const withPrices = Object.keys(w3.known).filter((k) => Object.keys(w3.known[k].prices).length);
    assert.equal(withPrices.length, 4);
    assert.ok(withPrices.includes('27'));
    assert.equal(Object.keys(w3.known[1].prices).length, 0, 'the oldest galaxy keeps visited only');
    eq(w3.known[1].visited, [0]);
});

await check('eco-fuel-price', () => {
    for (let i = 0; i < 120; i++) {
        const d = DOCKS[(i * 7) % DOCKS.length];
        const p = ST.economy.fuelPrice(worldW, d);
        assert.ok(Number.isInteger(p) && p >= 2 && p <= 75, d.id + ' ' + p);
        assert.equal(ST.economy.market(worldW, d).fuel, p);
    }
    const rough = DOCKS.find((d) => d.government === 'anarchy' || d.government === 'pirate');
    if (rough) assert.ok(ST.economy.fuelPrice(worldW, rough) >= 2);
});

// ---- events ------------------------------------------------------------------------------------

await check('events-deterministic', () => {
    const w1 = fresh();
    const gal = ST.galaxy.galaxy(SEED, 27);
    const sys = gal.systems.slice(0, 30);
    const run = (w) => sys.map((s) => ST.events.active(w, s.id).concat(ST.events.upcoming(w, s.id, 30)));
    const a = run(w1);
    ST.events.clearCache();
    const b = run(fresh());
    eq(a, b);
    const d = DOCKS[18];
    const f0 = ST.events.factor(w1, d, 'water');
    ST.events.roll(w1, w1.day - 5, w1.day);
    ST.events.roll(w1, w1.day, w1.day + 100);
    assert.equal(ST.events.factor(w1, d, 'water'), f0, 'roll does not change factors');
    assert.ok(a.flat().length > 0, 'the timeline has events');
});

await check('events-durations-factors', () => {
    const w = fresh();
    const gal = ST.galaxy.galaxy(SEED, 27);
    const DUR = { shortage: [5, 15], surplus: [5, 15], festival: [5, 8], plague: [10, 30], strike: [5, 12], boom: [15, 30], blockade: [5, 12] };
    const seen = {};
    for (let day = 3200; day < 3565; day += 15) {
        w.day = day;
        gal.systems.slice(0, 40).forEach((s) => ST.events.upcoming(w, s.id, 30).forEach((ev) => {
            seen[ev.id] = ev;
        }));
    }
    const list = Object.values(seen);
    assert.ok(list.length > 60, 'enough events: ' + list.length);
    list.forEach((ev) => {
        const [lo, hi] = DUR[ev.kind];
        assert.ok(ev.end - ev.start >= lo && ev.end - ev.start <= hi, ev.id + ' ' + ev.kind + ' ' + (ev.end - ev.start));
        assert.equal(ev.source, 'seed');
        assert.ok((ev.kind === 'shortage' || ev.kind === 'surplus') === (ev.commodity !== null));
        assert.ok((ev.kind === 'blockade') === (ev.dock === null));
        assert.match(ev.id, /^e27-\d+-\d+-[01]$/);
    });
    const kinds = new Set(list.map((e) => e.kind));
    assert.ok(kinds.size >= 6, 'kinds seen: ' + Array.from(kinds));
    let min = Infinity;
    let max = 0;
    for (let day = 3200; day < 3500; day += 7) {
        w.day = day;
        DOCKS.slice(0, 80).forEach((d) => {
            const fx = ST.events.effects(w, d);
            G.LIST.forEach((c) => { min = Math.min(min, fx.factor[c.id]); max = Math.max(max, fx.factor[c.id]); });
        });
    }
    assert.ok(min >= 0.4 && max <= 2.5 && max > 1.2, 'factor range ' + min + '..' + max);
    // shortage and surplus factors
    const sh = list.find((e) => e.kind === 'shortage');
    const su = list.find((e) => e.kind === 'surplus');
    w.day = sh.start + 0.5;
    assert.ok(ST.events.factor(w, sh.dock, sh.commodity) >= 1.69);
    w.day = su.start + 0.5;
    assert.ok(ST.events.factor(w, su.dock, su.commodity) <= 0.61);
});

await check('events-war-effect', () => {
    const w = fresh();
    const gal = ST.galaxy.galaxy(SEED, 27);
    const st = w.diplo[27];
    st.wars = [];
    const sysIdx = st.owners.findIndex((o) => o >= 0);
    const target = ST.galaxy.dockables(gal.systems[sysIdx])[0];
    const own = st.owners[sysIdx];
    const foe = (own + 1) % gal.factions.length;
    const calm = ST.events.effects(w, target);
    st.wars = [{ a: own, b: foe, since: 300, exhaustion: 0 }];
    const war = ST.events.effects(w, target);
    const front = ST.diplomacy.frontline(SEED, st, sysIdx) ? 1.15 : 1;
    const ratio = (cid) => war.factor[cid] / calm.factor[cid];
    near(ratio('munitions'), 1.5 * front, 0.001, 'munitions x1.5');
    near(ratio('medicine'), 1.3 * front, 0.001, 'medicine x1.3');
    near(ratio('art'), 0.85 * front, 0.001, 'luxury x0.85');
    assert.equal(war.kind.munitions, 'war_demand');
    near(ratio('dreamdust'), 1, 1e-9, 'illegal goods are untouched');
    st.wars[0].exhaustion = 100;
    const tired = ST.events.effects(w, target);
    near(tired.factor.munitions / war.factor.munitions, (1 + 0.5 * 0.4) / 1.5, 0.001, 'exhaustion 100 shrinks the effect to w = 0.4');
    st.wars[0].exhaustion = 50;
    const half = ST.events.effects(w, target);
    assert.ok(half.factor.munitions < war.factor.munitions && half.factor.munitions > tired.factor.munitions);
    ST.events.roll(w, w.day, w.day);
    assert.ok(w.events.some((e) => e.kind === 'war_demand' && e.source === 'diplo' && e.end === null && e.id === 'war:27:' + own + '-' + foe));
    assert.ok(ST.events.active(w, gal.systems[sysIdx].id).some((e) => e.kind === 'war_demand'));
});

await check('events-war-news', () => {
    const w = fresh();
    const gal = ST.galaxy.galaxy(SEED, 27);
    const st = w.diplo[27];
    st.wars = [];
    ST.events.roll(w, w.day, w.day);
    w.news = [];
    const own = st.owners[w.loc.s] >= 0 ? st.owners[w.loc.s] : st.owners.find((o) => o >= 0);
    const foe = (own + 1) % gal.factions.length;
    st.wars = [{ a: own, b: foe, since: 300, exhaustion: 0 }];
    const isWar = (n) => n.kind === 'war_demand';
    const first = ST.events.roll(w, w.day, w.day + 1).filter(isWar);
    assert.equal(first.length, 1, 'one start item');
    assert.equal(first[0].text.key, 'startrader.news.war_demand');
    assert.equal(ST.events.roll(w, w.day, w.day + 1).filter(isWar).length, 0, 'not repeated while the war runs');
    assert.equal(w.news.filter(isWar).length, 1);
    assert.ok(ST.events.rumour(w, w.loc.dock).length > 0);
    st.wars = [];
    const end = ST.events.roll(w, w.day, w.day + 1).filter(isWar);
    assert.equal(end.length, 1, 'one end item');
    assert.equal(end[0].text.key, 'startrader.news.war_demand.end');
    assert.equal(ST.events.roll(w, w.day, w.day + 1).filter(isWar).length, 0, 'the end is published once');
    assert.ok(!Object.keys(w.flags).some((k) => k.startsWith('warNews.')), 'flag cleared');
    assert.equal(ST.save.import(ST.save.export(w)).ok, true);
});

await check('events-news-no-doubled-place-name', () => {
    const fragC = readFragment('c');
    const render = (t) => {
        assert.ok(typeof fragC[t.key] === 'string', 'English text for ' + t.key);
        return fragC[t.key].replace(/\{(\w+)\}/g, (m, name) => (typeof t.params[name] === 'string' ? t.params[name] : '?'));
    };
    const w = fresh();
    const gal = ST.galaxy.galaxy(SEED, 27);
    const st = w.diplo[27];
    // no generated system of this galaxy is bare, so one owned system is made bare for the check (its bodies report no dockable one)
    const bare = st.owners.findIndex((o, i) => o >= 0 && i !== w.loc.s);
    assert.ok(bare >= 0);
    const realDockables = ST.galaxy.dockables;
    ST.galaxy.dockables = (s) => (s === gal.systems[bare] ? [] : realDockables(s));
    try {
    const own = st.owners[bare];
    st.wars = [{ a: own, b: (own + 1) % gal.factions.length, since: 300, exhaustion: 0 }];
    w.loc.s = bare;
    w.news = [];
    const news = ST.events.roll(w, w.day, w.day + 1).filter((n) => n.kind === 'war_demand' && n.text.key.indexOf('.end') < 0);
    assert.ok(news.length >= 1);
    const bareNews = news.find((n) => n.text.key === 'startrader.news.war_demand.system');
    assert.ok(bareNews, 'a system without a dock has its own text');
    assert.ok(!('dock' in bareNews.text.params));
    // 200 generated news items and rumours, with and without a dock, never name a place twice
    const texts = news.map((n) => n.text);
    const here = w.loc.dock;
    let sawBare = false;
    for (let d = 0; d < 200; d++) {
        w.day = 3200 + d;
        ST.events.rumour(w, here).forEach((r) => {
            texts.push(r.text);
            if (r.text.key === 'startrader.rumour.event.war_demand.system') sawBare = true;
        });
    }
    w.news.forEach((n) => texts.push(n.text));
    assert.ok(sawBare, 'the dockless war rumour shows up');
    assert.ok(texts.length >= 200);
    texts.forEach((t) => {
        if (!t || typeof t.key !== 'string' || !(t.key in fragC)) return;
        // a template with {dock} and {system} reads 'X (X)' when both hold the same name
        const p = t.params || {};
        assert.ok(!(fragC[t.key].indexOf('{dock}') >= 0 && typeof p.dock === 'string' && p.dock === p.system), 'doubled place name: ' + render(t));
    });
    } finally { ST.galaxy.dockables = realDockables; }
});

await check('events-news-dedupe', () => {
    const w = fresh();
    w.news = [];
    w.day = 3300;
    const first = ST.events.roll(w, 3290, 3300);
    const n = w.news.length;
    assert.ok(first.length <= 6);
    const again = ST.events.roll(w, 3290, 3300);
    assert.equal(again.length, 0);
    assert.equal(w.news.length, n);
    for (let i = 0; i < 100; i++) ST.events.pushNews(w, { kind: 'dlg.news', text: util.text('startrader.news.shortage', {}) });
    assert.equal(w.news.length, 60);
    assert.equal(ST.events.pushNews(w, { id: w.news[0].id, kind: 'x', text: util.text('startrader.news.shortage', {}) }), false);
    const seq = w.flags.newsSeq;
    ST.events.pushNews(w, { kind: 'dlg.news', text: util.text('startrader.news.shortage', {}) });
    assert.equal(w.flags.newsSeq, seq + 1);
    assert.equal(ST.events.onDiplomacy(w, Array.from({ length: 14 }, (v, i) => ({ id: 'g27-d' + i, day: 3300, g: 27, kind: 'diplo.war', text: util.text('startrader.news.diplo.war.0', {}), art: 'war' }))), 10);
    assert.equal(w.news[0].id, 'dip:27:g27-d13');
    assert.equal(w.news[0].art, 'war');
    assert.equal(ST.events.onDiplomacy(w, [{ id: 'g27-d13', day: 3300, g: 27, kind: 'diplo.war', text: util.text('startrader.news.diplo.war.0', {}), art: 'war' }]), 0);
    assert.ok(w.news.length <= 60);
    w.news.forEach((x) => assertJsonSafe(x, 'news'));
});

await check('events-rumour-false-share', () => {
    let total = 0;
    let lies = 0;
    let checkedFalse = 0;
    for (let i = 0; i < 900; i++) {
        const w = fresh();
        w.day = 3200 + i;
        const d = DOCKS[(i * 11) % DOCKS.length];
        w.loc.s = ST.galaxy.parseId(d.id).s;
        const rs = ST.events.rumour(w, d);
        assert.ok(rs.length >= 1 && rs.length <= 3);
        eq(ST.events.rumour(w, d), rs, 'stable for the day');
        rs.forEach((r) => {
            total++;
            assert.ok(['event', 'price', 'pirates'].includes(r.kind));
            assert.match(r.text.key, /^startrader\.rumour\.(event\.[a-z_]+|price|cheap|pirates)$/);
            if (!r.truth) {
                lies++;
                if (r.kind === 'event') {
                    const kind = r.text.key.split('.').pop();
                    const near = ST.events.active(w, r.systemId).concat(ST.events.upcoming(w, r.systemId, 10));
                    assert.ok(!near.some((e) => e.kind === kind), 'a false rumour has no matching event');
                    checkedFalse++;
                }
            }
        });
        if (total > 2000) break;
    }
    assert.ok(total >= 1500);
    near(lies / total, 0.25, 0.04, 'false share');
    assert.ok(checkedFalse > 20);
});

// ---- npc ---------------------------------------------------------------------------------------

await check('npc-merchant-deterministic', () => {
    const frag = readFragment('c');
    DOCKS.slice(0, 80).forEach((d) => {
        const a = ST.npc.merchant(SEED, d);
        ST.npc.clearCache();
        const b = ST.npc.merchant(SEED, d.id);
        eq(a, b);
        assert.ok(SP.TEMPERS.includes(a.temper));
        assert.equal(SP.CHARACTERS[a.char].role, 'merchant');
        assert.equal(SP.CHARACTERS[a.char].species, a.species);
        assert.ok(a.mood0 >= -0.5 && a.mood0 <= 0.5);
        assert.equal(a.tastes.likes.length, 2);
        assert.notEqual(a.tastes.likes[0], a.tastes.likes[1]);
        a.tastes.likes.forEach((c) => assert.ok(['luxury', 'manufactured'].includes(G.get(c).cat)));
        assert.ok(!a.tastes.likes.includes(a.tastes.dislikes[0]));
        assert.equal(a.dockId, d.id);
        assert.ok(Number.isInteger(a.seed));
    });
    const staff = ST.npc.staff(SEED, DOCKS[0], 'bartender');
    assert.ok(staff.char.startsWith('b-'));
    ['shipwright', 'official', 'giver'].forEach((role) => assert.ok(ST.npc.staff(SEED, DOCKS[1], role).char.startsWith(SP.ROLE_PREFIX[role] + '-')));
    eq(ST.npc.staff(SEED, DOCKS[0], 'bartender'), staff);
    const pirate = DOCKS.find((d) => d.government === 'pirate' || d.government === 'anarchy');
    let myrr = 0;
    DOCKS.filter((d) => d.government === 'pirate' || d.government === 'anarchy').slice(0, 60).forEach((d) => { if (ST.npc.staff(SEED, d, 'bartender').char === 'b-myrr-1') myrr++; });
    assert.ok(pirate && myrr >= 1, 'rough bartenders prefer the myrr');
    const cap = ST.npc.forEnt(SEED, 27, 3, { id: 5, role: 'police', faction: 'g27-f1' });
    assert.ok(cap.char.startsWith('c-'));
    eq(ST.npc.forEnt(SEED, 27, 3, { id: 5, role: 'police', faction: 'g27-f1' }), cap);
    assert.ok(ST.npc.forEnt(SEED, 27, 3, { id: 6, role: 'navy', faction: 'g27-f2' }).char.startsWith('n-'));
    assert.ok(ST.npc.make(RNG.stream('m'), 'hunter').char.startsWith('p-'));
    assert.ok(ST.npc.make(RNG.stream('m'), 'trader').char.startsWith('m-'));
    assert.equal(ST.npc.make(RNG.stream('m'), 'trader', { temper: 'hothead' }).temper, 'hothead');
    // opts.faction: the roster rule of police and navy, no effect for other roles
    const tally = {};
    for (let i = 0; i < 40; i++) {
        const p = ST.npc.make(RNG.stream('roster', i), 'police', { faction: 'g27-f1' });
        assert.ok(p.char.startsWith('c-'));
        tally[p.char] = (tally[p.char] || 0) + 1;
    }
    assert.ok(Math.max(...Object.values(tally)) >= 20, 'a faction has one main police face');
    assert.ok(ST.npc.make(RNG.stream('m'), 'navy', { faction: 'g27-f2' }).char.startsWith('n-'));
    eq(ST.npc.make(RNG.stream('m'), 'trader', { faction: 'g27-f1' }), ST.npc.make(RNG.stream('m'), 'trader'));
    eq(ST.npc.make(RNG.stream('m'), 'police', { faction: 'g27-f1' }), ST.npc.make(RNG.stream('m'), 'police', { faction: 'g27-f1' }));
    assert.ok(frag);
});

await check('npc-line-keys', () => {
    const frag = readFragment('c');
    const seen = new Set();
    const merchant = ST.npc.merchant(SEED, DOCKS[0]);
    ST.npc.SITUATIONS.forEach((sit) => SP.TEMPERS.forEach((temper) => {
        const variants = sit === 'greet' || sit === 'farewell' ? 3 : 2;
        const found = new Set();
        for (let i = 0; i < 400; i++) {
            const npc = Object.assign({}, merchant, { temper, seed: i * 2654435761 % 4294967296 });
            const line = ST.npc.line(npc, sit, { v: i % 3 });
            assert.ok(line && frag[line.key] !== undefined, 'missing key ' + (line && line.key));
            assert.match(line.key, new RegExp('^startrader\\.npc\\.merchant\\.' + sit + '\\.' + temper + '\\.[0-' + (variants - 1) + ']$'));
            found.add(line.key);
            seen.add(line.key);
        }
        assert.equal(found.size, variants, sit + ' ' + temper + ' reaches every variant');
    }));
    assert.equal(seen.size, 240);
    Object.keys(ST.npc.STAFF_SITUATIONS).forEach((role) => ST.npc.STAFF_SITUATIONS[role].forEach((sit) => {
        const npc = ST.npc.staff(SEED, DOCKS[2], role);
        for (let i = 0; i < 60; i++) {
            const line = ST.npc.line(Object.assign({}, npc, { seed: i * 40503 }), sit);
            assert.ok(frag[line.key] !== undefined, 'missing ' + line.key);
        }
    }));
    assert.equal(ST.npc.line(merchant, 'nonsense'), null);
    assert.equal(ST.npc.line({ role: 'pirate', seed: 1, temper: 'greedy' }, 'greet'), null);
    assert.equal(ST.npc.line(ST.npc.staff(SEED, DOCKS[2], 'bartender'), 'fine_paid'), null);
    Object.keys(frag).forEach((k) => assert.match(k, /^startrader(\.[A-Za-z0-9_]+){2,}$/));
    ['news', 'rumour', 'event', 'legal', 'rank', 'log', 'haggle', 'reason'].forEach((p) => assert.ok(Object.keys(frag).some((k) => k.startsWith('startrader.' + p + '.')), p));
    ST.events.KINDS.forEach((k) => { assert.ok(frag['startrader.news.' + k] && frag['startrader.news.' + k + '.end'] && frag['startrader.event.' + k]); });
    for (let i = 0; i < 10; i++) { assert.ok(frag['startrader.rank.trade.' + i] && frag['startrader.rank.combat.' + i]); }
    ['no_credits', 'mission_cargo', 'same', 'invalid', 'quota'].forEach((c) => assert.ok(frag['startrader.reason.' + c], c));
});

await check('npc-mood-decay', () => {
    const w = fresh();
    const d = DOCKS[9];
    const m0 = ST.npc.merchant(SEED, d).mood0;
    assert.equal(ST.npc.mood(w, d.id), m0);
    const set = ST.npc.setMood(w, d.id, 5);
    assert.equal(set, 1);
    assert.equal(ST.npc.setMood(w, d.id, -9), -1);
    ST.npc.setMood(w, d.id, 2);
    assert.equal(ST.npc.mood(w, d.id), 1);
    [1, 3, 10].forEach((n) => {
        const w2 = jsonClone(w);
        w2.day += n;
        near(ST.npc.mood(w2, d.id), m0 + (1 - m0) * Math.pow(0.85, n), 1e-9);
    });
    eq(w.merchants[d.id].haggled, {});
    assert.equal(w.merchants[d.id].day, w.day);
});

// ---- hygiene -----------------------------------------------------------------------------------

await check('wpc-core-hygiene', () => {
    ['ships', 'economy', 'economy-trade', 'events', 'npc', 'player', 'player-services', 'world', 'save-clamp', 'save'].forEach((m) => {
        const problems = scanCore(m);
        eq(problems, [], m + ': ' + problems.join('; '));
        assert.ok(lineCount('ui/js/desktop/apps/startrader/' + m + '.js') < 1000);
    });
    const frag = readFragment('c');
    Object.values(frag).forEach((v) => assert.equal(typeof v, 'string'));
});

await check('review-economy-fixes', () => {
    // C8: prototype names are not mission ids in a loaded cargo hold
    const hold = fresh();
    hold.player.cargo = { grain: { qty: 6, cost: 60, hot: 0, mission: JSON.parse('{"constructor":3,"toString":1,"hasOwnProperty":1,"mX":2}') } };
    const back = ST.save.clamp(jsonClone(hold));
    assert.equal(back.player.cargo.grain.mission, undefined, 'no mission mark survives without an active mission');
    assert.equal(ST.player.cargoQty(back, 'grain'), 6);
    // M5: a sale never takes goods whose proceeds would be cut by the credit cap
    const w = bigWorld();
    const CAP = ST.player.K.CREDIT_CAP;
    let found = null;
    for (const d of DOCKS.slice(0, 80)) {
        dockAt(w, d);
        w.player.credits = 0;
        w.player.cargo = { water: { qty: 20, cost: 0, hot: 0 } };
        const q = ST.economy.quote(w, d, 'water', 2, 'sell');
        if (q.ok) { found = { d, one: ST.economy.quote(w, d, 'water', 1, 'sell').total }; break; }
    }
    assert.ok(found, 'a dock buys water');
    const d = found.d;
    w.player.credits = CAP - Math.floor(1.5 * found.one);
    w.player.cargo = { water: { qty: 20, cost: 0, hot: 0 } };
    const over = ST.economy.quote(w, d, 'water', 2, 'sell');
    assert.equal(over.ok, false);
    assert.equal(over.reason, 'credit_cap');
    assert.equal(over.max, 1);
    const refused = ST.economy.trade(w, d, 'water', 2, 'sell');
    assert.equal(refused.ok, false);
    assert.equal(w.player.cargo.water.qty, 20, 'no goods leave the hold');
    assert.equal(ST.economy.trade(w, d, 'water', 1, 'sell').ok, true);
    assert.equal(w.player.cargo.water.qty, 19);
    assert.ok(w.player.credits <= CAP);
    // M6: an entry that is more than one unit off the untouched curve is not dropped (the price would snap)
    const p = fresh();
    let dk = null;
    let wide = null;
    for (const cand of DOCKS) {
        const cx = ctxFor(p, cand.id);
        const top = G.LIST.map((c) => ({ id: c.id, S: core.goodState(cx, c).S })).sort((a, b) => b.S - a.S)[0];
        if (top.S > 120) { dk = cand; wide = top; break; }
    }
    assert.ok(dk, 'a deep market exists');
    const ctx = ctxFor(p, dk.id);
    const stock = {};
    G.LIST.forEach((c) => { stock[c.id] = Math.round(core.untouchedStock(ctx, core.goodState(ctx, c))); });
    stock[wide.id] += 2;
    p.markets = { [dk.id]: { day: p.day, stock } };
    core.pruneMarkets(p, p.day);
    assert.ok(p.markets[dk.id], 'a two-unit deviation (three percent of a deep market) is kept');
    G.LIST.forEach((c) => { stock[c.id] = Math.round(core.untouchedStock(ctx, core.goodState(ctx, c))); });
    core.pruneMarkets(p, p.day);
    assert.equal(p.markets[dk.id], undefined, 'a converged entry is dropped');
    // M6 (round 2): in a shallow market (stock about 3) half a unit is a visible step, so the entry is kept
    let shallow = null;
    for (const cand of DOCKS) {
        const cx = ctxFor(p, cand.id);
        const hit = G.LIST.map((c) => ({ id: c.id, u: core.untouchedStock(cx, core.goodState(cx, c)) })).find((r) => r.u > 1.5 && r.u < 5);
        if (hit) { shallow = { dock: cand, good: hit.id }; break; }
    }
    assert.ok(shallow, 'a shallow market exists');
    const cx2 = ctxFor(p, shallow.dock.id);
    const st2 = {};
    G.LIST.forEach((c) => { st2[c.id] = core.untouchedStock(cx2, core.goodState(cx2, c)); });
    st2[shallow.good] += 0.5;
    p.markets = { [shallow.dock.id]: { day: p.day, stock: st2 } };
    core.pruneMarkets(p, p.day);
    assert.ok(p.markets[shallow.dock.id], 'a half-unit deviation in a shallow market is kept');
});

await check('first-steps-and-charter-checks', () => {
    const w = fresh();
    eq(ST.player.firstSteps(w).map((x) => x.done), [false, false, false, false], 'a fresh career: nothing done');
    // an old save has no marker: a remembered market of another dock shows the player has been there
    const elsewhere = DOCKS.find((d) => d.id !== w.loc.dock);
    const old = jsonClone(w);
    ST.economy.remember(old, elsewhere);
    assert.equal(ST.player.firstSteps(old)[2].done, true, 'old save: a remembered market elsewhere counts as landed');
    w.flags.landedElsewhere = 1;
    w.player.stats.profit = 3;
    const back = ST.save.clamp(jsonClone(w));
    assert.equal(back.flags.landedElsewhere, 1, 'the landing marker survives save and load');
    eq(ST.player.firstSteps(back).map((x) => x.done), [false, true, true, true], 'whoever has landed elsewhere needs no route planning any more');
    // goods aboard with a buyer in this very system: nothing to plan, just launch
    const near = fresh();
    const row = ST.deals.best(near, near.loc.dock).rows.find((r) => r.kind === 'buy' && !r.jumps);
    if (row) {
        assert.equal(ST.deals.take(near, near.loc.dock, row).ok, true);
        assert.equal(ST.deals.bound(near).dockId, row.dockId, 'the goods go to the port of the deal');
        assert.equal(ST.player.firstSteps(near)[1].done, true, 'no route to plan inside a system');
    }
    const checks = ST.player.charterChecks(w, w.loc.dock);
    eq(checks.map((c) => c.key), ['tech', 'rep', 'legal', 'debt', 'no_credits']);
    assert.equal(checks[3].ok, true, 'no debt at the start');
    assert.equal(checks[4].ok, w.player.credits >= ST.player.K.CHARTER);
});

await check('eco-market-depth-constants', () => {
    const K = ST.economy.K;
    assert.equal(K.MARKET_SCALE, 5);
    const w = fresh();
    const d = DOCKS[10];
    const P = ctxFor(w, d).P;
    assert.equal(ctxFor(w, d).size, (20 + 16 * P) * K.MARKET_SCALE, 'ctxOf uses the scale');
    const eqNow = ST.economy.equilibrium(SEED, d);
    const gs = goodAt(w, d, 'grain').gs;
    assert.equal(eqNow.grain, gs.S0, 'equilibrium() and ctxOf() agree on the depth');
});

await check('eco-hold-size-pays', () => {
    const w = fresh();
    const a = bestRun(w, 'sparrow', 1e9, 40).profit;
    const b = bestRun(w, 'argosy', 1e9, 40).profit;
    assert.ok(b >= 1.5 * a, 'a 220 hold earns clearly more than a 10 hold: ' + b + ' vs ' + a);
});

// ---- variable loans and war costs --------------------------------------------------------------

const capGov = (key) => ST.galaxy.dock(SEED, ST.factions.get(SEED, key).capitalDock).government;
const peaceOf = (w) => { const st = ST.world.diplo(w, 27); st.wars = []; return w; };

await check('eco-loan-rate-formula', () => {
    const w = peaceOf(fresh());
    const p = w.player;
    const key = 'g27-f0';
    assert.equal(capGov(key), 'corporate');
    p.debt = 0;
    p.credits = 1000;
    p.rep[key] = 0;
    near(ST.player.loanRate(w, key), 0.2 * (1 + ST.player.ranks(w).notoriety / 200) * (1 - 0.04 * ST.player.ranks(w).trade.index), 0.002, 'corporate base without debt');
    // base by government
    const base = (k) => ST.player.loanQuote(w, k).rate;
    assert.ok(base('g27-f0') < base('g27-f2') && base('g27-f2') < base('g27-f6'), 'corporate < democracy < monarchy');
    assert.equal(capGov('g27-f3'), 'military');
    assert.ok(base('g27-f3') > base('g27-f6'), 'military asks the most at peace');
    assert.equal(ST.player.loanRate(w, null), base(null), 'a neutral bank uses the other base');
    // leverage raises the rate
    const r0 = base(key);
    p.debt = 50000;
    p.credits = 200000;
    const r1 = base(key);
    assert.ok(r1 > r0, 'debt raises the rate');
    const lev = 50000 / (50000 + Math.max(0, ST.player.netWorth(w)));
    near(ST.player.loanQuote(w, key).factors.leverage, 1 + 1.5 * lev, 1e-9);
    // standing and rank lower it
    p.rep[key] = 50;
    assert.ok(base(key) < r1, 'standing lowers the rate');
    near(ST.player.loanQuote(w, key).factors.rep, 1 - 50 / 250, 1e-9);
    p.rep[key] = 0;
    p.stats.profit = 1e9;
    assert.ok(ST.player.ranks(w).trade.index > 0);
    near(ST.player.loanQuote(w, key).factors.rank, 1 - 0.04 * ST.player.ranks(w).trade.index, 1e-9);
    p.stats.profit = 0;
    // notoriety raises it
    p.heat = 80;
    near(ST.player.loanQuote(w, key).factors.notoriety, 1 + (ST.player.notoriety ? ST.player.notoriety(w) : ST.player.ranks(w).notoriety) / 200, 1e-9);
    assert.ok(base(key) > r1, 'notoriety raises the rate');
    p.heat = 0;
    // clamps
    p.debt = 0;
    p.rep[key] = 100;
    p.stats.profit = 1e12;
    assert.ok(base(key) >= 0.08);
    p.rep[key] = -100;
    p.debt = 2e8;
    p.credits = 0;
    p.heat = 100;
    p.stats.profit = 0;
    assert.equal(base('g27-f3'), 1.2, 'upper clamp');
});

await check('eco-loan-rate-war', () => {
    const w = peaceOf(fresh());
    w.player.debt = 1000;
    const calm = ST.player.loanRate(w, 'g27-f3');
    ST.world.diplo(w, 27).wars = [{ a: 3, b: 1, since: 1, exhaustion: 10 }];
    near(ST.player.loanRate(w, 'g27-f3') / calm, 1.25, 0.01, 'the lender at war asks 25 % more');
    near(ST.player.loanQuote(w, 'g27-f3').factors.war, 1.25, 1e-9);
    assert.equal(ST.player.loanQuote(w, 'g27-f0').factors.war, 1, 'a lender at peace is unaffected');
});

await check('eco-war-surcharges', () => {
    const dock = DOCKS.find((d) => d.clan === null && d.services.admin && d.services.shipyard >= 1 && ST.diplomacy.ownerKey(SEED, ST.world.diplo(fresh(), 27), ST.galaxy.parseId(d.systemId).s) === 'g27-f3');
    assert.ok(dock, 'a dock of the military faction with a shipyard and an admin office');
    const w = fresh();
    dockAt(w, dock);
    const st = ST.world.diplo(w, 27);
    st.wars = [{ a: 3, b: 1, since: 1, exhaustion: 10 }];
    w.player.ship.hp = 1;
    const war = ST.player.prices(w, dock);
    st.wars = [];
    const peace = ST.player.prices(w, dock);
    assert.ok(war.fuel > peace.fuel, 'fuel costs more in war: ' + war.fuel + ' vs ' + peace.fuel);
    near(war.fuel, peace.fuel * 1.2, 1.1, 'x1.2 up to the two roundings');
    near(war.repair / peace.repair, 1.25, 0.01, 'repairs 25 % more');
    near(war.insurance / peace.insurance, 1.5, 0.01, 'insurance 50 % more');
});

await check('eco-cantina-route-one', () => {
    const g2 = readFragment('g2');
    assert.equal(g2['startrader.cantina.route_one'], 'Trip: 1 jump, {days} d');
    assert.ok(g2['startrader.cantina.route'].includes('jumps'));
});

await check('merchant-greeting-first-meeting', () => {
    // H9: the plain greeting is also the first one a new career hears, so no variant may claim an earlier meeting
    const frag = readFragment('c');
    const greets = Object.keys(frag).filter((k) => /^startrader\.npc\.merchant\.greet\.[a-z]+\.\d$/.test(k));
    assert.ok(greets.length >= 18);
    greets.forEach((k) => assert.ok(!/\bagain\b|\bback\b/i.test(frag[k]), 'returning-visitor wording in ' + k));
    const g2 = readFragment('g2');
    assert.match(g2['startrader.admin.insure_note'], /escape pod/);
    assert.match(g2['startrader.admin.marque_note'], /standing 20/);
    assert.match(frag['startrader.reason.limit'], /\{limit\}/);
});

// Feedback round: the trip result, the trade log line and the unpaid claims helpers (old saves have no flag).
await check('trade-journal-helpers', () => {
    const w = fresh();
    assert.equal(ST.player.tripGain(w), 0, 'no flag: zero');
    assert.equal(ST.player.addTripGain(w, 300), 300);
    assert.equal(ST.player.addTripGain(w, -120), 180);
    assert.equal(w.flags.tripGain, 180);
    ST.player.clearTrip(w);
    assert.equal(ST.player.tripGain(w), 0);
    assert.ok(!('tripGain' in w.flags), 'cleared, not zeroed');
    ST.player.logTrade(w, 'sell', 'grain', 3, 90, '+10');
    assert.equal(w.log[0].text.key, 'startrader.log.trade.sell');
    assert.equal(w.log[0].text.params.total.cr, 90);
    const logged = w.log.length;
    ST.player.logTrade(w, 'bogus', 'grain', 3, 90);
    assert.equal(w.log.length, logged, 'only buy and sell are logged');
    assert.equal(ST.player.unpaidClaims(w), 0);
    w.player.claims = { 'g0-f1': 400, any: 100, junk: -5 };
    assert.equal(ST.player.unpaidClaims(w), 500);
    const frag = readFragment('c');
    assert.equal(frag['startrader.log.trade.buy'], 'Bought {qty} {good} for {total}.');
    assert.match(frag['startrader.log.trade.sell'], /{gain} against what you paid/);
});

// ---- round 3A: market information (tips, rumour weights, local freight) ------------------------------

await check('quote-tax-at-price-floor', () => {
    for (const [id, cid, rep, total, tax] of [['g27-s0-b2', 'consumer_goods', 0, 541, 7], ['g27-s3-b0', 'machinery', 85, 567, 0]]) {
        const w = fresh(), d = dockAt(w, ST.galaxy.dock(SEED, id));
        if (rep) for (const f of ST.galaxy.galaxy(SEED, 27).factions) w.player.rep[f.key] = rep;
        const cash = w.player.credits;
        const q = ST.economy.quote(w, d, cid, 2, 'buy');
        assert.ok(q.ok);
        assert.equal(q.tax, tax, 'only the difference to the floor-protected tax-free price counts');
        assert.equal(q.total, total);
        assert.ok(ST.economy.trade(w, d, cid, 2, 'buy').ok);
        assert.equal(cash - w.player.credits, total);
    }
});

await check('events-tips-permit-cache', () => {
    const w = fresh(), d = dockAt(w, ST.galaxy.dock(SEED, 'g27-s0-b2'));
    const owner = ST.law.jurisdiction(w, d.systemId).factionKey;
    w.events = [{ id: 'war', kind: 'war_demand', source: 'sample', g: 27, s: 0, start: w.day, end: w.day + 5, dock: d.id }];
    const listed = () => ST.events.tips(w, 27).some((t) => t.dockId === d.id && t.source === 'event' && t.cid === 'munitions');
    w.player.rep[owner] = 39;
    assert.ok(!listed());
    ST.player.addRep(w, owner, 1);
    assert.ok(listed(), 'the permit opens the market the same day');
    const cached = ST.events.tips(w, 27);
    ST.player.addRep(w, owner, 1);
    assert.equal(ST.events.tips(w, 27), cached, 'same permit, same list');
    ST.player.addRep(w, owner, -2);
    assert.ok(!listed(), 'losing the permit hides the tip again');
});

await check('events-tips', () => {
    const w = fresh();
    const dock = DOCKS[5];
    dockAt(w, DOCKS[0]);
    const g = 27;
    const d = Math.floor(w.day);
    const ev = (id, kind, over) => Object.assign({ id: id, kind: kind, g: g, s: ST.galaxy.parseId(dock.id).s, dock: dock.id, faction: null, commodity: null, start: d - 1, end: d + 6, source: 'seed' }, over);
    w.events = [
        ev('t-short', 'shortage', { commodity: 'grain' }), ev('t-sur', 'surplus', { commodity: 'ore' }), ev('t-pl', 'plague'),
        ev('t-fe', 'festival'), ev('t-bo', 'boom'), ev('t-st', 'strike'), ev('t-bl', 'blockade', { dock: null }),
        ev('t-ill', 'shortage', { commodity: 'dreamdust' }), ev('t-late', 'shortage', { commodity: 'water', start: d + 11, end: d + 20 }),
        ev('t-old', 'shortage', { commodity: 'protein', start: d - 9, end: d - 2 })
    ];
    const tips = ST.events.tips(w, g);
    const find = (cid, side) => tips.find((t) => t.cid === cid && t.side === side && t.dockId === dock.id);
    const est = (cid, f) => Math.round(G.get(cid).base * f);
    assert.equal(find('grain', 'sell').est, est('grain', 1.7));
    assert.equal(find('ore', 'buy').est, est('ore', 0.6));
    assert.equal(find('medicine', 'sell').est, est('medicine', 2.0));
    ['spirits', 'spices', 'art', 'exotic_fabrics'].forEach((c) => assert.equal(find(c, 'sell').est, est(c, 1.4), 'festival ' + c));
    ['machinery', 'tools', 'electronics', 'robots'].forEach((c) => assert.equal(find(c, 'sell').est, est(c, 1.3), 'boom ' + c));
    assert.ok(!find('dreamdust', 'sell'), 'illegal goods give no tip');
    assert.ok(!find('water', 'sell') && !find('protein', 'sell'), 'only events running or starting within 10 days');
    assert.equal(tips.filter((t) => t.source === 'event' && t.dockId === dock.id && !['small_arms', 'munitions', 'combat_drones'].includes(t.cid)).length, 1 + 1 + 1 + 4 + 4, 'strike and blockade give none');
    tips.forEach((t) => { assert.equal(t.s, ST.galaxy.parseId(t.dockId).s); assert.ok(['buy', 'sell'].includes(t.side)); assertJsonSafe(t, 'tip'); });
    assert.equal(ST.events.tips(w, g), tips, 'cached while nothing changes');
    // an event sell tip only exists where the dock buys the good at its front counter
    tips.filter((t) => t.source === 'event' && t.side === 'sell').forEach((t) => {
        const lg = ST.economy.legality(w, t.dockId, t.cid);
        assert.ok(lg && lg.canSell && lg.room === 'front', 'sell tip ' + t.cid + ' at ' + t.dockId + ' is sellable there');
    });
    // rumour tips: flag tip.<dock>.<good> = day * 2 + (sell ? 1 : 0), valid for 10 days
    w.events = [];
    w.flags['tip.' + dock.id + '.grain'] = d * 2 + 1;
    w.flags['tip.' + dock.id + '.ore'] = (d - 4) * 2;
    w.flags['tip.' + dock.id + '.water'] = (d - 11) * 2 + 1;
    const r = ST.events.tips(w, g).filter((t) => t.source === 'rumour');
    assert.equal(r.length, 2);
    const grain = r.find((t) => t.cid === 'grain');
    assert.deepEqual([grain.side, grain.est, grain.day, grain.source], ['sell', est('grain', 1.3), d, 'rumour']);
    const ore = r.find((t) => t.cid === 'ore');
    assert.deepEqual([ore.side, ore.est, ore.day], ['buy', est('ore', 0.75), d - 4]);
    // wars: weapons are wanted around the warring owners (restricted goods count as legal)
    const w2 = fresh();
    const st = w2.diplo[27];
    const own = st.owners[w2.loc.s];
    assert.ok(own >= 0);
    st.wars = [{ a: own, b: (own + 1) % ST.galaxy.galaxy(SEED, 27).factions.length, since: 300, exhaustion: 0 }];
    const war = ST.events.tips(w2, 27).filter((t) => t.side === 'sell' && ['small_arms', 'munitions', 'combat_drones'].includes(t.cid));
    // weapons are restricted: a war tip only appears at docks that buy them over the front counter (often none)
    war.forEach((t) => { const lg = ST.economy.legality(w2, t.dockId, t.cid); assert.ok(lg && lg.canSell && lg.room === 'front', 'war tip ' + t.cid + ' at ' + t.dockId + ' is sellable'); });
});

await check('events-rumour-weights', () => {
    const tally = { price: 0, event: 0, pirates: 0 };
    let n = 0;
    for (let i = 0; i < 400; i++) {
        const w = fresh();
        w.day = 3200 + i * 3;
        const d = DOCKS[(i * 11) % DOCKS.length];
        w.loc.s = ST.galaxy.parseId(d.id).s;
        ST.events.rumour(w, d).forEach((r) => {
            n++;
            tally[r.kind]++;
            if (r.kind === 'price') assert.ok(['buy', 'sell'].includes(r.side), 'price items carry a side');
            if (r.text.key === 'startrader.rumour.cheap') assert.equal(r.side, 'buy');
        });
    }
    assert.ok(n > 600);
    assert.ok((tally.price + tally.event) / n >= 0.5, 'trade tips and events lead: ' + JSON.stringify(tally));
    assert.ok(tally.pirates / n <= 0.25, 'pirate warnings stay rare: ' + JSON.stringify(tally));
    assert.match(readFragment('c')['startrader.rumour.cheap'], /\{goods\}/);
});

await check('events-rumour-tip-noted', () => {
    const w = fresh();
    const dock = DOCKS[7];
    const d = Math.floor(w.day);
    const item = (cid, side, over) => Object.assign({ text: null, truth: true, kind: 'price', side: side, systemId: null, dockId: dock.id, commodity: cid }, over);
    const before = ST.events.tips(w);
    assert.ok(!before.some((t) => t.source === 'rumour' && t.dockId === dock.id && t.cid === 'grain'), 'no rumour tip yet');
    assert.equal(ST.events.noteTip(w, item('grain', 'sell')), true);
    assert.equal(w.flags['tip.' + dock.id + '.grain'], d * 2 + 1);
    const after = ST.events.tips(w);
    assert.notEqual(after, before, 'noteTip invalidates the tips cache');
    assert.ok(after.some((t) => t.source === 'rumour' && t.dockId === dock.id && t.cid === 'grain' && t.side === 'sell'), 'the noted rumour is a tip');
    assert.equal(ST.events.tips(w), after, 'and the cache holds while nothing changes');
    assert.equal(ST.events.noteTip(w, item('ore', 'buy')), true);
    assert.equal(w.flags['tip.' + dock.id + '.ore'], d * 2);
    assert.equal(ST.events.noteTip(w, item('water', 'sell', { truth: false })), false, 'a lie is not noted');
    assert.equal(ST.events.noteTip(w, { kind: 'pirates', truth: true, dockId: null, commodity: null }), false);
    assert.equal(ST.events.noteTip(w, item('nope', 'sell')), false);
    // the newest 12 stay, tips older than 10 days go
    w.flags['tip.' + dock.id + '.protein'] = (d - 12) * 2;
    ['textiles', 'tools', 'alloys', 'chemicals', 'polymers', 'biomass', 'spices', 'spirits', 'machinery', 'robots', 'medicine', 'crystals'].forEach((cid, i) => {
        w.day = d + 1 + i * 0.01;
        ST.events.noteTip(w, item(cid, 'sell'));
    });
    const keys = Object.keys(w.flags).filter((k) => k.startsWith('tip.'));
    assert.equal(keys.length, 12);
    assert.ok(!keys.includes('tip.' + dock.id + '.protein'));
    assert.ok(!keys.includes('tip.' + dock.id + '.grain'), 'the oldest of the newest go over the cap');
    w.day = d + 1;
    // survives the save clamp (keys <= 64 chars, numeric values)
    const back = ST.save.import(ST.save.export(w));
    assert.equal(back.ok, true);
    keys.forEach((k) => assert.equal(back.world.flags[k], w.flags[k], k));
    assert.ok(ST.events.tips(back.world, 27).length >= 1);
});

const flowWorld = () => {
    // a day whose freight moves something (the galaxy has cheap and dear docks next to each other on about one day in five)
    for (let k = 0; k < 80; k++) {
        const w = fresh();
        w.day = base.day + k;
        const before = {};
        const gal = ST.galaxy.galaxy(SEED, w.loc.g);
        [w.loc.s].concat(ST.galaxy.systemsNear(gal, w.loc.s, 200)).forEach((s) => ST.galaxy.dockables(gal.systems[s]).forEach((d) => { before[d.id] = ST.economy.market(w, d); }));
        const clone = jsonClone(w);
        const moves = ST.economy.flow(clone, clone.day - 1, clone.day);
        if (moves.length) return { w: w, before: before, moves: moves, after: clone };
    }
    throw new Error('no freight day found');
};

await check('economy-flow-moves-stock', () => {
    const f = flowWorld();
    assert.ok(f.moves.length >= 1 && f.moves.length <= 2);
    assert.equal(new Set(f.moves.map((m) => m.cid)).size, f.moves.length, 'distinct goods');
    assert.equal(new Set(f.moves.map((m) => m.to)).size, f.moves.length, 'distinct destinations');
    f.moves.forEach((m) => {
        assert.ok(m.qty >= 1 && Number.isInteger(m.qty));
        const a = f.before[m.from].goods[m.cid];
        const b = f.before[m.to].goods[m.cid];
        assert.ok(a.level <= 0.85 && a.stock >= 6, 'source is cheap and stocked');
        assert.ok(b.level >= 1.25, 'destination is dear');
        // conservation: the (whole-unit) stock of the moved good summed over all docks of the flow area is exactly the same before and after
        const stockOf = (w, id, cid) => Math.round(ST.economy.market(w, id).goods[cid].stock);
        const ids = Object.keys(f.before);
        const sum = (w) => ids.reduce((acc, id) => acc + stockOf(w, id, m.cid), 0);
        assert.equal(sum(f.after), sum(f.w), 'sum of ' + m.cid + ' over all docks is conserved');
        assert.equal(stockOf(f.after, m.from, m.cid), stockOf(f.w, m.from, m.cid) - m.qty, 'source loses exactly qty');
        assert.equal(stockOf(f.after, m.to, m.cid), stockOf(f.w, m.to, m.cid) + m.qty, 'destination gains exactly qty');
        // goods that did not move keep their state at a touched dock
        G.LIST.map((c) => c.id).filter((id) => !f.moves.some((x) => x.cid === id)).forEach((cid) => assert.equal(stockOf(f.after, m.from, cid), stockOf(f.w, m.from, cid), 'untouched good ' + cid + ' unchanged'));
        assert.equal(f.after.markets[m.from].day, f.after.day, 'written in the trade snapshot format');
        assert.equal(Object.keys(f.after.markets[m.from].stock).length, G.LIST.length);
    });
    // nothing moves while the clock stays inside one day
    const idle = jsonClone(f.w);
    eq(ST.economy.flow(idle, idle.day, idle.day + 0.4), []);
    assert.equal(Object.keys(idle.markets || {}).length, 0);
    ST.economy.advance(idle, idle.day, idle.day + 0.5);
    assert.equal(Object.keys(idle.markets || {}).length, 0, 'advance inside one day does nothing');
    const adv = jsonClone(f.w);
    ST.economy.advance(adv, adv.day - 1, adv.day);
    eq(Object.keys(adv.markets).sort(), Object.keys(f.after.markets).sort(), 'advance runs the same flow');
});

await check('economy-flow-deterministic', () => {
    const f = flowWorld();
    const a = jsonClone(f.w);
    const b = jsonClone(f.w);
    const ra = ST.economy.flow(a, a.day - 1, a.day);
    const rb = ST.economy.flow(b, b.day - 1, b.day);
    eq(ra, rb);
    eq(a.markets, b.markets);
    const c = jsonClone(f.w);
    const rc = ST.economy.flow(c, c.day - 3, c.day);
    assert.ok(rc.length >= 1);
});

await check('economy-flow-bounded', () => {
    const w = fresh();
    let seen = 0;
    for (let i = 0; i < 90; i++) {
        w.day += 1;
        ST.economy.advance(w, w.day - 1, w.day);
        assert.ok(Object.keys(w.markets || {}).length <= 120, 'market cap');
        seen += Object.keys(w.markets || {}).length;
    }
    assert.ok(seen > 0, 'freight left entries behind');
    Object.keys(w.markets).forEach((id) => {
        const ctx = ctxFor(w, id);
        G.LIST.forEach((c) => {
            const v = w.markets[id].stock[c.id];
            const gs = core.goodState(ctx, c);
            assert.ok(Number.isInteger(v) && v >= 0 && v <= 4 * gs.S + 40, id + ' ' + c.id + ' ' + v);
        });
    });
    assertJsonSafe(w.markets, 'markets');
    // a long jump moves at most three days of freight
    const j = jsonClone(base);
    for (let k = 0; k < 30; k++) {
        j.day = base.day + k;
        const x = jsonClone(j);
        const y = jsonClone(j);
        eq(ST.economy.flow(x, x.day - 3, x.day), ST.economy.flow(y, y.day - 300, y.day), 'at most three days at once');
    }
});

summary();
