// StarTrader life suite: signals, mining, crew and legends as a captain meets them, flown through the real simulation, and what a save keeps
// of them. The other suites test the single modules; here one trip, one card, one hunt is played from the start to the end.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { loadCore, sampleWorld, check, summary, assertJsonSafe, jsonClone, ROOT_DIR } from './startrader-test-kit.mjs';

const ST = loadCore(['ui-kit-text']);
const M = ST.simMining.M;
const UNARMED = { primary: [], secondary: [], turret: [], utility: [] };
const deq = (a, b, m) => assert.deepStrictEqual(jsonClone(a), jsonClone(b), m);
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, what + ': got ' + a + ', want ' + b + ' +-' + tol);
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const sum = (list, f) => list.reduce((s, x) => s + f(x), 0);
const ofType = (events, type) => events.filter((e) => e.type === type);
const has = (want) => (events) => events.some((e) => Object.entries(want).every(([k, v]) => e[k] === v)); // is such an event among them?
const messages = (events) => ofType(events, 'msg').map((e) => e.text.key.replace('startrader.', ''));

// ---- texts: whatever the game says must exist and be complete --------------------------------------------------------
const EN_DIR = path.join(ROOT_DIR, 'assets/startrader/i18n/en');
const EN = Object.assign({}, ...fs.readdirSync(EN_DIR).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(fs.readFileSync(path.join(EN_DIR, f), 'utf8'))));

// The finished English sentence of a text reference. Every key in it exists, every {placeholder} is filled, nothing technical shines through.
function say(world, ref) {
    const walk = (r) => {
        if (!r || typeof r !== 'object') return;
        if (typeof r.key === 'string') {
            assert.ok(Object.hasOwn(EN, r.key), 'no English text for ' + r.key);
            for (const [gap, name] of EN[r.key].matchAll(/\{(\w+)\}/g)) assert.ok(![undefined, null, ''].includes((r.params || {})[name]), r.key + ' leaves ' + gap);
        }
        Object.values(r).forEach(walk);
    };
    walk(ref);
    const line = ST.kit.makeText({ dict: EN, locale: 'en', world: () => world }).text(ref);
    assert.ok(line.length > 1 && !/[{}]|startrader\.|undefined|null|NaN|\[object/.test(line), 'broken sentence: ' + line);
    return line;
}

// ---- captains and flights --------------------------------------------------------------------------------------------
// Nobody else comes by unless a trial asks for him, so that it has one cause and one effect.
ST.simTraffic.step = () => {};
// A new career on its first day. Worlds are copied, not built again.
const WORLDS = {};
const newWorld = (seed) => JSON.parse(WORLDS[seed] = WORLDS[seed] || JSON.stringify(sampleWorld(ST, seed ? { seed } : {})));

// A captain in the middle of the career: the starter help is over and nobody protects him any more.
function captain(o = {}) {
    const world = newWorld(o.seed);
    world.flags.landedElsewhere = 1;
    world.player.stats.jumps = 50;
    if (o.hull) world.player.ship = ST.ships.create(o.hull, o.fit ? { fit: { ...UNARMED, ...o.fit } } : {});
    if (o.credits !== undefined) world.player.credits = o.credits;
    (o.crew || []).forEach((role, i) => hand(world, role, o.days || 0, i + 1));
    if (o.crew) ST.crew.apply(world);
    if (o.where) moveTo(world, o.where);
    return world;
}

const hand = (world, role, days, id) => { world.player.crew = (world.player.crew || []).concat({ id, role, seed: 1000 + id, days, missed: 0 }); };
const inSpace = (world, s = world.loc.s) => ({ ...jsonClone(world), loc: { g: world.loc.g, s, dock: null, pos: null } });
const infoAt = (world, s) => ST.sim.create(inSpace(world, s), { from: 'jump' }).info;
// Puts the captain in space in the nearest system that suits, his own one included.
function moveTo(world, where) {
    const s = [world.loc.s].concat(ST.galaxy.systemsNear(ST.world.galaxy(world), world.loc.s, 9999)).find((x) => where(infoAt(world, x)));
    world.loc = { g: world.loc.g, s, dock: null, pos: null };
}

// One flight: { world, sim, p }. Without traffic, signals and lairs unless they are asked for.
function flight(world, keep = {}, how = { from: 'jump' }) {
    const sim = ST.sim.create(world, how);
    sim.ents.length = 1;
    sim.traffic.queue = [];
    Object.assign(sim, !keep.signal && { signal: null }, !keep.lair && { lair: null });
    ST.sim.drain(sim);
    return { world, sim, p: sim.ents[0] };
}

// Flies on, tick by tick, until done() or the time is up, and returns the events. Around the simulation the test does what the game does:
// crimes and kills go to the law, calls are answered (by hanging up) and every message is put into words.
function play(t, seconds, input = {}, done = null) {
    const { sim, world } = t;
    const events = [];
    for (let i = 0; i < Math.round(seconds * 60) && !sim.end; i++) {
        ST.sim.step(sim, world, typeof input === 'function' ? input() : input);
        if (sim.hail && sim.hail.state === 'open') ST.simHails.applyAll(sim, world, ST.dialogue.close(world, sim, ST.dialogue.open(world, sim, sim.hail)));
        ST.sim.drain(sim).forEach((ev) => {
            if (ev.type === 'crime' || ev.type === 'kill') ST.law.onSimEvent(world, ev);
            if (ev.type === 'msg') say(world, ev.text);
            events.push(ev);
        });
        if (done && done(events)) break;
    }
    return events;
}

const record = (t) => ST.law.status(t.world, t.sim.info.owner).state;
const IN = (o) => ({ assist: true, ...o }); // the input of a captain who leaves the aim assist on, as the game does
const park = (t, x, y, heading = 0) => Object.assign(t.p, { x, y, heading, vx: 0, vy: 0 });

// Another ship that stays where it is put and does nothing by itself.
function dummy(t, spec) {
    const e = ST.sim.spawn(t.sim, t.world, { fit: UNARMED, minDist: 0, ...spec, at: { kind: 'point', x: spec.x, y: spec.y } });
    Object.assign(e, { x: spec.x, y: spec.y, vx: 0, vy: 0 });
    Object.assign(e.ai, { state: 'wait', timer: 1e9 });
    e.flags.hold = true;
    return e;
}

// A pirate who takes whatever comes: what a weapon does to him is what he has lost afterwards.
const target = (t, hull, x, y) => Object.assign(dummy(t, { role: 'pirate', hull, stance: 'hostile', x, y }), { hp: 1e5, maxHp: 1e5, shield: 0, maxShield: 0 });

// ---- signals ---------------------------------------------------------------------------------------------------------
const MIDDLE = (i) => i.owner && i.security === 3 && i.docks.length > 1;
const SAFE = (i) => i.security >= 4 && i.docks.length > 1;

// One quick trip to the next place in the system. Returns the id of the signal it brought, 'encounter', or null.
function quickTrip(t, n) {
    const { sim, world } = t;
    const stops = sim.bodies.filter((b) => b.kind !== 'star');
    const goes = (_, i) => { ST.sim.setNav(sim, { kind: 'body', id: stops[(n + i) % stops.length].id }); return ST.sim.quickTravel(sim, world, {}).ok; };
    assert.ok(stops.some(goes), 'there is a place to fly to');
    let event = ofType(play(t, 5, {}, () => !sim.travel), 'travel').find((e) => e.state === 'drop').enc ? 'encounter' : null;
    if (sim.signal) {
        play(t, 1, {}, () => sim.signal.state === 'ready');
        const card = ST.signals.open(sim, world);
        assert.ok(ST.signals.choose(sim, world, card.choices.find((c) => c.enabled).id).ok);
        ST.signals.close(sim, world);
        event = card.id;
    }
    // whoever turned up has been dealt with before the next trip, and the alarm is over
    sim.ents.length = 1;
    Object.assign(sim, { hail: null, shots: [], pods: [] });
    Object.assign(t.p, { hp: t.p.maxHp, disabled: 0 });
    play(t, 20, {}, () => ST.sim.warpBlock(sim) === null);
    return event;
}

await check('life-trips-quick', () => {
    // three captains, thirty quick trips each, in systems the navy keeps safe: hardly any pirate disturbs them, so the signals must
    let encounters = 0;
    ['amber-falcon-drift', 'trips-b', 'trips-c'].forEach((seed) => {
        const t = flight(captain({ seed, credits: 5000, where: SAFE }));
        const trips = Array.from({ length: 30 }, (_, n) => quickTrip(t, n));
        const shown = seed + ': ' + trips.map((x) => x || '-').join(' ');
        trips.forEach((x, n) => assert.ok(n < 2 || x || trips[n - 1] || trips[n - 2], 'three trips in a row without an event: ' + shown));
        trips.forEach((x, n) => assert.ok(!ST.signalsData.get(x) || !ST.signalsData.get(trips[n - 1]), 'one card right after the other: ' + shown));
        encounters += trips.filter((x) => x === 'encounter').length;
    });
    assert.ok(encounters > 0, 'an encounter counts as an event, so the trial needs some');
});

await check('life-trips-no-repeat', () => {
    // a hundred jumps, enough for more signals than a captain remembers
    const world = captain({ where: SAFE });
    const seen = Array.from({ length: 100 }, () => flight(world, { signal: true }).sim.signal).filter(Boolean).map((x) => x.id);
    assert.ok(seen.length > 2 * ST.signals.K.KEEP, 'more signals than the memory holds: ' + seen.length);
    seen.forEach((id, i) => {
        const before = i ? seen.lastIndexOf(id, i - 1) : -1;
        assert.ok(before < 0 || i - before - 1 >= 10, id + ' came back after only ' + (i - before - 1) + ' others: ' + seen.join(' '));
    });
});

const onScreen = (id, state) => ({ id, state, at: 0, readyAt: 0, from: 'jump', legend: null, told: true });

// Three captains between them reach every line a card can show: one with room for everything, one whose ship is full and whole and who
// follows a legend, and one with nothing left.
const CAPTAINS = {
    plain: [{ hull: 'mule', credits: 30000 }, (w, st, p) => { w.player.ship.fuel = 0.4 * st.fuel; p.hp = 0.6 * p.maxHp; ST.player.addCargo(w, 'medicine', 2, 500); }],
    stuffed: [{ hull: 'sparrow', credits: 400000 }, (w, st) => { ST.player.addCargo(w, 'medicine', st.cargo, 5000); ST.legends.hunt(w, 'kettle'); }],
    poor: [{ hull: 'sparrow', credits: 40 }, (w, st, p) => { w.player.ship.fuel = 0; p.hp = ST.signals.K.HULL_FLOOR * p.maxHp; }]
};

// One of them in front of a card. role: the choice needs this specialist.
function atCard(kind, id, role) {
    const [spec, fill] = CAPTAINS[kind];
    const world = jsonClone(spec.world = spec.world || captain({ ...spec, where: MIDDLE }));
    if (role) hand(world, role, 0, 1);
    ST.crew.apply(world);
    const t = flight(world);
    fill(world, ST.ships.stats(world.player.ship), t.p);
    t.sim.signal = onScreen(id, 'ready');
    return t;
}

function books(t) {
    const p = t.world.player;
    return {
        cr: p.credits, fuel: p.ship.fuel, hull: t.p.hp / t.p.maxHp, cargo: Object.fromEntries(Object.entries(p.cargo).map(([id, e]) => [id, e.qty])),
        rep: { ...p.rep }, heat: ST.player.heat(t.world), days: (t.sim.flags.clockExtra || 0) / ST.world.K.SECONDS_PER_DAY, pods: sum(t.sim.pods, (x) => x.qty),
        rocks: t.sim.field ? t.sim.field.rocks.length : 0, crew: ST.crew.list(t.world).length
    };
}

// Which lines may stand for an effect of the list; the second and later ones are the stand-ins (a full tank, a full crew, nothing to tip).
const LINES = {
    cr: ['cr'], goods: ['goods', 'pods', 'cr'], fuel: ['fuel'], hull: ['hull'], mend: ['hull', 'fuel'], rep: ['rep'], clan: ['clan'], heat: ['heat'],
    days: ['days'], tip: ['tip', 'cr'], lead: ['lead', 'tip', 'cr'], crew: ['crew', 'cr'], rocks: ['rocks', 'cr'], fight: ['fight'], wake: ['wake'], leave: ['none']
};
const chipLines = new Set(); // every line of a result that has been seen

// The card promises in words what has really happened: every line is checked against the books of the captain.
function checkChips(was, now, chips, tank, label) {
    const total = (kind) => sum(chips.filter((c) => c.kind === kind), (c) => c.n);
    ['cr', 'pods', 'rocks', 'crew'].forEach((k) => assert.equal(now[k] - was[k], total(k), label + ' ' + k));
    // the card rounds: two lines about fuel to a tenth each, the hull to whole per cent, the time to hours, heat to whole points
    [['fuel', 1, 0.11], ['hull', 100, 0.51], ['days', 1, 0.03], ['heat', 1, 0.51]].forEach(([k, unit, tol]) => near(unit * (now[k] - was[k]), total(k), tol, label + ' ' + k));
    chips.filter((c) => c.faction).forEach((c) => near((now.rep[c.faction] || 0) - (was.rep[c.faction] || 0), c.n, 0.051, label + ' standing'));
    Object.keys({ ...was.cargo, ...now.cargo }).forEach((id) => {
        const goods = chips.filter((c) => c.kind === 'goods' && c.commodity === id);
        assert.equal((now.cargo[id] || 0) - (was.cargo[id] || 0), sum(goods, (c) => c.n), label + ' cargo ' + id);
    });
    assert.ok(now.cr >= 0 && Number.isInteger(now.cr) && now.fuel >= 0 && now.fuel <= tank, label + ' credits and tank stay possible');
    assert.ok(now.hull <= 1 && now.hull >= Math.min(was.hull, ST.signals.K.HULL_FLOOR) - 1e-9, label + ' no card takes the ship: ' + now.hull);
}

// Takes one choice until it ends the wanted way (another trip number is another throw of the dice) and checks everything around it.
// Returns false when the captain cannot pay for it.
function tryChoice(kind, row, choice, want) {
    const label = kind + ' ' + row.id + '.' + choice.id + (want ? ' good' : ' bad');
    const base = atCard(kind, row.id, choice.role);
    for (let trip = 1; trip < 200; trip++) {
        const [world, sim] = jsonClone([base.world, base.sim]);
        const t = { world, sim, p: sim.ents[0] };
        world.flags.sigT = trip;
        const card = ST.signals.open(sim, world);
        const shown = card.choices.find((c) => c.id === choice.id);
        [card.title, card.text, shown.label, shown.odds].concat(shown.reason || [], shown.roleText || [], shown.costs.map((c) => c.text)).forEach((x) => say(world, x));
        const was = books(t);
        const res = ST.signals.choose(sim, world, choice.id);
        assert.equal(res.ok, shown.enabled, label + ' does what the button says');
        if (!res.ok) {
            assert.ok(shown.reason && sim.signal.state === 'open', label + ' says why it cannot be paid and leaves the card open');
            deq(books(t), was, label + ' costs nothing when it is refused');
            return false;
        }
        if (res.result.ok !== want) continue;
        const { chips, text } = res.result;
        [text, world.log[0].text].concat(chips.map((c) => c.text)).forEach((x) => say(world, x));
        chips.forEach((c) => chipLines.add(c.text.key));
        checkChips(was, books(t), chips, ST.ships.stats(world.player.ship).fuel, label);
        (want ? choice.good : choice.bad).forEach(([effect]) => assert.ok(chips.some((c) => LINES[effect].includes(c.kind)), label + ' does not mention ' + effect));
        assert.equal(ST.signals.choose(sim, world, choice.id).ok, false, label + ' pays only once');
        ST.signals.close(sim, world);
        const pirates = sim.ents.filter((e) => e.role === 'pirate' && e.ai.state === 'attack').length;
        assert.equal(pirates, sum(chips.filter((c) => c.kind === 'fight'), (c) => c.n), label + ' brings the pirates it announces');
        assertJsonSafe(world, label);
        play(t, 0.5);
        assert.ok(sim.signal === null && sim.t >= 0.5, label + ' closes the card and lets the flight go on');
        return true;
    }
    throw new Error(label + ' never happens');
}

for (const kind of Object.keys(CAPTAINS)) {
    await check('life-signals-choices-' + kind, () => {
        assert.equal(ST.signalsData.LIST.length, 20);
        const both = (choice) => (choice.p === undefined ? [true] : [true, false]);
        const paid = ST.signalsData.LIST.flatMap((row) => row.choices.flatMap((choice) => both(choice).map((want) => tryChoice(kind, row, choice, want))));
        const refused = paid.filter((x) => !x).length;
        // whoever has everything can pay everything; whoever has nothing is refused wherever a card asks for credits, fuel or goods
        if (kind === 'poor') assert.ok(refused >= 10, 'refused: ' + refused);
        else assert.equal(refused, 0);
    });
}

const enemyOf = (t) => t.sim.ents.find((e) => e.flags.legend);
const markOf = (world, id) => ST.legends.marks(world).find((m) => m.id === id);

// A captain who has just jumped into the system of the first lair, which two leads have shown him.
function atLair(crew = []) {
    const world = captain({ hull: 'caravel', credits: 30000, crew });
    assert.ok(ST.legends.hunt(world, 'kettle').ok);
    for (let n = 0; n < 2; n++) say(world, ST.legends.addLead(world, 'signal'));
    world.loc.s = markOf(world, 'kettle').s;
    return flight(world, { lair: true });
}

// Quick travel ends short of the lair, and the card comes up. No encounter on the way: the trip before had one.
function toLairCard(t) {
    t.sim.flags.travelLastEnc = t.sim.flags.trips || 0;
    assert.ok(ST.sim.quickTravel(t.sim, t.world, {}).ok, 'the course to the lair is set by itself');
    play(t, 10, {}, () => !!t.sim.signal && t.sim.signal.state === 'ready');
    const card = ST.signals.open(t.sim, t.world);
    assert.equal(card.id, 'lair');
    [card.title, card.text].concat(...card.choices.map((c) => [c.label, c.odds])).forEach((x) => say(t.world, x));
    return card.choices.map((c) => c.id);
}

function answerLair(t, id) {
    const res = ST.signals.choose(t.sim, t.world, id);
    assert.ok(res.ok, id + ': ' + res.reason);
    [res.result.text].concat(res.result.chips.map((c) => c.text)).forEach((x) => say(t.world, x));
    res.result.chips.forEach((c) => chipLines.add(c.text.key));
    ST.signals.close(t.sim, t.world);
    assertJsonSafe(t.world, 'lair ' + id);
}

await check('life-signals-lair-replacement', () => {
    for (const forced of [false, true]) {
        const { sim, world, p } = atLair();
        Object.assign(p, { x: sim.lair.x, y: sim.lair.y });
        sim.alert = forced ? 1 : 0;
        const f = Object.assign(world.flags, { sigDry: 0, sigRest: 1, sigFirst: 1, sigLast: 'ab' });
        sim.signal = { id: 'test', state: 'pending', first: true };
        ST.legends.tick(sim, world);
        if (forced) assert.equal(sim.lair.state, 'awake');
        else assert.equal(sim.signal.id, 'lair');
        deq([f.sigDry, f.sigRest, f.sigFirst, f.sigLast], [ST.signals.K.DRY_MAX, 0, 0, 'a']);
    }
    const { sim, world } = atLair();
    sim.signal = { id: 'test', state: 'ready', told: true };
    world.flags.sigLast = 'ab';
    assert.ok(ST.signals.lair(sim, world));
    assert.equal(world.flags.sigLast, 'ab', 'an announced signal still counts');
});

await check('life-signals-lair', () => {
    const loud = atLair();
    deq(toLairCard(loud), ['attack', 'retreat'], 'nobody can sneak in without a scout');
    answerLair(loud, 'attack');
    assert.ok(enemyOf(loud).stance === 'hostile' && enemyOf(loud).shield === enemyOf(loud).maxShield, 'she comes out with her shield up');
    const away = atLair();
    toLairCard(away);
    answerLair(away, 'retreat');
    assert.equal(ofType(play(away, 20), 'signal').length, 0, 'whoever turns away is not asked the same again at once');
    assert.ok(!enemyOf(away) && Math.hypot(away.p.vx, away.p.vy) < 1, 'nobody comes, and the ship does not drift into the lair');
    const soft = atLair(['scout']);
    deq(toLairCard(soft), ['attack', 'retreat', 'sneak'], 'a scout knows a third way');
    answerLair(soft, 'sneak');
    near(enemyOf(soft).shield, 0.5 * enemyOf(soft).maxShield, 1, 'surprised with half her shield');
    // together all these captains have now seen every line of a result that the texts know, so none of them is untested
    deq([...chipLines].sort(), Object.keys(EN).filter((k) => k.startsWith('startrader.signal.chip.') && !k.endsWith('_one')).sort());
});

await check('life-signals-unopened', () => {
    // the quick trip home with automatic docking, once with a signal on arrival and once without; the captain only watches
    const world = captain({ where: SAFE });
    const land = (withSignal) => {
        const w = jsonClone(world);
        const t = flight(w);
        // two eventless trips behind him: this one brings a signal for certain; or the last one had a signal: this one is quiet
        Object.assign(w.flags, { sigFirst: 1, sigDry: withSignal ? 2 : 0, sigRest: withSignal ? 0 : 1 });
        t.sim.flags.travelLastEnc = 0;
        const port = t.sim.bodies.filter((b) => b.dock).sort((a, b) => dist(b, t.p) - dist(a, t.p))[0];
        ST.sim.setNav(t.sim, { kind: 'body', id: port.id });
        assert.ok(ST.sim.quickTravel(t.sim, w, { dock: true }).ok);
        assert.equal(ofType(play(t, 60), 'signal').length, withSignal ? 1 : 0);
        assert.ok(t.sim.end && t.sim.end.kind === 'dock' && ST.world.land(w, t.sim, port.id).ok && w.loc.dock === port.id, 'the ship docks');
        assertJsonSafe(w, 'after the landing');
        return t.sim.t;
    };
    const [quiet, called] = [land(false), land(true)];
    assert.ok(called > quiet && called < quiet + 0.6, 'the autopilot leaves half a second to open the card, no more: ' + called + ' and ' + quiet);
});

// ---- mining ----------------------------------------------------------------------------------------------------------
const BELT = (i) => i.belt && i.owner && i.security >= 3;
const podsOf = (t, commodity) => sum(t.sim.pods.filter((x) => !commodity || x.commodity === commodity), (x) => x.qty);
const rockState = (state) => has({ type: 'rock', state });
const launch = (world) => { const dockId = world.loc.dock; assert.ok(ST.world.launch(world).ok); return flight(world, {}, { from: 'dock', dockId }); };
// Quick travel without an encounter or a signal on the way: this trip is about the rocks.
function travel(t, nav, opts = {}) {
    t.sim.flags.travelLastEnc = t.sim.flags.trips || 0;
    t.world.flags.sigRest = 1;
    ST.sim.setNav(t.sim, nav);
    assert.ok(ST.sim.quickTravel(t.sim, t.world, opts).ok);
    return play(t, 90, {}, () => !t.sim.travel && !opts.dock);
}

await check('life-mining-trip', () => {
    const world = captain({ hull: 'sparrow', where: BELT });
    world.loc.dock = infoAt(world, world.loc.s).docks[0];
    const idle = jsonClone(world); // the same day in the same system, but this captain never touches a rock
    const fieldOf = (w) => launch(jsonClone(w)).sim.field.rocks.map((k) => [k.id, k.kind, k.x, k.y, k.r]);
    const t = launch(world);
    const { sim, p } = t;
    assert.ok(messages(travel(t, { kind: 'field', id: 'field' })).includes('mining.arrive'), 'the first visit explains the field');
    assert.ok(dist(p, sim.field) > sim.field.r, 'and ends in front of it, not in it');
    const rock = sim.field.rocks.filter((k) => !k.volatile && k.kind !== 'ice').sort((a, b) => dist(a, p) - dist(b, p))[0];
    ST.sim.setTarget(sim, rock.id);
    const cracked = play(t, 90, IN({ thrust: 1, fire: true }), rockState('break')).find((e) => e.state === 'break');
    assert.equal(cracked && cracked.id, rock.id, 'the small guns of a Sparrow are enough');
    assert.equal(podsOf(t, rock.commodity), cracked.qty, 'the pods hold what the rock promised');
    ST.simMining.setSweep(sim, true);
    play(t, 90, {}, () => !sim.sweep);
    deq([ST.player.cargoQty(world, rock.commodity), p.hp], [cracked.qty, p.maxHp], 'all of it ends up in the hold, without a scratch');
    travel(t, { kind: 'body', id: idle.loc.dock }, { dock: true });
    assert.ok(ST.world.land(world, sim, sim.end.dockId).ok && world.day - idle.day < 1.5, 'home again after a day, not after a week');
    const purse = world.player.credits;
    const sold = ST.economy.trade(world, world.loc.dock, rock.commodity, cracked.qty, 'sell');
    assert.ok(sold.ok && sold.total > 0 && world.player.credits === purse + sold.total, 'the port buys it: ' + sold.reason);
    assert.equal(record(t), 'clean', 'shooting at rocks is nobody\'s business');
    assertJsonSafe(world, 'after a mining trip');
    deq(fieldOf(world), fieldOf(idle).filter((k) => k[0] !== rock.id), 'on the next visit exactly this rock is gone');
    [world, idle].forEach((w) => ST.world.advance(w, M.WINDOW));
    deq(fieldOf(world), fieldOf(idle), 'after the window everybody finds the same fresh field');
    assert.ok(fieldOf(world).length >= M.COUNT_MIN);
});

// A Sparrow 150 u in front of a single rock that does not turn. face: where the ship stands, seen from the vein (0 = in front of it).
function atRock({ gun = 'pulse_laser', kind = 'ore', r = 40, gap = 150, face = 0, volatile = false } = {}) {
    const t = flight(captain({ hull: 'sparrow', fit: { primary: [gun] }, where: BELT }));
    const rock = t.sim.field.rocks[0];
    const { commodity, hp } = ST.simMining.KINDS[kind];
    Object.assign(rock, { kind, commodity, hp, maxHp: hp, r, volatile, spin: 0, rot: 0, vein: 0 });
    t.sim.field.rocks = [rock];
    park(t, rock.x + Math.cos(face) * (r + gap), rock.y + Math.sin(face) * (r + gap), face + Math.PI);
    return { ...t, rock };
}

await check('life-mining-vein', () => {
    // shoots until the rock is gone and counts the tonnes; the ship stays where it is
    const crack = (o) => {
        const t = atRock(o);
        const { x, y, heading } = t.p;
        const events = play(t, 120, () => { park(t, x, y, heading); return IN({ fire: true }); }, () => !t.sim.field.rocks.length);
        assert.equal(messages(events).includes('mining.cracked_vein'), !o.face, 'the captain is told when he has met the vein');
        return podsOf(t, t.rock.commodity);
    };
    // the vein pays double, a volatile rock half as much again; [kind, radius, tonnes from the back, from the vein]
    [['ore', 48, 5, 10], ['ore', 24, 3, 6], ['ice', 36, 4, 8], ['crystal', 40, 1, 2], ['gem', 40, 1, 2]].forEach(([kind, r, back, vein]) => {
        deq([crack({ kind, r, face: Math.PI }), crack({ kind, r })], [back, vein], kind + ' ' + r);
    });
    assert.equal(crack({ kind: 'ore', r: 48, volatile: true, gap: 230 }), 15, 'a volatile rock, all of it from the vein: 5 x 2 x 1.5');
});

await check('life-mining-laser', () => {
    // what one gun takes from a rock and from the hull of a ship in the same three seconds at the same distance
    const bite = (gun, onShip) => {
        const t = atRock({ gun, kind: 'gem' });
        const goal = onShip ? target(t, 'leviathan', t.rock.x, t.rock.y) : t.rock;
        if (onShip) { t.sim.field.rocks = []; park(t, goal.x + goal.stats.radius + 150, goal.y, Math.PI); }
        const { hp } = goal;
        play(t, 3, { fire: true });
        assert.ok(goal.hp < hp && goal.hp > 0, gun + ' hits and does not finish within the trial');
        return hp - goal.hp;
    };
    // a trial ends between two shots, so the ratio is good to a few per cent
    near(bite('mining_laser') / bite('mining_laser', true), M.LASER, 0.2, 'the mining laser on rock');
    near(bite('pulse_laser') / bite('pulse_laser', true), 1, 0.2, 'an ordinary gun');
    assert.ok(M.LASER === 9 && bite('mining_laser') > 2 * bite('pulse_laser'), 'so it is worth its slot in a field');
});

await check('life-mining-volatile', () => {
    // d: how far from the middle of the rock the ship stands when the fuse starts to burn. Returns what the blast did to the ship.
    const blow = (d, set = {}, input = {}) => {
        const t = atRock({ volatile: true });
        t.rock.hp = 1;
        ST.sim.setTarget(t.sim, t.rock.id);
        const events = play(t, 5, IN({ fire: true }), rockState('warn'));
        assert.ok(messages(events).includes('mining.volatile') && t.sim.field.rocks.length === 1, 'it warns in words and does not burst at once');
        Object.assign(park(t, t.rock.x + d, t.rock.y, Math.PI), set);
        const [was, warned] = [t.p.hp + t.p.shield, t.sim.t];
        play(t, 5, input, rockState('blast'));
        near(t.sim.t - warned, M.FUSE, 0.04, 'the time to back off'); // two ticks
        return { lost: was - t.p.hp - t.p.shield, alive: !t.sim.end && t.p.hp > 0 };
    };
    const [close, further] = [blow(80).lost, blow(120).lost];
    assert.ok(close > further && further > 0, 'the closer the worse: ' + close + ' and ' + further);
    assert.equal(blow(M.BLAST + 1).lost, 0, 'outside of the ring on the screen nothing happens');
    assert.ok(blow(80, { shield: 0, hp: 5 }).alive, 'a rock never kills the captain');
    assert.equal(blow(120, {}, IN()).lost, 0, 'the warning leaves time: the aim assist alone backs a Sparrow out of the blast');
});

// Two rocks have just been cracked in a full field: their pods float among the other rocks, and the captain starts the pod sweep.
function sweeping(room) {
    const t = flight(captain({ hull: 'sparrow', where: BELT }));
    const { sim, world, p } = t;
    const first = sim.field.rocks[0];
    const crack = (k) => { k.volatile = false; ST.simMining.damage(sim, world, k, 1e6, 'pulse_laser', k.x + k.r, k.y); };
    park(t, sim.field.x - sim.field.r - 100, sim.field.y);
    sim.field.rocks.slice().sort((a, b) => dist(a, first) - dist(b, first)).slice(0, 2).forEach(crack);
    play(t, 1);
    assert.ok(sim.pods.length >= 2 && sim.field.rocks.length > 5 && sim.pods.every((x) => dist(x, p) > 200), 'nothing is within reach of the scoop yet');
    if (room) ST.player.addCargo(world, 'water', ST.ships.cargoFree(world.player, world) - room, 0);
    const [total, free] = [podsOf(t), ST.ships.cargoFree(world.player, world)];
    assert.ok(ST.simMining.setSweep(sim, true).ok);
    return { ...t, total, loaded: () => free - ST.ships.cargoFree(world.player, world) };
}

await check('life-mining-sweep', () => {
    // [room in the hold (0 = all of it), what the captain hears at the end, why he cannot start the sweep again]
    [[0, 'mining.swept', 'no_pods'], [2, 'mining.hold_full', 'hold_full']].forEach(([room, message, reason]) => {
        const t = sweeping(room);
        const events = play(t, 120, {}, () => !t.sim.sweep);
        assert.ok(messages(events).includes(message), 'he hears why it ends: ' + message);
        deq([t.loaded(), podsOf(t)], room ? [room, t.total - room] : [t.total, 0], 'every pod for which there is room is aboard');
        assert.ok(!ofType(events, 'collide').length && Math.hypot(t.p.vx, t.p.vy) < 15, 'no rock was touched, and the ship waits for orders');
        const again = ST.simMining.setSweep(t.sim, true);
        assert.ok(again.reason === reason && say(t.world, again.text));
    });
    // any touch of the controls ends it at once and for good
    [{ turn: 1 }, { thrust: 1 }, { thrust: -1 }].forEach((input) => {
        const t = sweeping();
        play(t, 2);
        assert.ok(t.sim.sweep, 'it runs by itself');
        play(t, 1 / 60, input);
        assert.equal(t.sim.sweep, false, JSON.stringify(input) + ': the captain takes over in the same moment');
        play(t, 5);
        assert.equal(t.sim.sweep, false);
    });
});

// ---- crew ------------------------------------------------------------------------------------------------------------
// The same captain in the same port, once alone and once with one specialist who has served long enough for the top level.
function pair(role) {
    const alone = captain({ hull: 'leviathan', credits: 500000, where: MIDDLE });
    alone.loc.dock = infoAt(alone, alone.loc.s).docks[0];
    ST.goods.LIST.forEach((g) => ST.player.addCargo(alone, g.id, 2, 0));
    const crewed = jsonClone(alone);
    hand(crewed, role, ST.crew.LEVELS[2], 1);
    ST.crew.apply(crewed);
    return [alone, crewed];
}

// Everything that costs money in port, and every chance and price on a card of space.
function numbers(w) {
    const { sim, world } = flight(inSpace(w));
    return {
        trades: ST.goods.LIST.map((g) => ['buy', 'sell'].map((side) => ST.economy.quote(w, w.loc.dock, g.id, 2, side)).map((q) => q.reason || q.total)),
        port: ST.player.prices(w, ST.galaxy.dock(w.seed, w.loc.dock)),
        shops: ['outfitterStock', 'shipyardStock'].map((shop) => ST.player[shop](w, w.loc.dock).map((r) => [r.id, r.price])),
        cards: ST.signalsData.LIST.map(({ id }) => {
            sim.signal = onScreen(id, 'open');
            return ST.signals.view(sim, world).choices.filter((c) => !c.role).map((c) => [c.id, c.odds.p, c.costs.map((k) => k.n)]);
        })
    };
}

await check('life-crew-level-3', () => {
    // the numbers the crew card promises; every other stat of the ship, every price and every chance stays what it was
    const promise = {
        gunner: { dmg: 1.2, dps: 1.2 }, navigator: { fuelRate: 0.65 }, scout: { scan: 1.6 }, engineer: { repair: '+1.2' }, broker: { feeCut: '+0.8' }, medic: {}
    };
    ST.crew.ROLES.forEach((role) => {
        const [alone, crewed] = pair(role);
        const [was, now] = [alone, crewed].map((w) => jsonClone(ST.ships.stats(w.player.ship)));
        Object.entries(promise[role]).forEach(([stat, by]) => {
            near(now[stat], typeof by === 'string' ? was[stat] + Number(by) : was[stat] * by, 1e-9, role + ' ' + stat);
            now[stat] = was[stat];
        });
        deq(now, was, role + ' changes no other stat');
        const [before, after] = [alone, crewed].map(numbers);
        if (role === 'broker') { assert.notDeepStrictEqual(after.trades, before.trades); after.trades = before.trades; }
        deq(after, before, role + ' changes no other price and no chance');
        say(crewed, ST.crew.list(crewed)[0].effect);
    });
});

await check('life-crew-at-work', () => {
    // broker and medic: no number on the ship's sheet shows what they are worth, so it is measured where the captain feels it
    const [dear, cheap] = pair('broker').map((w) => {
        // one crate bought and handed back, each time compared with the market price the deal leads to: the rest has stuck to merchant and port
        const price = () => ST.economy.market(w, w.loc.dock).rows.find((r) => r.id === 'robots').mid;
        const deal = (side) => ST.economy.trade(w, w.loc.dock, 'robots', 1, side).total;
        deal('buy'); // from here on the merchant counts whole crates
        const before = price();
        return deal('buy') - price() + before - deal('sell');
    });
    // the card says 80 per cent less; no merchant goes below half a per cent, so of a margin that was small already up to a quarter stays
    near(cheap / dear, 0.2, 0.05, 'broker: lost to spread and tax');
    const [hurt, nursed] = pair('medic').map((w) => [['derelict', 'strip', 'hull'], ['plague', 'samples', 'days']].map(([id, choice, book]) => {
        const t = flight(inSpace(w));
        t.world.flags.sigT = 12; // the dice of this trip let both of them end badly
        t.sim.signal = onScreen(id, 'open');
        const was = books(t)[book];
        assert.equal(ST.signals.choose(t.sim, t.world, choice).result.ok, false);
        return books(t)[book] - was;
    }));
    hurt.forEach((loss, i) => near(nursed[i] / loss, 0.2, 0.001, 'medic: ' + ['hull', 'time'][i] + ' lost in a mishap'));
});

await check('life-crew-levels', () => {
    const world = captain({ hull: 'sparrow', credits: 90000, crew: ['gunner'], where: MIDDLE });
    const port = infoAt(world, world.loc.s).docks[0];
    const levels = [];
    for (let day = 0; day <= 65; day++) {
        levels.push(ST.crew.list(world)[0].level);
        near(ST.ships.stats(world.player.ship).dmg, [1.08, 1.14, 1.2][levels[day] - 1], 1e-9, 'day ' + day + ': the ship has the effect of the level');
        ST.world.advance(world, 1);
    }
    deq([levels[0], levels.indexOf(2), levels.indexOf(3), levels[65]], [1, 20, 60, 3], 'promoted after twenty and after sixty days');
    const news = () => ST.world.land(world, null, port).msgs.filter((m) => m.key === 'startrader.crew.msg.level').map((m) => say(world, m));
    const told = news();
    assert.ok(told.length === 1 && told[0].includes('20 %'), 'the captain is told in port, with the new number: ' + told);
    assert.ok(ST.world.launch(world).ok);
    deq(news(), [], 'but only once');
});

await check('life-crew-unpaid', () => {
    // 100 credits always stay in the till for fuel, so a captain with 100 credits pays nobody
    const start = captain({ hull: 'mule', credits: 100, crew: ['broker', 'gunner'], days: 25, where: MIDDLE });
    const port = infoAt(start, start.loc.s).docks[0];
    const wages = ST.crew.payroll(start).day;
    const dayAndPort = (w) => {
        ST.world.advance(w, 1);
        const { msgs } = ST.world.land(w, null, port);
        msgs.forEach((m) => say(w, m));
        return msgs.map((m) => m.key.replace('startrader.crew.msg.', ''));
    };
    // [what the captain does after the first day without pay, how many leave him after the second one, the wages he still owes then]
    [
        ['nothing', () => {}, 2, 0],
        ['he pays in port', (w) => { w.player.credits += 3 * wages; assert.equal(ST.crew.settle(w).paid, wages); }, 0, 0],
        ['he has money again on the next pay day', (w) => { w.player.credits += 3 * wages; }, 0, 0],
        ['he brings goods that are worth the wages', (w) => { ST.player.addCargo(w, 'machinery', 10, 0); }, 0, 2 * wages]
    ].forEach(([what, help, leave, owed]) => {
        const w = jsonClone(start);
        assert.ok(dayAndPort(w).includes('wait_all'), 'after one day they say that they are waiting');
        deq([w.player.crew.length, w.player.credits], [2, 100], 'but nobody leaves, and the last credits stay with the captain');
        help(w);
        assert.ok(ST.world.launch(w).ok);
        assert.equal(dayAndPort(w).filter((k) => k === 'left').length, leave, what);
        deq([w.player.crew.length, ST.crew.payroll(w).owed], [2 - leave, owed], what);
        near(ST.ships.stats(w.player.ship).dmg, leave ? 1 : 1.14, 1e-9, what + ': the skill goes and stays with the gunner');
    });
});

// ---- legends ---------------------------------------------------------------------------------------------------------
// Brings the captain into the nearest port that lets him in and has what he needs. The flights between are taken as flown.
function dockAt(world, suits) {
    const gal = ST.world.galaxy(world);
    const port = (s) => ST.galaxy.dockables(gal.systems[s]).find((d) => ST.law.canDock(world, d.id).ok && suits(d));
    const s = [world.loc.s].concat(ST.galaxy.systemsNear(gal, world.loc.s, 9999)).find(port);
    world.loc = { g: world.loc.g, s, dock: port(s).id, pos: null };
    return port(s);
}

// A drink for the bartender every day, until he knows something about the hunted legend. Returns the number of drinks.
function askAround(world) {
    const dock = dockAt(world, (d) => d.services.cantina);
    const known = () => ST.legends.marks(world).map((m) => m.kind).join();
    const was = known();
    let drinks = 0;
    while (known() === was) {
        assert.ok(++drinks <= 3, 'three drinks and no lead');
        world.day += 1;
        const talk = ST.dialogue.portTalk(world, dock, 'bartender', 'ask');
        ST.dialogue.choose(world, null, talk, 'rumour');
        say(world, talk.vars.rumour);
    }
    return drinks;
}

// The captain waits in one place and is mended all the time, so that the trial does not end with his ship.
const holding = (t) => () => { Object.assign(t.p, { hp: t.p.maxHp, vx: 0, vy: 0 }); return {}; };
const minesOf = (t, id) => t.sim.shots.filter((s) => s.kind === 'mine' && s.owner === id).length;

// What the trick of a legend does to the captain. e: the ship of the legend.
const TRICK = {
    kettle: (t) => assert.equal(t.sim.ents.filter((o) => o.flags.legendMate && o.stance === 'hostile').length, 2, 'two of his boys join in'),
    rustjaw: (t, e) => {
        // the captain keeps his distance until the pirate takes aim, and then stays where he is
        const rammed = has({ type: 'hit', kind: 'ram', by: e.id, target: 1 });
        const wait = () => { if (!t.sim.lair.trick) park(t, e.x + 450, e.y); return holding(t)(); };
        assert.ok(rammed(play(t, 20, wait, rammed)), 'his charge hits whoever does not get out of the way');
    },
    sszil: (t, e) => assert.equal(minesOf(t, e.id), 3, 'three mines on the captain\'s way'),
    iikra: (t, e) => {
        e.mounts = []; // with her guns silent only the storm is left: it eats shield and energy of whoever stays inside, and nothing further out
        const lost = (d, what, max) => { t.p[what] = t.p[max]; play(t, 1, () => { park(t, e.x + d, e.y); return {}; }); return 1 - t.p[what] / t.p[max]; };
        near(lost(300, 'shield', 'maxShield'), 0.12, 0.01, 'shield lost in a second inside');
        assert.ok(lost(300, 'energy', 'maxEnergy') > 0.05, 'the battery runs down although nobody uses it');
        deq([lost(600, 'shield', 'maxShield'), lost(600, 'energy', 'maxEnergy')], [0, 0], 'whoever flies out of the ring is safe');
    },
    vesper: (t, e) => { const { hp } = e; play(t, 1); near((e.hp - hp) / e.maxHp, ST.legends.TRICKS.vesper.HEAL, 0.005, 'her drones sew the hull up'); },
    abbot: (t, e) => {
        park(t, e.x + 1000, e.y);
        play(t, 0.1);
        assert.ok(e.cloaked && t.sim.target !== e.id && !ST.sim.contacts(t.sim).some((c) => c.id === e.id), 'he is gone from the scanner');
        play(t, 8, holding(t), () => !e.cloaked);
        assert.ok(!e.cloaked && dist(e, t.p) < 700, 'then he is back, much closer: ' + dist(e, t.p));
    }
};

// What the poster promises about the prize, measured in flight: [what the same ship flies instead, the trial, what must come out of it with the
// prize (a) and without it (b)].
const PRIZE = {
    kettle: [{}, (x) => { x.p.energy = 0; play(x, 3); return [x.p.maxEnergy, x.p.energy]; }, (a, b) => a[0] === b[0] + 80 && a[1] > b[1]],
    rustjaw: [{}, (x) => {
        const foe = target(x, 'corsair', x.p.x + 200, x.p.y);
        Object.assign(x.p, { hp: 300, shield: 0, maxShield: 0, vx: x.p.stats.speed });
        play(x, 2, { thrust: 1 });
        return [300 - x.p.hp, 1e5 - foe.hp]; // what the ram costs the captain and the other one
    }, (a, b) => a[0] < 0.4 * b[0] && Math.abs(a[1] / b[1] - 2) < 0.1],
    sszil: [{ secondary: ['mine'] }, (x) => { // the most mines that are out at once while he drops them on the run
        let most = 0;
        play(x, 30, () => { most = Math.max(most, minesOf(x, 1)); return { thrust: 1, fire2: x.sim.tick % 4 === 0 }; });
        return most;
    }, (a, b) => a === 14 && b === 8],
    iikra: [{}, (x) => { x.p.shield = 0; play(x, 6); return [x.p.maxShield, x.p.shield]; }, (a, b) => a[0] === b[0] + 80 && a[1] > b[1]],
    vesper: [{ utility: ['repair_drone'] }, (x) => { play(x, 10); x.p.hp = 10; play(x, 30); return x.p.hp - 10; }, (a, b) => a > 2 * b],
    abbot: [{ utility: ['cloak'] }, (x) => { x.p.energy = 0.5 * x.p.maxEnergy; ST.sim.toggleCloak(x.sim); play(x, 3); return x.p.cloaked && x.p.energy; }, (a, b) => a > b + 50]
};

const LASERS = { ...UNARMED, primary: ['pulse_laser', 'pulse_laser', 'pulse_laser'] };
const career = captain({ hull: 'caravel', fit: LASERS, credits: 30000 });

for (const { id, index, item } of ST.legends.LIST) {
    // one career hunts all six, one check each: the later ones need the posters that the earlier ones bring
    await check('life-legend-' + id, () => {
        const world = career;
        const poster = () => ST.legends.posters(world).find((p) => p.id === id);
        assert.equal(ST.legends.posters(world).length, Math.min(6, 2 + index), 'three posters hang, every defeat brings the next one');
        const p = poster();
        [p.name, p.title, p.crime, p.trick, p.next, p.prize.effect, p.threat.text].forEach((x) => say(world, x));
        assert.ok(ST.legends.hunt(world, id).ok);
        askAround(world);
        const region = markOf(world, id);
        Object.assign(world.loc, { s: region.s, dock: null });
        assert.equal(askAround(world), 1, 'where they know her the first drink is enough');
        const lair = markOf(world, id);
        deq([region.kind, lair.kind], ['region', 'lair'], 'the first lead names the region, the second one the lair');
        say(world, poster().next);
        Object.assign(world.loc, { s: lair.s, dock: null });
        const t = flight(world, { lair: true });
        toLairCard(t);
        answerLair(t, 'attack');
        const e = enemyOf(t);
        assert.equal(e.flags.legend, id);
        if (id === 'kettle' || id === 'vesper') e.hp = 0.65 * e.maxHp; // these two tricks belong to a damaged ship
        const fired = has({ type: 'legend', state: 'trick', trick: id, on: true });
        assert.ok(fired(play(t, 60, holding(t), fired)), 'the trick comes within a minute');
        TRICK[id](t, e);
        // the fight is cut short: her hull is down to the last point, and the captain sits in front of her and fires
        const fight = () => { Object.assign(e, { shield: 0, hp: Math.min(e.hp, 1) }); park(t, e.x - 200, e.y); t.p.hp = t.p.maxHp; return IN({ fire: true }); };
        const isDown = has({ type: 'kill', id: e.id, byPlayer: true });
        const end = play(t, 20, fight, isDown);
        assert.ok(isDown(end), 'the captain\'s own guns bring her down');
        const heard = messages(end.concat(play(t, 10)));
        deq(['prize', 'poster'].map((k) => heard.includes('legend.msg.' + k)), [true, index <= 3], 'he hears of the prize and of the next poster');
        deq([t.sim.ents.filter((o) => o.stance === 'hostile').length, poster().state], [0, 3], 'her people give up, and the poster is crossed out');
        dockAt(world, (d) => d.services.admin);
        const purse = world.player.credits;
        const claim = ST.law.claimBounties(world, world.loc.dock);
        assert.equal(world.player.credits - purse, p.bounty * (1 + claim.bonus / 100), 'an office pays the poster, and a famous hunter gets some more');
        deq([p.bounty, ST.law.payableClaims(world, world.loc.dock)], [[6000, 10000, 16000, 24000, 36000, 50000][index - 1], 0], 'the sixth is worth most, and no office pays twice');
        const dock = dockAt(world, (d) => d.services.outfitter > 0);
        const row = ST.player.outfitterStock(world, dock.id).find((r) => r.id === item);
        deq([row.price, row.available], [0, true], 'every outfitter fits the prize for free');
        world.player.ship = ST.ships.create('caravel', { fit: UNARMED });
        assert.equal(ST.player.buyItem(world, dock.id, ST.equipment.get(item).slot, 0, item).paid, 0);
        if (id === 'sszil') assert.equal(ST.player.buyAmmo(world, dock.id, item).n, 16, 'the rack comes empty, the outfitter fills it');
        const [instead, trial, promise] = PRIZE[id];
        const [a, b] = [world.player.ship, ST.ships.create('caravel', { fit: { ...UNARMED, ...instead } })].map((ship) => {
            const x = flight({ ...inSpace(world), player: { ...jsonClone(world.player), ship } });
            park(x, 60000, 60000);
            return trial(x);
        });
        assert.ok(promise(a, b), 'the prize keeps the promise of its poster: ' + a + ' instead of ' + b);
        world.player.ship = ST.ships.create('caravel', { fit: LASERS });
        assertJsonSafe(world, 'after ' + id);
        if (index < 6) return;
        deq([ST.legends.owned(world).length, ST.legends.marks(world).length, record(t)], [6, 0, 'clean'], 'six prizes, nobody left, an honest career');
        world.log.concat(world.news).forEach((l) => say(world, l.text));
    });
}

// ---- saves -----------------------------------------------------------------------------------------------------------
const NEW_FLAGS = /^(sig|lg|mine\.|crewUp|assist|guide|landedElsewhere)/;
// A captain in port with something of everything: crew with wages owed, a cracked rock, signals behind him and two legends in his book.
function busyCaptain() {
    const world = captain({ hull: 'leviathan', credits: 50000, where: BELT });
    world.player.crew = [['broker', 33, 1], ['gunner', 61, 0], ['navigator', 5, 0]].map(([role, days, missed], i) => ({ id: i + 1, role, seed: 77 + i, days, missed }));
    ST.crew.apply(world);
    const { sim } = flight(world);
    ST.simMining.damage(sim, world, sim.field.rocks.find((k) => !k.volatile), 1e6, 'pulse_laser', 0, 0);
    for (let n = 0; n < 6; n++) flight(world);
    [['rustjaw', 1], ['kettle', 2]].forEach(([id, leads]) => { ST.legends.hunt(world, id); for (let n = 0; n < leads; n++) ST.legends.addLead(world, 'signal'); });
    dockAt(world, (d) => d.services.cantina);
    return world;
}

function load(text) {
    const res = ST.save.import(text);
    deq([res.ok, res.reason, res.warnings], [true, null, []], 'loads without a complaint');
    return res.world;
}

await check('life-save-round-trip', () => {
    const world = busyCaptain();
    assert.ok(Object.keys(world.flags).filter((k) => NEW_FLAGS.test(k)).length > 12, 'this captain really has something to lose');
    const file = ST.save.export(world);
    const back = load(file);
    deq([back.player.crew, back.player.ship, back.flags], [world.player.crew, world.player.ship, world.flags]);
    assert.ok(ST.save.export(back) === file, 'saving again writes the same file');
    // and the game goes on as if it had never been closed: the same crew, wall of posters, signal, field and lair
    const scene = (w, s) => { const { signal, field, lair } = flight(inSpace(w, s), { signal: true, lair: true }).sim; return [signal, field, lair]; };
    const next = (w) => [ST.crew.list(w), ST.legends.posters(w), scene(w), scene(w, markOf(w, 'kettle').s)];
    deq(next(back), next(world));
});

await check('life-save-old', () => {
    // a save from before signals, mining, crew and legends knows none of their fields
    const file = JSON.parse(ST.save.export(busyCaptain()));
    delete file.world.player.crew;
    delete file.world.player.ship.mods;
    Object.keys(file.world.flags).filter((k) => NEW_FLAGS.test(k)).forEach((k) => delete file.world.flags[k]);
    const w = load(JSON.stringify(file));
    deq([w.player.crew, w.player.ship.mods || null, w.player.credits], [[], null, 50000]);
    // everything new is there from the first day on: posters, crew for hire, signals and a field
    const beginners = (d) => ST.crew.candidates(w, d.id).filter((c) => c.level === 1);
    const dock = dockAt(w, (d) => beginners(d).length > 0);
    assert.ok(ST.crew.hire(w, dock.id, beginners(dock)[0].id).ok);
    moveTo(w, BELT);
    const { signal, field } = flight(w, { signal: true }).sim;
    deq([ST.legends.posters(w).length, w.player.crew.length, !!signal, field.rocks.length >= M.COUNT_MIN], [3, 1, true, true]);
});

await check('life-save-damaged-crew', () => {
    const row = (id, role, more) => ({ id, role, seed: id * 11, days: 0, missed: 0, ...more });
    const file = JSON.parse(ST.save.export(busyCaptain())); // a leviathan: room for three
    [
        ['a job that does not exist', [row(1, 'cook'), row(2, 'gunner')], ['gunner']],
        ['more people than berths', ST.crew.ROLES.map((r, i) => row(i + 1, r)), ['gunner', 'engineer', 'navigator']],
        ['the same job twice', [row(1, 'medic', { days: 30 }), row(2, 'medic'), row(3, 'scout')], ['medic', 'scout']],
        ['holes and rubbish', [null, 'x', 7, [], {}, row(4, 'broker')], ['broker']],
        ['a name from the language itself', [row(1, '__proto__'), row(2, 'constructor'), row(3, 'scout')], ['scout']],
        ['words for numbers', [row(1, 'gunner', { seed: 'abc' }), row(2, 'medic', { days: 'many', missed: '3' })], ['medic']],
        ['two with one id', [row(5, 'gunner'), row(5, 'medic')], ['gunner', 'medic']],
        ['numbers beyond all bounds', [row(-4, 'gunner', { days: 1e9, missed: -7 }), row(1e9, 'medic', { days: -1, missed: 400 })], ['gunner', 'medic']],
        ['no list at all', { role: 'gunner' }, []]
    ].forEach(([what, crew, left]) => {
        file.world.player.crew = crew;
        file.world.player.ship.mods = { dmgMul: 99 }; // nobody gets a super ship out of a text editor
        const { world } = ST.save.import(JSON.stringify(file));
        const got = world.player.crew;
        deq(got.map((m) => m.role), left, what);
        assert.equal(new Set(got.map((m) => m.id)).size, got.length, what + ': everybody has an id of his own');
        got.forEach((m) => assert.ok([m.id, m.seed, m.days, m.missed].every((v) => Number.isInteger(v) && v >= 0) && m.missed <= 9, what + ': ' + JSON.stringify(m)));
        deq(world.player.ship.mods || null, ST.crew.modsOf(got), what + ': the ship has what this crew gives it');
        ST.crew.list(world).forEach((m) => [m.effect, m.line, m.story, m.roleText].forEach((x) => say(world, x)));
        ST.world.advance(world, 1);
    });
});

// ---- whose fault it was ----------------------------------------------------------------------------------------------
// The captain and another ship fly into each other. She has no shield, and by default no hull to spare. The speeds are those towards each other.
function crash(t, ship, mine, hers, hp = 1) {
    Object.assign(t.p, { x: 60000, y: 60000, vx: mine, vy: 0 });
    Object.assign(ship, { x: 60000 + t.p.stats.radius + ship.stats.radius + 2, y: 60000, vx: -hers, vy: 0, hp, shield: 0 });
    return play(t, 1);
}

// A beginner on the first day of his career, and a patrol that sees everything he does.
function beginner() {
    const world = newWorld();
    moveTo(world, MIDDLE);
    const t = flight(world);
    park(t, 60000, 60000);
    dummy(t, { role: 'police', hull: 'warden', x: 60000, y: 61000 });
    return t;
}

const killOf = (events, id) => ofType(events, 'kill').find((x) => x.id === id);

await check('life-blame-crash', () => {
    // [who dies, how he stands to the captain, speed of the captain, of the other, whether it is the captain's kill, what the law thinks of him]
    [
        ['trader', 'neutral', 0, 200, false, 'clean', 'a trader runs into the resting captain'],
        ['trader', 'neutral', 60, 140, false, 'clean', 'both fly, the trader faster'],
        ['civ', 'neutral', 0, 200, false, 'clean', 'a passenger ship'],
        ['trader', 'neutral', 200, 0, true, 'wanted', 'the captain rams a resting trader'],
        ['trader', 'neutral', 140, 60, true, 'wanted', 'both fly, the captain faster'],
        ['pirate', 'hostile', 0, 200, true, 'clean', 'a pirate who breaks his neck on the captain is still his'],
        ['police', 'hostile', 0, 200, true, 'wanted', 'a patrol that is already after him is not his free pass']
    ].forEach(([role, stance, mine, hers, byPlayer, state, what]) => {
        const t = beginner();
        const other = dummy(t, { role, hull: 'wasp', stance, x: 60300, y: 60000 });
        const events = crash(t, other, mine, hers);
        deq([killOf(events, other.id).byPlayer, ofType(events, 'crime').length > 0, record(t)], [byPlayer, state !== 'clean', state], what);
    });
    // the other way round: whoever runs the captain over has him on his conscience
    const t = beginner();
    const other = dummy(t, { role: 'trader', hull: 'marauder', x: 60300, y: 60000 });
    Object.assign(t.p, { hp: 1, shield: 0 });
    crash(t, other, 0, 200, 500);
    deq(t.sim.end, { kind: 'death', killer: other.id });
});

await check('life-blame-mines', () => {
    // a mine goes off next to a trader who does not survive it
    const mine = (hers) => {
        const t = beginner();
        const trader = Object.assign(dummy(t, { role: 'trader', hull: 'wasp', x: 60000, y: 59000 }), { hp: 1, shield: 0 });
        const layer = hers ? dummy(t, { role: 'pirate', hull: 'leviathan', stance: 'hostile', faction: null, flags: { legend: 'sszil' }, x: 61000, y: 60000 }) : t.p;
        const shot = ST.simWeapons.dropMine(t.sim, layer, { item: hers ? 'brood_rack' : 'mine' });
        Object.assign(shot, { x: trader.x + 60, y: trader.y, vx: 0, vy: 0 });
        const events = play(t, 3);
        const { killer, byPlayer } = killOf(events, trader.id);
        return [killer === layer.id, byPlayer, has({ type: 'crime', crime: 'murder' })(events), record(t)];
    };
    deq(mine(true), [true, false, false, 'clean'], 'the mine of a legend is her deed, also when she hunts the captain');
    deq(mine(false), [true, true, true, 'wanted'], 'the captain answers for his own');
});

await check('life-blame-rock', () => {
    // the captain sets off a volatile rock with a trader right beside it
    const t = atRock({ volatile: true, gap: 60 });
    t.rock.hp = 1;
    const trader = dummy(t, { role: 'trader', hull: 'mule', x: t.rock.x, y: t.rock.y + 100 });
    dummy(t, { role: 'police', hull: 'warden', x: t.rock.x, y: t.rock.y + 900 });
    const events = play(t, 1, { fire: true }).concat(play(t, 3));
    assert.ok(rockState('blast')(events));
    assert.equal(ofType(events, 'hit').find((e) => e.target === 1).by, 0, 'the captain gets his share, and nobody has shot at him');
    deq([trader.hp, trader.stance, ofType(events, 'crime').length, record(t)], [trader.maxHp, 'neutral', 0, 'clean'], 'nobody takes it for an attack');
});

await check('life-blame-old-bump', () => {
    // The captain nudges a trader: no crime, and the patrol does not care. A minute later the same trader runs into the captain, who has not
    // moved, and dies of it. That is the trader's own fault, just as in life-blame-crash; the old nudge must not turn it into a murder.
    const t = beginner();
    const trader = dummy(t, { role: 'trader', hull: 'mule', x: 60300, y: 60000 });
    assert.equal(ofType(crash(t, trader, 75, 0, trader.maxHp), 'collide').length, 1, 'the ships touch');
    play(t, 60);
    assert.equal(record(t), 'clean', 'nobody minds the nudge');
    deq([killOf(crash(t, trader, 0, 200), trader.id).byPlayer, record(t)], [false, 'clean'], 'the captain is not to blame');
});

summary();
