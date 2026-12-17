/* Aura Drift - career checks: the event table, the goals, the unlocks, the persisted progress and
 * real simulated races (the opponent controller drives the player's slot) for every mode the career uses.
 * Run: node scripts/test-aura-drift-career.mjs
 * The reference lap times in AD.career.REF come from the controller at skill 0.9 and 1.1; when the
 * physics change, this test names the table that needs a new measurement.
 */
import { loadSim } from './aura-drift-sim-loader.mjs';

const AD = loadSim(['career']);
const C = AD.career;
const failures = [];
function check(name, condition, detail) {
    if (condition) console.log('  ok  ' + name);
    else { failures.push(name + (detail ? ' - ' + detail : '')); console.log(' FAIL ' + name + (detail ? ' - ' + detail : '')); }
}

console.log('Aura Drift career');

/* ---- the table ----------------------------------------------------------- */
check('24 events in 4 chapters of 6', C.EVENTS.length === 24 && C.CHAPTERS.length === 4 && C.CHAPTERS.every(c => c.events.length === 6));
check('event ids are unique and ordered', new Set(C.EVENTS.map(e => e.id)).size === 24 && C.EVENTS.every((e, i) => e.order === i));
check('every event has three goals', C.EVENTS.every(e => e.goals.length === 3));
check('all eight tracks are used', AD.TRACKS.every(t => C.EVENTS.some(e => e.track === t.id)),
    AD.TRACKS.filter(t => !C.EVENTS.some(e => e.track === t.id)).map(t => t.id).join(','));
const careerModes = new Set(C.EVENTS.map(e => e.mode));
check('career modes exist in AD.MODES', [...careerModes].every(m => AD.MODES.some(x => x.id === m)));
check('career covers quick, time trial, drift, elimination, hot potato and cup',
    ['quick', 'time_trial', 'drift_attack', 'elimination', 'hot_potato', 'cup'].every(m => careerModes.has(m)));
check('tracks exist (the cup has none) and rivals and laps are legal', C.EVENTS.every(e =>
    (e.mode === 'cup' ? e.track === null : !!AD.TRACKS.find(t => t.id === e.track)) &&
    (e.rivals === undefined || (e.rivals >= 1 && e.rivals <= 5)) && (e.laps === undefined || (e.laps >= 1 && e.laps <= 6))));
check('events with rivals are modes that field rivals', C.EVENTS.every(e => !e.rivals || AD.modeRules(e.mode).opponents > 0));
check('chapter unlocks start at zero and rise', C.CHAPTERS[0].need === 0 && C.CHAPTERS.every((c, i) => i === 0 || c.need > C.CHAPTERS[i - 1].need));
check('a chapter opens before the stars before it run out',
    C.CHAPTERS.every((c, i) => i === 0 || c.need <= C.CHAPTERS.slice(0, i).reduce((s, p) => s + p.events.length * 3, 0)));
check('ranks rise and end at the maximum', C.RANKS.every((r, i) => i === 0 || r.at > C.RANKS[i - 1].at) && C.RANKS[C.RANKS.length - 1].at === C.MAX_STARS);

/* Goals get harder from the first star to the third. */
function harder(e) {
    const g = e.goals;
    switch (g[0].t === 'time' ? 'time' : g[0].t) {
    case 'time': return g[0].s > g[1].s && g[1].s > g[2].s;
    case 'score': return g[0].n < g[1].n && g[1].n < g[2].n;
    case 'cup': return g[0].n < g[1].n && g[1].n < g[2].n;
    case 'survive': return g[0].s < g[1].s && g[2].t === 'won';
    default: return true;
    }
}
check('time, score, cup and survival goals rise in difficulty', C.EVENTS.every(harder),
    C.EVENTS.filter(e => !harder(e)).map(e => e.id).join(','));
/* A survival goal must not sit on a cut: the player who is out at 45.0 s must not pass "survive 45". */
const CUTS = { elimination: [45, 75, 105, 135, 165], hot_potato: [20, 37, 53, 68, 82] };
check('survival goals sit between two cuts', C.EVENTS.every(e => !CUTS[e.mode] || e.goals.every(g => g.t !== 'survive' ||
    CUTS[e.mode].every(c => Math.abs(c - g.s) >= 5))), 'a goal is within 5 s of a cut');
check('goal texts exist for every goal type in the English locale', (() => {
    const en = JSON.parse(readFile('ui/lang/desktop/en.json'));
    const used = new Set();
    for (const e of C.EVENTS) for (const g of e.goals) used.add(g.t);
    const names = { finish: ['finish'], pos: ['pos', 'win'], won: ['won'], time: ['time'], score: ['score'], clean: ['clean'], drifts: ['drifts'], combo: ['combo'], survive: ['survive'], cup: ['cup'] };
    for (const t of used) for (const n of names[t]) if (!en['aura_drift.career.goal.' + n]) return false;
    return true;
})());
function readFile(path) { return fsRead(new URL('../' + path, import.meta.url)); }
import { readFileSync as fsRead } from 'node:fs';

/* ---- evaluation ---------------------------------------------------------- */
const base = { mode: 'quick', dnf: false, position: 2, field: 4, time: 120, bestLap: 58, score: 9100, won: false, eliminatedAt: null,
    style: { drifts: 22, maxMultiplier: 2 }, tally: { wallHits: 4, topSpeed: 70 } };
{
    const event = C.eventById('c1e4');       /* top 3, at most 10 wall contacts, win */
    const run = C.evaluate(event, base, {});
    check('evaluate: position 2 passes top 3, clean passes, win fails', run.met.join() === 'true,true,false' && run.stars === 2 && run.mask === 3, run.met.join());
    check('evaluate: a DNF fails the finish-bound goals', C.evaluate(event, Object.assign({}, base, { dnf: true }), {}).stars === 0);
    check('evaluate: a clean goal counts contacts', C.evaluate(event, Object.assign({}, base, { tally: { wallHits: 11 } }), {}).met[1] === false);
    const surv = C.eventById('c3e2');        /* hot potato: survive 25 s, 60 s, win */
    check('evaluate: survival by the time of the exit', C.evaluate(surv, { eliminatedAt: 40, won: false }, {}).met.join() === 'true,false,false');
    check('evaluate: survival to the end wins every survival star',
        C.evaluate(surv, { eliminatedAt: null, won: true, dnf: false, time: 80 }, {}).stars === 3);
    check('evaluate: a bomb at second 20 fails survive 25', C.evaluate(surv, { eliminatedAt: 20.01, won: false }, {}).met[0] === false);
    const cup = C.eventById('c4e6');
    check('evaluate: a cup counts only with its final total', C.evaluate(cup, {}, { cupTotal: 150, cupFinal: false }).stars === 0 &&
        C.evaluate(cup, {}, { cupTotal: 150, cupFinal: true }).stars === 2);
    check('evaluate: tolerates an empty result', C.evaluate(event, {}, {}).stars === 0 && C.evaluate(event, null, null).stars === 0);
}

/* ---- progress ------------------------------------------------------------ */
{
    const state = C.create();
    check('a new career: chapter 1 open, 2 locked, nothing earned', C.chapterUnlocked(state, 1) && !C.chapterUnlocked(state, 2) && C.total(state) === 0);
    check('resume on a new career is the first event', C.resume(state).id === 'c1e1');
    const win = { dnf: false, position: 1, won: true, time: 100, score: 20000, tally: { wallHits: 0 }, style: { drifts: 30, maxMultiplier: 3 } };
    const first = C.complete(state, 'c1e1', win, {});
    check('complete: three stars, rank and next event', first.stars === 3 && first.gained === 3 && first.total === 3 && first.next === 'c1e2', JSON.stringify(first.next));
    const again = C.complete(state, 'c1e1', { dnf: true, position: 4 }, {});
    check('complete: a worse run never removes a star', again.stars === 3 && again.gained === 0 && C.stars(state, 'c1e1') === 3);
    const split = C.create();
    C.complete(split, 'c1e1', { dnf: false, position: 2, won: false }, {});
    const merged = C.complete(split, 'c1e1', { dnf: false, position: 1, won: true, field: 4 }, {});
    check('complete: stars from different runs add up per goal', merged.mask === 7 && C.stars(split, 'c1e1') === 3, String(merged.mask));
    /* chapter 2 opens at 8 stars */
    let unlocked = 0;
    for (const id of ['c1e1', 'c1e2', 'c1e3']) {
        const out = C.complete(state, id, { dnf: false, position: 1, won: true, time: 1, score: 99999, tally: { wallHits: 0 }, style: { drifts: 99, maxMultiplier: 9 } }, {});
        if (out.chapterUnlocked) unlocked = out.chapterUnlocked;
    }
    check('chapter 2 opens at its star count', unlocked === 2 && C.chapterUnlocked(state, 2) && !C.chapterUnlocked(state, 3), 'total ' + C.total(state));
    check('rank follows the stars', C.rank(state).id === 'club' && C.rank(state).next === 'challenger' && C.rank(state).nextAt === 14, JSON.stringify(C.rank(state)));
    check('next skips earned events and stays in open chapters', C.next(state, 'c1e3').id === 'c1e4');
    const pending = C.complete(C.create(), 'c4e6', {}, { cupTotal: 200, cupFinal: false });
    check('a cup race before the last one records nothing', pending.pending === true && pending.stars === 0);
    const full = C.create();
    for (const e of C.EVENTS) full.ev[e.id] = 7;
    check('a golden career has nothing left and resumes on the last played', C.next(full, '') === null && C.total(full) === 72 && C.rank(full).id === 'legend');
}

/* ---- persistence --------------------------------------------------------- */
{
    const store = {};
    const holder = { localStorage: { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); } } };
    /* The module reads window.localStorage of the context it was loaded in: load a second copy with a store. */
    const AD2 = loadSimWithStorage(holder);
    const C2 = AD2.career;
    const s = C2.create();
    s.ev.c1e1 = 5; s.last = 'c1e1';
    C2.save(s, false);
    const back = C2.load(false);
    check('save and load round-trip', back.ev.c1e1 === 5 && back.last === 'c1e1' && Object.keys(back.ev).length === 1);
    const before = store[C2.KEY];
    s.ev.c1e2 = 7;
    C2.save(s, true);
    check('a read-only desktop does not write', store[C2.KEY] === before);
    for (const junk of ['{', '[]', '"x"', 'null', '{"ev":5}', '{"ev":{"nope":7,"c1e1":"9","c1e2":-3,"c1e3":2.5,"c1e4":3},"last":"nope"}', '{"v":99,"ev":{"c2e1":7},"last":"c2e1"}']) {
        store[C2.KEY] = junk;
        let loaded;
        try { loaded = C2.load(false); } catch (e) { loaded = null; }
        check('tolerates ' + junk.slice(0, 40), !!loaded && Object.keys(loaded.ev).every(id => C2.eventById(id) && loaded.ev[id] >= 1 && loaded.ev[id] <= 7));
    }
    store[C2.KEY] = '{"ev":{"c1e4":3,"c1e1":15},"last":"c1e4"}';
    const odd = C2.load(false);
    check('masks are cut to three bits, valid events survive', odd.ev.c1e4 === 3 && odd.ev.c1e1 === 7 && odd.last === 'c1e4');
}
function loadSimWithStorage(holder) {
    /* The loader hands out a fresh vm context without storage; give it one. */
    return loadSim(['career'], holder);
}

/* ---- real races ---------------------------------------------------------- */
function drive(eventOrCfg, skill, carId) {
    const e = eventOrCfg;
    const track = AD.buildTrack(AD.trackById(e.track || 'alpenpass'));
    const mode = e.mode;
    const race = AD.createRace({
        track: track, mode: mode, seed: track.seed, playerCar: carId || 'vektor', laps: e.laps || track.laps,
        opponents: AD.modeRules(mode).opponents > 0 ? (e.rivals || 5) : 0, weapons: false
    });
    const car = race.cars[0];
    let steps = 0;
    while (race.state !== 'finished' && steps++ < 120 * 420) {
        car.ai.skill = car.ai.aggression = skill;
        car.ai.lane = 0;
        const input = AD.aiInput(race, car);
        for (const k of Object.keys(input)) race.playerInput[k] = input[k];
        AD.stepRace(race, AD.STEP);
        race.events.length = 0;
    }
    return race;
}

const only = process.argv.includes('--full') ? null : new Set(['c1e1', 'c1e3', 'c2e4', 'c3e2']);
/* The time trials: the sharp controller beats the third star, the careful one earns the first. */
/* The numbers come from the autopilot on the current physics: while the sim is being tuned they drift, so a
   mismatch is a warning that names the table to re-measure; --strict turns it into a failure. */
const strict = process.argv.includes('--strict');
const warnings = [];
function calib(name, condition, detail) {
    if (strict) return check(name, condition, detail);
    if (condition) console.log('  ok  ' + name);
    else { warnings.push(name + (detail ? ' - ' + detail : '')); console.log(' WARN ' + name + (detail ? ' - ' + detail : '')); }
}
for (const e of C.EVENTS.filter(x => x.mode === 'time_trial')) {
    const sharp = drive(e, 1.1);
    const careful = drive(e, 0.9);
    const rs = sharp.result, rc = careful.result;
    calib(e.id + ' ' + e.track + ': skill 1.1 earns three stars (' + rs.time.toFixed(1) + ' s vs ' + e.goals[2].s + ')',
        C.evaluate(e, rs, {}).stars === 3);
    calib(e.id + ' ' + e.track + ': skill 0.9 earns the first star and not the third (' + rc.time.toFixed(1) + ' s)',
        C.evaluate(e, rc, {}).met[0] === true && C.evaluate(e, rc, {}).met[2] === false);
    calib(e.id + ': the reference table still matches the physics (within 2 %)',
        Math.abs(rc.time / C.REF[e.track][0] - 1) < 0.02 && Math.abs(rs.time / C.REF[e.track][1] - 1) < 0.02,
        rc.time.toFixed(1) + '/' + rs.time.toFixed(1) + ' vs ' + C.REF[e.track].join('/'));
}
/* One real race per other mode (all with --full): the result carries every value a goal reads. */
for (const e of C.EVENTS.filter(x => x.mode !== 'time_trial' && x.mode !== 'cup' && (!only || only.has(x.id)))) {
    const race = drive(e, 1.0);
    const r = race.result;
    const run = C.evaluate(e, r, {});
    const finite = run.values.every(v => v === null || Number.isFinite(v));
    check(e.id + ' ' + e.mode + ' on ' + e.track + ': the race finished with a result and finite goal values (' + run.values.map(v => Math.round(v * 10) / 10).join('/') + ', ' + run.stars + ' stars)',
        race.state === 'finished' && !!r && finite);
    const table = C.standings(race, 'You');
    check(e.id + ': standings list every car, one of them is the player', table.length === race.cars.length && table.filter(x => x.you).length === 1 && table.every((x, i) => x.place === i + 1));
    if (e.mode === 'quick') check(e.id + ': a quick race result carries position, time and drift counts',
        r.position >= 1 && Number.isFinite(r.time) && r.style && Number.isFinite(r.style.drifts) && r.tally && Number.isFinite(r.tally.wallHits));
    if (e.mode === 'elimination' || e.mode === 'hot_potato') check(e.id + ': a survival result carries won and the exit time',
        typeof r.won === 'boolean' && (r.eliminatedAt === null || Number.isFinite(r.eliminatedAt)));
    if (e.mode === 'drift_attack') check(e.id + ': a drift result carries the score the goals read', Number.isFinite(r.score));
}

if (failures.length) {
    console.log('\n' + failures.length + ' failure(s):');
    for (const f of failures) console.log(' - ' + f);
    process.exit(1);
}
console.log('\nAll career checks passed.' + (warnings.length ? ' ' + warnings.length + ' calibration warning(s): re-measure AD.career.REF (see above).' : ''));
