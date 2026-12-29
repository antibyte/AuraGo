// StarTrader WP-H suite: course, map maths, map view files, map screen, stylesheet and text keys.
// Usage: node scripts/test-startrader-map.mjs [--allow-missing]
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {
    ROOT_DIR, APP_DIR, SEED, CORE, createSandbox, loadInto, check, summary, scanCore, lineCount
} from './startrader-test-kit.mjs';

const allowMissing = process.argv.includes('--allow-missing');
const H_MODULES = ['map-math', 'map-view-galaxy', 'map-view', 'map-view-universe', 'map-view-system', 'screens-map-model', 'screens-map-side', 'screens-map'];
const H_FILES = ['course'].concat(H_MODULES);
const CSS_FILE = 'ui/css/desktop-app-startrader-map.css';
const FRAGMENT = 'assets/startrader/i18n/en/h.json';

let pendingCount = 0;

// objects from the vm sandbox have foreign prototypes, so compare their JSON form
function plain(v) {
    return v === undefined ? undefined : JSON.parse(JSON.stringify(v));
}

function eq(a, b, message) {
    assert.deepEqual(plain(a), plain(b), message);
}

function pending(name, why) {
    pendingCount += 1;
    console.log('PENDING ' + name + ' (needs ' + why + ')');
}

// ---- sandbox ----------------------------------------------------------------------------------------

const sandbox = createSandbox();
const coreList = CORE.includes('course') ? CORE : CORE.slice(0, CORE.indexOf('save')).concat(['course'], CORE.slice(CORE.indexOf('save')));
const loaded = loadInto(sandbox, coreList.concat(H_MODULES), { need: ['core', 'rng', 'galaxy', 'galaxy-routes', 'course'] });
const ST = sandbox.StarTrader;
const have = (name) => loaded.loaded.includes(name);

function needs(name, modules, fn) {
    const missing = modules.filter((m) => !have(m));
    if (missing.length) {
        if (allowMissing) {
            pending(name, missing.join(', '));
            return Promise.resolve();
        }
        return check(name, () => { throw new Error('missing modules: ' + missing.join(', ')); });
    }
    return check(name, fn);
}

function read(rel) {
    return fs.readFileSync(path.join(ROOT_DIR, rel), 'utf8');
}

function mkWorld(g = ST.galaxy.START_G, s = 0) {
    return {
        v: 1, seed: SEED, day: 3200,
        player: { ship: { hull: 'sparrow', name: 'T', livery: null, hp: 100, fuel: 500, fit: {}, ammo: {} }, passes: { gate: false }, cargo: {} },
        loc: { g, s, dock: null, pos: null }, diplo: {}, known: {}, course: null
    };
}

function laneNeighbours(galaxy, s) {
    const out = [];
    galaxy.lanes.forEach((l) => {
        if (l[0] === s) out.push(l[1]);
        if (l[1] === s) out.push(l[0]);
    });
    return out.sort((a, b) => a - b);
}

// ---- h-load, h-static, h-css, h-keys ----------------------------------------------------------------

await check('h-load', () => {
    for (const name of H_MODULES) assert.ok(have(name), 'file did not load: ' + name);
    assert.equal(typeof ST.mapView.create, 'function');
    assert.equal(typeof ST.mapViewModes.system.draw, 'function');
    assert.equal(typeof ST.mapViewModes.universe.draw, 'function');
    assert.equal(typeof ST.mapViewModes.galaxy.draw, 'function');
    assert.equal(typeof ST.screens.map.create, 'function');
    for (const f of ['panel', 'tooltip', 'search']) assert.equal(typeof ST.screens.map[f], 'function');
    for (const f of ['get', 'set', 'clear', 'nextHop', 'step', 'galaxyPath', 'gatePlan', 'sanitize']) assert.equal(typeof ST.course[f], 'function');
});

await check('h-course-remembers-a-port-through-gates-and-the-final-leg', () => {
    const world = ST.world.create({ seed: SEED, name: 'Pilot', scenario: 'trader' });
    const u = ST.galaxy.universe(SEED);
    const to = u.galaxies.findIndex((g, i) => ST.course.galaxyPath(u, world.loc.g, i).length >= 3);
    const galaxy = ST.galaxy.galaxy(SEED, to);
    const body = galaxy.systems.flatMap((sys) => ST.galaxy.dockables(sys))[0];
    assert.ok(ST.course.plot(world, body.id));
    eq(ST.course.sanitize(plain(world.course), world), world.course);
    assert.equal(ST.course.sanitize({ ...world.course, target: world.loc.dock }, world), null);
    world.loc.dock = null;
    let gates = 0;
    while (world.loc.g !== to && gates < u.galaxies.length) {
        world.loc.s = world.course.path.at(-1);
        const gate = ST.routes.gateOf(ST.world.galaxy(world), world.loc.s);
        Object.assign(world.loc, { g: gate.toG, s: gate.toS });
        assert.equal(ST.course.step(world), 'replanned');
        assert.equal(ST.course.destination(world).id, body.id);
        gates++;
    }
    assert.ok(gates >= 2 && world.loc.g === to);
    world.loc.s = world.course.path.at(-1);
    assert.equal(ST.course.step(world), 'onroute');
    assert.equal(ST.nextStep.harbour(world), body.id);
    world.loc.dock = body.id;
    assert.equal(ST.course.step(world), 'arrived');
});

await check('h-universe-neighbours-select-without-booking-a-flight', () => {
    const world = mkWorld();
    const g = world.loc.g;
    const links = ST.galaxy.stub(SEED, g).links;
    const rows = [], selected = [];
    const panel = ST.mapSide.build({
        E: (_, props) => props, T: String, num: String, kv: String, section: String,
        head: { appendChild() {} }, body: { appendChild(row) { if (row.data?.galaxy !== undefined) rows.push(row); } },
        selectGalaxy: (id) => selected.push(id)
    });
    assert.ok(panel.galaxyCard(world, g) && rows.length);
    eq(rows.map((r) => r.data.galaxy), links);
    const first = rows[0];
    eq(first.attrs, { role: 'button', tabindex: '0' });
    let consumed = false;
    first.on.keydown({ key: 'Enter', preventDefault() { consumed = true; } });
    rows.at(-1).on.click();
    eq(selected, [links[0], links.at(-1)]);
    assert.ok(consumed && !world.course);
});

await check('h-static', () => {
    const bad = [];
    const rules = [
        [/\.innerHTML\b/, 'innerHTML'], [/insertAdjacentHTML/, 'insertAdjacentHTML'], [/document\.write/, 'document.write'],
        [/\bfetch\s*\(/, 'fetch'], [/\beval\s*\(/, 'eval'], [/new\s+Function\b/, 'new Function'], [/\bimport\s*\(/, 'import('],
        [/https?:\/\//, 'URL string'], [/^\s*(import|export)\s/m, 'ES module syntax'], [/\bST\.music\b/, 'ST.music']
    ];
    for (const f of H_FILES) {
        const rel = APP_DIR + '/' + f + '.js';
        const text = read(rel);
        for (const [re, label] of rules) if (re.test(text)) bad.push(f + ': ' + label);
        if (lineCount(rel) >= 1000) bad.push(f + ' has ' + lineCount(rel) + ' lines');
        const lines = text.split('\n');
        if (!/^\/\* StarTrader [a-z0-9-]+: .*\*\/\s*$/.test(lines[0])) bad.push(f + ': header line');
        if (!text.includes('const ST = root.StarTrader = root.StarTrader || {};')) bad.push(f + ': namespace line');
        const classes = [];
        const re = /className:\s*((?:'[^']*'|"[^"]*"|\s*[+?:()]\s*|[A-Za-z_.]+\s*===\s*'[^']*'|\s)+)/g;
        let m;
        while ((m = re.exec(text))) {
            const lits = m[1].match(/'[^']*'/g) || [];
            lits.forEach((l) => l.slice(1, -1).split(/\s+/).filter(Boolean).forEach((c) => classes.push(c)));
        }
        classes.forEach((c) => {
            if (!/^(stt-|is-)/.test(c) || /^stt-(cc|ad)-/.test(c)) bad.push(f + ': class ' + c);
        });
    }
    for (const f of ['course', 'map-math']) {
        const text = read(APP_DIR + '/' + f + '.js').split("typeof window !== 'undefined' ? window : globalThis").join('');
        if (/\b(document|window)\b/.test(text)) bad.push(f + ': document or window');
    }
    for (const f of ['course', 'map-math', 'screens-map-model']) {
        const problems = scanCore(f);
        problems.forEach((p) => bad.push(p));
    }
    eq(bad, []);
});

function parseCss(text) {
    const src = text.replace(/\/\*[\s\S]*?\*\//g, '');
    const rules = [];
    const frames = [];
    const atRules = [];
    (function walk(css, stack) {
        let i = 0;
        while (i < css.length) {
            const open = css.indexOf('{', i);
            if (open < 0) break;
            const prelude = css.slice(i, open).trim();
            let depth = 1;
            let j = open + 1;
            while (j < css.length && depth > 0) {
                if (css[j] === '{') depth += 1;
                else if (css[j] === '}') depth -= 1;
                j += 1;
            }
            const inner = css.slice(open + 1, j - 1);
            if (prelude.startsWith('@')) {
                atRules.push(prelude);
                if (/^@(media|container|supports)/.test(prelude)) walk(inner, stack.concat([prelude]));
                else if (/^@keyframes/.test(prelude)) frames.push({ name: prelude.split(/\s+/)[1], stack: stack });
            } else {
                rules.push({ selector: prelude, body: inner, stack: stack });
            }
            i = j;
        }
    })(src, []);
    return { rules, frames, atRules };
}

const NAMED = ('aliceblue antiquewhite aqua aquamarine azure beige bisque black blanchedalmond blue blueviolet brown burlywood cadetblue ' +
    'chartreuse chocolate coral cornflowerblue cornsilk crimson cyan darkblue darkcyan darkgoldenrod darkgray darkgreen darkgrey darkkhaki ' +
    'darkmagenta darkolivegreen darkorange darkorchid darkred darksalmon darkseagreen darkslateblue darkslategray darkslategrey darkturquoise ' +
    'darkviolet deeppink deepskyblue dimgray dimgrey dodgerblue firebrick floralwhite forestgreen fuchsia gainsboro ghostwhite gold goldenrod ' +
    'gray green greenyellow grey honeydew hotpink indianred indigo ivory khaki lavender lavenderblush lawngreen lemonchiffon lightblue lightcoral ' +
    'lightcyan lightgoldenrodyellow lightgray lightgreen lightgrey lightpink lightsalmon lightseagreen lightskyblue lightslategray lightslategrey ' +
    'lightsteelblue lightyellow lime limegreen linen magenta maroon mediumaquamarine mediumblue mediumorchid mediumpurple mediumseagreen ' +
    'mediumslateblue mediumspringgreen mediumturquoise mediumvioletred midnightblue mintcream mistyrose moccasin navajowhite navy oldlace olive ' +
    'olivedrab orange orangered orchid palegoldenrod palegreen paleturquoise palevioletred papayawhip peachpuff peru pink plum powderblue purple ' +
    'rebeccapurple red rosybrown royalblue saddlebrown salmon sandybrown seagreen seashell sienna silver skyblue slateblue slategray slategrey ' +
    'snow springgreen steelblue tan teal thistle tomato turquoise violet wheat white whitesmoke yellow yellowgreen').split(' ');

await check('h-css', () => {
    const text = read(CSS_FILE);
    const css = parseCss(text);
    const bad = [];
    if (/@import|@font-face|url\(|!important/.test(text)) bad.push('import, font-face, url() or !important');
    if (css.rules.length < 40) bad.push('too few rules');
    let paletteRules = 0;
    const palette = {};
    for (const rule of css.rules) {
        const sels = rule.selector.split(',').map((s) => s.trim());
        sels.forEach((s) => {
            if (!s.startsWith('.stt-app')) bad.push('selector outside .stt-app: ' + s);
            (s.match(/\.[A-Za-z_][\w-]*/g) || []).forEach((c) => {
                const n = c.slice(1);
                if (!/^(stt-|is-)/.test(n) || /^stt-(cc|ad)-/.test(n)) bad.push('class ' + n);
            });
        });
        const decls = rule.body.split(';').map((d) => d.trim()).filter(Boolean).map((d) => {
            const k = d.indexOf(':');
            return [d.slice(0, k).trim(), d.slice(k + 1).trim()];
        });
        const inPalette = rule.selector === '.stt-app .stt-h';
        for (const [prop, value] of decls) {
            if (prop.startsWith('--')) {
                if (!inPalette) bad.push('custom property outside the palette rule: ' + prop);
                else if (!prop.startsWith('--stt-h-')) bad.push('palette rule declares ' + prop);
                else palette[prop] = value;
            } else if (inPalette) {
                bad.push('palette rule declares ' + prop);
            }
            if (/#[0-9a-fA-F]{3,8}\b/.test(value) && !(inPalette && prop.startsWith('--stt-h-'))) bad.push('hex outside the palette: ' + prop + ' in ' + rule.selector);
            if (/\b(rgb|hsl)a?\(/i.test(value)) bad.push('rgb or hsl: ' + prop);
            const plain = value.replace(/var\([^)]*\)/g, ' ');
            plain.split(/[^a-z-]+/i).filter(Boolean).forEach((w) => {
                if (NAMED.includes(w.toLowerCase())) bad.push('named colour ' + w + ' in ' + prop);
            });
            if (/^(transition|animation)/.test(prop) && !rule.stack.some((a) => /prefers-reduced-motion:\s*no-preference/.test(a))) {
                bad.push('motion outside the reduced-motion block: ' + rule.selector);
            }
        }
        if (inPalette) paletteRules += 1;
    }
    assert.equal(paletteRules, 1, 'exactly one .stt-app .stt-h rule');
    eq(Object.keys(palette), ['--stt-h-accent', '--stt-h-ink', '--stt-h-ink-dim', '--stt-h-panel', '--stt-h-line']);
    assert.equal(palette['--stt-h-accent'], 'var(--stt-amber)');
    assert.equal(palette['--stt-h-ink'], '#e8e2d0');
    assert.equal(palette['--stt-h-ink-dim'], '#9a9686');
    assert.equal(palette['--stt-h-panel'], '#0c1018e6');
    assert.equal(palette['--stt-h-line'], '#34405a');
    css.frames.forEach((f) => {
        if (!/^stt-/.test(f.name)) bad.push('keyframes name ' + f.name);
        if (!f.stack.some((a) => /no-preference/.test(a))) bad.push('keyframes outside the motion block ' + f.name);
    });
    css.atRules.forEach((a) => {
        if (!/^@(media|container|keyframes)/.test(a)) bad.push('at-rule ' + a);
    });
    eq(bad, []);
});

await check('h-keys', () => {
    const raw = read(FRAGMENT);
    const json = JSON.parse(raw);
    const keys = Object.keys(json);
    assert.ok(keys.length >= 60, 'fragment has ' + keys.length + ' keys');
    const re = /^startrader(\.[A-Za-z0-9_]+){2,}$/;
    keys.forEach((k) => {
        assert.ok(re.test(k) && k.startsWith('startrader.map.'), 'bad key ' + k);
        assert.equal(typeof json[k], 'string');
        assert.ok(json[k].trim().length > 0, 'empty text ' + k);
        assert.ok(!/https?:\/\//.test(json[k]), 'URL in ' + k);
        assert.equal((raw.match(new RegExp('"' + k.replace(/\./g, '\\.') + '"\\s*:', 'g')) || []).length, 1, 'duplicate key ' + k);
    });
    // the dictionary is the merge of all fragments on disk; keys of c, d, e and m that are not written yet are pending
    const dir = path.join(ROOT_DIR, 'assets/startrader/i18n/en');
    const frags = {};
    fs.readdirSync(dir).filter((f) => f.endsWith('.json')).forEach((f) => { frags[f.slice(0, -5)] = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')); });
    const merged = new Set(Object.values(frags).flatMap((o) => Object.keys(o)));
    Object.keys(frags).filter((n) => n !== 'h').forEach((n) => {
        Object.keys(frags[n]).forEach((k) => assert.ok(!(k in json), 'key of h.json also defined in ' + n + '.json: ' + k));
    });
    const absentOwners = ['c', 'd', 'e', 'm'].filter((n) => !frags[n]);
    const literals = new Set();
    const prefixes = new Set();
    const source = H_FILES.map((f) => read(APP_DIR + '/' + f + '.js')).join('\n');
    (source.match(/'startrader\.[A-Za-z0-9_.]*'/g) || []).forEach((l) => {
        const key = l.slice(1, -1);
        if (/[._]$/.test(key)) prefixes.add(key);
        else literals.add(key);
    });
    const unknown = [];
    const pendingKeys = [];
    const place = (k) => {
        if (merged.has(k)) return;
        if (allowMissing && absentOwners.length && !k.startsWith('startrader.map.')) pendingKeys.push(k);
        else unknown.push(k);
    };
    literals.forEach(place);
    eq(unknown, [], 'literal keys missing in the merged dictionary');
    prefixes.forEach((p) => {
        if (!Array.from(merged).some((k) => k.startsWith(p))) place(p);
    });
    eq(unknown, [], 'prefixes without any key');
    if (pendingKeys.length) console.log('PENDING h-keys keys of ' + absentOwners.join(', ') + '.json (not on disk yet): ' + pendingKeys.join(', '));
    const unused = keys.filter((k) => !literals.has(k) && !(k.endsWith('_one') && literals.has(k.slice(0, -4))) && ![...prefixes].some((p) => k.startsWith(p) && p !== 'startrader.map.'));
    eq(unused, [], 'keys never used');
    ['mode_galaxy', 'mode_system', 'mode_universe', 'overlay_none', 'overlay_political', 'overlay_economy', 'overlay_security', 'overlay_price',
        'svc_shipyard', 'svc_outfitter', 'svc_cantina', 'svc_admin', 'svc_black'].forEach((n) => assert.ok(json['startrader.map.' + n], 'missing family key ' + n));
});

// ---- map maths --------------------------------------------------------------------------------------

const M = ST.mapMath;
const MODE_LIST = ['galaxy', 'system', 'universe'];

await check('map-fit', () => {
    const cam = M.fit('galaxy', 800, 600, { x0: 0, y0: 0, x1: 1000, y1: 500 });
    assert.ok(Math.abs(cam.z0 - 0.8) < 1e-12, 'x axis is the tighter one');
    assert.equal(cam.zoom, cam.z0);
    eq([cam.cx, cam.cy], [500, 250]);
    const mid = M.toScreen(cam, 'galaxy', 800, 600, 500, 250);
    eq(mid, [400, 300]);
    const tall = M.fit('system', 800, 600, { x0: -100, y0: -400, x1: 100, y1: 400 });
    assert.ok(Math.abs(tall.z0 - 0.75) < 1e-12, 'y axis is the tighter one');
    eq([tall.cx, tall.cy], [0, 0]);
});

await check('map-roundtrip', () => {
    for (const mode of MODE_LIST) {
        const cam = { cx: 123.4, cy: -56.7, zoom: 2.25, z0: 0.9 };
        for (const p of [[0, 0], [300, 410], [-77.7, 1234.5], [999, -1]]) {
            const s = M.toScreen(cam, mode, 900, 600, p[0], p[1]);
            const w = M.toWorld(cam, mode, 900, 600, s[0], s[1]);
            assert.ok(Math.abs(w[0] - p[0]) < 1e-6 && Math.abs(w[1] - p[1]) < 1e-6, mode + ' ' + p);
        }
    }
    const up = M.toScreen({ cx: 0, cy: 0, zoom: 1, z0: 1 }, 'system', 100, 100, 0, 10);
    assert.ok(up[1] < 50, 'system y points up');
    const down = M.toScreen({ cx: 0, cy: 0, zoom: 1, z0: 1 }, 'galaxy', 100, 100, 0, 10);
    assert.ok(down[1] > 50, 'galaxy y points down');
});

await check('map-zoomat', () => {
    for (const mode of MODE_LIST) {
        const cam = { cx: 400, cy: 300, zoom: 1.5, z0: 1 };
        const [sx, sy] = [210, 480];
        const before = M.toWorld(cam, mode, 900, 600, sx, sy);
        const next = M.zoomAt(cam, mode, 900, 600, sx, sy, 1.7);
        const after = M.toScreen(next, mode, 900, 600, before[0], before[1]);
        assert.ok(Math.abs(after[0] - sx) < 0.5 && Math.abs(after[1] - sy) < 0.5, mode + ' fixed point');
        assert.ok(Math.abs(next.zoom - 1.5 * 1.7) < 1e-9);
        const hi = M.zoomAt(cam, mode, 900, 600, sx, sy, 1e6);
        const lo = M.zoomAt(cam, mode, 900, 600, sx, sy, 1e-6);
        assert.equal(hi.zoom, M.ZOOM[mode][1] * cam.z0);
        assert.equal(lo.zoom, M.ZOOM[mode][0] * cam.z0);
    }
    eq(M.ZOOM, { galaxy: [0.8, 10], system: [0.8, 40], universe: [0.8, 4] });
});

await check('map-pick', () => {
    const pts = [[10, 10], [30, 10], [100, 100]];
    assert.equal(M.pick(pts, 20, 10, 12), 0, 'tie goes to the lower index');
    assert.equal(M.pick(pts, 29, 12, 12), 1);
    assert.equal(M.pick(pts, 300, 300, 12), -1);
    assert.equal(M.pick(pts, 100, 112, 12), 2, 'exactly on the radius counts');
    assert.equal(M.pick(pts, 100, 113, 12), -1);
    assert.equal(M.pick([], 0, 0, 12), -1);
});

await check('map-reach', () => {
    const r = M.reach({ range: 50, fuelRate: 0.5 }, 10);
    assert.equal(r.range, 50);
    assert.equal(r.fuelReach, 20);
    assert.equal(M.reach({ range: 30, fuelRate: 0 }, 10).fuelReach, Infinity);
});

await check('map-security-ramp', () => {
    const ramp = ['#d8402f', '#e07a2f', '#e0b42f', '#b8d040', '#6cc56a', '#3fa7d6'];
    ramp.forEach((c, i) => assert.equal(M.securityColor(i), c));
    assert.equal(M.securityColor(-4), ramp[0]);
    assert.equal(M.securityColor(9), ramp[5]);
    assert.equal(M.securityColor(2.4), ramp[2]);
    assert.equal(M.economyColor('trade_hub'), '#f2d24a');
    assert.equal(M.economyColor('pirate_haven'), '#5a2a2a');
    assert.equal(M.economyColor('nope'), '#6a6f78');
    assert.equal(M.economyColor(null), '#6a6f78');
    eq(Object.keys(M.STAR_PX), ['O', 'B', 'A', 'F', 'G', 'K', 'M', 'wd', 'ns', 'binary']);
});

function richSystem(galaxy) {
    for (let s = 0; s < galaxy.systems.length; s++) {
        const docks = ST.galaxy.dockables(galaxy.systems[s]);
        if (docks.length >= 2) return { s, docks };
    }
    throw new Error('no system with two ports');
}

await check('map-pricecell', () => {
    const g = ST.galaxy.START_G;
    const galaxy = ST.galaxy.galaxy(SEED, g);
    const { s, docks } = richSystem(galaxy);
    const good = ST.goods.LIST.find((c) => c.base % 5 === 0);
    const w = mkWorld(g, 0);
    assert.equal(M.priceCell(w, g, s, good.id, 'buy'), null, 'no data');
    const at = (dock, buy, sell, day) => {
        w.known[g] = w.known[g] || { visited: [], prices: {} };
        w.known[g].prices[dock.id] = { day, buy: { [good.id]: buy }, sell: { [good.id]: sell } };
    };
    at(docks[0], Math.round(good.base * 1.25), Math.round(good.base * 0.9), w.day);
    at(docks[1], Math.round(good.base * 0.8), Math.round(good.base * 1.3), w.day);
    const buy = M.priceCell(w, g, s, good.id, 'buy');
    assert.equal(buy.dockId, docks[1].id, 'minimum buy');
    assert.equal(buy.price, Math.round(good.base * 0.8));
    const sell = M.priceCell(w, g, s, good.id, 'sell');
    assert.equal(sell.dockId, docks[1].id, 'maximum sell');
    at(docks[0], Math.round(good.base * 0.6), good.base, w.day);
    at(docks[1], Math.round(good.base * 1.6), good.base, w.day);
    const low = M.priceCell(w, g, s, good.id, 'buy');
    assert.ok(Math.abs(low.ratio - 0.6) < 1e-9);
    assert.equal(low.color, '#3fbf6a');
    at(docks[0], Math.round(good.base * 1.6), good.base, w.day);
    assert.equal(M.priceCell(w, g, s, good.id, 'buy').color, '#e04a3a');
    assert.equal(M.priceCell(w, g, s, good.id, 'sell').alpha, 1);
    at(docks[0], good.base, good.base, w.day - 60);
    at(docks[1], good.base, good.base, w.day - 30);
    const tie = M.priceCell(w, g, s, good.id, 'buy');
    assert.equal(tie.dockId, docks[1].id, 'ties go to the newer day');
    assert.ok(Math.abs(tie.alpha - 0.5) < 1e-9);
    at(docks[1], good.base, good.base, w.day - 60);
    assert.equal(M.priceCell(w, g, s, good.id, 'buy').alpha, 0.35);
    at(docks[1], good.base, good.base, w.day - 300);
    at(docks[0], good.base, good.base, w.day - 300);
    assert.equal(M.priceCell(w, g, s, good.id, 'buy').alpha, 0.35, 'alpha floor');
    // the sell colour runs the other way: a high sell price is green
    at(docks[0], good.base, Math.round(good.base * 1.6), w.day);
    at(docks[1], good.base, Math.round(good.base * 1.6), w.day);
    assert.equal(M.priceCell(w, g, s, good.id, 'sell').color, '#3fbf6a');
});

// ---- search, tooltip and panel (pure models) ----------------------------------------------------------

await check('map-search', () => {
    const g = ST.galaxy.START_G;
    const w = mkWorld(g, 0);
    const galaxy = ST.galaxy.galaxy(SEED, g);
    eq(ST.screens.map.search(w, g, ''), []);
    eq(ST.screens.map.search(w, g, '   '), []);
    const target = galaxy.systems[5].name;
    const q = target.slice(0, 3);
    const hits = ST.screens.map.search(w, g, q);
    assert.ok(hits.length >= 1 && hits.length <= 8);
    assert.ok(hits.some((h) => h.s === 5), 'the system itself is found');
    hits.forEach((h) => assert.ok(h.name.toLowerCase().startsWith(q.toLowerCase())));
    assert.equal(new Set(hits.map((h) => h.s)).size, hits.length, 'no duplicate systems');
    eq(ST.screens.map.search(w, g, q.toUpperCase()), hits, 'case-insensitive');
    const letter = ST.screens.map.search(w, g, target[0]);
    assert.ok(letter.length <= 8 && new Set(letter.map((h) => h.s)).size === letter.length);
    const names = letter.filter((h) => h.dockId === null).map((h) => h.name.toLowerCase());
    eq(names.slice().sort(), names, 'ordered by name');
    const dockSystem = galaxy.systems.find((sys) => ST.galaxy.dockables(sys).length > 0);
    const dock = ST.galaxy.dockables(dockSystem)[0];
    const byDock = ST.screens.map.search(w, g, dock.name.toLowerCase());
    assert.ok(byDock.some((h) => h.s === dockSystem.s && (h.dockId === dock.id || h.dockId === null)));
    eq(ST.screens.map.search(w, g, 'zzzzzzzz'), []);
});

await check('map-tooltip-panel', () => {
    const g = ST.galaxy.START_G;
    const galaxy = ST.galaxy.galaxy(SEED, g);
    const w = mkWorld(g, 0);
    const near = laneNeighbours(galaxy, 0)[0];
    const tip = ST.screens.map.tooltip(w, g, near);
    assert.equal(tip.name, galaxy.systems[near].name);
    assert.ok(tip.dist > 0 && tip.days >= 1 && tip.fuel > 0);
    assert.equal(tip.check.ok, true);
    assert.equal(tip.check.lane, true);
    w.player.ship.fuel = 0;
    assert.equal(ST.screens.map.tooltip(w, g, near).check.reason, 'fuel');
    const other = ST.screens.map.tooltip(w, (g + 1) % 64, 0);
    assert.equal(other.dist, null);
    assert.equal(other.check, null);
    const p = ST.screens.map.panel(w, g, near);
    assert.equal(p.system.s, near);
    assert.equal(p.bodies.length, galaxy.systems[near].bodies.length);
    assert.equal(p.docks.length, ST.galaxy.dockables(galaxy.systems[near]).length);
    assert.ok(p.security >= 0 && p.security <= 5 && p.traffic >= 0 && p.traffic <= 5);
    assert.equal(p.visited, false);
    p.bodies.forEach((b) => assert.equal(b.kindKey, 'startrader.body.' + b.body.kind));
    const gateSys = galaxy.gates[0].s;
    const gp = ST.screens.map.panel(w, g, gateSys);
    assert.equal(gp.gate.toG, galaxy.gates[0].toG);
    assert.equal(gp.gate.fee, ST.routes.gateFee(SEED, g, galaxy.gates[0].toG));
    w.player.passes.gate = true;
    assert.equal(ST.screens.map.panel(w, g, gateSys).gate.fee, null);
    const docked = p.docks[0];
    if (docked) {
        w.known[g] = { visited: [near], prices: {} };
        const buy = {};
        const sell = {};
        ST.goods.LIST.forEach((c, i) => {
            buy[c.id] = Math.round(c.base * (0.5 + i * 0.04));
            sell[c.id] = Math.round(c.base * (0.7 + i * 0.03));
        });
        w.known[g].prices[docked.dock.id] = { day: w.day - 3, buy, sell };
        const q = ST.screens.map.panel(w, g, near);
        assert.equal(q.visited, true);
        const rows = q.docks[0].prices.rows;
        assert.ok(rows.length >= 6 && rows.length <= 9);
        assert.equal(new Set(rows.map((r) => r.id)).size, rows.length, 'no duplicate rows');
        assert.ok(Math.abs(q.docks[0].prices.age - 3) < 1e-9);
        const ratios = rows.slice(0, 6).map((r) => r.buy / ST.goods.get(r.id).base);
        eq(ratios.slice().sort((a, b) => a - b), ratios, 'cheapest first');
    }
});

// ---- course -------------------------------------------------------------------------------------------

await check('course-galaxypath', () => {
    const universe = ST.galaxy.universe(SEED);
    for (let g = 0; g < 64; g++) {
        const p = ST.course.galaxyPath(universe, 0, g);
        assert.ok(p, 'g ' + g + ' reachable');
        assert.equal(p[0], 0);
        assert.equal(p[p.length - 1], g);
        for (let i = 1; i < p.length; i++) assert.ok(universe.galaxies[p[i - 1]].links.includes(p[i]), 'linked hop');
        eq(ST.course.galaxyPath(universe, 0, g), p, 'deterministic');
    }
    eq(ST.course.galaxyPath(universe, 5, 5), [5]);
    assert.equal(ST.course.galaxyPath(universe, 0, 99), null);
    const back = ST.course.galaxyPath(universe, 63, 0);
    assert.equal(back.length, ST.course.galaxyPath(universe, 0, 63).length, 'symmetric length');
});

function threeSystemPath(galaxy) {
    const a = laneNeighbours(galaxy, 0)[0];
    const b = laneNeighbours(galaxy, a).find((s) => s !== 0);
    return b === undefined ? null : [0, a, b];
}

await check('course-set', () => {
    const g = ST.galaxy.START_G;
    const galaxy = ST.galaxy.galaxy(SEED, g);
    const w = mkWorld(g, 0);
    assert.equal(ST.course.get(w), null);
    assert.throws(() => ST.course.set(w, { g, path: [1, 2] }), /course/);
    assert.throws(() => ST.course.set(w, { g: g + 1, path: [0, 1] }), /course/);
    assert.throws(() => ST.course.set(w, { g, path: [] }), /course/);
    assert.throws(() => ST.course.set(w, { g, path: [0, 1.5] }), /course/);
    assert.throws(() => ST.course.set(w, { g, path: [0, -1] }), /course/);
    assert.throws(() => ST.course.set(w, { g, path: new Array(65).fill(0) }), /course/);
    assert.throws(() => ST.course.set(w, { g, path: [0, 1], toG: 64 }), /course/);
    assert.equal(w.course, null, 'failed sets leave the world alone');
    const path = threeSystemPath(galaxy);
    ST.course.set(w, { g, path });
    eq(ST.course.get(w), { g, path, toG: null, day: w.day });
    assert.notEqual(ST.course.get(w).path, path, 'the path is copied');
    eq(ST.course.nextHop(w), { kind: 'jump', s: path[1] });
    w.loc.s = path[1];
    eq(ST.course.nextHop(w), { kind: 'jump', s: path[2] });
    w.loc.s = path[2];
    assert.equal(ST.course.nextHop(w), null, 'end of path without a gate');
    w.loc.s = 0;
    ST.course.clear(w);
    assert.equal(ST.course.get(w), null);
    assert.equal(w.course, null);
    assert.equal(ST.course.nextHop(w), null);
});

await check('course-step', () => {
    const g = ST.galaxy.START_G;
    const galaxy = ST.galaxy.galaxy(SEED, g);
    const universe = ST.galaxy.universe(SEED);
    const path = threeSystemPath(galaxy);
    let w = mkWorld(g, 0);
    assert.equal(ST.course.step(w), 'none');
    ST.course.set(w, { g, path });
    assert.equal(ST.course.step(w), 'onroute');
    w.loc.s = path[1];
    assert.equal(ST.course.step(w), 'onroute');
    w.loc.s = path[2];
    assert.equal(ST.course.step(w), 'arrived');
    assert.equal(w.course, null, 'arrival clears');
    // off course: a replan from the new system to the old destination
    w = mkWorld(g, 0);
    ST.course.set(w, { g, path });
    const away = galaxy.systems.findIndex((sys, s) => !path.includes(s) && ST.routes.plan(galaxy, s, path[2], null).ok);
    w.loc.s = away;
    assert.equal(ST.course.step(w), 'replanned');
    assert.equal(w.course.path[0], away);
    assert.equal(w.course.path[w.course.path.length - 1], path[2]);
    assert.equal(w.course.toG, null);
    // lost: the player left the galaxy of a plain course
    w = mkWorld(g, 0);
    ST.course.set(w, { g, path });
    w.loc.g = (g + 9) % 64;
    w.loc.s = 0;
    assert.equal(ST.course.step(w), 'lost');
    assert.equal(w.course, null, 'lost clears');
    // gate hop at the end of the path
    const gate = galaxy.gates[0];
    w = mkWorld(g, 0);
    const plan = ST.routes.plan(galaxy, 0, gate.s, null);
    assert.ok(plan.ok);
    ST.course.set(w, { g, path: plan.path, toG: gate.toG });
    w.loc.s = gate.s;
    eq(ST.course.nextHop(w), { kind: 'gate', s: gate.s, toG: gate.toG });
    assert.equal(ST.course.step(w), 'onroute');
    // arrival in the target galaxy
    w = mkWorld(g, 0);
    ST.course.set(w, { g, path: plan.path, toG: gate.toG });
    w.loc.g = gate.toG;
    w.loc.s = gate.toS;
    assert.equal(ST.course.step(w), 'arrived');
    assert.equal(w.course, null);
    // a far target: after the first gate the course is replanned inside the next galaxy, or lost when no gate leads on
    const far = ST.course.galaxyPath(universe, g, 0).length > 2 ? 0 : 63;
    const route = ST.course.galaxyPath(universe, g, far);
    assert.ok(route.length > 2, 'target is more than one gate away');
    w = mkWorld(g, 0);
    const gp0 = ST.course.gatePlan(w, g, 0, far);
    assert.ok(gp0, 'a gate plan exists from the start');
    assert.equal(ST.galaxy.galaxy(SEED, g).gates.some((x) => x.toG === route[1] && x.s === gp0.gate.s), true);
    ST.course.set(w, { g, path: gp0.path, toG: far });
    w.loc.g = route[1];
    w.loc.s = 0;
    const expect = ST.course.gatePlan(w, route[1], 0, far) ? 'replanned' : 'lost';
    assert.equal(ST.course.step(w), expect);
    if (expect === 'replanned') assert.equal(w.course.g, route[1]);
    else assert.equal(w.course, null);
});

await check('course-gateplan', () => {
    const g = ST.galaxy.START_G;
    const galaxy = ST.galaxy.galaxy(SEED, g);
    const w = mkWorld(g, 0);
    const gate = galaxy.gates[0];
    const here = ST.course.gatePlan(w, g, gate.s, gate.toG);
    eq(here.path, [gate.s]);
    assert.equal(here.jumps, 0);
    const p = ST.course.gatePlan(w, g, 0, gate.toG);
    assert.equal(p.jumps, p.path.length - 1);
    assert.equal(p.path[p.path.length - 1], p.gate.s);
    assert.equal(ST.course.gatePlan(w, g, 0, g), null, 'no gate towards the same galaxy');
});

await check('course-sanitize', () => {
    const good = { g: 3, path: [4, 5, 6], toG: null, day: 3210.5 };
    const out = ST.course.sanitize(good);
    eq(out, good);
    assert.notEqual(out, good);
    assert.notEqual(out.path, good.path);
    eq(ST.course.sanitize({ g: 3, path: [4], toG: 63, day: 1 }).toG, 63);
    const bad = [
        null, undefined, 5, 'x', [], { g: 64, path: [1], toG: null, day: 1 }, { g: -1, path: [1], toG: null, day: 1 },
        { g: 1.5, path: [1], toG: null, day: 1 }, { g: 3, path: [], toG: null, day: 1 }, { g: 3, path: [1, 'a'], toG: null, day: 1 },
        { g: 3, path: [1, 2.5], toG: null, day: 1 }, { g: 3, path: [-1], toG: null, day: 1 }, { g: 3, path: [1], toG: 64, day: 1 },
        { g: 3, path: [1], toG: null, day: NaN }, { g: 3, path: [1], toG: null, day: 'x' }, { g: 3, path: 'abc', toG: null, day: 1 }
    ];
    bad.forEach((b, i) => assert.equal(ST.course.sanitize(b), null, 'bad case ' + i));
});

await check('course-sanitize-world', () => {
    const w = mkWorld();
    const g = ST.galaxy.START_G;
    const n = ST.galaxy.galaxy(w.seed, g).systems.length;
    const gals = ST.galaxy.universe(w.seed).galaxies.length;
    const ok = { g: g, path: [0, n - 1], toG: null, day: 5 };
    eq(ST.course.sanitize(ok, w), ok);
    eq(ST.course.sanitize({ g: g, path: [1], toG: gals - 1, day: 5 }, w).toG, gals - 1);
    assert.equal(ST.course.sanitize({ g: g, path: [0, n], toG: null, day: 5 }, w), null, 'system index past the galaxy');
    assert.equal(ST.course.sanitize({ g: g, path: [n + 40], toG: null, day: 5 }, w), null);
    assert.equal(ST.course.sanitize({ g: gals, path: [0], toG: null, day: 5 }, w), null, 'galaxy index past the universe');
    assert.equal(ST.course.sanitize({ g: g, path: [0], toG: gals, day: 5 }, w), null, 'gate target past the universe');
    assert.equal(ST.course.sanitize({ g: g, path: [0, 1, n], toG: gals - 1, day: 5 }, w), null);
});

await needs('map-label-placer', ['map-math'], () => {
    const pl = ST.mapMath.placer(200, 100);
    pl.block(90, 40, 20, 20);
    const first = pl.place([[95, 55], [120, 55]], 30, 14);
    assert.deepEqual(plain(first), { x: 120, y: 55 }, 'a spot on an icon is skipped');
    assert.equal(pl.place([[121, 56]], 30, 14), null, 'a spot on an earlier label is refused');
    assert.equal(pl.place([[180, 55]], 30, 14), null, 'a spot past the chart edge is refused');
    assert.equal(pl.place([[10, 3]], 30, 14), null, 'a spot above the chart is refused');
    assert.deepEqual(plain(pl.place([[10, 20], [10, 40]], 30, 14, (x, y) => y < 20)), { x: 10, y: 40 }, 'a veto moves on');
    assert.equal(ST.mapMath.rectCrossesCircle(0, 0, 10, 10, 50, 50, 20), false);
    assert.equal(ST.mapMath.rectCrossesCircle(40, 40, 20, 20, 50, 50, 20), false, 'inside the ring');
    assert.equal(ST.mapMath.rectCrossesCircle(60, 45, 30, 10, 50, 50, 20), true, 'on the ring');
});

await needs('course-json', ['world', 'save'], () => {
    const w = ST.world.create({ seed: SEED, name: 'Tester', scenario: 'trader', difficulty: 'normal' });
    const galaxy = ST.galaxy.galaxy(w.seed, w.loc.g);
    const a = laneNeighbours(galaxy, w.loc.s)[0];
    ST.course.set(w, { g: w.loc.g, path: [w.loc.s, a] });
    const back = ST.save.import(ST.save.export(w));
    assert.ok(back.ok, 'import ok');
    eq(back.world.course, w.course);
    const raw = JSON.parse(ST.save.export(w));
    raw.world.course = { g: 99, path: ['x'], toG: null, day: 1 };
    const broken = ST.save.import(JSON.stringify(raw));
    assert.ok(broken.ok, 'a corrupt course does not fail the import');
    assert.equal(broken.world.course, null);
    ST.course.clear(w);
    assert.equal(ST.save.import(ST.save.export(w)).world.course, null);
});

await check('course-alias', () => {
    const g = ST.galaxy.START_G;
    const galaxy = ST.galaxy.galaxy(SEED, g);
    const w = mkWorld(g, 0);
    eq(M.nextHop(w), ST.course.nextHop(w));
    ST.course.set(w, { g, path: threeSystemPath(galaxy) });
    eq(M.nextHop(w), ST.course.nextHop(w));
    assert.notEqual(M.nextHop(w), null);
});

// ---- screen smoke test with a fake DOM ----------------------------------------------------------------

const FAKE_DOM = `
(function (g) {
    const rafQueue = [];
    let clock = 0;
    g.__raf = { queue: rafQueue, flush(ts) { clock = ts; const q = rafQueue.splice(0); q.forEach((fn) => fn(ts)); return q.length; } };
    g.requestAnimationFrame = (fn) => { rafQueue.push(fn); return rafQueue.length; };
    g.cancelAnimationFrame = (id) => { if (id > 0 && id <= rafQueue.length) rafQueue[id - 1] = () => {}; };
    g.performance = { now: () => clock };
    g.devicePixelRatio = 1;
    g.getComputedStyle = () => ({ getPropertyValue: () => '' });
    function makeCtx(canvas) {
        const store = { canvas, calls: 0 };
        return new Proxy(store, {
            get(t, p) {
                if (p === 'measureText') return (s) => ({ width: String(s).length * 6 });
                if (p === 'createRadialGradient' || p === 'createLinearGradient') return () => ({ addColorStop() {} });
                if (p in t) return t[p];
                return () => { t.calls += 1; };
            },
            set(t, p, v) { t[p] = v; return true; }
        });
    }
    class FakeEl {
        constructor(tag, doc) {
            this.tagName = String(tag).toUpperCase(); this.children = []; this.parentNode = null; this.attrs = {}; this.style = {};
            this.className = ''; this.listeners = {}; this.hidden = false; this.disabled = false; this.value = ''; this._text = '';
            this.ownerDocument = doc; this.clientWidth = 900; this.clientHeight = 540; this.offsetWidth = 120; this.offsetHeight = 40;
            this.width = 300; this.height = 150; this.dataset = {};
            const self = this;
            this.classList = {
                toggle(n, on) { const set = new Set(self.className.split(/\\s+/).filter(Boolean)); if (on === undefined ? !set.has(n) : on) set.add(n); else set.delete(n); self.className = Array.from(set).join(' '); },
                contains(n) { return self.className.split(/\\s+/).includes(n); }
            };
        }
        get textContent() { return this._text + this.children.map((c) => c.textContent).join(''); }
        set textContent(v) { this._text = String(v); this.children = []; }
        get firstChild() { return this.children[0] || null; }
        appendChild(c) { if (c.parentNode) c.parentNode.removeChild(c); c.parentNode = this; this.children.push(c); return c; }
        removeChild(c) { const i = this.children.indexOf(c); if (i >= 0) this.children.splice(i, 1); c.parentNode = null; return c; }
        setAttribute(k, v) { this.attrs[k] = String(v); }
        getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
        addEventListener(t, fn, o) {
            (this.listeners[t] = this.listeners[t] || []).push(fn);
            if (o && o.signal) o.signal.addEventListener('abort', () => { this.listeners[t] = (this.listeners[t] || []).filter((f) => f !== fn); });
        }
        dispatch(t, ev) { (this.listeners[t] || []).slice().forEach((fn) => fn(ev)); }
        getContext() { return this._ctx || (this._ctx = makeCtx(this)); }
        getBoundingClientRect() { return { left: 0, top: 0, width: this.clientWidth, height: this.clientHeight }; }
        setPointerCapture() {} releasePointerCapture() {}
        focus() { this.ownerDocument.activeElement = this; }
        blur() { if (this.ownerDocument.activeElement === this) this.ownerDocument.activeElement = null; this.dispatch('blur', {}); }
        find(pred, out = []) { if (pred(this)) out.push(this); this.children.forEach((c) => c.find && c.find(pred, out)); return out; }
        has(cls) { return this.className.split(/\\s+/).includes(cls); }
    }
    const doc = { activeElement: null, listeners: {}, defaultView: { addEventListener() {} } };
    doc.createElement = (tag) => new FakeEl(tag, doc);
    doc.addEventListener = function (t, fn) { (this.listeners[t] = this.listeners[t] || []).push(fn); };
    g.__dom = {
        doc,
        el(tag, props, children) {
            const n = doc.createElement(tag);
            const p = props || {};
            if (p.className) n.className = Array.isArray(p.className) ? p.className.filter(Boolean).join(' ') : p.className;
            if (p.text !== undefined) n._text = String(p.text);
            if (p.attrs) Object.keys(p.attrs).forEach((k) => { if (p.attrs[k] !== null && p.attrs[k] !== false) n.setAttribute(k, p.attrs[k]); });
            if (p.style) Object.assign(n.style, p.style);
            if (p.on) Object.keys(p.on).forEach((k) => n.addEventListener(k, p.on[k], p.signal ? { signal: p.signal } : undefined));
            if (p.ref) p.ref(n);
            [].concat(children === undefined ? [] : children).forEach((c) => {
                if (c === null || c === undefined || c === false) return;
                if (typeof c === 'string' || typeof c === 'number') { const t = doc.createElement('#text'); t._text = String(c); n.appendChild(t); } else n.appendChild(c);
            });
            return n;
        }
    };
})(globalThis);
`;

await check('h-screen-smoke', async () => {
    const dict = JSON.parse(read(FRAGMENT));
    sandbox.AbortController = AbortController;
    sandbox.Promise = Promise;
    vm.runInContext(FAKE_DOM, sandbox, { filename: 'fake-dom.js' });
    const dom = sandbox.__dom;
    const g = ST.galaxy.START_G;
    const galaxy = ST.galaxy.galaxy(SEED, g);
    const W = mkWorld(g, 0);
    const toasts = [];
    const calls = { back: 0, changed: [], nav: [], sfx: [] };
    const t = (k) => (k in dict ? dict[k] : k);
    const fill = (k, p) => t(k).replace(/\{(\w+)\}/g, (m, n) => (p && n in p ? String(p[n]) : m));
    const abort = new AbortController();
    const art = { draw() { return true; }, onChange() { return () => {}; } };
    const thumb = dom.doc.createElement('canvas');
    let thumbMode = 'plain';
    const planetArt = { sphere() { return true; }, thumb() { if (thumbMode === 'throw') throw new Error('art failed'); return thumbMode === 'plain' ? { width: 40, height: 40 } : dom.doc.createElement('canvas'); }, starColor() { return '#fff4ea'; }, onChange() { return () => {}; } };
    void thumb;
    let sim = null;
    const ctx = {
        el: dom.el, kit: { toast(text, tone) { toasts.push([text, tone]); } }, t, fill, text: (r) => fill(r.key, r.params),
        fmt: { num: (n, d) => Number(n).toFixed(d || 0), credits: (n) => n + ' cr', date: (d) => String(d) },
        world: () => W, dock: () => null, sim: () => sim,
        actions: {
            back() { calls.back += 1; }, changed(r) { calls.changed.push(r); }, isActive() { return true; },
            setNav(n) { calls.nav.push(n); return Promise.resolve(true); }
        },
        art, planetArt, sfx: { play(n) { calls.sfx.push(n); } }, settings: { reducedMotion: false }, signal: abort.signal,
        reduced: () => false, isActive: () => true
    };
    let mv = null;
    let mvOpts = null;
    const realCreate = ST.mapView.create;
    ST.mapView.create = (o) => { mvOpts = o; mv = realCreate(o); return mv; };
    const screen = ST.screens.map.create(ctx);
    ST.mapView.create = realCreate;
    assert.ok(mv && mvOpts, 'the screen creates its map view');
    assert.ok(screen.root.has('stt-map') && screen.root.has('stt-h') && screen.root.has('stt-screen'));

    const find = (cls) => screen.root.find((n) => n.has(cls));
    const text = (n) => n.textContent;
    const click = (n) => n.dispatch('click', { type: 'click', target: n });
    const key = (k, extra) => screen.key(Object.assign({ key: k, preventDefault() {}, stopPropagation() {}, target: null }, extra || {}));

    screen.show({ from: 'hub' });
    const side = () => find('stt-map__side')[0];
    assert.ok(text(side()).includes(galaxy.systems[0].name), 'the current system is selected on show');
    assert.equal(find('stt-map__paused')[0].hidden, true, 'not paused from the hub');
    // a thumbnail that is no element (OffscreenCanvas) is copied into a canvas of the panel; a failing one drops only its row
    assert.ok(find('stt-map__row').length >= 1, 'the worlds list is filled');
    assert.ok(find('stt-map__thumb').every((n) => n.tagName === 'CANVAS' || n.has('stt-map__thumb--station')), 'thumbnails are canvas elements of the panel');
    thumbMode = 'throw';
    mvOpts.onSelect({ kind: 'system', g, s: laneNeighbours(galaxy, 0)[0] }, false);
    assert.ok(text(side()).length > 0 && find('stt-map__side-foot')[0].children.length > 0, 'the side panel survives a failing thumbnail');
    thumbMode = 'plain';
    mvOpts.onSelect({ kind: 'system', g, s: 0 }, false);
    assert.ok(find('stt-map__legend')[0].children.length > 0, 'legend filled');
    assert.ok(find('stt-map__canvas')[0].getContext().calls > 0, 'the canvas was painted');

    // modes and overlays by key
    assert.equal(key('3'), true);
    assert.ok(text(find('stt-map__side-foot')[0]).length > 0);
    assert.equal(key('2'), true);
    assert.equal(key('1'), true);
    const modeButtons = find('stt-map__mode');
    assert.equal(modeButtons.length, 3);
    assert.equal(modeButtons.filter((n) => n.attrs['aria-pressed'] === 'true').length, 1);
    for (let i = 0; i < 4; i++) assert.equal(key('o'), true);
    assert.equal(find('stt-map__picker')[0].hidden, false, 'price overlay opens the picker');
    assert.equal(find('stt-map__good').length, ST.goods.LIST.length);
    click(find('stt-map__good')[3]);
    assert.ok(find('stt-map__legend')[0].children.length > 0);
    key('o');
    assert.equal(find('stt-map__picker')[0].hidden, true);

    // search
    const input = find('stt-map__input')[0];
    const q = galaxy.systems[7].name.slice(0, 2);
    input.value = q;
    input.dispatch('input', {});
    const box = find('stt-map__results')[0];
    assert.equal(box.hidden, false);
    assert.ok(box.children.length >= 1 && box.children.length <= 8);
    input.dispatch('keydown', { key: 'Enter', preventDefault() {}, stopPropagation() {} });
    assert.equal(box.hidden, true);
    assert.equal(input.value, '');

    // select a neighbour, plan, set course, clear course
    const near = laneNeighbours(galaxy, 0)[0];
    mvOpts.onSelect({ kind: 'system', g, s: near }, false);
    assert.ok(text(side()).includes(galaxy.systems[near].name));
    const buttonByText = (label) => find('stt-btn').find((n) => text(n) === label);
    const plan = buttonByText(dict['startrader.map.plan']);
    assert.ok(plan && !plan.disabled, 'plan button enabled');
    click(plan);
    assert.ok(find('stt-map__plan').length === 1 && text(find('stt-map__plan')[0]).includes(' jumps'), 'route line shown above the card');
    click(buttonByText(dict['startrader.map.set_course']));
    assert.ok(W.course && W.course.path[W.course.path.length - 1] === near, 'course set');
    assert.ok(calls.changed.includes('course'));
    assert.ok(toasts.some((x) => x[1] === 'good'));
    assert.ok(buttonByText(dict['startrader.map.clear_course']));
    click(buttonByText(dict['startrader.map.clear_course']));
    assert.equal(W.course, null);
    // enter plans, a second enter sets
    mvOpts.onSelect({ kind: 'system', g, s: near }, false);
    key('Enter');
    assert.equal(W.course, null);
    key('Enter');
    assert.ok(W.course);
    ST.course.clear(W);
    // the current system cannot be planned
    mvOpts.onSelect({ kind: 'system', g, s: 0 }, false);
    assert.equal(buttonByText(dict['startrader.map.plan']).disabled, true);

    // another galaxy is view only
    mvOpts.onSelect(null, false);
    assert.ok(text(side()).includes(dict['startrader.map.title']), 'empty selection shows the hint');

    // universe: gate course
    key('3');
    const stub = ST.galaxy.stub(SEED, g);
    const other = stub.links[0];
    mvOpts.onSelect({ kind: 'galaxy', g: other }, false);
    assert.ok(text(side()).includes(ST.galaxy.stub(SEED, other).name));
    const gateBtn = buttonByText(dict['startrader.map.gate_course']);
    assert.ok(gateBtn && !gateBtn.disabled, 'gate course button');
    click(gateBtn);
    assert.equal(W.course.toG, other);
    assert.equal(W.course.g, g);
    click(buttonByText(dict['startrader.map.clear_course']));
    assert.equal(W.course, null);
    mvOpts.onSelect({ kind: 'galaxy', g: other }, true);
    assert.equal(mv.state().mode, 'galaxy');
    assert.equal(mv.state().g, other);
    assert.equal(buttonByText(dict['startrader.map.plan']), undefined, 'no plan button without a selected system or another galaxy');

    // tooltips
    mvOpts.onHover({ kind: 'system', g: other, s: 1 }, 40, 40);
    assert.equal(find('stt-map__tip')[0].hidden, false);
    mvOpts.onHover(null, 0, 0);
    assert.equal(find('stt-map__tip')[0].hidden, true);

    // space: system mode with a sim and nav
    screen.hide();
    sim = { g, s: 0, bodies: [], ents: [] };
    screen.show({ from: 'space', sim });
    assert.equal(find('stt-map__paused')[0].hidden, false, 'paused badge in space');
    assert.equal(mv.state().mode, 'system');
    const body = galaxy.systems[0].bodies[0];
    // the worlds list and the port cards select their body like the icon on the canvas (same path), with keyboard focus
    const picks = find('stt-map__pick');
    assert.ok(picks.length >= 2, 'rows and port cards are pickable');
    assert.equal(picks[0].getAttribute('role'), 'button');
    assert.equal(picks[0].getAttribute('tabindex'), '0');
    assert.equal(buttonByText(dict['startrader.map.set_nav']), undefined, 'no body is selected yet');
    click(picks[0]);
    assert.ok(text(side()).includes(body.name), 'the body card of the row');
    assert.ok(buttonByText(dict['startrader.map.set_nav']) && buttonByText(dict['startrader.map.fly_there']), 'set nav and fly there in flight');
    mvOpts.onSelect({ kind: 'system', g, s: 0 }, false);
    const keyed = find('stt-map__pick')[0];
    keyed.dispatch('keydown', { type: 'keydown', key: 'Enter', preventDefault() {}, target: keyed });
    assert.ok(text(side()).includes(body.name), 'Enter selects too');
    const dockBody = galaxy.systems[0].bodies.find((b) => b.dock);
    if (dockBody) {
        mvOpts.onSelect({ kind: 'system', g, s: 0 }, false);
        const card = find('stt-map__dock')[0];
        assert.ok(card.has('stt-map__pick'), 'the port card is pickable');
        click(card);
        assert.ok(text(side()).includes(dockBody.name), 'the port card selects its body');
    }
    // fly there: nav set, then quick travel at once; a refusal is shown with its reason
    mvOpts.onSelect({ kind: 'body', g, s: 0, bodyId: body.id }, false);
    const realQuick = ST.sim.quickTravel;
    const asked = [];
    try {
        ST.sim.quickTravel = (s, w) => { asked.push([s, w]); return { ok: true, reason: null, fallback: false }; };
        const before = calls.nav.length;
        const backs = calls.back;
        click(buttonByText(dict['startrader.map.fly_there']));
        await new Promise((r) => setTimeout(r, 0));
        assert.equal(calls.nav.length, before + 1, 'fly there sets the nav point');
        assert.equal(calls.nav[before].id, body.id);
        assert.equal(asked.length, 1, 'and requests quick travel');
        assert.equal(calls.back, backs + 1, 'the map closes to show the flight');
        mvOpts.onSelect({ kind: 'body', g, s: 0, bodyId: body.id }, false);
        ST.sim.quickTravel = () => ({ ok: false, reason: 'hostiles', fallback: false });
        const t0 = toasts.length;
        click(buttonByText(dict['startrader.map.fly_there']));
        await new Promise((r) => setTimeout(r, 0));
        assert.equal(toasts.length, t0 + 1, 'a refusal is shown');
        assert.equal(toasts[t0][1], 'warn');
        assert.equal(calls.back, backs + 1, 'the map stays open on a refusal');
    } finally { ST.sim.quickTravel = realQuick; }
    calls.back = 0;
    mvOpts.onSelect({ kind: 'body', g, s: 0, bodyId: body.id }, false);
    assert.ok(text(side()).includes(body.name));
    const nav = buttonByText(dict['startrader.map.set_nav']);
    assert.ok(nav, 'set nav in space');
    click(nav);
    eq(calls.nav[0].kind, 'body'); eq(calls.nav[0].id, body.id); eq(Number.isFinite(calls.nav[0].x) && Number.isFinite(calls.nav[0].y), true);
    // in flight the body card shows the distance and the autopilot time, and the footer names the navigation point
    sim.bodies = [{ id: body.id, x: 3000, y: 4000, land: 500 }];
    sim.ents = [{ id: 1, x: 0, y: 0, stats: { speed: 100 } }];
    sim.nav = { kind: null, id: null, x: 0, y: 0 };
    mvOpts.onSelect({ kind: 'body', g, s: 0, bodyId: body.id }, false);
    assert.ok(text(side()).includes(dict['startrader.map.ship_dist']), 'distance row');
    assert.ok(text(side()).includes('5,000 u') || text(side()).includes('5000 u'), 'distance to the body: 5000 u');
    assert.ok(text(side()).includes(dict['startrader.map.ship_eta']) && text(side()).includes('00:' + String(Math.round(5000 / (100 * (ST.sim && ST.sim.C ? ST.sim.C.CRUISE_MULT : 1)))).padStart(2, '0')), 'autopilot time at the ship speed, with cruise past its start range');
    assert.equal(text(find('stt-map__course')[0]), dict['startrader.map.no_course'], 'no nav point yet');
    sim.nav = { kind: 'body', id: body.id, x: 3000, y: 4000 };
    mvOpts.onSelect({ kind: 'body', g, s: 0, bodyId: body.id }, false);
    assert.equal(text(find('stt-map__course')[0]), dict['startrader.map.nav_line'].replace('{name}', body.name), 'footer shows the nav point when no course exists');
    sim.nav = { kind: null, id: null, x: 0, y: 0 };
    screen.hide();
    screen.show({ from: 'hub', mode: 'system' });
    mvOpts.onSelect({ kind: 'body', g, s: 0, bodyId: body.id }, false);
    assert.equal(find('stt-map__row').length >= 0 && text(side()).includes(dict['startrader.map.ship_dist']), false, 'no ship distance from the hub');
    assert.equal(buttonByText(dict['startrader.map.set_nav']), undefined, 'no set nav from the hub');

    // keys: close and unknown
    assert.equal(key('m'), true);
    assert.equal(calls.back, 1);
    assert.equal(key('Escape'), true);
    assert.equal(key('q'), false);

    // pan and zoom keys reach the view
    key('1');
    const cam0 = mv.state().cam;
    key('+');
    assert.ok(mv.state().cam.zoom > cam0.zoom);
    key('-');
    key('ArrowLeft');
    assert.ok(mv.state().cam.cx < cam0.cx + 1e9);

    // pointer picking on the real canvas
    key('1');
    mv.focus({ g, s: near, zoom: 2.4 }, false);
    const cam = mv.state().cam;
    const p = M.toScreen(cam, 'galaxy', 900, 540, galaxy.systems[near].x, galaxy.systems[near].y);
    const canvas = find('stt-map__canvas')[0];
    let picked = null;
    const prevSelect = mvOpts.onSelect;
    mvOpts.onSelect = (pk, dbl) => { picked = [pk, dbl]; prevSelect(pk, dbl); };
    canvas.dispatch('pointerdown', { pointerId: 1, pointerType: 'mouse', button: 0, clientX: p[0], clientY: p[1], timeStamp: 100 });
    canvas.dispatch('pointerup', { pointerId: 1, pointerType: 'mouse', button: 0, clientX: p[0], clientY: p[1], timeStamp: 130, type: 'pointerup' });
    assert.ok(picked && picked[0] && picked[0].kind === 'system' && picked[0].s === near, 'a click on a star selects it');
    mvOpts.onSelect = prevSelect;
    // drag pans, wheel zooms
    const before = mv.state().cam;
    canvas.dispatch('pointerdown', { pointerId: 2, pointerType: 'mouse', button: 0, clientX: 300, clientY: 300, timeStamp: 200 });
    canvas.dispatch('pointermove', { pointerId: 2, pointerType: 'mouse', clientX: 360, clientY: 330, timeStamp: 210 });
    canvas.dispatch('pointerup', { pointerId: 2, pointerType: 'mouse', button: 0, clientX: 360, clientY: 330, timeStamp: 220, type: 'pointerup' });
    const after = mv.state().cam;
    assert.ok(after.cx !== before.cx || after.cy !== before.cy, 'a drag pans');
    canvas.dispatch('wheel', { deltaY: -100, deltaMode: 0, clientX: 450, clientY: 270, preventDefault() {} });
    assert.ok(mv.state().cam.zoom > after.zoom, 'the wheel zooms in');

    // frames run and stop
    sandbox.__raf.flush(1000);
    sandbox.__raf.flush(1050);
    screen.hide();
    sandbox.__raf.flush(1100);
    assert.equal(sandbox.__raf.queue.length, 0, 'no frame is queued while hidden');
    screen.refresh();
    screen.dispose();
    assert.equal((canvas.listeners.pointerdown || []).length, 0, 'listeners are removed on dispose');
    abort.abort();
});

await check('map-draw', () => {
    // the view swallows drawing errors, so the three modes are drawn directly here
    const dom = sandbox.__dom;
    const g = ST.galaxy.START_G;
    const galaxy = ST.galaxy.galaxy(SEED, g);
    const W = mkWorld(g, 3);
    W.diplo[g] = ST.diplomacy.init(SEED, g);
    const docks = ST.galaxy.dockables(galaxy.systems[3]);
    const good = ST.goods.LIST[0];
    W.known[g] = { visited: [3, 4, 5], prices: {} };
    docks.forEach((d) => { W.known[g].prices[d.id] = { day: W.day - 2, buy: { [good.id]: good.base }, sell: { [good.id]: good.base } }; });
    W.known[(g + 1) % 64] = { visited: [0], prices: {} };
    const canvas = dom.doc.createElement('canvas');
    const c2d = canvas.getContext('2d');
    const art = { draw() { return true; } };
    const planetArt = { sphere() { return true; }, starColor() { return '#fff4ea'; } };
    const base = {
        world: W, labels: { 'startrader.map.jump_zone': 'Zone' }, accent: '#f2a93b', ink: '#e8e2d0', dim: '#9a9686', overlay: 'none',
        commodity: good.id, side: 'buy', hover: null, sel: null, planned: null, course: null, motion: true, time: 12.3,
        reach: { range: 40, fuelReach: 22 }, art, planetArt, makeCanvas: (w, h) => { const c = dom.doc.createElement('canvas'); c.width = w; c.height = h; return c; }, sim: null
    };
    const nb = laneNeighbours(galaxy, 3);
    const path = [3, nb[0]];
    const route = ST.routes.plan(galaxy, 3, nb[0] === 3 ? nb[1] : nb[0], null);
    const modes = ST.mapViewModes;
    const target = { g, s: 3 };
    const sims = [null, { g, s: 3, bodies: galaxy.systems[3].bodies.map((b) => ({ id: b.id, kind: b.kind, x: b.orbit, y: 0, r: b.radius })) }];
    for (const mode of ['galaxy', 'system', 'universe']) {
        for (const sim of mode === 'system' ? sims : [null]) {
            const m = modes[mode];
            const data = m.data(W, target, sim);
            assert.ok(data, mode + ' data');
            const bounds = m.bounds(data);
            const cam = M.fit(mode, 900, 540, bounds);
            for (const zoom of [1, 3.5]) {
                const cam2 = { cx: cam.cx, cy: cam.cy, zoom: cam.z0 * zoom, z0: cam.z0 };
                const overlays = mode === 'galaxy' ? ['none', 'political', 'economy', 'security', 'price'] : ['none'];
                for (const overlay of overlays) {
                    const look = Object.assign({}, base, { overlay, sim });
                    look.course = { g, path: [3, nb[0]], toG: null, day: W.day };
                    look.planned = { g, path: route.path };
                    look.hover = mode === 'galaxy' ? { kind: 'system', g, s: nb[0] } : (mode === 'system' ? { kind: 'body', g, s: 3, bodyId: galaxy.systems[3].bodies[0].id } : { kind: 'galaxy', g: 1 });
                    look.sel = mode === 'galaxy' ? { kind: 'system', g, s: 3 } : (mode === 'system' ? { kind: 'gate', g, s: 3 } : { kind: 'galaxy', g });
                    m.draw(c2d, cam2, 900, 540, data, look);
                    const pts = m.points(data, cam2, 900, 540);
                    assert.ok(pts.length > 0 && pts.every((p) => Number.isFinite(p.sx) && Number.isFinite(p.sy)), mode + ' points');
                    const kinds = { galaxy: 'system', system: 'body', universe: 'galaxy' }[mode];
                    assert.ok(pts.some((p) => p.kind === kinds), mode + ' has ' + kinds + ' picks');
                    m.draw(c2d, cam2, 900, 540, data, Object.assign({}, look, { motion: false, course: null, planned: null, hover: null, sel: null }));
                }
            }
        }
    }
    assert.ok(c2d.calls > 1000, 'drawing happened');
    // a course towards another galaxy draws the universe route
    const look = Object.assign({}, base, { course: { g, path: [3], toG: ST.galaxy.stub(SEED, g).links[0], day: W.day } });
    const data = modes.universe.data(W, target, null);
    modes.universe.draw(c2d, M.fit('universe', 900, 540, modes.universe.bounds(data)), 900, 540, data, look);
    // old-style stubs with 0..1 coordinates scale to 0..1000
    const scaled = M.universeScale([{ mx: 0.25, my: 0.5 }, { mx: 0.75, my: 1 }]);
    assert.equal(scaled, 1000);
    assert.equal(M.universeScale([{ mx: 250, my: 500 }]), 1);
    void path;
});

// ---- third round: system layout and names, galaxy padding and sky, course counts -------------------------------------

// a recording 2D context: remembers the text it was asked to draw and answers measureText with 6 px per letter
function recorder() {
    const log = { texts: [], arcs: [] };
    const target = { log };
    return new Proxy(target, {
        get(t, p) {
            if (p in t) return t[p];
            if (p === 'measureText') return (s) => ({ width: String(s).length * 6 });
            if (p === 'createRadialGradient' || p === 'createLinearGradient') return () => ({ addColorStop() {} });
            if (p === 'fillText' || p === 'strokeText') return (s, x, y) => { if (p === 'fillText') t.log.texts.push({ s: String(s), x, y }); };
            if (p === 'arc') return (x, y, r) => { t.log.arcs.push([x, y, r]); };
            return () => {};
        },
        set(t, p, v) { t[p] = v; return true; }
    });
}

await check('map-remote-gate-outlying-belt', () => {
    const w = ST.world.create({ seed: SEED, scenario: 'trader', name: 'Tester' });
    const g = 3, s = 26;
    const data = ST.mapViewModes.system.data(w, { g, s }, null);
    const outer = Math.max(...data.system.bodies.map((b) => b.orbit));
    assert.ok(data.system.belt.r1 > outer && data.bounds.x1 > data.system.belt.r1);
    w.loc = { g, s, dock: null, pos: null };
    const sim = ST.sim.create(w, { from: 'jump', fromS: 0 });
    const gate = sim.bodies.find((b) => b.kind === 'gate');
    assert.ok(Math.abs(Math.hypot(data.gate.x, data.gate.y) - (outer + 2000)) < 1e-6);
    eq([data.gate.x, data.gate.y], [gate.x, gate.y]);
});

await check('map-system-layout', () => {
    const g = ST.galaxy.START_G;
    const galaxy = ST.galaxy.galaxy(SEED, g);
    const W = mkWorld(g, 0);
    const mode = ST.mapViewModes.system;
    let withChildren = 0;
    let withBelt = 0;
    for (let s = 0; s < galaxy.systems.length; s++) {
        const data = mode.data(W, { g, s }, null);
        const cam = M.fit('system', 900, 440, mode.bounds(data));
        const lay = mode.layout(data, cam, 900, 440);
        assert.equal(lay.items.length, data.bodies.length, 'every body is laid out');
        const byI = {};
        lay.items.forEach((it) => { byI[it.b.body.i] = it; });
        lay.items.forEach((it) => {
            const body = it.b.body;
            assert.ok(Number.isFinite(it.p[0]) && Number.isFinite(it.p[1]) && it.r > 0, 'finite position and size');
            if (body.kind !== 'station' && body.kind !== 'asteroid' && !(body.parent >= 0)) {
                assert.ok(it.r >= 20 * 0.55 && it.r <= 28.5, 'a planet is drawn 22 to 57 px wide at the fitted zoom: ' + it.r);
            } else if (body.parent >= 0 && body.kind !== 'station') {
                assert.ok(it.r < 14, 'a moon is smaller than a planet');
            }
            if (body.parent >= 0 && byI[body.parent]) {
                withChildren += 1;
                const par = byI[body.parent];
                assert.ok(Math.hypot(it.p[0] - par.p[0], it.p[1] - par.p[1]) >= par.r + it.r - 0.001, 'a moon or station sits clear of its giant (' + body.id + ')');
            }
            if (body.kind === 'station' && data.system.belt) {
                withBelt += 1;
                const star = lay.star;
                const d = Math.hypot(it.p[0] - star[0], it.p[1] - star[1]);
                const [b0, b1] = lay.band; // the band as drawn (inner orbits may be drawn apart)
                assert.ok(d + it.r * 1.2 <= b0 + 0.01 || d - it.r * 1.2 >= b1 - 0.01, 'a station is clear of the belt band (' + body.id + ')');
            }
        });
        const pts = mode.points(data, cam, 900, 440).filter((p) => p.kind === 'body');
        assert.equal(pts.length, data.bodies.length, 'every body can be picked');
        assert.ok(pts.every((p) => p.hitR >= 3), 'the pick radius follows the drawn size');
    }
    assert.ok(withChildren > 0 && withBelt > 0, 'the seed has moons or stations beside giants and stations beside a belt');
});

await check('map-system-names', () => {
    const g = ST.galaxy.START_G;
    const galaxy = ST.galaxy.galaxy(SEED, g);
    const W = mkWorld(g, 0);
    const mode = ST.mapViewModes.system;
    const M2 = ST.mapMath;
    const planetArt = { sphere() { return true; }, starColor() { return '#fff4ea'; } };
    const base = { world: W, labels: {}, accent: '#f2a93b', ink: '#e8e2d0', dim: '#9a9686', overlay: 'none', hover: null, sel: null, motion: false, time: 0, planetArt, propArt: null, shipArt: null, art: null };
    let named = 0;
    let total = 0;
    for (let s = 0; s < galaxy.systems.length; s += 3) {
        const data = mode.data(W, { g, s }, null);
        const cam = M2.fit('system', 900, 540, mode.bounds(data));
        const c2d = recorder();
        mode.draw(c2d, cam, 900, 540, data, base);
        const lay = mode.layout(data, cam, 900, 540);
        const band = lay.band;
        const texts = c2d.log.texts;
        data.bodies.forEach((b) => {
            total += 1;
            if (texts.some((t) => t.s === b.body.name)) named += 1;
        });
        texts.forEach((t) => {
            const w = t.s.length * 6;
            if (band) assert.equal(M2.rectHitsBand(t.x - 2, t.y - 11, w + 4, 14, lay.star[0], lay.star[1], band[0], band[1]), false, 'the name "' + t.s + '" is not on the belt band');
            lay.items.forEach((it) => {
                if (!it.b.dock) return;
                const ring = Math.max(it.r + 4, (it.b.r + 400) * cam.zoom);
                if (t.s !== it.b.body.name) assert.equal(M2.rectCrossesCircle(t.x - 2, t.y - 11, w + 4, 14, it.p[0], it.p[1], ring), false, 'the name "' + t.s + '" does not cross the ring of ' + it.b.body.name);
            });
        });
    }
    assert.ok(named / total > 0.8, 'nearly every body of the worlds list is named (' + named + ' of ' + total + ')');
});

await check('map-rect-band', () => {
    assert.equal(M.rectHitsBand(0, 0, 10, 10, 100, 100, 50, 60), false, 'far corner inside the band radius is outside');
    assert.equal(M.rectHitsBand(140, 95, 30, 10, 100, 100, 50, 60), true, 'a box across the band');
    assert.equal(M.rectHitsBand(90, 90, 20, 20, 100, 100, 50, 60), false, 'a box inside the hole');
    assert.equal(M.rectHitsBand(300, 300, 20, 20, 100, 100, 50, 60), false, 'a box outside');
});

await check('map-galaxy-padding', () => {
    const g = ST.galaxy.START_G;
    const W = mkWorld(g, 0);
    const mode = ST.mapViewModes.galaxy;
    const data = mode.data(W, { g }, null);
    for (const [w, h] of [[886, 450], [600, 200], [520, 240], [1200, 700]]) {
        const cam = M.fit('galaxy', w, h, mode.bounds(data, w, h));
        let lo = Infinity;
        data.galaxy.systems.forEach((sys) => {
            const p = M.toScreen(cam, 'galaxy', w, h, sys.x, sys.y);
            lo = Math.min(lo, p[0], p[1], w - p[0], h - p[1]);
        });
        assert.ok(lo >= 33, 'the outermost star keeps ' + Math.round(lo) + ' px from the frame at ' + w + 'x' + h);
    }
});

await check('map-nebula', () => {
    const g = ST.galaxy.START_G;
    const pal = ST.galaxy.stub(SEED, g).palette;
    const W = mkWorld(g, 0);
    let canvases = 0;
    let painted = null;
    const mkCtx = () => ({
        imageSmoothingEnabled: true, imageSmoothingQuality: 'low', globalAlpha: 1, fillStyle: '',
        fillRect() {}, drawImage() {}, putImageData(img) { painted = img; },
        createImageData(w, h) { return { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }; }
    });
    const makeCanvas = (w, h) => { canvases += 1; const ctx = mkCtx(); return { width: w, height: h, getContext: () => ctx }; };
    const look = { world: W, makeCanvas };
    const drawn = [];
    const c2d = { drawImage(c, x, y) { drawn.push([c, x, y]); } };
    const cam = { cx: 500, cy: 500, zoom: 1, z0: 1 };
    assert.equal(M.nebula(c2d, cam, 400, 300, look, g, pal, 500, 500), true, 'painted');
    const first = canvases;
    assert.equal(M.nebula(c2d, { cx: 480, cy: 520, zoom: 1.4, z0: 1 }, 400, 300, look, g, pal, 500, 500), true);
    assert.equal(canvases, first, 'the same galaxy and size is painted once, not per frame');
    assert.ok(drawn.length === 2 && drawn[0][0] === drawn[1][0], 'the cached picture is drawn');
    let lo = 255;
    let hi = 0;
    for (let i = 0; i < painted.data.length; i += 4) {
        const v = painted.data[i] + painted.data[i + 1] + painted.data[i + 2];
        lo = Math.min(lo, v);
        hi = Math.max(hi, v);
    }
    assert.ok(hi - lo > 40, 'the cloud has structure (dark lanes and bright cores), range ' + (hi - lo));
    M.nebula(c2d, cam, 640, 300, look, g, pal, 500, 500);
    assert.equal(canvases, first + 2, 'another size is another picture (the picture and its half-size cloud)');
    // R5: a few pixels of window drag reuse the picture, a real change of size does not
    const before = canvases;
    for (let dw = 1; dw <= 12; dw++) M.nebula(c2d, cam, 640 + dw, 300 + (dw % 3), look, g, pal, 500, 500);
    assert.ok(canvases - before <= 2, 'a drag of 12 pixels paints the cloud at most once more (' + (canvases - before) + ' canvases)');
    assert.equal(M.nebula(c2d, cam, 400, 300, {}, g, pal, 500, 500), false, 'without a canvas factory the caller keeps its flat sky');
});

await check('course-counts', () => {
    const g = ST.galaxy.START_G;
    const galaxy = ST.galaxy.galaxy(SEED, g);
    const w = mkWorld(g, 0);
    assert.equal(ST.course.counts(w), null, 'no course, no counts');
    const path = threeSystemPath(galaxy);
    ST.course.set(w, { g, path });
    eq(ST.course.counts(w), { total: path.length - 1, jumps: path.length - 1, hops: 0, toG: null });
    w.loc.s = path[1];
    assert.equal(ST.course.counts(w).jumps, path.length - 2, 'the jumps still to go follow the ship along the stored path');
    assert.equal(ST.course.counts(w).total, path.length - 1, 'the total stays');
    // a gate course: the gate hops are the galaxy path, the jumps are the stored path to the first gate
    const u = ST.galaxy.universe(SEED);
    const far = u.galaxies.findIndex((x, i) => i !== g && (ST.course.galaxyPath(u, g, i) || []).length > 3);
    assert.ok(far >= 0, 'a galaxy several gate hops away');
    const w2 = mkWorld(g, 0);
    const gp = ST.course.gatePlan(w2, g, 0, far);
    assert.ok(gp, 'a gate plan');
    ST.course.set(w2, { g, path: gp.path, toG: far });
    const n = ST.course.counts(w2);
    assert.equal(n.hops, ST.course.galaxyPath(u, g, far).length - 1, 'hops come from the galaxy path');
    assert.equal(n.jumps, gp.path.length - 1, 'jumps come from the stored path');
    assert.equal(n.toG, far);
});

// ---- final round: R1 jump rings, R2 course against the ship, R3 held pan keys, R6 hidden window, L1 tight systems -------------------

await check('course-range-replan', () => {
    // R2: a course set with a long-range hull is planned again when the ship that flies it has a shorter range
    const g = ST.galaxy.START_G;
    const galaxy = ST.galaxy.galaxy(SEED, g);
    const statsOf = (hull) => ST.ships.stats({ hull, hp: 100, fuel: 500, fit: {}, ammo: {} });
    const hulls = ST.hulls.LIST.map((h) => h.id).sort((a, b) => statsOf(b).range - statsOf(a).range);
    const longHull = hulls[0];
    const shortHull = hulls[hulls.length - 1];
    assert.ok(statsOf(longHull).range > statsOf(shortHull).range, 'two hulls with different range');
    const longStats = statsOf(longHull);
    const shortStats = statsOf(shortHull);
    let found = null;
    for (let t = 1; t < galaxy.systems.length && !found; t++) {
        const route = ST.routes.plan(galaxy, 0, t, longStats);
        if (!route.ok || route.path.length < 3) continue;
        const hop = ST.routes.check(galaxy, route.path[1], route.path[2], shortStats, 999);
        if (hop.reason === 'range') found = route;
    }
    assert.ok(found, 'a course whose second hop only the long-range hull can fly');
    const w = mkWorld(g, 0);
    w.player.ship.hull = longHull;
    ST.course.set(w, { g, path: found.path });
    w.loc.s = found.path[1];
    assert.equal(ST.course.step(w), 'onroute', 'the ship that planned it can fly it');
    assert.equal(ST.course.outlook(w).blocked, false);
    w.player.ship.hull = shortHull; // a purchase or a respawn in a smaller ship
    assert.equal(ST.course.outlook(w).blocked, true, 'the course line can tell the hop is out of range');
    const res = ST.course.step(w);
    assert.notEqual(res, 'onroute', 'a hop the ship cannot jump is not kept');
    const kept = ST.course.get(w);
    if (res === 'replanned') {
        assert.equal(kept.path[0], found.path[1]);
        assert.equal(kept.path[kept.path.length - 1], found.path[found.path.length - 1]);
        for (let i = 0; i + 1 < kept.path.length; i++) {
            assert.notEqual(ST.routes.check(galaxy, kept.path[i], kept.path[i + 1], shortStats, 999).reason, 'range', 'every hop of the new course can be flown');
        }
    } else {
        assert.equal(res, 'lost');
        assert.equal(kept, null);
    }
});

await check('course-outlook-fuel', () => {
    // R4: the course knows what it asks of the tanks
    const g = ST.galaxy.START_G;
    const galaxy = ST.galaxy.galaxy(SEED, g);
    const path = threeSystemPath(galaxy);
    const w = mkWorld(g, 0);
    assert.equal(ST.course.outlook(w), null, 'no course, no outlook');
    ST.course.set(w, { g, path });
    const full = ST.course.outlook(w);
    assert.equal(full.short, false);
    assert.ok(full.fuel > 0);
    w.player.ship.fuel = full.fuel / 2;
    const low = ST.course.outlook(w);
    assert.equal(low.short, true, 'less fuel aboard than the whole course needs');
    assert.equal(low.fuel, full.fuel);
    w.loc.s = path[1];
    assert.ok(ST.course.outlook(w).fuel < full.fuel, 'the outlook counts the hops still to fly');
});

await check('map-held-keys', () => {
    // R3: Shift between the press and the release of a pan key must not leave the key held
    const dom = sandbox.__dom;
    const g = ST.galaxy.START_G;
    const W = mkWorld(g, 0);
    const canvas = dom.doc.createElement('canvas');
    const mv = ST.mapView.create({ canvas, world: () => W, planetArt: null, accent: '#f2a93b', ink: '#e8e2d0', dim: '#9a9686', reducedMotion: () => true, labels: {} });
    mv.setMode('galaxy');
    mv.resize();
    const ups = dom.doc.listeners.keyup || [];
    assert.ok(ups.length > 0, 'the view listens for key releases');
    const up = (k) => ups.slice().forEach((fn) => fn({ key: k }));
    const drain = () => { sandbox.__raf.flush(5000); sandbox.__raf.flush(5100); sandbox.__raf.flush(5200); };
    drain();
    for (const [down, release] of [['D', 'd'], ['d', 'D'], ['A', 'a'], ['ArrowLeft', 'ArrowLeft']]) {
        assert.equal(mv.key({ key: down, shiftKey: down !== down.toLowerCase() }), true);
        up(release);
        drain();
        assert.equal(sandbox.__raf.queue.length, 0, 'press ' + down + ', release ' + release + ': no pan is left running');
    }
    mv.dispose();
});

await check('map-hidden-window', () => {
    // R6: a hidden window runs no frame loop; it comes back when the window does
    const dom = sandbox.__dom;
    const g = ST.galaxy.START_G;
    const W = mkWorld(g, 0);
    const canvas = dom.doc.createElement('canvas');
    let shown = false;
    const timers = [];
    const realSet = sandbox.setTimeout;
    const realClear = sandbox.clearTimeout;
    sandbox.setTimeout = (fn) => { timers.push(fn); return timers.length; };
    sandbox.clearTimeout = () => {};
    try {
        const mv = ST.mapView.create({ canvas, world: () => W, accent: '#f2a93b', ink: '#e8e2d0', dim: '#9a9686', reducedMotion: () => false, labels: {}, isActive: () => shown });
        mv.setMode('galaxy');
        mv.setActive(true);
        mv.redraw();
        sandbox.__raf.flush(7000);
        sandbox.__raf.flush(7100);
        assert.equal(sandbox.__raf.queue.length, 0, 'no animation frame is asked for while the window is hidden');
        assert.ok(timers.length > 0, 'a slow check waits for the window');
        shown = true;
        timers.splice(0).forEach((fn) => fn());
        assert.ok(sandbox.__raf.queue.length > 0, 'the chart draws again when the window returns');
        mv.dispose();
    } finally {
        sandbox.setTimeout = realSet;
        sandbox.clearTimeout = realClear;
    }
});

await check('map-jump-rings', () => {
    // R1: the no-jump zones are the core's own (body radius plus JUMP_CLEAR, round the true place)
    const g = ST.galaxy.START_G;
    const galaxy = ST.galaxy.galaxy(SEED, g);
    const W = mkWorld(g, 0);
    const mode = ST.mapViewModes.system;
    const M2 = ST.mapMath;
    const planetArt = { sphere() { return true; }, starColor() { return '#fff4ea'; } };
    const base = { world: W, labels: {}, accent: '#f2a93b', ink: '#e8e2d0', dim: '#9a9686', overlay: 'none', hover: null, sel: null, motion: false, time: 0, planetArt, propArt: null, shipArt: null, art: null };
    const clear = ST.sim && ST.sim.C && Number.isFinite(ST.sim.C.JUMP_CLEAR) ? ST.sim.C.JUMP_CLEAR : 2500;
    let steady = 0;
    for (let s = 0; s < galaxy.systems.length && steady < 3; s++) {
        const data = mode.data(W, { g, s }, null);
        const cam = M2.fit('system', 1100, 700, mode.bounds(data));
        const lay = mode.layout(data, cam, 1100, 700);
        const c2d = recorder();
        mode.draw(c2d, cam, 1100, 700, data, base);
        const near = (x, y, r) => c2d.log.arcs.some((a) => Math.abs(a[0] - x) < 0.5 && Math.abs(a[1] - y) < 0.5 && Math.abs(a[2] - r) < 0.5);
        const z = cam.zoom;
        const starRing = lay.radial((data.system.star.radius + clear) * z);
        assert.ok(near(lay.star[0], lay.star[1], starRing), 'a ring of (star radius + JUMP_CLEAR) round the star in ' + data.system.name);
        if (!lay.warped) {
            steady += 1;
            data.bodies.forEach((b) => {
                const p = M2.toScreen(cam, 'system', 1100, 700, b.x, b.y);
                assert.ok(near(p[0], p[1], (b.r + clear) * z), 'a ring of (radius + JUMP_CLEAR) round the true place of ' + b.body.id);
            });
        }
    }
    assert.ok(steady > 0, 'the seed has a system that is drawn to scale');
});

await check('map-system-tight', () => {
    // L1: a chart drawn apart near the star keeps every body clear of the star and of the next body, in order
    const g = ST.galaxy.START_G;
    const galaxy = ST.galaxy.galaxy(SEED, g);
    const W = mkWorld(g, 0);
    const mode = ST.mapViewModes.system;
    const M2 = ST.mapMath;
    let warpedSeen = 0;
    let binarySeen = 0;
    for (const [cw, ch] of [[900, 440], [560, 300]]) {
        for (let s = 0; s < galaxy.systems.length; s++) {
            const data = mode.data(W, { g, s }, null);
            const cam = M2.fit('system', cw, ch, mode.bounds(data));
            const lay = mode.layout(data, cam, cw, ch);
            if (lay.warped) warpedSeen += 1;
            if (data.system.star.binary) binarySeen += 1;
            const free = lay.items.filter((it) => !(it.b.body.kind === 'station' || it.b.body.parent >= 0 || (it.b.body.kind === 'asteroid' && it.b.dock)));
            free.forEach((it) => {
                const d = Math.hypot(it.p[0] - lay.star[0], it.p[1] - lay.star[1]);
                assert.ok(d - it.r >= lay.starClear - 0.5, data.system.name + ': ' + it.id + ' clear of the star (' + d.toFixed(1) + ' vs ' + lay.starClear.toFixed(1) + ')');
            });
            for (let i = 0; i < free.length; i++) {
                for (let j = i + 1; j < free.length; j++) {
                    const a = free[i];
                    const b = free[j];
                    const ta = Math.hypot(a.b.x, a.b.y);
                    const tb = Math.hypot(b.b.x, b.b.y);
                    if (Math.abs(ta - tb) < 1) continue;
                    const da = Math.hypot(a.p[0] - lay.star[0], a.p[1] - lay.star[1]);
                    const db = Math.hypot(b.p[0] - lay.star[0], b.p[1] - lay.star[1]);
                    assert.equal(ta < tb, da < db, data.system.name + ': orbit order kept for ' + a.id + ' and ' + b.id);
                    assert.ok(Math.hypot(a.p[0] - b.p[0], a.p[1] - b.p[1]) >= a.r + b.r - 0.5, data.system.name + ': ' + a.id + ' and ' + b.id + ' do not overlap');
                }
            }
        }
    }
    assert.ok(warpedSeen > 0, 'the seed has a tight system');
    assert.ok(binarySeen > 0, 'the seed has a double star');
});

await check('map-resize-stale-data', () => {
    // a mode switch leaves the old data in place until the next render; a resize in between must not refit from it
    const dom = sandbox.__dom;
    const g = ST.galaxy.START_G;
    const W = mkWorld(g, 0);
    const canvas = dom.doc.createElement('canvas');
    const mv = ST.mapView.create({ canvas, world: () => W, planetArt: null, accent: '#f2a93b', ink: '#e8e2d0', dim: '#9a9686', reducedMotion: () => true, labels: {} });
    mv.setMode('galaxy');
    mv.resize();
    mv.render();
    mv.setMode('system');
    canvas.clientWidth = 640;
    canvas.clientHeight = 360;
    mv.resize();
    mv.render();
    eq(mv.state().mode, 'system');
    assert.ok(Number.isFinite(mv.state().cam.zoom), 'the system chart has a fresh camera');
    mv.dispose();
});

await check('map-hub-tab-keys-picker', () => {
    const dict = JSON.parse(read(FRAGMENT));
    sandbox.AbortController = AbortController;
    sandbox.Promise = Promise;
    vm.runInContext(FAKE_DOM, sandbox, { filename: 'fake-dom.js' });
    const dom = sandbox.__dom;
    const g = ST.galaxy.START_G;
    const W = mkWorld(g, 0);
    const calls = { back: 0 };
    const t = (k) => (k in dict ? dict[k] : k);
    const fill = (k, p) => t(k).replace(/\{(\w+)\}/g, (m, n) => (p && n in p ? String(p[n]) : m));
    const art = { draw() { return true; }, onChange() { return () => {}; } };
    const planetArt = { sphere() { return true; }, thumb() { return { width: 40, height: 40 }; }, starColor() { return '#fff4ea'; }, onChange() { return () => {}; } };
    const ctx = {
        el: dom.el, kit: { toast() {} }, t, fill, text: (r) => fill(r.key, r.params),
        fmt: { num: (n, d) => Number(n).toFixed(d || 0), credits: (n) => n + ' cr', date: (d) => String(d) },
        world: () => W, dock: () => null, sim: () => null,
        actions: { back() { calls.back += 1; }, changed() {}, isActive() { return true; }, setNav() { return Promise.resolve(true); } },
        art, planetArt, sfx: { play() {} }, settings: { reducedMotion: false }, signal: new AbortController().signal,
        reduced: () => false, isActive: () => true
    };
    const mk = () => {
        const screen = ST.screens.map.create(ctx);
        const find = (cls) => screen.root.find((n) => n.has(cls));
        const key = (k) => screen.key({ key: k, preventDefault() {}, stopPropagation() {}, target: null });
        return { screen, find, key };
    };
    // the hub's tab leaves Esc, M and the digits to the hub
    const tab = mk();
    tab.screen.show({ from: 'hub', tab: true, mode: 'galaxy' });
    eq(tab.key('Escape'), false);
    eq(tab.key('1'), false);
    eq(tab.key('m'), false);
    eq(tab.find('stt-map__close')[0].hidden, true, 'no Close button on the tab');
    eq(calls.back, 0);
    tab.screen.hide();
    // an overlay keeps them
    const over = mk();
    over.screen.show({ from: 'space', sim: { g, s: 0, bodies: [], ents: [] } });
    eq(over.find('stt-map__close')[0].hidden, false);
    eq(over.key('Escape'), true);
    eq(calls.back, 1);
    over.screen.hide();
    // the goods picker belongs to the galaxy chart and closes once a good is chosen
    const p = mk();
    p.screen.show({ from: 'hub', mode: 'galaxy' });
    for (let i = 0; i < 4; i++) p.key('o');
    eq(p.find('stt-map__picker')[0].hidden, false, 'picker open in galaxy mode');
    p.find('stt-map__good')[2].dispatch('click', { type: 'click' });
    eq(p.find('stt-map__picker')[0].hidden, true, 'choosing a good closes the picker');
    p.find('stt-map__chip').filter((n) => n.textContent === dict['startrader.map.overlay_price'])[0].dispatch('click', { type: 'click' });
    eq(p.find('stt-map__picker')[0].hidden, false, 'the Prices chip opens it again');
    p.key('2');
    eq(p.find('stt-map__picker')[0].hidden, true, 'no picker in system mode');
    p.screen.hide();
    p.screen.show({ from: 'hub', mode: 'system' });
    eq(p.find('stt-map__picker')[0].hidden, true, 'show() in system mode keeps it shut');
});

console.log('pending ' + pendingCount);
// ---- round 3A: rumoured prices and the economy legend ---------------------------------------------------

await check('map-price-cell-rumour', () => {
    const g = ST.galaxy.START_G;
    const galaxy = ST.galaxy.galaxy(SEED, g);
    const { s, docks } = richSystem(galaxy);
    const good = ST.goods.LIST.find((c) => c.base % 5 === 0 && c.legal !== 'illegal');
    const w = mkWorld(g, 0);
    const d = Math.floor(w.day);
    assert.equal(M.priceCell(w, g, s, good.id, 'sell'), null, 'no data and no tip');
    w.flags = {};
    w.flags['tip.' + docks[0].id + '.' + good.id] = d * 2 + 1;
    const sell = M.priceCell(w, g, s, good.id, 'sell');
    assert.equal(sell.rumour, true);
    assert.equal(sell.alpha, 0.45);
    assert.equal(sell.dockId, docks[0].id);
    assert.equal(sell.price, Math.round(good.base * 1.3));
    assert.equal(M.priceCell(w, g, s, good.id, 'buy'), null, 'a sell tip says nothing about the buy price');
    w.flags['tip.' + docks[1].id + '.' + good.id] = d * 2;
    const buy = M.priceCell(w, g, s, good.id, 'buy');
    assert.equal(buy.price, Math.round(good.base * 0.75));
    assert.equal(buy.dockId, docks[1].id);
    assert.equal(buy.color, M.priceCell(Object.assign({}, w, { known: {} }), g, s, good.id, 'buy').color);
    // a price the player has seen wins over a rumour, and old rumours fade out
    w.known[g] = { visited: [], prices: { [docks[0].id]: { day: w.day, buy: { [good.id]: good.base }, sell: { [good.id]: good.base } } } };
    const seen = M.priceCell(w, g, s, good.id, 'sell');
    assert.equal(seen.price, good.base);
    assert.ok(!seen.rumour);
    w.known[g].prices = {};
    w.day += 12;
    assert.equal(M.priceCell(w, g, s, good.id, 'sell'), null, 'tips last 10 days');
    assert.match(read('ui/js/desktop/apps/startrader/map-view-galaxy.js'), /cell\.rumour \? '~' : ''/);
    assert.match(JSON.parse(read(FRAGMENT))['startrader.map.price_age'], /~: rumoured/);
});

await check('map-price-pick', () => {
    const MM = ST.mapModel;
    const w = mkWorld();
    eq(MM.pricePick(w), { commodity: ST.goods.LIST[0].id, side: 'buy' }, 'empty hold');
    const rich = ST.goods.LIST.slice().sort((a, b) => b.base - a.base)[0];
    const cheap = ST.goods.LIST.find((c) => c.base < rich.base);
    w.player.cargo[cheap.id] = { qty: 1, cost: 1, hot: 0 };
    w.player.cargo[rich.id] = { qty: 1, cost: 1, hot: 0 };
    eq(MM.pricePick(w), { commodity: rich.id, side: 'sell' }, 'most valuable carried good');
});

await check('map-econ-hint', () => {
    const MM = ST.mapModel;
    assert.ok(MM && typeof MM.econHint === 'function' && typeof MM.econLabel === 'function');
    const T = (key) => '[' + key.replace('startrader.goods.', '').replace('.name', '') + ']';
    ST.goods.ECONOMIES.forEach((econ) => {
        const h = MM.econHint(econ);
        assert.ok(h.cheap.length >= 1 && h.cheap.length <= 3 && h.dear.length >= 1 && h.dear.length <= 3, econ);
        const want = (field) => ST.goods.LIST.filter((c) => (c[field][econ] || 0) > 0)
            .sort((a, b) => (b[field][econ] - a[field][econ]) || (a.id < b.id ? -1 : 1)).slice(0, 3).map((c) => c.id);
        eq(h.cheap, want('prod'), econ + ' cheap');
        eq(h.dear, want('cons'), econ + ' dear');
        const label = MM.econLabel(econ, (k) => (k === 'startrader.map.econ_hint' ? 'Cheap: {cheap}. Dear: {dear}.' : T(k)));
        assert.ok(label.startsWith('Cheap: ') && label.indexOf('{') < 0, label);
        assert.equal(MM.econLabel(econ, T, (k, p) => k + '|' + p.cheap + '|' + p.dear).split('|')[0], 'startrader.map.econ_hint');
    });
    const frag = JSON.parse(read(FRAGMENT));
    assert.match(frag['startrader.map.econ_hint'], /\{cheap\}.*\{dear\}/);
    assert.ok(frag['startrader.map.poi_debris'] && frag['startrader.map.poi_storm']);
    // the system panel carries the points of interest of this window when the traffic module offers a plan
    const g = ST.galaxy.START_G;
    const w = mkWorld(g, 0);
    const near = laneNeighbours(ST.galaxy.galaxy(SEED, g), 0)[0];
    const had = ST.simTraffic;
    try {
        delete ST.simTraffic;
        assert.equal(ST.screens.map.panel(w, g, near).poi, null, 'no traffic module: no line');
        let args = null;
        ST.simTraffic = { poiPlan: (seed, gg, ss, day) => { args = [seed, gg, ss, day]; return { storm: true, debris: false, seed: 5 }; } };
        eq(ST.screens.map.panel(w, g, near).poi, { storm: true, debris: false });
        eq(args, [SEED, g, near, Math.floor(w.day)]);
        ST.simTraffic = { poiPlan: () => ({ storm: false, debris: false, seed: 5 }) };
        assert.equal(ST.screens.map.panel(w, g, near).poi, null, 'quiet system: no line');
        ST.simTraffic = { poiPlan: () => { throw new Error('boom'); } };
        assert.equal(ST.screens.map.panel(w, g, near).poi, null, 'a failing plan is ignored');
    } finally {
        if (had === undefined) delete ST.simTraffic; else ST.simTraffic = had;
    }
});

summary();
