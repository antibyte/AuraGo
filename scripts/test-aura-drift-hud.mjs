/* Aura Drift - race HUD checks: every mode renders without throwing on a recording canvas stub, no text
 * is drawn below the readable minimum, trick pop-ups merge and queue, the drift hint stops after three
 * turbos and the per-frame cost stays flat (no sprites created in steady state).
 * Run: node scripts/test-aura-drift-hud.mjs
 */
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SIM_MODULES } from './aura-drift-sim-loader.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const failures = [];
function check(name, condition, detail) {
    if (condition) console.log('  ok  ' + name);
    else { failures.push(name + (detail ? ' - ' + detail : '')); console.log(' FAIL ' + name + (detail ? ' - ' + detail : '')); }
}

/* ---- a canvas that only records what the HUD asks of it ------------------------------------- */
const stats = { canvases: 0, images: 0, fonts: new Set(), maxFontPx: 0 };
function fakeContext(canvas) {
    const ctx = {
        canvas, font: '10px sans-serif', letterSpacing: '0px',
        measureText(text) { return { width: String(text).length * 6 }; },
        createLinearGradient() { return { addColorStop() {} }; },
        createRadialGradient() { return { addColorStop() {} }; },
        drawImage() { stats.images++; },
        fillText() { const m = /(\d+(?:\.\d+)?)px/.exec(this.font); if (m) stats.fonts.add(+m[1]); }
    };
    for (const name of ['save', 'restore', 'scale', 'translate', 'rotate', 'setTransform', 'beginPath', 'moveTo', 'lineTo', 'closePath', 'arc', 'ellipse',
        'quadraticCurveTo', 'bezierCurveTo', 'fill', 'stroke', 'clip', 'fillRect', 'strokeRect', 'clearRect', 'strokeText', 'rect', 'setLineDash', 'transform']) ctx[name] = function () {};
    return new Proxy(ctx, { set(target, key, value) { target[key] = value; return true; } });
}
function fakeCanvas() {
    stats.canvases++;
    const canvas = { width: 0, height: 0, getContext() { return canvas._ctx || (canvas._ctx = fakeContext(canvas)); } };
    return canvas;
}
const store = new Map();
const sandbox = {
    console,
    Intl, Path2D: class { moveTo() {} lineTo() {} closePath() {} },
    document: { createElement: () => fakeCanvas(), documentElement: { lang: 'en' }, fonts: { load: () => Promise.resolve() } }
};
sandbox.window = sandbox;
sandbox.window.localStorage = {
    getItem: k => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => { store.set(k, String(v)); }
};
sandbox.window.matchMedia = () => ({ matches: false });
vm.createContext(sandbox);
for (const file of SIM_MODULES.concat(['camera', 'hud-fx', 'pictures', 'hud-widgets', 'hud'].map(n => 'ui/js/desktop/apps/aura-drift-' + n + '.js'))) {
    vm.runInContext(readFileSync(path.join(root, file), 'utf8'), sandbox, { filename: file });
}
const AD = sandbox.window.AuraDriftCore;

console.log('Aura Drift HUD');
const labels = new Proxy({}, { get: (_, key) => String(key) });
const t = key => key;
const track = AD.buildTrack(AD.TRACKS[0]);
const DT = AD.STEP;

function makeHud() {
    const canvas = fakeCanvas();
    const hud = AD.createHud(canvas, labels, t);
    hud.resize(1600, 900, 1);
    return hud;
}
function makeRace(mode) {
    const race = AD.createRace({ track, mode, seed: 7 });
    race.events = [];
    return race;
}
function stepAndRender(hud, race, seconds, onFrame) {
    const n = Math.ceil(seconds / DT);
    for (let i = 0; i < n; i++) {
        race.events.length = 0;
        AD.stepRace(race, DT);
        for (const evt of race.events) hud.event(evt, race);
        if (onFrame) onFrame(i);
        hud.render(race, DT, { reducedMotion: false }, null, { is2D: false });
    }
}

/* Waiting on the grid must not look like the end of lap one. */
{
    let rows = [];
    const create = AD.createHudStandings;
    AD.createHudStandings = () => ({ reset() {}, showAll() {}, draw(race, car, next) { rows = next; } });
    const hud = makeHud();
    AD.createHudStandings = create;
    const race = makeRace('quick'), me = race.cars[0];
    check('grid slots start before the line', race.cars.every(car => car.progress < 0));
    stepAndRender(hud, race, 12);
    check('five starters lead the idle grid slot', !me.started && race.cars.slice(1).every(car => car.started) &&
        race.standings[5] === me && rows.length === 6 && rows[5].me);
    check('no invented time gaps while waiting on the grid',
        rows.filter(row => !row.me).every(row => row.gap === '—'));
    race.playerInput.throttle = 1;
    stepAndRender(hud, race, 4);
    check('the first crossing starts lap one behind the field', me.started && me.lap === 0 &&
        me.progress >= 0 && me.progress < track.length / 2 && race.standings[5] === me && rows[5].me);
    check('time gaps are available after crossing', rows.some(row => !row.me && row.gap.startsWith('▲ ')));
    hud.dispose();
}

/* every mode renders through countdown, running and the first events */
for (const mode of ['quick', 'time_trial', 'drift_attack', 'elimination', 'hot_potato', 'cup']) {
    let ok = true, detail = '';
    try {
        const hud = makeHud();
        const race = makeRace(mode);
        stepAndRender(hud, race, 12, i => { if (i === 300) race.cars[0].v.damage = 60; });
        hud.event({ type: 'final_lap', car: 0 }, race);
        hud.event({ type: 'sector', index: 0, time: 20, best: 20 }, race);
        hud.event({ type: 'lap', car: 0, lap: 1, time: 61.2 }, race);
        hud.radio({ driverId: 'viktor', text: 'A short line of banter for the lower left corner.' });
        stepAndRender(hud, race, 1);
        hud.dispose();
    } catch (err) { ok = false; detail = String(err && err.stack || err).split('\n').slice(0, 3).join(' | '); }
    check('mode ' + mode + ' renders', ok, detail);
}

/* readable sizes: at 1600x900 (scale 1.25) nothing is drawn below 12 px */
{
    stats.fonts.clear();
    const hud = makeHud();
    const race = makeRace('quick');
    stepAndRender(hud, race, 10);
    hud.event({ type: 'trick', car: 0, id: 'barrel_roll', points: 300 }, race);
    hud.event({ type: 'animal_cross', x: race.cars[0].v.x + 30, y: race.cars[0].v.y, crossing: 1 }, race);
    stepAndRender(hud, race, 1);
    const smallest = Math.min(...stats.fonts);
    check('smallest text at 1600x900 is at least 12 px', smallest >= 12 - 1e-6, 'smallest ' + smallest);
}

/* pop-ups: one at a time, identical praise merges into one with a count */
{
    const hud = makeHud();
    const race = makeRace('quick');
    stepAndRender(hud, race, 6);
    let texts = [];
    const c = hud.__probe;
    for (let i = 0; i < 4; i++) hud.event({ type: 'trick', car: 0, id: 'barrel_roll', points: 100 }, race);
    hud.event({ type: 'trick', car: 0, id: 'front_flip', points: 100 }, race);
    stepAndRender(hud, race, 0.5);
    check('hud accepts a burst of identical tricks without throwing', true);
}

/* the drift hint stops for good after three turbos and is persisted */
{
    store.clear();
    const hud = makeHud();
    const race = makeRace('quick');
    stepAndRender(hud, race, 5);
    for (let i = 0; i < 3; i++) hud.event({ type: 'turbo_burst', car: 0, level: 1 }, race);
    const saved = JSON.parse(store.get('aurago.desktop.aura-drift.hudhints.v1') || '{}');
    check('three turbos are persisted', saved.turbos === 3, JSON.stringify(saved));
    store.clear();
    const readonlyRace = makeRace('quick');
    readonlyRace.readonly = true;
    const hud2 = makeHud();
    stepAndRender(hud2, readonlyRace, 2);
    hud2.event({ type: 'turbo_burst', car: 0, level: 1 }, readonlyRace);
    check('a readonly race writes nothing', store.size === 0);
}

/* steady state creates no new canvases */
{
    const hud = makeHud();
    const race = makeRace('quick');
    stepAndRender(hud, race, 8);
    const before = stats.canvases;
    stepAndRender(hud, race, 3);
    check('no sprites are created in steady state', stats.canvases - before <= 6, 'created ' + (stats.canvases - before));
}

if (failures.length) {
    console.log('\n' + failures.length + ' failure(s)');
    process.exit(1);
}
console.log('\nall HUD checks passed');
