// StarTrader WP-D missions and dialogue suite: boards, templates, threat scaling, completion, chains, spawns, sanitising and conversations.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { loadCore, sampleWorld, check, summary, assertJsonSafe, jsonClone, scanCore, lineCount, ROOT_DIR, APP_DIR } from './startrader-test-kit.mjs';

const ST = loadCore();
assert.ok(ST.missions && ST.missionsGen && ST.dialogue, 'WP-D modules loaded');

const deq = (a, b, m) => assert.deepStrictEqual(jsonClone(a), jsonClone(b), m);
const G = 27;
const BASE = sampleWorld(ST);
const GAL = ST.galaxy.galaxy(BASE.seed, G);
const DOCKS = [];
for (const sys of GAL.systems) for (const d of ST.galaxy.dockables(sys)) DOCKS.push(d);
const SERVICED = DOCKS.filter((d) => d.services.cantina || d.services.admin);
const round10 = (x) => Math.round(x / 10) * 10;
const key = (r) => r && r.key;
const MAJORS = GAL.factions.map((f) => f.key);
const idx = (k) => Number(/-f(\d+)$/.exec(k)[1]);
const sysOf = (dockId) => 'g' + ST.galaxy.parseId(dockId).g + '-s' + ST.galaxy.parseId(dockId).s;

function worldWith(hull, mutate) {
    const w = JSON.parse(JSON.stringify(BASE));
    if (hull) w.player.ship = ST.ships.create(hull, { fit: 'default' });
    if (mutate) mutate(w);
    return w;
}
function place(world, dock) {
    const p = ST.galaxy.parseId(dock.id);
    world.loc = { g: p.g, s: p.s, dock: dock.id, pos: null };
}
function declareWar(world, a, b) {
    const st = world.diplo[G];
    st.wars = st.wars.filter((x) => !((x.a === idx(a) && x.b === idx(b)) || (x.a === idx(b) && x.b === idx(a))));
    st.wars.push({ a: idx(a), b: idx(b), since: st.epoch, exhaustion: 0 });
}
function dockById(id) { return ST.galaxy.dock(BASE.seed, id); }
function dockOf(m) { return dockById(m.from); }

// First offer matching pred, scanning boards window by window; the world is advanced as a side effect.
function findOffer(world, pred, opts) {
    const o = opts || {};
    const windows = o.windows || 12;
    const docks = o.docks || SERVICED;
    for (let k = 0; k < windows; k++) {
        for (const d of docks) {
            const hit = ST.missions.board(world, d).find((m) => pred(m, d));
            if (hit) return { dock: d, mission: hit };
        }
        world.day += 5;
    }
    return null;
}

function ev(world, e) { return ST.missions.onEvent(world, e); }
function docked(world, dockId) { return ev(world, { type: 'docked', dockId }); }

// Drives one active mission to its end the way the flow would.
function finish(world, m) {
    const flags = (mrole) => ({ mission: m.id, mrole });
    switch (m.type) {
        case 'courier': case 'passenger': case 'smuggling_run': case 'blockade_run': case 'freight':
            docked(world, m.to);
            break;
        case 'cargo_supply':
            ST.player.addCargo(world, m.cargo, m.qty, 0, 0);
            docked(world, m.to);
            break;
        case 'recon':
            if (m.data.mrole === 'wreck') ev(world, { type: 'board', id: 1, target: 9, ok: true, flags: flags('wreck') });
            else ST.missions.markReady(world, m);
            docked(world, m.to);
            break;
        case 'bounty_hunt':
            ev(world, { type: 'kill', id: 9, killer: 1, byPlayer: true, role: 'pirate', hull: m.data.foes[0], faction: null, size: 1, bounty: 0, flags: flags('target') });
            docked(world, m.to);
            break;
        case 'rescue':
            ev(world, { type: 'board', id: 1, target: 9, ok: true, flags: flags('survivor') });
            docked(world, m.to);
            break;
        case 'escort':
            ev(world, { type: 'jumpout', id: 9, flags: flags('escortee') });
            break;
        case 'privateer':
            for (let i = 0; i < m.data.targets; i++) ev(world, { type: 'kill', id: 9, killer: 1, byPlayer: true, role: 'trader', hull: 'mule', faction: m.data.vs, size: 1, bounty: 0, flags: {} });
            docked(world, m.to);
            break;
        case 'pirate_raid':
            ev(world, { type: 'kill', id: 9, killer: 1, byPlayer: true, role: 'trader', hull: 'packhorse', faction: null, size: 2, bounty: 0, flags: flags('convoy_lead') });
            docked(world, m.to);
            break;
        default: throw new Error('no driver for ' + m.type);
    }
}

function accepted(world, dock, m) {
    const r = ST.missions.accept(world, dock, m.id);
    assert.equal(r.ok, true, 'accept ' + m.type + ' ' + (r.reason && r.reason.key));
    return r.mission;
}

const FACTION_RE = /^g\d+-[fc]\d+$/;
const DOCK_RE = /^g\d+-s\d+-b\d+$/;
const OFFER_ID_RE = /^g\d+-s\d+-b\d+:\d+:\d+$/;

function validMission(m, world) {
    assert.ok(ST.missionsData.TYPES.includes(m.type), 'type ' + m.type);
    assert.ok(OFFER_ID_RE.test(m.id) || /^grant:/.test(m.id) || /:[23]$/.test(m.id), 'id ' + m.id);
    assert.ok(DOCK_RE.test(m.from));
    if (m.to !== null) { assert.ok(DOCK_RE.test(m.to)); assert.notEqual(m.to, m.from === m.to && !['bounty_hunt', 'rescue', 'recon', 'privateer', 'pirate_raid', 'escort'].includes(m.type) ? m.from : null, 'to differs from from for ' + m.type); }
    if (!['bounty_hunt', 'rescue', 'recon', 'privateer', 'pirate_raid'].includes(m.type) && m.to !== null && !m.data.chain) assert.notEqual(m.to, m.from, 'to differs ' + m.type);
    assert.ok(m.deadline > world.day, 'deadline ahead');
    assert.ok(Number.isInteger(m.reward) && m.reward >= 100 && m.reward <= 250000, 'reward ' + m.reward);
    assert.ok(FACTION_RE.test(m.faction));
    assert.equal(m.state, 'offered');
    assert.ok(m.giver && m.giver.name && m.giver.char && ST.species.TEMPERS.includes(m.giver.temper));
    assert.ok(Number.isInteger(m.qty) && m.qty >= 0 && m.qty <= 500);
    assert.equal(m.data.tpl, m.type);
    assertJsonSafe(m, m.id);
    const data = m.data;
    Object.keys(data).forEach((k) => assert.notEqual(data[k], undefined, 'undefined field ' + k));
    if (data.foes) { assert.ok(data.foes.length >= 1 && data.foes.length <= 4); data.foes.forEach((h) => assert.ok(ST.hulls.get(h))); }
    if (m.cargo) assert.ok(ST.goods.get(m.cargo));
}

await check('missions-board-stable', () => {
    const w = worldWith('sparrow');
    const d = SERVICED.find((x) => x.services.cantina && x.services.admin && x.pop >= 6);
    const b1 = ST.missions.board(w, d);
    const b2 = ST.missions.board(w, d);
    deq(b1, b2);
    assert.ok(b1.length >= 2);
    const twin = worldWith('sparrow');
    deq(ST.missions.board(twin, d), b1, 'same seed, dock, window and strength');
    assert.ok(b1.every((m) => m.id.startsWith(d.id + ':' + Math.floor(w.day / 5) + ':')));
    // another strength gives another board only through threats; the next window gives different offers
    const next = worldWith('sparrow', (x) => { x.day += 5; });
    const b3 = ST.missions.board(next, d);
    assert.notDeepEqual(jsonClone(b3.map((m) => m.id)), jsonClone(b1.map((m) => m.id)));
    // an accepted offer stays out of the board
    const pick = b1.find((m) => ST.missions.describe(w, m).lock === null);
    const r = ST.missions.accept(w, d, pick.id);
    assert.equal(r.ok, true);
    assert.equal(ST.missions.board(w, d).some((m) => m.id === pick.id), false);
    assert.equal(ST.missions.board(w, d).length, b1.length - 1);
    assert.equal(w.missions.active.length, 1);
    assert.equal(w.missions.taken[pick.id], w.day);
    const again = ST.missions.accept(w, d, pick.id);
    assert.equal(again.ok, false);
    assert.equal(key(again.reason), 'startrader.mission.lock.gone');
});

await check('missions-board-evict-taken', () => {
    const w = worldWith('sparrow');
    const d = SERVICED.find((x) => x.services.cantina && x.pop >= 5);
    const offer = ST.missions.board(w, d).find((m) => ST.missions.describe(w, m).lock === null);
    ST.missions.accept(w, d, offer.id);
    const others = SERVICED.filter((x) => x.id !== d.id).slice(0, 9);
    others.forEach((x) => ST.missions.board(w, x));
    assert.ok(Object.keys(w.missions.boards).length <= 8, 'at most 8 boards');
    assert.equal(w.missions.boards[d.id], undefined, 'the oldest board was evicted');
    const regenerated = ST.missions.board(w, d);
    assert.equal(regenerated.some((m) => m.id === offer.id), false, 'taken ids are dropped on regeneration');
    // also after completion
    const m = w.missions.active.find((x) => x.id === offer.id);
    finish(w, m);
    assert.equal(m.state === 'done' || m.state === 'ready' || m.state === 'active', true);
    others.forEach((x) => ST.missions.board(w, x));
    assert.equal(ST.missions.board(w, d).some((x) => x.id === offer.id), false);
    // pruned in the next window
    w.day += 5;
    ST.missions.board(w, d);
    assert.equal(Object.prototype.hasOwnProperty.call(w.missions.taken, offer.id), false);
    // cap of 200 entries
    for (let i = 0; i < 260; i++) w.missions.taken['g27-s1-b1:' + Math.floor(w.day / 5) + ':' + i] = w.day - i * 0.01;
    ST.missions.board(w, d);
    assert.ok(Object.keys(w.missions.taken).length <= 200);
});

await check('missions-board-count', () => {
    const w = worldWith('sparrow');
    let withService = 0;
    DOCKS.forEach((d) => {
        const list = ST.missions.board(w, d);
        if (d.services.cantina || d.services.admin) {
            withService += 1;
            assert.ok(list.length >= 2 && list.length <= 9, d.id + ' has ' + list.length);
        } else assert.equal(list.length, 0, d.id);
    });
    assert.ok(withService > 50);
});

await check('missions-templates-200-docks', () => {
    const w = worldWith('stiletto');
    const seen = new Set();
    DOCKS.slice(0, 200).forEach((d) => {
        const list = ST.missions.board(w, d);
        const ids = new Set();
        list.forEach((m) => {
            validMission(m, w);
            assert.equal(m.from, d.id);
            assert.ok(!ids.has(m.id));
            ids.add(m.id);
            seen.add(m.type);
        });
        assert.ok(list.length <= 9);
    });
    ['courier', 'cargo_supply', 'passenger', 'bounty_hunt', 'smuggling_run', 'escort', 'rescue', 'recon'].forEach((t) => assert.ok(seen.has(t), 'saw ' + t));
});

await check('missions-threat-scaling', () => {
    const rewards = {};
    ['sparrow', 'stiletto', 'marauder'].forEach((hull) => {
        const w = worldWith(hull);
        const P = ST.missionsGen.playerStrength(w);
        DOCKS.slice(0, 200).forEach((d) => {
            ST.missions.board(w, d).forEach((m) => {
                if (m.data.foes) {
                    assert.ok(m.data.ratio >= 0.5 - 1e-9 && m.data.ratio <= 2 + 1e-9, hull + ' ' + m.type + ' ratio ' + m.data.ratio);
                    if (m.type === 'pirate_raid' || m.type === 'blockade_run') assert.ok(m.data.ratio <= 1.667 + 1e-9, m.type + ' ratio');
                    const total = m.data.foes.reduce((s, h) => s + ST.missionsGen.npcStrength(h), 0);
                    assert.ok(Math.abs(total / P - m.data.ratio) < 0.01, 'stored ratio matches');
                    assert.equal(m.data.tier >= 0 && m.data.tier <= 2, true);
                    assert.equal(typeof m.data.foeStr, 'number');
                }
                if (m.type === 'bounty_hunt') (rewards[hull] = rewards[hull] || []).push({ size: ST.hulls.get(m.data.foes[0]).size, reward: m.reward, danger: m.data.danger });
            });
        });
    });
    assert.ok((rewards.stiletto || []).length >= 5 && (rewards.marauder || []).length >= 5, 'bounty hunts for both ships');
    const avg = (list) => list.reduce((s, x) => s + x.reward, 0) / list.length;
    assert.ok(Math.max(...rewards.marauder.map((x) => x.size)) > Math.max(...rewards.stiletto.map((x) => x.size)), 'bigger leaders against the stronger ship');
    assert.ok(avg(rewards.marauder) > avg(rewards.stiletto), 'a bounty grows with the leader size');
    // the sparrow meets no threat it cannot fight
    const w = worldWith('sparrow');
    DOCKS.forEach((d) => ST.missions.board(w, d).forEach((m) => assert.ok(!m.data.foes || m.data.ratio <= 2)));
    // group() contract
    const rng = ST.rng.stream('group-test', 1);
    const g = ST.missionsGen.group(rng, 'pirate', 7000, { min: 2, max: 3, maxRatio: 2, leaderMin: 'corsair' });
    assert.ok(g.ok && g.hulls.length >= 2 && g.hulls.length <= 3);
    assert.ok(['corsair', 'marauder'].includes(g.hulls[0]));
    assert.equal(g.ok, g.ratio >= 0.5 && g.ratio <= 2 && g.hulls.length >= 2);
    const weak = ST.missionsGen.group(ST.rng.stream('group-test', 2), 'navy', 100, { min: 2, max: 3, maxRatio: 1.667 });
    assert.equal(weak.ok, false);
    assert.equal(weak.hulls[0], 'lancer');
    assert.ok(ST.missionsGen.npcStrength('bastion') > ST.missionsGen.npcStrength('lancer'));
    assert.equal(ST.missionsGen.npcStrength('nothing'), 0);
});

await check('missions-deadline-feasible', () => {
    ['sparrow', 'stiletto'].forEach((hull) => {
        const w = worldWith(hull);
        DOCKS.slice(0, 200).forEach((d) => {
            ST.missions.board(w, d).forEach((m) => {
                // an escort ends inside the system, even when the freighter leaves by jump
                const dest = m.type === 'escort' ? sysOf(m.from) : (m.to ? sysOf(m.to) : (m.targetSystem || sysOf(m.from)));
                const need = ST.missionsGen.tripDays(w, sysOf(m.from), dest).days;
                assert.ok(m.deadline - w.day >= need - 1e-9, m.type + ' ' + (m.deadline - w.day) + ' < ' + need);
            });
        });
    });
    assert.equal(ST.missionsGen.travelDays(GAL, 'g27-s3', 'g27-s3'), 0.5);
    assert.ok(ST.missionsGen.travelDays(GAL, 'g27-s3', 'g27-s9') > 1);
});

await check('missions-deadline-follows-route', () => {
    // the Sparrow (short range) must get the days its real route needs, not the straight-line guess
    const w = worldWith('sparrow');
    const stats = ST.ships.stats(w.player.ship);
    let couriers = 0;
    let longer = 0;
    DOCKS.slice(0, 200).forEach((d) => {
        ST.missions.board(w, d).forEach((m) => {
            if (m.type !== 'courier' || !m.to || sysOf(m.to) === sysOf(m.from)) return;
            const from = ST.galaxy.parseId(m.from).s;
            const to = ST.galaxy.parseId(m.to).s;
            const route = ST.routes.plan(GAL, from, to, stats);
            if (!route.ok) return;
            couriers++;
            const need = route.days + 0.5 * route.jumps + 0.5;
            assert.ok(route.jumps >= 1 && route.jumps <= 5, 'courier destination within [1,5] jumps: ' + route.jumps);
            assert.ok(m.deadline - w.day >= need - 1e-9, 'courier ' + (m.deadline - w.day) + ' < route ' + need);
            const t = ST.missionsGen.tripDays(w, sysOf(m.from), sysOf(m.to));
            assert.equal(t.jumps, route.jumps, 'tripDays jumps equal the route jumps');
            assert.ok(Math.abs(t.days - need) < 1e-9 && t.ok === true);
            if (need > ST.missionsGen.travelDays(GAL, sysOf(m.from), sysOf(m.to)) + 1e-9) longer++;
        });
    });
    assert.ok(couriers > 0, 'some couriers generated');
    // cargo and passenger jobs stay inside their template hop ranges in route jumps too
    const LIM = { cargo_supply: 4, passenger: 6 };
    let ranged = 0;
    DOCKS.slice(0, 200).forEach((d) => {
        ST.missions.board(w, d).forEach((m) => {
            if (!LIM[m.type] || !m.to || sysOf(m.to) === sysOf(m.from)) return;
            const r = ST.routes.plan(GAL, ST.galaxy.parseId(m.from).s, ST.galaxy.parseId(m.to).s, stats);
            if (!r.ok) return;
            ranged++;
            assert.ok(r.jumps >= 1 && r.jumps <= LIM[m.type], m.type + ' jumps ' + r.jumps);
        });
    });
    assert.ok(ranged > 0);
    assert.ok(longer > 0, 'the route is longer than the straight-line guess for some jobs');
    // an escort is priced to the system the escortee flies to, not to its origin
    const ew = worldWith('marauder');
    const esc = findOffer(ew, (m) => m.type === 'escort' && m.targetSystem, { windows: 40 });
    assert.ok(esc, 'an escort with a target system is generated');
    const need = ST.missionsGen.tripDays(ew, sysOf(esc.mission.from), esc.mission.targetSystem).days;
    assert.ok(need > 0.5);
    assert.ok(esc.mission.deadline - ew.day >= need - 1e-9, 'escort deadline ' + (esc.mission.deadline - ew.day) + ' < ' + need);
    const same = ST.missionsGen.tripDays(w, 'g27-s3', 'g27-s3');
    assert.deepStrictEqual(jsonClone(same), { jumps: 0, days: 0.5, ok: true });
});

await check('missions-cap-6', () => {
    const w = worldWith('marauder', (x) => { x.player.credits = 1e6; x.player.ship.fuel = 50; });
    const plain = [];
    const chains = [];
    for (let k = 0; k < 6 && (plain.length < 6 || !chains.length); k++) {
        for (const d of SERVICED) {
            for (const m of ST.missions.board(w, d)) {
                if (m.data.chain) chains.push({ d, m: JSON.parse(JSON.stringify(m)) });
                else if (plain.length < 6 && ST.missions.describe(w, m).lock === null && !['smuggling_run', 'passenger', 'rescue'].includes(m.type)) {
                    if (ST.missions.accept(w, d, m.id).ok) plain.push(m.id);
                }
            }
            if (plain.length >= 6) break;
        }
        w.day += 5;
    }
    assert.equal(w.missions.active.length, 6);
    const extra = findOffer(w, (m) => !m.data.chain, { windows: 1 });
    const refused = ST.missions.accept(w, extra.dock, extra.mission.id);
    assert.equal(refused.ok, false);
    assert.equal(key(refused.reason), 'startrader.mission.lock.cap');
    assert.equal(key(ST.missions.describe(w, extra.mission).lock), 'startrader.mission.lock.cap');
    assert.equal(w.missions.active.length, 6);
    // a chain step moves on past the cap
    const candidate = chains.find((c) => ['recon', 'courier', 'cargo_supply'].includes(c.m.type));
    assert.ok(candidate, 'a chain offer exists');
    const step = candidate.m;
    step.state = 'active';
    step.data.accepted = w.day;
    w.missions.active.push(step);
    assert.equal(w.missions.active.length, 7);
    finish(w, step);
    const next = w.missions.active.find((m) => m.data.chain && m.data.chain.step === 2);
    assert.ok(next, 'step 2 was pushed despite the cap');
    assert.equal(next.state, 'active');
    assert.equal(w.missions.active.length, 7);
});

await check('missions-courier-supply-smuggle', () => {
    // courier
    const w = worldWith('sparrow');
    const c = findOffer(w, (m) => m.type === 'courier' && !m.data.variant && !m.data.envoy);
    const m = accepted(w, c.dock, c.mission);
    const credits0 = w.player.credits;
    const rep0 = ST.player.rep(w, m.faction);
    assert.equal(ST.missions.active(w).length, 1);
    docked(w, m.from);
    assert.equal(m.state, 'active', 'only the destination counts');
    const res = docked(w, m.to);
    assert.equal(m.state, 'done');
    assert.equal(res.changed[0], m);
    assert.equal(w.player.credits - credits0, m.reward);
    assert.equal(ST.player.rep(w, m.faction) - rep0, ST.missionsData.TEMPLATES.courier.rep.ok);
    assert.equal(w.player.stats.missions, 1);
    assert.equal(w.missions.done, 1);
    assert.equal(w.missions.active.length, 0);
    assert.ok(w.log.some((l) => l.text.key === 'startrader.mission.log.done'));
    // cargo supply
    const w2 = worldWith('sparrow');
    const s = findOffer(w2, (x) => x.type === 'cargo_supply');
    const sm = accepted(w2, s.dock, s.mission);
    docked(w2, sm.to);
    assert.equal(sm.state, 'active', 'not enough cargo yet');
    ST.player.addCargo(w2, sm.cargo, sm.qty + 1, 100, 0);
    const before = w2.player.credits;
    docked(w2, sm.to);
    assert.equal(sm.state, 'done');
    assert.equal(ST.player.cargoQty(w2, sm.cargo), 1, 'exactly qty units were taken');
    assert.equal(w2.player.credits - before, sm.reward);
    // smuggling: given cargo is marked, unsellable and priced as collateral
    const w3 = worldWith('sparrow', (x) => { x.player.credits = 500000; });
    const q = findOffer(w3, (x) => x.type === 'smuggling_run');
    const best = ST.galaxy.dockables(GAL.systems[ST.galaxy.parseId(q.mission.to).s])[0];
    w3.known[G] = { visited: [], prices: {} };
    w3.known[G].prices[best.id] = { day: w3.day, buy: {}, sell: { [q.mission.cargo]: 5000 } };
    const offeredCollateral = q.mission.data.collateral;
    const sm3 = accepted(w3, q.dock, q.mission);
    const base = ST.goods.get(sm3.cargo).base;
    assert.equal(sm3.data.given, sm3.qty);
    assert.equal(w3.player.cargo[sm3.cargo].mission[sm3.id], sm3.data.given);
    assert.equal(ST.player.cargoQty(w3, sm3.cargo), 0, 'marked units do not count as free stock');
    assert.equal(sm3.data.collateral, offeredCollateral, 'collateral is frozen at the offer (L5)');
    assert.ok(sm3.data.collateral > 0 && base > 0);
    assert.equal(ST.missions.describe(w3, sm3).collateral, sm3.data.collateral);
    const sellDock = DOCKS.find((d) => ST.economy.market(w3, d));
    const quote = ST.economy.quote(w3, sellDock, sm3.cargo, 1, 'sell');
    assert.equal(quote.ok, false, 'markets refuse marked units');
    const pay0 = w3.player.credits;
    docked(w3, sm3.to);
    assert.equal(sm3.state, 'done');
    assert.equal(w3.player.cargo[sm3.cargo], undefined, 'marked units were delivered');
    assert.equal(w3.player.credits - pay0, sm3.reward);
    // collateral before accepting uses the best known price at generation
    const w4 = worldWith('sparrow', (x) => { x.player.credits = 500000; });
    const q4 = findOffer(w4, (x) => x.type === 'smuggling_run');
    assert.equal(q4.mission.data.collateral, round10(1.5 * q4.mission.qty * ST.goods.get(q4.mission.cargo).base));
    assert.equal(ST.missions.describe(w4, q4.mission).collateral, q4.mission.data.collateral);
});

await check('missions-collateral-debt', () => {
    const w = worldWith('sparrow', (x) => { x.player.credits = 500000; });
    const q = findOffer(w, (x) => x.type === 'smuggling_run');
    const m = accepted(w, q.dock, q.mission);
    w.player.credits = 0;
    w.player.debt = 0;
    const collateral = m.data.collateral;
    assert.ok(collateral > 0);
    const rep0 = ST.player.rep(w, m.faction);
    ST.player.removeCargo(w, m.cargo, m.data.given, { mission: m.id });
    const failed = ST.missions.tick(w);
    assert.equal(failed.length, 1);
    assert.equal(m.state, 'failed');
    assert.equal(w.player.credits, 0);
    assert.equal(w.player.debt, collateral, 'the shortfall became debt');
    assert.equal(ST.player.rep(w, m.faction) - rep0, ST.missionsData.TEMPLATES.smuggling_run.rep.fail);
    assert.equal(w.missions.active.length, 0);
    assert.ok(w.log.some((l) => l.text.key === 'startrader.mission.log.fail'));
    // losing the cargo is noticed at a dock and on arrival, too
    const w2 = worldWith('sparrow', (x) => { x.player.credits = 500000; });
    const q2 = findOffer(w2, (x) => x.type === 'smuggling_run');
    const m2 = accepted(w2, q2.dock, q2.mission);
    w2.player.cargo[m2.cargo].mission[m2.id] -= 1;
    w2.player.cargo[m2.cargo].qty -= 1;
    ev(w2, { type: 'arrived', systemId: 'g27-s1', firstVisit: false });
    assert.equal(m2.state, 'failed');
    // a deadline failure removes the remaining marked units
    const w3 = worldWith('sparrow', (x) => { x.player.credits = 500000; });
    const q3 = findOffer(w3, (x) => x.type === 'smuggling_run');
    const m3 = accepted(w3, q3.dock, q3.mission);
    w3.day = m3.deadline + 1;
    ST.missions.tick(w3);
    assert.equal(m3.state, 'failed');
    assert.equal(w3.player.cargo[m3.cargo], undefined);
});

await check('missions-escort', () => {
    const w0 = worldWith('marauder');
    const f = findOffer(w0, (m) => m.type === 'escort' && m.data.foes);
    assert.ok(f, 'an escort offer');
    const snapshot = JSON.stringify(w0);
    const flagsOf = (id) => ({ mission: id, mrole: 'escortee' });
    // done on jumpout
    let w = JSON.parse(snapshot);
    let m = accepted(w, f.dock, ST.missions.board(w, f.dock).find((x) => x.id === f.mission.id));
    const credits0 = w.player.credits;
    ev(w, { type: 'jumpout', id: 9, flags: { mission: 'other', mrole: 'escortee' } });
    assert.equal(m.state, 'active');
    ev(w, { type: 'jumpout', id: 9, flags: flagsOf(m.id) });
    assert.equal(m.state, 'done');
    assert.equal(w.player.credits - credits0, m.reward);
    // done on dock as well
    w = JSON.parse(snapshot);
    m = accepted(w, f.dock, ST.missions.board(w, f.dock).find((x) => x.id === f.mission.id));
    ev(w, { type: 'dock', id: 9, dockId: m.to || m.from, flags: flagsOf(m.id) });
    assert.equal(m.state, 'done');
    // failed on explode and on a kill
    ['explode', 'kill'].forEach((type) => {
        w = JSON.parse(snapshot);
        m = accepted(w, f.dock, ST.missions.board(w, f.dock).find((x) => x.id === f.mission.id));
        const rep0 = ST.player.rep(w, m.faction);
        ev(w, { type, id: 9, killer: 3, byPlayer: false, faction: null, size: 1, bounty: 0, flags: flagsOf(m.id) });
        assert.equal(m.state, 'failed', type);
        assert.equal(ST.player.rep(w, m.faction) - rep0, ST.missionsData.TEMPLATES.escort.rep.fail);
    });
    // the ambush appears at 45 % of the way
    w = JSON.parse(snapshot);
    m = accepted(w, f.dock, ST.missions.board(w, f.dock).find((x) => x.id === f.mission.id));
    const from = ST.galaxy.parseId(m.from);
    const sim = { g: from.g, s: from.s, tick: 60, playerId: 1, bodies: [{ id: m.from, x: 0, y: 0, r: 120 }], ents: [] };
    sim.ents.push({ id: 1, role: 'player', x: 100, y: 0, flags: {}, ai: {} });
    const escortee = { id: 5, role: 'trader', x: 3000, y: 0, flags: flagsOf(m.id), ai: { dest: { kind: 'body', id: m.to, x: 10000, y: 0 } } };
    sim.ents.push(escortee);
    let res = ST.missions.watch(w, sim);
    assert.equal(res.specs.length, 0, '30 % of the way is too early');
    escortee.x = 4600;
    res = ST.missions.watch(w, sim);
    assert.equal(res.specs.length, m.data.foes.length);
    deq(res.specs.map((s) => s.hull), m.data.foes);
    res.specs.forEach((s) => {
        assert.equal(s.role, 'pirate');
        assert.equal(s.stance, 'hostile');
        assert.equal(s.at.kind, 'near');
        assert.equal(s.at.dist, 3000);
        assert.equal(s.flags.mission, m.id);
        assert.equal(s.flags.mrole, 'ambush');
    });
    assert.equal(m.data.ambushed, true);
    assert.ok(res.msgs.length >= 1);
    assert.equal(ST.missions.watch(w, sim).specs.length, 0, 'once only');
});

await check('missions-bounty-turnin', () => {
    const w0 = worldWith('stiletto');
    const f = findOffer(w0, (m) => m.type === 'bounty_hunt');
    assert.ok(f);
    const snapshot = JSON.stringify(w0);
    const pick = (w) => accepted(w, f.dock, ST.missions.board(w, f.dock).find((x) => x.id === f.mission.id));
    let w = JSON.parse(snapshot);
    let m = pick(w);
    const flags = { mission: m.id, mrole: 'target' };
    ev(w, { type: 'kill', id: 9, killer: 1, byPlayer: true, role: 'pirate', hull: 'wasp', faction: null, size: 1, bounty: 0, flags: { mission: m.id, mrole: 'wing' } });
    assert.equal(m.state, 'active', 'wing kills do nothing');
    const res = ev(w, { type: 'kill', id: 9, killer: 1, byPlayer: true, role: 'pirate', hull: 'wasp', faction: null, size: 1, bounty: 0, flags });
    assert.equal(m.state, 'ready');
    assert.equal(m.progress, 1);
    assert.ok(res.msgs.length >= 1);
    assert.equal(ST.missions.active(w).length, 1, 'ready missions stay active');
    docked(w, 'g27-s0-b0');
    assert.equal(m.state, 'ready');
    const credits0 = w.player.credits;
    docked(w, m.to);
    assert.equal(m.state, 'done');
    assert.equal(w.player.credits - credits0, m.reward);
    // any admin office of the faction takes the report
    w = JSON.parse(snapshot);
    m = pick(w);
    ev(w, { type: 'kill', id: 9, killer: 1, byPlayer: true, role: 'pirate', hull: 'wasp', faction: null, size: 1, bounty: 0, flags: { mission: m.id, mrole: 'target' } });
    const office = DOCKS.find((d) => d.services.admin && d.id !== m.to && ST.law.jurisdiction(w, d.systemId).factionKey === m.faction);
    assert.ok(office);
    docked(w, office.id);
    assert.equal(m.state, 'done');
    // failure when somebody else kills the target
    w = JSON.parse(snapshot);
    m = pick(w);
    const rep0 = ST.player.rep(w, m.faction);
    ev(w, { type: 'kill', id: 9, killer: 4, byPlayer: false, role: 'pirate', hull: 'wasp', faction: null, size: 1, bounty: 0, flags: { mission: m.id, mrole: 'target' } });
    assert.equal(m.state, 'failed');
    assert.equal(ST.player.rep(w, m.faction) - rep0, ST.missionsData.TEMPLATES.bounty_hunt.rep.fail);
    assert.ok(m.data.bounty > 0 && m.data.bounty % 3 === 0, 'the target carries a tripled bounty: ' + m.data.bounty);
});

await check('missions-recon-watch', () => {
    const w = worldWith('sparrow');
    const f = findOffer(w, (m) => m.type === 'recon' && !m.data.chain);
    const m = accepted(w, f.dock, f.mission);
    assert.equal(m.data.waypoints.length, 3);
    const tgt = ST.galaxy.parseId(m.targetSystem);
    const sys = ST.galaxy.system(w.seed, tgt.g, tgt.s);
    const bodies = m.data.waypoints.map((id, i) => ({ id, x: 20000 * (i + 1), y: 0, r: sys.bodies.find((b) => b.id === id).radius || 100 }));
    const player = { id: 1, role: 'player', x: -50000, y: 0, flags: {}, ai: {} };
    const sim = { g: tgt.g, s: tgt.s, tick: 60, playerId: 1, bodies, ents: [player] };
    let res = ST.missions.watch(w, sim);
    assert.equal(res.msgs.length, 0);
    assert.equal(m.data.seen.length, 0);
    player.x = bodies[0].x + bodies[0].r + 1300;
    assert.equal(ST.missions.watch(w, sim).msgs.length, 0, 'r + 1200 is the limit');
    player.x = bodies[0].x + bodies[0].r + 1100;
    res = ST.missions.watch(w, sim);
    deq(jsonClone(m.data.seen), [bodies[0].id]);
    assert.ok(Math.abs(m.progress - 1 / 3) < 1e-9);
    assert.equal(res.msgs.length, 1);
    player.x = bodies[1].x;
    ST.missions.watch(w, sim);
    player.x = bodies[2].x;
    res = ST.missions.watch(w, sim);
    assert.equal(m.state, 'ready');
    assert.ok(res.msgs.length >= 2);
    ST.missions.watch(w, sim);
    assert.equal(m.data.seen.length, 3, 'no repeats');
    // another system does not count
    const w2 = worldWith('sparrow');
    const f2 = findOffer(w2, (x) => x.type === 'recon' && !x.data.chain);
    const m2 = accepted(w2, f2.dock, f2.mission);
    const wrong = { g: G, s: (tgt.s + 1) % GAL.systems.length, tick: 60, playerId: 1, bodies, ents: [{ id: 1, role: 'player', x: bodies[0].x, y: 0, flags: {}, ai: {} }] };
    if (m2.targetSystem === 'g27-s' + wrong.s) wrong.s = (wrong.s + 1) % GAL.systems.length;
    ST.missions.watch(w2, wrong);
    assert.equal(m2.data.seen.length, 0);
    docked(w, m.to);
    assert.equal(m.state, 'done');
});

await check('missions-privateer', () => {
    const dock = SERVICED.find((d) => d.services.admin && d.tech >= 2 && ST.law.jurisdiction(BASE, d.systemId).factionKey);
    const owner = ST.law.jurisdiction(BASE, dock.systemId).factionKey;
    const foe = MAJORS.find((k) => k !== owner);
    const w0 = worldWith('sparrow', (x) => { declareWar(x, owner, foe); x.player.credits = 1e5; ST.player.setRep(x, owner, 50); });
    const f = findOffer(w0, (m) => m.type === 'privateer', { docks: [dock], windows: 80 });
    assert.ok(f, 'a privateer offer');
    const snapshot = JSON.stringify(w0);
    const pick = (w) => accepted(w, f.dock, ST.missions.board(w, f.dock).find((x) => x.id === f.mission.id));
    let w = JSON.parse(snapshot);
    let m = pick(w);
    assert.equal(m.data.vs, foe);
    deq(jsonClone(w.player.marque[owner]), { vs: foe, until: m.deadline });
    assert.equal(m.data.marqueGranted, true);
    const kill = (faction, byPlayer) => ev(w, { type: 'kill', id: 9, killer: 1, byPlayer, role: 'trader', hull: 'mule', faction, size: 1, bounty: 0, flags: {} });
    kill(owner, true);
    kill(foe, false);
    assert.equal(m.data.kills, 0);
    for (let i = 1; i < m.data.targets; i++) { kill(foe, true); assert.equal(m.data.kills, i); assert.equal(m.state, 'active'); }
    assert.ok(Math.abs(m.progress - (m.data.targets - 1) / m.data.targets) < 1e-9);
    kill(foe, true);
    assert.equal(m.state, 'ready');
    const rep0 = ST.player.rep(w, foe);
    const calls = [];
    const real = ST.diplomacy.deed;
    ST.diplomacy.deed = function (state, kind, a, b) { calls.push([kind, a, b]); return 0; };
    try { docked(w, m.to); } finally { ST.diplomacy.deed = real; }
    assert.equal(m.state, 'done');
    assert.equal(w.player.marque[owner], undefined, 'completion ends the granted marque');
    ev(w, { type: 'kill', id: 9, killer: 1, byPlayer: true, role: 'trader', hull: 'mule', faction: foe, size: 1, bounty: 0, flags: {} });
    assert.equal(w.player.claims && w.player.claims[owner], undefined, 'no prize claim after the job');
    assert.ok(ST.player.rep(w, foe) <= rep0 - 10 + 1e-9, 'the enemy faction cools by 10');
    deq(calls, [['privateer_done', owner, foe]]);
    // failure removes the granted marque
    w = JSON.parse(snapshot);
    m = pick(w);
    w.day = m.deadline + 1;
    ST.missions.tick(w);
    assert.equal(m.state, 'failed');
    assert.equal(w.player.marque[owner], undefined);
    // no marque is granted twice
    w = JSON.parse(snapshot);
    w.player.marque[owner] = { vs: foe, until: w.day + 90 };
    m = pick(w);
    assert.equal(m.data.marqueGranted, undefined);
    assert.equal(w.player.marque[owner].until, w.day + 90);
    // below the minimum rep the offer is locked
    w = JSON.parse(snapshot);
    ST.player.setRep(w, owner, 5);
    const locked = ST.missions.accept(w, f.dock, ST.missions.board(w, f.dock).find((x) => x.id === f.mission.id).id);
    assert.equal(locked.ok, false);
    assert.equal(key(locked.reason), 'startrader.mission.lock.rep');
});

await check('missions-privateer-ceasefire', () => {
    const dock = SERVICED.find((d) => d.services.admin && d.tech >= 2 && ST.law.jurisdiction(BASE, d.systemId).factionKey);
    const owner = ST.law.jurisdiction(BASE, dock.systemId).factionKey;
    const foe = MAJORS.find((k) => k !== owner);
    const w0 = worldWith('sparrow', (x) => { declareWar(x, owner, foe); x.player.credits = 1e5; ST.player.setRep(x, owner, 50); });
    const f = findOffer(w0, (m) => m.type === 'privateer' && m.data.targets >= 2, { docks: [dock], windows: 80 });
    assert.ok(f, 'a privateer offer');
    const w = JSON.parse(JSON.stringify(w0));
    const m = accepted(w, f.dock, ST.missions.board(w, f.dock).find((x) => x.id === f.mission.id));
    const kill = (faction) => ev(w, { type: 'kill', id: 9, killer: 1, byPlayer: true, role: 'trader', hull: 'mule', faction, size: 1, bounty: 0, flags: {} });
    kill(foe);
    assert.equal(m.data.kills, 1);
    ST.missions.tick(w);
    assert.equal(m.state, 'active', 'the war goes on');
    const credits = w.player.credits;
    const rep = ST.player.rep(w, owner);
    const news = w.news.length;
    const log = w.log.length;
    w.diplo[G].wars = [];
    ST.missions.tick(w);
    assert.equal(m.state, 'ended');
    assert.equal(ST.missions.active(w).some((x) => x.id === m.id), false);
    assert.equal(w.player.credits - credits, round10(m.reward * 1 / m.data.targets), 'pro rata pay');
    assert.equal(w.player.marque[owner], undefined, 'the marque is revoked');
    assert.equal(ST.player.rep(w, owner), rep, 'no reputation penalty');
    assert.ok(w.log.length > log, 'a log line');
    assert.ok(w.news.length > news, 'a news line');
    kill(foe);
    assert.equal(m.data.kills, 1, 'a later kill does not count');
    ST.missions.tick(w);
    assert.equal(w.player.credits - credits, round10(m.reward / m.data.targets), 'paid once');
    // a kill on the day of the ceasefire, before the tick, ends the contract instead of counting
    const w2 = JSON.parse(JSON.stringify(w0));
    const m2 = accepted(w2, f.dock, ST.missions.board(w2, f.dock).find((x) => x.id === f.mission.id));
    w2.diplo[G].wars = [];
    ev(w2, { type: 'kill', id: 9, killer: 1, byPlayer: true, role: 'trader', hull: 'mule', faction: foe, size: 1, bounty: 0, flags: {} });
    assert.equal(m2.state, 'ended');
    assert.equal(m2.data.kills, 0);
    assert.equal(w2.player.marque[owner], undefined);
});

await check('missions-privateer-evicted-diplomacy', () => {
    // An evicted diplomacy state is rebuilt with its wars: a war that goes on is no ceasefire.
    const nat = BASE.diplo[G].wars[0];
    assert.ok(nat, 'the sample world has a natural war');
    const a = 'g' + G + '-f' + nat.a;
    const b = 'g' + G + '-f' + nat.b;
    const dock = SERVICED.find((d) => d.services.admin && d.tech >= 2 && ST.law.jurisdiction(BASE, d.systemId).factionKey);
    const owner = ST.law.jurisdiction(BASE, dock.systemId).factionKey;
    const foe = MAJORS.find((k) => k !== owner);
    const w0 = worldWith('sparrow', (x) => { declareWar(x, owner, foe); x.player.credits = 1e5; ST.player.setRep(x, owner, 50); });
    const f = findOffer(w0, (m) => m.type === 'privateer', { docks: [dock], windows: 80 });
    assert.ok(f, 'a privateer offer');
    const w = JSON.parse(JSON.stringify(w0));
    const m = accepted(w, f.dock, ST.missions.board(w, f.dock).find((x) => x.id === f.mission.id));
    delete w.player.marque[owner];
    m.faction = a;
    m.data.vs = b;
    m.data.kills = 1;
    w.player.marque[a] = { vs: b, until: m.deadline };
    const credits = w.player.credits;
    delete w.diplo[G];
    ST.missions.tick(w);
    assert.equal(m.state, 'active', 'no false ceasefire after the eviction');
    assert.equal(w.player.credits, credits);
    assert.deepEqual(jsonClone(w.player.marque[a]), { vs: b, until: m.deadline });
    assert.ok(w.diplo[G], 'the state was stored again');
});

await check('missions-privateer-marque-ownership', () => {
    const dock = SERVICED.find((d) => d.services.admin && d.tech >= 2 && ST.law.jurisdiction(BASE, d.systemId).factionKey);
    const owner = ST.law.jurisdiction(BASE, dock.systemId).factionKey;
    const foe = MAJORS.find((k) => k !== owner);
    const w0 = worldWith('sparrow', (x) => { declareWar(x, owner, foe); x.player.credits = 1e5; ST.player.setRep(x, owner, 50); });
    const f = findOffer(w0, (m) => m.type === 'privateer', { docks: [dock], windows: 80 });
    const w = JSON.parse(JSON.stringify(w0));
    const m = accepted(w, f.dock, ST.missions.board(w, f.dock).find((x) => x.id === f.mission.id));
    assert.equal(m.data.marqueGranted, true);
    // the office refuses a second marque while the contract's one is running
    place(w, dock);
    const q = ST.law.marqueQuote(w, dock, foe);
    assert.equal(q.ok, false);
    assert.equal(key(q.reason), 'startrader.law.deny.contract_marque');
    // a marque that replaced it (other target or expiry) survives the contract's end
    w.player.marque[owner] = { vs: foe, until: m.deadline + 40 };
    ST.missions.abandon(w, m.id);
    assert.deepEqual(jsonClone(w.player.marque[owner]), { vs: foe, until: m.deadline + 40 });
});

await check('missions-deeds', () => {
    const calls = [];
    const pairs = new Map();
    const real = ST.diplomacy.deed;
    ST.diplomacy.deed = function (state, kind, a, b) {
        calls.push([kind, a, b]);
        const k = [a, b].sort().join('|');
        const used = pairs.get(k) || 0;
        const applied = Math.max(-5, Math.min(5, used + 3)) - used;
        pairs.set(k, used + applied);
        return applied;
    };
    try {
        // envoy courier between two majors
        const w = worldWith('sparrow');
        const f = findOffer(w, (m) => m.type === 'courier' && !m.data.variant && m.data.envoy);
        assert.ok(f, 'an envoy courier');
        const m = accepted(w, f.dock, f.mission);
        docked(w, m.to);
        deq(calls, [['envoy_done', m.faction, m.data.envoy]]);
        // a plain courier makes none
        const w2 = worldWith('sparrow');
        const f2 = findOffer(w2, (x) => x.type === 'courier' && !x.data.variant && !x.data.envoy);
        const m2 = accepted(w2, f2.dock, f2.mission);
        docked(w2, m2.to);
        assert.equal(calls.length, 1);
        // the adapter forwards every deed; the epoch cap belongs to diplomacy
        const w3 = worldWith('sparrow');
        ST.law.deed(w3, 'marque_kill', MAJORS[0], MAJORS[1]);
        ST.law.deed(w3, 'marque_kill', MAJORS[0], MAJORS[1]);
        ST.law.deed(w3, 'marque_kill', MAJORS[0], MAJORS[1]);
        assert.equal(calls.filter((c) => c[0] === 'marque_kill').length, 3);
        assert.equal(pairs.get([MAJORS[0], MAJORS[1]].sort().join('|')), 5, 'the stub cap holds');
    } finally { ST.diplomacy.deed = real; }
});

function strongChainWorld() {
    return worldWith('marauder', (x) => { x.player.credits = 1e6; });
}

await check('missions-chain-cached-boards', () => {
    const w = worldWith();
    const [a, b] = ['g27-s27-b6', 'g27-s27-b7'].map(dockById);
    const [first, second] = [a, b].map((dock) => {
        place(w, dock);
        return ST.missions.board(w, dock).find((m) => m.data.chain && !ST.missions.describe(w, m).lock);
    });
    const active = accepted(w, b, second);
    place(w, a);
    assert.equal(key(ST.missions.describe(w, first).lock), 'startrader.mission.lock.chain');
    assert.equal(key(ST.missions.accept(w, a, first.id).reason), 'startrader.mission.lock.chain');
    deq(w.missions.active.map((m) => m.id), [active.id]);
    ST.missions.abandon(w, active.id);
    accepted(w, a, first);
});

await check('missions-chain', () => {
    const found = {};
    const w0 = strongChainWorld();
    const tries = { missing_freighter: [], defector: [], relic_hunt: [], trade_contract: [] };
    for (let k = 0; k < 160 && Object.values(tries).some((l) => l.length < 4); k++) {
        for (const d of SERVICED) {
            ST.missions.board(w0, d).forEach((m) => {
                if (m.data.chain && tries[m.data.chain.id] && tries[m.data.chain.id].length < 4) tries[m.data.chain.id].push({ dockId: d.id, m: JSON.parse(JSON.stringify(m)), day: w0.day });
            });
        }
        w0.day += 5;
    }
    Object.keys(tries).forEach((id) => assert.ok(tries[id].length > 0, 'chain offer ' + id));
    Object.keys(tries).forEach((id) => {
        for (const t of tries[id]) {
            const w = strongChainWorld();
            w.day = t.day;
            w.missions.boards = {};
            const d = dockById(t.dockId);
            const offer = ST.missions.board(w, d).find((x) => x.id === t.m.id);
            if (!offer || ST.missions.describe(w, offer).lock) continue;
            const key0 = offer.id;
            const credits0 = w.player.credits;
            const steps = [];
            let m = accepted(w, d, offer);
            let ok = true;
            for (let step = 1; step <= 3 && ok; step++) {
                assert.equal(m.data.chain.id, id);
                assert.equal(m.data.chain.step, step);
                assert.equal(m.data.chain.key, key0);
                assert.equal(m.id, step === 1 ? key0 : key0 + ':' + step);
                assert.equal(m.state, 'active');
                steps.push(m.reward);
                const view = ST.missions.describe(w, m);
                deq(jsonClone(view.chain), { id, step, of: 3 });
                finish(w, m);
                assert.equal(m.state, 'done', id + ' step ' + step + ' type ' + m.type);
                if (step < 3) {
                    m = w.missions.active.find((x) => x.data.chain && x.data.chain.step === step + 1);
                    if (!m) ok = false;
                }
            }
            if (!ok) continue;
            const bonus = ST.missionsData.CHAINS[id].bonus;
            const rewards = steps.reduce((s, x) => s + x, 0);
            assert.equal(w.player.credits - credits0 >= rewards + bonus - 1e-9, true, 'steps and bonus are paid');
            assert.equal(w.player.stats.missions, 3);
            assert.equal(w.missions.done, 3);
            assert.equal(w.missions.active.length, 0);
            assert.ok(w.news.some((n) => n.kind === 'mission.chain'), 'chain news');
            found[id] = true;
            break;
        }
    });
    deq(Object.keys(found).sort(), ['defector', 'missing_freighter', 'relic_hunt', 'trade_contract']);
    // a failed step ends the chain without a next step
    const w = strongChainWorld();
    const t = tries.missing_freighter[0];
    w.day = t.day;
    const d = dockById(t.dockId);
    const offer = ST.missions.board(w, d).find((x) => x.id === t.m.id);
    const m = accepted(w, d, offer);
    w.day = m.deadline + 1;
    ST.missions.tick(w);
    assert.equal(m.state, 'failed');
    assert.equal(w.missions.active.length, 0);
});

await check('missions-tick-expiry', () => {
    const w = worldWith('sparrow');
    const f = findOffer(w, (m) => m.type === 'courier' && !m.data.variant);
    const m = accepted(w, f.dock, f.mission);
    const rep0 = ST.player.rep(w, m.faction);
    w.day = m.deadline;
    assert.equal(ST.missions.tick(w).length, 0, 'the deadline day itself is still fine');
    w.day = m.deadline + 0.2;
    const failed = ST.missions.tick(w);
    assert.equal(failed.length, 1);
    assert.equal(failed[0], m);
    assert.equal(m.state, 'failed');
    assert.equal(ST.player.rep(w, m.faction) - rep0, ST.missionsData.TEMPLATES.courier.rep.fail);
    assert.equal(w.missions.active.length, 0);
    assert.ok(w.log.some((l) => l.text.key === 'startrader.mission.log.fail'));
    assert.equal(ST.missions.tick(w).length, 0);
    // the world clock calls tick
    const w2 = worldWith('sparrow');
    const f2 = findOffer(w2, (x) => x.type === 'courier' && !x.data.variant);
    const m2 = accepted(w2, f2.dock, f2.mission);
    ST.world.advance(w2, m2.deadline - w2.day + 1);
    assert.equal(m2.state, 'failed');
    // abandoning
    const w3 = worldWith('sparrow');
    const f3 = findOffer(w3, (x) => x.type === 'courier' && !x.data.variant);
    const m3 = accepted(w3, f3.dock, f3.mission);
    const rep3 = ST.player.rep(w3, m3.faction);
    const ab = ST.missions.abandon(w3, m3.id);
    assert.equal(ab.ok, true);
    assert.equal(ab.penalty.rep, ST.missionsData.TEMPLATES.courier.rep.fail);
    assert.equal(ST.player.rep(w3, m3.faction) - rep3, ab.penalty.rep);
    assert.equal(ST.missions.abandon(w3, m3.id).ok, false);
});

await check('missions-spawnfor-specs', () => {
    const ROLES = ['trader', 'police', 'pirate', 'navy', 'hunter', 'civ'];
    const AT = ['body', 'belt', 'jump', 'near', 'dock', 'point'];
    const covered = new Set();
    const w = worldWith('marauder', (x) => {
        x.player.credits = 1e6;
        const owner = ST.law.jurisdiction(x).factionKey;
        declareWar(x, owner, MAJORS.find((k) => k !== owner));
        MAJORS.forEach((k) => ST.player.setRep(x, k, 60));
    });
    const accepts = [];
    for (let k = 0; k < 40 && covered.size < 9; k++) {
        for (const d of SERVICED) {
            for (const m of ST.missions.board(w, d)) {
                if (covered.has(m.type) || w.missions.active.length >= 6 || m.data.chain) continue;
                if (ST.missions.accept(w, d, m.id).ok) { covered.add(m.type); accepts.push(m); }
            }
        }
        if (w.missions.active.length >= 6) break;
        w.day += 5;
    }
    assert.ok(covered.size >= 5, 'several mission types are active: ' + [...covered].join(','));
    const roleOk = (s, m) => {
        assert.ok(ST.hulls.get(s.hull), 'hull ' + s.hull);
        assert.ok(ROLES.includes(s.role), 'role ' + s.role);
        assert.ok(AT.includes(s.at.kind), 'at ' + s.at.kind);
        assert.equal(s.flags.mission, m.id);
        assert.ok(typeof s.flags.mrole === 'string' && ST.missionsData.MROLES.includes(s.flags.mrole), 'mrole');
        assert.ok(['hostile', 'neutral', 'friendly'].includes(s.stance));
        assertJsonSafe(s, 'spec');
    };
    let total = 0;
    accepts.forEach((m) => {
        const systems = new Set([sysOf(m.from)]);
        if (m.targetSystem) systems.add(m.targetSystem);
        if (m.to) systems.add(sysOf(m.to));
        systems.forEach((sid) => {
            const p = ST.galaxy.parseId(sid);
            for (let hour = 0; hour < 6; hour++) {
                const wx = JSON.parse(JSON.stringify(w));
                wx.day += hour / 24;
                wx.flags.launchFrom = m.from;
                const sim = { g: p.g, s: p.s, tick: 0, playerId: 1, bodies: [], ents: [] };
                const specs = ST.missions.spawnFor(wx, sim);
                deq(ST.missions.spawnFor(wx, sim), specs, 'spawnFor is deterministic');
                specs.filter((s) => s.flags.mission === m.id).forEach((s) => {
                    roleOk(s, m);
                    total += 1;
                    if (m.type === 'bounty_hunt' && ['target', 'wing'].includes(s.flags.mrole)) assert.equal(s.stance, 'hostile');
                });
                if (m.type === 'bounty_hunt' && m.targetSystem === sid) {
                    const mine = specs.filter((s) => s.flags.mission === m.id);
                    deq(mine.map((s) => s.hull), m.data.foes);
                    assert.equal(mine[0].flags.mrole, 'target');
                    assert.equal(mine[0].bounty, m.data.bounty);
                }
                if (m.type === 'escort' && sid === sysOf(m.from)) {
                    const mine = specs.filter((s) => s.flags.mission === m.id);
                    assert.equal(mine.length, 1);
                    assert.equal(mine[0].flags.mrole, 'escortee');
                    assert.equal(mine[0].at.kind, 'dock');
                    assert.equal(mine[0].stance, 'friendly');
                }
                if (m.type === 'blockade_run' && m.targetSystem === sid) {
                    const mine = specs.filter((s) => s.flags.mission === m.id);
                    deq(mine.map((s) => s.hull), m.data.foes);
                    mine.forEach((s) => assert.equal(s.stance, 'hostile'));
                }
                if (m.type === 'rescue' && m.targetSystem === sid) {
                    const mine = specs.filter((s) => s.flags.mission === m.id);
                    assert.equal(mine.length, 1);
                    assert.equal(mine[0].flags.mrole, 'survivor');
                    assert.ok(mine[0].disabled > 0);
                }
            }
        });
    });
    assert.ok(total > 0, 'specs were produced');
    // missions that are not here spawn nothing
    const far = { g: G, s: GAL.systems.length - 1, tick: 0, playerId: 1, bodies: [], ents: [] };
    ST.missions.spawnFor(w, far).forEach((s) => assert.ok(accepts.some((m) => m.id === s.flags.mission)));
    deq(jsonClone(ST.missions.spawnFor(worldWith('sparrow'), far)), []);
});

await check('missions-chain-full-hold-reload-and-launch', () => {
    const w = worldWith(), d = dockById('g27-s4-b6');
    place(w, d);
    const job = accepted(w, d, ST.missions.board(w, d).find((m) => m.data.chain?.id === 'defector'));
    const cash = w.player.credits;
    ST.player.addCargo(w, 'water', ST.ships.cargoFree(w.player, w), 0, 0);
    place(w, dockById(job.to));
    assert.ok(docked(w, job.to).msgs.some((msg) => key(msg) === 'startrader.mission.msg.chain_space'));
    assert.equal(w.player.credits, cash);
    assert.equal(ST.ships.cargoFree(w.player, w), 0);
    const restored = ST.save.import(ST.save.export(w)).world;
    assert.equal(restored.missions.active[0].id, job.id);
    ST.player.removeCargo(restored, 'water', 2);
    assert.ok(ST.world.launch(restored).ok);
    deq(restored.missions.active.map((m) => m.type), ['passenger']);
    assert.equal(ST.ships.cargoFree(restored.player, restored), 0);
    assert.equal(restored.player.credits, cash + job.reward);
});

await check('missions-chain-rescue-full-hold', () => {
    const w = strongChainWorld(), d = dockById('g27-s35-b0');
    place(w, d);
    const first = accepted(w, d, ST.missions.board(w, d).find((m) => m.data.chain?.id === 'missing_freighter'));
    finish(w, first);
    const hunt = w.missions.active[0];
    ST.player.addCargo(w, 'water', ST.ships.cargoFree(w.player, w) - 1, 0, 0);
    finish(w, hunt);
    assert.equal(hunt.state, 'ready', 'the completed hunt waits for space for the next job');
    assert.equal(w.missions.done, 1);
    ST.player.removeCargo(w, 'water', 1);
    docked(w, hunt.to);
    assert.equal(w.missions.done, 2);
    assert.equal(w.missions.active[0].type, 'rescue');
    assert.equal(ST.ships.cargoFree(w.player, w), 2, 'the space is only occupied when boarding');
});

await check('missions-rescue-full-hold-retry', () => {
    const w = worldWith(), d = dockById('g27-s0-b6');
    place(w, d);
    const job = accepted(w, d, ST.missions.board(w, d).find((m) => m.type === 'rescue'));
    ST.player.addCargo(w, 'water', ST.ships.cargoFree(w.player, w), 0, 0);
    ST.world.launch(w);
    const sim = ST.sim.create(w, { from: 'dock', dockId: d.id }), p = sim.ents[0];
    const flags = { mrole: 'survivor', mission: job.id };
    const e = ST.sim.spawn(sim, w, { role: 'trader', hull: 'mule', flags, minDist: 0, at: { kind: 'point', x: p.x + 50, y: p.y } });
    Object.assign(e, { x: p.x + p.stats.radius + e.stats.radius + 1, y: p.y, vx: p.vx, vy: p.vy, disabled: 60 });
    sim.target = e.id;
    assert.equal(ST.sim.board(sim, w).reason, 'no_space');
    assert.ok(!sim.hail && !ST.sim.drain(sim).some((msg) => msg.type === 'board'));
    ev(w, { type: 'board', id: 1, target: e.id, flags, ok: true });
    assert.equal(job.state, 'active');
    ST.player.removeCargo(w, 'water', 2);
    assert.ok(ST.sim.board(sim, w).ok);
    for (const msg of ST.sim.drain(sim)) if (msg.type === 'board') ev(w, msg);
    assert.equal(job.state, 'ready');
    assert.equal(ST.ships.cargoFree(w.player, w), 0);
});

await check('missions-reserved', () => {
    const w = worldWith('marauder', (x) => { x.player.credits = 1e5; });
    assert.equal(ST.missions.reserved(w), 0);
    const p = findOffer(w, (m) => m.type === 'passenger' && !m.data.chain);
    const free0 = ST.ships.cargoFree(w.player, w);
    const pm = accepted(w, p.dock, p.mission);
    assert.equal(ST.missions.reserved(w), 2);
    assert.equal(ST.ships.cargoFree(w.player, w), free0 - 2);
    const r = findOffer(w, (m) => m.type === 'rescue' && !m.data.chain);
    const rm = accepted(w, r.dock, r.mission);
    assert.equal(ST.missions.reserved(w), 2, 'a rescue reserves nothing until the crew is aboard');
    ev(w, { type: 'board', id: 1, target: 9, ok: true, flags: { mission: rm.id, mrole: 'survivor' } });
    assert.equal(rm.state, 'ready');
    assert.equal(ST.missions.reserved(w), 4);
    docked(w, rm.to);
    assert.equal(rm.state, 'done');
    assert.equal(ST.missions.reserved(w), 2);
    docked(w, pm.to);
    assert.equal(pm.state, 'done');
    assert.equal(ST.missions.reserved(w), 0);
    // offers need the space to reserve
    const small = worldWith('sparrow');
    small.player.ship.fit.utility = [null, null];
    const f = findOffer(small, (m) => m.type === 'passenger' && !m.data.chain);
    ST.player.addCargo(small, 'water', ST.ships.cargoFree(small.player, small) - 1, 0, 0);
    const locked = ST.missions.accept(small, f.dock, f.mission.id);
    assert.equal(locked.ok, false);
    assert.equal(key(locked.reason), 'startrader.mission.lock.space');
    assert.equal(key(ST.missions.describe(small, f.mission).lock), 'startrader.mission.lock.space');
});

await check('missions-sanitize', () => {
    const w = worldWith('stiletto', (x) => { x.player.credits = 1e6; });
    for (let k = 0; k < 2; k++) {
        SERVICED.slice(0, 12).forEach((d) => ST.missions.board(w, d));
        w.day += 5;
    }
    SERVICED.slice(0, 10).forEach((d) => { const m = ST.missions.board(w, d).find((x) => ST.missions.describe(w, x).lock === null); if (m && w.missions.active.length < 5) ST.missions.accept(w, d, m.id); });
    assert.ok(w.missions.active.length >= 1);
    const clean = JSON.parse(JSON.stringify(w.missions));
    deq(ST.missions.sanitize(clean, w), clean, 'valid state round-trips unchanged');
    deq(ST.missions.sanitize(ST.missions.sanitize(clean, w), w), clean);
    // junk never throws and gives the empty shape
    const empty = { active: [], boards: {}, done: 0, taken: {} };
    [undefined, null, 5, 'x', [], true, () => 1, { active: 'no', boards: 7, done: 'z', taken: [] }].forEach((junk) => {
        const out = ST.missions.sanitize(junk, w);
        assertJsonSafe(out, 'sanitised junk');
        assert.ok(Array.isArray(out.active) && typeof out.boards === 'object' && Number.isInteger(out.done) && typeof out.taken === 'object');
        if (junk === null || typeof junk !== 'object') deq(out, empty);
    });
    // caps
    const sample = clean.active[0];
    const many = { active: Array.from({ length: 30 }, () => JSON.parse(JSON.stringify(sample))), boards: {}, done: 3, taken: {} };
    for (let i = 0; i < 20; i++) many.boards['g27-s' + i + '-b0'] = { day: i, offers: Array.from({ length: 15 }, () => Object.assign(JSON.parse(JSON.stringify(sample)), { state: 'offered' })) };
    for (let i = 0; i < 400; i++) many.taken['g27-s1-b1:5:' + i] = i;
    const out = ST.missions.sanitize(many, w);
    assert.ok(out.active.length <= 8);
    assert.ok(Object.keys(out.boards).length <= 8);
    Object.values(out.boards).forEach((b) => assert.ok(b.offers.length <= 9));
    assert.ok(Object.keys(out.taken).length <= 200);
    assert.equal(out.done, 3);
    // hostile content is dropped or capped
    const bad = JSON.parse(JSON.stringify(sample));
    const variants = [
        (m) => { m.type = 'teleport'; }, (m) => { m.reward = 1e9; }, (m) => { m.reward = 1.5; }, (m) => { m.id = '<script>'; }, (m) => { m.from = 'nowhere'; },
        (m) => { m.state = 'dead'; }, (m) => { m.deadline = Infinity; }, (m) => { m.giver = { name: 'x'.repeat(500) }; }, (m) => { m.faction = '../../x'; },
        (m) => { m.cargo = 'unobtainium'; }, (m) => { m.qty = -4; }, (m) => { m.data = 'string'; }, (m) => { m.state = 'offered'; }
    ];
    const hostile = { active: variants.map((fn) => { const m = JSON.parse(JSON.stringify(bad)); fn(m); return m; }), boards: { 'g27-s1-b1': 'bad', '../x': { day: 1, offers: [] } }, done: -5, taken: { ['x'.repeat(200)]: 1, ok: 'nan' } };
    const clamped = ST.missions.sanitize(hostile, w);
    assert.equal(clamped.active.length, 0);
    assert.equal(clamped.done, 0);
    deq(clamped.taken, {});
    // foes and waypoints are filtered
    const odd = JSON.parse(JSON.stringify(bad));
    odd.data.foes = ['wasp', 'nothing', 'lancer', 'x', 'y', 'z'];
    odd.data.waypoints = ['g27-s1-b1', 'zz', 'g27-s2-b2', 'g27-s3-b3', 'g27-s4-b4'];
    const fixed = ST.missions.sanitize({ active: [odd] }, w).active[0];
    deq(fixed.data.foes, ['wasp', 'lancer']);
    assert.equal(fixed.data.waypoints.length, 3);
});

await check('missions-save-roundtrip', () => {
    const w = worldWith('stiletto', (x) => { x.player.credits = 1e6; });
    let taken = 0;
    for (let k = 0; k < 4 && taken < 6; k++) {
        for (const d of SERVICED) {
            for (const m of ST.missions.board(w, d)) { if (taken < 6 && ST.missions.accept(w, d, m.id).ok) taken += 1; }
            if (taken >= 6) break;
        }
        w.day += 5;
    }
    assert.equal(w.missions.active.length, 6);
    w.missions.active.forEach((m) => { if (m.type === 'courier') docked(w, m.to); });
    ST.law.crime(w, MAJORS[0], 'smuggling', { value: 5000 });
    ST.law.crime(w, MAJORS[1], 'murder', { witnessed: true, victimHull: 'mule' });
    ST.law.settle(w, MAJORS[0], { allowDebt: true });
    SERVICED.slice(0, 5).forEach((d) => ST.missions.board(w, d));
    const text = ST.save.export(w);
    const back = ST.save.import(text);
    assert.equal(back.ok, true, back.reason);
    deq(back.warnings, [], 'nothing was dropped: logs keep at most eight params');
    deq(back.world.missions.active, w.missions.active);
    deq(back.world.log, w.log);
    deq(back.world.missions.taken, w.missions.taken);
});

await check('missions-keys-in-en', () => {
    const d = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'assets/startrader/i18n/en/d.json'), 'utf8'));
    const want = [];
    ST.missionsData.TYPES.forEach((t) => {
        want.push('startrader.mission.' + t + '.title', 'startrader.mission.' + t + '.brief', 'startrader.mission.' + t + '.objective.active');
    });
    ['bounty_hunt', 'rescue', 'recon', 'privateer', 'pirate_raid'].forEach((t) => want.push('startrader.mission.' + t + '.objective.ready'));
    want.push('startrader.mission.passenger.vip', 'startrader.mission.rescue.trap');
    Object.keys(ST.missionsData.CHAINS).forEach((id) => {
        want.push('startrader.mission.news.chain.' + id);
        for (let s = 1; s <= 3; s++) ['title', 'brief', 'objective'].forEach((f) => want.push('startrader.mission.chain.' + id + '.' + s + '.' + f));
    });
    ['cap', 'status', 'rep', 'space', 'gone'].forEach((k) => want.push('startrader.mission.lock.' + k));
    ['accept', 'done', 'fail', 'abandon', 'ready', 'chain_lost'].forEach((k) => want.push('startrader.mission.log.' + k));
    ['ready', 'done', 'chain_next', 'recon_seen', 'escort_ambush'].forEach((k) => want.push('startrader.mission.msg.' + k));
    want.push('startrader.mission.ui.collateral');
    for (let i = 0; i <= 5; i++) want.push('startrader.mission.risk.' + i);
    deq(want.filter((k) => !(k in d)), []);
    // every text a described mission produces resolves
    const w = worldWith('marauder');
    const used = new Set();
    const collect = (v) => { if (v && typeof v === 'object') { if (typeof v.key === 'string') used.add(v.key); Object.values(v).forEach(collect); } };
    SERVICED.slice(0, 120).forEach((dk) => ST.missions.board(w, dk).forEach((m) => { collect(ST.missions.describe(w, m)); }));
    const allEn = Object.assign({}, ...fs.readdirSync(path.join(ROOT_DIR, 'assets/startrader/i18n/en')).map((n) => JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'assets/startrader/i18n/en', n), 'utf8'))));
    used.forEach((k) => assert.ok(k in allEn, 'missing ' + k));
    // every place holder of a brief is a parameter the view supplies
    const known = new Set(['giver', 'from', 'to', 'system', 'cargo', 'qty', 'persons', 'targets', 'kills', 'reward', 'faction', 'vs', 'foe', 'foes', 'deadline', 'collateral', 'title', 'amount', 'n', 'of', 'name', 'event']);
    Object.keys(d).filter((k) => k.startsWith('startrader.mission.')).forEach((k) => {
        for (const m of d[k].matchAll(/\{([a-zA-Z_]+)\}/g)) assert.ok(known.has(m[1]), k + ' uses {' + m[1] + '}');
    });
});

// ---- dialogue -----------------------------------------------------------------------------------

const hailCalls = [];
ST.simHails = { KINDS: ST.dialogue.OUTCOME_KEYS, apply() { hailCalls.push('apply'); }, applyAll() { hailCalls.push('applyAll'); } };
// WP-E's strength formula, written out so the suite does not depend on that package being on disk.
ST.simWeapons = {
    strength(ent) {
        let dps = 0;
        (ent.mounts || []).forEach((m) => {
            const w = ST.equipment.get(m.item) && ST.equipment.get(m.item).weapon;
            if (w && w.kind !== 'missile' && w.kind !== 'mine') dps += (w.kind === 'beam' ? w.dmg : w.dmg * w.rate) * (w.ion > 0 ? 0.5 : 1);
        });
        return (ent.hp + ent.shield) * (1 + dps / 20);
    }
};
ST.sim = {
    ent: (s, id) => s.ents.find((e) => e.id === id) || null,
    player: (s) => s.ents.find((e) => e.id === s.playerId) || null
};
const OWNER = ST.law.jurisdiction(BASE).factionKey;
const CLAN = GAL.clans[0].key;
const OTHER = MAJORS.find((k) => k !== OWNER);

function entOf(id, role, o) {
    return Object.assign({ id, role, hull: 'wasp', faction: null, name: 'Ent' + id, npc: null, x: 400 * id, y: 0, hp: 110, shield: 70, mounts: [{ item: 'pulse_laser', ammo: 0 }], cargo: null, flags: {}, disabled: 0 }, o || {});
}
function makeSim(world, partner, extra) {
    const player = entOf(1, 'player', { hull: 'sparrow', hp: 80, shield: 40, x: 0, faction: null });
    return { g: world.loc.g, s: world.loc.s, tick: 7, playerId: 1, bodies: [], ents: [player, partner].concat(extra || []) };
}
function dWorld(mutate) {
    const w = JSON.parse(JSON.stringify(BASE));
    w.player.credits = 3000;
    w.player.cargo = { water: { qty: 6, cost: 60, hot: 0 }, textiles: { qty: 8, cost: 80, hot: 0 } };
    if (mutate) mutate(w);
    return w;
}
const clone = (w) => JSON.parse(JSON.stringify(w));
function pickRng(label, i) { return ST.rng.stream('dlg-fuzz', label, i); }

// scenarios: one per hail tree; `variant` varies cargo, money and law state
const SCENARIOS = {
    pirate_demand: (w, v) => ({ partner: entOf(2, 'pirate', { faction: CLAN }), hail: { from: 2, kind: 'pirate', state: 'open', data: { reason: 'demand', credits: 100, share: 0.5, group: [2] } } }),
    police_scan: (w, v) => ({ partner: entOf(2, 'police', { faction: OWNER, hull: 'lancer' }), hail: { from: 2, kind: 'police', state: 'open', data: { faction: OWNER, reason: v % 5 === 0 ? 'surrender' : 'scan', group: [2] } } }),
    trader_greet: (w, v) => ({ partner: entOf(2, 'trader', { faction: OTHER, hull: 'mule', cargo: v % 3 === 0 ? {} : { grain: 12, ore: 5 } }), hail: { from: 2, kind: 'trader', state: 'open', data: { reason: 'greet', group: [2] } } }),
    distress: (w, v) => ({ partner: entOf(2, 'civ', { faction: OTHER, hull: 'mule', disabled: 1e9 }), hail: { from: 2, kind: 'distress', state: 'open', data: { trap: v % 2 === 0, group: [2] } } }),
    derelict: (w, v) => ({ partner: entOf(2, 'civ', { hull: 'mule', disabled: 1e9, flags: { derelict: true } }), hail: { from: 2, kind: 'player', state: 'open', data: { reason: 'board', role: 'civ', group: [2] } } }),
    boarded: (w, v) => ({ partner: entOf(2, v % 2 ? 'trader' : 'pirate', { faction: v % 2 ? OTHER : CLAN, hull: 'mule', disabled: 1e9, cargo: v % 4 === 3 ? {} : { grain: 6, spices: 3 }, flags: v % 7 === 0 ? { mrole: 'survivor' } : (v % 11 === 0 ? { mrole: 'wreck' } : {}) }), hail: { from: 2, kind: 'player', state: 'open', data: { reason: 'board', role: 'trader', group: [2] } } }),
    hunter: (w, v) => ({ partner: entOf(2, 'hunter', { hull: 'wasp' }), hail: { from: 2, kind: 'hunter', state: 'open', data: { bounty: 3000, group: [2] } } }),
    navy_warning: (w, v) => ({ partner: entOf(2, 'navy', { faction: v % 3 === 0 ? OTHER : OWNER, hull: 'warden' }), hail: { from: 2, kind: 'navy', state: 'open', data: { faction: OWNER, reason: 'warning', group: [2] } } }),
    smuggler_offer: (w, v) => ({ partner: entOf(2, 'trader', { faction: OTHER, hull: 'mule', flags: { smuggler: true } }), hail: { from: 2, kind: 'smuggler', state: 'open', data: { group: [2] } } }),
    hail_police: (w, v) => ({ partner: entOf(2, 'police', { faction: OWNER, hull: 'lancer' }), hail: { from: 2, kind: 'player', state: 'open', data: { reason: 'open', role: 'police', group: [2] } } }),
    hail_pirate: (w, v) => ({ partner: entOf(2, 'pirate', { faction: CLAN }), hail: { from: 2, kind: 'player', state: 'open', data: { reason: 'open', role: 'pirate', group: [2] } } }),
    hail_generic: (w, v) => ({ partner: entOf(2, 'civ', { hull: 'sparrow' }), hail: { from: 2, kind: 'player', state: 'open', data: { reason: 'open', role: 'civ', group: [2] } } })
};

function variantWorld(v) {
    return dWorld((w) => {
        w.player.credits = [0, 120, 3000, 90000][v % 4];
        if (v % 3 === 0) w.player.cargo = {};
        if (v % 3 === 1) w.player.cargo.dreamdust = { qty: 4, cost: 0, hot: 0 };
        if (v % 3 === 2) { w.player.cargo.small_arms = { qty: 3, cost: 0, hot: 2 }; }
        if (v % 6 === 5) w.player.cargo = { water: { qty: 20, cost: 0, hot: 0 }, medicine: { qty: 2, cost: 0, hot: 0 } };
        const state = v % 5;
        if (state === 1) w.player.legal[OWNER] = { fine: 800, bounty: 0, crimes: 1, last: w.day };
        if (state === 2) w.player.legal[OWNER] = { fine: 0, bounty: 4000, crimes: 2, last: w.day };
        if (state === 3) w.player.legal[OWNER] = { fine: 0, bounty: 30000, crimes: 4, last: w.day };
        if (state === 4) w.player.legal[OTHER] = { fine: 0, bounty: 900, crimes: 1, last: w.day };
        if (v % 7 === 0) w.player.ship = ST.ships.create('drifter', { fit: 'default' });
        if (v % 9 === 0) { w.player.ship.fuel = 0.5; }
        ST.player.setRep(w, CLAN, (v % 8) * 6 - 10);
        ST.player.setRep(w, OWNER, [-30, 0, 35, 10][v % 4]);
    });
}

function openScenario(treeId, v) {
    const w = variantWorld(v);
    const sc = SCENARIOS[treeId](w, v);
    const sim = makeSim(w, sc.partner);
    sim.tick = 100 + v;
    return { w, sim, hail: sc.hail, convo: ST.dialogue.open(w, sim, sc.hail) };
}

function randomRun(treeId, v, limit) {
    const run = openScenario(treeId, v);
    const rng = pickRng(treeId, v);
    let steps = 0;
    while (!run.convo.done) {
        const enabled = run.convo.choices.filter((c) => c.enabled);
        assert.ok(run.convo.choices.length > 0, treeId + ' stalled without choices');
        const choice = enabled.length ? rng.pick(enabled) : null;
        if (!choice) { // every choice is disabled: the player ends the call
            break;
        }
        const disabled = run.convo.choices.find((c) => !c.enabled);
        if (disabled) {
            const snapshot = JSON.stringify(run.convo);
            ST.dialogue.choose(run.w, run.sim, run.convo, disabled.id);
            assert.equal(JSON.stringify(run.convo), snapshot, 'a disabled choice changes nothing');
        }
        ST.dialogue.choose(run.w, run.sim, run.convo, choice.id);
        steps += 1;
        assert.ok(steps <= (limit || 12), treeId + ' needs more than 12 steps');
    }
    return run;
}

const WITNESS_CRIMES = ['assault', 'piracy', 'murder', 'attack_police'];

function checkRows(rows, treeId) {
    assert.ok(Array.isArray(rows) && rows.length >= 1, treeId + ' rows');
    assert.equal(rows[rows.length - 1].kind, 'close');
    assert.equal(rows.filter((r) => r.kind === 'close').length, 1, 'exactly one close row');
    assert.ok(rows.filter((r) => ST.dialogue.ACTIONS.includes(r.kind)).length <= 1, 'at most one action row: ' + treeId);
    const order = ['cargo', 'credits', 'jettison', 'crime', 'damage', 'spawn', 'ambush', 'reinforce', '@action', 'stance', 'ultimatum', 'warn', 'close'];
    let last = -1;
    rows.forEach((r) => {
        assert.ok(ST.dialogue.OUTCOME_KEYS.includes(r.kind), 'row kind ' + r.kind);
        assert.notEqual(r.kind, 'scan');
        const rank = order.indexOf(ST.dialogue.ACTIONS.includes(r.kind) ? '@action' : r.kind);
        assert.ok(rank >= last, 'canonical order: ' + rows.map((x) => x.kind).join(','));
        last = rank;
        if (r.kind === 'attack') assert.ok(r.delay >= 0 && r.delay <= 5);
        if (r.kind === 'hold') assert.ok(r.seconds >= 0 && r.seconds <= 10);
        if (r.kind === 'crime') { assert.ok(WITNESS_CRIMES.includes(r.crime)); assert.ok(Number.isInteger(r.value) && r.value >= 0); }
        if (r.kind === 'jettison') { assert.ok(['player', 'partner'].includes(r.from)); assert.ok(Object.keys(r.cargo).length > 0); assert.equal(typeof r.hot, 'boolean'); }
        if (r.kind === 'reinforce') { assert.ok(r.n >= 1 && r.n <= 3 || r.n >= 1); assert.ok(['police', 'navy', 'pirate'].includes(r.role)); }
        if (r.kind === 'close') assert.ok(r.cool >= 0);
        assertJsonSafe(r, 'row');
    });
}

await check('dialogue-validate-empty', () => {
    deq(ST.dialogue.validate(), []);
    deq(jsonClone(ST.dialogue.ACTIONS), ['release', 'leave', 'attack', 'flee', 'hold', 'despawn', 'loot', 'escort', 'rescue']);
    assert.equal(ST.dialogue.OUTCOME_KEYS.length, 22);
    deq(ST.dialogue.CANCEL_IDS, ['bye', 'leave', 'decline', 'ignore', 'back']);
    // the checker is not blind: a broken copy of the data is reported
    const data = ST.dialogueData;
    const saved = { start: data.TREES.pirate_demand.start, pay: data.TREES.pirate_demand.nodes.toll.choices[0].enable, abort: data.TREES.hunter.abort };
    data.TREES.pirate_demand.nodes.orphan = { mood: 0, choices: [] };
    data.TREES.pirate_demand.nodes.toll.choices[0].enable = undefined;
    data.TREES.hunter.abort = undefined;
    data.TREES.hunter.nodes.claim.choices[0].to = 'nowhere';
    const errs = ST.dialogue.validate().join('\n');
    delete data.TREES.pirate_demand.nodes.orphan;
    data.TREES.pirate_demand.nodes.toll.choices[0].enable = saved.pay;
    data.TREES.hunter.abort = saved.abort;
    data.TREES.hunter.nodes.claim.choices[0].to = 'paid';
    assert.match(errs, /unreachable node orphan/);
    assert.match(errs, /pay without credits enable/);
    assert.match(errs, /missing abort/);
    assert.match(errs, /unknown node target nowhere/);
    deq(ST.dialogue.validate(), []);
    // witness-gated crimes may not appear as lawCrime
    data.TREES.hunter.nodes.claim.choices[2].effects = [{ lawCrime: 'murder' }];
    assert.match(ST.dialogue.validate().join('\n'), /lawCrime murder/);
    data.TREES.hunter.nodes.claim.choices[2].effects = [{ out: { kind: 'attack', delay: 0 } }];
    deq(ST.dialogue.validate(), []);
    // out rows are forbidden in port trees
    data.PORT.official.nodes.bye.enter = [{ out: { kind: 'release' } }];
    assert.match(ST.dialogue.validate().join('\n'), /out in port tree/);
    delete data.PORT.official.nodes.bye.enter;
    deq(ST.dialogue.validate(), []);
});

await check('dialogue-fuzz-terminates', () => {
    const trees = Object.keys(SCENARIOS);
    assert.equal(trees.length, Object.keys(ST.dialogueData.TREES).length, 'every tree has a scenario');
    trees.forEach((treeId) => {
        const nodesSeen = new Set();
        for (let v = 0; v < 500; v++) {
            const run = randomRun(treeId, v);
            nodesSeen.add(run.convo.node);
            const rows = ST.dialogue.close(run.w, run.sim, run.convo);
            checkRows(rows, treeId);
            assert.ok(run.convo.step <= 12);
        }
        assert.ok(nodesSeen.size >= 1);
    });
    // port trees finish too
    ['bartender', 'official'].forEach((role) => {
        for (let v = 0; v < 500; v++) {
            const w = variantWorld(v);
            const dock = dockById(w.loc.dock);
            const convo = ST.dialogue.portTalk(w, dock, role, 'greet');
            const rng = pickRng(role, v);
            let steps = 0;
            while (!convo.done) {
                const enabled = convo.choices.filter((c) => c.enabled);
                ST.dialogue.choose(w, null, convo, rng.pick(enabled).id);
                steps += 1;
                assert.ok(steps <= 12);
            }
            assert.equal(ST.dialogue.close(w, null, convo), null);
        }
    });
    // an adversarial player cannot keep a call open for ever
    const run = openScenario('trader_greet', 1);
    let n = 0;
    while (!run.convo.done && n < 40) {
        const c = run.convo.choices.find((x) => x.id === 'trade') || run.convo.choices.find((x) => x.id === 'back') || run.convo.choices[0];
        ST.dialogue.choose(run.w, run.sim, run.convo, c.id);
        n += 1;
    }
    assert.ok(run.convo.done && n <= 12, 'forced end after 12 steps');
});

await check('dialogue-single-outcome', () => {
    const before = hailCalls.length;
    Object.keys(SCENARIOS).forEach((treeId) => {
        for (let v = 0; v < 120; v++) {
            const run = randomRun(treeId, v);
            const rows = ST.dialogue.close(run.w, run.sim, run.convo);
            checkRows(rows, treeId);
            const again = ST.dialogue.close(run.w, run.sim, run.convo);
            assert.equal(again, rows, 'close is idempotent (same array)');
            const snapshot = JSON.stringify(run.w);
            ST.dialogue.close(run.w, run.sim, run.convo);
            assert.equal(JSON.stringify(run.w), snapshot, 'a second close applies nothing');
            assert.equal(run.convo.closed, true);
            const afterChoose = JSON.stringify(run.convo);
            if (run.convo.choices.length) ST.dialogue.choose(run.w, run.sim, run.convo, run.convo.choices[0].id);
            assert.equal(JSON.stringify(run.convo), afterChoose, 'a closed convo does not move');
        }
    });
    assert.equal(hailCalls.length, before, 'dialogue never calls ST.simHails');
    assert.equal(hailCalls.length, 0);
    // convo shape
    const run = openScenario('pirate_demand', 3);
    const c = run.convo;
    ['id', 'kind', 'tree', 'node', 'step', 'npc', 'art', 'scene', 'title', 'faction', 'text', 'mood', 'choices', 'done', 'vars', 'from', 'dock', 'log', 'outcome'].forEach((k) => assert.ok(k in c, 'convo.' + k));
    assert.equal(c.id, 'h' + run.sim.tick + '-2');
    assert.equal(c.kind, 'pirate');
    assert.equal(c.art, 'char-' + c.npc.char);
    assert.ok(c.mood >= 0 && c.mood <= 3);
    assert.equal(typeof c.text.key, 'string');
    c.choices.forEach((x) => { deq(Object.keys(x).sort(), ['cancel', 'enabled', 'hint', 'id', 'text']); });
    assertJsonSafe(c, 'convo');
    assert.throws(() => ST.dialogue.choose(run.w, run.sim, c, 'no-such-choice'), /unknown choice/);
    // a missing partner gives a closed convo with a single close row
    const gone = ST.dialogue.open(run.w, run.sim, { from: 99, kind: 'pirate', state: 'open', data: {} });
    assert.equal(gone.done, true);
    deq(gone.outcome, [{ kind: 'close' }]);
    deq(ST.dialogue.close(run.w, run.sim, gone), [{ kind: 'close' }]);
});

function lots(map) { return Object.keys(map).map((id) => ({ commodity: id, qty: map[id] })); }

await check('dialogue-no-double-money', () => {
    // pirate: paying changes the credits once, by the toll; the rows carry the partner's share only
    let run = openScenario('pirate_demand', 2);
    const toll = run.convo.vars.toll;
    const credits0 = run.w.player.credits;
    const rep0 = ST.player.rep(run.w, run.convo.vars.clan);
    ST.dialogue.choose(run.w, run.sim, run.convo, 'pay');
    assert.equal(credits0 - run.w.player.credits, toll);
    assert.equal(ST.player.rep(run.w, run.convo.vars.clan) - rep0, 1);
    let rows = ST.dialogue.close(run.w, run.sim, run.convo);
    assert.equal(run.w.player.credits, credits0 - toll, 'close pays nothing more');
    const creditRows = rows.filter((r) => r.kind === 'credits');
    assert.equal(creditRows.length, 1);
    assert.equal(creditRows[0].n, toll);
    assert.equal(rows.filter((r) => r.kind === 'scan').length, 0);
    // police comply: the scan confiscates once
    const cands = [];
    for (let v = 0; v < 60 && !cands.length; v++) {
        const w = dWorld((x) => { x.player.cargo = { dreamdust: { qty: 5, cost: 0, hot: 0 }, water: { qty: 4, cost: 0, hot: 0 } }; x.player.credits = 90000; });
        const sim = makeSim(w, entOf(2, 'police', { faction: OWNER, hull: 'lancer' }));
        sim.tick = 300 + v;
        const convo = ST.dialogue.open(w, sim, { from: 2, kind: 'police', state: 'open', data: { faction: OWNER, reason: 'scan', group: [2] } });
        assert.equal(convo.node, 'request');
        const jur = ST.law.jurisdiction(w);
        const illegal = ST.law.contraband(w, OWNER, jur.government).dreamdust;
        assert.ok(illegal, 'dreamdust is contraband here');
        ST.dialogue.choose(w, sim, convo, 'comply');
        if (convo.vars.scanOutcome === 'found') cands.push({ w, sim, convo });
    }
    assert.ok(cands.length, 'a found scan occurs');
    run = cands[0];
    assert.equal(run.w.player.cargo.dreamdust, undefined, 'the found units were removed');
    const fine = run.convo.vars.scanFine;
    assert.ok(fine >= 250);
    const credits1 = run.w.player.credits;
    assert.equal(run.convo.choices.find((c) => c.id === 'pay_now').enabled, true);
    ST.dialogue.choose(run.w, run.sim, run.convo, 'pay_now');
    assert.equal(credits1 - run.w.player.credits, fine, 'the fine is charged once, at once');
    assert.equal(ST.law.status(run.w, OWNER).fine, 0, 'and not recorded as well');
    rows = ST.dialogue.close(run.w, run.sim, run.convo);
    assert.equal(run.w.player.credits, credits1 - fine);
    assert.equal(rows.filter((r) => r.kind === 'credits').length, 0, 'no credits row for a police fine');
    assert.ok(rows.some((r) => r.kind === 'hold' && r.seconds === 4));
    // pay_later records the fine instead
    const later = cands[1] || null;
    if (later) {
        const c0 = later.w.player.credits;
        ST.dialogue.choose(later.w, later.sim, later.convo, 'pay_later');
        assert.equal(later.w.player.credits, c0);
        assert.equal(ST.law.status(later.w, OWNER).fine, later.convo.vars.scanFine);
    }
});

await check('dialogue-port-no-sim', () => {
    const before = hailCalls.length;
    const w = dWorld();
    const dock = dockById(w.loc.dock);
    const convo = ST.dialogue.portTalk(w, dock, 'bartender', 'greet');
    assert.equal(convo.kind, 'port');
    assert.equal(convo.from, 0);
    assert.equal(convo.dock, dock.id);
    assert.equal(convo.id, 'p' + dock.id + '-' + Math.floor(w.day) + '-bartender-greet');
    deq(jsonClone(convo.outcome), []);
    assert.ok(convo.art.startsWith('char-b-'), 'bartender portrait');
    assert.equal(convo.text.key.startsWith('startrader.port.bartender.greet.'), true);
    const credits0 = w.player.credits;
    ST.dialogue.choose(w, null, convo, 'rumour');
    assert.equal(convo.node, 'rumour');
    assert.equal(credits0 - w.player.credits, convo.vars.drink);
    assert.equal(convo.text.key.startsWith('startrader.rumour.'), true, 'textVar replaces the key');
    assert.equal(w.flags['rumour.' + dock.id], Math.floor(w.day) + ':1');
    // at most three drinks a day
    let drinks = 1;
    while (convo.choices.find((c) => c.id === 'more' && c.enabled)) { ST.dialogue.choose(w, null, convo, 'more'); drinks += 1; assert.ok(drinks <= 3); }
    const empty = ST.dialogue.portTalk(w, dock, 'bartender', 'greet');
    const r = empty.choices.find((c) => c.id === 'rumour');
    if (drinks >= 3 || !r.enabled) assert.equal(r.enabled, false);
    if (!r.enabled) assert.ok(r.hint && r.hint.key.startsWith('startrader.dlg.hint.'));
    // topic rumour opens straight on the drink
    const w2 = dWorld();
    const direct = ST.dialogue.portTalk(w2, dock, 'bartender', 'rumour');
    assert.ok(direct.node === 'rumour' || direct.node === 'no_rumour');
    // the official
    const w3 = dWorld((x) => { x.player.legal[OWNER] = { fine: 700, bounty: 0, crimes: 1, last: x.day }; x.player.credits = 5000; });
    const off = ST.dialogue.portTalk(w3, dock, 'official', 'greet');
    assert.ok(off.art.startsWith('char-o-'));
    assert.equal(off.choices.find((c) => c.id === 'pay_fine').enabled, true);
    ST.dialogue.choose(w3, null, off, 'pay_fine');
    assert.equal(off.node, 'paid');
    assert.equal(ST.law.status(w3, OWNER).fine, 0);
    assert.equal(w3.player.credits, 5000 - 700);
    assert.equal(ST.dialogue.close(w3, null, off), null);
    // forging at a shady bar
    const shady = DOCKS.find((d) => d.services.blackMarket && ST.law.jurisdiction(BASE, d.systemId).factionKey);
    const w4 = dWorld((x) => { place(x, shady); x.player.credits = 90000; });
    const sOwner = ST.law.jurisdiction(w4, shady.systemId).factionKey;
    const sOther = MAJORS.find((k) => k !== sOwner);
    w4.player.legal[sOther] = { fine: 100, bounty: 2000, crimes: 1, last: w4.day };
    const bar = ST.dialogue.portTalk(w4, shady, 'bartender', 'greet');
    assert.equal(bar.choices.find((c) => c.id === 'fixer').enabled, true);
    ST.dialogue.choose(w4, null, bar, 'fixer');
    assert.ok(bar.choices.some((c) => c.id === 'forge'));
    ST.dialogue.choose(w4, null, bar, 'forge');
    assert.equal(bar.node, 'forged');
    assert.equal(ST.law.status(w4, sOther).state, 'clean');
    assert.ok(w4.flags['forged.' + sOther] === 2000);
    assert.equal(hailCalls.length, before, 'port talks never touch ST.simHails');
    assert.throws(() => ST.dialogue.portTalk(w4, shady, 'janitor', 'greet'));
});

await check('dialogue-deterministic', () => {
    Object.keys(SCENARIOS).forEach((treeId) => {
        for (let v = 0; v < 30; v++) {
            const a = randomRun(treeId, v);
            const b = randomRun(treeId, v);
            deq(a.convo, b.convo);
            deq(ST.dialogue.close(a.w, a.sim, a.convo), ST.dialogue.close(b.w, b.sim, b.convo));
            deq(a.w, b.w);
        }
    });
    const w = dWorld();
    const dock = dockById(w.loc.dock);
    const x = ST.dialogue.portTalk(clone(w), dock, 'bartender', 'greet');
    const y = ST.dialogue.portTalk(clone(w), dock, 'bartender', 'greet');
    deq(x, y);
    // another tick gives another stream
    const s1 = openScenario('trader_greet', 5);
    const w2 = variantWorld(5);
    const sc = SCENARIOS.trader_greet(w2, 5);
    const sim2 = makeSim(w2, sc.partner);
    sim2.tick = 100 + 5;
    deq(ST.dialogue.open(w2, sim2, sc.hail), s1.convo);
});

await check('dialogue-pirate-pay-surrender', () => {
    // pay: toll formula and rep
    for (let v = 0; v < 40; v++) {
        const run = openScenario('pirate_demand', v);
        const credits = run.w.player.credits;
        const temper = run.convo.npc.temper;
        const mult = temper === 'greedy' ? 1.4 : (temper === 'generous' ? 0.7 : 1);
        assert.equal(run.convo.vars.toll, round10(Math.min(6000, Math.max(150, 0.15 * credits)) * mult * (1 - ST.player.notoriety(run.w) / 300)), 'toll v' + v);
        const value = Object.keys(run.w.player.cargo).reduce((s, id) => s + run.w.player.cargo[id].qty * ST.goods.get(id).base, 0);
        assert.equal(run.convo.vars.cargoMode, value >= 300);
        assert.equal(run.convo.node, ST.player.rep(run.w, CLAN) >= 30 ? 'friendly' : (value >= 300 ? 'demand' : 'toll'));
        if (run.convo.node === 'friendly') assert.equal(run.convo.done, true);
    }
    // surrender: the demanded lots leave the hold as pods
    let run = null;
    for (let v = 0; v < 40 && !run; v++) {
        const r = openScenario('pirate_demand', v);
        if (r.convo.node === 'demand') run = r;
    }
    assert.ok(run, 'a cargo-mode demand');
    const demanded = run.convo.vars.demandCargo;
    const share = { greedy: 0.75, hothead: 0.6, shrewd: 0.5, jovial: 0.4, naive: 0.35, generous: 0.3 }[run.convo.npc.temper];
    const total = Object.keys(run.w.player.cargo).reduce((s, id) => s + run.w.player.cargo[id].qty * ST.goods.get(id).base, 0);
    const worth = demanded.reduce((s, l) => s + l.qty * ST.goods.get(l.commodity).base, 0);
    assert.ok(worth >= share * total - 1e-9, 'the demand reaches its share');
    const bases = demanded.map((l) => ST.goods.get(l.commodity).base);
    deq(jsonClone(bases), jsonClone(bases.slice().sort((a, b) => b - a)), 'highest base first');
    const hold0 = JSON.parse(JSON.stringify(run.w.player.cargo));
    const credits0 = run.w.player.credits;
    ST.dialogue.choose(run.w, run.sim, run.convo, 'surrender');
    assert.equal(run.convo.node, 'surrendered');
    assert.equal(run.w.player.credits, credits0, 'surrender costs no credits');
    demanded.forEach((l) => assert.equal((run.w.player.cargo[l.commodity] || { qty: 0 }).qty, hold0[l.commodity].qty - l.qty));
    const rows = ST.dialogue.close(run.w, run.sim, run.convo);
    const jet = rows.filter((r) => r.kind === 'jettison');
    assert.ok(jet.length >= 1 && jet.every((r) => r.from === 'player' && r.hot === false));
    const sum = {};
    jet.forEach((r) => Object.keys(r.cargo).forEach((id) => { sum[id] = (sum[id] || 0) + r.cargo[id]; }));
    demanded.forEach((l) => assert.equal(sum[l.commodity], l.qty));
    assert.ok(rows.some((r) => r.kind === 'loot'));
    assert.equal(rows.filter((r) => ['leave', 'attack', 'flee'].includes(r.kind)).length, 0);
    // hot lots travel in their own row
    const hotRun = openScenario('pirate_demand', 2);
    hotRun.w.player.cargo = { small_arms: { qty: 4, cost: 0, hot: 3 }, gems: { qty: 2, cost: 0, hot: 0 } };
    const hot = ST.dialogue.open(hotRun.w, hotRun.sim, hotRun.hail);
    hot.vars.demandCargo = [{ commodity: 'small_arms', qty: 4 }];
    hot.vars.cargoMode = true;
    if (hot.node === 'demand') {
        ST.dialogue.choose(hotRun.w, hotRun.sim, hot, 'surrender');
        const r2 = ST.dialogue.close(hotRun.w, hotRun.sim, hot).filter((r) => r.kind === 'jettison');
        assert.ok(r2.some((r) => r.hot === true) && r2.some((r) => r.hot === false));
    }
    // greedy captains can double the toll (15 %), others never do
    const doubles = {};
    const counts = {};
    for (let v = 0; v < 900; v++) {
        const temper = ST.species.TEMPERS[v % 6];
        const w = variantWorld(2);
        w.player.credits = 90000;
        const npc = { seed: v, role: 'pirate', name: 'Test', species: 'human', char: 'p-human-1', temper };
        const sim = makeSim(w, entOf(2, 'pirate', { faction: CLAN, npc }));
        sim.tick = 1000 + v;
        const c = ST.dialogue.open(w, sim, { from: 2, kind: 'pirate', state: 'open', data: { reason: 'demand', group: [2] } });
        if (c.done || c.npc.temper !== temper) continue;
        ST.dialogue.choose(w, sim, c, 'pay');
        counts[temper] = (counts[temper] || 0) + 1;
        if (c.node === 'double') doubles[temper] = (doubles[temper] || 0) + 1;
        else assert.equal(c.node, 'paid');
    }
    Object.keys(doubles).forEach((t) => assert.equal(t, 'greedy', 'only greedy pirates double'));
    assert.ok(Math.abs(doubles.greedy / counts.greedy - 0.15) < 0.08, 'greedy double rate ' + doubles.greedy / counts.greedy);
});

await check('dialogue-bluff-bounds', () => {
    let min = 1;
    let max = 0;
    const tempers = ST.species.TEMPERS;
    for (let v = 0; v < 120; v++) {
        const w = variantWorld(v);
        const hp = [1, 40, 110, 700, 9000][v % 5];
        const sim = makeSim(w, entOf(2, 'pirate', { faction: CLAN, hp, shield: hp }));
        sim.tick = 500 + v;
        const convo = ST.dialogue.open(w, sim, { from: 2, kind: 'pirate', state: 'open', data: { reason: 'demand', group: [2] } });
        if (!('pBluff' in convo.vars)) continue;
        const p = convo.vars.pBluff;
        assert.ok(p >= 0.05 - 1e-12 && p <= 0.85 + 1e-12, 'pBluff ' + p);
        const B = { naive: 0.2, generous: 0.05, jovial: 0.05, greedy: 0, hothead: -0.1, shrewd: -0.15 }[convo.npc.temper];
        const expect = Math.min(0.85, Math.max(0.05, 0.15 + 0.3 * (convo.vars.ratio - 1) + B));
        assert.ok(Math.abs(p - expect) < 1e-9, 'formula');
        min = Math.min(min, p);
        max = Math.max(max, p);
    }
    assert.ok(tempers.length === 6 && min >= 0.05 && max <= 0.85);
    assert.ok(max > min, 'the probability moves with the ratio');
    // pHelp and the reinforcements
    const w = dWorld();
    const sim = makeSim(w, entOf(2, 'pirate', { faction: CLAN }));
    const c = ST.dialogue.open(w, sim, { from: 2, kind: 'pirate', state: 'open', data: { reason: 'demand', group: [2] } });
    const sec = ST.law.jurisdiction(w).security;
    assert.ok(Math.abs(c.vars.pHelp - Math.min(0.9, 0.15 * sec)) < 1e-9);
    assert.equal(c.vars.reinforceN, 1 + Math.floor(sec / 2));
    assert.equal(c.vars.reinforceDelay, Math.max(6, 25 - 3 * sec));
    // the call-for-help row targets the partner
    if (sec >= 1) {
        let got = null;
        for (let t = 0; t < 80 && !got; t++) {
            const w2 = dWorld();
            const s2 = makeSim(w2, entOf(2, 'pirate', { faction: CLAN }));
            s2.tick = 700 + t;
            const cv = ST.dialogue.open(w2, s2, { from: 2, kind: 'pirate', state: 'open', data: { reason: 'demand', group: [2] } });
            if (cv.done || !cv.choices.some((x) => x.id === 'call_help' && x.enabled)) continue;
            ST.dialogue.choose(w2, s2, cv, 'call_help');
            if (cv.node === 'help_coming') got = ST.dialogue.close(w2, s2, cv);
        }
        assert.ok(got, 'a successful call for help');
        const row = got.find((r) => r.kind === 'reinforce');
        assert.equal(row.role, 'police');
        assert.equal(row.target, 'partner');
        assert.equal(row.n, 1 + Math.floor(sec / 2));
        assert.equal(row.faction, OWNER);
        assert.equal(row.delay, Math.max(6, 25 - 3 * sec));
        assert.ok(got.some((r) => r.kind === 'attack' && r.delay === 0));
    }
    // strength formula: same for ents and the sim hook
    assert.equal(ST.dialogue.strength(sim, 2), ST.dialogueVars.strengthOf(sim.ents[1]));
    assert.equal(ST.dialogue.strength(sim, 77), 0);
    const e = sim.ents[1];
    assert.ok(Math.abs(ST.dialogueVars.strengthOf(e) - (e.hp + e.shield) * (1 + 27 / 20)) < 1e-9);
});

function policeRun(v, mutate, hailExtra) {
    const w = dWorld((x) => { x.player.credits = 8000; if (mutate) mutate(x); });
    const sim = makeSim(w, entOf(2, 'police', { faction: OWNER, hull: 'lancer' }));
    sim.tick = 900 + v;
    const hail = { from: 2, kind: 'police', state: 'open', data: Object.assign({ faction: OWNER, reason: 'scan', group: [2] }, hailExtra || {}) };
    return { w, sim, hail, convo: ST.dialogue.open(w, sim, hail) };
}

await check('dialogue-police-hidden-compartment', () => {
    let hidden = 0;
    let found = 0;
    const n = 300;
    for (let v = 0; v < n; v++) {
        const run = policeRun(v, (x) => { x.player.ship = ST.ships.create('drifter', { fit: 'default' }); x.player.cargo = { dreamdust: { qty: 4, cost: 0, hot: 0 } }; });
        assert.equal(run.convo.node, 'request');
        ST.dialogue.choose(run.w, run.sim, run.convo, 'comply');
        const out = run.convo.vars.scanOutcome;
        if (out === 'hidden') { hidden += 1; assert.equal(run.w.player.cargo.dreamdust.qty, 4, 'hidden cargo stays'); assert.equal(run.convo.node, 'hidden_ok'); }
        if (out === 'found') { found += 1; assert.equal(run.w.player.cargo.dreamdust, undefined); assert.equal(run.convo.node, 'found'); }
    }
    assert.ok(hidden / n > 0.55 && hidden / n < 0.95, 'most scans miss the hidden stash: ' + hidden / n);
    assert.ok(found > 0);
    // without a compartment the units are always on show
    let seen = 0;
    for (let v = 0; v < 100; v++) {
        const run = policeRun(v, (x) => { x.player.cargo = { dreamdust: { qty: 2, cost: 0, hot: 0 } }; });
        ST.dialogue.choose(run.w, run.sim, run.convo, 'comply');
        if (run.convo.vars.scanOutcome === 'found') seen += 1;
    }
    assert.ok(seen / 100 > 0.85);
    // a clean ship passes with only the hold rows
    const clean = policeRun(1, (x) => { x.player.cargo = { textiles: { qty: 3, cost: 0, hot: 0 } }; });
    ST.dialogue.choose(clean.w, clean.sim, clean.convo, 'comply');
    assert.ok(['clean', 'hidden_ok'].includes(clean.convo.node) || clean.convo.vars.scanOutcome === 'clean');
    assert.equal(clean.convo.done, true);
    assert.equal(clean.w.player.cargo.textiles.qty, 3);
});

await check('dialogue-police-paynow-gate', () => {
    let tested = 0;
    for (let v = 0; v < 80 && tested < 3; v++) {
        const run = policeRun(v, (x) => { x.player.cargo = { dreamdust: { qty: 3, cost: 0, hot: 0 } }; });
        ST.dialogue.choose(run.w, run.sim, run.convo, 'comply');
        if (run.convo.node !== 'found') continue;
        tested += 1;
        const fine = run.convo.vars.scanFine;
        const choices = () => Object.fromEntries(run.convo.choices.map((c) => [c.id, c]));
        run.w.player.credits = fine - 1;
        // choices are re-evaluated live: a fresh presentation after the money changed
        const probe = JSON.parse(JSON.stringify(run.convo));
        ST.dialogue.choose(run.w, run.sim, run.convo, 'pay_now');
        assert.equal(run.convo.done, false, 'pay_now is refused while short');
        assert.equal(run.w.player.credits, fine - 1);
        assert.equal(ST.law.status(run.w, OWNER).fine, 0);
        void choices;
        void probe;
        ST.dialogue.choose(run.w, run.sim, run.convo, 'pay_later');
        assert.equal(run.convo.done, true);
        assert.equal(ST.law.status(run.w, OWNER).fine, fine);
    }
    assert.ok(tested >= 1, 'found nodes were reached');
    // the presented flag follows the money at open time
    for (let v = 0; v < 80; v++) {
        const run = policeRun(v, (x) => { x.player.cargo = { dreamdust: { qty: 3, cost: 0, hot: 0 } }; });
        ST.dialogue.choose(run.w, run.sim, run.convo, 'comply');
        if (run.convo.node !== 'found') continue;
        const now = run.convo.choices.find((c) => c.id === 'pay_now');
        assert.equal(now.enabled, run.w.player.credits >= run.convo.vars.scanFine);
        assert.ok(run.convo.choices.find((c) => c.id === 'pay_later').enabled);
        break;
    }
    const poorRun = (() => {
        for (let v = 0; v < 120; v++) {
            const run = policeRun(v, (x) => { x.player.credits = 100; x.player.cargo = { dreamdust: { qty: 3, cost: 0, hot: 0 } }; });
            ST.dialogue.choose(run.w, run.sim, run.convo, 'comply');
            if (run.convo.node === 'found') return run;
        }
        return null;
    })();
    assert.ok(poorRun);
    const nowChoice = poorRun.convo.choices.find((c) => c.id === 'pay_now');
    assert.equal(nowChoice.enabled, false);
    assert.equal(nowChoice.hint.key, 'startrader.dlg.hint.no_credits');
    assert.equal(poorRun.convo.choices.find((c) => c.id === 'pay_later').enabled, true);
});

await check('dialogue-bribe-fail-crime', () => {
    let fails = 0;
    let oks = 0;
    for (let v = 0; v < 120 && (fails < 2 || oks < 1); v++) {
        const run = policeRun(v, (x) => { x.player.credits = 90000; });
        const bribe = run.convo.choices.find((c) => c.id === 'bribe');
        assert.equal(bribe.enabled, true);
        const credits0 = run.w.player.credits;
        const cost = run.convo.vars.bribeCost;
        ST.dialogue.choose(run.w, run.sim, run.convo, 'bribe');
        if (run.convo.node === 'bribe_fail') {
            fails += 1;
            assert.equal(run.w.player.credits, credits0, 'a failed bribe is free');
            const st = ST.law.status(run.w, OWNER);
            assert.equal(st.fine, 1000);
            assert.equal(st.crimes, 1);
            assert.ok(run.convo.choices.some((c) => c.id === 'comply'));
            assert.ok(!run.convo.choices.some((c) => c.id === 'bribe'));
        } else {
            oks += 1;
            assert.equal(run.convo.node, 'bribed');
            assert.equal(credits0 - run.w.player.credits, cost);
            assert.equal(ST.law.status(run.w, OWNER).crimes, 0);
            const rows = ST.dialogue.close(run.w, run.sim, run.convo);
            assert.ok(rows.some((r) => r.kind === 'leave' && r.calm === false));
            assert.equal(rows.filter((r) => r.kind === 'credits').length, 0);
        }
    }
    assert.ok(fails >= 1 && oks >= 1, 'both outcomes occur');
    // too poor to bribe
    const poor = policeRun(3, (x) => { x.player.credits = 10; });
    const c = poor.convo.choices.find((x) => x.id === 'bribe');
    assert.equal(c.enabled, false);
    assert.equal(c.hint.key, 'startrader.dlg.hint.no_credits');
    // wanted: surrender settles with debt allowed, bribe only up to 10 000
    const wanted = policeRun(4, (x) => { x.player.credits = 100; x.player.legal[OWNER] = { fine: 200, bounty: 4000, crimes: 2, last: x.day }; });
    assert.equal(wanted.convo.node, 'wanted');
    assert.ok(wanted.convo.choices.find((x) => x.id === 'surrender').enabled);
    assert.equal(wanted.convo.vars.bribeCostWanted, round10(0.4 * 4000));
    ST.dialogue.choose(wanted.w, wanted.sim, wanted.convo, 'surrender');
    assert.equal(wanted.convo.node, 'surrendered');
    assert.equal(wanted.w.player.debt, 4200 - 100, 'the shortfall became debt');
    deq(jsonClone(ST.law.status(wanted.w, OWNER)), { state: 'clean', fine: 0, bounty: 0, crimes: 2 });
    const hunted = policeRun(5, (x) => { x.player.legal[OWNER] = { fine: 0, bounty: 12000, crimes: 2, last: x.day }; });
    assert.ok(!hunted.convo.choices.some((x) => x.id === 'bribe'), 'no bribes above 10 000');
    const fugitive = policeRun(6, (x) => { x.player.legal[OWNER] = { fine: 0, bounty: 30000, crimes: 2, last: x.day }; });
    assert.equal(fugitive.convo.done, true);
    assert.equal(fugitive.convo.node, 'fugitive');
    assert.ok(ST.dialogue.close(fugitive.w, fugitive.sim, fugitive.convo).some((r) => r.kind === 'attack' && r.delay === 0));
});

await check('dialogue-robbery-piracy-outcome', () => {
    let run = null;
    for (let v = 0; v < 400 && !run; v++) {
        const w = dWorld((x) => { x.player.credits = 500; });
        const sim = makeSim(w, entOf(2, 'trader', { faction: OTHER, hull: 'mule', cargo: { grain: 10, spices: 4 } }));
        sim.tick = 1200 + v;
        const convo = ST.dialogue.open(w, sim, { from: 2, kind: 'trader', state: 'open', data: { reason: 'greet', group: [2] } });
        if (convo.node === 'greet' && convo.vars.reaction === 'comply') run = { w, sim, convo };
    }
    assert.ok(run, 'a trader that complies');
    const stats0 = run.w.player.stats.piracy;
    const clanRep0 = ST.player.rep(run.w, run.convo.vars.clan);
    ST.dialogue.choose(run.w, run.sim, run.convo, 'demand');
    assert.equal(run.convo.node, 'comply');
    assert.equal(run.convo.done, true);
    const rows = ST.dialogue.close(run.w, run.sim, run.convo);
    const jet = rows.find((r) => r.kind === 'jettison');
    assert.equal(jet.from, 'partner');
    assert.equal(jet.hot, true);
    const value = Object.keys(jet.cargo).reduce((s, id) => s + jet.cargo[id] * ST.goods.get(id).base, 0);
    const cargoValue = 10 * ST.goods.get('grain').base + 4 * ST.goods.get('spices').base;
    assert.ok(value >= 0.5 * cargoValue - 1e-9 && value <= cargoValue);
    const crime = rows.find((r) => r.kind === 'crime');
    assert.equal(crime.crime, 'piracy');
    assert.equal(crime.value, value);
    assert.ok(rows.some((r) => r.kind === 'flee'));
    assert.equal(run.w.player.stats.piracy - stats0, 1);
    assert.equal(ST.player.rep(run.w, run.convo.vars.clan) - clanRep0, 2);
    assert.equal(ST.law.status(run.w, OTHER).bounty, 0, 'the crime itself comes from the sim, not from dialogue');
    assert.equal(rows.filter((r) => r.kind === 'credits').length, 0);
    // the other reactions
    const kinds = new Set();
    for (let v = 0; v < 400 && kinds.size < 3; v++) {
        const w = dWorld();
        const sim = makeSim(w, entOf(2, 'trader', { faction: OTHER, hull: v % 2 ? 'argosy' : 'mule', cargo: { grain: 10 }, hp: v % 2 ? 5000 : 80, shield: 10 }));
        sim.tick = 3000 + v;
        const convo = ST.dialogue.open(w, sim, { from: 2, kind: 'trader', state: 'open', data: { reason: 'greet', group: [2] } });
        if (convo.node !== 'greet') continue;
        ST.dialogue.choose(w, sim, convo, 'demand');
        kinds.add(convo.node);
        const r = ST.dialogue.close(w, sim, convo);
        if (convo.node === 'flee') assert.ok(r.some((x) => x.kind === 'flee') && !r.some((x) => x.kind === 'crime'));
        if (convo.node === 'fight') assert.ok(r.some((x) => x.kind === 'attack'));
    }
    assert.ok(kinds.size >= 2, 'reactions vary with the odds: ' + [...kinds].join(','));
    // buying from a trader
    let buy = null;
    for (let v = 0; v < 60 && !buy; v++) {
        const w = dWorld((x) => { x.player.credits = 4000; x.player.cargo = {}; });
        const sim = makeSim(w, entOf(2, 'trader', { faction: OTHER, hull: 'mule', cargo: { grain: 10 } }));
        sim.tick = 5000 + v;
        const convo = ST.dialogue.open(w, sim, { from: 2, kind: 'trader', state: 'open', data: { reason: 'greet', group: [2] } });
        if (convo.node === 'greet' && convo.choices.some((c) => c.id === 'trade')) buy = { w, sim, convo };
    }
    assert.ok(buy);
    ST.dialogue.choose(buy.w, buy.sim, buy.convo, 'trade');
    assert.equal(buy.convo.node, 'offer');
    const price = buy.convo.vars.offerPrice;
    const max = buy.convo.vars.offerMax;
    assert.ok(max >= 1);
    const base = ST.goods.get('grain').base;
    assert.ok(price >= Math.round(base * 0.72) && price <= Math.round(base * 0.86) + 1);
    const money0 = buy.w.player.credits;
    ST.dialogue.choose(buy.w, buy.sim, buy.convo, 'buy_all');
    assert.equal(money0 - buy.w.player.credits, price * max);
    assert.equal(buy.w.player.cargo.grain.qty, max);
    assert.equal(buy.w.player.cargo.grain.hot, 0);
    const rows2 = ST.dialogue.close(buy.w, buy.sim, buy.convo);
    deq(jsonClone(rows2.filter((r) => r.kind === 'cargo' || r.kind === 'credits')), [{ kind: 'cargo', dir: 'fromPartner', cargo: { grain: max } }, { kind: 'credits', n: price * max }]);
});

await check('dialogue-boarded', () => {
    const boardRun = (partner, v, mutate) => {
        const w = dWorld((x) => { x.player.ship = ST.ships.create('mule', { fit: 'default' }); x.player.cargo = {}; if (mutate) mutate(x); });
        const sim = makeSim(w, partner);
        sim.tick = 8000 + v;
        const convo = ST.dialogue.open(w, sim, { from: 2, kind: 'player', state: 'open', data: { reason: 'board', role: partner.role, group: [2] } });
        return { w, sim, convo };
    };
    // lawful victim: take_all gives cargo 'all', a piracy crime and hot cargo
    const lawful = boardRun(entOf(2, 'trader', { faction: OTHER, hull: 'mule', disabled: 1e9, cargo: { grain: 6, spices: 3 } }), 1);
    assert.equal(lawful.convo.tree, 'boarded');
    assert.equal(lawful.convo.node, 'aboard');
    assert.equal(lawful.convo.vars.lawful, true);
    const value = 6 * ST.goods.get('grain').base + 3 * ST.goods.get('spices').base;
    const rep0 = ST.player.rep(lawful.w, OTHER);
    const clan0 = ST.player.rep(lawful.w, lawful.convo.vars.clan);
    const piracy0 = lawful.w.player.stats.piracy;
    ST.dialogue.choose(lawful.w, lawful.sim, lawful.convo, 'take_all');
    assert.equal(lawful.convo.node, 'taken_all');
    assert.equal(lawful.w.player.cargo.grain.qty, 6);
    assert.equal(lawful.w.player.cargo.grain.hot, 6, 'stolen units are hot');
    assert.equal(lawful.w.player.cargo.spices.hot, 3);
    let rows = ST.dialogue.close(lawful.w, lawful.sim, lawful.convo);
    deq(rows.find((r) => r.kind === 'cargo'), { kind: 'cargo', dir: 'fromPartner', cargo: 'all' });
    const crime = rows.find((r) => r.kind === 'crime');
    assert.equal(crime.crime, 'piracy');
    assert.equal(crime.value, value);
    assert.equal(lawful.w.player.stats.piracy - piracy0, 1);
    assert.equal(ST.player.rep(lawful.w, OTHER) - rep0 <= -5 + 1e-9, true);
    assert.equal(ST.player.rep(lawful.w, lawful.convo.vars.clan) - clan0, 2);
    assert.equal(ST.law.status(lawful.w, OTHER).bounty, 0, 'the sim charges the crime');
    // pirate victims: no crime and no hot cargo
    const pirate = boardRun(entOf(2, 'pirate', { faction: CLAN, hull: 'mule', disabled: 1e9, cargo: { grain: 6, spices: 3 } }), 2);
    assert.equal(pirate.convo.vars.lawful, false);
    ST.dialogue.choose(pirate.w, pirate.sim, pirate.convo, 'take_all');
    assert.equal(pirate.w.player.cargo.grain.hot, 0);
    rows = ST.dialogue.close(pirate.w, pirate.sim, pirate.convo);
    assert.equal(rows.some((r) => r.kind === 'crime'), false);
    assert.equal(pirate.w.player.stats.piracy, 0);
    // take_some fills the hold, highest base first
    const some = boardRun(entOf(2, 'trader', { faction: OTHER, hull: 'mule', disabled: 1e9, cargo: { grain: 20, spices: 20 } }), 3, (x) => { x.player.cargo = { water: { qty: 20, cost: 0, hot: 0 } }; });
    const free = ST.ships.cargoFree(some.w.player, some.w);
    assert.ok(free >= 1 && free < 40);
    assert.equal(some.convo.choices.find((c) => c.id === 'take_all').enabled, false);
    assert.equal(some.convo.choices.find((c) => c.id === 'take_all').hint.key, 'startrader.dlg.hint.no_space');
    ST.dialogue.choose(some.w, some.sim, some.convo, 'take_some');
    assert.equal(some.convo.node, 'taken_some');
    assert.equal(ST.ships.cargoFree(some.w.player, some.w), 0);
    assert.ok((some.w.player.cargo.spices || { qty: 0 }).qty >= (some.w.player.cargo.grain || { qty: 0 }).qty, 'spices carry the higher base');
    rows = ST.dialogue.close(some.w, some.sim, some.convo);
    const cr = rows.find((r) => r.kind === 'cargo');
    assert.ok(typeof cr.cargo === 'object' && Object.values(cr.cargo).reduce((s, n) => s + n, 0) === free);
    // survivors, wrecks and empty holds
    const surv = boardRun(entOf(2, 'civ', { hull: 'mule', disabled: 1e9, flags: { mission: 'm1', mrole: 'survivor' }, cargo: { grain: 3 } }), 4);
    assert.equal(surv.convo.node, 'rescue_crew');
    assert.equal(surv.convo.done, true);
    assert.ok(ST.dialogue.close(surv.w, surv.sim, surv.convo).some((r) => r.kind === 'despawn'));
    const wreck = boardRun(entOf(2, 'civ', { hull: 'mule', disabled: 1e9, flags: { mission: 'm1', mrole: 'wreck' } }), 5);
    assert.equal(wreck.convo.node, 'wreck_log');
    const empty = boardRun(entOf(2, 'trader', { faction: OTHER, hull: 'mule', disabled: 1e9, cargo: {} }), 6);
    assert.equal(empty.convo.node, 'empty');
    assert.equal(empty.convo.done, true);
    // derelicts
    const hulk = boardRun(entOf(2, 'civ', { hull: 'mule', disabled: 1e9, flags: { derelict: true } }), 7);
    assert.equal(hulk.convo.tree, 'derelict');
    assert.equal(hulk.convo.npc, null);
    assert.equal(hulk.convo.art, 'event-derelict');
    assert.equal(hulk.convo.scene, 'derelict');
    const ends = new Set();
    for (let v = 0; v < 200; v++) {
        const h = boardRun(entOf(2, 'civ', { hull: 'mule', disabled: 1e9, flags: { derelict: true } }), 100 + v);
        ST.dialogue.choose(h.w, h.sim, h.convo, 'board');
        ends.add(h.convo.node);
        const r = ST.dialogue.close(h.w, h.sim, h.convo);
        if (h.convo.node === 'salvage') assert.ok(r.some((x) => x.kind === 'jettison' && x.from === 'partner' && x.hot === false));
        if (h.convo.node === 'booby') assert.ok(r.some((x) => x.kind === 'damage' && x.target === 'player' && x.frac === 0.25 && x.ion === false));
        if (h.convo.node === 'survivors') assert.ok(r.some((x) => x.kind === 'despawn'));
    }
    deq([...ends].sort(), ['booby', 'empty', 'salvage', 'survivors']);
});

await check('dialogue-abort', () => {
    // pirate: closing the call early is an attack
    const run = openScenario('pirate_demand', 2);
    assert.equal(run.convo.done, false);
    const rows = ST.dialogue.close(run.w, run.sim, run.convo);
    assert.ok(rows.some((r) => r.kind === 'attack' && r.delay === 0));
    assert.equal(rows[rows.length - 1].kind, 'close');
    // police request: scan_refusal and an attack after 3 s
    const pol = policeRun(2);
    assert.equal(pol.convo.node, 'request');
    const prows = ST.dialogue.close(pol.w, pol.sim, pol.convo);
    assert.ok(prows.some((r) => r.kind === 'attack' && r.delay === 3));
    const st = ST.law.status(pol.w, OWNER);
    assert.equal(st.fine, 600);
    assert.equal(st.crimes, 1);
    // cancelled calls apply nothing
    const pol2 = policeRun(3);
    const before = JSON.stringify(pol2.w);
    const crows = ST.dialogue.close(pol2.w, pol2.sim, pol2.convo, { cancelled: true });
    assert.equal(JSON.stringify(pol2.w), before);
    assert.ok(!crows.some((r) => r.kind === 'attack'));
    assert.equal(crows[crows.length - 1].kind, 'close');
    // hunter and trader
    const hw = dWorld((x) => { x.player.legal[OTHER] = { fine: 0, bounty: 4000, crimes: 1, last: x.day }; });
    const hs = makeSim(hw, entOf(2, 'hunter', { hull: 'wasp' }));
    const hunterConvo = ST.dialogue.open(hw, hs, { from: 2, kind: 'hunter', state: 'open', data: { bounty: 4000, group: [2] } });
    assert.equal(hunterConvo.node, 'claim');
    assert.ok(ST.dialogue.close(hw, hs, hunterConvo).some((r) => r.kind === 'attack' && r.delay === 0));
    const trader = openScenario('trader_greet', 1);
    const trows = ST.dialogue.close(trader.w, trader.sim, trader.convo);
    assert.ok(trows.some((r) => r.kind === 'release'));
    const navy = openScenario('navy_warning', 1);
    if (!navy.convo.done) {
        const nrows = ST.dialogue.close(navy.w, navy.sim, navy.convo);
        assert.ok(nrows.some((r) => r.kind === 'ultimatum' && r.seconds === 90 && r.radius === 6000));
    }
    // the close row defaults: quiet only after a leave
    const leave = openScenario('hunter', 0);
    leave.convo = ST.dialogue.open(leave.w, leave.sim, { from: 2, kind: 'hunter', state: 'open', data: { bounty: 100, group: [2] } });
    leave.w.player.legal = {};
    const mistaken = ST.dialogue.open(leave.w, leave.sim, { from: 2, kind: 'hunter', state: 'open', data: { bounty: 100, group: [2] } });
    assert.equal(mistaken.node, 'mistaken');
    const mrows = ST.dialogue.close(leave.w, leave.sim, mistaken);
    deq(mrows, [{ kind: 'leave', calm: false }, { kind: 'close', cool: 20, quiet: 300 }]);
    // ent-less calls
    assert.equal(ST.dialogue.close(run.w, run.sim, run.convo), rows);
});

await check('dialogue-distress-trap-rate', () => {
    const w = dWorld();
    const security = ST.law.jurisdiction(w).security;
    const expect = Math.min(0.6, Math.max(0.1, 0.45 - 0.07 * security + (GAL.clans.length ? 0.1 : 0)));
    assert.equal(ST.dialogue.trapChance(w, security), expect);
    assert.equal(ST.dialogueVars.trapChance(w, security), expect);
    for (let s = 0; s <= 5; s++) assert.ok(ST.dialogue.trapChance(w, s) >= 0.1 && ST.dialogue.trapChance(w, s) <= 0.6);
    const n = 2000;
    let traps = 0;
    for (let i = 0; i < n; i++) {
        const sim = makeSim(w, entOf(2, 'civ', { faction: OTHER, hull: 'mule', disabled: 1e9 }));
        sim.tick = i;
        const convo = ST.dialogue.open(w, sim, { from: 2, kind: 'distress', state: 'open', data: { group: [2] } });
        if (convo.vars.trap) traps += 1;
    }
    assert.ok(Math.abs(traps / n - expect) <= 0.03, 'trap rate ' + traps / n + ' vs ' + expect);
    // an explicit flag overrides the roll
    for (const forced of [true, false]) {
        for (let i = 0; i < 40; i++) {
            const sim = makeSim(w, entOf(2, 'civ', { faction: OTHER, hull: 'mule', disabled: 1e9 }));
            sim.tick = i;
            const convo = ST.dialogue.open(w, sim, { from: 2, kind: 'distress', state: 'open', data: { trap: forced, group: [2] } });
            assert.equal(convo.vars.trap, forced);
        }
    }
    // helping only sets a beacon (reward, trap specs and owner ride along); nothing is paid or spawned until the arrival (sim.rescue.* tests)
    const calls = [];
    const real = ST.diplomacy.deed;
    ST.diplomacy.deed = function (state, kind, a, b) { calls.push([kind, a, b]); return 0; };
    try {
        const sim = makeSim(w, entOf(2, 'civ', { faction: OTHER, hull: 'mule', disabled: 1e9 }));
        const good = ST.dialogue.open(w, sim, { from: 2, kind: 'distress', state: 'open', data: { trap: false, group: [2] } });
        const credits0 = w.player.credits;
        const rep0 = ST.player.rep(w, OWNER);
        ST.dialogue.choose(w, sim, good, 'help');
        assert.equal(good.node, 'coming');
        assert.equal(w.player.credits, credits0, 'no reward yet');
        assert.equal(ST.player.rep(w, OWNER), rep0, 'no reputation yet');
        deq(calls, []);
        assert.ok(good.vars.reward >= 400 && good.vars.reward <= 1200);
        const out = ST.dialogue.close(w, sim, good);
        const beacon = out.find((r) => r.kind === 'beacon');
        assert.equal(beacon.reward, good.vars.reward);
        assert.equal(beacon.trap, false);
        assert.ok(!out.some((r) => r.kind === 'rescue' || r.kind === 'ambush'));
        const trapped = ST.dialogue.open(w, sim, { from: 2, kind: 'distress', state: 'open', data: { trap: true, group: [2] } });
        const credits1 = w.player.credits;
        ST.dialogue.choose(w, sim, trapped, 'help');
        assert.equal(trapped.node, 'coming');
        assert.equal(w.player.credits, credits1);
        const trows = ST.dialogue.close(w, sim, trapped);
        assert.ok(!trows.some((r) => r.kind === 'ambush'));
        const amb = trows.find((r) => r.kind === 'beacon');
        assert.equal(amb.trap, true);
        assert.ok(amb.specs.length >= 1 && amb.specs.length <= 3);
        amb.specs.forEach((s) => { assert.equal(s.stance, 'hostile'); assert.equal(s.flags.mrole, 'trap'); assert.equal(s.at.kind, 'near'); assert.equal(s.at.dist, 1500); assert.ok(ST.hulls.get(s.hull)); });
        assert.ok(trows.some((r) => r.kind === 'release'));
        // scanning shows the truth about three times in four
        let truth = 0;
        let asked = 0;
        for (let i = 0; i < 400; i++) {
            const w2 = dWorld((x) => { x.player.ship = ST.ships.create('stiletto', { fit: 'default' }); x.player.ship.fit.utility = ['scanner_2', null, null, null]; });
            const s2 = makeSim(w2, entOf(2, 'civ', { faction: OTHER, hull: 'mule', disabled: 1e9 }));
            s2.tick = 20000 + i;
            const c = ST.dialogue.open(w2, s2, { from: 2, kind: 'distress', state: 'open', data: { trap: i % 2 === 0, group: [2] } });
            const scan = c.choices.find((x) => x.id === 'scan');
            assert.equal(scan.enabled, ST.ships.stats(w2.player.ship).scanTier >= 2);
            if (!scan.enabled) continue;
            ST.dialogue.choose(w2, s2, c, 'scan');
            asked += 1;
            if ((c.node === 'scanned_trap') === (i % 2 === 0)) truth += 1;
            assert.equal(c.choices.find((x) => x.id === 'scan'), undefined, 'one scan only');
        }
        if (asked > 100) assert.ok(Math.abs(truth / asked - 0.75) <= 0.08, 'scan truth ' + truth / asked);
    } finally { ST.diplomacy.deed = real; }
});

await check('dialogue-misc-trees', () => {
    // hunter payoff
    const h = openScenario('hunter', 2);
    assert.equal(h.convo.node, 'claim');
    const payoff = h.convo.vars.payoff;
    assert.equal(payoff, round10(0.6 * 4000));
    h.w.player.credits = 90000;
    const c0 = h.w.player.credits;
    ST.dialogue.choose(h.w, h.sim, h.convo, 'payoff');
    assert.equal(c0 - h.w.player.credits, payoff);
    assert.equal(ST.law.status(h.w, OWNER).bounty, 4000, 'the bounty stays');
    const hrows = ST.dialogue.close(h.w, h.sim, h.convo);
    assert.ok(hrows.some((r) => r.kind === 'leave') && !hrows.some((r) => r.kind === 'credits'));
    // navy: ally, hostile and warning
    const navy = (mutate, v) => {
        const w = dWorld(mutate);
        const sim = makeSim(w, entOf(2, 'navy', { faction: OWNER, hull: 'warden' }));
        sim.tick = 40 + (v || 0);
        return { w, sim, convo: ST.dialogue.open(w, sim, { from: 2, kind: 'navy', state: 'open', data: { faction: OWNER, reason: 'warning', group: [2] } }) };
    };
    const ally = navy((x) => ST.player.setRep(x, OWNER, 30));
    assert.equal(ally.convo.node, 'ally');
    assert.ok(ST.dialogue.close(ally.w, ally.sim, ally.convo).some((r) => r.kind === 'stance' && r.stance === 'friendly' && r.calm === true));
    const hostile = navy((x) => ST.player.setRep(x, OWNER, -20));
    assert.equal(hostile.convo.node, 'hostile');
    const warn = navy((x) => ST.player.setRep(x, OWNER, 0));
    assert.equal(warn.convo.node, 'warning');
    ST.dialogue.choose(warn.w, warn.sim, warn.convo, 'comply');
    const wrows = ST.dialogue.close(warn.w, warn.sim, warn.convo);
    assert.ok(wrows.some((r) => r.kind === 'ultimatum' && r.seconds === 90 && r.radius === 6000) && wrows.some((r) => r.kind === 'leave'));
    const rude = navy((x) => ST.player.setRep(x, OWNER, 0));
    const rep0 = ST.player.rep(rude.w, OWNER);
    ST.dialogue.choose(rude.w, rude.sim, rude.convo, 'refuse');
    assert.equal(rude.convo.node, 'refused');
    assert.equal(ST.player.rep(rude.w, OWNER) - rep0, -5);
    const lowRep = navy((x) => ST.player.setRep(x, OWNER, -10));
    assert.equal(lowRep.convo.choices.find((c) => c.id === 'papers').enabled, false);
    let cleared = 0;
    for (let i = 0; i < 100; i++) { const r = navy((x) => ST.player.setRep(x, OWNER, 20), i); ST.dialogue.choose(r.w, r.sim, r.convo, 'papers'); if (r.convo.node === 'cleared') cleared += 1; }
    assert.ok(cleared / 100 > 0.45 && cleared / 100 < 0.85);
    // smuggler: buy, carry (a granted mission), report
    let carried = null;
    for (let v = 0; v < 60 && !carried; v++) {
        const w = dWorld((x) => { x.player.credits = 90000; x.player.cargo = {}; });
        const sim = makeSim(w, entOf(2, 'trader', { faction: OTHER, hull: 'mule', flags: { smuggler: true } }));
        sim.tick = 60 + v;
        const convo = ST.dialogue.open(w, sim, { from: 2, kind: 'smuggler', state: 'open', data: { group: [2] } });
        const carry = convo.choices.find((c) => c.id === 'carry');
        if (carry && carry.enabled) { ST.dialogue.choose(w, sim, convo, 'carry'); if (convo.node === 'deal') carried = { w, sim, convo }; }
    }
    assert.ok(carried, 'a smuggling package was granted');
    assert.equal(carried.w.missions.active.length, 1);
    assert.equal(carried.w.missions.active[0].type, 'smuggling_run');
    assert.ok(/^grant:\d+:\d+$/.test(carried.w.missions.active[0].id));
    const buy = (() => {
        for (let v = 0; v < 60; v++) {
            const w = dWorld((x) => { x.player.credits = 90000; x.player.cargo = {}; });
            const sim = makeSim(w, entOf(2, 'trader', { faction: OTHER, hull: 'mule', flags: { smuggler: true } }));
            sim.tick = 200 + v;
            const convo = ST.dialogue.open(w, sim, { from: 2, kind: 'smuggler', state: 'open', data: { group: [2] } });
            if (convo.vars.offerMax >= 1) return { w, sim, convo };
        }
        return null;
    })();
    assert.ok(buy);
    const good = buy.convo.vars.offerGood;
    assert.equal(ST.goods.get(good).legal, 'illegal');
    ST.dialogue.choose(buy.w, buy.sim, buy.convo, 'buy');
    assert.equal(buy.w.player.cargo[good].qty, buy.convo.vars.offerMax);
    assert.equal(buy.w.player.cargo[good].hot, 0);
    const rep = openScenario('smuggler_offer', 1);
    const sec = rep.convo.vars.security;
    const rc = rep.convo.choices.find((c) => c.id === 'report');
    assert.equal(rc.enabled, sec >= 1);
    // hail trees
    const police = openScenario('hail_police', 2);
    assert.ok(['surrender_offer', 'reminder', 'chat'].includes(police.convo.node));
    const pirate = openScenario('hail_pirate', 2);
    assert.ok(['friendly', 'taunt'].includes(pirate.convo.node));
    const generic = openScenario('hail_generic', 1);
    assert.equal(generic.convo.done, true);
    assert.equal(generic.convo.tree, 'hail_generic');
    const t = openScenario('trader_greet', 8);
    assert.ok(['greet', 'help'].includes(t.convo.node));
    // help: fuel or medicine
    let helped = 0;
    for (let v = 0; v < 120; v++) {
        const w = dWorld((x) => { x.player.cargo = { medicine: { qty: 2, cost: 0, hot: 0 } }; x.player.ship.fuel = 0; });
        const sim = makeSim(w, entOf(2, 'trader', { faction: OTHER, hull: 'mule', cargo: { grain: 3 } }));
        sim.tick = 300 + v;
        const convo = ST.dialogue.open(w, sim, { from: 2, kind: 'trader', state: 'open', data: { reason: 'greet', group: [2] } });
        if (convo.node !== 'help') continue;
        helped += 1;
        assert.equal(convo.vars.helpKind, 'medicine');
        assert.ok(convo.vars.helpReward >= 300 && convo.vars.helpReward <= 900);
        const money = w.player.credits;
        ST.dialogue.choose(w, sim, convo, 'give_med');
        assert.equal(w.player.cargo.medicine.qty, 1);
        assert.equal(w.player.credits - money, convo.vars.helpReward);
        const rows = ST.dialogue.close(w, sim, convo);
        assert.ok(rows.some((r) => r.kind === 'cargo' && r.dir === 'toPartner' && r.cargo.medicine === 1));
        break;
    }
    assert.ok(helped >= 1);
});

await check('dialogue-keys-in-en', () => {
    const d = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'assets/startrader/i18n/en/d.json'), 'utf8'));
    const keys = ST.dialogue.textKeys();
    assert.ok(keys.length > 250);
    assert.equal(new Set(keys).size, keys.length, 'no duplicate keys');
    deq(keys.filter((k) => !(k in d)), []);
    // tempered nodes have all six variants
    const tempered = [];
    const scan = (trees, prefix) => Object.keys(trees).forEach((id) => Object.keys(trees[id].nodes).forEach((n) => { if (trees[id].nodes[n].tempered) tempered.push(prefix + id + '.' + n); }));
    scan(ST.dialogueData.TREES, 'startrader.dlg.');
    scan(ST.dialogueData.PORT, 'startrader.port.');
    assert.ok(tempered.length >= 10);
    tempered.forEach((base) => ST.species.TEMPERS.forEach((t) => assert.ok(base + '.' + t in d, base + '.' + t)));
    // every other node has a single key
    Object.keys(ST.dialogueData.TREES).forEach((id) => Object.keys(ST.dialogueData.TREES[id].nodes).forEach((n) => {
        const node = ST.dialogueData.TREES[id].nodes[n];
        if (!node.tempered) assert.ok('startrader.dlg.' + id + '.' + n in d, id + '.' + n);
    }));
    // every english line only uses parameters a node can supply
    const okParams = new Set(['name', 'ship', 'faction', 'credits', 'npc', 'toll', 'cargo', 'price', 'max', 'reward', 'fine', 'bounty', 'settleCost', 'scanFine', 'payoff',
        'drink', 'forgeCost', 'forgeName', 'payAmount', 'bribeCost', 'limit', 'qty', 'commodity', 'units', 'unit', 'total', 'some', 'someTotal', 'paid']);
    Object.keys(d).filter((k) => k.startsWith('startrader.dlg.') || k.startsWith('startrader.port.')).forEach((k) => {
        for (const m of d[k].matchAll(/\{([a-zA-Z]+)\}/g)) assert.ok(okParams.has(m[1]), k + ' uses {' + m[1] + '}');
        assert.ok(d[k].length > 0 && d[k].length < 240, k + ' length');
    });
    // texts produced by real conversations resolve
    const used = new Set();
    const collect = (v) => { if (v && typeof v === 'object') { if (typeof v.key === 'string' && v.key.startsWith('startrader.')) used.add(v.key); Object.values(v).forEach(collect); } };
    Object.keys(SCENARIOS).forEach((treeId) => { for (let v = 0; v < 40; v++) { const r = randomRun(treeId, v); collect(r.convo); collect(r.w.log); collect(r.w.news); } });
    const mine = /^startrader.(dlg|port|law|mission)./;
    used.forEach((k) => { if (mine.test(k)) assert.ok(k in d, 'missing ' + k); });
});

await check('dialogue-hail-police-fugitive', () => {
    // a fugitive is not sent to an admin office: his reminder has its own node with the bounty and the fugitive limit
    const w = dWorld((x) => { x.player.legal[OWNER] = { fine: 0, bounty: 20000, crimes: 3, last: x.day }; });
    const sim = makeSim(w, entOf(2, 'police', { faction: OWNER, hull: 'lancer' }));
    sim.tick = 100;
    const convo = ST.dialogue.open(w, sim, { from: 2, kind: 'player', state: 'open', data: { reason: 'open', role: 'police', group: [2] } });
    assert.equal(convo.node, 'reminder_fugitive');
    assert.equal(convo.text.key, 'startrader.dlg.hail_police.reminder_fugitive');
    deq(convo.text.params.bounty, { cr: 20000 });
    deq(convo.text.params.limit, { cr: ST.law.FUGITIVE_AT });
    // an offender keeps the old reminder
    const w2 = dWorld((x) => { x.player.legal[OWNER] = { fine: 400, bounty: 0, crimes: 1, last: x.day }; });
    const sim2 = makeSim(w2, entOf(2, 'police', { faction: OWNER, hull: 'lancer' }));
    sim2.tick = 100;
    const c2 = ST.dialogue.open(w2, sim2, { from: 2, kind: 'player', state: 'open', data: { reason: 'open', role: 'police', group: [2] } });
    assert.equal(c2.node, 'reminder');
});

await check('dialogue-save-roundtrip', () => {
    // dialogue logs and news survive a save: every saved TextRef stays within the save limits
    Object.keys(SCENARIOS).forEach((treeId) => {
        for (let v = 0; v < 6; v++) {
            const run = randomRun(treeId, v);
            ST.dialogue.close(run.w, run.sim, run.convo);
            run.w.player.cargo = {}; // the fuzz worlds overfill the hold on purpose; the cargo section is not under test here
            const res = ST.save.import(ST.save.export(run.w));
            assert.equal(res.ok, true);
            deq(res.warnings, [], treeId + ' v' + v);
            deq(res.world.log, run.w.log, treeId);
            deq(res.world.news, run.w.news, treeId);
        }
    });
});

await check('wp-d-core-rules', () => {
    ['law', 'missions-data', 'missions-gen', 'missions', 'missions-spawn', 'dialogue-data', 'dialogue-data-port', 'dialogue-vars', 'dialogue'].forEach((m) => {
        deq(scanCore(m), [], m);
        assert.ok(lineCount(APP_DIR + '/' + m + '.js') < 1000, m + ' stays below 1000 lines');
    });
    const src = fs.readFileSync(path.join(ROOT_DIR, APP_DIR, 'dialogue.js'), 'utf8');
    assert.equal(/ST\.simHails/.test(src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '')), false, 'dialogue never names ST.simHails');
});

await check('review-mission-fixes', () => {
    // M8: a pirate raid is ready only when the player kills the convoy lead; any other kill ends the job
    const w0 = worldWith('marauder', (x) => { x.player.credits = 1e5; });
    const f = findOffer(w0, (m) => m.type === 'pirate_raid', { windows: 80 });
    assert.ok(f, 'a pirate raid offer');
    const snapshot = JSON.stringify(w0);
    const lead = (byPlayer, id) => ({ type: 'kill', id: 9, killer: byPlayer ? 1 : 5, byPlayer, role: 'trader', hull: 'packhorse', faction: null, size: 2, bounty: 0, flags: { mission: id, mrole: 'convoy_lead' } });
    let w = JSON.parse(snapshot);
    let m = accepted(w, f.dock, ST.missions.board(w, f.dock).find((x) => x.id === f.mission.id));
    ev(w, lead(false, m.id));
    assert.equal(m.state, 'failed', 'a kill by somebody else fails the raid');
    w = JSON.parse(snapshot);
    m = accepted(w, f.dock, ST.missions.board(w, f.dock).find((x) => x.id === f.mission.id));
    ev(w, lead(true, m.id));
    assert.equal(m.state, 'ready');
    // M10: an escort ship appears when the player launches from any dock of the home system
    const e0 = worldWith('marauder');
    const fe = findOffer(e0, (m2) => m2.type === 'escort' && m2.data.foes);
    assert.ok(fe, 'an escort offer');
    const we = JSON.parse(JSON.stringify(e0));
    const me = accepted(we, fe.dock, ST.missions.board(we, fe.dock).find((x) => x.id === fe.mission.id));
    const home = ST.galaxy.parseId(me.from);
    const sim = { g: home.g, s: home.s, tick: 0, playerId: 1, bodies: [], ents: [] };
    we.flags.launchFrom = 'g' + home.g + '-s' + home.s + '-b' + (home.b === 7 ? 6 : 7);
    assert.ok(we.flags.launchFrom !== me.from);
    const specs = ST.missions.spawnFor(we, sim).filter((x) => x.flags.mission === me.id);
    assert.equal(specs.length, 1, 'the escort ship spawns when launching from another dock of the system');
    assert.equal(specs[0].at.id, me.from);
    we.flags.launchFrom = 'g' + home.g + '-s' + ((home.s + 1) % GAL.systems.length) + '-b0';
    assert.equal(ST.missions.spawnFor(we, sim).filter((x) => x.flags.mission === me.id).length, 0, 'a launch from another system spawns nothing');
});

await check('review-dialogue-fixes', () => {
    // C5: ending the call after the scan has run is not a refusal
    let found = null;
    for (let v = 0; v < 400 && !found; v++) {
        const run = policeRun(v, (x) => { x.player.ship = ST.ships.create('drifter', { fit: 'default' }); x.player.cargo = { dreamdust: { qty: 4, cost: 0, hot: 0 } }; });
        ST.dialogue.choose(run.w, run.sim, run.convo, 'comply');
        if (run.convo.vars.scanOutcome === 'found' && !run.convo.done) found = run;
    }
    assert.ok(found, 'a scan that finds goods');
    const fine0 = ST.law.status(found.w, OWNER).fine;
    const rep0 = ST.player.rep(found.w, OWNER);
    const rows = ST.dialogue.close(found.w, found.sim, found.convo);
    assert.ok(!rows.some((r) => r.kind === 'attack'), 'no attack after the scan');
    assert.equal(ST.law.status(found.w, OWNER).fine, fine0, 'no refusal fine');
    assert.equal(ST.player.rep(found.w, OWNER), rep0, 'no refusal reputation loss');
    // before the scan the refusal still counts
    const early = policeRun(2);
    const rows2 = ST.dialogue.close(early.w, early.sim, early.convo);
    assert.ok(rows2.some((r) => r.kind === 'attack'), 'ending the call before the scan still ends in an attack');
    assert.ok(ST.law.status(early.w, OWNER).fine > 0, 'and a refusal fine');
    // M9: the smuggler's package always fits the free hold space
    let granted = 0;
    for (let v = 0; v < 60; v++) {
        const w = variantWorld(v);
        w.player.credits = 500000;
        const cargo = ST.ships.stats(w.player.ship).cargo;
        w.player.cargo = { water: { qty: Math.max(1, cargo - 4), cost: 0, hot: 0 } };
        GAL.clans.forEach((c) => ST.player.setRep(w, c.key, 100));
        const sc = SCENARIOS.smuggler_offer(w, v);
        const sim = makeSim(w, sc.partner);
        sim.tick = 100 + v;
        const convo = ST.dialogue.open(w, sim, sc.hail);
        const carry = convo.choices && convo.choices.find((c) => c.id === 'carry');
        if (!carry || !carry.enabled) continue;
        ST.dialogue.choose(w, sim, convo, 'carry');
        assert.equal(convo.vars.lastOk, true, 'variant ' + v + ': an offered package is handed over');
        assert.ok(ST.ships.cargoFree(w.player, w) >= 0, 'the hold is not over-full');
        granted += 1;
    }
    assert.ok(granted > 0, 'the carry choice was offered');
});

// Goods pay = 1.1 x qty x base x clamp(price level at the destination, 0.8, 1.3); no remembered price enters.
const goodsBounds = (m) => { const b = m.qty * ST.goods.get(m.cargo).base; return [1.1 * 0.8 * b, 1.1 * 1.3 * b]; };

await check('supply-reward-goods-at-value', () => {
    assert.equal(ST.missionsData.TEMPLATES.cargo_supply.reward.perUnit, 0, 'the goods are not part of the multiplied service fee');
    let seen = 0;
    const w = worldWith('sparrow');
    for (let k = 0; k < 12 && seen < 6; k++) {
        for (const d of SERVICED) {
            ST.missions.board(w, d).filter((m) => m.type === 'cargo_supply').forEach((m) => {
                const [lo, hi] = goodsBounds(m);
                const lvl = ST.economy.priceLevel(w, dockById(m.to), m.cargo);
                assert.ok(lvl && isFinite(lvl.level), 'a price level exists at the destination');
                assert.ok(m.reward >= lo - 10, 'the reward covers the goods at a bounded value: ' + m.reward + ' vs ' + lo);
                assert.ok(m.reward - hi <= 15000, 'the service part stays a fee: ' + (m.reward - hi));
                // buying at the market value leaves a profit below half the goods value plus the fee ceiling
                assert.ok(m.reward - m.qty * ST.goods.get(m.cargo).base <= 0.5 * m.qty * ST.goods.get(m.cargo).base + 15000 + 10,
                    'a supply job is no jackpot: ' + m.cargo + ' x' + m.qty + ' pays ' + m.reward);
                seen++;
            });
        }
        w.day += 5;
    }
    assert.ok(seen > 0, 'saw supply jobs');
});

await check('supply-pay-ignores-remembered-spike', () => {
    const w = worldWith('sparrow');
    const f = findOffer(w, (m) => m.type === 'cargo_supply' && !m.data.chain);
    assert.ok(f, 'a supply offer');
    const before = f.mission.reward;
    const id = f.mission.id;
    // a huge remembered sell price for that good elsewhere must not move the payout
    w.known[G] = w.known[G] || { visited: [], prices: {} };
    const spikeDock = SERVICED.find((d) => d.id !== f.mission.to) || SERVICED[0];
    w.known[G].prices[spikeDock.id] = { day: w.day, buy: {}, sell: { [f.mission.cargo]: ST.goods.get(f.mission.cargo).base * 50 } };
    w.missions.boards = {};
    const again = ST.missions.board(w, f.dock).find((x) => x.id === id);
    assert.ok(again, 'the same offer regenerates');
    assert.equal(again.reward, before, 'a remembered spike does not raise the pay');
});

await check('collateral-lock-and-honest-minrep', () => {
    const T = ST.missionsData.TEMPLATES;
    ['courier', 'cargo_supply', 'passenger'].forEach((t) => assert.equal(T[t].minRep, -15, t + ' stays open to a slightly disliked captain'));
    const w = worldWith('sparrow');
    const f = findOffer(w, (m) => m.type === 'smuggling_run');
    assert.ok(f, 'a smuggling offer');
    const offer = ST.missions.board(w, f.dock).find((x) => x.id === f.mission.id);
    const cover = () => Math.max(0, w.player.credits) + ST.player.loanLimit(w);
    // broke captain: collateral above credits + loan headroom locks the job with the collateral reason
    w.player.credits = 0;
    offer.data.collateral = cover() + 10;
    assert.equal(key(ST.missions.describe(w, offer).lock), 'startrader.mission.lock.collateral');
    const refused = ST.missions.accept(w, f.dock, offer.id);
    assert.equal(refused.ok, false);
    assert.equal(key(refused.reason), 'startrader.mission.lock.collateral');
    // the same job is open when the collateral fits, and for a rich captain
    offer.data.collateral = cover();
    assert.equal(ST.missions.describe(w, offer).lock, null, 'covered collateral does not lock');
    w.player.credits = 500000;
    offer.data.collateral = 118940;
    assert.equal(ST.missions.describe(w, offer).lock, null, 'a rich captain can cover it');
});

await check('collateral-jobs-fit-the-captain', () => {
    const w = ST.world.create({ seed: BASE.seed, scenario: 'smuggler', name: 'S' });
    const gal = ST.world.galaxy(w, w.loc.g);
    const st = ST.ships.stats(w.player.ship);
    const systems = [w.loc.s].concat(ST.routes.neighbors(gal, w.loc.s, st).map((n) => n.to));
    const cover = Math.max(0, w.player.credits) + ST.player.loanLimit(w);
    let smug = 0;
    let open = 0;
    for (const s of systems) {
        for (const d of ST.galaxy.dockables(gal.systems[s])) {
            for (const m of ST.missions.board(w, d.id)) {
                if (m.data && m.data.collateral) assert.ok(m.qty <= 1 || m.data.collateral <= cover, m.type + ' x' + m.qty + ' collateral ' + m.data.collateral + ' exceeds cover ' + cover);
                if (m.type !== 'smuggling_run') continue;
                smug++;
                if (!ST.missions.describe(w, m).lock) open++;
            }
        }
    }
    assert.ok(smug > 0 && open > 0, 'a fresh smuggler has an open smuggling job within one jump: ' + open + ' of ' + smug);
});

await check('supply-chain-step-pays-goods-on-top', () => {
    // relic_hunt step 1 is a cargo_supply step with a fixed service reward; the goods are paid on top of it
    const step = ST.missionsData.CHAINS.relic_hunt.steps[0];
    assert.equal(step.type, 'cargo_supply');
    const w = strongChainWorld();
    let hit = null;
    for (let k = 0; k < 160 && !hit; k++) {
        for (const d of SERVICED) {
            const m = ST.missions.board(w, d).find((x) => x.data.chain && x.data.chain.id === 'relic_hunt' && x.type === 'cargo_supply');
            if (m) { hit = m; break; }
        }
        w.day += 5;
    }
    assert.ok(hit, 'a relic_hunt supply offer exists');
    const [lo, hi] = goodsBounds(hit);
    assert.ok(hit.reward >= round10(step.reward + lo) - 10 && hit.reward <= round10(step.reward + hi) + 10, 'fixed service fee + bounded goods: ' + hit.reward);
    // the other steps deliver given goods or no goods and keep their fixed reward
    ST.missionsData.CHAINS.relic_hunt.steps.slice(1).forEach((s) => assert.notEqual(s.type, 'cargo_supply'));
});

const EN_D = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'assets/startrader/i18n/en/d.json'), 'utf8'));

await check('polish-hunter-flee-roll', () => {
    const open = (v, fast) => {
        const w = variantWorld(v);
        w.player.legal[OWNER] = { fine: 0, bounty: 4000, crimes: 2, last: w.day };
        const hunter = entOf(2, 'hunter', { hull: 'wasp', stats: { speed: 100, boost: 1 } });
        const sim = makeSim(w, hunter);
        sim.ents[0].stats = { speed: fast ? 400 : 20, boost: 1 };
        sim.tick = 300 + v;
        return { w, sim, convo: ST.dialogue.open(w, sim, { from: 2, kind: 'hunter', state: 'open', data: { bounty: 4000, group: [2] } }) };
    };
    const hn = open(2, true);
    assert.equal(hn.convo.node, 'claim');
    const fleeCh = hn.convo.choices.find((c) => c.id === 'flee');
    assert.ok(fleeCh && fleeCh.enabled);
    // persistent: 0.1 lower than the pirate formula
    const pirateP = ST.dialogueVars.pFlee(hn.w, hn.sim, hn.sim.ents[1]);
    assert.ok(Math.abs(hn.convo.vars.pFlee - (pirateP - 0.1)) < 1e-9, 'hunter pFlee = pirate pFlee - 0.1');
    assert.ok(open(2, false).convo.vars.pFlee < hn.convo.vars.pFlee, 'slower ship, lower chance');
    let ok = 0;
    let fail = 0;
    for (let v = 2; v < 400 && (ok < 3 || fail < 1); v++) {
        const r = open(v, true);
        if (r.convo.node !== 'claim') continue;
        ST.dialogue.choose(r.w, r.sim, r.convo, 'flee');
        const rows = ST.dialogue.close(r.w, r.sim, r.convo);
        if (r.convo.node === 'flee_ok') {
            ok += 1;
            assert.ok(rows.some((x) => x.kind === 'stance' && x.stance === 'neutral' && x.calm === true));
            assert.ok(rows.some((x) => x.kind === 'release'));
            assert.ok(!rows.some((x) => x.kind === 'attack'));
        } else {
            fail += 1;
            assert.equal(r.convo.node, 'fled');
            assert.ok(rows.some((x) => x.kind === 'attack' && x.delay === 0));
        }
    }
    assert.ok(ok >= 3 && fail >= 1, 'both roll branches occur: ' + ok + '/' + fail);
    // a hopeless chase still rolls (never a sure fight, never a sure escape)
    const slow = open(2, false).convo.vars.pFlee;
    assert.ok(slow >= 0.05 && slow < 0.5);
    ['startrader.dlg.hunter.flee_ok', 'startrader.dlg.hunter.fled', 'startrader.dlg.log.hunter.flee_ok', 'startrader.dlg.log.hunter.fled'].forEach((k) => assert.ok(EN_D[k], k));
});

await check('polish-police-labels', () => {
    const wanted = policeRun(4, (x) => { x.player.legal[OWNER] = { fine: 200, bounty: 4000, crimes: 2, last: x.day }; });
    const req = policeRun(1, null);
    assert.equal(wanted.convo.node, 'wanted');
    assert.equal(req.convo.node, 'request');
    ['startrader.dlg.police_scan.wanted.c.run', 'startrader.dlg.police_scan.request.c.run', 'startrader.dlg.police_scan.bribe_fail.c.run'].forEach((k) => {
        assert.ok(/refuse the scan/.test(EN_D[k]) && /crime/.test(EN_D[k]) && /open fire/.test(EN_D[k]), k + ': ' + EN_D[k]);
    });
    assert.equal(req.convo.choices.find((c) => c.id === 'run').text.key, 'startrader.dlg.police_scan.request.c.run');
    // surrender labels say the shortfall goes on the debt
    ['startrader.dlg.police_scan.wanted.c.surrender', 'startrader.dlg.hail_police.surrender_offer.c.surrender'].forEach((k) => {
        assert.ok(EN_D[k].includes('{settleCost}') && /shortfall goes on your debt/.test(EN_D[k]), k);
    });
    const sur = wanted.convo.choices.find((c) => c.id === 'surrender');
    assert.equal(sur.text.params.settleCost.cr, 4200, 'the settle cost param is given');
    // running really is a crime and an attack
    ST.dialogue.choose(wanted.w, wanted.sim, wanted.convo, 'run');
    assert.equal(wanted.convo.node, 'ran');
    assert.ok(ST.dialogue.close(wanted.w, wanted.sim, wanted.convo).some((r) => r.kind === 'attack'));
    assert.ok(ST.law.status(wanted.w, OWNER).crimes > 2);
});

await check('polish-roadside-bribe-eligibility', () => {
    const bribeOf = (run) => run.convo.choices.find((c) => c.id === 'bribe');
    // clean and nothing illegal aboard: no bribe
    const none = policeRun(1, (x) => { x.player.cargo = { textiles: { qty: 3, cost: 0, hot: 0 } }; });
    assert.equal(none.convo.node, 'request');
    assert.equal(bribeOf(none).enabled, false);
    assert.equal(bribeOf(none).hint.key, 'startrader.dlg.hint.no_bribe');
    // clean with contraband: allowed, then once per 5-day period and faction
    const dirty = policeRun(2, (x) => { x.player.credits = 90000; x.player.cargo = { dreamdust: { qty: 4, cost: 0, hot: 0 } }; });
    assert.equal(bribeOf(dirty).enabled, true);
    assert.ok(Math.abs(dirty.convo.vars.pBribe - ST.law.bribeChance(ST.law.jurisdiction(dirty.w).government, 'clean', ST.law.jurisdiction(dirty.w).security)) < 1e-9, 'chance = law.bribeChance');
    ST.dialogue.choose(dirty.w, dirty.sim, dirty.convo, 'bribe');
    assert.ok(['bribed', 'bribe_fail'].includes(dirty.convo.node));
    const again = ST.dialogue.open(dirty.w, makeSim(dirty.w, entOf(2, 'police', { faction: OWNER, hull: 'lancer' })), dirty.hail);
    const second = again.choices.find((c) => c.id === 'bribe');
    if (again.node === 'request') {
        assert.equal(second.enabled, false);
        assert.equal(second.hint.key, 'startrader.dlg.hint.once');
    }
    dirty.w.day += 5;
    const later = ST.dialogue.open(dirty.w, makeSim(dirty.w, entOf(2, 'police', { faction: OWNER, hull: 'lancer' })), dirty.hail);
    if (later.node === 'request') assert.equal(later.choices.find((c) => c.id === 'bribe').enabled, true, 'free again in the next period');
    // a failed bribe stays a crime
    let failed = 0;
    for (let v = 0; v < 150 && failed < 1; v++) {
        const r = policeRun(100 + v, (x) => { x.player.credits = 90000; x.player.cargo = { dreamdust: { qty: 4, cost: 0, hot: 0 } }; });
        ST.dialogue.choose(r.w, r.sim, r.convo, 'bribe');
        if (r.convo.node === 'bribe_fail') { failed += 1; assert.equal(ST.law.status(r.w, OWNER).crimes, 1); }
    }
    assert.equal(failed, 1);
    // wanted: office cost and bounty limit
    const wanted = policeRun(4, (x) => { x.player.credits = 90000; x.player.legal[OWNER] = { fine: 0, bounty: 4000, crimes: 2, last: x.day }; });
    assert.equal(wanted.convo.vars.bribeCostWanted, ST.law.bribeCost(wanted.w, OWNER, 0));
    assert.equal(bribeOf(wanted).enabled, true);
    const big = policeRun(5, (x) => { x.player.legal[OWNER] = { fine: 0, bounty: 12000, crimes: 2, last: x.day }; });
    assert.ok(!bribeOf(big), 'no bribe above 10 000');
    assert.ok(EN_D['startrader.dlg.hint.no_bribe']);
});

await check('polish-collateral-frozen-and-text', () => {
    const w = worldWith('sparrow', (x) => { x.player.credits = 500000; });
    const q = findOffer(w, (x) => x.type === 'smuggling_run' || x.type === 'blockade_run');
    assert.ok(q, 'a collateral job is offered');
    const offered = q.mission.data.collateral;
    assert.ok(offered > 0);
    // a price jump between offer and accept does not change it
    const dest = ST.galaxy.dockables(GAL.systems[ST.galaxy.parseId(q.mission.to).s])[0];
    w.known[G] = w.known[G] || { visited: [], prices: {} };
    w.known[G].prices = w.known[G].prices || {};
    w.known[G].prices[dest.id] = { day: w.day, buy: {}, sell: { [q.mission.cargo]: 90000 } };
    const m = accepted(w, q.dock, q.mission);
    assert.equal(m.data.collateral, offered, 'frozen at the offer');
    assert.equal(ST.missions.describe(w, m).collateral, offered);
    assert.ok(/charged if the job fails/.test(EN_D['startrader.mission.ui.collateral']));
    assert.ok(!/cargo is lost|Losing the cargo/.test(EN_D['startrader.mission.smuggling_run.brief'] + EN_D['startrader.mission.blockade_run.brief']));
});

await check('polish-blockade-destinations-never-refuse', () => {
    let seen = 0;
    for (let n = 0; n < 3; n++) {
        const w = worldWith('bastion', (x) => { x.player.credits = 900000; });
        // everybody dislikes the captain a little: hostile standing closes some ports
        MAJORS.forEach((k, i) => ST.player.setRep(w, k, i % 2 ? -70 : 10 + 5 * n));
        MAJORS.forEach((x) => MAJORS.forEach((y) => { if (idx(x) < idx(y)) declareWar(w, x, y); }));
        const docks = SERVICED.filter((d) => d.services.admin);
        for (let k = 0; k < 4; k++) {
            docks.forEach((d) => {
                ST.missions.board(w, d).filter((m) => m.type === 'blockade_run').forEach((m) => {
                    seen += 1;
                    assert.equal(ST.law.canDock(w, dockById(m.to)).ok, true, 'blockade destination ' + m.to + ' accepts the captain');
                });
            });
            w.day += 5;
        }
    }
    assert.ok(seen > 0, 'blockade offers were checked: ' + seen);
});

// ---- feedback round: cantina rumours, end label, collateral, board refresh ----
const STX = loadCore(['screens-cantina', 'screens-comm']);
const EN_G2 = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'assets/startrader/i18n/en/g2.json'), 'utf8'));
const fillText = (txt, params) => txt.replace(/\{(\w+)\}/g,(m, k) => (k in params ? String(params[k] && typeof params[k] === 'object' ? Object.values(params[k])[0] : params[k]) : m));

await check('cantina-rumour-is-a-choice', () => {
    const w = dWorld();
    const dock = dockById(w.loc.dock);
    const credits0 = w.player.credits;
    const convo = ST.dialogue.portTalk(w, dock, 'bartender', 'ask');
    assert.equal(convo.node, 'ask', 'the rumours topic opens the question');
    assert.equal(w.player.credits, credits0, 'opening the conversation charges nothing');
    assert.equal(w.flags['rumour.' + dock.id], undefined, 'no rumour is used up by opening');
    const pick = convo.choices.find((c) => c.id === 'rumour');
    assert.ok(pick && pick.enabled, 'the drink is a choice');
    assert.equal(STX.dialogueVars.drinkCost(dock), convo.vars.drink);
    assert.ok(EN_D['startrader.port.bartender.ask.c.rumour'].includes('{drink}') && EN_D['startrader.port.bartender.greet.c.rumour'].includes('{drink}'));
    assert.equal(EN_D['startrader.port.bartender.ask.c.rumour'], 'Buy a drink for a rumour ({drink})');
    ST.dialogue.choose(w, null, convo, 'rumour');
    assert.equal(credits0 - w.player.credits, convo.vars.drink, 'the choice pays the drink');
    assert.equal(w.flags['rumour.' + dock.id], Math.floor(w.day) + ':1');
    // the daily limit stays: three rumours, then the choice is locked
    let n = 1;
    while (convo.choices.find((c) => c.id === 'more' && c.enabled)) { ST.dialogue.choose(w, null, convo, 'more'); n += 1; assert.ok(n <= 3); }
    const again = ST.dialogue.portTalk(w, dock, 'bartender', 'ask');
    if (n >= 3) assert.equal(again.choices.find((c) => c.id === 'rumour').enabled, false, 'daily limit');
    assert.equal(ST.dialogue.validate().length, 0, 'the tree validates');
    const keys = ST.dialogue.textKeys();
    assert.ok(keys.includes('startrader.port.bartender.ask') && keys.includes('startrader.port.bartender.ask.c.rumour') && keys.includes('startrader.dlg.c.bye_port'));
    keys.filter((k) => k.startsWith('startrader.port.bartender.') || k === 'startrader.dlg.c.bye_port').forEach((k) => assert.ok(k in EN_D, 'text for ' + k));
});

await check('comm-binding-calls-and-truce', () => {
    // hanging up on a patrol, a pirate or a hunter is an answer with consequences, so these calls end with a reply
    ['police_scan', 'pirate_demand', 'hunter'].forEach((id) => {
        // some variants open with a last word and no reply (a fugitive, a hunter without a deal)
        const list = [1, 2, 3, 4, 5, 6, 7, 8].map((v) => openScenario(id, v).convo);
        assert.ok(list.some((c) => c.choices.length), id + ' offers a reply');
        list.forEach((c) => assert.equal(ST.dialogue.binding(c), !c.done && c.choices.some((x) => x.enabled), id));
    });
    ['trader_greet', 'smuggler_offer', 'hail_police'].forEach((id) => assert.equal(ST.dialogue.binding(openScenario(id, 1).convo), false, id));
    assert.equal(ST.dialogue.binding(null), false);
    // a captain with a fine can give in to the patrol that hunts the ship, a peaceful patrol only reminds
    const call = (stance, law) => {
        const w = dWorld((x) => { x.player.legal[OWNER] = law; });
        const sim = makeSim(w, entOf(2, 'police', { faction: OWNER, hull: 'lancer', stance }));
        sim.hail = { from: 2, kind: 'player', state: 'open', data: { reason: 'open', role: 'police', group: [2] } };
        return { w, sim, c: ST.dialogue.open(w, sim, sim.hail) };
    };
    const fined = { fine: 600, bounty: 0, crimes: 1, last: 0 };
    assert.equal(call('neutral', fined).c.node, 'reminder');
    const hunted = call('hostile', fined);
    assert.equal(hunted.c.node, 'surrender_offer');
    const purse = hunted.w.player.credits;
    const over = ST.dialogue.close(hunted.w, hunted.sim, ST.dialogue.choose(hunted.w, hunted.sim, hunted.c, 'surrender'));
    assert.ok(over.some((o) => o.kind === 'leave'), 'the patrol leaves');
    assert.equal(ST.law.status(hunted.w, OWNER).state, 'clean');
    assert.equal(purse - hunted.w.player.credits + hunted.w.player.debt, 600);
    // only the answer "fight" marks the duel that lets the big button attack a patrol
    ['run', 'fight'].forEach((id) => {
        const s = openScenario('police_scan', 6);
        const row = ST.dialogue.close(s.w, s.sim, ST.dialogue.choose(s.w, s.sim, s.convo, id)).find((o) => o.kind === 'attack');
        assert.equal(!!row.duel, id === 'fight', id);
    });
});

await check('comm-end-label-by-kind', () => {
    const C = STX.screens.comm;
    assert.equal(C.endKey({ kind: 'port' }), 'startrader.comm.end_port');
    assert.equal(C.endKey({ kind: 'hail' }), 'startrader.comm.end');
    assert.equal(C.endKey(null), 'startrader.comm.end');
    assert.equal(EN_G2['startrader.comm.end'], 'End transmission');
    assert.equal(EN_G2['startrader.comm.end_port'], 'End conversation');
    assert.equal(EN_D['startrader.dlg.c.bye_port'], 'End conversation');
    const w = dWorld();
    const port = ST.dialogue.portTalk(w, dockById(w.loc.dock), 'bartender', 'greet');
    assert.equal(C.endKey(port), 'startrader.comm.end_port');
    assert.equal(port.choices.find((c) => c.id === 'bye').text.key, 'startrader.dlg.c.bye_port');
});

await check('cantina-collateral-and-abandon-text', () => {
    const w = worldWith('sparrow');
    const f = findOffer(w, (m) => m.data.collateral > 0);
    assert.ok(f, 'an offer with collateral');
    const c = STX.screens.cantina.card(w, f.mission);
    assert.equal(c.view.collateral, f.mission.data.collateral);
    const info = STX.screens.cantina.abandonInfo(w, c);
    assert.equal(info.key, 'startrader.cantina.abandon_body');
    const rep = ST.missions.repOf(f.mission);
    assert.equal(info.params.rep, Math.abs(rep.fail));
    assert.equal(info.params.amount.cr, f.mission.data.collateral);
    const faction = ST.factions.get(w.seed, f.mission.faction);
    assert.equal(info.params.faction, faction.name);
    const said = fillText(EN_G2[info.key], Object.assign({ title: 'X' }, info.params));
    assert.equal(said, 'Abandon X? You forfeit the collateral of ' + f.mission.data.collateral + ' and lose ' + Math.abs(rep.fail) + ' reputation with ' + faction.name + '.');
    const free = findOffer(worldWith('sparrow'), (m) => !(m.data.collateral > 0));
    assert.ok(free, 'an offer without collateral');
    const cf = STX.screens.cantina.card(worldWith('sparrow'), free.mission);
    assert.equal(STX.screens.cantina.abandonInfo(worldWith('sparrow'), cf).key, 'startrader.cantina.abandon_body_free');
    assert.equal(EN_G2['startrader.cantina.abandon_body_free'], 'Abandon {title}? You lose {rep} reputation with {faction}.');
});

await check('board-refresh-days', () => {
    const N = ST.missionsGen.nextRefresh;
    const B = ST.missionsGen.BOARD_DAYS;
    assert.equal(B, 5);
    [[0, 5], [1, 4], [4, 1], [4.2, 1], [5, 5], [7, 3], [9.9, 1], [10, 5]].forEach(([day, want]) => assert.equal(N({ day }), want, 'day ' + day));
    const w = worldWith('sparrow');
    w.day = 12.5;
    const dock = SERVICED.find((d) => d.services.cantina);
    const before = ST.missions.board(w, dock).map((m) => m.id);
    w.day = 14.99;
    assert.deepEqual(ST.missions.board(w, dock).map((m) => m.id), before, 'still the same board on the last day');
    assert.equal(N(w), 1, 'the last day shows 1 d');
    w.day = 15;
    assert.notDeepEqual(ST.missions.board(w, dock).map((m) => m.id), before, 'a new board after the countdown');
    assert.equal(EN_G2['startrader.cantina.refresh'], 'New jobs in {days}');
    assert.equal(STX.screens.cantina.refreshDays({ day: 7 }), 3);
});

// ---- round 2A: careers, rank pay, variants, pod keeps jobs -----------------------------------------

function careerWorld(scenario, hull, mutate) {
    return worldWith(hull || 'sparrow', (x) => { x.player.scenario = scenario; x.player.credits = 1e6; if (mutate) mutate(x); });
}

function median(a) {
    const s = a.slice().sort((x, y) => x - y);
    return s.length ? s[Math.floor(s.length / 2)] : 0;
}

// One generated board set per career (every second serviced dock, six windows, a Marauder): the career checks share it.
const BOARD_SETS = new Map();
function boardSet(scenario) {
    if (!BOARD_SETS.has(scenario)) {
        const w = careerWorld(scenario, 'marauder');
        const docks = SERVICED.filter((d, i) => i % 2 === 0);
        const out = [];
        for (let k = 0; k < 6; k++) {
            for (const d of docks) ST.missions.board(w, d).forEach((m) => out.push({ dockId: d.id, day: w.day, id: m.id, type: m.type, chain: m.data.chain ? m.data.chain.id : null }));
            w.day += 5;
        }
        BOARD_SETS.set(scenario, out);
    }
    return BOARD_SETS.get(scenario);
}

await check('missions-career-weights', () => {
    const share = (scenario, type) => {
        const offers = boardSet(scenario).filter((o) => !o.chain);
        return offers.filter((o) => o.type === type).length / offers.length;
    };
    const W = ST.missionsData.CAREER_WEIGHTS;
    deq(Object.keys(W).sort(), ['hunter', 'pirate', 'smuggler', 'trader']);
    deq(W.trader, {});
    assert.ok(Object.isFrozen(W.smuggler));
    assert.equal(W.smuggler.smuggling_run, 2.0);
    assert.equal(W.hunter.bounty_hunt, 2.0);
    assert.equal(W.pirate.pirate_raid, 2.5);
    const t = share('trader', 'smuggling_run');
    const s = share('smuggler', 'smuggling_run');
    assert.ok(s >= 1.4 * t, 'smuggler smuggling share ' + s + ' vs trader ' + t);
    const th = share('trader', 'bounty_hunt');
    const hh = share('hunter', 'bounty_hunt');
    assert.ok(hh >= 1.4 * th, 'hunter bounty share ' + hh + ' vs trader ' + th);
});

// Drives chain `id` for a captain of `scenario` to its end; returns { world, steps } or null when no offer could be run.
function driveChain(id, scenario, hull) {
    const seen = boardSet(scenario).filter((o) => o.chain === id).slice(0, 4);
    assert.ok(seen.length > 0, 'an offer of chain ' + id);
    for (const t of seen) {
        const w = careerWorld(scenario, hull);
        w.day = t.day;
        const d = dockById(t.dockId);
        const offer = ST.missions.board(w, d).find((x) => x.id === t.id);
        if (!offer || ST.missions.describe(w, offer).lock) continue;
        const credits0 = w.player.credits;
        let m = accepted(w, d, offer);
        const steps = [m];
        let ok = true;
        for (let step = 1; step <= 3 && ok; step++) {
            finish(w, m);
            if (m.state !== 'done') { ok = false; break; }
            if (step < 3) {
                m = w.missions.active.find((x) => x.data.chain && x.data.chain.step === step + 1);
                if (!m) ok = false; else steps.push(m);
            }
        }
        if (!ok) continue;
        assert.ok(w.player.credits - credits0 >= steps.reduce((s, x) => s + x.reward, 0) + ST.missionsData.CHAINS[id].bonus - 1e-9, 'steps and bonus are paid');
        assert.ok(w.news.some((n) => n.kind === 'mission.chain'), 'chain news');
        return { world: w, steps: steps };
    }
    return null;
}

await check('missions-career-chains', () => {
    const CH = ST.missionsData.CHAINS;
    deq(Object.keys(CH).filter((k) => CH[k].career).sort(), ['ransom', 'smuggler_ring', 'trade_contract', 'wanted_posters']);
    const own = { trader: 'trade_contract', smuggler: 'smuggler_ring', hunter: 'wanted_posters', pirate: 'ransom' };
    // a career is offered only its own career chain (and the careerless ones)
    Object.keys(own).forEach((sc) => {
        const ids = new Set(boardSet(sc).filter((o) => o.chain).map((o) => o.chain));
        ids.forEach((id) => assert.ok(!CH[id].career || id === own[sc], sc + ' was offered ' + id));
        assert.ok(ids.has(own[sc]), sc + ' sees its own chain');
    });
    // the pirate chain is owed to a clan and runs to the end
    const r = driveChain('ransom', 'pirate', 'marauder');
    assert.ok(r, 'ransom runs to its end');
    r.steps.forEach((m) => assert.match(m.faction, /^g\d+-c\d+$/, 'ransom faction is a clan key'));
    assert.equal(r.steps[0].type, 'pirate_raid');
    assert.equal(r.steps[1].type, 'passenger');
    assert.ok(ST.galaxy.dock(BASE.seed, r.steps[1].to).clan !== null, 'the hostage goes to a haven');
    assert.equal(r.steps[2].type, 'courier');
    assert.ok(ST.law.canDock(r.world, ST.galaxy.dock(BASE.seed, r.steps[2].to)).ok, 'the last dock accepts the captain');
    assert.equal(r.steps[2].data.envoy, undefined);
    const wp = driveChain('wanted_posters', 'hunter', 'marauder');
    assert.ok(wp, 'wanted_posters runs to its end');
    wp.steps.forEach((m) => assert.equal(m.type, 'bounty_hunt'));
    assert.ok(wp.steps[1].data.foes.length >= 2);
    const sr = driveChain('smuggler_ring', 'smuggler', 'marauder');
    assert.ok(sr, 'smuggler_ring runs to its end');
    assert.equal(sr.steps[0].data.sealed, true);
    sr.steps.forEach((m) => assert.match(m.faction, /^g\d+-c\d+$/));
});

await check('missions-rank-pay', () => {
    const rich = () => worldWith('sparrow', (x) => { x.player.stats.profit = 1.5e5; });
    const poor = () => worldWith('sparrow');
    assert.equal(ST.player.ranks(rich()).trade.index, 4);
    assert.equal(ST.missionsGen.rankMul(rich(), 'courier'), 1.4);
    assert.equal(ST.missionsGen.rankMul(poor(), 'courier'), 1);
    assert.equal(ST.missionsGen.rankMul(rich(), 'smuggling_run'), 1);
    assert.equal(ST.missionsGen.rankMul(rich(), 'pirate_raid'), 1);
    assert.equal(ST.missionsGen.rankMul(rich(), 'bounty_hunt'), 1, 'combat jobs follow the combat rank');
    const fighter = worldWith('sparrow', (x) => { x.player.stats.kills = 16; });
    assert.equal(ST.missionsGen.rankMul(fighter, 'bounty_hunt'), 1.3);
    assert.equal(ST.missionsGen.rankMul(fighter, 'courier'), 1);
    let courier = 0;
    let smuggle = 0;
    const a = poor();
    const b = rich();
    for (let k = 0; k < 4; k++) {
        for (const d of SERVICED.slice(0, 60)) {
            const A = ST.missions.board(a, d);
            const B = ST.missions.board(b, d);
            assert.equal(A.length, B.length);
            A.forEach((m, i) => {
                const n = B[i];
                assert.equal(n.id, m.id);
                if (m.data.chain) return;
                if (m.type === 'courier') { courier++; assert.ok(Math.abs(n.reward - m.reward * 1.4) <= 20, 'courier ' + m.reward + ' -> ' + n.reward); }
                else if (m.type === 'smuggling_run' && n.qty === m.qty) { smuggle++; assert.equal(n.reward, m.reward); }
            });
        }
        a.day += 5;
        b.day += 5;
    }
    assert.ok(courier > 0 && smuggle > 0, 'both kinds seen');
});

await check('missions-pay-smuggling', () => {
    const PAY = ST.missionsGen.PAY;
    assert.equal(PAY.smuggling_run, 2);
    assert.equal(PAY.pirate_raid, undefined);
    assert.equal(PAY.courier, 3);
    const w = careerWorld('smuggler', 'sparrow');
    const per = { courier: [], smuggling_run: [] };
    for (let k = 0; k < 40; k++) {
        for (const d of SERVICED.slice(0, 80)) {
            ST.missions.board(w, d).forEach((m) => {
                if (m.data.chain || m.data.variant || !per[m.type] || !m.to) return;
                const j = ST.missionsGen.tripDays(w, sysOf(m.from), sysOf(m.to)).jumps;
                if (j > 0) per[m.type].push(m.reward / j);
            });
        }
        w.day += 5;
        if (per.courier.length > 60 && per.smuggling_run.length > 60) break;
    }
    assert.ok(per.courier.length > 20 && per.smuggling_run.length > 20, 'samples ' + per.courier.length + '/' + per.smuggling_run.length);
    assert.ok(median(per.smuggling_run) >= median(per.courier), 'smuggling median ' + median(per.smuggling_run) + ' vs courier ' + median(per.courier));
});

await check('missions-variants', () => {
    const V = ST.missionsData.VARIANTS;
    deq(Object.keys(V).sort(), ['blockade_relief', 'convoy_escort', 'faction_contract', 'pilgrims', 'urgent_dispatch']);
    assert.ok(Object.isFrozen(V.pilgrims));
    Object.keys(V).forEach((id) => {
        assert.equal(V[id].variant, id);
        assert.ok(ST.missionsData.TYPES.includes(V[id].type));
    });
    assert.equal(V.faction_contract.needs, 'owner');
    assert.equal(V.faction_contract.minRep, 25);
    assert.equal(V.urgent_dispatch.payMul, 1.5);
    const en = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'assets/startrader/i18n/en/d.json'), 'utf8'));
    Object.keys(V).forEach((id) => ['title', 'brief'].forEach((f) => assert.ok(('startrader.mission.variant.' + id + '.' + f) in en, id + ' ' + f)));
    const w = worldWith('marauder', (x) => { x.player.credits = 1e6; });
    const got = {};
    for (let k = 0; k < 24 && Object.keys(got).length < 4; k++) {
        for (const d of SERVICED) {
            ST.missions.board(w, d).forEach((m) => { if (m.data.variant && m.data.variant !== 'blockade_relief' && !got[m.data.variant]) got[m.data.variant] = { dock: d, m: JSON.parse(JSON.stringify(m)), day: w.day }; });
        }
        w.day += 5;
    }
    deq(Object.keys(got).sort(), Object.keys(V).filter((id) => id !== 'blockade_relief').sort());
    Object.keys(got).forEach((id) => {
        const m = got[id].m;
        assert.equal(m.type, V[id].type);
        assert.equal(m.data.tpl, V[id].type);
        assert.ok(m.reward >= 100 && m.reward <= 250000);
        const view = ST.missions.describe(w, m);
        assert.equal(view.title.key, 'startrader.mission.variant.' + id + '.title');
        const tref = ST.missions.describeTitle(w, m);
        assert.equal(tref.key, 'startrader.mission.variant.' + id + '.title');
        // the rendered title leaves no raw {placeholder}: every placeholder of the English text is a supplied parameter
        const enText = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'assets/startrader/i18n/en/d.json'), 'utf8'))[tref.key];
        for (const ph of enText.matchAll(/\{([a-zA-Z_]+)\}/g)) {
            assert.ok(tref.params && tref.params[ph[1]] !== undefined && tref.params[ph[1]] !== '', id + ' title parameter ' + ph[1]);
        }
        assert.ok(Object.keys(tref.params).length <= 8, 'a saved TextRef keeps at most eight parameters');
        assert.equal(view.brief.key, 'startrader.mission.variant.' + id + '.brief');
        assert.equal(view.objective.key.indexOf('startrader.mission.' + V[id].type + '.objective.'), 0, 'objective of the base type');
        assertJsonSafe(m, id);
    });
    assert.equal(got.pilgrims.m.data.reserve, 3);
    assert.ok(got.pilgrims.m.data.persons >= 3 && got.pilgrims.m.data.persons <= 6);
    assert.ok(got.pilgrims.dock.pop >= 4 && ['theocracy', 'monarchy', 'democracy'].includes(got.pilgrims.dock.government));
    assert.ok(got.urgent_dispatch.dock.tech >= 3);
    assert.ok(got.convoy_escort.dock.tech >= 4);
    assert.ok(got.convoy_escort.m.data.foes.length >= 3, 'a strong pack');
    assert.ok(/^g\d+-f\d+$/.test(got.faction_contract.m.faction), 'faction contracts are owed to a major');
    assert.equal(got.faction_contract.m.giver.role, 'official');
    deq(ST.missions.repOf(got.faction_contract.m), { ok: 4, fail: -6 });
    deq(ST.missions.repOf(got.urgent_dispatch.m), { ok: 3, fail: -6 });
    // a faction contract is locked below reputation 25 and runs like a courier job above it
    const fc = got.faction_contract;
    const low = worldWith('marauder', (x) => { x.player.credits = 1e6; x.day = fc.day; });
    const offLow = ST.missions.board(low, fc.dock).find((x) => x.id === fc.m.id);
    assert.ok(offLow && ST.missions.describe(low, offLow).lock, 'locked by reputation');
    const high = worldWith('marauder', (x) => { x.player.credits = 1e6; x.day = fc.day; x.player.rep[fc.m.faction] = 30; });
    const offHigh = ST.missions.board(high, fc.dock).find((x) => x.id === fc.m.id);
    assert.equal(ST.missions.describe(high, offHigh).lock, null);
    const act = accepted(high, fc.dock, offHigh);
    const rep0 = ST.player.rep(high, act.faction);
    finish(high, act);
    assert.equal(act.state, 'done');
    assert.equal(ST.player.rep(high, act.faction) - rep0, 4);
    // saves: the variant survives a load, a variant that does not fit the type is dropped, old jobs load
    const pil = got.pilgrims.m;
    const wk = worldWith('marauder');
    const keep = JSON.parse(JSON.stringify(pil));
    keep.state = 'active';
    assert.equal(ST.missions.sanitize({ active: [keep] }, wk).active[0].data.variant, 'pilgrims');
    const bad = JSON.parse(JSON.stringify(keep));
    bad.data.variant = 'urgent_dispatch';
    assert.equal(ST.missions.sanitize({ active: [bad] }, wk).active[0].data.variant, undefined);
    bad.data.variant = 'nonsense';
    assert.equal(ST.missions.sanitize({ active: [bad] }, wk).active[0].data.variant, undefined);
    const old = JSON.parse(JSON.stringify(keep));
    delete old.data.variant;
    const o = ST.missions.sanitize({ active: [old] }, wk).active[0];
    assert.equal(o.data.variant, undefined);
    assert.equal(ST.missions.describe(wk, o).title.key, 'startrader.mission.passenger.title');
});

await check('missions-pod-keeps-jobs', () => {
    const mk = () => worldWith('marauder', (x) => { x.player.credits = 1e6; });
    const setup = () => {
        const w = mk();
        const take = (pred) => {
            const f = findOffer(w, pred, { windows: 40 });
            assert.ok(f, 'offer');
            return accepted(w, f.dock, f.mission);
        };
        const pass = take((m) => m.type === 'passenger' && !m.data.chain);
        const resc = take((m) => m.type === 'rescue' && !m.data.chain);
        ev(w, { type: 'board', id: 1, target: 9, ok: true, flags: { mission: resc.id, mrole: 'survivor' } });
        assert.equal(resc.state, 'ready');
        const esc = take((m) => m.type === 'escort' && !m.data.chain);
        const smug = take((m) => m.type === 'smuggling_run' && !m.data.chain);
        return { w, pass, resc, esc, smug };
    };
    ['pod', 'rescued'].forEach((outcome) => {
        const s = setup();
        s.w.player.cargo = {};
        const res = ev(s.w, { type: 'death', outcome });
        assert.equal(s.pass.state, 'active', outcome + ': passengers stay');
        assert.equal(s.resc.state, 'ready', outcome + ': the rescued crew stays');
        assert.equal(s.esc.state, 'failed', 'the escort fails');
        assert.equal(s.smug.state, 'failed', 'the lost cargo fails the job');
        assert.ok(res.changed.includes(s.esc) && res.changed.includes(s.smug) && !res.changed.includes(s.pass));
        assert.deepStrictEqual(s.w.missions.active.map((m) => m.id).sort(), [s.pass.id, s.resc.id].sort());
    });
    {
        // the real world.js death() path: pod outcome, passengers survive, given cargo jobs fail, collateral is charged once
        const s = setup();
        s.w.settings.difficulty = 'normal';
        ST.ships.fit(s.w.player.ship, 'utility', 0, 'escape_pod');
        const charged = [];
        const addCredits = ST.player.addCredits;
        ST.player.addCredits = function (world, amount, reason) { if (reason === 'collateral') charged.push(amount); return addCredits.apply(this, arguments); };
        let out;
        try { out = ST.world.death(s.w, null); } finally { ST.player.addCredits = addCredits; }
        assert.equal(out.outcome, 'pod');
        assert.equal(s.pass.state, 'active', 'death(): passengers survive');
        assert.equal(s.smug.state, 'failed', 'death(): the given cargo job fails');
        assert.equal(s.esc.state, 'failed', 'death(): the escort fails');
        const owed = [s.esc, s.smug].map((m) => -(m.data.collateral || 0)).filter((n) => n !== 0).sort();
        assert.ok(s.smug.data.collateral > 0, 'the smuggling job holds collateral');
        deq(charged.slice().sort(), owed, 'collateral is charged exactly once per failed job');
        assert.equal(s.w.missions.active.filter((m) => m.id === s.smug.id).length, 0);
    }
    ['dead', 'gameover', undefined].forEach((outcome) => {
        const s = setup();
        s.w.player.cargo = {};
        ev(s.w, outcome ? { type: 'death', outcome } : { type: 'death' });
        assert.equal(s.pass.state, 'failed', String(outcome) + ': passengers die');
        assert.equal(s.resc.state, 'failed');
        assert.equal(s.esc.state, 'failed');
    });
    // a smaller hold sheds reserve-holding jobs, latest deadline first
    const w = mk();
    const got = [];
    for (let k = 0; k < 40 && got.length < 2; k++) {
        for (const d of SERVICED) {
            if (got.length >= 2) break;
            const o = ST.missions.board(w, d).find((m) => m.type === 'passenger' && !m.data.chain && !ST.missions.describe(w, m).lock);
            if (o && !got.some((g) => g.m.id === o.id)) got.push({ d, m: o });
        }
        if (got.length < 2) w.day += 5;
    }
    assert.equal(got.length, 2);
    const a = accepted(w, got[0].d, got[0].m);
    const b = accepted(w, got[1].d, got[1].m);
    const stats = ST.ships.stats(w.player.ship);
    w.player.cargo = {};
    w.player.cargo[ST.goods.LIST[0].id] = { qty: stats.cargo - ST.missions.reserved(w) + 1 };
    assert.ok(ST.ships.cargoFree(w.player, w) < 0);
    const order = [a, b].sort((x, y) => y.deadline - x.deadline || (x.id < y.id ? -1 : 1));
    const res = ev(w, { type: 'death', outcome: 'pod' });
    assert.equal(order[0].state, 'failed', 'the latest deadline goes first');
    assert.equal(order[1].state, 'active');
    assert.ok(ST.ships.cargoFree(w.player, w) >= 0);
    assert.ok(res.changed.includes(order[0]));
});

// ---- round 3B: event jobs -------------------------------------------------------------------------

function eventsNear(world, s, kind, ahead) {
    const id = 'g' + G + '-s' + s;
    return ST.events.active(world, id).concat(ST.events.upcoming(world, id, ahead)).filter((e) => e.kind === kind);
}

await check('missions-event-supply', () => {
    const w = worldWith('marauder', (x) => { x.player.credits = 1e6; });
    const f = findOffer(w, (m) => m.type === 'cargo_supply' && m.data.evt && !m.data.chain, { windows: 6, docks: SERVICED.slice(0, 80) });
    assert.ok(f, 'an event supply offer exists');
    const m = f.mission;
    assert.ok(ST.events.KINDS.includes(m.data.evt) && m.data.evt in ST.missionsData.EVENT_GOODS, 'evt ' + m.data.evt);
    assert.equal(ST.goods.get(m.cargo).legal, 'legal', 'a legal good');
    const buys = (world, x) => { const lg = ST.economy.legality(world, x.to, x.cargo); return !!lg && lg.canSell && lg.room === 'front'; };
    assert.ok(buys(w, m), 'the destination buys the good at its front counter');
    // no event job anywhere asks for a good its destination cannot buy
    let seenEvt = 0;
    SERVICED.slice(0, 40).forEach((d) => ST.missions.board(w, d).forEach((x) => {
        if (x.type === 'cargo_supply' && x.data.evt) { seenEvt++; assert.ok(buys(w, x), 'event job ' + x.cargo + ' to ' + x.to + ' is deliverable'); }
    }));
    assert.ok(seenEvt >= 1);
    // the destination system has that event running or due
    const dest = ST.galaxy.parseId(m.to).s;
    assert.ok(eventsNear(w, dest, m.data.evt, 10).length > 0, 'the event is at the destination');
    // the destination is within the event reach of the origin
    const near = [ST.galaxy.parseId(f.dock.id).s].concat(ST.galaxy.systemsNear(GAL, ST.galaxy.parseId(f.dock.id).s, 300));
    assert.ok(near.includes(dest));
    const view = ST.missions.describe(w, m);
    assert.equal(view.brief.key, 'startrader.mission.cargo_supply.event');
    assert.equal(view.brief.params.event.key, 'startrader.event.' + m.data.evt);
    assertJsonSafe(m, 'event supply');
    // deterministic: the same world gives the same board
    const w2 = worldWith('marauder', (x) => { x.player.credits = 1e6; x.day = w.day; });
    deq(ST.missions.board(w2, f.dock).map((x) => x.id), ST.missions.board(w, f.dock).map((x) => x.id));
    // the evt survives a save, an unknown one is dropped, and chain steps never carry it
    const keep = JSON.parse(JSON.stringify(m));
    keep.state = 'active';
    assert.equal(ST.missions.sanitize({ active: [keep] }, w).active[0].data.evt, m.data.evt);
    const bad = JSON.parse(JSON.stringify(keep));
    bad.data.evt = 'nonsense';
    assert.equal(ST.missions.sanitize({ active: [bad] }, w).active[0].data.evt, undefined);
    const wd = worldWith('marauder', (x) => { x.player.credits = 1e6; });
    let chained = 0;
    for (let k = 0; k < 6; k++) {
        SERVICED.slice(0, 80).forEach((d) => ST.missions.board(wd, d).forEach((x) => { if (x.data.chain) { chained++; assert.equal(x.data.evt, undefined); } }));
        wd.day += 5;
    }
    assert.ok(chained > 0, 'chain offers seen');
    // the supply share rises with events: boards of one window carry event jobs and plain ones
    const all = SERVICED.slice(0, 80).flatMap((d) => ST.missions.board(worldWith('marauder'), d)).filter((x) => x.type === 'cargo_supply' && !x.data.chain);
    assert.ok(all.some((x) => x.data.evt) && all.some((x) => !x.data.evt), 'both kinds');
});

await check('missions-blockade-relief', () => {
    const w = worldWith('marauder', (x) => { x.player.credits = 1e6; });
    let hit = null;
    for (let k = 0; k < 30 && !hit; k++) {
        const base = JSON.parse(JSON.stringify(w));
        base.day = w.day + k * 5;
        for (let s = 0; s < GAL.systems.length && !hit; s++) {
            if (!eventsNear(base, s, 'blockade', 3).length) continue;
            for (const s2 of [s].concat(ST.galaxy.systemsNear(GAL, s, 300))) {
                for (const d of ST.galaxy.dockables(GAL.systems[s2])) {
                    if (!d.services.admin) continue;
                    const m = ST.missions.board(base, d).find((x) => x.data.variant === 'blockade_relief');
                    if (m) { hit = { world: base, dock: d, m: m }; break; }
                }
                if (hit) break;
            }
        }
    }
    assert.ok(hit, 'a relief offer exists');
    const m = hit.m;
    assert.equal(m.type, 'blockade_run');
    assert.equal(m.data.evt, 'blockade');
    assert.equal(ST.goods.get(m.cargo).legal, 'legal', 'relief cargo is a legal good');
    const lgR = ST.economy.legality(hit.world, m.to, m.cargo);
    assert.ok(lgR && lgR.canSell && lgR.room === 'front', 'and the blockaded dock buys it at the front counter');
    assert.equal(m.data.vs, undefined, 'no enemy faction: this is not a war job');
    assert.ok(ST.missionsData.POOLS.pirate.includes(m.data.foes[0]) && m.data.foes.length >= 2, 'a pirate picket');
    m.data.foes.forEach((h) => assert.ok(ST.missionsData.POOLS.pirate.includes(h)));
    assert.ok(m.data.ratio <= 1.667 + 1e-9);
    assert.ok(eventsNear(hit.world, ST.galaxy.parseId(m.to).s, 'blockade', 3).length > 0, 'the destination is blockaded');
    assert.equal(ST.law.canDock(hit.world, dockById(m.to)).ok, true);
    assert.equal(ST.missions.describe(hit.world, m).title.key, 'startrader.mission.variant.blockade_relief.title');
    // the picket spawns as pirates of a clan, and the job runs without a faction penalty
    const acc = accepted(hit.world, hit.dock, m);
    const p = ST.galaxy.parseId(m.targetSystem);
    const sim = { g: p.g, s: p.s, tick: 0, playerId: 1, bodies: [], ents: [] };
    const specs = ST.missions.spawnFor(hit.world, sim).filter((s) => s.flags.mission === acc.id);
    assert.equal(specs.length, m.data.foes.length);
    specs.forEach((s) => { assert.equal(s.role, 'pirate'); assert.equal(s.stance, 'hostile'); assert.match(String(s.faction), /^g\d+-c\d+$/); });
    const rep0 = JSON.stringify(hit.world.player.rep);
    finish(hit.world, acc);
    assert.equal(acc.state, 'done');
    assert.ok(Object.keys(hit.world.player.rep).every((k) => !/-f\d+$/.test(k) || (hit.world.player.rep[k] || 0) >= (JSON.parse(rep0)[k] || 0) - 1e-9), 'no faction loses standing');
    assertJsonSafe(acc, 'relief');
    const keep = JSON.parse(JSON.stringify(acc));
    keep.state = 'active';
    assert.equal(ST.missions.sanitize({ active: [keep] }, hit.world).active[0].data.evt, 'blockade');
});

// ---- round 4B: late-game jobs ---------------------------------------------------------------------

await check('missions-freight', () => {
    // small holds never see freight (and their boards are unchanged); big holds do
    const small = worldWith('packhorse', (x) => { x.player.credits = 1e6; });
    SERVICED.slice(0, 60).forEach((d) => ST.missions.board(small, d).forEach((m) => assert.notEqual(m.type, 'freight', 'no freight for a 55 hold')));
    const w = worldWith('argosy', (x) => { x.player.credits = 1e6; });
    const f = findOffer(w, (m) => m.type === 'freight' && !m.chain, { windows: 6, docks: SERVICED.slice(0, 120) });
    assert.ok(f, 'a freight offer for an Argosy');
    const m = f.mission;
    assert.ok(ST.missionsData.TYPES.includes('freight'));
    assert.ok(m.qty >= 40 && m.qty <= 200, 'qty ' + m.qty);
    assert.equal(m.data.given, m.qty);
    assert.equal(ST.goods.get(m.cargo).legal, 'legal');
    const lg = ST.economy.legality(w, m.to, m.cargo);
    assert.ok(lg && lg.canSell && lg.room === 'front', 'the destination buys the good at its front counter');
    const base = ST.goods.get(m.cargo).base;
    assert.ok(m.data.collateral <= round10(0.5 * m.qty * Math.max(base, 1e6)) && m.data.collateral > 0);
    assert.equal(ST.missions.describe(w, m).title.key, 'startrader.mission.freight.title');
    assertJsonSafe(m, 'freight');
    // a hold too small for the load locks the offer
    const tiny = worldWith('argosy', (x) => { x.player.credits = 1e6; x.player.cargo = {}; x.player.cargo[ST.goods.LIST[0].id] = { qty: ST.ships.stats(x.player.ship).cargo - m.qty + 1 }; });
    assert.equal(ST.missions.describe(tiny, m).lock && ST.missions.describe(tiny, m).lock.key, 'startrader.mission.lock.space');
    // accept hands the load over, delivery pays and takes it back
    const credits0 = w.player.credits;
    const acc = accepted(w, f.dock, m);
    assert.equal(w.player.cargo[m.cargo].mission[acc.id], m.qty, 'the load is marked for the job');
    assert.equal(ST.missions.active(w).includes(acc), true);
    // selling the load away fails the job at the next dock
    const sold = JSON.parse(JSON.stringify(w));
    sold.player.cargo = {};
    ST.missions.onEvent(sold, { type: 'docked', dockId: m.from });
    assert.equal(sold.missions.active.length, 0, 'lost freight fails the job');
    finish(w, acc);
    assert.equal(acc.state, 'done');
    assert.ok(!w.player.cargo[m.cargo] || w.player.cargo[m.cargo].qty === 0, 'the freight is gone');
    assert.ok(w.player.credits >= credits0 + m.reward - 1, 'paid');
    // sanitize keeps it
    const keep = JSON.parse(JSON.stringify(acc));
    keep.state = 'active';
    const clean = ST.missions.sanitize({ active: [keep] }, w).active[0];
    assert.ok(clean && clean.type === 'freight' && clean.data.given === m.qty, 'sanitize keeps the freight job');
    assert.equal(ST.missionsGen.PAY.freight, 2.0);
});

await check('missions-strong-ship-combat-jobs', () => {
    const w = worldWith('bastion', (x) => { x.player.credits = 1e6; });
    const P = ST.missionsGen.playerStrength(w);
    const best = Math.max(...ST.missionsData.POOLS.pirate.map((h) => ST.missionsGen.npcStrength(h)));
    assert.ok(P * 0.5 > 3 * best, 'a fully fitted Bastion is out of reach of a plain pirate group');
    const g = ST.missionsGen.group(ST.rng.stream('t', 'strong', 1), 'pirate', P, { min: 1, max: 4, maxRatio: 2, floor: 0.3 });
    assert.ok(g.ratio < 0.5 && g.ok === (g.ratio >= 0.3), 'the floor option decides');
    assert.equal(ST.missionsGen.group(ST.rng.stream('t', 'strong', 1), 'pirate', P, { min: 1, max: 4, maxRatio: 2 }).ok, false, 'default floor stays 0.5');
    const f = findOffer(w, (m) => m.type === 'bounty_hunt' && !m.chain, { windows: 8, docks: SERVICED.slice(0, 120) });
    assert.ok(f, 'a bounty hunt is still offered to a Bastion');
    assert.ok(f.mission.data.ratio >= 0.25 && f.mission.data.ratio < 0.5 && f.mission.data.foes.length >= 2 && f.mission.data.foes.length <= 4, 'ratio ' + f.mission.data.ratio);
    // an ordinary ship keeps the 0.5 floor
    const wm = worldWith('marauder', (x) => { x.player.credits = 1e6; });
    const fm = findOffer(wm, (m) => m.type === 'bounty_hunt' && !m.chain, { windows: 8, docks: SERVICED.slice(0, 120) });
    assert.ok(fm && fm.mission.data.ratio >= 0.5 - 1e-9);
});

summary();
