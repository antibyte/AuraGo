// StarTrader music and sound-effect suite (WP-L). Loads the real modules in vm sandboxes with a fake AudioContext, a fake frame and fake timers.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const appDir = path.join(root, 'ui/js/desktop/apps/startrader');
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');
let failed = false;

const CORE_GLOBALS = ['console', 'Math', 'JSON', 'Number', 'String', 'Boolean', 'Array', 'Object', 'Map', 'Set', 'Date', 'Uint8Array', 'Uint16Array', 'Int16Array', 'Uint32Array', 'Float32Array', 'Float64Array'];

function coreSandbox() {
    const box = {};
    for (const name of CORE_GLOBALS) box[name] = globalThis[name];
    return box;
}

function load(box, files) {
    vm.createContext(box);
    box.globalThis = box;
    for (const file of files) vm.runInContext(fs.readFileSync(path.join(appDir, file + '.js'), 'utf8'), box, { filename: file + '.js' });
    return box.StarTrader;
}

const tracks = load(coreSandbox(), ['core', 'rng', 'music-tracks']);

function check(name, fn) {
    try {
        const r = fn();
        if (r && typeof r.then === 'function') return r.then(() => console.log('PASS ' + name), e => { failed = true; console.log('FAIL ' + name + '\n' + (e && e.stack || e)); });
        console.log('PASS ' + name);
    } catch (e) {
        failed = true;
        console.log('FAIL ' + name + '\n' + (e && e.stack || e));
    }
    return null;
}

const T = tracks.musicTracks;
const params = (seed = 'seed', g = 1, a = 'league') => T.paramsFor(seed, g, a);
const json = v => JSON.stringify(v);
const BRIGHT = ['major', 'lydian', 'mixolydian', 'major:pentatonic'];
const DARK = ['minor', 'dorian', 'phrygian', 'harmonic:minor', 'minor:pentatonic', 'phrygian:dominant'];
const archetypes = Object.keys(T.ARCHETYPES);

// ---------------------------------------------------------------- music-tracks

check('tracks-situations-complete', () => {
    assert.equal(T.SITUATIONS.length, 21);
    assert.equal(archetypes.length, 11);
    for (const s of T.SITUATIONS) {
        const code = T.build(s, params());
        assert.ok(code.startsWith('setcpm('), s);
        assert.ok(code.includes('stack(') && code.includes('arrange('), s);
    }
});

check('tracks-params-deterministic', () => {
    for (const a of archetypes) {
        assert.equal(json(params('x', 5, a)), json(params('x', 5, a)));
        const p = params('x', 5, a);
        assert.equal(json(JSON.parse(json(p))), json(p));
    }
    assert.notEqual(json(params('x', 5)), json(params('y', 5)));
    assert.equal(params('x', 5, 'nonsense').archetype, 'frontier');
    assert.equal(params('x', 5, '').archetype, 'frontier');
});

check('tracks-params-ranges', () => {
    for (let g = 0; g < 64; g++) for (const a of archetypes) {
        const p = params('range-' + g, g, a);
        assert.ok(T.ROOTS.includes(p.root) && !p.root.includes('#'));
        assert.ok(T.MODES.includes(p.mode));
        assert.ok(T.TIMBRES.includes(p.lead) && T.TIMBRES.includes(p.pad));
        assert.ok(p.lpfLo < p.lpfHi && Number.isInteger(p.lpfLo) && Number.isInteger(p.lpfHi));
        assert.ok(p.room >= 0.1 && p.room <= 0.85);
        assert.equal(p.prog.length, 8);
        assert.equal(p.prog[0], 0);
        assert.ok(p.prog.every(d => Number.isInteger(d) && d >= 0 && d <= 6));
        assert.equal(p.prog2.length, 8);
        assert.ok(p.prog2.every(d => Number.isInteger(d) && d >= 0 && d <= 6));
        assert.ok(p.motif2.length === 8 && p.motif2[0] === 0 && p.motif2.filter(d => d >= 0).length >= 5);
        assert.ok(Number.isInteger(p.groove) && p.groove >= 0 && p.groove <= 3);
        assert.equal(p.motif.length, 8);
        assert.equal(p.motif[0], 0);
        assert.ok(p.motif.filter(d => d >= 0).length >= 5);
        assert.ok(p.motif.every(d => Number.isInteger(d) && d >= -1 && d <= 7));
        assert.ok(p.arp.length === 8 && p.arp.every(d => Number.isInteger(d) && d >= 0 && d <= 9));
        assert.equal(p.master, 1);
        for (const s of g < 6 ? T.SITUATIONS : []) {
            const cpm = Number(/^setcpm\(([0-9.]+)\)/.exec(T.build(s, p))[1]);
            assert.ok(cpm >= 14 && cpm <= 44, s + ' ' + cpm);
        }
    }
});

check('tracks-archetype-variety', () => {
    const codes = new Set(archetypes.map(a => T.build('cruise', params('variety', 7, a))));
    assert.ok(codes.size >= 10, 'distinct cruise codes: ' + codes.size);
});

check('tracks-galaxy-variety', () => {
    for (const a of ['league', 'frontier']) {
        const triples = new Set();
        for (let g = 0; g < 64; g++) { const p = params('galaxies', g, a); triples.add(p.root + '|' + p.mode + '|' + p.cpm); }
        assert.ok(triples.size >= 48, a + ' distinct triples: ' + triples.size);
    }
});

function balanced(code) {
    const text = code.replaceAll('=>', '  ');
    const open = { '(': ')', '[': ']', '<': '>' };
    const stack = [];
    for (const ch of text) {
        if (open[ch]) stack.push(open[ch]);
        else if (ch === ')' || ch === ']' || ch === '>') { if (stack.pop() !== ch) return false; }
    }
    return stack.length === 0 && (text.match(/"/g) || []).length % 2 === 0;
}

check('tracks-no-unresolved-tokens', () => {
    for (const a of archetypes) for (const s of T.SITUATIONS) {
        const code = T.build(s, params('tokens', 3, a));
        assert.ok(!code.includes('{{') && !code.includes('}}'));
        assert.ok(Buffer.byteLength(code) <= 12288, s);
        assert.ok(!code.includes('\r'));
        assert.ok(balanced(code), s + ' unbalanced');
    }
});

check('tracks-dialect-allowlist', () => {
    const calls = new Set(['setcpm', 'stack', 'arrange', 's', 'n', 'scale', 'struct', 'every', 'lastOf', 'degradeBy', 'swingBy', 'add', 'fast', 'slow', 'gain', 'room', 'lpf', 'delay', 'delayfeedback', 'attack', 'decay', 'sustain', 'release', 'pan', 'orbit', 'unison', 'hpf', 'range', 'crush']);
    const sounds = new Set(['bd', 'sd', 'hh', 'oh', 'cp', 'white', 'pink', 'sine', 'triangle', 'square', 'sawtooth', 'supersaw', 'pulse']);
    for (const a of archetypes) for (const s of T.SITUATIONS) {
        const code = T.build(s, params('dialect', 9, a));
        for (const m of code.matchAll(/([A-Za-z_][A-Za-z0-9_]*)\s*\(/g)) assert.ok(calls.has(m[1]), s + ' calls ' + m[1]);
        for (const m of code.matchAll(/\bs\("([^"]*)"\)/g)) for (const tok of m[1].match(/[a-z]+/g) || []) assert.ok(sounds.has(tok), s + ' sound ' + tok);
        for (const m of code.matchAll(/\bn\("([^"]*)"\)/g)) assert.match(m[1], /^[0-9~ <>[\],*]*$/, s);
    }
});

check('tracks-mode-overrides', () => {
    const withMode = mode => Object.assign(params('modes', 2, 'league'), { mode });
    for (const mode of T.MODES) {
        const p = withMode(mode);
        const scaleOf = s => new RegExp(p.root + '3:([a-z:]+)"').exec(T.build(s, p))[1];
        assert.ok(BRIGHT.includes(scaleOf('win')), 'win ' + mode);
        assert.ok(DARK.includes(scaleOf('loss')), 'loss ' + mode);
        assert.equal(scaleOf('port_pirate'), 'phrygian');
        assert.ok(!BRIGHT.includes(scaleOf('tension')), 'tension ' + mode);
        if (BRIGHT.includes(mode)) assert.equal(scaleOf('win'), mode);
        if (DARK.includes(mode)) assert.equal(scaleOf('loss'), mode);
        if (BRIGHT.includes(mode)) assert.equal(scaleOf('tension'), 'dorian');
    }
});

check('tracks-gain-master', () => {
    for (const s of T.SITUATIONS) {
        const full = T.build(s, params('gain', 4, 'empire'));
        const half = T.build(s, Object.assign(params('gain', 4, 'empire'), { master: 0.5 }));
        const re = /\b\d\.\d{3}\b/g;
        const a = full.match(re), b = half.match(re);
        assert.ok(a && a.length === b.length && a.length > 0, s);
        assert.equal(full.replace(re, '#'), half.replace(re, '#'), s);
        a.forEach((v, i) => assert.ok(Math.abs(Number(v) / 2 - Number(b[i])) <= 0.0006, s + ' ' + v + ' ' + b[i]));
        const zero = T.build(s, Object.assign(params('gain', 4, 'empire'), { master: 0 }));
        assert.ok((zero.match(re) || []).every(v => Number(v) === 0), s);
    }
});

check('tracks-bad-params-throw', () => {
    assert.throws(() => T.build('nope', params()));
    assert.throws(() => T.build('cruise', Object.assign(params(), { root: 'c#' })));
    assert.throws(() => T.build('cruise', Object.assign(params(), { root: 'h' })));
    assert.throws(() => T.build('cruise', Object.assign(params(), { lead: 'banjo' })));
    assert.throws(() => T.build('cruise', Object.assign(params(), { mode: 'locrian' })));
    assert.throws(() => T.build('cruise', Object.assign(params(), { cpm: NaN })));
    assert.throws(() => T.build('cruise', Object.assign(params(), { prog: [0, 1, 2, 9] })));
    assert.throws(() => T.build('cruise', Object.assign(params(), { motif: [0, 1, 2] })));
    assert.throws(() => T.build('cruise', null));
});

check('tracks-port-and-flight-situation', () => {
    assert.equal(T.portSituation({ clan: 'g0-c1', tech: 9 }), 'port_pirate');
    assert.equal(T.portSituation({ clan: null, tech: 6 }), 'port_core');
    assert.equal(T.portSituation({ clan: null, tech: 5 }), 'port_frontier');
    assert.equal(T.flightSituation({ jump: { charge: 0.1 }, alert: 1 }), 'hyper');
    assert.equal(T.flightSituation({ jump: { charge: 0 }, alert: 0.6 }), 'combat');
    assert.equal(T.flightSituation({ jump: null, alert: 0.25 }), 'tension');
    assert.equal(T.flightSituation({ jump: null, alert: 0.24 }), 'cruise');
});

// ---------------------------------------------------------------- arrangements

function arrangeTotals(code) {
    return code.split('\n').filter(l => l.trim().startsWith('arrange(')).map(l => [...l.matchAll(/\[(\d+), /g)].reduce((a, m) => a + Number(m[1]), 0));
}
const stepsText = m => m.map(d => (d < 0 ? '~' : String(d))).join(' ');
const withPort = (sit, p, i) => (sit.startsWith('port_') ? Object.assign(p, { port: ['core', 'frontier', 'pirate'][i % 3] }) : p);

check('tracks-arrangement-three-minutes', () => {
    let n = 0;
    for (const a of archetypes) for (const sit of T.SITUATIONS) {
        const p = withPort(sit, params('arr-' + a, 4, a), n++);
        const code = T.build(sit, p), plan = T.plan(sit, p);
        const cpm = Number(/^setcpm\(([0-9.]+)\)/.exec(code)[1]);
        assert.equal(cpm, plan.cpm, sit);
        const totals = arrangeTotals(code);
        assert.ok(totals.length >= 3, sit + ' roles ' + totals.length);
        assert.ok(totals.every(t => t === totals[0]), sit + ' every role runs the same length: ' + totals);
        assert.equal(totals[0], plan.cycles, sit);
        assert.ok(totals[0] * 60 / cpm >= T.MIN_SECONDS, sit + ' repeats after ' + (totals[0] * 60 / cpm).toFixed(0) + ' s');
        assert.ok(plan.seconds >= T.MIN_SECONDS, sit);
        assert.ok(new Set(plan.form).size >= 5, sit + ' sections ' + plan.form);
        assert.ok(plan.sections >= 18, sit);
        // two motifs, and the eight chords of both progressions
        assert.ok(code.includes('n("' + stepsText(p.motif) + '")'), sit + ' first motif');
        assert.ok(code.includes('n("' + stepsText(p.motif2) + '")'), sit + ' second motif');
        assert.ok(code.includes('<[' + p.prog[0] + ',' + (p.prog[0] + 2) + ',' + (p.prog[0] + 4) + ']') || !code.includes('xpad'), sit + ' chords');
        // drums fill every four or eight bars wherever there are drums
        if (code.includes('const xsnr2')) assert.ok(code.includes('lastOf(4,') && code.includes('lastOf(8,'), sit + ' snare fill');
        if (code.includes('const xkick2')) assert.ok(code.includes('lastOf(8,'), sit + ' kick fill');
    }
});

check('tracks-arrangement-layers-come-and-go', () => {
    for (const sit of T.SITUATIONS) {
        const p = withPort(sit, params('layers', 2, 'league'), 0);
        const code = T.build(sit, p);
        const lines = code.split('\n').filter(l => l.trim().startsWith('arrange('));
        const silent = lines.filter(l => l.includes('silence')).length;
        assert.ok(lines.some(l => l.includes('silence')) || lines.length < 4, sit + ' some layer rests for a while');
        const pads = (lines[0].match(/\[\d+, x[a-z0-9]+\]/g) || []);
        assert.ok(new Set(pads.map(x => x.replace(/^\[\d+, /, ''))).size >= 2, sit + ' the pad changes between sections (' + silent + ')');
    }
});

check('tracks-system-variety', () => {
    for (const a of ['league', 'pirate', 'theocracy']) {
        for (const sit of T.SITUATIONS) {
            const codes = new Set();
            for (let sys = 0; sys < 8; sys++) codes.add(T.build(sit, withPort(sit, T.paramsFor('sysvar', 3, a, sys), 1)));
            assert.ok(codes.size >= 6, a + ' ' + sit + ' distinct systems ' + codes.size);
        }
        const one = T.paramsFor('sysvar', 3, a, 1), two = T.paramsFor('sysvar', 3, a, 2);
        assert.equal(one.root, two.root, 'the faction keeps its key');
        assert.equal(one.mode, two.mode);
        assert.equal(json(one.prog.slice(0, 4)), json(two.prog.slice(0, 4)), 'and the first four chords');
        assert.equal(json(T.paramsFor('sysvar', 3, a, 1)), json(one), 'a system is deterministic');
    }
});

check('tracks-port-type-colours', () => {
    const base = params('colour', 1, 'league');
    for (const sit of ['port_market', 'port_shipyard', 'port_outfitter', 'port_cantina', 'port_admin', 'port_map']) {
        const codes = ['core', 'frontier', 'pirate'].map(port => T.build(sit, Object.assign({}, base, { port })));
        assert.equal(new Set(codes).size, 3, sit);
        assert.ok(/:phrygian"/.test(codes[2]), sit + ' pirate port is phrygian');
    }
    assert.throws(() => T.build('port_market', Object.assign({}, base, { port: 'moon' })));
});

// The vendored Strudel engine itself evaluates every generated piece and sounds in every sampled bar.
async function strudelEnv() {
    const mk = () => new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => '' : mk()), apply: () => mk(), construct: () => mk(), set: () => true });
    const box = { console: { log: () => {}, warn: () => {}, error: () => {}, info: () => {}, debug: () => {} }, navigator: { userAgent: 'x' }, document: mk() };
    for (const name of ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'queueMicrotask', 'performance', 'TextEncoder', 'TextDecoder', 'URL', 'structuredClone', 'EventTarget', 'Event', 'CustomEvent']) if (globalThis[name] !== undefined) box[name] = globalThis[name];
    box.window = box; box.globalThis = box; box.self = box;
    box.addEventListener = () => {}; box.removeEventListener = () => {}; box.dispatchEvent = () => true;
    vm.createContext(box);
    vm.runInContext(read('ui/js/vendor/strudel/strudel.js') + '\n;globalThis.__strudel = strudel;', box, { filename: 'strudel.js' });
    const s = box.__strudel;
    await s.evalScope(s);
    const errors = [];
    const repl = s.repl({ onSchedule() {}, getTime: () => 0, transpiler: s.transpiler, onEvalError: e => errors.push(String(e && e.message)) });
    return { repl, errors };
}

await check('tracks-strudel-evaluates-everything', async () => {
    const env = await strudelEnv();
    let count = 0;
    for (const a of ['league', 'pirate']) for (const sit of T.SITUATIONS) {
        const p = withPort(sit, params('real-' + a, 6, a), count);
        const code = T.build(sit, p), plan = T.plan(sit, p);
        env.errors.length = 0;
        if (count === 0) { await env.repl.evaluate(code, false); assert.deepEqual(env.errors, [], sit + ' ' + a); }
        await env.repl.evaluate(code + '.late(7)', false);   // the way the player starts a track
        assert.deepEqual(env.errors, [], sit + ' ' + a + ' with late');
        const pat = env.repl.scheduler.pattern;
        let events = 0, silentBars = 0;
        let bars = 0;
        for (let c = 3; c < plan.cycles; c += 16) {
            const n = pat.queryArc(c, c + 1).length;
            events += n;
            bars++;
            if (n === 0) silentBars++;
        }
        assert.ok(events > 50, sit + ' ' + a + ' events ' + events);
        assert.ok(silentBars <= Math.ceil(bars * 0.2), sit + ' ' + a + ' silent bars ' + silentBars + ' of ' + bars);
        count++;
    }
    assert.equal(count, 2 * T.SITUATIONS.length);
});

await check('tracks-strudel-arrangement-repeats-after-its-length', async () => {
    const env = await strudelEnv();
    const sit = 'port_market';
    const p = params('period', 5, 'union');
    const plan = T.plan(sit, p);
    // the random thinning (degradeBy) differs between passes, so it is taken out: the notes of a second pass must equal the first
    await env.repl.evaluate(T.build(sit, p).replace(/\.degradeBy\([^)]*\)/g, ''), false);
    const pat = env.repl.scheduler.pattern;
    const sig = c => pat.queryArc(c, c + 1).filter(h => h.value.note !== undefined).map(h => h.value.s + h.value.note + '@' + h.whole.begin.valueOf().toFixed(3)).sort().join();
    const strip = (c, k) => sig(c).split(',').map(x => x.replace(/@[0-9.]+/, '')).join();
    let same = 0;
    for (let c = 0; c < plan.cycles; c += 5) {
        if (strip(c, 0) === strip(c + plan.cycles, 0)) same++;
    }
    assert.equal(same, Math.ceil(plan.cycles / 5), 'the second pass plays what the first played');
    let shifted = 0;
    for (let c = 0; c < plan.cycles; c += 5) if (strip(c, 0) !== strip(c + 8, 0)) shifted++;
    assert.ok(shifted >= 8, 'the arrangement does not repeat every eight bars: ' + shifted);
});

// ---------------------------------------------------------------- what the screen asks for

const FL = load(coreSandbox(), ['core', 'rng', 'music-tracks', 'flow-logic']);
FL.world = { dock: w => w.dock, diplo: () => ({}) };
FL.diplomacy = { ownerKey: () => 'g0-f1' };
FL.factions = { get: () => ({ kind: 'major', archetype: 'republic' }) };
const LF = FL.flowLogic;
const dockOf = (tech, clan) => ({ id: 'd', tech, clan: clan || null });
const worldAt = (dock, s = 5) => ({ seed: 'm', loc: { g: 0, s }, dock });
function simOf(o = {}) {
    const ents = [{ x: 0, y: 0 }].concat((o.hostiles || []).map(d => ({ x: d, y: 0, stance: 'hostile', disabled: 0, ai: { state: 'attack', target: 1 } })));
    return { alert: o.alert || 0, jump: o.jump || null, travel: o.travel, ents, bodies: o.bodies || [{ x: 5000, y: 0, r: 300, land: 400, dock: true }] };
}
const pick = (state, overlay, sim, dock, tab) => { const m = LF.musicFor(state, overlay, worldAt(dock || dockOf(7)), sim, dock || null, { tab }); return m && m.id; };

check('flow-music-hub-tabs', () => {
    const want = { market: 'port_market', shipyard: 'port_shipyard', outfitter: 'port_outfitter', cantina: 'port_cantina', admin: 'port_admin', map: 'port_map' };
    for (const [tab, id] of Object.entries(want)) assert.equal(pick('hub', null, null, dockOf(7), tab), id, tab);
    assert.equal(pick('hub', null, null, dockOf(7), 'status'), 'port_core');
    assert.equal(pick('hub', null, null, dockOf(3), 'status'), 'port_frontier');
    assert.equal(pick('hub', null, null, dockOf(3, 'g0-c1'), 'status'), 'port_pirate');
    assert.equal(pick('hub', null, null, dockOf(7), undefined), 'port_core');
    assert.equal(pick('hub', 'pause', null, dockOf(7), 'cantina'), 'port_cantina', 'an overlay does not change the room');
    const m = LF.musicFor('hub', null, worldAt(dockOf(3, 'g0-c1')), null, dockOf(3, 'g0-c1'), { tab: 'market' });
    assert.equal(m.params.port, 'pirate');
    assert.equal(LF.musicFor('hub', null, worldAt(dockOf(7)), null, dockOf(7), { tab: 'market' }).params.port, 'core');
    assert.equal(LF.musicFor('hub', null, worldAt(dockOf(7)), null, dockOf(7), { tab: 'market' }).group, 'hub');
    // two systems of one faction sound different
    const a = LF.musicFor('hub', null, worldAt(dockOf(7), 5), null, dockOf(7), { tab: 'market' }), b = LF.musicFor('hub', null, worldAt(dockOf(7), 6), null, dockOf(7), { tab: 'market' });
    assert.notEqual(FL.musicTracks.build(a.id, a.params), FL.musicTracks.build(b.id, b.params));
});

check('flow-music-flight-situations', () => {
    const far = [{ x: 30000, y: 0, r: 500, land: 600, dock: true }];
    assert.equal(pick('space', null, simOf({ bodies: far })), 'deep_space');
    assert.equal(pick('space', null, simOf({ bodies: [{ x: 6000, y: 0, r: 300, land: 400, dock: false }] })), 'cruise');
    assert.equal(pick('space', null, simOf({ bodies: [{ x: 1100, y: 0, r: 300, land: 400, dock: true }] })), 'approach', 'inside three landing ranges of a port');
    assert.equal(pick('space', null, simOf({ bodies: [{ x: 1300, y: 0, r: 300, land: 400, dock: true }] })), 'cruise', 'outside it');
    assert.equal(pick('space', null, simOf({ bodies: [{ x: 1100, y: 0, r: 300, land: 400, dock: false }] })), 'cruise', 'a body without a port is no approach');
    assert.equal(pick('space', null, simOf({ bodies: far, travel: { phase: 'spool' } })), 'travel');
    assert.equal(pick('space', null, simOf({ bodies: far, travel: { phase: 'travel' } })), 'travel');
    assert.equal(pick('space', null, simOf({ bodies: far, travel: { phase: 'drop' } })), 'travel');
    assert.equal(pick('space', null, simOf({ bodies: far, travel: null })), 'deep_space');
    assert.equal(pick('space', null, simOf({ alert: 0.3, bodies: far, travel: { phase: 'travel' } })), 'tension');
    assert.equal(pick('space', null, simOf({ alert: 0.24 })), 'cruise');
    assert.equal(pick('space', null, simOf({ alert: 0.25 })), 'tension');
    assert.equal(pick('space', null, simOf({ alert: 0.7, hostiles: [900] })), 'combat');
    assert.equal(pick('space', null, simOf({ alert: 0.7, hostiles: [900, 1500] })), 'combat');
    assert.equal(pick('space', null, simOf({ alert: 0.7, hostiles: [900, 1500, 3900] })), 'combat_heavy');
    assert.equal(pick('space', null, simOf({ alert: 0.7, hostiles: [900, 1500, 4100] })), 'combat', 'a far ship does not count');
    assert.equal(pick('space', null, simOf({ alert: 0.9, jump: { charge: 0.2 } })), 'hyper');
    assert.equal(pick('space', 'map', simOf({ bodies: far })), 'port_map', 'the star map asks for the spacious room');
    assert.equal(pick('space', 'map', simOf({ alert: 0.7, hostiles: [500] })), 'combat');
    assert.equal(pick('space', null, null), 'cruise');
    assert.equal(pick('space', null, { alert: 0.1, jump: null }), 'cruise', 'a sim without bodies or ships still works');
    assert.equal(pick('hyper', null, simOf()), 'hyper');
    assert.equal(pick('end', 'victory', null), 'win');
    assert.equal(pick('end', 'gameover', null), 'loss');
    assert.equal(LF.musicFor('title', null, null, null, null).id, 'title');
    assert.equal(LF.musicFor('boot', null, null, null, null), null);
    const ok = new Set(FL.musicTracks.SITUATIONS);
    for (const id of ['deep_space', 'approach', 'travel', 'combat_heavy', 'victory', 'port_market', 'port_cantina']) assert.ok(ok.has(id), id);
});

// ---------------------------------------------------------------- the hold rule

check('flow-music-gate-hold', () => {
    const mkw = (id, group = 'space', key = id) => ({ id, group, params: { key } });
    const run = (list, step = 500) => {
        const gate = LF.createMusicGate();
        const out = [];
        list.forEach((raw, i) => { const m = gate.step(raw, i * step); if (m) out.push([i * step, m.id]); });
        return out;
    };
    // the first wish applies at once
    assert.deepEqual(run([mkw('cruise')]), [[0, 'cruise']]);
    // a wish that comes and goes within two seconds never plays
    const blip = [mkw('cruise'), mkw('tension'), mkw('tension'), mkw('cruise'), mkw('cruise')];
    assert.deepEqual(run(blip), [[0, 'cruise']]);
    // an alert that hovers around its threshold: flicker every half second for a minute switches only a few times
    const flicker = [];
    for (let i = 0; i < 120; i++) flicker.push(mkw(i % 2 ? 'tension' : 'cruise'));
    assert.deepEqual(run(flicker), [[0, 'cruise']], 'flicker never lasts two seconds');
    // flicker with a slow beat: every 3 s, so the wish is confirmed, but a switch is at most one per five seconds
    const slow = [];
    for (let i = 0; i < 120; i++) slow.push(mkw(Math.floor(i / 6) % 2 ? 'tension' : 'cruise'));
    const switches = run(slow);
    assert.ok(switches.length >= 2 && switches.length <= 13, 'switches ' + switches.length);
    for (let i = 1; i < switches.length; i++) assert.ok(switches[i][0] - switches[i - 1][0] >= 5000, 'gap ' + (switches[i][0] - switches[i - 1][0]));
    // tabbing quickly through the hub plays the last tab only after it stayed
    const tabs = ['port_market', 'port_shipyard', 'port_outfitter', 'port_cantina', 'port_admin', 'port_map'].map(id => mkw(id, 'hub'));
    assert.deepEqual(run(tabs.concat(Array(12).fill(tabs[5]))), [[0, 'port_market'], [5000, 'port_map']]);
    // combat comes at once, and is left only after nine seconds
    const gate = LF.createMusicGate();
    gate.step(mkw('cruise'), 0);
    assert.equal(gate.step(mkw('combat'), 100).id, 'combat');
    assert.equal(gate.step(mkw('combat_heavy'), 200).id, 'combat_heavy', 'a stronger tier comes at once');
    assert.equal(gate.step(mkw('combat'), 300), null, 'a weaker tier waits');
    let left = null;
    for (let t = 400; t < 12000 && !left; t += 500) { const m = gate.step(mkw('tension'), t); if (m) left = [t, m.id]; }
    assert.ok(left && left[0] >= 9000 + 200 - 1 && left[1] === 'tension', 'combat is left after nine seconds: ' + JSON.stringify(left));
    // a change of screen follows at once, and so do the title, the end and the jump
    const g2 = LF.createMusicGate();
    g2.step(mkw('port_market', 'hub'), 0);
    assert.equal(g2.step(mkw('cruise', 'space'), 100).id, 'cruise');
    assert.equal(g2.step(mkw('hyper', 'space'), 150).id, 'hyper');
    assert.equal(g2.step(mkw('title', 'title'), 200).id, 'title');
    assert.equal(g2.step(mkw('loss', 'end'), 250).id, 'loss');
    // the same situation for another system is a new track at once
    const g3 = LF.createMusicGate();
    g3.step(mkw('cruise', 'space', 'sys1'), 0);
    assert.equal(g3.step(mkw('cruise', 'space', 'sys2'), 100).params.key, 'sys2');
    assert.equal(g3.step(mkw('cruise', 'space', 'sys2'), 200), null);
});

check('flow-music-gate-victory-cue', () => {
    const mkw = id => ({ id, group: 'space', params: { key: 'k' } });
    const gate = LF.createMusicGate();
    const seen = [];
    const feed = (id, from, to) => { for (let t = from; t < to; t += 500) { const m = gate.step(mkw(id), t); if (m) seen.push([t, m.id]); } };
    feed('cruise', 0, 1000);
    feed('combat', 1000, 8000);
    feed('cruise', 8000, 30000);
    const ids = seen.map(x => x[1]);
    assert.deepEqual(ids, ['cruise', 'combat', 'victory', 'cruise']);
    const [, , cue, back] = seen;
    assert.ok(cue[0] >= 8000 + 2500 && cue[0] <= 8000 + 3000, 'the cue starts when the fight is over: ' + cue[0]);
    assert.ok(back[0] - cue[0] >= 8500 && back[0] - cue[0] <= 9500, 'the cue is short: ' + (back[0] - cue[0]));
    // a short skirmish earns none
    const g2 = LF.createMusicGate();
    const s2 = [];
    for (let t = 0; t < 30000; t += 500) { const m = g2.step(mkw(t >= 1000 && t < 3000 ? 'combat' : 'cruise'), t); if (m) s2.push(m.id); }
    assert.ok(!s2.includes('victory'), s2.join());
    // a fight left by jumping or docking earns none either
    const g3 = LF.createMusicGate();
    const s3 = [];
    for (let t = 0; t < 20000; t += 500) { const m = g3.step(t < 6000 ? mkw('combat') : { id: 'port_core', group: 'hub', params: { key: 'p' } }, t); if (m) s3.push(m.id); }
    assert.deepEqual(s3, ['combat', 'port_core']);
    // a new fight during the cue ends it
    const g4 = LF.createMusicGate();
    const s4 = [];
    for (let t = 0; t < 16000; t += 500) { const raw = t < 6000 ? 'combat' : (t < 10500 ? 'cruise' : 'combat'); const m = g4.step(mkw(raw), t); if (m) s4.push(m.id); }
    assert.deepEqual(s4, ['combat', 'victory', 'combat']);
});

// ---------------------------------------------------------------- fake browser

class FakeParam {
    constructor(value = 0) { this.value = value; this.calls = []; }
    rec(fn, args) {
        for (const a of args) if (!Number.isFinite(a)) throw new RangeError(fn + ' got ' + a);
        this.calls.push({ fn, args });
    }
    setValueAtTime(v, t) { this.rec('set', [v, t]); if (t < 0) throw new RangeError('negative time'); return this; }
    linearRampToValueAtTime(v, t) { this.rec('lin', [v, t]); return this; }
    exponentialRampToValueAtTime(v, t) { this.rec('exp', [v, t]); if (!(v > 0)) throw new RangeError('exponential ramp to ' + v); return this; }
    setTargetAtTime(v, t, c) { this.rec('target', [v, t, c]); return this; }
    cancelScheduledValues(t) { this.rec('cancel', [t]); return this; }
}

class FakeNode {
    constructor(ctx, kind) { this.ctx = ctx; this.kind = kind; this.out = []; this.disconnected = false; ctx.nodes.push(this); }
    connect(n) { if (!n || !(n instanceof FakeNode || n instanceof FakeParam)) throw new TypeError('bad connect target'); this.out.push(n); return n; }
    disconnect() { this.disconnected = true; }
}

class FakeSource extends FakeNode {
    constructor(ctx, kind) { super(ctx, kind); this.startAt = null; this.stopAt = null; this.onended = null; this.frequency = new FakeParam(440); this.playbackRate = new FakeParam(1); this.loop = false; }
    start(t) { if (this.startAt !== null) throw new Error('started twice'); if (!Number.isFinite(t)) throw new RangeError('start'); this.startAt = t; }
    stop(t) { if (this.startAt === null) throw new Error('stop before start'); this.stopAt = t === undefined ? this.ctx.currentTime : t; }
    end() { if (this.onended) this.onended(); }
}

class FakeAudioContext {
    constructor(opts) {
        this.opts = opts; this.currentTime = 0; this.sampleRate = 8000; this.state = 'suspended'; this.nodes = []; this.closed = false;
        this.destination = new FakeNode(this, 'destination');
        FakeAudioContext.instances.push(this);
    }
    resume() { this.state = 'running'; return Promise.resolve(); }
    suspend() { this.state = 'suspended'; return Promise.resolve(); }
    close() { this.state = 'closed'; this.closed = true; return Promise.resolve(); }
    createGain() { const n = new FakeNode(this, 'gain'); n.gain = new FakeParam(1); return n; }
    createOscillator() { return new FakeSource(this, 'osc'); }
    createBufferSource() { return new FakeSource(this, 'buffer'); }
    createBiquadFilter() { const n = new FakeNode(this, 'biquad'); n.frequency = new FakeParam(350); n.Q = new FakeParam(1); n.detune = new FakeParam(0); return n; }
    createWaveShaper() { return new FakeNode(this, 'shaper'); }
    createStereoPanner() { const n = new FakeNode(this, 'panner'); n.pan = new FakeParam(0); return n; }
    createDynamicsCompressor() {
        const n = new FakeNode(this, 'compressor');
        for (const k of ['threshold', 'knee', 'ratio', 'attack', 'release']) n[k] = new FakeParam(0);
        return n;
    }
    createBuffer(ch, len) { const data = new Float32Array(len); return { length: len, getChannelData: () => data }; }
}
FakeAudioContext.instances = [];

function fakeTimers() {
    const list = [];
    let now = 0, next = 1;
    const timers = {
        setTimeout(fn, ms) { const id = next++; list.push({ id, at: now + ms, fn }); return id; },
        clearTimeout(id) { const i = list.findIndex(t => t.id === id); if (i >= 0) list.splice(i, 1); },
        now: () => now
    };
    function advance(ms) {
        const end = now + ms;
        for (;;) {
            const due = list.filter(t => t.at <= end).sort((a, b) => a.at - b.at || a.id - b.id)[0];
            if (!due) break;
            list.splice(list.indexOf(due), 1);
            now = due.at;
            due.fn();
        }
        now = end;
    }
    return { timers, advance, pending: () => list.length };
}

function domSandbox() {
    const box = coreSandbox();
    const warnings = [];
    box.console = { log: console.log, warn: (...a) => warnings.push(a.join(' ')), error: console.error };
    box.Promise = Promise;
    box.Error = Error;
    box.AbortController = AbortController;
    box.Float32Array = Float32Array;
    box.AudioContext = FakeAudioContext;
    const listeners = [];
    box.addEventListener = (type, fn, opts) => {
        const entry = { type, fn };
        listeners.push(entry);
        if (opts && opts.signal) opts.signal.addEventListener('abort', () => { const i = listeners.indexOf(entry); if (i >= 0) listeners.splice(i, 1); });
    };
    box.__listeners = listeners;
    box.__warnings = warnings;
    return box;
}

// ---------------------------------------------------------------- sfx

const ST_SFX = load(domSandbox(), ['core', 'rng', 'sfx-recipes', 'sfx']);

check('sfx-recipes-complete', () => {
    const R = ST_SFX.sfxRecipes.RECIPES, S = ST_SFX.sfx;
    assert.equal(S.NAMES.length, 54);
    assert.equal(S.LOOPS.length, 5);
    assert.equal(Object.keys(R).length, 59);
    assert.equal(Object.keys(R).length, S.NAMES.length + S.LOOPS.length);
    const buses = ['weapons', 'impacts', 'engine', 'ui', 'alerts'];
    const expected = {
        shield_pulse: 0.72, flyby: 0.32,
        laser_pulse: 0.15, laser_beam: 0.35, plasma: 0.30, railgun: 0.25, ion: 0.24, flak: 0.15, point_defence: 0.10, missile_launch: 0.75,
        mine_drop: 0.12, explosion_small: 0.70, explosion_large: 2.0, shield_hit: 0.30, hull_hit: 0.40, pod_scoop: 0.22, cruise_engage: 1.10,
        cruise_disengage: 0.70, jump: 1.60, jump_in: 0.70, dock_clamp: 0.80, launch: 1.0, afterburner: 0.50, alarm_once: 0.50, siren: 1.20,
        missile_lock: 0.30, hail_chime: 0.55, scan_sweep: 1.0, message: 0.14, buy: 0.18, sell: 0.20, error: 0.25, click: 0.03, hover: 0.03,
        tab: 0.06, level_up: 0.80, mission_accept: 0.22, mission_complete: 0.70, mission_fail: 0.50,
        signal_open: 1.55, signal_good: 1.05, signal_bad: 0.95, mining_laser: 0.55, mining_hit: 0.12, mining_crack: 0.95, mining_warn: 1.55,
        dice_roll: 0.95, dice_win: 0.80, dice_lose: 0.80, crew_join: 1.10, legend_appear: 3.0, whale_song: 3.20, autopilot_on: 0.55, deal: 0.65
    };
    for (const name of S.NAMES) {
        const r = R[name];
        assert.ok(r && typeof r.build === 'function', name);
        assert.equal(r.loop, false, name);
        assert.ok(buses.includes(r.bus), name);
        assert.ok(r.dur > 0 && r.dur <= 3.2, name);
        assert.equal(r.dur, expected[name], name);
    }
    for (const name of S.LOOPS) {
        assert.equal(R[name].loop, true);
        assert.equal(R[name].dur, Infinity);
        assert.equal(typeof R[name].update, 'function');
        assert.ok(buses.includes(R[name].bus));
    }
    assert.equal(R.laser_beam.loop, false);
    assert.ok(Object.isFrozen(R));
});

check('sfx-recipes-load-inert', () => {
    const before = FakeAudioContext.instances.length;
    const bare = coreSandbox();
    bare.Promise = Promise;
    const ST = load(bare, ['core', 'sfx-recipes', 'sfx']);
    assert.ok(ST.sfx && ST.sfxRecipes);
    assert.equal(FakeAudioContext.instances.length, before);
    const s = ST.sfx.create({ sfx: 0.5, muted: false });
    assert.equal(s.play('click'), 0);
    assert.equal(s.loop('engine'), null);
    assert.equal(s.stats().state, 'locked');
    s.dispose();
});

async function unlocked(settings = { sfx: 0.8, muted: false }) {
    const box = domSandbox();
    const ST = load(box, ['core', 'rng', 'sfx-recipes', 'sfx']);
    const sfx = ST.sfx.create(settings);
    const ok = await sfx.unlock();
    assert.equal(ok, true);
    const ctx = FakeAudioContext.instances[FakeAudioContext.instances.length - 1];
    return { ST, sfx, ctx, box };
}

await check('sfx-locked-before-unlock', () => {
    const ST = load(domSandbox(), ['core', 'rng', 'sfx-recipes', 'sfx']);
    const s = ST.sfx.create({ sfx: 1, muted: false });
    assert.equal(s.play('click'), 0);
    assert.equal(s.loop('engine'), null);
    assert.equal(s.loop('click'), null);
    s.setVolume(0.5); s.setMuted(true); s.suspend(); s.resume(); s.dispose(); s.dispose();
    assert.equal(s.play('click'), 0);
});

await check('sfx-names-have-recipes', async () => {
    const { ST, sfx, ctx } = await unlocked();
    assert.equal(ctx.opts.latencyHint, 'interactive');
    for (const name of ST.sfx.NAMES) {
        ctx.currentTime += 1;
        const first = ctx.nodes.length;
        const id = sfx.play(name, { gain: 1, pitch: 1.3, pan: -0.4 });
        assert.ok(id > 0, name);
        const dur = ST.sfxRecipes.RECIPES[name].dur;
        const sources = ctx.nodes.slice(first).filter(n => n instanceof FakeSource);
        assert.ok(sources.length > 0, name);
        for (const s of sources) {
            assert.notEqual(s.startAt, null, name);
            assert.ok(s.stopAt !== null && s.stopAt <= ctx.currentTime + dur + 0.05 + 1e-9, name + ' stop ' + s.stopAt);
            assert.ok(s.startAt >= ctx.currentTime && s.startAt <= s.stopAt, name);
        }
        sources.forEach(s => s.end());
        assert.ok(ctx.nodes.slice(first).every(n => n.disconnected), name + ' leaked nodes');
        assert.equal(sfx.stats().voices, 0, name);
    }
    for (const name of ST.sfx.LOOPS) {
        const h = sfx.loop(name, { gain: 0.8, pan: 0.2 });
        assert.ok(h, name);
        assert.equal(sfx.loop(name), h, 'one handle per loop');
        h.set({ gain: 0.5, pitch: 1.1, pan: -0.3, throttle: 1, boost: 1 });
        h.set({ throttle: 0, boost: 0 });
        assert.equal(sfx.stats().loops >= 1, true);
        h.stop(0.1);
        assert.equal(sfx.loop(name) !== h, true, 'a new handle after stop');
        sfx.loop(name).stop();
    }
    assert.equal(sfx.play('engine'), 0);
    assert.equal(sfx.play('does_not_exist'), 0);
    sfx.dispose();
    assert.equal(ctx.closed, true);
});

await check('sfx-polyphony-cap', async () => {
    const { sfx, ctx } = await unlocked();
    for (let i = 0; i < 9; i++) { ctx.currentTime += 0.05; sfx.play('laser_pulse'); }
    assert.equal(sfx.stats().voices, 6);
    for (let i = 0; i < 6; i++) { ctx.currentTime += 0.05; sfx.play('click'); }
    assert.equal(sfx.stats().voices, 9);
    sfx.dispose();
    const second = await unlocked();
    const { sfx: s2, ctx: c2 } = second;
    const alerts = ['jump', 'jump_in', 'alarm_once', 'siren', 'missile_lock', 'hail_chime'];
    for (const n of alerts) for (let i = 0; i < 3; i++) { c2.currentTime += 0.05; assert.ok(s2.play(n) > 0, n); }
    for (let i = 0; i < 5; i++) { c2.currentTime += 0.05; assert.ok(s2.play('explosion_small') > 0); }
    c2.currentTime += 0.05; assert.ok(s2.play('shield_hit') > 0);
    assert.equal(s2.stats().voices, 24);
    c2.currentTime += 0.05;
    assert.equal(s2.play('click'), 0, 'a ui voice cannot steal from higher priorities');
    assert.equal(s2.stats().dropped, 1);
    c2.currentTime += 0.05;
    assert.ok(s2.play('launch') > 0, 'impacts steal a lower or equal priority voice');
    assert.equal(s2.stats().voices, 24);
    c2.currentTime += 0.05;
    assert.ok(s2.play('jump') > 0, 'alerts take their own oldest voice at the name cap');
    assert.ok(s2.stats().voices <= 24);
    s2.dispose();
});

await check('sfx-rate-limit', async () => {
    const { sfx, ctx } = await unlocked();
    ctx.currentTime = 5;
    assert.ok(sfx.play('click') > 0);
    assert.equal(sfx.play('click'), 0);
    ctx.currentTime += 0.029;
    assert.equal(sfx.play('click'), 0);
    ctx.currentTime += 0.002;
    assert.ok(sfx.play('click') > 0);
    assert.ok(sfx.play('tab') > 0, 'other names are independent');
    sfx.dispose();
});

await check('sfx-volume-mute', async () => {
    const { sfx, ctx } = await unlocked({ sfx: 0.8, muted: false });
    const master = ctx.nodes.find(n => n.kind === 'gain');
    assert.ok(Math.abs(master.gain.value - 0.8 * 0.8 * 0.9) < 1e-9);
    sfx.setVolume(0.5);
    let last = master.gain.calls[master.gain.calls.length - 1];
    assert.equal(last.fn, 'target');
    assert.ok(Math.abs(last.args[0] - 0.25 * 0.9) < 1e-9);
    assert.equal(last.args[2], 0.03);
    sfx.setMuted(true);
    last = master.gain.calls[master.gain.calls.length - 1];
    assert.equal(last.args[0], 0);
    ctx.currentTime += 1;
    assert.equal(sfx.play('click'), 0);
    sfx.setMuted(false);
    ctx.currentTime += 1;
    assert.ok(sfx.play('click') > 0);
    const comp = ctx.nodes.find(n => n.kind === 'compressor');
    assert.equal(comp.threshold.value, -6);
    assert.equal(comp.ratio.value, 20);
    sfx.suspend();
    assert.equal(ctx.state, 'suspended');
    sfx.resume();
    assert.equal(ctx.state, 'running');
    sfx.dispose();
    sfx.dispose();
    sfx.setVolume(1);
});

check('sfx-event-mapping', () => {
    const box = domSandbox();
    const ST = load(box, ['core', 'rng', 'sfx-recipes', 'sfx']);
    ST.hulls = { get: id => { if (id === 'unknown') throw new Error('x'); return { size: id === 'big' ? 3 : 1 }; } };
    ST.equipment = { get: id => ({ weapon: { kind: { odd_bolt: 'bolt', odd_beam: 'beam', odd_missile: 'missile', odd_mine: 'mine' }[id] } }) };
    const ev = (e, extra) => ST.sfx.eventSound(Object.assign({}, e), Object.assign({ playerId: 1, x: 0, y: 0 }, extra));
    const items = { pulse_laser: ['laser_pulse', 1], beam_laser: ['laser_beam', 1], plasma_cannon: ['plasma', 1], railgun: ['railgun', 1], ion_disruptor: ['ion', 1], flak_cannon: ['flak', 1], seeker_missile: ['missile_launch', 1], torpedo: ['missile_launch', 0.7], emp_missile: ['missile_launch', 1.2], mine: ['mine_drop', 1], gun_turret: ['laser_pulse', 0.8], point_defence: ['point_defence', 1], mining_laser: ['mining_laser', 1] };
    for (const [item, [name, pitch]] of Object.entries(items)) {
        const own = ev({ type: 'fire', owner: 1, item });
        assert.equal(own.name, name); assert.equal(own.opts.pitch, pitch); assert.equal(own.opts.gain, 0.7); assert.equal(own.opts.pan, 0);
        const other = ev({ type: 'fire', owner: 2, item, x: 0, y: 0 });
        assert.equal(other.opts.gain, 1);
    }
    assert.equal(ev({ type: 'fire', owner: 1, item: 'odd_bolt' }).name, 'laser_pulse');
    assert.equal(ev({ type: 'fire', owner: 1, item: 'odd_beam' }).name, 'laser_beam');
    assert.equal(ev({ type: 'fire', owner: 1, item: 'odd_missile' }).name, 'missile_launch');
    assert.equal(ev({ type: 'fire', owner: 1, item: 'odd_mine' }).name, 'mine_drop');
    assert.equal(ev({ type: 'fire', owner: 1, item: 'mystery' }), null);
    // distance
    const far = ev({ type: 'hit', target: 2, x: 2400, y: 0 });
    assert.equal(far, null);
    const near = ev({ type: 'hit', target: 2, x: 1200, y: 0 });
    assert.equal(near.name, 'hull_hit');
    assert.ok(Math.abs(near.opts.gain - Math.pow(0.5, 1.6)) < 1e-9);
    assert.equal(near.opts.pan, 1);
    assert.equal(ev({ type: 'hit', target: 2, x: -450, y: 0 }).opts.pan, -0.5);
    assert.equal(ev({ type: 'hit', target: 2, x: 2300, y: 0 }), null, 'below 0.03');
    assert.ok(ev({ type: 'hit', target: 2, x: 2000, y: 0 }) !== null);
    assert.equal(ev({ type: 'hit', target: 2 }), null, 'no position, not the player');
    const mine = ev({ type: 'hit', target: 1 });
    assert.equal(mine.opts.gain, 1); assert.equal(mine.opts.pan, 0);
    const farHit = ev({ type: 'hit', by: 1, x: 5000, y: 5000 }).opts.gain;
    assert.equal(farHit, ev({ type: 'hit', by: 1, x: 0, y: 0 }).opts.gain, 'player hits remain audible at any range');
    assert.ok(farHit > 0 && farHit < mine.opts.gain, 'a return hit takes precedence over outgoing fire');
    assert.ok(ev({ type: 'hit', by: 1, kind: 'beam' }).opts.gain < farHit);
    assert.equal(ev({ type: 'shield', target: 1 }).name, 'shield_hit');
    assert.equal(ev({ type: 'hit', target: 1, shield: true }).name, 'shield_hit');
    assert.equal(ev({ type: 'hit', target: 1, x: 10, y: 0 }, { pan: -0.75 }).opts.pan, -0.75);
    assert.equal(ev({ type: 'pulse', state: 'start', id: 1 }).name, 'shield_pulse');
    assert.equal(ev({ type: 'pulse', state: 'block', id: 1, perfect: true }).length, 2);
    assert.ok(ev({ type: 'charge', id: 1, state: 'cancel' }).stop);
    assert.equal(ev({ type: 'explode', id: 7, hull: 'big', x: 10, y: 10 }).name, 'explosion_large');
    assert.equal(ev({ type: 'explode', id: 7, hull: 'small', x: 10, y: 10 }).name, 'explosion_small');
    assert.equal(ev({ type: 'explode', id: 7, hull: 'unknown', x: 10, y: 10 }).name, 'explosion_small');
    assert.equal(ev({ type: 'explode', id: 1, hull: 'small', x: 10, y: 10 }).name, 'explosion_large');
    const out = ev({ type: 'jumpout', id: 1 });
    assert.ok(Array.isArray(out) && out.length === 2);
    assert.equal(out[0].name, 'jump');
    assert.deepEqual(JSON.parse(JSON.stringify(out[1])), { name: 'jump_charge', opts: { gain: 1, pitch: 1, pan: 0 }, stop: true });
    assert.equal(out.name, 'jump', 'a caller that expects one cue still plays the jump');
    assert.equal(ev({ type: 'jumpout', id: 2, x: 100, y: 0 }).name, 'jump');
    assert.equal(ev({ type: 'jumpin', id: 2, x: 100, y: 0 }).name, 'jump_in');
    assert.equal(ev({ type: 'dock', id: 1 }).name, 'dock_clamp');
    assert.equal(ev({ type: 'dock', id: 2, x: 0, y: 0 }), null);
    assert.equal(ev({ type: 'launch', id: 1 }).name, 'launch');
    assert.equal(ev({ type: 'launch', id: 2, x: 0, y: 0 }), null);
    assert.equal(ev({ type: 'scoop', by: 1 }).name, 'pod_scoop');
    assert.equal(ev({ type: 'scoop', by: 2, x: 0, y: 0 }), null);
    assert.equal(ev({ type: 'hail', from: 2, x: 100, y: 0, target: 1 }).name, 'hail_chime');
    assert.equal(ev({ type: 'crime', by: 1, id: 1 }).name, 'siren');
    assert.equal(ev({ type: 'crime', by: 2, x: 0, y: 0 }), null);
    assert.equal(ev({ type: 'msg', x: 10, y: 0 }).name, 'message');
    assert.equal(ev({ type: 'alarm', x: 10, y: 0 }).name, 'alarm_once');
    // the sim emits msg, alarm and hail without a position: they are addressed to the player
    assert.equal(ev({ type: 'alarm', level: 'danger', reason: 'missile' }).name, 'missile_lock');
    assert.equal(ev({ type: 'alarm', level: 'danger', reason: 'police' }).name, 'siren');
    assert.equal(ev({ type: 'alarm', level: 'warn', reason: 'hostile' }).name, 'alarm_once');
    assert.equal(ev({ type: 'msg', level: 'warn', text: 'x' }).name, 'message');
    assert.equal(ev({ type: 'msg', level: 'info', text: 'x' }), null, 'plain information is silent');
    assert.equal(ev({ type: 'hail', from: 3, kind: 'pirate', state: 'incoming' }).name, 'hail_chime');
    assert.equal(ev({ type: 'hail', from: 3, kind: 'player', state: 'open' }), null, 'the comm screen has its own chime');
    assert.equal(ev({ type: 'blast', x: 100, y: 0, r: 40 }).name, 'explosion_small');
    assert.equal(ev({ type: 'blast', x: 100, y: 0, r: 0 }), null);
    assert.equal(ev({ type: 'collide', a: 1, b: 2, x: 100, y: 0, impact: 5 }).name, 'hull_hit');
    const charge = ev({ type: 'charge', id: 1 });
    assert.equal(charge.name, 'jump_charge'); assert.equal(charge.loop, true);
    assert.equal(ev({ type: 'charge', id: 2, x: 0, y: 0 }), null);
    assert.equal(ev({ type: 'cruise', id: 1, on: true }).name, 'cruise_engage');
    assert.equal(ev({ type: 'cruise', id: 1, on: false }).name, 'cruise_disengage');
    assert.equal(ev({ type: 'cruise', id: 2, on: true, x: 0, y: 0 }), null);
    // round 8: rocks, signals and legends
    const rock = (state, more) => ev(Object.assign({ type: 'rock', state, id: 'r0', by: 1, x: 200, y: 0 }, more));
    assert.equal(rock('hit').name, 'mining_hit');
    assert.ok(rock('hit', { vein: true }).opts.pitch > rock('hit').opts.pitch, 'the vein rings brighter');
    assert.equal(rock('warn').name, 'mining_warn');
    assert.equal(rock('break').name, 'mining_crack');
    assert.equal(rock('blast').name, 'mining_crack');
    assert.equal(ev({ type: 'signal', state: 'ready', id: 'whale' }).name, 'signal_open', 'a signal has no place and is always heard');
    assert.equal(ev({ type: 'legend', state: 'spawn', id: 9, x: 2600, y: 0 }).name, 'legend_appear', 'a legend is heard however far away');
    for (const state of ['lair', 'warn', 'trick', 'down']) assert.equal(ev({ type: 'legend', state, id: 9, x: 0, y: 0 }), null, state);
    for (const type of ['spawn', 'despawn', 'kill', 'pod']) assert.equal(ev({ type, id: 1, x: 0, y: 0 }), null, type);
    assert.equal(ST.sfx.eventSound(null, {}), null);
    assert.equal(ST.sfx.eventSound({ type: 'unknown', id: 1 }, { playerId: 1 }), null);
    for (const type of ['fire', 'hit', 'shield', 'explode', 'jumpout', 'jumpin', 'dock', 'launch', 'scoop', 'hail', 'crime', 'msg', 'alarm', 'charge', 'cruise']) {
        const c = ev({ type, owner: 1, id: 1, by: 1, target: 1, item: 'pulse_laser', hull: 'small' });
        const list = Array.isArray(c) ? c : [c];
        for (const cue of list) assert.ok(cue === null || ST.sfx.NAMES.includes(cue.name) || ST.sfx.LOOPS.includes(cue.name), type);
    }
});

await check('sfx-play-accepts-cues', async () => {
    const { ST, sfx, ctx } = await unlocked();
    const ev = e => ST.sfx.eventSound(e, { playerId: 1, x: 0, y: 0 });
    // a name still works and returns one id
    ctx.currentTime += 1;
    assert.ok(sfx.play('click') > 0);
    // a single cue plays like its name
    ctx.currentTime += 1;
    const one = ev({ type: 'hit', target: 1 });
    assert.ok(sfx.play(one) > 0);
    // the jumpout array plays the jump and stops the charge loop
    const charge = sfx.loop('jump_charge');
    assert.ok(charge);
    assert.equal(sfx.stats().loops, 1);
    ctx.currentTime += 1;
    const before = sfx.stats().voices;
    const ids = sfx.play(ev({ type: 'jumpout', id: 1 }));
    assert.ok(Array.isArray(ids) && ids.length === 2);
    assert.ok(ids[0] > 0, 'the jump cue played');
    assert.equal(ids[1], 0, 'a stop cue has no voice');
    assert.equal(sfx.stats().voices, before + 1);
    assert.equal(sfx.stats().loops, 0, 'the charge loop was stopped');
    // a plain array of cues plays them all; junk entries are skipped
    ctx.currentTime += 1;
    const many = sfx.play([{ name: 'click', opts: {} }, null, { name: 'tab' }, { name: 'nope' }]);
    assert.deepEqual(many.map(n => n > 0), [true, false, true, false]);
    // a loop cue starts the loop once
    const lp = sfx.play({ name: 'alarm', loop: true });
    assert.ok(lp > 0);
    assert.equal(sfx.stats().loops, 1);
    sfx.play({ name: 'alarm', loop: true });
    assert.equal(sfx.stats().loops, 1);
    sfx.dispose();
});

// ---------------------------------------------------------------- music host

function musicEnv(extra = {}) {
    const box = domSandbox();
    const ST = load(box, ['core', 'rng', 'music-tracks', 'music']);
    const clock = fakeTimers();
    const frames = [];
    const doc = {
        createElement(tag) {
            assert.equal(tag, 'iframe');
            const f = { tag, posts: [], removed: false, hidden: false, tabIndex: 0, className: '' };
            f.contentWindow = { postMessage(msg, target) { assert.equal(target, '*'); f.posts.push(JSON.parse(JSON.stringify(msg))); } };
            f.remove = () => { f.removed = true; };
            f.listeners = [];
            f.addEventListener = (type, fn) => { f.listeners.push({ type, fn }); };
            f.fire = (type) => f.listeners.filter(l => l.type === type).forEach(l => l.fn({ type }));
            frames.push(f);
            return f;
        }
    };
    const host = { ownerDocument: doc, children: [], appendChild(f) { this.children.push(f); } };
    const changes = [];
    const music = ST.music.create(Object.assign({ host, label: 'Enable music', title: 'StarTrader music', volume: 0.6, timers: clock.timers, onChange: s => changes.push(s.state) }, extra));
    const emit = (frame, data, origin = 'null', source) => {
        const event = { source: source === undefined ? frame.contentWindow : source, origin, data };
        for (const l of box.__listeners.slice()) if (l.type === 'message') l.fn(event);
    };
    const plays = f => f.posts.filter(p => p.type === 'play');
    return { ST, box, music, clock, frames, host, emit, plays, changes, p: ST.musicTracks.paramsFor('music', 2, 'league') };
}

check('music-lazy-frame', () => {
    const e = musicEnv();
    assert.equal(e.frames.length, 0);
    assert.equal(e.music.state().state, 'off');
    assert.equal(e.music.setSituation('nonsense', e.p), false);
    assert.equal(e.frames.length, 0);
    assert.equal(e.music.setSituation('title', e.p), true);
    assert.equal(e.frames.length, 1);
    const f = e.frames[0];
    assert.equal(f.sandbox, 'allow-scripts'); assert.equal(f.allow, 'autoplay'); assert.equal(f.referrerPolicy, 'no-referrer');
    assert.equal(f.className, 'stt-music-frame'); assert.equal(f.title, 'StarTrader music'); assert.equal(f.hidden, false, 'never display none: the browser would hold the frame back'); assert.equal(f.ariaHidden, 'true');
    assert.equal(f.tabIndex, -1); assert.equal(f.src, '/api/desktop/startrader/strudel');
    assert.equal(e.host.children.length, 1);
    assert.equal(e.music.state().state, 'loading');
    e.music.setSituation('win', e.p);
    assert.equal(e.frames.length, 1);
    const muted = musicEnv({ muted: true });
    muted.music.setSituation('title', muted.p);
    assert.equal(muted.frames.length, 0);
    assert.notEqual(muted.music.state().target, null);
    const silent = musicEnv({ volume: 0 });
    silent.music.setSituation('title', silent.p);
    assert.equal(silent.frames.length, 0);
});

check('music-src-option-ignored', () => {
    for (const bad of ['/evil/page', 'data:text/html,x', '//other.example/x', '']) {
        const e = musicEnv({ src: bad });
        e.music.setSituation('title', e.p);
        assert.equal(e.frames.length, 1);
        assert.equal(e.frames[0].src, '/api/desktop/startrader/strudel', 'src option ' + JSON.stringify(bad));
    }
});

check('music-second-frame-load-ends-session', () => {
    const e = musicEnv();
    e.music.setSituation('title', e.p);
    const f = e.frames[0];
    f.fire('load');
    e.emit(f, { startrader: 1, type: 'ready', request: 0, message: 'gain:native' });
    assert.equal(e.plays(f).length, 1);
    f.fire('load'); // the document inside navigated
    assert.equal(f.removed, true);
    assert.equal(e.music.state().state, 'error');
    assert.equal(e.music.state().frame, false);
    const before = f.posts.length;
    e.emit(f, { startrader: 1, type: 'ready', request: 0 });
    assert.equal(f.posts.length, before, 'a navigated document never receives messages');
});

check('music-origin-check-failure-is-unavailable', () => {
    const e = musicEnv();
    e.music.setSituation('title', e.p);
    const f = e.frames[0];
    assert.equal(e.music.state().state, 'loading');
    e.emit(f, { startrader: 1, type: 'origin', request: 0 });
    assert.equal(e.music.state().state, 'unavailable');
    assert.equal(f.removed, true);
    e.music.setSituation('win', e.p);
    assert.equal(e.frames.length, 1, 'no new frame after the origin failure');
    const g = musicEnv();
    g.music.setSituation('title', g.p);
    g.emit(g.frames[0], { startrader: 1, type: 'failed', request: 0 });
    assert.equal(g.music.state().state, 'error');
});

check('music-queue-until-ready', () => {
    const e = musicEnv();
    e.music.setSituation('title', e.p);
    const f = e.frames[0];
    assert.equal(f.posts.length, 0);
    e.emit(f, { startrader: 1, type: 'ready', request: 0, message: 'gain:native' });
    assert.deepEqual(f.posts.map(p => p.type), ['volume', 'play']);
    assert.ok(Math.abs(f.posts[0].value - 0.6 * 0.6 * 0.85) < 1e-9);
    assert.equal(f.posts[1].request, 1);
    assert.equal(f.posts[1].label, 'Enable music');
    assert.equal(f.posts[1].startrader, 1);
    assert.equal(f.posts[1].code, e.music.state().target);
    assert.equal(e.music.state().gainMode, 'native');
    e.emit(f, { startrader: 1, type: 'ready', request: 0, message: 'gain:code' });
    assert.equal(e.music.state().gainMode, 'native', 'ready is accepted once');
    e.emit(f, { startrader: 1, type: 'playing', request: 1 });
    assert.equal(e.music.state().state, 'playing');
});

check('music-latest-wins', () => {
    const e = musicEnv();
    e.music.setSituation('title', e.p);
    const f = e.frames[0];
    e.emit(f, { startrader: 1, type: 'ready', request: 0, message: 'gain:native' });
    assert.equal(e.plays(f).length, 1);
    e.music.setSituation('win', e.p);
    e.music.setSituation('loss', e.p);
    e.music.setSituation('hyper', e.p);
    assert.equal(e.plays(f).length, 1, 'only one play in flight');
    e.emit(f, { startrader: 1, type: 'playing', request: 1 });
    const sent = e.plays(f);
    assert.equal(sent.length, 2);
    assert.equal(sent[1].code, e.ST.musicTracks.build('hyper', e.p));
    assert.equal(sent[1].request, 2);
});

check('music-no-resend-same-code', () => {
    const e = musicEnv();
    assert.equal(e.music.setSituation('title', e.p), true);
    const f = e.frames[0];
    e.emit(f, { startrader: 1, type: 'ready', request: 0, message: 'gain:native' });
    e.emit(f, { startrader: 1, type: 'playing', request: 1 });
    const n = f.posts.length;
    assert.equal(e.music.setSituation('title', e.p), false);
    assert.equal(e.music.setSituation('title', JSON.parse(JSON.stringify(e.p))), false);
    assert.equal(f.posts.length, n);
    e.clock.advance(10000);
    assert.equal(f.posts.length, n);
});

check('music-debounce-and-hold', () => {
    const e = musicEnv();
    const code = s => e.ST.musicTracks.build(s, e.p);
    assert.equal(e.music.setSituation('cruise', e.p), true);
    e.clock.advance(399);
    assert.equal(e.music.state().target, null);
    e.clock.advance(1);
    assert.equal(e.music.state().target, code('cruise'));
    assert.equal(e.music.setSituation('combat', e.p), true);
    e.clock.advance(399);
    assert.equal(e.music.state().target, code('cruise'));
    e.music.setSituation('tension', e.p);   // replaces the scheduled change
    e.music.setSituation('combat', e.p);
    e.clock.advance(400);
    assert.equal(e.music.state().target, code('combat'));
    // a drop in intensity waits 6 s
    assert.equal(e.music.setSituation('cruise', e.p), true);
    e.clock.advance(5999);
    assert.equal(e.music.state().target, code('combat'));
    e.clock.advance(1);
    assert.equal(e.music.state().target, code('cruise'));
    // a call at a higher level cancels the hold
    e.music.setSituation('combat', e.p); e.clock.advance(400);
    e.music.setSituation('cruise', e.p);
    e.clock.advance(3000);
    assert.equal(e.music.setSituation('combat', e.p), false);
    e.clock.advance(10000);
    assert.equal(e.music.state().target, code('combat'));
    // title, hyper, win, loss and immediate apply at once
    assert.equal(e.music.setSituation('hyper', e.p), true);
    assert.equal(e.music.state().target, code('hyper'));
    e.music.setSituation('port_core', e.p, { immediate: true });
    assert.equal(e.music.state().target, code('port_core'));
});

check('music-forged-messages-ignored', () => {
    const e = musicEnv();
    e.music.setSituation('title', e.p);
    const f = e.frames[0];
    const ready = { startrader: 1, type: 'ready', request: 0, message: 'gain:native' };
    e.emit(f, ready, 'null', { postMessage() {} });
    e.emit(f, ready, 'https://evil.test');
    e.emit(f, Object.assign({}, ready, { startrader: 2 }));
    e.emit(f, null);
    assert.equal(f.posts.length, 0);
    e.emit(f, ready);
    assert.equal(f.posts.length, 2);
    e.emit(f, { startrader: 1, type: 'playing', request: 99 }, 'null');
    assert.equal(e.music.state().state, 'loading');
    e.emit(f, { startrader: 1, type: 'playing', request: 1 }, 'https://evil.test');
    assert.equal(e.music.state().state, 'loading');
    e.emit(f, { startrader: 1, type: 'playing', request: 1 }, 'null', { postMessage() {} });
    assert.equal(e.music.state().state, 'loading');
    e.emit(f, { startrader: 1, type: 'error', request: 42, message: 'forged' });
    assert.equal(e.music.state().state, 'loading');
    e.emit(f, { startrader: 1, type: 'playing', request: 1.5 });
    assert.equal(e.music.state().state, 'loading');
    e.emit(f, { startrader: 1, type: 'playing', request: 1 });
    assert.equal(e.music.state().state, 'playing');
});

check('music-volume-mute', () => {
    const e = musicEnv();
    e.music.setSituation('title', e.p);
    const f = e.frames[0];
    e.emit(f, { startrader: 1, type: 'ready', request: 0, message: 'gain:native' });
    e.emit(f, { startrader: 1, type: 'playing', request: 1 });
    const volumes = () => f.posts.filter(p => p.type === 'volume').map(p => p.value);
    e.music.setVolume(1);
    assert.ok(Math.abs(volumes().pop() - 0.85) < 1e-9);
    e.music.setVolume(0.5);
    assert.ok(Math.abs(volumes().pop() - 0.2125) < 1e-9);
    e.music.setMuted(true);
    assert.equal(volumes().pop(), 0);
    assert.equal(f.posts.filter(p => p.type === 'stop').length, 0);
    e.clock.advance(299);
    assert.equal(f.posts.filter(p => p.type === 'stop').length, 0);
    e.clock.advance(1);
    assert.equal(f.posts.filter(p => p.type === 'stop').length, 1);
    e.music.setSituation('win', e.p);
    assert.equal(e.plays(f).length, 1, 'nothing is sent while muted');
    e.music.setMuted(false);
    assert.ok(Math.abs(volumes().pop() - 0.2125) < 1e-9);
    const sent = e.plays(f);
    assert.equal(sent.length, 2, 'unmute plays the target again');
    assert.equal(sent[1].code, e.ST.musicTracks.build('win', e.p));
    // a quick unmute does not stop the music
    e.emit(f, { startrader: 1, type: 'playing', request: 2 });
    e.music.setMuted(true);
    e.clock.advance(100);
    e.music.setMuted(false);
    e.clock.advance(1000);
    assert.equal(f.posts.filter(p => p.type === 'stop').length, 1);
    assert.equal(e.plays(f).length, 2);
    // a level of zero is the same as mute
    e.music.setVolume(0);
    assert.equal(volumes().pop(), 0);
    e.clock.advance(300);
    assert.equal(f.posts.filter(p => p.type === 'stop').length, 2);
});

check('music-suspend-removes-after-60s', () => {
    const e = musicEnv();
    e.music.setSituation('title', e.p);
    const f = e.frames[0];
    e.emit(f, { startrader: 1, type: 'ready', request: 0, message: 'gain:native' });
    e.emit(f, { startrader: 1, type: 'playing', request: 1 });
    e.music.suspend();
    assert.equal(e.music.state().state, 'suspended');
    assert.equal(f.posts[f.posts.length - 1].type, 'stop');
    e.music.setSituation('win', e.p);
    assert.equal(e.plays(f).length, 1, 'nothing is sent while suspended');
    e.clock.advance(59999);
    assert.equal(f.removed, false);
    e.clock.advance(1);
    assert.equal(f.removed, true);
    assert.equal(e.music.state().state, 'off');
    assert.equal(e.music.state().frame, false);
    assert.equal(e.music.state().target, e.ST.musicTracks.build('win', e.p));
    e.music.resume();
    assert.equal(e.frames.length, 2);
    assert.equal(e.music.state().state, 'loading');
    const g = e.frames[1];
    e.emit(g, { startrader: 1, type: 'ready', request: 0, message: 'gain:native' });
    assert.equal(e.plays(g)[0].code, e.ST.musicTracks.build('win', e.p));
    e.emit(g, { startrader: 1, type: 'playing', request: e.plays(g)[0].request });
    // resume before the timer fires re-sends the play on the warm frame
    e.music.suspend();
    e.clock.advance(30000);
    e.music.resume();
    assert.equal(g.removed, false);
    assert.equal(e.plays(g).length, 2);
    e.emit(g, { startrader: 1, type: 'playing', request: e.plays(g)[1].request });
    e.clock.advance(120000);
    assert.equal(g.removed, false, 'the removal timer is cancelled');
});

check('music-blocked-unlock', () => {
    const e = musicEnv();
    e.music.setSituation('title', e.p);
    const f = e.frames[0];
    e.emit(f, { startrader: 1, type: 'ready', request: 0, message: 'gain:native' });
    e.emit(f, { startrader: 1, type: 'sound', request: 1 });
    assert.equal(e.music.state().state, 'blocked');
    assert.equal(f.hidden, false); assert.equal(f.ariaHidden, 'false'); assert.equal(f.tabIndex, 0); assert.equal(f.className, 'stt-music-frame stt-music-unlock');
    // the in-frame button reports the same request as playing
    e.emit(f, { startrader: 1, type: 'playing', request: 1 });
    assert.equal(e.music.state().state, 'playing');
    assert.equal(f.hidden, false); assert.equal(f.ariaHidden, 'true'); assert.equal(f.tabIndex, -1); assert.equal(f.className, 'stt-music-frame');
    e.emit(f, { startrader: 1, type: 'sound', request: 1 });   // not in flight any more
    assert.equal(e.music.state().state, 'playing');
    // unlock from the parent re-posts the target
    e.music.setSituation('win', e.p);
    e.emit(f, { startrader: 1, type: 'sound', request: 2 });
    assert.equal(e.music.state().state, 'blocked');
    const before = e.plays(f).length;
    e.music.unlock();
    assert.equal(e.plays(f).length, before + 1);
    assert.equal(e.plays(f).pop().code, e.music.state().target);
    e.emit(f, { startrader: 1, type: 'playing', request: 3 });
    assert.equal(e.music.state().state, 'playing');
    assert.ok(e.changes.includes('blocked'));
});

// decision J1: a gesture must not restart the track that plays or was sent, nor repaint the screens under a pressed button
check('music-unlock-is-quiet', () => {
    const e = musicEnv();
    // before the first send an unlock still works: the frame is created and the target is queued for the ready message
    e.music.unlock();
    assert.equal(e.frames.length, 0, 'nothing to unlock before a situation was asked for');
    e.music.setSituation('title', e.p);
    const f = e.frames[0];
    e.music.unlock();
    assert.equal(e.plays(f).length, 0, 'not ready yet: nothing is sent, the target waits');
    e.emit(f, { startrader: 1, type: 'ready', request: 0, message: 'gain:native' });
    assert.equal(e.plays(f).length, 1, 'the ready message sends the target once');
    // sent to a ready player (answer still open): a gesture sends nothing and tells nobody
    let told = e.changes.length;
    e.music.unlock();
    assert.equal(e.plays(f).length, 1, 'unlock while the track is on its way sends nothing');
    assert.equal(e.changes.length, told, 'and notifies nobody');
    e.emit(f, { startrader: 1, type: 'playing', request: 1 });
    assert.equal(e.music.state().state, 'playing');
    told = e.changes.length;
    e.music.unlock();
    e.music.unlock();
    assert.equal(e.plays(f).length, 1, 'unlock while playing sends nothing');
    assert.equal(e.changes.length, told, 'unlock while playing notifies nobody');
    // a second ready message and a repeated acknowledgement change nothing and tell nobody
    e.emit(f, { startrader: 1, type: 'ready', request: 0, message: 'gain:native' });
    e.emit(f, { startrader: 1, type: 'playing', request: 1 });
    assert.equal(e.changes.length, told, 'a message that changes nothing notifies nobody');
});

check('music-error-and-unavailable', () => {
    const e = musicEnv();
    e.music.setSituation('title', e.p);
    const f = e.frames[0];
    e.emit(f, { startrader: 1, type: 'ready', request: 0, message: 'gain:native' });
    e.emit(f, { startrader: 1, type: 'error', request: 1, message: 'boom' });
    assert.equal(e.music.state().state, 'error');
    assert.equal(e.music.state().frame, true);
    assert.equal(f.posts[f.posts.length - 1].type, 'stop');
    assert.equal(e.box.__warnings.length, 1);
    assert.match(e.box.__warnings[0], /\[startrader\] music boom/);
    const sent = e.plays(f).length;
    e.music.unlock();
    e.music.resume();
    assert.equal(e.plays(f).length, sent, 'a bad code is never re-sent');
    assert.equal(e.music.setSituation('title', e.p), false);
    e.music.setSituation('win', e.p);
    assert.equal(e.plays(f).length, sent + 1, 'different code plays normally');
    e.emit(f, { startrader: 1, type: 'playing', request: 2 });
    assert.equal(e.music.state().state, 'playing');
    e.emit(f, { startrader: 1, type: 'error', request: 2, message: 'again' });
    assert.equal(e.box.__warnings.length, 2, 'one warning per situation');
    // three timeouts make the music unavailable
    const u = musicEnv();
    u.music.setSituation('title', u.p);
    u.clock.advance(15000);
    assert.equal(u.music.state().state, 'error'); assert.equal(u.music.state().failures, 1); assert.equal(u.frames[0].removed, true);
    u.music.setSituation('win', u.p);
    assert.equal(u.frames.length, 2);
    u.emit(u.frames[1], { startrader: 1, type: 'ready', request: 0, message: 'gain:native' });
    u.clock.advance(8000);   // no acknowledgement of the play
    assert.equal(u.music.state().failures, 2); assert.equal(u.frames[1].removed, true);
    u.music.setSituation('loss', u.p);
    assert.equal(u.frames.length, 3);
    u.clock.advance(15000);
    assert.equal(u.music.state().state, 'unavailable'); assert.equal(u.music.state().failures, 3);
    u.music.setSituation('hyper', u.p);
    u.music.unlock(); u.music.resume(); u.music.setMuted(true); u.music.setMuted(false);
    assert.equal(u.frames.length, 3);
    assert.equal(u.music.state().state, 'unavailable');
});

check('music-gain-fallback', () => {
    const e = musicEnv();
    e.music.setSituation('title', e.p);
    const f = e.frames[0];
    e.emit(f, { startrader: 1, type: 'ready', request: 0, message: 'gain:code' });
    assert.equal(e.music.state().gainMode, 'code');
    const level = 0.6 * 0.6 * 0.85;
    assert.equal(e.plays(f)[0].code, e.ST.musicTracks.build('title', Object.assign({}, e.p, { master: level })));
    e.emit(f, { startrader: 1, type: 'playing', request: 1 });
    e.music.setVolume(0.3);
    e.clock.advance(249);
    assert.equal(e.plays(f).length, 1);
    e.clock.advance(1);
    assert.equal(e.plays(f).length, 2);
    assert.equal(e.plays(f)[1].code, e.ST.musicTracks.build('title', Object.assign({}, e.p, { master: 0.3 * 0.3 * 0.85 })));
});

check('music-dispose-clean', () => {
    const e = musicEnv();
    e.music.setSituation('title', e.p);
    const f = e.frames[0];
    e.emit(f, { startrader: 1, type: 'ready', request: 0, message: 'gain:native' });
    e.emit(f, { startrader: 1, type: 'playing', request: 1 });
    e.music.setSituation('combat', e.p);
    e.music.setMuted(true);
    assert.ok(e.clock.pending() > 0);
    assert.equal(e.box.__listeners.length, 1);
    e.music.dispose();
    assert.equal(f.removed, true);
    assert.equal(f.posts[f.posts.length - 1].type, 'stop');
    assert.equal(e.box.__listeners.length, 0);
    assert.equal(e.clock.pending(), 0);
    assert.equal(e.music.state().state, 'off');
    assert.equal(e.music.state().frame, false);
    e.music.dispose();
    assert.equal(e.music.setSituation('cruise', e.p), false);
    e.music.setVolume(1); e.music.setMuted(false); e.music.suspend(); e.music.resume(); e.music.unlock();
    assert.equal(e.frames.length, 1);
    assert.equal(e.clock.pending(), 0);
});

check('music-runtime-log-line-is-not-a-bad-code', () => {
    // R10: a scheduler or synth log line during playback is noted, never a reason to silence the situation for good
    const e = musicEnv();
    e.music.setSituation('title', e.p);
    const f = e.frames[0];
    e.emit(f, { startrader: 1, type: 'ready', request: 0, message: 'gain:native' });
    e.emit(f, { startrader: 1, type: 'playing', request: 1 });
    assert.equal(e.music.state().state, 'playing');
    e.emit(f, { startrader: 1, type: 'runtime', request: 1, message: '[cyclist] error: query failed' });
    e.emit(f, { startrader: 1, type: 'runtime', request: 1, message: '[superdough] error: x' });
    assert.equal(e.music.state().state, 'playing', 'the playing state stays');
    assert.equal(e.box.__warnings.length, 1, 'noted once per situation');
    e.music.setSituation('win', e.p);
    e.clock.advance(1000);
    e.emit(f, { startrader: 1, type: 'playing', request: 2 });
    const sent = e.plays(f).length;
    e.music.setSituation('title', e.p);
    e.clock.advance(7000);
    assert.equal(e.plays(f).length, sent + 1, 'coming back to the same situation plays it again');
    // the player sends runtime lines under their own type and keeps 'error' for failed evaluations
    const src = read('ui/js/desktop/apps/startrader/strudel-player.js');
    assert.ok(src.includes("'runtime'") && src.includes("startsWith('[eval] error')"));
    assert.ok(src.includes('ctx.resume().catch'), 'the sound button survives a rejected resume');
});

// ---------------------------------------------------------------- static checks

check('player-protocol-static', () => {
    const src = read('ui/js/desktop/apps/startrader/strudel-player.js');
    const lines = src.split('\n');
    assert.equal(lines[0], '// SPDX-License-Identifier: AGPL-3.0-or-later');
    assert.equal(lines[1], '// StarTrader music: Strudel runs only in this opaque-origin, network-disabled frame.');
    assert.match(lines[2], /^\(async function \(\) \{/);
    assert.ok(src.includes('meta[name="startrader-parent"]'));
    for (const t of ["'play'", "'volume'", "'stop'", "'ready'", "'playing'", "'sound'", "'error'"]) assert.ok(src.includes(t), t);
    assert.ok(src.includes('65536'));
    assert.ok(src.includes('getSuperdoughAudioController'));
    assert.ok(src.includes('destinationGain'));
    assert.ok(src.includes('maxPolyphony: 64'));
    assert.ok(src.includes("'gain:' + (masterNode() ? 'native' : 'code')"));
    for (const bad of ['fetch', 'XMLHttpRequest', 'import(', 'http://', 'https://', 'innerHTML', 'eval(', 'new Function']) assert.ok(!src.includes(bad), 'player contains ' + bad);
    for (const drum of ["'bd'", "'sd'", "'cp'", "'hh'", "'oh'"]) assert.ok(src.includes('registerSound(' + drum) || src.includes('hat(' + drum), drum);
});

check('route-static', () => {
    const go = read('internal/server/startrader_strudel.go');
    assert.ok(go.includes('/js/vendor/strudel/strudel.js'));
    assert.ok(go.includes('/js/desktop/apps/startrader/strudel-player.js'));
    assert.ok(go.includes('meta name="startrader-parent"'));
    const route = /const startraderStrudelPath = "([^"]+)"/.exec(go)[1];
    assert.equal(route, '/api/desktop/startrader/strudel');
    assert.ok(read('ui/js/desktop/apps/startrader/music.js').includes("'" + route + "'"));
    assert.ok(read('internal/server/server_routes.go').includes('mux.HandleFunc(startraderStrudelPath, s.handleStarTraderStrudel)'));
    assert.ok(read('scripts/build-strudel-vendor.mjs').includes('internal/server/startrader_strudel.go'));
});

check('files-hygiene', () => {
    for (const file of ['sfx.js', 'sfx-recipes.js', 'music-tracks.js', 'music.js', 'strudel-player.js']) {
        const src = fs.readFileSync(path.join(appDir, file), 'utf8');
        assert.ok(src.split('\n').length < 1000, file);
        for (const bad of ['.innerHTML', 'insertAdjacentHTML', 'document.write', 'eval(', 'new Function', 'import(', 'http://', 'https://', 'fetch(']) assert.ok(!src.includes(bad), file + ' contains ' + bad);
        if (file !== 'strudel-player.js') {
            assert.ok(src.includes("const ST = root.StarTrader = root.StarTrader || {};"), file);
        }
    }
    for (const file of ['music-tracks.js', 'sfx-recipes.js']) {
        const src = fs.readFileSync(path.join(appDir, file), 'utf8');
        assert.ok(!src.includes('Math.random') && !src.includes('Date.now'), file);
    }
    const fragment = JSON.parse(read('assets/startrader/i18n/en/l.json'));
    for (const [k, v] of Object.entries(fragment)) { assert.match(k, /^startrader\.(music|sfx|flow)\.[a-zA-Z0-9_]+$/); assert.equal(typeof v, 'string'); }
    assert.ok(Object.keys(fragment).length >= 6);
});

if (failed) process.exit(1);
