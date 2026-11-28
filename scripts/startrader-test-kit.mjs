// StarTrader test kit: loads the core modules into a guarded vm sandbox and offers the shared test helpers.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

export const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const APP_DIR = 'ui/js/desktop/apps/startrader';
export const SEED = 'amber-falcon-drift';

// The 88 module files in loader order (contract Part X3, "Registration and module manifest"). Rows 1-41 are CORE.
export const MANIFEST = ['core', 'rng', 'names', 'data-goods', 'data-hulls', 'data-equipment', 'data-species',
    'galaxy', 'galaxy-layout', 'galaxy-attrs', 'galaxy-routes', 'factions', 'diplomacy', 'ships', 'economy',
    'economy-trade', 'events', 'npc', 'player', 'player-services', 'law', 'missions-data', 'missions-gen', 'missions',
    'missions-spawn', 'dialogue-data', 'dialogue-data-port', 'dialogue-vars', 'dialogue', 'sim', 'sim-flight',
    'sim-weapons', 'sim-weapons-hit', 'sim-ai', 'sim-ai-roles', 'sim-traffic', 'sim-hails', 'world', 'course',
    'save-clamp', 'save',
    'art', 'portraits', 'planet-pixels', 'planet-art', 'ship-art', 'sfx-recipes', 'sfx', 'music-tracks', 'music',
    'ui-kit-text', 'ui-kit', 'ui-kit-icons', 'input', 'hud', 'view2d-fx', 'view2d', 'models', 'view3d-sky',
    'view3d-planets', 'view3d-ships', 'view3d-fx-shaders', 'view3d-fx-particles', 'view3d-fx', 'view3d-post',
    'view3d-hyper', 'view3d-cameras', 'view3d', 'ship-viewer', 'map-math', 'map-view', 'map-view-system',
    'screens-title', 'screens-menus', 'screens-hub', 'screens-market', 'screens-shared', 'screens-shipyard',
    'screens-outfitter', 'screens-cantina', 'screens-admin', 'screens-map', 'screens-status', 'screens-comm',
    'screens-end', 'flow-space', 'flow', 'app'];
export const CORE = MANIFEST.slice(0, 41);
export const CORE_EXTRA = ['planet-pixels', 'music-tracks'];
export const DOM_MODULES = MANIFEST.slice(41).filter((n) => !CORE_EXTRA.includes(n));
export const ALL_MODULES = MANIFEST.slice();

const BOOTSTRAP = `(function (g) {
    const SafeMath = Object.create(Math);
    Object.defineProperty(SafeMath, 'random', { value() { throw new Error('Math.random in core'); } });
    g.Math = SafeMath;
    const Native = Date;
    class SafeDate extends Native {
        constructor(...args) {
            if (args.length === 0) throw new Error('Date.now in core');
            super(...args);
        }
        static now() { throw new Error('Date.now in core'); }
    }
    g.Date = SafeDate;
})(globalThis);`;

let noteShown = false;

export function createSandbox() {
    const sandbox = { console };
    vm.createContext(sandbox);
    vm.runInContext(BOOTSTRAP, sandbox, { filename: 'startrader-sandbox-bootstrap.js' });
    return sandbox;
}

export function loadInto(sandbox, modules, { need = [] } = {}) {
    const loaded = [];
    const missing = [];
    for (const name of modules) {
        const file = path.join(ROOT_DIR, APP_DIR, name + '.js');
        if (!fs.existsSync(file)) {
            missing.push(name);
            continue;
        }
        vm.runInContext(fs.readFileSync(file, 'utf8'), sandbox, { filename: file });
        loaded.push(name);
    }
    sandbox.__load = { loaded, missing };
    for (const name of need) {
        if (missing.includes(name) || !loaded.includes(name)) {
            throw new Error('startrader-test-kit: missing module ' + name);
        }
    }
    return { loaded, missing };
}

export function loadCore(extraModules = [], { need = ['core', 'rng'] } = {}) {
    const sandbox = createSandbox();
    const result = loadInto(sandbox, CORE.concat(extraModules), { need });
    if (result.missing.length && !noteShown) {
        noteShown = true;
        console.log('NOTE skipped modules that do not exist yet: ' + result.missing.join(', '));
    }
    return sandbox.StarTrader;
}

export function loaderModules() {
    const file = path.join(ROOT_DIR, 'ui/js/desktop/core/module-loader.js');
    if (!fs.existsSync(file)) return null;
    const src = fs.readFileSync(file, 'utf8');
    const m = /['"]?startrader['"]?\s*:\s*\{/.exec(src);
    if (!m) return null;
    const rest = src.slice(m.index);
    const open = rest.search(/scripts\s*:\s*\[/);
    if (open < 0) return null;
    const from = rest.indexOf('[', open);
    const to = rest.indexOf(']', from);
    const block = rest.slice(from, to < 0 ? rest.length : to);
    const out = [];
    const re = /\/js\/desktop\/apps\/startrader\/([a-z0-9-]+)\.js/g;
    let hit;
    while ((hit = re.exec(block))) out.push(hit[1]);
    return out;
}

export function checkLoaderOrder() {
    const order = loaderModules();
    if (order === null) return { ok: null, order: null, missing: [], unknown: [], misordered: [] };
    const known = new Set(ALL_MODULES);
    const coreSet = new Set(CORE.concat(CORE_EXTRA));
    const expected = CORE.concat(CORE_EXTRA);
    const coreOrder = order.filter((n) => coreSet.has(n));
    const coreOk = coreOrder.length === expected.length && coreOrder.every((n, i) => n === expected[i]);
    const unknown = order.filter((n) => !known.has(n));
    const missing = ALL_MODULES.filter((n) => !order.includes(n));
    const misordered = [];
    let high = -1;
    for (const n of order) {
        const idx = ALL_MODULES.indexOf(n);
        if (idx < 0) continue;
        if (idx < high) misordered.push(n);
        else high = idx;
    }
    const appLast = order[order.length - 1] === 'app';
    return { ok: coreOk && unknown.length === 0 && appLast, order, missing, unknown, misordered };
}

// ---- check runner -----------------------------------------------------------------------------

const startedAt = Date.now();
let checkCount = 0;

export async function check(name, fn) {
    try {
        await fn();
    } catch (err) {
        console.log('FAIL ' + name);
        console.log(err && err.stack ? err.stack : String(err));
        process.exit(1);
    }
    checkCount += 1;
    console.log('PASS ' + name);
}

export function skip(name, reason) {
    console.log('SKIP ' + name + (reason ? ' (' + reason + ')' : ''));
}

export function summary() {
    console.log('ok ' + checkCount + ' checks in ' + (Date.now() - startedAt) + ' ms');
}

// ---- static scans -----------------------------------------------------------------------------

const SCAN_RULES = [
    [/Math\.random\s*\(/, 'Math.random'],
    [/Date\.now\s*\(/, 'Date.now'],
    [/\b(setTimeout|setInterval|requestAnimationFrame)\b/, 'timer'],
    [/\b(document|window|localStorage)\s*\./, 'DOM access'],
    [/\.innerHTML\b/, 'innerHTML'],
    [/\beval\s*\(/, 'eval'],
    [/new\s+Function\b/, 'new Function'],
    [/https?:\/\//, 'URL string'],
    [/\bimport\s*\(/, 'dynamic import'],
    [/\bfetch\s*\(/, 'fetch']
];
const LOADER_LINE = "typeof window !== 'undefined' ? window : globalThis";

export function lineCount(relPath) {
    const text = fs.readFileSync(path.join(ROOT_DIR, relPath), 'utf8');
    const lines = text.split('\n');
    if (lines.length && lines[lines.length - 1] === '') lines.pop();
    return lines.length;
}

export function scanCore(moduleName) {
    const rel = APP_DIR + '/' + moduleName + '.js';
    const text = fs.readFileSync(path.join(ROOT_DIR, rel), 'utf8');
    const lines = text.split('\n');
    const out = [];
    if (!/^\/\* StarTrader [a-z0-9-]+: .* DOM-free\. \*\/\s*$/.test(lines[0])) {
        out.push(moduleName + ':1 missing header line');
    }
    lines.forEach((line, i) => {
        const clean = line.split(LOADER_LINE).join('');
        for (const [re, label] of SCAN_RULES) {
            if (re.test(clean)) out.push(moduleName + ':' + (i + 1) + ' ' + label);
        }
    });
    if (lineCount(rel) >= 1000) out.push(moduleName + ' has ' + lineCount(rel) + ' lines');
    return out;
}

// ---- storage, JSON safety, fragments ----------------------------------------------------------

export function fakeStorage(initial = {}, { quotaBytes = Infinity } = {}) {
    const data = new Map(Object.entries(initial).map(([k, v]) => [k, String(v)]));
    const bytes = () => {
        let total = 0;
        for (const [k, v] of data) total += k.length + v.length;
        return total;
    };
    return {
        get(key) { return data.has(key) ? data.get(key) : null; },
        set(key, value) {
            const text = String(value);
            const old = data.has(key) ? key.length + data.get(key).length : 0;
            if (bytes() - old + key.length + text.length > quotaBytes) {
                const err = new Error('quota exceeded');
                err.name = 'QuotaExceededError';
                throw err;
            }
            data.set(key, text);
        },
        remove(key) { data.delete(key); },
        keys() { return Array.from(data.keys()); },
        dump() { return Object.fromEntries(data); },
        bytes
    };
}

export function assertJsonSafe(value, label = 'value') {
    const stack = new Set();
    const walk = (v, where) => {
        const type = typeof v;
        if (v === null || type === 'string' || type === 'boolean') return;
        if (type === 'number') {
            if (!Number.isFinite(v)) throw new Error('not JSON safe: non-finite number at ' + where);
            return;
        }
        if (type !== 'object') throw new Error('not JSON safe: ' + type + ' at ' + where);
        if (ArrayBuffer.isView(v)) throw new Error('not JSON safe: typed array at ' + where);
        const tag = Object.prototype.toString.call(v);
        if (tag === '[object Map]' || tag === '[object Set]' || tag === '[object Date]') {
            throw new Error('not JSON safe: ' + tag + ' at ' + where);
        }
        if (stack.has(v)) throw new Error('not JSON safe: cycle at ' + where);
        const proto = Object.getPrototypeOf(v);
        if (proto !== null && !Array.isArray(v) && Object.getPrototypeOf(proto) !== null) {
            throw new Error('not JSON safe: class instance at ' + where);
        }
        stack.add(v);
        if (Array.isArray(v)) {
            for (let i = 0; i < v.length; i++) {
                if (v[i] === undefined) throw new Error('not JSON safe: undefined in array at ' + where + '[' + i + ']');
                walk(v[i], where + '[' + i + ']');
            }
        } else {
            for (const k of Object.keys(v)) walk(v[k], where + '.' + k);
        }
        stack.delete(v);
    };
    walk(value, label);
}

export function jsonClone(value) {
    return value === undefined ? undefined : JSON.parse(JSON.stringify(value));
}

export function readFragment(wpLetter) {
    const file = path.join(ROOT_DIR, 'assets/startrader/i18n/en', String(wpLetter).toLowerCase() + '.json');
    return JSON.parse(fs.readFileSync(file, 'utf8'));
}

export function collectTextRefs(value) {
    const keys = [];
    const seen = new Set();
    const walk = (v) => {
        if (!v || typeof v !== 'object' || seen.has(v)) return;
        seen.add(v);
        if (!Array.isArray(v) && typeof v.key === 'string' && v.key.startsWith('startrader.') &&
            (v.params === undefined || (v.params && typeof v.params === 'object'))) {
            keys.push(v.key);
        }
        for (const k of Object.keys(v)) walk(v[k]);
    };
    walk(value);
    return keys;
}

// ---- sample world -----------------------------------------------------------------------------

let worldFactory = null;

export function setWorldFactory(fn) {
    worldFactory = fn;
}

export function sampleWorld(ST, opts = {}) {
    if (worldFactory) return worldFactory(ST, opts);
    if (ST.world && ST.world.create) {
        return ST.world.create({ seed: SEED, scenario: 'trader', name: 'Tester', difficulty: 'normal', ...opts });
    }
    let player;
    if (ST.player && ST.player.create) {
        player = ST.player.create({ name: 'Tester', scenario: 'trader' });
    } else {
        const hull = ST.hulls.get('sparrow');
        const fit = {};
        for (const slot of ['primary', 'secondary', 'turret', 'utility']) fit[slot] = hull.fit0[slot].slice();
        const ammo = {};
        for (const slot of ['primary', 'secondary', 'turret']) {
            for (const id of fit[slot]) {
                const item = id && ST.equipment.get(id);
                if (item && item.weapon && item.weapon.ammo > 0) ammo[id] = item.weapon.ammo;
            }
        }
        player = {
            name: 'Tester', scenario: 'trader', credits: 2000, debt: 0, insurance: false,
            ship: { hull: 'sparrow', name: 'Wanderer', livery: null, hp: hull.hp, fuel: hull.fuel, fit, ammo },
            cargo: {}, rep: {}, legal: {}, marque: {},
            stats: { profit: 0, trades: 0, jumps: 0, kills: 0, piracy: 0, bounties: 0, missions: 0, days: 0, distance: 0 },
            passes: { gate: false }
        };
    }
    return {
        v: ST.VERSION, seed: SEED, day: 0, player,
        loc: { g: 0, s: 0, dock: null, pos: null },
        diplo: {}, markets: {}, merchants: {}, known: {},
        missions: { active: [], boards: {}, done: 0 },
        events: [], news: [], log: [], flags: {},
        settings: { difficulty: 'normal' }
    };
}

export function fittedFuelRange(ST, hullId, utilityIds) {
    const hull = ST.hulls.get(hullId);
    let fuel = hull.fuel;
    let range = hull.range;
    for (const id of utilityIds || []) {
        const item = ST.equipment.get(id);
        if (!item) continue;
        fuel += item.stats.fuel || 0;
        range += item.stats.range || 0;
    }
    // ShipStats names the tank capacity `fuel`; `fuelMax` stays as an alias for callers written earlier.
    return { fuel, fuelMax: fuel, range, fuelRate: hull.fuelRate };
}
