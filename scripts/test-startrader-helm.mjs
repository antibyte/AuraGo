// StarTrader checks for all that takes the captain by the hand: aim aid, next-step button, dice, deals, fair fights, framing, picking, recorded sound.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { APP_DIR, CORE, MANIFEST, ROOT_DIR, SEED, check, jsonClone, summary } from './startrader-test-kit.mjs';

const deq = (a, b, m) => assert.deepStrictEqual(jsonClone(a), jsonClone(b), m);
const copy = (v) => JSON.parse(JSON.stringify(v));
const none = () => {};
const forbidden = (what) => () => { throw new Error(what + ' in the game rules'); };
const NoClock = new Proxy(Date, { construct: (D, a) => (a.length ? new D(...a) : forbidden('the clock')()), get: (D, k) => (k === 'now' ? forbidden('the clock') : D[k]) });

// Loads the core and the named modules as plain functions around one window. The vm sandbox of the kit does the same four times slower, and this
// script flies some hundred thousand steps.
function load(extra = [], win = {}, random = forbidden('Math.random')) {
    const math = Object.create(Math, { random: { value: random } });
    CORE.concat(extra).forEach((name) => { new Function('window', 'Math', 'Date', fs.readFileSync(path.join(ROOT_DIR, APP_DIR, name + '.js'), 'utf8'))(win, math, NoClock); });
    return win.StarTrader;
}
const ST = load(['hud-guide', 'flow-logic', 'flow-space-actions', 'flow-space-audio', 'screens-dice', 'music-tracks', 'sfx-recipes', 'sfx']);
// ---- worlds, ships and hands ------------------------------------------------------------------------------------
const HANDS_OFF = Object.freeze({ thrust: 0, turn: 0, fire: false, fire2: false, aimX: 0, aimY: 0, aim: false, boost: false });
const hands = (o) => Object.assign({}, HANDS_OFF, o);
// A new trader career; a second one of the same seed is a copy, because making a world takes a tenth of a second.
const careers = new Map();
function career(seed = SEED, difficulty = 'normal') {
    const key = seed + '|' + difficulty;
    if (!careers.has(key)) careers.set(key, ST.world.create({ seed, scenario: 'trader', name: 'Tester', difficulty }));
    return copy(careers.get(key));
}
const put = (s, x, y, vx = 0) => { Object.assign(s.ents[0], { x, y, vx, vy: 0 }); return s; };
// A flight without any traffic, far away from planets: what happens in it is only what the check puts there.
function flight(w, opts) {
    const s = ST.sim.create(w, opts || {});
    s.ents.splice(1);
    Object.assign(s, { pods: [], signal: null });
    Object.assign(s.traffic, { queue: [], targets: Object.fromEntries(Object.keys(s.traffic.targets).map((role) => [role, 0])) });
    return put(s, 0, s.info.ring - 200);
}
function ship(s, w, o) {
    const at = { kind: 'point', x: s.ents[0].x + o.dx, y: s.ents[0].y + o.dy };
    const spec = Object.assign({ role: 'pirate', tier: 1, hull: 'sparrow', stance: 'hostile', minDist: 0 }, o, { at });
    return Object.assign(ST.sim.spawn(s, w, spec), { stance: spec.stance });
}

// The first career in space; and the first career of a series in which the function finds something.
const space = (w = career()) => { const s = flight(w); return { w, s, p: s.ents[0] }; };
function search(name, find) {
    for (let i = 0; i < 40; i++) { const hit = find(career(name + '-' + i)); if (hit) return hit; }
    throw new Error('no ' + name + ' in forty careers');
}

// Flies on with the same hands (or with what the function says to the last events) until done() or the time is up; returns all events.
function fly(s, w, seconds, inp, done = () => false) {
    const events = [];
    for (let n = Math.round(seconds * 60), fresh = []; n > 0 && !s.end && !done(); n--) {
        ST.sim.step(s, w, typeof inp === 'function' ? inp(fresh) : inp);
        events.push(...(fresh = ST.sim.drain(s)));
    }
    return events;
}
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const offTarget = (p, t) => Math.abs(ST.util.wrapAngle(Math.atan2(t.y - p.y, t.x - p.x) - p.heading));
const life = (e) => e.hp + e.shield;
const shotsOf = (events) => events.filter((e) => e.type === 'fire' && e.id === 1).length;

// ---- the aim aid ------------------------------------------------------------------------------------------------
// A ship 420 units to the right of a captain who looks ahead. The others are held in their places, so that only the captain's side moves.
function range(o = {}) {
    const [{ w, s, p }, held] = [space(), []];
    p.heading = 0;
    const place = (spec) => { const e = Object.assign(ship(s, w, spec), { mounts: [] }); held.push([e, { x: e.x, y: e.y, vx: 0, vy: 0, heading: 0 }]); return e; };
    const foe = place(Object.assign({ dx: 0, dy: 420 }, o));
    ST.sim.setTarget(s, foe.id);
    const hp = () => life(foe);
    const still = (h) => () => { held.forEach(([e, at]) => Object.assign(e, at)); return h; };
    return { w, s, p, foe, place, full: hp(), life: hp, fly: (seconds, h) => fly(s, w, seconds, still(h), () => foe.hp <= 0) };
}

await check('helm-pulse-spends-once-and-rewards-only-a-well-timed-block', () => {
    const { w, s, p, foe, place } = range();
    const neutral = place({ dx: 0, dy: -520, role: 'trader', stance: 'neutral' });
    const weapon = (kind) => Object.keys(ST.equipment.BY_ID).find((id) => ST.equipment.BY_ID[id].weapon?.kind === kind);
    const add = (owner, kind, x, vx) => s.shots.push({ owner, kind, item: weapon(kind), x: p.x + x, y: p.y, age: 0, hp: 1,
        target: kind === 'missile' ? 1 : 0, vx, vy: 0, life: 3, r: 3, dmg: 8, ion: 0, armed: false });
    const energy = p.energy;
    p.shield = 0;
    bridge(w, s).actions.handlers.pulse();
    assert.equal(p.energy, energy - Math.ceil(p.maxEnergy * 0.25));
    assert.equal(ST.simWeapons.pulse(s).reason, 'pulse_wait');
    assert.equal(p.energy, energy - Math.ceil(p.maxEnergy * 0.25));
    add(foe.id, 'bolt', 82, -900);
    add(foe.id, 'missile', 90, -400);
    add(neutral.id, 'bolt', 91, -900);
    add(foe.id, 'bolt', 97, 900);
    add(foe.id, 'mine', 100, -15);
    add(1, 'bolt', 113, -500);
    add(foe.id, 'missile', 31, -900);
    s.shots.at(-1).hp = 0;
    const warning = ST.simWeapons.incoming(s);
    assert.equal(warning.shot, s.shots[0]);
    assert.equal(warning.seconds, 82 / 900);
    ST.simWeapons.shots(s, w, ST.rng.stream('pulse'));
    assert.equal(s.flags.pulse.count, 2);
    assert.equal(ST.simWeapons.incoming(s), null, 'no warning for mines, friendlies or receding shots');
    assert.equal(p.shield, 0.12 * p.maxShield);
    deq(s.shots.map((sh) => sh.owner), [neutral.id, foe.id, foe.id, 1]);
    const events = ST.sim.drain(s).filter((ev) => ev.type === 'pulse');
    deq(events.map((ev) => ev.state), ['start', 'block', 'block']);
    assert.equal(events.filter((ev) => ev.perfect).length, 1);
    s.shots = [];
    s.t = 0.8;
    add(foe.id, 'bolt', 480, -900);
    s.shots[0].y += p.stats.radius + 10;
    assert.equal(ST.simWeapons.incoming(s), null, 'a clean miss');
    s.shots = [];
    add(foe.id, 'bolt', 65, -900);
    ST.simWeapons.shots(s, w, ST.rng.stream('pulse'));
    assert.equal(s.shots.length, 1, 'the field is gone');
    s.t = 7.05;
    p.energy = 0;
    assert.equal(ST.simWeapons.pulse(s).reason, 'no_energy');
    p.energy = energy;
    s.travel = { phase: 'spool' };
    assert.equal(ST.simWeapons.pulse(s).reason, 'busy');
    s.travel = null;
    assert.ok(ST.simWeapons.pulse(s).ok);
    assert.equal(ST.simWeapons.pulseState(s).left, 7, 'a fractional start time must not show eight seconds');
    s.t += 0.5;
    ST.simWeapons.shots(s, w, ST.rng.stream('pulse'));
    assert.equal(s.shots.length, 0);
    assert.equal(p.shield, 0.12 * p.maxShield, 'a late block gives no extra shield');
});

await check('helm-audio-tracks-the-camera-and-plays-near-misses-only-once', () => {
    const { s, p, foe } = range();
    const cues = [], engine = [], stopped = [];
    let ms = 1000;
    const sfx = {
        play: (name, opts) => cues.push({ name, opts }),
        loop: (name) => ({ set: (opts) => engine.push(opts), stop: () => stopped.push(name) })
    };
    const view = { project: (x, y) => ({ x: -x, y, visible: true }) };
    const audio = ST.flowSpaceAudio.create({ ctx: { sfx }, view, now: () => ms, state: 'space' },
        { guard: (fn) => fn(), playerEnt: () => p });
    const bolt = (dy, owner) => ({ owner, x: p.x - 55, y: p.y + dy, vx: 840, vy: 0, life: 0.9, kind: 'bolt', r: 3 });
    s.shots = [bolt(0, foe.id), bolt(200, foe.id), bolt(60, p.id)];
    audio.update(s, false);
    assert.equal(cues.length, 0, 'hits, distant shots and own fire do not whistle');
    s.shots.push(bolt(70, foe.id));
    audio.update(s, false);
    ms += 300;
    audio.update(s, false);
    assert.equal(cues.length, 1);
    assert.equal(cues[0].name, 'flyby');
    assert.ok(cues[0].opts.pan > 0 && cues[0].opts.endPan < 0);
    foe.x = p.x + 450;
    audio.event({ type: 'hit', target: p.id, by: foe.id, shield: true, x: p.x, y: p.y }, p.id, s);
    assert.equal(cues[1].name, 'shield_hit');
    assert.ok(cues[1].opts.pan < 0);
    s.travel = { t: 1, total: 2 };
    audio.update(s, false);
    assert.ok(engine.at(-1).pitch > engine[0].pitch);
    audio.update(s, true);
    deq(stopped, ['engine']);
});

await check('helm-aim-aid-turns-to-the-locked-enemy-and-hits', () => {
    const [on, off] = [range(), range()];
    assert.ok(offTarget(on.p, on.foe) > 1.5, 'the enemy stands to the side');
    on.fly(6, hands({ fire: true, assist: true }));
    assert.ok(on.life() < 0.6 * on.full, 'held attack hurts him: ' + on.life() + ' of ' + on.full);
    off.fly(6, hands({ fire: true }));
    deq([off.life(), off.p.heading], [off.full, 0], 'without the aid the ship keeps its nose where it was and shoots past him');
});

await check('helm-aim-aid-leaves-everybody-else-alone', () => {
    const cases = {
        'a neutral trader': [{ role: 'trader', stance: 'neutral' }, none],
        'a stranded pirate': [{}, (r) => { r.foe.disabled = 60; }],
        'a pirate out of sight': [{ dy: 1700 }, none],
        'a pirate nobody locked': [{}, (r) => ST.sim.setTarget(r.s, 0)]
    };
    Object.keys(cases).forEach((name) => {
        const r = range(cases[name][0]);
        cases[name][1](r);
        deq([shotsOf(r.fly(3, hands({ assist: true }))), r.p.heading, r.life()], [0, 0, r.full], name + ': no shot, no turn, no damage');
    });
});

await check('helm-aim-aid-lets-go-while-the-player-steers', () => {
    const [on, off] = [range(), range()];
    on.fly(0.8, hands({ turn: -0.6, assist: true }));
    off.fly(0.8, hands({ turn: -0.6 }));
    assert.ok(on.p.heading < -0.3 && on.p.heading === off.p.heading, 'the ship turns away from the enemy exactly as it does without the aid');
    const [left, soon, later] = [0, 1, 3].map((seconds) => { on.fly(seconds, hands({ assist: true })); return offTarget(on.p, on.foe); });
    assert.ok(soon > left - 0.35 && later < 0.1, 'the hands rest: for a moment nobody pulls at the helm, then the aid takes over: ' + [left, soon, later]);
});

await check('helm-aim-aid-never-shoots-at-friends-or-the-law', () => {
    // three seconds: after that a frightened trader jumps away, and the line is free again
    const shots = (o, friendAt) => {
        const r = range(o);
        r.p.flags.firstHitBy[r.foe.id] = 0; // the other side has started it
        const friend = friendAt ? r.place({ role: 'trader', stance: 'friendly', dx: 0, dy: friendAt }) : null;
        const n = shotsOf(r.fly(3, hands({ assist: true })));
        return !friend || r.s.ents.includes(friend) ? n : 'the friend has left';
    };
    assert.ok(shots({}) > 3, 'with a free line the aid fires by itself');
    assert.equal(shots({}, 210), 0, 'a friend in front of the enemy: not a single shot');
    assert.equal(shots({}, 560), 0, 'a friend right behind the enemy: not a single shot');
    assert.equal(shots({ role: 'police', hull: 'lancer' }), 0, 'a patrol that has opened fire: shooting at the law stays the decision of the captain');
});

await check('helm-aim-aid-setting-and-repeatability', () => {
    const [w, hard, veteran] = [career(), career(SEED, 'hard'), Object.assign(career(), { flags: {} })];
    const says = (aimAssist, world) => ST.flowLogic.assistOn({ aimAssist }, world);
    deq([w, hard, veteran].map((x) => says('auto', x)), [true, false, false], 'automatic: in new careers, but not on hard and not in an old save');
    deq([says('on', veteran), says('on', hard), says('off', w)], [true, true, false], 'a chosen setting always counts');
    const run = () => { const r = range(); fly(r.s, r.w, 8, hands({ thrust: 0.4, fire: true, assist: true })); return JSON.stringify([r.s, r.w.player]); };
    assert.equal(run(), run(), 'the same hands give the same fight');
});

// ---- the button that says what comes next -----------------------------------------------------------------------
// What the flight screen holds around the real flight actions. said: everything a player would read as a refusal.
function bridge(w, s) {
    const said = [];
    const S = {
        world: w, sim: s, state: 'space', overlays: [], jobs: [], hand: null, holds: 0, bar: null, now: () => 1e6, isPaused: () => false,
        ctx: { settings: {}, texts: { t: (k) => k }, sfx: null }, input: { lend: (fn) => { S.hand = fn; }, holding: () => false },
        openOverlay: (name) => S.overlays.push({ name, screen: {} }) > 0, closeOverlay: () => S.overlays.pop(), track: (job) => S.jobs.push(job)
    };
    const actions = ST.flowSpaceActions.create(S, {
        guard: (fn) => fn(), camera: none, syncInput: none, toggleView: none, hudMsg: (ref, tone) => { if (tone === 'warn') said.push(ref.key); },
        report: (kind, r) => { if (r && r !== true && r.ok !== true) said.push(kind + ' ' + r.reason); }
    });
    // the input of one step, as ST.input makes it while a job of the button holds the helm
    const helm = () => { const out = hands({}); if (S.hand) S.hand(out); return out; };
    return { S, said, actions, press: () => actions.handlers.nextStep(), fly: (seconds, done) => fly(s, w, seconds, helm, done), opened: () => (S.overlays[0] || {}).name };
}
const portOf = (w, s) => s.bodies.find((b) => b.dock && ST.law.canDock(w, b.id).ok);
const goTo = (s, b) => ST.sim.setNav(s, { kind: 'body', id: b.id });
// beside a body, half way between its surface and the edge of its landing zone; and two tonnes of ore floating ahead of the ship
const beside = (s, b, v) => put(s, b.x + (b.r + b.land) / 2, b.y, v);
const crate = (s, dx) => s.pods.push({ id: s.nextId++, x: s.ents[0].x + dx, y: s.ents[0].y, vx: 0, vy: 0, commodity: 'ore', qty: 2, life: 200, hot: false, r: 8 });
// Is the ship in front of this port, with nothing in the way of a landing? And is it there after two minutes at most?
const landing = (w, s, b) => { const info = ST.sim.landInfo(s, w); return !s.travel && !!info && info.bodyId === b.id && info.kind === 'ready'; };
const arrives = (r, w, s, b) => { r.fly(120, () => landing(w, s, b)); return landing(w, s, b); };
const lands = (r, s) => { r.fly(60); return !!s.end && s.end.kind === 'dock'; };
// A course to a system the tank is good for; returns its index.
function courseOf(w) {
    const [g, stats] = [ST.world.galaxy(w), ST.ships.stats(w.player.ship)];
    const to = g.systems.findIndex((x, n) => n !== w.loc.s && ST.routes.check(g, w.loc.s, n, stats, w.player.ship.fuel).ok);
    ST.course.set(w, { g: w.loc.g, path: [w.loc.s, to], toG: null });
    return to;
}
const jumpTo = (w, s) => ST.sim.setNav(s, { kind: 'jump', id: courseOf(w) });
// At the edge of the mining field of a home system.
const atTheField = () => search('field', (w) => { const s = flight(w); return s.field && { w, s: put(s, s.field.x + s.field.r + 300, s.field.y) }; });
// A hostile patrol ahead, and what the captain owes to those who sent it: the fine, and the bounty on his head.
const patrol = (w, s) => ship(s, w, { role: 'police', hull: 'lancer', dx: 700, dy: 0 });
const record = (w, cop, fine, bounty) => { w.player.legal[cop.faction] = { fine, bounty, crimes: 1, last: w.day }; return cop; };

// name: [step id and action, goal of the guide panel, the scene, what must be true after the press and some flying]
const SCENES = {
    'open space, no goal': ['choose:map', 'pick_port', none, (r) => r.opened() === 'map'],
    'a port as goal': ['fly:autopilot', 'to_port', (w, s) => goTo(s, portOf(w, s)), (r, w, s) => arrives(r, w, s, portOf(w, s))],
    'the autopilot flies': ['wait:none', 'step', (w, s) => { goTo(s, portOf(w, s)); ST.sim.setAutopilot(s, true); }, (r, w, s) => s.autopilot],
    'at the port, slow': ['land:dock', 'land', (w, s) => beside(s, portOf(w, s), 0), (r, w, s) => lands(r, s)],
    'at the port, too fast': ['land:dock', 'step', (w, s) => { goTo(s, portOf(w, s)); beside(s, portOf(w, s), 160); }, (r, w, s) => lands(r, s)],
    'a course, too close to a planet': ['fly:autopilot', 'clear', (w, s) => { jumpTo(w, s); const b = portOf(w, s); put(s, b.x + b.land + 200, b.y); },
        (r, w, s) => { r.fly(90, () => ST.sim.canJump(s, w).ok); return ST.sim.canJump(s, w).ok || s.end.kind === 'jump'; }],
    'a course, free to jump': ['jump:jump', 'jump', (w, s) => { jumpTo(w, s); put(s, s.info.ring, 0); }, (r, w, s) => { r.fly(8); return s.end.kind === 'jump' && s.end.toS === s.nav.id; }],
    'a course, the tank is empty': ['fly:autopilot', 'step', (w, s) => { jumpTo(w, s); w.player.ship.fuel = 0.1; }, (r, w, s) => arrives(r, w, s, ST.nextStep.port(w, s, s.ents[0]))],
    'no fuel and no port': ['sos:sos', 'sos', (w, s) => { s.bodies.forEach((b) => { b.dock = false; }); w.player.ship.fuel = 1; }, (r, w, s) => s.hail.data.reason === 'help'],
    'an enemy near': ['fight:fight', 'fight', (w, s) => ship(s, w, { dx: 700, dy: 0 }), (r, w, s) => { const [foe, full] = [s.ents[1], life(s.ents[1])]; r.actions.holdStep(true); r.fly(8); return life(foe) < full; }],
    'an enemy near, crates near': ['fight:fight', 'fight', (w, s) => { ship(s, w, { dx: 700, dy: 0 }); crate(s, 300); }, (r, w, s) => s.target === s.ents[1].id && !s.sweep],
    'the enemy is out of action': ['choose:map', 'pick_port', (w, s) => { ship(s, w, { dx: 700, dy: 0 }).disabled = 60; }, (r) => r.opened() === 'map'],
    'crates near': ['collect:sweep', 'step', (w, s) => crate(s, 700), (r, w, s) => { r.fly(40, () => !s.pods.length); return !s.pods.length && ST.player.cargoQty(w, 'ore') === 2; }],
    'crates near, the hold is full': ['choose:map', 'pick_port', (w, s) => { ST.player.addCargo(w, 'ore', ST.ships.cargoFree(w.player, w), 0); crate(s, 700); }, (r) => r.opened() === 'map'],
    'somebody calls': ['answer:hail', 'step', (w, s) => ST.simHails.request(s, w, ship(s, w, { role: 'trader', stance: 'neutral', dx: 500, dy: 0 }), 'trader', {}),
        (r, w, s) => { r.fly(0.1); return s.hail.state === 'open'; }],
    'a signal waits': ['answer:hail', 'step', (w, s) => { s.signal = { id: ST.signalsData.LIST[0].id, state: 'ready', at: s.t, readyAt: s.t, from: 'jump', legend: null }; },
        (r, w, s) => r.opened() === 'signal' && s.signal.state === 'open'],
    'a patrol hunts the ship': ['truce:truce', 'step', (w, s) => record(w, patrol(w, s), 300, 0), (r, w, s) => s.hail.state === 'open' && s.hail.from === s.ents[1].id && !s.target],
    'the ship is stunned': ['wait:none', 'step', (w, s) => { s.ents[0].disabled = 3; }, (r) => !r.opened()]
};

function press(name, w, s, [want, goal, , works]) {
    const step = ST.nextStep.now(w, s);
    const says = ST.hudGuide.objective(w, s, { land: 'L', jump: 'J', auto: 'P', map: 'M', sos: 'G', pulse: 'Q', next: 'Enter' });
    if (goal === 'fight') assert.equal(says.params.key, 'Q');
    deq([step.id + ':' + step.action, says && says.id], [want, goal], name + ': the button and the guide panel');
    if (says.step) deq([says.step.action, says.step.key], [step.action, step.key], name + ': the panel repeats the label of the button');
    const r = bridge(w, s);
    r.press();
    deq([works(r, w, s), r.said], [true, []], name + ': the press does what the button says, and the game does not refuse it');
}

await check('helm-next-step-in-flight-names-what-the-game-then-does', () => {
    Object.entries(SCENES).forEach(([name, scene]) => { const { w, s } = space(); scene[2](w, s); press(name, w, s, scene); });
    const { w, s } = atTheField();
    press('in a mining field', w, s, ['mine:mine', 'step', none, (r) => { r.fly(30); return !!s.rockTarget && s.field.rocks.some((k) => k.hp < k.maxHp || k.state !== 'whole'); }]);
});

await check('helm-next-step-in-port-leads-on', () => {
    const step = (w) => { const x = ST.nextStep.of(w, null); return x.id + ':' + x.action; };
    const [w, far] = [career(), career()];
    const [dock, to] = [w.loc.dock, courseOf(far)];
    assert.equal(step(w), 'docked:market', 'no course and a good deal in the market');
    assert.ok(ST.deals.take(w, dock, ST.deals.best(w, dock).rows[0]).ok, 'the deal is really there');
    assert.equal(step(far), 'docked:launch', 'a course and enough fuel: off we go');
    far.player.ship.fuel = 0;
    deq([step(far), ST.player.refuel(far, dock).ok, step(far)], ['docked:refuel', true, 'docked:launch'], 'an empty tank first: the port sells fuel, and then the way is free');
    const { s } = space(far);
    assert.ok(ST.sim.requestJump(put(s, s.info.ring, 0), far, to).ok, 'the tank is good for the jump the button promised');
});

await check('helm-next-step-gives-in-to-a-patrol-as-long-as-it-lets-go', () => {
    const offers = (fine, bounty, change = none) => {
        const { w, s } = space();
        const cop = record(w, patrol(w, s), fine, bounty);
        change(s, cop, w);
        const x = ST.nextStep.now(w, s);
        return [x.id, s.ents.find((e) => e.id === x.targetId).role, x.params.cost ? x.params.cost.cr : null];
    };
    const [lock, hit] = [(s, e) => ST.sim.setTarget(s, e.id), (s, e) => { e.flags.firstHitBy[1] = s.t; }];
    deq([offers(300, 0), offers(300, 900)], [['truce', 'police', 300], ['truce', 'police', 1200]], 'an offender or a wanted captain can give in, and reads what it costs');
    deq([offers(300, 0, lock), offers(300, 0, hit)].map((x) => x[0]), ['truce', 'truce'], 'a patrol that is only locked, or was only hit by a stray shot, still lets go');
    const fights = { 'a clean record': [0, 0], 'an outlaw': [0, 1e6],
        'locked and hit': [300, 0, (s, e) => { lock(s, e); hit(s, e); }], 'the captain chose the duel': [300, 0, (s, e) => { e.flags.duel = true; }] };
    Object.keys(fights).forEach((name) => deq(offers(...fights[name]), ['fight', 'police', null], name + ': there is nothing left but the fight'));
    deq(offers(300, 0, (s, e, w) => ship(s, w, { dx: 1200, dy: 0 })), ['fight', 'pirate', null], 'a pirate comes first, even when he is further away');
});

// The port a ship without a course heads for, and the first steps a new captain has done.
const harbour = (w, from) => ST.nextStep.harbour(w, from || null);
const stepsDone = (w) => ST.player.firstSteps(w).filter((x) => x.done).map((x) => x.id);

function routeFlight(jump = false) {
    const w = career();
    const from = w.loc.dock;
    const dest = jump ? ST.world.galaxy(w).systems[ST.world.galaxy(w).lanes.find((ab) => ab.includes(w.loc.s)).find((v) => v !== w.loc.s)].id
        : ST.deals.best(w, from).rows[0].dockId;
    assert.ok(ST.course.plot(w, dest));
    ST.world.launch(w);
    const s = flight(w);
    s.flags.travelLastEnc = 0;
    assert.equal(bridge(w, s).actions.presetNav(s, from), s.nav);
    s.flags.routeFlight = 'depart';
    return { s, w, dest };
}

await check('helm-route-flight-docks-at-the-selected-port-and-jumps-only-with-fuel', () => {
    const { w, s, dest } = routeFlight();
    fly(s, w, 24, HANDS_OFF);
    assert.equal(s.end?.dockId, dest);
    assert.ok(ST.world.land(w, s, dest).ok);
    assert.equal(w.course, null);
    const j = routeFlight(true);
    fly(j.s, j.w, 24, HANDS_OFF);
    assert.equal(j.s.end?.toS, ST.galaxy.parseId(j.dest).s);
    const dry = routeFlight(true);
    dry.w.player.ship.fuel = 0;
    fly(dry.s, dry.w, 8, HANDS_OFF);
    assert.ok(!dry.s.end && !dry.s.flags.routeFlight && !dry.s.jump && !dry.s.autopilot && dry.w.course);
});

await check('helm-route-flight-yields-on-input-hail-intercept-and-real-encounters', () => {
    for (const reason of ['turn', 'hail', 'pirate', 'encounter']) {
        const { w, s, dest } = routeFlight();
        if (reason === 'encounter') s.flags.travelForce = 'trader';
        fly(s, w, 0.9, HANDS_OFF);
        assert.ok(s.travel, 'the ship started a real trip');
        if (reason === 'hail') s.hail = { kind: 'police' };
        if (reason === 'pirate') ship(s, w, { dx: 400, dy: 0 });
        if (reason === 'encounter') fly(s, w, 12, HANDS_OFF);
        else ST.simTravel.follow(s, w, hands({ turn: reason === 'turn' ? 1 : 0 }));
        assert.ok(!s.flags.routeFlight && !s.travel && !s.autopilot && !s.end, reason);
        assert.equal(w.course.target, dest, 'the port is still marked');
        if (reason === 'hail') {
            s.hail = null;
            assert.equal(ST.nextStep.now(w, s).key, 'startrader.next.resume');
            bridge(w, s).press();
            fly(s, w, 24, HANDS_OFF);
            assert.equal(s.end?.dockId, dest, 'one press resumes the trip, including the landing');
        }
        if (reason === 'turn') assert.ok(!s.flags.routePaused, 'steering hands back full control');
    }
});

await check('helm-only-the-travelling-ship-leaves-local-traffic-until-drop-out', () => {
    const { w, s } = routeFlight();
    fly(s, w, 3, HANDS_OFF, () => s.travel?.phase === 'travel');
    assert.equal(s.travel?.phase, 'travel');
    const p = s.ents[0];
    const trader = (dx) => ship(s, w, { dx, dy: 0, role: 'trader', stance: 'neutral', disabled: 30 });
    const pass = trader(14);
    pass.vx = -180;
    trader(700);
    trader(714).vx = -180;
    const before = [p.hp, p.shield, pass.hp, pass.shield];
    const events = fly(s, w, 1 / 60, HANDS_OFF);
    assert.deepEqual([p.hp, p.shield, pass.hp, pass.shield], before, 'a trader can pass through the departure point');
    assert.ok(events.some((e) => e.type === 'collide' && e.a !== p.id && e.b !== p.id), 'other traffic still collides');
    fly(s, w, 3, HANDS_OFF, () => s.travel?.phase === 'drop');
    assert.equal(s.travel?.phase, 'drop');
    Object.assign(pass, { x: p.x + 14, y: p.y, vx: -180, vy: 0 });
    const arrival = fly(s, w, 1 / 60, HANDS_OFF);
    assert.ok(arrival.some((e) => e.type === 'collide' && e.a === p.id), 'collisions resume on drop-out');
});

await check('helm-rejected-navigation-keeps-the-current-flight', () => {
    const { w, s, dest } = routeFlight();
    fly(s, w, 0.9, HANDS_OFF);
    const travel = s.travel;
    assert.ok(travel && s.flags.routeFlight);
    for (const nav of [{ kind: 'body', id: 'missing' }, { kind: 'ship', id: -1 }, { kind: 'jump', id: 99999 }]) {
        assert.equal(ST.sim.setNav(s, nav), null);
        assert.ok(s.travel === travel && s.flags.routeFlight && s.nav.id === dest);
    }
    ST.sim.setNav(s, null);
    assert.ok(!s.flags.routeFlight && !s.travel && !s.nav.kind);
});

function gateFlight() {
    const w = career('trade');
    const g = ST.world.galaxy(w).gates[0];
    const dest = ST.galaxy.galaxy(w.seed, g.toG).systems.flatMap((sys) => ST.galaxy.dockables(sys))[0];
    const fee = ST.routes.gateFee(w.seed, w.loc.g, g.toG);
    w.player.credits = fee + 800;
    ST.world.launch(w);
    w.loc.s = g.s;
    assert.ok(ST.course.plot(w, dest.id));
    const s = flight(w);
    const r = bridge(w, s);
    r.actions.presetNav(s);
    assert.equal(s.nav.kind, 'gate');
    const gate = s.bodies.find((b) => b.kind === 'gate');
    put(s, gate.x + 120, gate.y);
    s.flags.routeFlight = 'depart';
    fly(s, w, 2, HANDS_OFF);
    assert.ok(s.flags.routePaused && !s.jump && !s.autopilot && !s.travel);
    return { w, g, dest, fee, s, r, gate };
}

await check('helm-route-gate-waits-for-the-fare-and-keeps-the-port-through-a-save', async () => {
    const { w, g, dest, fee, s, r } = gateFlight();
    const prompts = [];
    let approved = false;
    r.S.kit = { confirm: async (o) => { prompts.push(o.message.params.cr.cr); return approved; } };
    r.actions.handlers.autopilot();
    await Promise.all(r.S.jobs);
    assert.ok(!s.jump && !s.autopilot && r.S.holds === 0);
    assert.equal(w.player.credits, 800 + fee);
    approved = true;
    r.press();
    await Promise.all(r.S.jobs);
    deq(prompts, [fee, fee]);
    assert.ok(s.flags.routeFlight && s.jump && !s.flags.routePaused);
    fly(s, w, 12, HANDS_OFF);
    assert.equal(s.end?.kind, 'gate');
    assert.ok(ST.world.gateJump(w, s).ok);
    deq([w.loc.g, w.loc.s, w.player.credits], [g.toG, g.toS, 800]);
    assert.equal(ST.course.step(w), 'replanned');
    assert.equal(ST.course.destination(w).id, dest.id);
    const saved = ST.save.import(ST.save.export(w, { now: 1 }));
    assert.ok(saved.ok);
    deq(saved.world.course, w.course);
    assert.ok(!ST.sim.create(saved.world).flags.routeFlight, 'loading restores the route but never starts moving');
});

await check('helm-marking-and-flying-to-a-gate-wait-for-the-crossing', async () => {
    const { w, s, r } = gateFlight();
    let prompts = 0;
    r.S.kit = { confirm: async () => { prompts++; return true; } };
    ST.sim.setNav(s, { kind: 'body', id: s.info.docks[0] });
    assert.ok(ST.sim.setAutopilot(s, true).ok);
    assert.ok(await r.actions.setNav({ kind: 'gate' }));
    assert.ok(!s.autopilot && !prompts, 'a new marker cannot inherit the previous autopilot');

    put(s, 0, s.info.ring - 200);
    s.flags.routeFlight = 'depart';
    r.actions.handlers.jump();
    await Promise.all(r.S.jobs);
    fly(s, w, 6, HANDS_OFF);
    assert.ok(s.flags.routePaused && !s.jump && !prompts, 'no early fare dialog during a transfer');
    r.actions.handlers.jump();
    await Promise.all(r.S.jobs);
    fly(s, w, 12, HANDS_OFF);
    assert.ok(s.end?.kind === 'gate' && prompts === 1);
});

await check('helm-gate-approval-is-for-one-attempt-and-the-current-flight', async () => {
    const { w, s, r } = gateFlight();
    let prompts = 0;
    r.S.kit = { confirm: async () => ++prompts === 1 };
    const h = r.actions.handlers;
    h.jump();
    await Promise.all(r.S.jobs);
    assert.ok(s.jump?.gate);
    h.jump();
    await Promise.all(r.S.jobs);
    assert.ok(!s.jump && prompts === 1, 'cancelling never asks for payment');
    h.jump();
    await Promise.all(r.S.jobs);
    assert.ok(!s.jump && prompts === 2, 'a cancelled charge leaves no permission to pay');

    r.S.kit.confirm = async () => true;
    h.jump();
    const other = flight(w);
    r.S.sim = other;
    r.actions.presetNav(other);
    await Promise.all(r.S.jobs);
    r.S.kit.confirm = async () => false;
    h.jump();
    await Promise.all(r.S.jobs);
    assert.ok(!other.jump && !other.autopilot && !s.jump && !r.S.holds);
});

await check('helm-resuming-an-interrupted-gate-keeps-the-next-legs', async () => {
    const { w, s, r } = gateFlight();
    let prompts = 0;
    r.S.kit = { confirm: async () => { prompts++; return true; } };
    r.press();
    await Promise.all(r.S.jobs);
    s.alert = 1;
    fly(s, w, 0.1, HANDS_OFF);
    assert.ok(s.flags.routePaused && !s.jump);
    s.alert = 0;
    r.actions.handlers.autopilot();
    await Promise.all(r.S.jobs);
    fly(s, w, 12, HANDS_OFF);
    assert.equal(prompts, 2);
    assert.ok(s.end?.kind === 'gate' && s.flags.routeFlight && !s.flags.routePaused);
});

await check('helm-first-trip-leads-to-the-buyer-in-the-home-system', () => {
    const w = career();
    const from = w.loc.dock;
    deq([stepsDone(w), harbour(w, from), ST.deals.bound(w)], [[], null, null], 'an empty hold is bound for nowhere');
    const row = ST.deals.best(w, from).rows[0];
    ST.deals.take(w, from, row);
    deq([row.jumps, ST.deals.bound(w).dockId, stepsDone(w)], [0, row.dockId, ['buy', 'plan']], 'the buyer of the first deal is next door: no route is left to plan');
    ST.world.launch(w);
    const { s } = space(w);
    const r = bridge(w, s);
    r.actions.presetNav(s, from);
    deq([s.nav.id, ST.nextStep.now(w, s).key], [row.dockId, 'startrader.next.fly_port'], 'the ship leaves with its buyer as the goal, and the button offers to fly there');
    r.press();
    assert.ok(arrives(r, w, s, s.bodies.find((b) => b.id === row.dockId)), 'one press brings it there');
    r.press();
    assert.ok(lands(r, s) && s.end.dockId === row.dockId && ST.world.land(w, s, row.dockId).ok, 'the next one lands');
    assert.ok(ST.economy.trade(w, row.dockId, row.commodity, row.qty, 'sell').profit > 0, 'and the sale earns money');
    deq([stepsDone(w), r.said], [['buy', 'plan', 'land', 'sell'], []], 'the first steps are done, and the game refused nothing on the way');
});

await check('helm-first-steps-ask-for-a-route-when-the-buyer-is-far', () => {
    const planned = (w) => stepsDone(w).includes('plan');
    // three tonnes of a good at its usual price, and where the advice of the market sends them from the first port of this career
    const holding = (id) => {
        const w = career();
        ST.player.addCargo(w, id, 3, 3 * ST.goods.get(id).base);
        const row = ST.deals.best(w, w.loc.dock).rows.find((x) => x.kind === 'sell');
        return [row.here ? 'here' : (row.jumps ? 'another system' : 'next door'), (ST.deals.bound(w) || {}).dockId === row.dockId, planned(w)];
    };
    deq(holding('tools'), ['next door', true, true], 'the buyer is in this system: planned');
    deq(holding('ship_parts'), ['another system', false, false], 'the buyer is a jump away: a route is still to be planned');
    deq(holding('grain'), ['here', false, false], 'the best buyer is this very port: these goods are bound for nowhere');
    const course = career();
    courseOf(course);
    deq([career(), course, Object.assign(career(), { flags: { landedElsewhere: 1 } })].map(planned), [false, true, true], 'a course is a plan, and whoever has landed somewhere else had one');
});

// Two jobs of one board that end at two ports of the same system, both accepted; the ship has just arrived there.
const twoJobs = () => search('two jobs for one system', (w) => {
    const jobs = ST.missions.board(w, w.loc.dock).map((m) => ({ id: m.id, to: ST.missions.describe(w, m).dest || {} })).filter((x) => x.to.dockId);
    const pair = jobs.map((a) => [a, jobs.find((b) => b.to.systemId === a.to.systemId && b.to.dockId !== a.to.dockId)]).find((x) => x[1]);
    if (!pair || !pair.every((x) => ST.missions.accept(w, w.loc.dock, x.id).ok)) return null;
    w.loc = { g: w.loc.g, s: ST.galaxy.parseId(pair[0].to.systemId).s, dock: null, pos: null };
    return { w, jobs: ST.missions.active(w), ports: pair.map((x) => x.to.dockId) };
});

await check('helm-harbour-after-a-jump-is-the-job-then-the-buyer', () => {
    const { w, jobs, ports: [first, second] } = twoJobs();
    const until = (a, b) => { [jobs[0].deadline, jobs[1].deadline] = [w.day + a, w.day + b]; return harbour(w); };
    deq([until(9, 5), until(9, 12)], [second, first], 'of two jobs the one that ends first');
    assert.equal(harbour(w, first), second, 'a ship that has just left the one port goes on to the other');
    ST.player.addCargo(w, 'medicine', 3, 0);
    assert.equal(harbour(w), first, 'goods aboard do not outweigh a job');
    const jobless = copy(w);
    jobless.missions.active = [];
    const docks = ST.galaxy.dockables(ST.world.system(w)).map((d) => d.id);
    const pays = (dock) => { const at = copy(jobless); at.loc.dock = dock; const q = ST.economy.quote(at, dock, 'medicine', 3, 'sell'); return q.ok ? q.total : 0; };
    const top = Math.max(...docks.filter((id) => ST.law.canDock(jobless, id).ok).map(pays));
    assert.ok(top > 0 && pays(harbour(jobless)) === top, 'without a job it is the port of this system that pays best: ' + top);
    assert.equal(harbour(Object.assign(jobless, { player: Object.assign(jobless.player, { cargo: {} }) })), null, 'nothing aboard and nothing to do: the captain chooses');
    ST.player.addRep(w, ST.law.jurisdiction(w, ST.world.system(w).id).factionKey, -200);
    const shut = docks.filter((id) => !ST.law.canDock(w, id).ok);
    assert.ok([first, second].some((id) => shut.includes(id)) && !shut.includes(harbour(w)), 'a port that refuses the ship is no harbour, whatever waits there: ' + harbour(w));
    const s = flight(w, { from: 'jump' });
    bridge(w, s).actions.presetNav(s);
    assert.equal(s.nav.id, harbour(w), 'the fresh flight takes over what is left');
});

// ---- the dice game ----------------------------------------------------------------------------------------------
// The rules of Comet as the table in the game explains them, written down a second time: a sum counts 3 to 18, three alike beat every sum,
// the other side keeps fours and better, a win pays the stake less the six percent of the house, a tie costs nothing.
const worth = ([a, b, c]) => (a === b && b === c ? 18 + a : a + b + c);
const theirs = (d) => d.map((v) => worth(d) > 18 || v >= 4);
const KEEPS = [0, 1, 2, 3, 4, 5, 6, 7].map((n) => [!!(n & 1), !!(n & 2), !!(n & 4)]);
// all 216 throws, and the 56 that remain when the order of the dice does not matter, each with its weight
const THROWS = Array.from({ length: 216 }, (_, n) => [1 + Math.floor(n / 36), 1 + Math.floor(n / 6) % 6, 1 + n % 6]);
const SORTED = new Map();
THROWS.forEach((d) => { const k = d.slice().sort().join(''); SORTED.set(k, (SORTED.get(k) || 0) + 1 / 216); });
const table = (you, them) => ({ you, them, keepThem: theirs(them) });
const gain = (c) => c.win * (1 - 0.06) - c.lose;
// The exact share of all stakes the house wins from a player who chooses like this: every pair of first throws, weighted.
function houseEdge(choose) {
    let sum = 0;
    SORTED.forEach((wa, a) => SORTED.forEach((wb, b) => { const game = table([...a].map(Number), [...b].map(Number)); sum -= wa * wb * gain(ST.dice.chance(game, choose(game))); }));
    return sum;
}
const EDGE = houseEdge((game) => ST.dice.hint(game).keep);

await check('helm-dice-the-house-wins-a-little-and-nobody-beats-it', () => {
    // the chances the game gives are right: for eight tables all 46,656 second throws of both sides are counted
    KEEPS.forEach((keep, k) => {
        const game = table(THROWS[(k * 77 + 5) % 216], THROWS[(k * 131 + 40) % 216]);
        const [mine, others] = [[game.you, keep], [game.them, game.keepThem]].map(([d, kept]) => THROWS.map((x) => worth(d.map((v, i) => (kept[i] ? v : x[i])))));
        const wins = mine.reduce((n, a) => n + others.filter((b) => a > b).length, 0);
        assert.ok(Math.abs(ST.dice.chance(game, keep).win - wins / 46656) < 1e-9, 'the chance of ' + game.you + ' against ' + game.them + ' is ' + wins + ' of 46656');
    });
    const best = houseEdge((game) => KEEPS.reduce((a, b) => (gain(ST.dice.chance(game, b)) > gain(ST.dice.chance(game, a)) ? b : a)));
    assert.ok(EDGE > 0 && EDGE < 0.04, 'whoever follows the hint loses a little in the long run: ' + EDGE);
    assert.ok(Math.abs(best - EDGE) < 1e-9, 'no choice is better than the hint, so nobody can win in the long run: ' + best + ' against ' + EDGE);
    // the game measures its own numbers in twenty thousand games: one standard error is 0.7 %, and four of them are allowed
    ST.dice.STRATEGIES.forEach((name) => {
        const edge = ST.dice.edge(name, 20000, 'helm');
        assert.ok(edge > -0.01 && edge > EDGE - 0.028, name + ' does better than the best choice: ' + edge);
        assert.ok(name !== 'best' || edge < EDGE + 0.028, 'the game measures ' + edge + ', the exact number is ' + EDGE);
    });
});

// A captain with this much money in the first port of the home system that has a cantina.
function atTheTable(credits) {
    const w = career();
    w.loc.dock = ST.galaxy.dockables(ST.world.system(w)).find((d) => d.services.cantina).id;
    return Object.assign(w, { player: Object.assign(w.player, { credits }) });
}

await check('helm-dice-real-games-agree-with-the-exact-odds', () => {
    const w = atTheTable(100000);
    const nets = [];
    let promised = 0;
    for (let n = 0; n < 4800; n++) {
        w.day = 3301 + Math.floor(n / 8);
        w.player.credits = 100000;
        const { game } = ST.dice.start(w, w.loc.dock, 100);
        deq([w.player.credits, game.keepThem], [99900, theirs(game.them)], 'the stake lies on the table at once, and the other side plays by its rule');
        const h = ST.dice.hint(game);
        promised += h.win;
        ST.dice.reroll(w, game, h.keep);
        const lead = worth(game.you) - worth(game.them);
        const pays = lead > 0 ? 194 : (lead === 0 ? 100 : 0);
        assert.equal(w.player.credits, 99900 + pays, 'the higher hand is paid: ' + game.you + ' against ' + game.them);
        nets.push(pays / 100 - 1);
    }
    const mean = nets.reduce((a, b) => a + b, 0) / nets.length;
    const se = Math.sqrt(nets.reduce((a, b) => a + (b - mean) * (b - mean), 0) / (nets.length - 1) / nets.length);
    // four standard errors: a fair game leaves this band once in sixteen thousand seeds, and this seed is fixed
    assert.ok(Math.abs(-mean - EDGE) < 4 * se, 'measured ' + -mean + ', exact ' + EDGE + ', one standard error ' + se);
    const wins = nets.filter((x) => x > 0).length;
    assert.ok(Math.abs(wins - promised) < 4 * Math.sqrt(nets.length / 4), 'the percentages of the hints come true: ' + wins + ' wins, ' + promised + ' promised');
});

await check('helm-dice-limits-and-refusals', () => {
    const w = atTheTable(1000);
    const dock = w.loc.dock;
    const refused = (r, reason, m) => deq([r.ok, r.reason, r.game, r.text.key], [false, reason, null, 'startrader.dice.reason.' + reason], m);
    refused(ST.dice.start(w, dock, 250), 'share', 'more than a fifth of the money');
    refused(ST.dice.start(w, dock, 75), 'stake', 'a stake that is not on the table');
    refused(ST.dice.start(w, 'g0-s0-b9', 100), 'closed', 'a port without a cantina');
    refused(ST.dice.start(atTheTable(49), dock, 10), 'poor', 'forty-nine credits are not enough for the smallest stake');
    const rows = ST.dice.limits(w, dock).stakes.filter((x) => x.cr === 100 || x.cr === 250).map((x) => [x.win, x.reason]);
    deq([w.player.credits, rows], [1000, [[94, null], [235, 'share']]], 'a refusal costs nothing, and the table shows what can be played and what a win brings');
    for (let n = 8; n > 0; n--) assert.ok(ST.dice.limits(w, dock).left === n && ST.dice.start(w, dock, 10).ok, n + ' games left tonight');
    refused(ST.dice.start(w, dock, 10), 'left', 'eight games are enough for one day');
    w.day += 1;
    assert.ok(ST.dice.start(w, dock, 10).ok, 'tomorrow the table is open again');
});

await check('helm-dice-a-game-left-in-the-middle-is-settled', () => {
    const seen = new Set();
    for (let i = 0; i < 40; i++) {
        const w = atTheTable(10000);
        w.day = 3400 + i;
        const { game } = ST.dice.start(w, w.loc.dock, 500);
        const [saved, twin] = [copy(w), copy(game)];
        deq([saved.player.credits, ST.dice.limits(saved, saved.loc.dock).left], [9500, 7], 'a save made now holds the stake on the table, and the game counts as played');
        // this is what the screen does when the captain gets up; beside it the same game, played on by somebody who follows the hint
        ST.dice.finish(w, game);
        ST.dice.reroll(saved, twin, ST.dice.hint(twin).keep);
        const paid = 9500 + { win: 970, tie: 500, lose: 0 }[twin.result];
        deq([game.result, w.player.credits, (game.text || {}).key], [twin.result, paid, 'startrader.dice.result.' + twin.result], 'it ends as if he had stayed, is paid by its result, and he is told');
        ST.dice.reroll(w, ST.dice.finish(w, game), [false, false, false]);
        assert.equal(w.player.credits, saved.player.credits, 'and nobody is paid twice');
        seen.add(game.result);
    }
    deq([...seen].sort(), ['lose', 'tie', 'win'], 'all three endings have been seen');
});

const PLACES = [0, 1, 2, 3, 4, 5].map((i) => [((i % 3) - 1) * 1.72, i < 3 ? -2 : 1.75, 0.5]);
await check('helm-dice-on-the-table-show-the-numbers-of-the-game', () => {
    const D = ST.screens.dice;
    const up = (q, v) => D.turn(q, D.NORMALS[v])[2];
    for (let k = 0; k < 60; k++) {
        const r = ST.rng.stream('helm-throw', k);
        const values = PLACES.map(() => r.irange(1, 6));
        // every second throw is the one after the choice: some dice stay on the table and the others must find their way around them
        const free = [0, 1, 2, 3, 4, 5].filter(() => k % 2 === 0 || r.next() < 0.6);
        const T = D.throwDice(free, values, () => r.next());
        [T.fall, T.seconds].forEach((at) => {
            free.forEach((i) => {
                const { p, q } = T.at(i, at);
                const name = 'throw ' + k + ', die ' + i;
                assert.ok(up(q, values[i]) > 0.999 && Math.abs(p[2] - 0.5) < 0.01, name + ' lies flat on the table and shows the ' + values[i] + ' as soon as it is still');
                if (at === T.seconds) assert.ok(p.every((x, axis) => Math.abs(x - PLACES[i][axis]) < 1e-9), name + ' ends in its own place');
            });
            // Dice of edge one cannot touch when their middles are further apart than the diagonal; right after the fall 1.12 is what the throw demands.
            const spots = PLACES.map((x, i) => (free.includes(i) ? T.at(i, at).p : x));
            const gaps = spots.flatMap((a, m) => spots.slice(m + 1).map((b) => Math.hypot(a[0] - b[0], a[1] - b[1])));
            assert.ok(Math.min(...gaps) > (at === T.seconds ? Math.SQRT2 : 1.12), 'throw ' + k + ': no die lies in another');
        });
    }
});

// ---- deals ------------------------------------------------------------------------------------------------------
const PURSES = [['sparrow', 2000], ['mule', 9000], ['packhorse', 40000], ['caravel', 80000], ['leviathan', 400000]];
const openDocks = (w, s) => ST.galaxy.dockables(ST.world.galaxy(w).systems[s]).filter((d) => ST.law.canDock(w, d.id).ok).map((d) => ({ s, id: d.id }));

// A captain with this ship and purse in some port not too far from home, on some day.
function dealer(i, [hull, credits]) {
    const w = career('deal-' + i);
    Object.assign(w.player, { ship: ST.ships.create(hull, { fit: 'default', name: 'X' }), credits });
    w.day += (i * 3.7) % 60;
    const near = ST.galaxy.systemsNear(ST.world.galaxy(w), w.loc.s, 260).concat(w.loc.s);
    const at = ST.rng.stream('helm-dealer', i).pick(near.flatMap((s) => openDocks(w, s)));
    w.loc = { g: w.loc.g, s: at.s, dock: at.id, pos: null };
    return w;
}

// Flies to a port with the rules of the career alone: launch, the jumps of the way, a fifth of a day in each system, landing, sale.
function deliver(w, row) {
    ST.world.launch(w);
    (row.jumps ? ST.course.get(w).path.slice(1) : []).forEach((to) => { ST.world.advance(w, 0.2); assert.ok(ST.world.jump(w, null, to).ok, 'the tank is good for the way'); });
    ST.world.advance(w, 0.2);
    assert.ok(ST.world.land(w, null, row.dockId).ok, 'the port lets the ship in');
    return ST.economy.trade(w, row.dockId, row.commodity, row.qty, 'sell');
}

await check('helm-mixed-manifest-is-a-preview-then-an-atomic-trade-and-a-pinned-buyer', () => {
    const w = career('trade');
    const from = w.loc.dock;
    const initial = copy(w);
    const plan = ST.deals.plans(w, from)[0];
    for (const share of [25, 50]) {
        const small = ST.deals.plans(w, from, share)[0];
        assert.ok(small.cost <= (initial.player.credits - ST.deals.K.KEEP) * share / 100);
        const branch = copy(w);
        assert.ok(ST.deals.execute(branch, from, small).ok);
        assert.equal(branch.player.credits, small.balance);
    }
    assert.equal(ST.deals.plans(w, from, 110).length, 0);
    assert.ok(plan.items.length >= 2 && !plan.jumps && plan.balance >= ST.deals.K.KEEP);
    deq(w, initial, 'the offer spends nothing');
    const changed = copy(plan);
    changed.items.at(-1).qty++;
    assert.equal(ST.deals.execute(w, from, changed).reason, 'changed');
    deq(w, initial, 'even the first line was not bought');
    w.player.credits--;
    const stale = copy(w);
    assert.equal(ST.deals.execute(w, from, plan).ok, false);
    deq(w, stale, 'a stale balance needs a fresh review');
    w.player.credits++;
    assert.ok(ST.deals.execute(w, from, plan).ok);
    const manual = copy(initial);
    plan.items.forEach((item) => assert.equal(ST.economy.trade(manual, from, item.commodity, item.qty, 'buy').total, item.total));
    deq([w.player, w.markets, w.merchants, w.known], [manual.player, manual.markets, manual.merchants, manual.known]);
    deq([w.course.target, w.player.credits, w.log.length - initial.log.length], [plan.dockId, plan.balance, plan.items.length]);
    ST.world.launch(w);
    ST.world.advance(w, 0.2);
    assert.ok(ST.world.land(w, null, plan.dockId).ok);
    const sale = ST.deals.plans(w, w.loc.dock)[0];
    assert.equal(sale.kind, 'sell');
    assert.ok(sale.net >= plan.net && sale.qty === plan.qty);
    assert.ok(ST.deals.execute(w, w.loc.dock, sale).ok);
    deq([w.player.credits, ST.player.tripGain(w), w.player.cargo], [initial.player.credits + sale.net, sale.net, {}]);
});

await check('helm-freight-reserves-pay-and-fuel-and-protects-missions-and-stolen-cargo', () => {
    const w = career('play');
    const d = w.loc.dock;
    w.player.ship.fuel = 0;
    const plan = ST.deals.plans(w, d).find((p) => p.jumps);
    assert.ok(plan.topUp > 0 && plan.net === plan.revenue - plan.cost - plan.fuel - plan.wages);
    assert.ok(ST.deals.execute(w, d, plan).ok);
    assert.ok(w.player.credits >= ST.deals.K.KEEP && !ST.course.outlook(w).short);
    assert.equal(w.player.credits, 2000 - plan.cost - plan.topUp);
    const seller = career('play');
    const id = plan.items[0].commodity;
    ST.player.addCargo(seller, id, 2, 0, true);
    ST.player.addCargo(seller, id, 1, 0, 0, { mission: 'unpaid' });
    assert.ok(!ST.deals.plans(seller, d).some((p) => p.kind === 'sell'));
    ST.player.addCargo(seller, id, 2, 0);
    seller.player.crew = [{ role: 'engineer', days: 1, missed: 2 }];
    const owed = ST.crew.payroll(seller).owed;
    const sale = ST.deals.plans(seller, d)[0];
    assert.ok(owed > 0 && sale.wagesPaid === owed);
    assert.equal(sale.balance, seller.player.credits + sale.revenue - owed);
    assert.equal(ST.crew.payroll(seller).owed, owed, 'preview does not pay wages');
    assert.ok(sale.kind === 'sell' && sale.qty === 2 && ST.deals.execute(seller, d, sale).ok);
    deq([seller.player.credits, ST.crew.payroll(seller).owed], [sale.balance, 0]);
    const e = seller.player.cargo[id];
    deq([e.qty, e.hot, e.mission.unpaid], [3, 2, 1]);
});

await check('helm-deals-earn-what-the-row-promises', () => {
    const kept = [];
    for (let i = 0; i < 40; i++) {
        const w = dealer(i, PURSES[i % 5]);
        const board = ST.deals.best(w, w.loc.dock);
        const row = board.rows.find((x) => x.kind === 'buy');
        if (!row) continue;
        const [name, rest] = ['deal ' + i + ' (' + row.qty + ' ' + row.commodity + ')', w.player.credits - row.cost];
        const t = ST.deals.take(w, w.loc.dock, row);
        deq([t.ok, w.player.credits, ST.player.cargoQty(w, row.commodity)], [true, rest, row.qty], name + ': buys what the row says for its price');
        assert.ok(rest >= board.reserve, name + ': the reserve of ' + board.reserve + ' stays in the pocket, ' + rest + ' left');
        if (t.refuel > 0) assert.ok(ST.player.refuel(w, w.loc.dock).ok, name + ': and it pays the fuel');
        const sale = deliver(w, row);
        assert.ok(sale.ok && sale.total > row.cost + row.fuelCost, name + ' never loses money: ' + row.cost + ' and ' + row.fuelCost + ' for fuel, sold for ' + sale.total);
        kept.push(sale.total / row.revenue);
    }
    assert.ok(kept.length >= 25, 'enough deals were flown: ' + kept.length);
    const [low, middle, high] = [0, kept.length >> 1, kept.length - 1].map((n) => kept.sort((a, b) => a - b)[n]);
    // prices breathe a little until the ship arrives, and rows without a trade computer are estimates: measured 0.98 to 1.05, the middle at 1.006
    assert.ok(low > 0.95 && high < 1.1 && middle >= 0.995 && middle < 1.03, 'the rows neither boast nor hide: ' + [low, middle, high]);
});

await check('helm-deals-no-sale-at-a-loss-while-a-neighbour-pays-more', () => {
    let tried = 0;
    for (let i = 0; i < 8; i++) {
        const seller = dealer(i, PURSES[1]);
        const holding = (id, cost) => { const w = copy(seller); ST.player.addCargo(w, id, 5, cost); return w; };
        const pays = (id, dock) => { const w = holding(id, 0); w.loc.dock = dock; const q = ST.economy.quote(w, dock, id, 5, 'sell'); return q.ok ? q.total : 0; };
        ST.goods.LIST.filter((c) => c.legal === 'legal').forEach((c) => {
            const here = pays(c.id, seller.loc.dock);
            const there = Math.max(...openDocks(seller, seller.loc.s).map((d) => pays(c.id, d.id)));
            if (!(here > 0) || there < here + 6) return;
            // the goods have cost more than this port pays, but less than another port of the same system, which needs no fuel
            const w = holding(c.id, Math.round((here + there) / 2));
            const row = ST.deals.best(w, w.loc.dock).rows.find((x) => x.kind === 'sell');
            assert.ok(row && !row.here && row.profit >= 0, 'port ' + i + ', ' + c.id + ' (' + here + ' here, ' + there + ' next door): no loss is advised: ' + JSON.stringify(row));
            tried++;
        });
    }
    assert.ok(tried > 20, 'enough goods were tried: ' + tried);
});

// ---- the legends and the first pirates --------------------------------------------------------------------------
// The two ships a captain has when the first posters of a legend hang on the wall (the setups of the balance runs of this round).
const READY = [['caravel', 'default'], ['corsair', { primary: ['beam_laser', 'pulse_laser'], secondary: ['seeker_missile'], turret: [], utility: ['shield_2', 'armour_1'] }]];

// A career on the hunt for one legend, 1900 units away from its lair, where the quick travel ends; she has just woken up.
function hunt(id, seed, hull) {
    const lg = 'lg' + ST.legends.LIST.find((x) => x.id === id).index;
    const w = career(seed);
    if (hull) w.player.ship = ST.ships.create(hull[0], { fit: hull[1] });
    w.player.stats.jumps = 50;
    Object.assign(w.flags, { landedElsewhere: 1, lgHunt: Number(lg[2]), [lg]: 2 });
    ST.legends.marks(w);
    w.loc = { g: w.loc.g, s: ST.galaxy.parseId(w.flags['lgSys' + lg[2]]).s, dock: null, pos: null };
    const s = flight(w, { from: 'jump' });
    const a = ST.rng.stream(w.seed, 'arrive').range(0, 2 * Math.PI);
    put(s, s.lair.x + Math.cos(a) * 1900, s.lair.y + Math.sin(a) * 1900).ents[0].heading = a + Math.PI;
    ST.legends.wake(s, w, {});
    return { w, s, p: s.ents[0], beaten: () => w.flags[lg] === 3 };
}

// The scripted captain the balance was accepted with, good but no robot: he hears three warnings out of four and gets out of the way half a second
// later, sees every second collision coming, and turns by hand when the enemy gets out of sight, which keeps the aim aid away for a moment.
function captain(s, w) {
    const r = ST.rng.stream(w.seed, 'helm-captain');
    const p = s.ents[0];
    const reach = Math.min(...p.mounts.filter((m) => m.slot === 'primary').map((m) => ST.equipment.get(m.item).weapon.range));
    const aided = (o) => hands(Object.assign({ assist: true }, o));
    const steer = (thrust, boost, aimX, aimY) => { hand = s.t; return aided({ thrust, boost, aim: true, aimX, aimY }); };
    let [warned, storm, sees, way, hand, looked, turned, loaded] = [null, false, false, { until: 0 }, -9, 0, 0, 0];
    const swerve = (a, seconds, boost) => { way = { a, until: s.t + seconds, boost }; };
    const either = (a) => (r.chance(0.5) ? a : -a);
    const away = (e) => Math.atan2(p.y - e.y, p.x - e.x);
    return (events) => {
        const boss = ST.sim.ent(s, s.lair.ent);
        // the nearest one, but the brood of a legend before the legend itself
        const far = (e) => dist(e, p) - (e.flags.legend ? 0 : 150);
        const t = s.ents.filter((e) => e.stance === 'hostile' && e.hp > 0 && !e.cloaked && !(e.disabled > 0)).sort((a, b) => far(a) - far(b))[0];
        if (t && t.id !== s.target && s.tick % 30 === 0) ST.sim.setTarget(s, t.id);
        events.forEach((e) => { if (e.type === 'legend' && (e.state === 'warn' || (e.state === 'trick' && e.on)) && r.chance(0.75)) warned = { at: s.t + 0.5, trick: e.trick }; });
        if (warned && s.t >= warned.at && boss) {
            if (warned.trick === 'rustjaw') swerve(away(boss) + either(1.35), 1.9, true);
            if (warned.trick === 'sszil') swerve(Math.atan2(p.vy, p.vx) + either(1.6), 1.4, true);
            storm = warned.trick === 'iikra';
            warned = null;
        }
        storm = storm && !!boss && !!s.lair.trick && ['warn', 'on'].includes(s.lair.trick.phase);
        if (storm && dist(boss, p) < 620) swerve(away(boss), 0.1, true);
        if (way.until > s.t) return steer(1, way.boost, p.x + Math.cos(way.a) * 500, p.y + Math.sin(way.a) * 500);
        if (!t || storm) return aided({});
        const [d, off, hulls, rx, ry] = [dist(t, p), offTarget(p, t), t.stats.radius + p.stats.radius, p.vx - t.vx, p.vy - t.vy];
        const [closing, miss] = [(rx * (t.x - p.x) + ry * (t.y - p.y)) / d, Math.abs((t.x - p.x) * ry - (t.y - p.y) * rx) / Math.max(1, Math.hypot(rx, ry))];
        if (s.t > looked) [looked, sees] = [s.t + 2, r.chance(0.5)];
        if (sees && closing > 40 && d - hulls < 10 + 0.6 * closing && miss < hulls + 10) {
            const side = ST.util.wrapAngle(Math.atan2(ry, rx) - away(t) - Math.PI) < 0 ? -1 : 1;
            swerve(away(t) + Math.PI + side * Math.min(1.5, Math.asin(Math.min(1, (hulls + 40) / d)) + 0.25), 0.4, false);
        } else if (d < Math.max(110, 0.3 * reach) && s.t > turned) { turned = s.t + 5; swerve(away(t) + either(1.2), 1.3, false); }
        if (d < 1500 && off > 0.12 && (off > 0.9 || s.t - hand < 1.3)) return steer(off > 0.5 ? 0.3 : (d > 0.6 * reach ? 1 : 0), false, t.x, t.y);
        const fire2 = off < 0.25 && d < 650 && s.t > loaded;
        if (fire2) loaded = s.t + 2.5;
        return aided({ thrust: d > 0.6 * reach ? 1 : (d < 0.35 * reach ? -1 : 0.3), boost: d > 900, fire: off < 0.12 && d < 0.9 * reach && s.t - hand < 1.3, fire2 });
    };
}
function duel(id, k) {
    const { w, s, beaten } = hunt(id, 'legend-' + k, READY[k % 2]);
    const [pilot, from] = [captain(s, w), s.t];
    fly(s, w, 300, (events) => { s.hail = null; return pilot(events); }, () => beaten() || s.lair.state === 'hidden');
    return { how: beaten() ? 'won' : (s.end ? s.end.kind : (s.lair.state === 'hidden' ? 'away' : 'time')), t: s.t - from };
}

await check('helm-legends-are-a-fair-fight-for-a-ready-ship', () => {
    const FIGHTS = 8;
    const wins = (list) => list.filter((q) => q.how === 'won').length;
    const all = ST.legends.LIST.flatMap((x) => {
        const row = Array.from({ length: FIGHTS }, (_, k) => duel(x.id, k));
        // Eight fights scatter by more than one win each way, so only the ends are shut: who always loses has become trivial, who never does is a wall.
        const fair = wins(row) >= 1 && wins(row) < FIGHTS && row.every((q) => q.how === 'won' || q.how === 'death');
        assert.ok(fair, x.id + ' fights to the end and is beaten now and then: ' + row.map((q) => q.how));
        return row;
    });
    // All forty-eight together say more. This captain won 64 of 100 in 240 fights when the balance was accepted; the standard error of 48 fights is
    // 7 of 100, and the band is a little less than three of them wide on each side.
    const share = Math.round(100 * wins(all) / all.length);
    assert.ok(share >= 45 && share <= 83, 'all legends together were beaten in ' + share + ' of 100 fights');
    // measured: 91 seconds; at two thirds of that a legend would be a common pirate, half as long again would be a chore
    const middle = all.map((q) => q.t).sort((a, b) => a - b)[all.length >> 1];
    assert.ok(middle > 60 && middle < 130, 'a boss fight takes a minute or two, not ' + Math.round(middle) + ' seconds');
});

await check('helm-legends-let-a-beginner-get-away', () => {
    ST.legends.LIST.forEach((x) => [0, 1, 2, 3].forEach((k) => {
        const { w, s, p } = hunt(x.id, 'flee-' + k); // in the first ship of a career
        const [to, boss] = [courseOf(w), ST.sim.ent(s, s.lair.ent)];
        // he turns round at once and asks for the jump until the drive takes it
        fly(s, w, 120, () => {
            if (!s.jump && s.tick % 30 === 0) ST.sim.requestJump(s, w, to);
            return hands({ thrust: 1, boost: true, aim: true, aimX: 2 * p.x - boss.x, aimY: 2 * p.y - boss.y });
        }, () => s.lair.state === 'hidden');
        const gone = s.lair.state === 'hidden' || (!!s.end && s.end.kind === 'jump');
        assert.ok(gone && p.hp > 0.5 * p.maxHp, x.id + ', career ' + k + ': the ship gets away with more than half of its hull: ' + JSON.stringify([s.end, p.hp, p.maxHp]));
    }));
});

// A first ship meets a pirate as the traffic of its home system sends him, 1550 units away.
function ambush(i, inp) {
    const { w, s, p } = space(career('beginner-' + (i % 10)));
    const spec = ST.simTraffic.pirateSpec(s, w, ST.rng.stream('helm-foe', i), { kind: 'point', x: p.x + 1500, y: p.y + 400 });
    const foe = ST.sim.spawn(s, w, Object.assign(spec, { minDist: 0, stance: 'hostile' }));
    ST.sim.setTarget(s, foe.id);
    const over = () => !(foe.hp > 0) || foe.stance !== 'hostile' || foe.disabled > 0 || !s.ents.includes(foe);
    fly(s, w, 120, inp, over);
    return { alive: p.hp > 0 && !s.end, hull: p.hp / p.maxHp, over: over() };
}

await check('helm-beginner-fights-are-won-by-holding-attack', () => {
    for (let i = 0; i < 30; i++) {
        const r = ambush(i, hands({ fire: true, assist: true }));
        assert.ok(r.alive && r.over && r.hull > 0.5, 'pirate ' + i + ' is beaten or gives up and leaves more than half of the hull: ' + JSON.stringify(r));
    }
    // the same pirates are no straw men: whoever only watches is shot to pieces
    const idle = [0, 1, 2, 3, 4, 5].map((i) => ambush(i, HANDS_OFF).hull);
    assert.ok(Math.min(...idle) < 0.6, 'without a hand on the trigger they hurt: ' + idle);
});

// ---- a page without a browser -----------------------------------------------------------------------------------
// Stands in for everything of a browser no check looks at (pens, gains, patterns): each call and each property gives this thing again, as a
// number it is 0. A thing of the page is what it is given, hears events, and is the dummy in all other respects.
const dummy = new Proxy(none, { get: (f, k) => (k === Symbol.toPrimitive ? () => 0 : (k === 'then' ? undefined : dummy)), apply: () => dummy, set: () => true });
const thing = (own) => new Proxy(Object.defineProperties(new EventTarget(), Object.getOwnPropertyDescriptors(own)), {
    get: (o, k) => { const v = Reflect.get(o, k, o); return k in o ? (typeof v === 'function' ? v.bind(o) : v) : dummy; }
});
const element = (tag) => thing({
    tagName: tag.toUpperCase(), width: 300, height: 150, clientWidth: 0, clientHeight: 0, parentNode: null, hidden: false, contains: () => true, getContext: () => dummy,
    getBoundingClientRect() { return { left: 0, top: 0, right: this.clientWidth, bottom: this.clientHeight, width: this.clientWidth, height: this.clientHeight }; }
});
const page = { ms: 0, errors: [] };
const note = (...a) => page.errors.push(a.map(String).join(' '));
const sparks = ST.rng.stream('helm-sparks');
// The views may scatter stars and sparks as they like: they get dice of their own, but the same ones in every run.
const V = load(['view-pick', 'prop-art', 'art', 'planet-pixels', 'planet-art', 'ship-art', 'view2d-fx', 'sky-palette', 'view2d-sky', 'view2d-scene', 'view2d-ships', 'view2d-wonders', 'view2d'], {
    document: { createElement: element, hidden: false }, performance: { now: () => page.ms }, console: { log: note, warn: note, error: note },
    setTimeout: () => 0, clearTimeout: none, devicePixelRatio: 1, AbortController, matchMedia: () => ({ matches: false, addEventListener: none })
}, () => sparks.next());
// the pictures themselves belong to the art checks
V.art.draw = V.shipArt.draw = () => true;
V.planetArt = Object.assign({}, V.planetArt, { sphere: () => true, request: () => Promise.resolve(null) });

function picture(w, s, width, height, settings = { controls: 'keys', quality: 'auto' }, zoom = 1) {
    const host = element('div');
    const view = V.view2d.create({ host, settings: () => settings, signal: null, reduced: () => false, onFallback: note, seed: w.seed, t: (k) => k, fmt: { num: String }, zoom });
    view.resize(width, height, 1);
    [host, view.canvas].forEach((n) => Object.assign(n, { clientWidth: width, clientHeight: height }));
    // flies on and draws every fourth step
    const watch = (seconds, done) => fly(s, w, seconds, () => {
        page.ms += 1000 / 60;
        if (s.tick % 4 === 0) view.render({ sim: s, world: w, alpha: 1, dt: 1 / 15, now: page.ms, events: [], paused: false, viewKind: '2d', view: { state: 'space', overlay: null, hyper: false } });
        return HANDS_OFF;
    }, done);
    const at = (o) => { const c = view.project(o.x, o.y); return [c.x, c.y]; };
    const inside = ([x, y]) => x > 0 && x < width && y > 0 && y < height;
    // those of the given points of a disc of radius one that lie inside the picture when the disc is drawn around o
    const shown = (o, r, points) => points.map(([i, j]) => at({ x: o.x + i * r, y: o.y + j * r })).filter(inside);
    return { host, view, watch, at, inside, shown };
}
const GRID = Array.from({ length: 441 }, (_, n) => [n % 21 / 10 - 1, Math.floor(n / 21) / 10 - 1]).filter(([i, j]) => i * i + j * j <= 1);
const RIM = [0, 1, 2, 3, 4, 5, 6, 7].map((n) => [0.9 * Math.cos(n * Math.PI / 4), 0.9 * Math.sin(n * Math.PI / 4)]).concat([[0, 0]]);

await check('helm-picture-shows-the-port-of-the-landing-prompt', () => {
    const kinds = [(b) => b.dock && b.r > 200, (b) => b.dock && b.r <= 200].map((kind) => space().s.bodies.find(kind));
    [[1280, 552], [1440, 820]].forEach(([width, height]) => kinds.forEach((port) => [1.6, 3.7].forEach((a) => {
        const { w, s } = space();
        put(s, port.x + Math.cos(a) * (port.land + 1500), port.y + Math.sin(a) * (port.land + 1500));
        goTo(s, port);
        ST.sim.setAutopilot(s, true);
        const pic = picture(w, s, width, height);
        pic.watch(60, () => landing(w, s, port));
        const name = port.kind + ' of radius ' + port.r + ' at ' + width + ' x ' + height + ', from ' + a;
        assert.ok(landing(w, s, port), name + ': the landing prompt is up');
        pic.watch(2);
        assert.ok(pic.inside(pic.at(port)) && pic.inside(pic.at(s.ents[0])), name + ': its middle and the ship are in the picture: ' + pic.at(port).map(Math.round));
        // a station fits in completely; a planet is wider than the picture is high, and with the ship beside it half of its disc is enough
        const seen = pic.shown(port, port.r, GRID).length / GRID.length;
        assert.ok(seen >= (port.r > 200 ? 0.5 : 1), name + ': ' + Math.round(100 * seen) + ' % of it can be seen');
    })));
});

// The picture with the picking on top, wired to the real flight actions as the flight screen does it.
function desk(w, s, controls = 'keys', zoom = 1) {
    const settings = { controls, quality: 'auto' };
    const [pic, r] = [picture(w, s, 1440, 820, settings, zoom), bridge(w, s)];
    pic.watch(3);
    V.viewPick.create({
        host: pic.host, labelHost: element('div'), el: element, t: (k) => k, fill: (k) => k, settings: () => settings, sim: () => s, world: () => w, view: () => pic.view,
        active: () => true, actions: r.actions, signal: null
    });
    const send = (type, [clientX, clientY]) => {
        const values = { target: pic.view.canvas, button: 0, pointerId: 1, clientX, clientY, shiftKey: false, pointerType: 'mouse' };
        pic.host.dispatchEvent(Object.defineProperties(new Event(type), Object.fromEntries(Object.entries(values).map(([k, value]) => [k, { value }]))));
    };
    // a click, or with a second point a drag
    const click = async (from, to = from) => { send('pointerdown', from); page.ms += 60; send('pointerup', to); await Promise.all(r.S.jobs); };
    const names = (point) => { const hit = V.viewPick.find(s, pic.view, point[0], point[1]); return hit && hit.kind + ' ' + hit.id; };
    // what a click finds at the points of the drawn disc, without repetitions
    const disc = (o, radius) => [...new Set(pic.shown(o, radius, RIM).map(names))];
    return Object.assign(r, { at: pic.at, click, names, disc });
}

await check('helm-click-on-a-ship-locks-and-then-attacks', async () => {
    const { w, s } = space();
    const [foe, friend] = [ship(s, w, { dx: 380, dy: -120 }), ship(s, w, { role: 'trader', stance: 'neutral', dx: -300, dy: 100 })];
    const d = desk(w, s);
    [foe, friend].forEach((e) => deq(d.disc(e, e.stats.radius), ['ent ' + e.id], 'every point of the drawn ship is the ship'));
    await d.click(d.at(friend));
    assert.equal(s.target, friend.id, 'the first click locks');
    await d.click(d.at(foe));
    deq([s.target, d.S.hand], [foe.id, null], 'a click on the next one locks that one, and nobody attacks yet');
    await d.click(d.at(foe));
    d.actions.holdStep(true);
    const full = life(foe);
    d.fly(8);
    assert.ok(life(foe) < full, 'the second click attacks, and the shots find him');
});

await check('helm-click-on-a-port-sets-the-course-and-then-flies', async () => {
    const { w, s } = space();
    const port = portOf(w, s);
    put(s, port.x + port.land + 300, port.y);
    const d = desk(w, s, 'keys', 0.5);
    deq(d.disc(port, port.r), ['body ' + port.id], 'every point of the drawn disc is the planet');
    await d.click(d.at(port));
    deq([s.nav.kind, s.nav.id, s.autopilot, s.travel], ['body', port.id, false, null], 'the first click sets the course and leaves the helm alone');
    await d.click(d.at(port));
    assert.ok(arrives(d, w, s, port), 'the second click flies there');
    await d.click(d.at(port));
    deq([lands(d, s), d.said], [true, []], 'and one more in front of the port lands, without a refusal on the way');
});

await check('helm-click-on-a-rock-locks-and-then-digs', async () => {
    const { w, s } = atTheField();
    const near = s.field.rocks.slice().sort((a, b) => dist(a, s.ents[0]) - dist(b, s.ents[0]))[0];
    put(s, near.x + near.r + 260, near.y);
    const d = desk(w, s);
    // of two rocks that overlap in the picture the nearer middle wins, so only the middle is sure to be this one
    assert.equal(d.names(d.at(near)), 'rock ' + near.id, 'the middle of the rock');
    assert.ok(d.disc(near, near.r).every((x) => String(x).startsWith('rock ')), 'every point of the drawn rock is a rock');
    await d.click(d.at(near));
    deq([s.rockTarget, d.S.hand], [near.id, null], 'the first click locks the rock');
    await d.click(d.at(near));
    d.fly(30, () => near.hp < near.maxHp);
    assert.ok(near.hp < near.maxHp, 'the second click digs, and the rock wears down');
});

await check('helm-click-into-empty-space-changes-nothing', async () => {
    const { w, s } = space();
    const foe = ship(s, w, { dx: 380, dy: -120 });
    const d = desk(w, s);
    ST.sim.setTarget(s, foe.id);
    goTo(s, portOf(w, s));
    const chosen = () => copy([s.target, s.rockTarget, s.nav, s.autopilot]);
    const before = chosen();
    for (const q of [[120, 700], [1300, 120], [720, 700]]) { assert.equal(d.names(q), null, 'there is nothing at ' + q); await d.click(q); }
    deq(chosen(), before, 'lock and course are still what the player chose');
    ST.sim.setTarget(s, 0);
    await d.click(d.at(foe), [120, 700]);
    assert.equal(s.target, 0, 'pulling the mouse away is no click');
    // whoever aims with the mouse shoots with the left button: in a fight a click must not change the lock
    const m = desk(w, s, 'mouse');
    const locks = async (alert) => { s.alert = alert; await m.click(m.at(foe)); return s.target; };
    deq([await locks(1), await locks(0)], [0, foe.id], 'in a fight the button of a mouse pilot is the trigger, in peace it picks');
    deq(page.errors, [], 'neither the picture nor the picking has reported an error in any of these checks');
});

// ---- recorded music and sounds ----------------------------------------------------------------------------------
const AUDIO = path.join(ROOT_DIR, 'ui/3d/startrader/v1/audio');
const LIST = JSON.parse(fs.readFileSync(path.join(AUDIO, 'manifest.json'), 'utf8'));

// A sound card that keeps still. gone: the files the server does not have. frames: every frame the music asks the page for.
function jukebox(gone = [], mode = 'recorded') {
    const clock = { ms: 0, next: 1, jobs: [] };
    const frames = [];
    const done = () => Promise.resolve();
    const J = load(['music-tracks', 'music', 'sfx-samples', 'music-recorded'], {
        Audio: function () {
            return thing({ currentTime: 0, readyState: 4, paused: true, duration: 60, canPlayType: () => 'probably', play() { this.paused = false; return done(); }, pause() { this.paused = true; } });
        },
        AudioContext: function () { return thing({ state: 'running', sampleRate: 48000, resume: done, suspend: done, close: done, get currentTime() { return clock.ms / 1000; } }); },
        AbortController, TextDecoder, Blob, performance: { now: () => clock.ms }, navigator: { userActivation: { hasBeenActive: true } },
        URL: { createObjectURL: () => 'blob:helm', revokeObjectURL: none }, addEventListener: none, removeEventListener: none, console: { warn: note, error: note }
    });
    const file = (name) => { if (gone.includes(name)) throw new Error('asset 404 ' + name); return new Uint8Array(fs.readFileSync(path.join(AUDIO, '..', name))).buffer; };
    J.models = { bytes: async (name) => file(name) };
    const host = thing({ ownerDocument: { createElement: (tag) => { if (tag === 'iframe') frames.push(tag); return element(tag); } } });
    const music = J.musicRecorded.create({
        host, volume: 0.6, mode: () => mode, label: '', title: '', timers: {
            now: () => clock.ms, setTimeout: (fn, ms) => { clock.jobs.push({ id: clock.next, at: clock.ms + (ms || 0), fn }); return clock.next++; },
            clearTimeout: (id) => { clock.jobs = clock.jobs.filter((x) => x.id !== id); }
        }
    });
    // lets the time pass; between two timers everything that was promised is kept
    const wait = async (ms) => {
        for (const end = clock.ms + ms; ; clock.jobs.shift().fn()) {
            for (let i = 0; i < 12; i++) await new Promise(setImmediate);
            const at = clock.jobs.sort((a, b) => a.at - b.at).length ? clock.jobs[0].at : Infinity;
            clock.ms = Math.max(clock.ms, Math.min(end, at));
            if (at > end) return;
        }
    };
    // a wish as the game sends it, with the key, the scale and the speed for the synthesiser, and a moment to answer it
    const ask = async (name) => { const ok = music.setSituation(name, Object.assign(J.musicTracks.paramsFor(SEED, 0, 'league', 1), { port: 'core' }), { immediate: true }); await wait(300); return ok; };
    const plays = () => [music.state().player, music.state().decks.filter((d) => d.phase === 'on').map((d) => d.key)];
    return { ask, plays, wait, frames };
}

// What the player expects to hear: the track of the situation or, at a turning point, the sting before it.
const SOUNDTRACK = {
    title: 'title', port_core: 'port-core', port_frontier: 'port-frontier', port_pirate: 'port-pirate', port_market: 'port-core', port_shipyard: 'port-core',
    port_outfitter: 'port-core', port_cantina: 'port-core', port_admin: 'port-core', port_map: 'port-core', cruise: 'cruise', deep_space: 'deep-space', approach: 'cruise',
    travel: 'cruise', tension: 'tension', combat: 'combat', combat_heavy: 'boss', victory: 'sting-win', hyper: 'hyper', win: 'sting-win', loss: 'sting-loss'
};

await check('helm-music-every-situation-has-its-recording', async () => {
    deq(Object.keys(SOUNDTRACK).sort(), ST.musicTracks.SITUATIONS.slice().sort(), 'the list of this check knows every situation of the game');
    // what a career asks for, from the title to the end
    const { w, s } = space();
    const wish = ([state, overlay, tab]) => ST.flowLogic.musicFor(state, overlay, w, s, ST.world.dock(w), { tab }).id;
    const asked = [['title'], ['newgame'], ['space'], ['hyper'], ['end', 'victory'], ['end', 'gameover'], ...['', 'market', 'shipyard', 'outfitter', 'cantina', 'admin', 'map', 'crew'].map((t) => ['hub', '', t])];
    asked.forEach((x) => assert.ok(SOUNDTRACK[wish(x)], x + ' asks for ' + wish(x)));
    const box = jukebox();
    for (const name of ST.musicTracks.SITUATIONS) {
        assert.ok(await box.ask(name), name + ' is known');
        const [player, heard] = box.plays();
        assert.ok(player === 'recorded' && heard.includes(SOUNDTRACK[name]), name + ' plays the recording ' + SOUNDTRACK[name] + ', heard: ' + player + ' ' + heard);
        await box.wait(4000);
    }
    deq([await box.ask('polka'), box.frames.length], [false, 0], 'an unknown word plays nothing, and the recordings never open the sandbox frame of the synthesiser');
});

await check('helm-music-a-missing-file-falls-back-to-the-synthesiser', async () => {
    const box = jukebox(['audio/' + LIST.music.cruise.file]);
    await box.ask('cruise');
    deq([box.plays()[0], box.frames.length], ['synth', 1], 'no file for the flight: the synthesiser plays in its frame');
    await box.ask('combat');
    deq(box.plays(), ['recorded', ['combat']], 'the fight has its recording');
    for (const other of [jukebox(['audio/manifest.json']), jukebox([], 'synth')]) {
        await other.ask('title');
        deq([other.plays()[0], other.frames.length], ['synth', 1], 'so it is without the list of the recordings, and for a player who likes the synthesiser better');
    }
});

await check('helm-sound-files-are-all-there-and-every-effect-can-be-heard', () => {
    const files = [...Object.values(LIST.music), ...Object.values(LIST.stings)].map((x) => x.file).concat(Object.values(LIST.sfx).flatMap((x) => x.files));
    const onDisk = fs.readdirSync(AUDIO, { recursive: true }).map((f) => f.split(path.sep).join('/')).filter((f) => f.endsWith('.ogg'));
    deq(files.slice().sort(), onDisk.sort(), 'the list names every file once and no other');
    files.forEach((f) => assert.equal(fs.readFileSync(path.join(AUDIO, f)).toString('latin1', 0, 4), 'OggS', f + ' is an Ogg file'));
    const known = ST.sfx.NAMES.concat(ST.sfx.LOOPS);
    Object.keys(LIST.sfx).forEach((name) => assert.ok(known.includes(name), 'the recording ' + name + ' belongs to an effect of the game'));
    known.forEach((name) => assert.ok(LIST.sfx[name] || ST.sfxRecipes.RECIPES[name], name + ' has a recording or a recipe'));
    // which event of a flight makes which sound is a matter of the music checks; here is what the screens play by name
    const played = new Set(MANIFEST.flatMap((name) => [...fs.readFileSync(path.join(ROOT_DIR, APP_DIR, name + '.js'), 'utf8').matchAll(/\bplay\((?:ctx, )?'([a-z_]+)'/g)].map((m) => m[1])));
    deq([played.size > 8, [...played].filter((name) => !known.includes(name))], [true, []], 'the screens play a good number of sounds, and none that nobody has made');
});

const print = (v) => crypto.createHash('sha1').update(JSON.stringify(v)).digest('hex').slice(0, 10);

// Taken from the modules of commit 7895b5837, the last one before the round of the living space (its first commit is cf9962e5b). A career goes on
// after an update: what its ports sell, who flies there and what waits in a system must not be dealt anew.
await check('helm-worlds-are-the-same-as-before-the-round', () => {
    const w = Object.assign(career(), { day: 3231 });
    const g = ST.world.galaxy(w);
    const docks = g.systems.slice(0, 12).flatMap((s) => ST.galaxy.dockables(s)).slice(0, 12);
    // Changed on purpose: the round added seven items. Six are prizes no shop sells, the mining laser is on the shelves; everything from before must
    // keep its place and its price.
    const shelves = docks.map((d) => ST.player.outfitterStock(w, d.id).map((x) => [x.id, x.price, x.available]));
    assert.equal(print(shelves.map((rows) => rows.filter((x) => x[0] !== 'mining_laser'))), '5c8e4c63a0', 'stream outfit: goods and prices of twelve outfitters');
    assert.ok(shelves.flat().some((x) => x[0] === 'mining_laser'), 'the new mining laser is for sale');
    assert.equal(print(g.systems.map((x, i) => ST.simTraffic.poiPlan(SEED, 0, i, 3231))), 'f1e7e39455', 'stream poi: wreck fields and storms of all systems');
    assert.equal(print(docks.map((d) => ST.events.rumour(w, d))), 'bb5bc37155', 'stream rumour: what twelve bars talk about');
    const s = ST.sim.create(w, { from: 'jump' });
    assert.equal(print(Array.from({ length: 40 }, (_, k) => ST.simTravel.roll(s, w, k + 1, 9000))), 'bcfded476b', 'stream travel: what meets the ship on forty trips');
    const seen = (e) => [e.role, e.hull, e.name, e.faction, Math.round(e.x), Math.round(e.y), Math.round(e.heading * 1e4)];
    assert.equal(print([s.ents.slice(1).map(seen), s.traffic.targets, s.traffic.queue.length, s.rng]), '4051f82f0d', 'the ships that fly about when the captain arrives');
});

summary();
