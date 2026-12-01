// StarTrader WP-D law suite: crimes, status, decay, jurisdiction, marques, bribes, forged papers, docking, contraband and scans.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { loadCore, sampleWorld, check, summary, assertJsonSafe, jsonClone, scanCore, ROOT_DIR, APP_DIR } from './startrader-test-kit.mjs';

const ST = loadCore();
assert.ok(ST.law && ST.missionsData, 'law modules loaded');

const deq = (a, b, m) => assert.deepStrictEqual(jsonClone(a), jsonClone(b), m);
const G = 27;
const round10 = (x) => Math.round(x / 10) * 10;
const fresh = (opts) => sampleWorld(ST, opts);

function* allDocks(world) {
    const gal = ST.galaxy.galaxy(world.seed, G);
    for (const sys of gal.systems) for (const d of ST.galaxy.dockables(sys)) yield d;
}
function findDock(world, pred) {
    for (const d of allDocks(world)) if (pred(d, ST.law.jurisdiction(world, d.systemId))) return d;
    return null;
}
function place(world, dock) {
    const p = ST.galaxy.parseId(dock.id);
    world.loc = { g: p.g, s: p.s, dock: dock.id, pos: null };
}
function majors(world) { return ST.galaxy.galaxy(world.seed, G).factions.map((f) => f.key); }
function idx(key) { return Number(/-f(\d+)$/.exec(key)[1]); }
function declareWar(world, a, b) {
    const st = world.diplo[G];
    st.wars = st.wars.filter((w) => !((w.a === idx(a) && w.b === idx(b)) || (w.a === idx(b) && w.b === idx(a))));
    st.wars.push({ a: idx(a), b: idx(b), since: st.epoch, exhaustion: 0 });
}
function seededRng(label, i) { return ST.rng.stream('law-test', label, i); }
function key(ref) { return ref && ref.key; }
function rate(n, fn) { let hits = 0; for (let i = 0; i < n; i++) if (fn(i)) hits += 1; return hits / n; }
function near(actual, expected, tol, what) { assert.ok(Math.abs(actual - expected) <= tol, what + ': got ' + actual.toFixed(4) + ', want ' + expected.toFixed(4) + ' +-' + tol); }
function setCargo(world, map, hot) {
    world.player.cargo = {};
    Object.keys(map).forEach((id) => { world.player.cargo[id] = { qty: map[id], cost: 0, hot: (hot && hot[id]) || 0 }; });
}

const HULL_OF_SIZE = { 1: 'sparrow', 2: 'mule', 3: 'leviathan', 4: 'bastion' };
deq(Object.keys(HULL_OF_SIZE).map((s) => ST.hulls.get(HULL_OF_SIZE[s]).size), [1, 2, 3, 4]);

await check('law-crime-table', () => {
    deq(Object.keys(ST.law.CRIMES).sort(), ['assault', 'attack_police', 'bribery', 'forgery', 'hot_goods', 'murder', 'piracy', 'scan_refusal', 'smuggling']);
    assert.ok(Object.isFrozen(ST.law.CRIMES));
    const value = 10000;
    for (let sz = 1; sz <= 4; sz++) {
        const expect = {
            smuggling: { fine: Math.max(250, 2 * value), bounty: 0, rep: -Math.min(10, 2 + Math.floor(value / 2500)) },
            scan_refusal: { fine: 600, bounty: 0, rep: -4 },
            bribery: { fine: 1000, bounty: 0, rep: -3 },
            forgery: { fine: 0, bounty: round10(1.5 * value) + 2000, rep: -10 },
            hot_goods: { fine: Math.max(100, round10(0.5 * value)), bounty: 0, rep: -3 },
            assault: { fine: 0, bounty: 800 * sz, rep: -8 },
            piracy: { fine: 0, bounty: 2000 + round10(0.25 * value), rep: -12 },
            murder: { fine: 0, bounty: 4000 * sz, rep: -20 },
            attack_police: { fine: 0, bounty: 3000, rep: -15 }
        };
        Object.keys(expect).forEach((type) => {
            const w = fresh();
            const k = majors(w)[0];
            const rep0 = ST.player.rep(w, k);
            const res = ST.law.crime(w, k, type, { witnessed: true, value, victimHull: HULL_OF_SIZE[sz] });
            assert.equal(res.counted, true, type);
            assert.equal(res.fine, expect[type].fine, type + ' fine sz' + sz);
            assert.equal(res.bounty, expect[type].bounty, type + ' bounty sz' + sz);
            assert.equal(ST.player.rep(w, k) - rep0, expect[type].rep, type + ' rep sz' + sz);
            const st = ST.law.status(w, k);
            assert.equal(st.fine, expect[type].fine);
            assert.equal(st.bounty, expect[type].bounty);
            assert.equal(st.crimes, 1);
            assert.equal(res.factionKey, k);
            assert.ok(ST.law.STATUSES.includes(res.state) && ST.law.STATUSES.includes(res.prev));
            assert.equal(typeof res.text.key, 'string');
        });
    }
    // large smuggling values add a bounty; repeat offenders and mult scale the bounty and fine.
    const w = fresh();
    const k = majors(w)[0];
    const big = ST.law.crime(w, k, 'smuggling', { value: 40000 });
    assert.equal(big.fine, 80000);
    assert.equal(big.bounty, 20000);
    assert.equal(big.state, 'fugitive');
    const again = ST.law.crime(w, k, 'forgery', { value: 1000 });
    assert.equal(again.bounty, Math.round((round10(1500) + 2000) * 1.1));
    const w2 = fresh();
    const half = ST.law.crime(w2, k, 'assault', { witnessed: true, victimHull: 'sparrow', mult: 0.5 });
    assert.equal(half.bounty, 400);
    const w3 = fresh();
    const unknown = ST.law.crime(w3, k, 'jaywalking', {});
    assert.equal(unknown.counted, false);
});

await check('law-witness-gate', () => {
    const w = fresh();
    const k = majors(w)[0];
    const before = JSON.stringify(w.player.legal) + JSON.stringify(w.player.rep);
    const logLen = w.log.length;
    const none = ST.law.crime(w, k, 'murder', { victimHull: 'mule', witnessed: false, victimSurvived: false });
    assert.equal(none.counted, false);
    assert.equal(none.fine + none.bounty, 0);
    assert.equal(JSON.stringify(w.player.legal) + JSON.stringify(w.player.rep), before, 'nothing changed');
    assert.equal(w.log.length, logLen);
    for (const type of ['assault', 'piracy', 'murder', 'attack_police']) {
        assert.equal(ST.law.crime(fresh(), k, type, { witnessed: true }).counted, true, type + ' witnessed');
        assert.equal(ST.law.crime(fresh(), k, type, { victimSurvived: true }).counted, true, type + ' survived');
        assert.equal(ST.law.crime(fresh(), k, type, {}).counted, false, type + ' unseen');
    }
    for (const type of ['smuggling', 'scan_refusal', 'bribery', 'forgery', 'hot_goods']) {
        assert.equal(ST.law.crime(fresh(), k, type, { value: 100 }).counted, true, type + ' always counts');
    }
    assert.equal(ST.law.crime(fresh(), 'g27-c0', 'smuggling', {}).counted, false, 'clans have no law');
});

await check('law-status-shape', () => {
    const w = fresh();
    const k = majors(w)[0];
    const zero = { state: 'clean', fine: 0, bounty: 0, crimes: 0 };
    deq(ST.law.status(w, k), zero);
    deq(ST.law.status(w, 'g27-c0'), zero);
    deq(ST.law.status(w, null), zero);
    deq(ST.law.status(w, 'nonsense'), zero);
    deq(ST.law.status(w, undefined), zero);
    ST.law.crime(w, k, 'smuggling', { value: 500 });
    const s = ST.law.status(w, k);
    deq(Object.keys(s).sort(), ['bounty', 'crimes', 'fine', 'state']);
    assert.equal('level' in s, false);
    const r = ST.law.record(w, k);
    deq(Object.keys(r).sort(), ['bounty', 'crimes', 'fine', 'last']);
    deq(ST.law.record(w, 'g27-c0'), { fine: 0, bounty: 0, crimes: 0, last: 0 });
    r.fine = 99999;
    assert.notEqual(ST.law.record(w, k).fine, 99999, 'record is a copy');
});

await check('law-status-thresholds', () => {
    const w = fresh();
    const k = majors(w)[0];
    const cases = [[0, 0, 'clean'], [100, 0, 'offender'], [0, 1, 'wanted'], [100, 14999, 'wanted'], [0, 15000, 'fugitive'], [5, 99999, 'fugitive']];
    cases.forEach(([fine, bounty, state]) => {
        w.player.legal[k] = { fine, bounty, crimes: 0, last: w.day };
        assert.equal(ST.law.status(w, k).state, state, fine + '/' + bounty);
    });
    deq(ST.law.STATUSES, ['clean', 'offender', 'wanted', 'fugitive']);
    // crossing into fugitive pushes one news item
    const w2 = fresh();
    const newsBefore = w2.news.length;
    ST.law.crime(w2, k, 'murder', { witnessed: true, victimHull: 'mule' });
    assert.equal(ST.law.status(w2, k).state, 'wanted');
    ST.law.crime(w2, k, 'murder', { witnessed: true, victimHull: 'mule' });
    assert.equal(ST.law.status(w2, k).state, 'fugitive');
    assert.equal(w2.news.filter((n) => n.kind === 'law.fugitive').length, 1);
    assert.equal(w2.news.length, newsBefore + 1);
    ST.law.crime(w2, k, 'murder', { witnessed: true, victimHull: 'mule' });
    assert.equal(w2.news.filter((n) => n.kind === 'law.fugitive').length, 1, 'no second news while still a fugitive');
    assert.ok(w2.log.some((l) => l.text.key === 'startrader.law.log.crime'));
});

await check('law-decay-every-ten-days', () => {
    const w = fresh();
    const k = majors(w)[0];
    w.player.legal[k] = { fine: 0, bounty: 5000, crimes: 2, last: w.day };
    const step = (days) => { w.day += days; ST.law.decay(w, days); };
    const day = (n) => { const target = w.day0 + n; step(target - w.day); return w.player.legal[k].bounty; };
    w.day0 = w.day;
    assert.equal(day(9), 5000, 'nothing before day ten');
    assert.equal(day(10), 4900, 'one step after ten quiet days');
    assert.equal(day(19), 4900, 'still one step after nineteen');
    assert.equal(day(20), 4802, 'two steps after twenty');
    assert.equal(day(29), 4802);
    assert.equal(day(30), 4706);
});

await check('law-restricted-permit', () => {
    const w = fresh();
    const restricted = ST.goods.LIST.filter((c) => c.legal === 'restricted').map((c) => c.id);
    const cid = restricted[0];
    assert.ok(cid, 'a restricted good exists');
    assert.equal(ST.law.PERMIT_REP, 40);
    const rep = (key, v) => { w.player.rep[key] = v; };
    const room = (d) => ST.economy.market(w, d).goods[cid].room;
    const scanOf = (key, gov) => {
        setCargo(w, { [cid]: 3 });
        return ST.law.scan(w, key, gov, { chance: () => true }, { security: 2 });
    };
    // permitted() needs a major key and a player, and tolerates a world without one
    assert.equal(ST.law.permitted({ seed: w.seed }, majors(w)[0]), false);
    assert.equal(ST.law.permitted(w, null), false);
    assert.equal(ST.law.permitted(w, majors(w)[0]), false);
    // strict governments: below 40 the good is forbidden, from 40 it is a permitted front-counter good
    const strictGov = ['democracy', 'monarchy', 'theocracy', 'military', 'commune'];
    const strictDock = findDock(w, (d, j) => strictGov.includes(j.government) && j.factionKey && d.services.blackMarket);
    assert.ok(strictDock, 'a strict system with a black market exists');
    const sj = ST.law.jurisdiction(w, strictDock.systemId);
    place(w, strictDock);
    rep(sj.factionKey, 39);
    assert.equal(ST.law.forbidden(w, sj.factionKey, sj.government)[cid], 'restricted');
    assert.equal(room(strictDock), 'back', 'rep 39: back room');
    assert.equal(scanOf(sj.factionKey, sj.government).outcome, 'found', 'rep 39: the scan finds it');
    rep(sj.factionKey, 40);
    assert.equal(ST.law.forbidden(w, sj.factionKey, sj.government)[cid], undefined);
    assert.equal(ST.law.contraband(w, sj.factionKey, sj.government)[cid], 'restricted', 'contraband() stays pure');
    assert.equal(room(strictDock), 'front', 'rep 40: front counter');
    assert.equal(scanOf(sj.factionKey, sj.government).outcome, 'clean', 'rep 40: the scan leaves it alone');
    // without a black market the forbidden good is not sold at all
    const noBack = findDock(w, (d, j) => strictGov.includes(j.government) && j.factionKey && !d.services.blackMarket);
    if (noBack) { rep(ST.law.jurisdiction(w, noBack.systemId).factionKey, 0); place(w, noBack); assert.equal(room(noBack), 'none'); }
    // illegal goods ignore the permit
    const illegal = ST.goods.LIST.find((c) => c.legal === 'illegal').id;
    rep(sj.factionKey, 100);
    assert.equal(ST.law.forbidden(w, sj.factionKey, sj.government)[illegal], 'illegal');
    // strict corporate faction behaves the same
    const strictF = ST.galaxy.galaxy(w.seed, G).factions.find((f) => f.ethos.law >= 0.75);
    if (strictF) {
        rep(strictF.key, 39);
        assert.equal(ST.law.forbidden(w, strictF.key, 'corporate')[cid], 'restricted');
        assert.equal(scanOf(strictF.key, 'corporate').outcome, 'found');
        rep(strictF.key, 40);
        assert.equal(ST.law.forbidden(w, strictF.key, 'corporate')[cid], undefined);
        assert.equal(scanOf(strictF.key, 'corporate').outcome, 'clean');
        const cd = findDock(w, (d, j) => j.government === 'corporate' && j.factionKey === strictF.key);
        if (cd) {
            place(w, cd);
            rep(strictF.key, 39);
            assert.notEqual(room(cd), 'front', 'strict corporate system: not at the front counter below 40');
            rep(strictF.key, 40);
            assert.equal(room(cd), 'front');
        }
    }
    // lax corporate systems and lawless ones: front counter, never contraband
    const laxF = ST.galaxy.galaxy(w.seed, G).factions.find((f) => f.ethos.law < 0.75);
    if (laxF) assert.equal(ST.law.forbidden(w, laxF.key, 'corporate')[cid], undefined);
    ['anarchy', 'pirate'].forEach((gov) => {
        deq(ST.law.forbidden(w, majors(w)[0], gov), {}, gov);
        const ld = findDock(w, (d, j) => j.government === gov);
        if (!ld) return;
        const lj = ST.law.jurisdiction(w, ld.systemId);
        if (lj.factionKey) rep(lj.factionKey, -50);
        place(w, ld);
        assert.equal(room(ld), 'front', gov + ' front counter');
        assert.equal(scanOf(lj.factionKey || majors(w)[0], gov).outcome, 'clean');
    });
});

await check('law-decay', () => {
    const w = fresh();
    const k = majors(w)[0];
    const day0 = w.day;
    w.player.legal[k] = { fine: 0, bounty: 5000, crimes: 2, last: day0 };
    const step = (days) => { w.day += days; ST.law.decay(w, days); };
    step(9);
    assert.equal(w.player.legal[k].bounty, 5000, 'ten-day grace');
    step(1);
    assert.equal(w.player.legal[k].bounty, 5000 - 100, '2 % once on day ten');
    w.player.legal[k].bounty = 500;
    step(10);
    assert.equal(w.player.legal[k].bounty, 475, 'minimum 25 per step, one step per ten quiet days');
    // several days at once give the same result as day by day
    const a = fresh();
    const b = fresh();
    a.player.legal[k] = { fine: 0, bounty: 3000, crimes: 1, last: a.day - 20 };
    b.player.legal[k] = { fine: 0, bounty: 3000, crimes: 1, last: b.day - 20 };
    a.day += 5;
    ST.law.decay(a, 5);
    for (let i = 0; i < 5; i++) { b.day += 1; ST.law.decay(b, 1); }
    deq(a.player.legal, b.player.legal);
    // fractional days are carried
    const f = fresh();
    f.player.legal[k] = { fine: 0, bounty: 3000, crimes: 1, last: f.day - 19 };
    f.day += 0.5;
    ST.law.decay(f, 0.5);
    assert.equal(f.player.legal[k].bounty, 3000);
    f.day += 0.5;
    ST.law.decay(f, 0.5);
    assert.ok(f.player.legal[k].bounty < 3000, 'carry adds up to one day');
    // a fine escalates into a bounty after 45 days
    const e = fresh();
    e.player.legal[k] = { fine: 200, bounty: 0, crimes: 1, last: e.day };
    e.day += 44;
    ST.law.decay(e, 44);
    assert.equal(e.player.legal[k].fine, 200);
    e.day += 1;
    ST.law.decay(e, 1);
    assert.equal(e.player.legal[k].fine, 0);
    assert.equal(e.player.legal[k].bounty, round10(300));
    assert.ok(e.log.some((l) => l.text.key === 'startrader.law.log.fine_escalated'));
    // a clean entry is deleted after 30 days
    const c = fresh();
    c.player.legal[k] = { fine: 0, bounty: 0, crimes: 4, last: c.day };
    c.day += 29;
    ST.law.decay(c, 29);
    assert.ok(c.player.legal[k]);
    c.day += 1;
    ST.law.decay(c, 1);
    assert.equal(c.player.legal[k], undefined);
    // forgery flags older than 60 days go away
    const g = fresh();
    g.flags['forged.' + k] = 100;
    g.flags['forgedDay.' + k] = g.day;
    g.day += 59;
    ST.law.decay(g, 59);
    assert.equal(g.flags['forged.' + k], 100);
    g.day += 2;
    ST.law.decay(g, 2);
    assert.equal(g.flags['forged.' + k], undefined);
    assert.equal(g.flags['forgedDay.' + k], undefined);
    // at most 365 days are processed per call
    const h = fresh();
    h.player.legal[k] = { fine: 0, bounty: 1e6, crimes: 1, last: h.day };
    h.day += 2000;
    ST.law.decay(h, 2000);
    assert.ok(h.player.legal[k].bounty > 0, 'a huge jump does not wipe the record');
    assert.equal(h.flags.lawDecayCarry, 1635, 'days above the cap stay in the carry');
    ST.law.decay(h, 0);
    assert.equal(h.flags.lawDecayCarry, 1270, 'a second call processes the next 365 days');
});

await check('law-jurisdiction', () => {
    const w = fresh();
    const jur = ST.law.jurisdiction(w);
    assert.ok(jur.factionKey, 'start system is claimed');
    assert.ok(Number.isInteger(jur.security) && jur.security >= 0 && jur.security <= 5);
    assert.equal(typeof jur.government, 'string');
    deq(ST.law.jurisdiction(w, 'g' + w.loc.g + '-s' + w.loc.s), jur);
    // government = highest-pop dockable
    const sys = ST.world.system(w);
    let top = null;
    for (const d of ST.galaxy.dockables(sys)) if (!top || d.pop > top.pop) top = d;
    assert.equal(jur.government, top.government);
    const owner = jur.factionKey;
    const other = majors(w).find((m) => m !== owner);
    const ev = (extra) => Object.assign({ type: 'crime', crime: 'assault', victimId: 5, victimFaction: null, victimRole: 'trader', victimHull: 'mule', value: 0, witnessed: true, victimSurvived: false }, extra);
    // unclaimed victim: owner is charged in full
    let w1 = fresh();
    let res = ST.law.onSimEvent(w1, ev({ victimFaction: null }));
    assert.equal(res.length, 1);
    assert.equal(ST.law.status(w1, owner).bounty, 1600);
    // victim of another major: owner full, victim faction half
    w1 = fresh();
    res = ST.law.onSimEvent(w1, ev({ victimFaction: other }));
    assert.equal(res.length, 2);
    assert.equal(ST.law.status(w1, owner).bounty, 1600);
    assert.equal(ST.law.status(w1, other).bounty, 800);
    // victim of the owner itself: charged once
    w1 = fresh();
    res = ST.law.onSimEvent(w1, ev({ victimFaction: owner }));
    assert.equal(res.length, 1);
    assert.equal(ST.law.status(w1, owner).bounty, 1600);
    // police victims are charged by their own faction only
    w1 = fresh();
    res = ST.law.onSimEvent(w1, ev({ crime: 'attack_police', victimRole: 'police', victimFaction: other }));
    assert.equal(res.length, 1);
    assert.equal(ST.law.status(w1, other).bounty, 3000);
    assert.equal(ST.law.status(w1, owner).bounty, 0);
    // clan victims are never crimes
    w1 = fresh();
    res = ST.law.onSimEvent(w1, ev({ victimFaction: 'g27-c0', crime: 'murder' }));
    assert.equal(res.length, 0);
    deq(ST.law.status(w1, owner), { state: 'clean', fine: 0, bounty: 0, crimes: 0 });
    // witness gating goes through
    w1 = fresh();
    res = ST.law.onSimEvent(w1, ev({ witnessed: false, victimSurvived: false }));
    assert.ok(res.every((r) => r.counted === false));
    assert.equal(ST.law.status(w1, owner).bounty, 0);
    deq(ST.law.onSimEvent(w1, { type: 'hit' }), []);
    deq(ST.law.onSimEvent(w1, null), []);
});

function setupAdminDock(world, factionIdx) {
    const d = findDock(world, (dock, jur) => dock.services.admin && jur.factionKey && (factionIdx === undefined || idx(jur.factionKey) === factionIdx));
    assert.ok(d, 'admin dock found');
    place(world, d);
    return { dock: d, owner: ST.law.jurisdiction(world, d.systemId).factionKey };
}

await check('law-marque', () => {
    const w = fresh();
    const { dock, owner } = setupAdminDock(w);
    const vs = majors(w).find((m) => m !== owner);
    w.player.credits = 100000;
    ST.player.setRep(w, owner, 25);
    // conditions, one at a time
    assert.equal(key(ST.law.marqueQuote(w, dock, vs).reason), 'startrader.law.deny.not_at_war');
    declareWar(w, owner, vs);
    assert.equal(ST.law.marqueQuote(w, dock, vs).ok, true);
    assert.equal(ST.law.marqueQuote(w, dock, vs).price, Math.max(2000, Math.round((5000 - 30 * 25) / 100) * 100));
    ST.player.setRep(w, owner, 19);
    assert.equal(key(ST.law.marqueQuote(w, dock, vs).reason), 'startrader.law.deny.rep');
    ST.player.setRep(w, owner, 25);
    w.player.legal[owner] = { fine: 100, bounty: 0, crimes: 1, last: w.day };
    assert.equal(key(ST.law.marqueQuote(w, dock, vs).reason), 'startrader.law.deny.not_clean');
    delete w.player.legal[owner];
    w.player.credits = 10;
    assert.equal(key(ST.law.marqueQuote(w, dock, vs).reason), 'startrader.law.deny.no_credits');
    w.player.credits = 100000;
    ST.player.setRep(w, owner, 100);
    assert.equal(ST.law.marqueQuote(w, dock, vs).price, 2000, 'price floor');
    ST.player.setRep(w, owner, 25);
    // buying
    const q = ST.law.marqueQuote(w, dock, vs);
    const credits0 = w.player.credits;
    const bought = ST.law.buyMarque(w, dock, vs);
    assert.equal(bought.ok, true);
    assert.equal(credits0 - w.player.credits, q.price);
    deq(w.player.marque[owner], { vs, until: w.day + 60 });
    assert.equal(ST.law.hasMarque(w, owner, vs), true);
    assert.equal(ST.law.hasMarque(w, owner, owner), false);
    // exemption: the owner does not charge, the victim's own faction still does
    const ev = { type: 'crime', crime: 'piracy', victimId: 9, victimFaction: vs, victimRole: 'trader', victimHull: 'mule', value: 0, witnessed: true, victimSurvived: false };
    const res = ST.law.onSimEvent(w, ev);
    assert.equal(ST.law.status(w, owner).bounty, 0, 'owner exempt');
    assert.ok(ST.law.status(w, vs).bounty > 0, 'victim faction still charges');
    assert.equal(res.length, 1);
    // prize claim, rep and deed
    const deeds = [];
    const realDeed = ST.diplomacy.deed;
    ST.diplomacy.deed = function (state, kind, a, b) { deeds.push([kind, a, b]); return 0; };
    try {
        const rep0 = ST.player.rep(w, owner);
        ST.law.onSimEvent(w, { type: 'kill', id: 9, killer: 1, byPlayer: true, role: 'trader', hull: 'mule', faction: vs, name: 'X', size: 2, bounty: 0, flags: {} });
        assert.equal(w.player.claims[owner], ST.law.PRIZE[1]);
        assert.equal(ST.player.rep(w, owner) - rep0, 1);
        deq(deeds, [['marque_kill', owner, vs]]);
        assert.equal(w.player.stats.kills, 1);
    } finally { ST.diplomacy.deed = realDeed; }
    // a counted crime against the issuer revokes the marque
    const w2 = JSON.parse(JSON.stringify(w));
    ST.law.crime(w2, owner, 'smuggling', { value: 100 });
    assert.equal(w2.player.marque[owner], undefined);
    assert.ok(w2.log.some((l) => l.text.key === 'startrader.law.log.marque_revoked'));
    // a ceasefire voids it
    const w3 = JSON.parse(JSON.stringify(w));
    w3.diplo[G].wars = [];
    assert.equal(ST.law.hasMarque(w3, owner, vs), false);
    // expiry
    const w4 = JSON.parse(JSON.stringify(w));
    w4.day += 61;
    ST.law.decay(w4, 61);
    assert.equal(w4.player.marque[owner], undefined);
    assert.ok(w4.log.some((l) => l.text.key === 'startrader.law.log.marque_expired'));
    assert.equal(ST.law.hasMarque(w, owner, 'g27-c0'), false);
});

await check('law-bribe', () => {
    // chance table
    const base = { anarchy: 0.95, pirate: 0.95, corporate: 0.60, monarchy: 0.45, commune: 0.25, democracy: 0.20, theocracy: 0.10, military: 0.05 };
    Object.keys(base).forEach((gov) => {
        for (let sec = 0; sec <= 5; sec++) {
            ['clean', 'offender', 'wanted', 'fugitive'].forEach((state) => {
                const want = Math.min(0.97, Math.max(0.02, base[gov] - 0.08 * Math.max(0, sec - 2) - (state === 'wanted' ? 0.15 : 0) - (state === 'fugitive' ? 0.35 : 0)));
                near(ST.law.bribeChance(gov, state, sec), want, 1e-9, gov + sec + state);
            });
        }
    });
    // port bribes
    const w0 = fresh();
    const { dock, owner } = setupAdminDock(w0);
    const trial = (day, mutate) => {
        const w = fresh();
        place(w, dock);
        w.day = day;
        w.player.credits = 50000;
        w.player.legal[owner] = { fine: 1000, bounty: 0, crimes: 1, last: day };
        if (mutate) mutate(w);
        return w;
    };
    // determinism and one attempt per window
    let success = null;
    let failure = null;
    for (let day = 3300; day < 4300 && !(success && failure); day += 5) {
        const w = trial(day);
        const twin = trial(day);
        const r = ST.law.bribe(w, dock);
        const r2 = ST.law.bribe(twin, dock);
        deq(r, r2, 'same window gives the same result');
        if (r.ok && !success) success = { w, r };
        if (!r.ok && !failure) failure = { w, r, day };
        const again = ST.law.bribe(w, dock);
        assert.equal(again.ok, false);
        assert.equal(key(again.reason), r.ok ? 'startrader.law.deny.not_eligible' : 'startrader.law.deny.once');
    }
    assert.ok(success && failure, 'both outcomes occur over many windows');
    const jur = ST.law.jurisdiction(success.w, dock.systemId);
    near(success.r.chance, ST.law.bribeChance(jur.government, 'offender', jur.security), 1e-9, 'chance reported');
    assert.equal(success.r.cost, Math.max(200, round10(0.6 * 1000)));
    assert.equal(50000 - success.w.player.credits, success.r.cost);
    assert.equal(ST.law.status(success.w, owner).fine, 0);
    // failure takes no money and records bribery
    assert.equal(failure.w.player.credits, 50000);
    const st = ST.law.status(failure.w, owner);
    assert.equal(st.fine, 1000 + 1000);
    assert.equal(st.crimes, 2);
    assert.equal(failure.r.cost, 0);
    // a new window allows a new attempt
    failure.w.day += 5;
    assert.notEqual(key(ST.law.bribe(failure.w, dock).reason), 'startrader.law.deny.once');
    // eligibility
    const clean = trial(3300, (w) => { w.player.legal = {}; });
    assert.equal(key(ST.law.bribe(clean, dock).reason), 'startrader.law.deny.not_eligible');
    const hunted = trial(3300, (w) => { w.player.legal[owner] = { fine: 0, bounty: 12000, crimes: 1, last: w.day }; });
    assert.equal(key(ST.law.bribe(hunted, dock).reason), 'startrader.law.deny.not_eligible');
    const poor = trial(3300, (w) => { w.player.credits = 5; });
    assert.equal(key(ST.law.bribe(poor, dock).reason), 'startrader.law.deny.no_credits');
    const wanted = trial(3300, (w) => { w.player.legal[owner] = { fine: 0, bounty: 8000, crimes: 1, last: w.day }; });
    // a failed attempt reports cost 0; search a window where the roll succeeds and pin its cost
    let wr = null;
    for (let day = 3300; day < 4300 && !(wr && wr.ok); day += 5) {
        wr = ST.law.bribe(trial(day, (w) => { w.player.legal[owner] = { fine: 0, bounty: 8000, crimes: 1, last: w.day }; }), dock);
    }
    assert.ok(wr && wr.ok, 'a wanted bribe succeeds in some window');
    assert.equal(wr.cost, round10(0.4 * 8000));
});

await check('law-forge', () => {
    const w = fresh();
    const shady = findDock(w, (d, jur) => (d.services.blackMarket || d.government === 'anarchy' || d.government === 'pirate') && jur.factionKey);
    const plain = findDock(w, (d) => !d.services.blackMarket && d.government !== 'anarchy' && d.government !== 'pirate');
    assert.ok(shady && plain);
    const owner = ST.law.jurisdiction(w, shady.systemId).factionKey;
    const other = majors(w).find((m) => m !== owner);
    place(w, shady);
    w.player.credits = 50000;
    assert.equal(ST.law.forgeQuote(w, shady, other).available, false, 'clean record needs no papers');
    w.player.legal[other] = { fine: 200, bounty: 3000, crimes: 1, last: w.day };
    const q = ST.law.forgeQuote(w, shady, other);
    deq(q, { available: true, cost: round10(1500 + 200 + 0.7 * 3000), factionKey: other });
    assert.equal(ST.law.forgeQuote(w, shady).factionKey, other, 'forgeKey: the one with the highest bounty');
    deq(ST.law.forgeQuote(w, shady, owner), q, 'the dock owner as key means the default key');
    assert.equal(ST.law.forgeQuote(w, shady, 'g27-c0').available, false, 'clans are not a target');
    const hot2 = majors(w).find((m) => m !== owner && m !== other);
    w.player.legal[hot2] = { fine: 5000, bounty: 100, crimes: 1, last: w.day };
    assert.equal(ST.law.forgeQuote(w, shady).factionKey, other, 'bounty beats fine');
    delete w.player.legal[hot2];
    const res = ST.law.forge(w, shady, other);
    assert.equal(res.ok, true);
    assert.equal(res.cost, q.cost);
    assert.equal(50000 - w.player.credits, q.cost);
    assert.equal(w.flags['forged.' + other], 3000);
    assert.equal(w.flags['forgedDay.' + other], w.day);
    assert.equal(ST.law.status(w, other).state, 'clean');
    assert.ok(w.log.some((l) => l.text.key === 'startrader.law.log.forged'));
    // elsewhere and without money it fails
    const w2 = fresh();
    place(w2, plain);
    w2.player.legal[other] = { fine: 200, bounty: 3000, crimes: 1, last: w2.day };
    assert.equal(ST.law.forgeQuote(w2, plain, other).available, false);
    assert.equal(ST.law.forge(w2, plain, other).ok, false);
    const w3 = fresh();
    place(w3, shady);
    w3.player.legal[other] = { fine: 200, bounty: 3000, crimes: 1, last: w3.day };
    w3.player.credits = 10;
    assert.equal(key(ST.law.forge(w3, shady, other).reason), 'startrader.law.deny.no_credits');
    // detection by a scan: 15 %, restores 1.5 x + 2 000 through the forgery crime
    const n = 4000;
    const hit = rate(n, (i) => ST.law.scan(w, other, 'democracy', seededRng('forged', i), { security: 2 }).outcome === 'forged');
    near(hit, 0.15, 0.03, 'forged detection');
    const found = ST.law.scan(w, other, 'democracy', { chance: () => true }, { security: 2 });
    assert.equal(found.outcome, 'forged');
    assert.equal(found.forged, true);
    const w4 = JSON.parse(JSON.stringify(w));
    const cr = ST.law.crime(w4, other, 'forgery', { value: w4.flags['forged.' + other] });
    assert.equal(cr.bounty, Math.round((round10(1.5 * 3000) + 2000) * 1.1));
});

const isMajorKey = (k) => typeof k === 'string' && /^g\d+-f\d+$/.test(k);
await check('law-candock-wartime', () => {
    const w = fresh();
    const lawful = ['democracy', 'corporate', 'monarchy', 'theocracy', 'military', 'commune'];
    const d = findDock(w, (x, jur) => lawful.includes(x.government) && jur.factionKey);
    assert.ok(d, 'a lawful port');
    const owner = ST.law.jurisdiction(w, d.systemId).factionKey;
    const [foe, other] = majors(w).filter((k) => k !== owner);
    const st = w.diplo[G];
    st.wars = [];
    place(w, d);
    const reasons = (r) => key(r.reason);
    assert.equal(ST.law.canDock(w, d).ok, true, 'peace');
    // an ally of the owner's enemy
    declareWar(w, owner, foe);
    ST.player.setRep(w, foe, 70);
    ST.player.setRep(w, owner, 0);
    assert.equal(reasons(ST.law.canDock(w, d)), 'startrader.law.deny.enemy_friend');
    ST.player.setRep(w, owner, 20);
    assert.equal(ST.law.canDock(w, d).ok, true, 'standing 20 with the owner is enough');
    ST.player.setRep(w, owner, 0);
    ST.player.setRep(w, foe, 59);
    assert.equal(ST.law.canDock(w, d).ok, true, 'standing 59 is not allied');
    ST.player.setRep(w, foe, 70);
    st.wars = [];
    assert.equal(ST.law.canDock(w, d).ok, true, 'no war, no refusal');
    // a letter of marque against the owner
    ST.player.setRep(w, foe, 0);
    declareWar(w, foe, owner);
    w.player.marque[foe] = { vs: owner, until: w.day + 30 };
    assert.equal(reasons(ST.law.canDock(w, d)), 'startrader.law.deny.marque');
    w.player.marque[foe] = { vs: other, until: w.day + 30 };
    assert.equal(ST.law.canDock(w, d).ok, true, 'a marque against someone else does not matter');
    w.player.marque[foe] = { vs: owner, until: w.day + 30 };
    st.wars = [];
    assert.equal(ST.law.canDock(w, d).ok, true, 'a marque without a war is void');
    // pirate havens ignore wars
    const haven = findDock(w, (x, jur) => x.government === 'pirate' && x.clan && isMajorKey(jur.factionKey)) || findDock(w, (x) => x.government === 'pirate' && x.clan);
    assert.ok(haven, 'a pirate haven exists');
    const hOwner = ST.law.jurisdiction(w, haven.systemId).factionKey || majors(w)[0];
    const raider = majors(w).find((k) => k !== hOwner);
    declareWar(w, raider, hOwner);
    w.player.marque[raider] = { vs: hOwner, until: w.day + 30 };
    ST.player.setRep(w, raider, 0);
    ST.player.setRep(w, haven.clan, 0);
    assert.equal(ST.law.canDock(w, haven).ok, true, 'haven unaffected');
});

await check('law-candock-matrix', () => {
    const w = fresh();
    const lawful = ['democracy', 'corporate', 'monarchy', 'theocracy', 'military', 'commune'];
    const dockWith = (pred) => findDock(w, pred);
    const reasons = (r) => key(r.reason);
    // pirate havens: rep with the clan decides
    const haven = dockWith((d) => d.government === 'pirate');
    assert.ok(haven && haven.clan);
    place(w, haven);
    ST.player.setRep(w, haven.clan, -30);
    assert.equal(ST.law.canDock(w, haven).ok, true);
    ST.player.setRep(w, haven.clan, -31);
    assert.equal(reasons(ST.law.canDock(w, haven)), 'startrader.law.deny.clan');
    assert.equal(ST.law.canDock(w, haven.id).ok, false, 'dock ids work too');
    // anarchy
    const anarchy = dockWith((d, jur) => d.government === 'anarchy' && jur.factionKey);
    if (anarchy) {
        const owner = ST.law.jurisdiction(w, anarchy.systemId).factionKey;
        ST.player.setRep(w, owner, -79);
        assert.equal(ST.law.canDock(w, anarchy).ok, true);
        ST.player.setRep(w, owner, -80);
        assert.equal(reasons(ST.law.canDock(w, anarchy)), 'startrader.law.deny.hostile');
    }
    // lawful ports
    const hiSec = dockWith((d, jur) => lawful.includes(d.government) && jur.factionKey && jur.security >= 3);
    const loSec = dockWith((d, jur) => lawful.includes(d.government) && jur.factionKey && jur.security <= 2);
    assert.ok(hiSec && loSec);
    const own = (d) => ST.law.jurisdiction(w, d.systemId).factionKey;
    [hiSec, loSec].forEach((d) => {
        const o = own(d);
        w.player.legal = {};
        w.player.rep = {};
        deq(ST.law.canDock(w, d), { ok: true, reason: null, warn: null });
        w.player.legal[o] = { fine: 100, bounty: 0, crimes: 1, last: w.day };
        let r = ST.law.canDock(w, d);
        assert.equal(r.ok, true);
        assert.equal(key(r.warn), 'startrader.law.warn.fine');
        w.player.legal[o] = { fine: 0, bounty: 15000, crimes: 1, last: w.day };
        r = ST.law.canDock(w, d);
        assert.equal(r.ok, false);
        assert.equal(key(r.reason), 'startrader.law.deny.fugitive');
        w.player.legal[o] = { fine: 0, bounty: 500, crimes: 1, last: w.day };
        r = ST.law.canDock(w, d);
        const sec = ST.law.jurisdiction(w, d.systemId).security;
        if (sec >= 3) { assert.equal(r.ok, false); assert.equal(key(r.reason), 'startrader.law.deny.wanted'); } else { assert.equal(r.ok, true); assert.equal(key(r.warn), 'startrader.law.warn.wanted'); }
        w.player.legal = {};
        ST.player.setRep(w, o, -50);
        r = ST.law.canDock(w, d);
        assert.equal(r.ok, false);
        assert.equal(key(r.reason), 'startrader.law.deny.hostile');
        ST.player.setRep(w, o, -49);
        assert.equal(ST.law.canDock(w, d).ok, true);
    });
    deq(ST.law.canDock(w, 'g27-s0-b99'), { ok: true, reason: null, warn: null }, 'unknown docks do not block');
});

await check('law-contraband', () => {
    const w = fresh();
    const [a, b] = majors(w);
    const by = (t) => ST.goods.LIST.filter((c) => c.legal === t).map((c) => c.id);
    const illegal = by('illegal');
    const restricted = by('restricted');
    // lawless governments
    ['anarchy', 'pirate'].forEach((gov) => {
        deq(ST.law.contraband(w, a, gov), {}, gov);
        deq(ST.law.contraband(w, null, gov), {}, gov + ' null');
    });
    // lawful governments
    ['democracy', 'monarchy', 'military', 'commune'].forEach((gov) => {
        const t = ST.law.contraband(w, null, gov);
        illegal.forEach((id) => assert.equal(t[id], 'illegal', gov + ' ' + id));
        restricted.forEach((id) => assert.equal(t[id], 'restricted', gov + ' ' + id));
        assert.equal(Object.keys(t).length, illegal.length + restricted.length);
    });
    // theocracy adds two illegal goods
    const th = ST.law.contraband(w, null, 'theocracy');
    assert.equal(th.spirits, 'illegal');
    assert.equal(th.ai_cores, 'illegal');
    // corporate: restricted goods only under a strict ethos (-1..1 scale, threshold 0.75)
    const factions = ST.galaxy.galaxy(w.seed, G).factions;
    const strict = factions.find((f) => f.ethos.law >= 0.75);
    const loose = factions.find((f) => f.ethos.law < 0.75);
    if (strict) restricted.forEach((id) => assert.equal(ST.law.contraband(w, strict.key, 'corporate')[id], 'restricted'));
    if (loose) restricted.forEach((id) => assert.notEqual(ST.law.contraband(w, loose.key, 'corporate')[id], 'restricted'));
    assert.ok(strict || loose);
    illegal.forEach((id) => assert.equal(ST.law.contraband(w, null, 'corporate')[id], 'illegal'));
    // embargo: two legal goods per enemy, never under lawless governments
    declareWar(w, a, b);
    const enemies = ST.diplomacy.enemiesOf(w.diplo[G], idx(a));
    assert.ok(enemies.includes(idx(b)));
    const fb = ST.factions.get(w.seed, b);
    const capDock = ST.galaxy.dock(w.seed, fb.capitalDock);
    const ranked = ST.goods.LIST.map((c, i) => ({ id: c.id, w: c.prod[capDock.economy] || 0, i, legal: c.legal })).filter((c) => c.legal === 'legal').sort((x, y) => y.w - x.w || x.i - y.i);
    const table = ST.law.contraband(w, a, 'democracy');
    enemies.forEach((e) => {
        if (e !== idx(b)) return;
        assert.equal(table[ranked[0].id], 'embargo');
        assert.equal(table[ranked[1].id], 'embargo');
    });
    const embargoed = Object.keys(table).filter((id) => table[id] === 'embargo');
    assert.ok(embargoed.length >= 2 && embargoed.length <= enemies.length * 2, 'at most two goods per enemy');
    deq(ST.law.contraband(w, a, 'anarchy'), {});
    assert.equal(Object.values(ST.law.contraband(w, null, 'democracy')).includes('embargo'), false);
    // an existing listing is not replaced
    const tTheo = ST.law.contraband(w, a, 'theocracy');
    assert.equal(tTheo.spirits, 'illegal');
});

function drifterWorld() {
    const w = fresh();
    w.player.ship = ST.ships.create('drifter', { fit: 'default' });
    return w;
}

await check('law-scan-montecarlo', () => {
    const n = 4000;
    const w = fresh();
    const k = majors(w)[0];
    // visible contraband is found with p 0.95
    setCargo(w, { dreamdust: 5 });
    near(rate(n, (i) => ST.law.scan(w, k, 'democracy', seededRng('vis', i), { security: 2 }).outcome === 'found'), 0.95, 0.03, 'visible contraband');
    // hot units are found with p 0.5 (a legal commodity, hot units only)
    setCargo(w, { water: 5 }, { water: 5 });
    const hotRes = rate(n, (i) => Object.keys(ST.law.scan(w, k, 'democracy', seededRng('hot', i), { security: 2 }).hot).length > 0);
    near(hotRes, 0.5, 0.03, 'hot units');
    const one = ST.law.scan(w, k, 'democracy', { chance: () => true }, { security: 2 });
    deq(one.hot, { water: 5 });
    assert.equal(one.fine, 0);
    assert.equal(one.outcome, 'clean');
    // a hidden stash is found with p = clamp(0.10 + 0.06 sec + ..., 0.05, 0.60), then the 0.95 roll applies
    const d = drifterWorld();
    setCargo(d, { dreamdust: 4 });
    [[0, 0.10], [2, 0.22], [5, 0.40]].forEach(([sec, pH]) => {
        near(rate(n, (i) => ST.law.scan(d, k, 'democracy', seededRng('hid' + sec, i), { security: sec }).outcome === 'found'), pH * 0.95, 0.03, 'hidden stash sec ' + sec);
    });
    d.player.legal[k] = { fine: 0, bounty: 100, crimes: 3, last: d.day };
    near(rate(n, (i) => ST.law.scan(d, k, 'democracy', seededRng('hidw', i), { security: 5 }).outcome === 'found'), 0.6 * 0.95, 0.03, 'wanted repeat offender cap');
    // result fields
    setCargo(w, { dreamdust: 5, water: 3 });
    const r = ST.law.scan(w, k, 'democracy', { chance: () => true }, { security: 2 });
    assert.equal(r.outcome, 'found');
    deq(r.found, { dreamdust: 5 });
    assert.equal(r.value, 5 * ST.goods.get('dreamdust').base);
    assert.equal(r.fine, Math.max(250, 2 * r.value));
    assert.equal(r.bigBounty, r.value >= 20000 ? round10(0.5 * r.value) : 0);
    setCargo(w, { dreamdust: 100 });
    w.player.ship = ST.ships.create('argosy', { fit: 'default' });
    const big = ST.law.scan(w, k, 'democracy', { chance: () => true }, { security: 2 });
    assert.ok(big.value >= 20000);
    assert.equal(big.bigBounty, round10(0.5 * big.value));
    // clean cargo
    setCargo(w, { water: 4 });
    const clean = ST.law.scan(w, k, 'democracy', seededRng('clean', 1), { security: 2 });
    assert.equal(clean.outcome, 'clean');
    // scan is a query
    const before = JSON.stringify(w);
    ST.law.scan(w, k, 'democracy', seededRng('q', 1), {});
    assert.equal(JSON.stringify(w), before);
    // the scan chance
    w.player.cargo = {};
    w.player.legal = {};
    near(ST.law.scanChance(w, k, 2), 0.15 + 0.16, 1e-9, 'base scan chance');
    w.player.legal[k] = { fine: 10, bounty: 0, crimes: 3, last: w.day };
    near(ST.law.scanChance(w, k, 2), 0.15 + 0.16 + 0.2 + 0.1, 1e-9, 'offender with history');
    w.player.legal[k] = { fine: 0, bounty: 10, crimes: 1, last: w.day };
    assert.equal(ST.law.scanChance(w, k, 0), 1);
    w.player.legal = {};
    setCargo(w, { dreamdust: 1 });
    const jur = ST.law.jurisdiction(w);
    const banned = ST.law.contraband(w, k, jur.government).dreamdust === 'illegal';
    near(ST.law.scanChance(w, k, 4), Math.min(0.9, 0.15 + 0.32 + (banned ? 0.4 : 0)), 1e-9, 'contraband at high security');
    near(ST.law.scanChance(w, k, 2), Math.min(0.9, 0.15 + 0.16 + (banned ? 0.3 : 0)), 1e-9, 'contraband at middling security');
    near(ST.law.scanChance(w, k, 1), 0.15 + 0.08 + (banned ? 0.3 : 0), 1e-9, 'contraband at low security');
    near(ST.law.scanChance(w, k, 0), 0.15, 1e-9, 'no patrol, no single out');
    assert.equal(ST.law.carriesContraband(w, k), banned);
    setCargo(w, {});
    assert.equal(ST.law.carriesContraband(w, k), false);
    setCargo(w, { dreamdust: 1 });
    assert.ok(ST.law.scanChance(w, k, 5) <= 0.9);
});

await check('law-scan-hidden-alloc', () => {
    const d = drifterWorld();
    const k = majors(d)[0];
    assert.equal(ST.ships.stats(d.player.ship).hidden, 6);
    const goods = ['dreamdust', 'stolen_data', 'forbidden_relics'];
    const order = goods.slice().sort((a, b) => ST.goods.get(b).base - ST.goods.get(a).base);
    setCargo(d, { dreamdust: 4, stolen_data: 4, forbidden_relics: 4 });
    // no stash hit (first roll false), every visible roll true
    let calls = 0;
    const rng = { chance() { calls += 1; return calls > 1; } };
    const res = ST.law.scan(d, k, 'democracy', rng, { security: 2 });
    assert.equal(res.hiddenSafe[order[0]], 4, 'highest base first');
    assert.equal(res.hiddenSafe[order[1]], 2);
    assert.equal(res.hiddenSafe[order[2]], undefined);
    assert.equal(res.found[order[1]], 2, 'the rest of the second good stays visible');
    assert.equal(res.found[order[2]], 4);
    assert.equal(res.found[order[0]], undefined);
    // hot units fill what remains of the compartment
    setCargo(d, { dreamdust: 2, water: 6 }, { water: 6 });
    calls = 0;
    const hot = ST.law.scan(d, k, 'democracy', { chance() { calls += 1; return calls > 1; } }, { security: 2 });
    assert.equal(hot.hiddenSafe.dreamdust, 2);
    deq(hot.hot, { water: 2 }, 'two hot units stay visible, four hide');
    // mission-marked units are scanned like any other
    setCargo(d, { dreamdust: 3 });
    d.player.cargo.dreamdust.mission = { 'g27-s1-b1:1:0': 3 };
    d.player.ship = ST.ships.create('sparrow', { fit: 'default' });
    const marked = ST.law.scan(d, k, 'democracy', { chance: () => true }, { security: 2 });
    deq(marked.found, { dreamdust: 3 });
});

await check('law-claims', () => {
    const w = fresh();
    const { dock, owner } = setupAdminDock(w);
    const kill = (bounty, faction) => ({ type: 'kill', id: 4, killer: 1, byPlayer: true, role: 'pirate', hull: 'wasp', faction: faction || null, name: 'X', size: 1, bounty, flags: {} });
    ST.law.onSimEvent(w, kill(700, null));
    assert.equal(w.player.claims[owner], 700);
    assert.equal(w.player.stats.bounties, 1);
    assert.equal(w.player.stats.kills, 1);
    assert.ok(w.log.some((l) => l.text.key === 'startrader.law.log.bounty_earned'));
    const clanRep0 = ST.player.rep(w, 'g27-c0');
    ST.law.onSimEvent(w, kill(0, 'g27-c0'));
    assert.equal(w.player.stats.kills, 2);
    assert.equal(ST.player.rep(w, 'g27-c0'), clanRep0 - 3, 'clan victims cost 3 x size');
    assert.equal(w.player.stats.bounties, 1);
    const notByPlayer = Object.assign(kill(500, null), { byPlayer: false });
    ST.law.onSimEvent(w, notByPlayer);
    assert.equal(w.player.stats.kills, 2, 'only player kills count');
    // unclaimed space files under any
    const realKey = ST.diplomacy.ownerKey;
    ST.diplomacy.ownerKey = () => null;
    try { ST.law.onSimEvent(w, kill(300, null)); } finally { ST.diplomacy.ownerKey = realKey; }
    assert.equal(w.player.claims.any, 300);
    assert.equal(ST.law.addBountyClaim(w, 'any', 50), 350);
    assert.equal(ST.law.addBountyClaim(w, 'nonsense', 50), 0);
    // payout needs a clean standing
    const w2 = JSON.parse(JSON.stringify(w));
    w2.player.legal[owner] = { fine: 0, bounty: 500, crimes: 1, last: w2.day };
    const denied = ST.law.claimBounties(w2, dock);
    assert.equal(denied.ok, false);
    assert.equal(w2.player.claims[owner], 700, 'claims stay');
    assert.equal(ST.law.payableClaims(w2, dock), 0, 'payableClaims: wanted, nothing payable');
    const credits0 = w.player.credits;
    const payable = ST.law.payableClaims(w, dock);
    const paid = ST.law.claimBounties(w, dock);
    assert.equal(payable, paid.paid, 'payableClaims says what claimBounties pays');
    assert.equal(paid.ok, true);
    assert.equal(paid.count, 2);
    const claimBonus = ST.law.bountyBonus(w);
    assert.equal(paid.bonus, claimBonus);
    assert.equal(w.player.credits - credits0, 1050 + round10(1050 * claimBonus / 100), 'rank bonus on top of the claims (L8)');
    assert.equal(paid.paid, w.player.credits - credits0);
    deq(w.player.claims, {});
    assert.equal(ST.law.claimBounties(w, dock).ok, false, 'nothing left');
    // large payouts make news; other offices only pay their own claims
    ST.law.addBountyClaim(w, owner, 12000);
    ST.law.claimBounties(w, dock);
    assert.ok(w.news.some((n) => n.kind === 'law.bounty_paid'));
    const other = majors(w).find((m) => m !== owner);
    ST.law.addBountyClaim(w, other, 900);
    assert.equal(ST.law.payableClaims(w, dock), 0, 'a foreign office claim is not payable here');
    assert.equal(ST.law.claimBounties(w, dock).ok, false);
    assert.equal(w.player.claims[other], 900);
    // npc bounties
    assert.equal(ST.law.npcBounty(seededRng('b', 1), 'trader', 'mule'), 0);
    for (let sz = 1; sz <= 4; sz++) {
        const lo = [500, 1400, 3500, 8000][sz - 1];
        for (let i = 0; i < 50; i++) {
            const b = ST.law.npcBounty(seededRng('b' + sz, i), 'pirate', HULL_OF_SIZE[sz]);
            assert.ok(b >= lo * 0.8 - 25 && b <= lo * 1.5 + 25 && b % 50 === 0, 'size ' + sz + ': ' + b);
        }
    }
    let drawn = 0;
    ST.law.npcBounty({ range() { drawn += 1; return 1; } }, 'police', 'lancer');
    assert.equal(drawn, 0, 'non-pirates draw nothing');
});

await check('law-settle-debt', () => {
    const w = fresh();
    const k = majors(w)[0];
    w.player.legal[k] = { fine: 1000, bounty: 2000, crimes: 2, last: w.day };
    w.player.credits = 500;
    setCargo(w, { dreamdust: 5, textiles: 4 }, { textiles: 2 });
    w.player.cargo.dreamdust.mission = { 'g27-s1-b1:9:0': 2 };
    const poor = JSON.parse(JSON.stringify(w));
    const failed = ST.law.settle(poor, k, {});
    assert.equal(failed.ok, false);
    assert.equal(poor.player.credits, 500);
    deq(ST.law.status(poor, k), ST.law.status(w, k));
    const failed2 = ST.law.settle(poor, k, { allowDebt: false });
    assert.equal(failed2.ok, false);
    const debt0 = w.player.debt;
    const res = ST.law.settle(w, k, { allowDebt: true });
    assert.equal(res.ok, true);
    assert.equal(res.paid, 3000);
    assert.equal(w.player.credits, 0);
    assert.equal(res.debt, 2500);
    assert.equal(w.player.debt - debt0, 2500);
    deq(ST.law.status(w, k), { state: 'clean', fine: 0, bounty: 0, crimes: 2 });
    assert.equal(w.player.cargo.dreamdust, undefined, 'marked contraband units are confiscated too');
    assert.equal(res.confiscated.dreamdust, 5);
    assert.equal(w.player.cargo.textiles.qty, 2, 'hot units go, clean units stay');
    assert.equal(res.confiscated.textiles, 2);
    assert.ok(w.log.some((l) => l.text.key === 'startrader.law.log.surrendered'));
    // with money and without confiscation
    const rich = fresh();
    rich.player.legal[k] = { fine: 500, bounty: 0, crimes: 1, last: rich.day };
    rich.player.credits = 5000;
    setCargo(rich, { dreamdust: 3 });
    const mult = ST.law.settle(rich, k, { mult: 1.5, confiscate: false });
    assert.equal(mult.ok, true);
    assert.equal(mult.paid, round10(1.5 * 500));
    assert.equal(mult.debt, 0);
    assert.equal(rich.player.cargo.dreamdust.qty, 3);
    // paying a fine (admin office) needs a docked office; fugitives are refused
    const w3 = fresh();
    const { dock, owner } = setupAdminDock(w3);
    w3.player.credits = 100000;
    w3.player.legal[owner] = { fine: 400, bounty: 1000, crimes: 2, last: w3.day };
    const paid = ST.law.payFine(w3, owner);
    assert.equal(paid.ok, true);
    assert.equal(paid.paid, 400 + round10(1.25 * 1000));
    deq(ST.law.status(w3, owner), { state: 'clean', fine: 0, bounty: 0, crimes: 2 });
    assert.equal(key(ST.law.payFine(w3, owner).reason), 'startrader.law.deny.nothing');
    w3.player.legal[owner] = { fine: 0, bounty: 20000, crimes: 2, last: w3.day };
    assert.equal(key(ST.law.payFine(w3, owner).reason), 'startrader.law.deny.fugitive_pay');
    w3.player.legal[owner] = { fine: 100, bounty: 0, crimes: 2, last: w3.day };
    w3.player.credits = 50;
    assert.equal(key(ST.law.payFine(w3, owner).reason), 'startrader.law.deny.no_credits');
    assert.equal(w3.player.debt, 0, 'paying never goes into debt');
    const other = majors(w3).find((m) => m !== owner);
    w3.player.legal[other] = { fine: 1000, bounty: 0, crimes: 1, last: w3.day };
    w3.player.credits = 100000;
    const away = ST.law.payFine(w3, other);
    assert.equal(away.paid, round10(1000 * 1.1), 'another office adds 10 %');
    const flying = fresh();
    flying.loc.dock = null;
    assert.equal(ST.law.payFine(flying, k).ok, false);
    const noAdmin = findDock(fresh(), (d) => !d.services.admin);
    const w5 = fresh();
    place(w5, noAdmin);
    w5.player.legal[k] = { fine: 100, bounty: 0, crimes: 1, last: w5.day };
    assert.equal(key(ST.law.payFine(w5, k).reason), 'startrader.law.deny.no_admin');
    void dock;
});

await check('law-deed-adapter', () => {
    const w = fresh();
    const [a, b] = majors(w);
    const calls = [];
    const real = ST.diplomacy.deed;
    ST.diplomacy.deed = function (state, kind, x, y) { calls.push([state.g, kind, x, y]); return 0; };
    try {
        ST.law.deed(w, 'marque_kill', a, b);
        ST.law.deed(w, 'unknown_kind', a, b);
        ST.law.deed(w, 'envoy_done', 'g27-c0', b);
        ST.law.deed(w, 'envoy_done', null, b);
        ST.law.deed(w, 'privateer_done', 'g99-f0', b);
    } finally { ST.diplomacy.deed = real; }
    deq(calls, [[27, 'marque_kill', a, b]], 'the dead rescue deed is no longer a deed');
    ST.law.deed(w, 'rescue', a, null);
    deq(calls, [[27, 'marque_kill', a, b]]);
    const st = ST.world.diplo(w, 27);
    const snap = JSON.stringify(st);
    assert.equal(ST.diplomacy.deed(st, 'rescue', a, b), 0);
    assert.equal(JSON.stringify(st), snap, 'rescue is not a diplomacy deed kind');
    assert.doesNotThrow(() => ST.law.deed(w, 'envoy_done', a, b));
});

await check('law-json', () => {
    const w = fresh();
    const { dock, owner } = setupAdminDock(w);
    const other = majors(w).find((m) => m !== owner);
    w.player.credits = 90000;
    const ops = [
        () => ST.law.crime(w, owner, 'smuggling', { value: 4000 }),
        () => ST.law.crime(w, other, 'assault', { witnessed: true, victimHull: 'mule', mult: 0.5 }),
        () => ST.law.onSimEvent(w, { type: 'kill', byPlayer: true, faction: other, size: 2, bounty: 900, flags: {} }),
        () => ST.law.onSimEvent(w, { type: 'crime', crime: 'murder', victimFaction: other, victimRole: 'trader', victimHull: 'mule', value: 0, witnessed: true }),
        () => ST.law.bribe(w, dock),
        () => ST.law.forge(w, dock),
        () => { w.day += 12; ST.law.decay(w, 12); },
        () => ST.law.payFine(w, owner),
        () => ST.law.claimBounties(w, dock),
        () => { declareWar(w, owner, other); ST.player.setRep(w, owner, 40); w.player.legal = {}; ST.law.buyMarque(w, dock, other); },
        () => ST.law.settle(w, other, { allowDebt: true }),
        () => { w.day += 80; ST.law.decay(w, 80); }
    ];
    ops.forEach((op, i) => {
        const result = op();
        assertJsonSafe(w, 'world after op ' + i);
        if (result !== undefined) assertJsonSafe(result, 'result of op ' + i);
    });
    assertJsonSafe(ST.law.scan(w, owner, 'democracy', seededRng('j', 1), {}));
    assertJsonSafe(ST.law.canDock(w, dock));
});

await check('law-heat-notoriety', () => {
    const w = fresh();
    const k = majors(w)[0];
    const bountyOf = () => Object.values(w.player.legal).reduce((a, e) => a + (e.bounty || 0), 0);
    assert.equal(ST.player.heat(w), 0);
    const heatAfter = (type, extra) => {
        const before = ST.player.heat(w);
        const res = ST.law.crime(w, k, type, Object.assign({ witnessed: true, value: 100 }, extra || {}));
        assert.equal(res.counted, true, type + ' counted');
        return ST.player.heat(w) - before;
    };
    assert.equal(heatAfter('piracy'), 4);
    assert.equal(heatAfter('murder'), 3);
    assert.equal(heatAfter('attack_police'), 3);
    assert.equal(heatAfter('assault'), 1);
    assert.equal(heatAfter('smuggling'), 0, 'a quiet crime adds no heat');
    ST.law.crime(w, k, 'piracy', { witnessed: false, value: 100 });
    assert.equal(ST.player.heat(w), 11, 'an unwitnessed crime is not counted');
    // the half-charge of a victim faction does not add heat twice
    const home = findDock(w, (d, jur) => !!jur.factionKey);
    place(w, home);
    const homeKey = ST.law.jurisdiction(w).factionKey;
    const other = majors(w).find((m) => m !== homeKey);
    const before = ST.player.heat(w);
    const evs = ST.law.onSimEvent(w, { type: 'crime', crime: 'assault', victimFaction: other, witnessed: true, victimSurvived: true });
    assert.equal(evs.filter((r) => r.counted).length, 2, 'primary charge plus the half charge of the victim faction');
    assert.equal(ST.player.heat(w) - before, 1, 'exactly one assault of heat, the half charge adds none');
    // fades 1 per 10 days
    w.player.heat = 11;
    w.flags.lawDecayCarry = 0;
    w.day = 1010;
    ST.law.decay(w, 10);
    assert.equal(w.player.heat, 10, '10 days: -1');
    w.day = 1015;
    ST.law.decay(w, 5);
    assert.equal(w.player.heat, 10, '5 days with no multiple of ten: unchanged');
    w.day = 1020;
    ST.law.decay(w, 5);
    assert.equal(w.player.heat, 9, 'the day 1020 tick');
    w.day = 1120;
    ST.law.decay(w, 100);
    assert.equal(w.player.heat, 0, '100 days remove at most 10 and floor at 0');
    // notoriety = heat + bounty / 1000
    w.player.legal = {};
    w.player.heat = 30;
    assert.equal(ST.player.notoriety(w), 30);
    w.player.legal[k] = { fine: 0, bounty: 7500, crimes: 1, last: w.day };
    assert.equal(ST.player.notoriety(w), 37);
    assert.equal(ST.player.ranks(w).notoriety, 37);
    w.player.heat = 100;
    assert.equal(ST.player.notoriety(w), 100, 'capped');
    void bountyOf;
    // a legacy save without heat starts at 4 per piracy, at most 30
    const old = fresh();
    delete old.player.heat;
    old.player.stats.piracy = 6;
    assert.equal(ST.player.notoriety(old), 24);
    assert.equal(old.player.heat, 24);
    delete old.player.heat;
    old.player.stats.piracy = 40;
    assert.equal(ST.player.notoriety(old), 30, 'a veteran pirate loads at 30, not infamous');
});

await check('law-scan-chance-notoriety-embargo', () => {
    const w = fresh();
    const k = majors(w)[0];
    w.player.cargo = {};
    w.player.legal = {};
    w.player.heat = 0;
    const base = ST.law.scanChance(w, k, 2);
    w.player.heat = 50;
    near(ST.law.scanChance(w, k, 2), base + 50 / 250, 1e-9, 'n = 50 adds 0.2');
    w.player.heat = 100;
    near(ST.law.scanChance(w, k, 2), base + 0.4, 1e-9, 'n = 100 adds 0.4');
    w.player.heat = 100;
    assert.ok(ST.law.scanChance(w, k, 5) <= 0.9, 'still capped at 0.9');
    w.player.legal[k] = { fine: 0, bounty: 10, crimes: 1, last: w.day };
    assert.equal(ST.law.scanChance(w, k, 2), 1, 'wanted is always scanned');
    // an embargoed good counts like an illegal one
    w.player.legal = {};
    w.player.heat = 0;
    let found = null;
    for (const d of allDocks(w)) {
        const jur = ST.law.jurisdiction(w, d.systemId);
        if (!jur.factionKey) continue;
        const table = ST.law.contraband(w, jur.factionKey, jur.government);
        const cid = Object.keys(table).find((c) => table[c] === 'embargo');
        if (cid) { found = { d, jur, cid }; break; }
    }
    assert.ok(found, 'some dock has an embargoed good');
    place(w, found.d);
    setCargo(w, { [found.cid]: 3 });
    assert.equal(ST.law.carriesContraband(w, found.jur.factionKey), true, 'embargo counts as contraband');
    near(ST.law.scanChance(w, found.jur.factionKey, 2), 0.15 + 0.16 + 0.3, 1e-9, 'embargo bonus at security 2');
    setCargo(w, {});
    assert.equal(ST.law.carriesContraband(w, found.jur.factionKey), false);
});

await check('law-polish-war-refusal-params', () => {
    const w = fresh();
    const lawful = ['democracy', 'corporate', 'monarchy', 'theocracy', 'military', 'commune'];
    const d = findDock(w, (x, jur) => lawful.includes(x.government) && jur.factionKey);
    const owner = ST.law.jurisdiction(w, d.systemId).factionKey;
    const [foe] = majors(w).filter((k) => k !== owner);
    w.diplo[G].wars = [];
    place(w, d);
    declareWar(w, owner, foe);
    ST.player.setRep(w, foe, 70);
    ST.player.setRep(w, owner, 0);
    const friend = ST.law.canDock(w, d).reason;
    assert.equal(friend.key, 'startrader.law.deny.enemy_friend');
    assert.ok(friend.params.enemy, 'the enemy is named');
    ST.player.setRep(w, foe, 0);
    declareWar(w, foe, owner);
    w.player.marque[foe] = { vs: owner, until: w.day + 30 };
    const marque = ST.law.canDock(w, d).reason;
    assert.equal(marque.key, 'startrader.law.deny.marque');
    assert.equal(marque.params.days, 30, 'days until the marque ends');
    w.day += 12;
    w.player.marque[foe].until = w.day + 7.2;
    assert.equal(ST.law.canDock(w, d).reason.params.days, 8, 'rounded up');
    const en = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'assets/startrader/i18n/en/d.json'), 'utf8'));
    assert.ok(en['startrader.law.deny.marque'].includes('{days}'));
    assert.ok(en['startrader.law.deny.enemy_friend'].includes('{enemy}') && en['startrader.law.deny.enemy_friend'].includes('20') && en['startrader.law.deny.enemy_friend'].includes('60'));
});

await check('law-polish-roadside-bribe-rules', () => {
    const w = fresh();
    const [a, b] = majors(w);
    // clean: only with contraband
    assert.equal(ST.law.roadsideBribe(w, a, 0).eligible, false);
    assert.equal(ST.law.roadsideBribe(w, a, 0).reason, 'not_eligible');
    const clean = ST.law.roadsideBribe(w, a, 1000);
    assert.equal(clean.eligible, true);
    assert.equal(clean.cost, Math.max(250, round10(0.4 * 1000)));
    // offender
    w.player.legal[a] = { fine: 2000, bounty: 0, crimes: 1, last: w.day };
    assert.equal(ST.law.roadsideBribe(w, a, 0).eligible, true);
    assert.equal(ST.law.roadsideBribe(w, a, 0).cost, Math.max(200, round10(0.6 * 2000)), 'the office cost');
    assert.equal(ST.law.roadsideBribe(w, a, 5000).cost, round10(0.4 * (5000 + 2000)));
    // wanted: office bounty limit and cost
    w.player.legal[a] = { fine: 0, bounty: 4000, crimes: 1, last: w.day };
    assert.equal(ST.law.roadsideBribe(w, a, 0).cost, round10(0.4 * 4000));
    assert.equal(ST.law.bribeCost(w, a, 0), round10(0.4 * 4000));
    w.player.legal[a] = { fine: 0, bounty: 12000, crimes: 1, last: w.day };
    assert.equal(ST.law.roadsideBribe(w, a, 9000).eligible, false, 'above 10 000 no bribe');
    w.player.legal[a] = { fine: 0, bounty: 30000, crimes: 1, last: w.day };
    assert.equal(ST.law.roadsideBribe(w, a, 9000).eligible, false, 'fugitives never');
    // once per faction and 5-day period
    assert.equal(ST.law.roadsideBribe(w, b, 500).ok, true);
    ST.law.markRoadsideBribe(w, b);
    const used = ST.law.roadsideBribe(w, b, 500);
    assert.equal(used.ok, false);
    assert.equal(used.reason, 'once');
    assert.equal(ST.law.roadsideBribe(w, a, 0).free, true, 'other factions are unaffected');
    w.day = (Math.floor(w.day / 5) + 1) * 5;
    assert.equal(ST.law.roadsideBribe(w, b, 500).ok, true, 'the next period');
    // the chance is the law's
    assert.ok(ST.law.bribeChance('democracy', 'clean', 2) > 0);
});

await check('law-polish-bounty-bonus', () => {
    assert.equal(ST.law.bountyBonus(fresh()), 5 * ST.player.ranks(fresh()).combat.index);
    const expect = [0, 5, 10, 15, 20, 25, 30, 35, 40, 45];
    [0, 3, 8, 16, 32, 64, 128, 256, 512, 1024, 5000].forEach((kills) => {
        const w = fresh();
        w.player.stats.kills = kills;
        const idx = ST.player.ranks(w).combat.index;
        assert.equal(ST.law.bountyBonus(w), expect[idx], 'kills ' + kills);
        assert.ok(ST.law.bountyBonus(w) <= 45);
    });
    // payout carries it
    const w = fresh();
    const { dock, owner } = setupAdminDock(w);
    w.player.stats.kills = 64;
    ST.law.addBountyClaim(w, owner, 1000);
    const c0 = w.player.credits;
    const res = ST.law.claimBounties(w, dock);
    assert.equal(res.bonus, 25);
    assert.equal(res.paid, 1250);
    assert.equal(w.player.credits - c0, 1250);
    assert.ok(w.log.some((l) => l.text.key === 'startrader.law.log.claims_paid_bonus'));
    const w2 = fresh();
    const s2 = setupAdminDock(w2);
    w2.player.stats.kills = 0;
    ST.law.addBountyClaim(w2, s2.owner, 1000);
    assert.equal(ST.law.claimBounties(w2, s2.dock).paid, 1000, 'rank 0 pays plain');
});

await check('law-keys-in-en', () => {
    const d = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'assets/startrader/i18n/en/d.json'), 'utf8'));
    const src = fs.readFileSync(path.join(ROOT_DIR, APP_DIR, 'law.js'), 'utf8');
    const literal = new Set();
    for (const m of src.matchAll(/'(startrader\.law\.[a-z_.]+)'/g)) if (!m[1].endsWith('.')) literal.add(m[1]);
    for (const m of src.matchAll(/'((?:deny|warn|result)\.[a-z_]+)'/g)) literal.add('startrader.law.' + m[1]);
    for (const m of src.matchAll(/text\('startrader\.law\.' \+ ([a-z]+)\)/g)) void m;
    ['smuggling', 'scan_refusal', 'bribery', 'forgery', 'hot_goods', 'assault', 'piracy', 'murder', 'attack_police'].forEach((t) => literal.add('startrader.law.crime.' + t));
    ST.law.STATUSES.forEach((s) => { literal.add('startrader.law.status.' + s); literal.add('startrader.law.status_desc.' + s); });
    ['deny.clan', 'deny.hostile', 'deny.fugitive', 'deny.wanted', 'warn.wanted', 'warn.fine', 'deny.fugitive_pay', 'deny.no_credits', 'deny.not_docked',
        'deny.no_admin', 'deny.no_office', 'deny.nothing', 'deny.not_eligible', 'deny.once', 'deny.unavailable', 'deny.not_at_war', 'deny.rep', 'deny.not_clean',
        'deny.claim_wanted', 'result.bribe_ok', 'result.bribe_fail', 'result.forged'].forEach((s) => literal.add('startrader.law.' + s));
    const missing = [...literal].filter((k) => !(k in d));
    deq(missing, [], 'law keys missing from d.json');
    deq(scanCore('law'), [], 'law.js follows the core ground rules');
    assert.ok(scanCore('missions-data').length === 0);
});

await check('law-diplo-push-clamped', () => {
    const w = fresh();
    const raw = () => JSON.parse(JSON.stringify(w));
    const m = w.diplo[G].relations.length;
    // an old save without push loads without one
    const old = raw();
    delete old.diplo[G].push;
    assert.equal(ST.save.clamp(old).diplo[G].push, undefined);
    // good keys survive, values are clamped, bad keys, out-of-range ids and junk are dropped
    const hostile = raw();
    hostile.diplo[G].push = { '0>1': 9, '1>0': 2, ['0>' + m]: 3, '99>0': 1, 'x>1': 2, '0>2': -4, '0>3': 'a', '2>1': 0, '1-2': 3 };
    const got = ST.save.clamp(hostile).diplo[G].push;
    deq(got, { '0>1': 4, '1>0': 2 });
    const none = raw();
    none.diplo[G].push = { '0>0x': 3 };
    assert.equal(ST.save.clamp(none).diplo[G].push, undefined, 'empty after cleaning: omitted');
    const junk = raw();
    junk.diplo[G].push = [1, 2];
    assert.equal(ST.save.clamp(junk).diplo[G].push, undefined);
    // a real push survives the round trip
    ST.diplomacy.deed(w.diplo[G], 'privateer_done', 0, 1);
    deq(ST.save.clamp(raw()).diplo[G].push, { '0>1': 2 });
});

await check('law-prune-salvage-and-tip-flags', () => {
    const w = fresh();
    w.day = 400.5;
    const d = Math.floor(w.day);
    const win = Math.floor(w.day / 5);
    w.flags['salvage.g27-s1'] = win - 1;
    w.flags['salvage.g27-s2'] = win;
    w.flags['tip.g27-s1-b0.grain'] = (d - 11) * 2 + 1;
    w.flags['tip.g27-s2-b0.grain'] = (d - 10) * 2;
    w.flags['tip.g27-s3-b0.ore'] = d * 2 + 1;
    ST.law.decay(w, 1);
    assert.equal(w.flags['salvage.g27-s1'], undefined, 'an old salvage window goes');
    assert.equal(w.flags['salvage.g27-s2'], win, 'the current window stays');
    assert.equal(w.flags['tip.g27-s1-b0.grain'], undefined, 'a tip older than 10 days goes');
    assert.equal(w.flags['tip.g27-s2-b0.grain'], (d - 10) * 2, 'a tip of exactly 10 days stays');
    assert.equal(w.flags['tip.g27-s3-b0.ore'], d * 2 + 1, 'a fresh tip stays');
});

summary();
