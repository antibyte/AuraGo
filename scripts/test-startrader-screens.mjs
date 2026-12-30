// StarTrader dock screens suite (WP-G). Loads the core modules and the G files in a vm sandbox without a DOM.
// With --allow-missing, checks whose files are not on disk yet are reported as PENDING instead of failing.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { APP_DIR, CORE, ROOT_DIR, SEED, check, createSandbox, loadInto, summary } from './startrader-test-kit.mjs';

const ALLOW = process.argv.includes('--allow-missing');
const G1 = ['screens-shared', 'screens-shipyard', 'screens-outfitter-model', 'screens-outfitter', 'screens-status'];
const G2 = ['screens-cantina', 'screens-admin', 'screens-comm', 'screens-end'];
const PURE = ['core', 'rng', 'data-goods', 'data-hulls', 'data-equipment'];
const CSS_FILES = ['ui/css/desktop-app-startrader-screens.css', 'ui/css/desktop-app-startrader-talk.css'];
const I18N = ['assets/startrader/i18n/en/g1.json', 'assets/startrader/i18n/en/g2.json'];

const exists = (name) => fs.existsSync(path.join(ROOT_DIR, APP_DIR, name + '.js'));
const existsRel = (rel) => fs.existsSync(path.join(ROOT_DIR, rel));
const missingOf = (names) => names.filter((n) => !exists(n));
const readRel = (rel) => fs.readFileSync(path.join(ROOT_DIR, rel), 'utf8');
const gFiles = () => G1.concat(G2).filter(exists);
let pending = 0;
const plain = (v) => JSON.parse(JSON.stringify(v));
const eq = (a, b, msg) => assert.deepEqual(plain(a), plain(b), msg);

async function gate(name, needs, fn) {
    const miss = missingOf(needs);
    if (miss.length) {
        if (ALLOW) {
            pending += 1;
            console.log('PENDING ' + name + ' (not on disk yet: ' + miss.slice(0, 4).join(', ') + (miss.length > 4 ? ' and ' + (miss.length - 4) + ' more' : '') + ')');
            return;
        }
        console.log('FAIL ' + name + ' (missing files: ' + miss.join(', ') + ')');
        process.exit(1);
    }
    await check(name, fn);
}

function boot(modules) {
    const sandbox = createSandbox();
    loadInto(sandbox, modules);
    return sandbox.StarTrader;
}

const pureST = () => boot(PURE.concat(gFiles()));
const fullST = () => boot(CORE.concat(gFiles()));

// ---- a stub screen context -----------------------------------------------------------------------

function stubCtx(dict) {
    const log = { toasts: [], plays: [], changed: [] };
    const t = (k) => (dict[k] !== undefined ? dict[k] : k);
    const fill = (k, p) => t(k).replace(/\{(\w+)\}/g, (m, n) => (p && n in p ? String(p[n]) : m));
    const text = (ref) => (ref && typeof ref.key === 'string' ? (dict[ref.key] !== undefined ? fill(ref.key, ref.params) : ref.key) : '');
    return {
        log, t, fill, text,
        kit: { toast: (msg, tone) => log.toasts.push({ msg, tone }) },
        sfx: { play: (id) => log.plays.push(id) },
        actions: { changed: (tag) => log.changed.push(tag) }
    };
}

// ---- world helpers (full core) --------------------------------------------------------------------

function newWorld(ST, scenario = 'trader') {
    const world = ST.world.create({ seed: SEED, name: 'Tester', scenario });
    world.player.credits = 5000000;
    return world;
}

// Moves the world to the first dockable of the start galaxy that satisfies pred.
function dockWhere(ST, world, pred) {
    const g = world.loc.g;
    const gal = ST.galaxy.galaxy(world.seed, g);
    for (const sys of gal.systems) {
        for (const d of ST.galaxy.dockables(sys)) {
            if (pred(d, sys, gal)) {
                world.loc = { g, s: sys.s, dock: d.id, pos: null };
                return d;
            }
        }
    }
    return null;
}

// ---- static helpers -------------------------------------------------------------------------------

function classLiterals(src) {
    const out = [];
    const re = /className:\s*/g;
    let m;
    while ((m = re.exec(src))) {
        let i = re.lastIndex;
        const start = i;
        let depth = 0;
        for (; i < src.length; i++) {
            const c = src[i];
            if (c === "'") {
                i = src.indexOf("'", i + 1);
                if (i < 0) break;
                continue;
            }
            if (c === '(' || c === '[' || c === '{') depth++;
            else if (c === ')' || c === ']' || c === '}') {
                if (depth === 0) break;
                depth--;
            } else if (c === ',' && depth === 0) break;
        }
        const expr = src.slice(start, i).replace(/(?:===|!==|==|!=)\s*'[^']*'/g, '').replace(/\.(?:includes|indexOf)\('[^']*'\)/g, '');
        for (const s of expr.matchAll(/'([^']*)'/g)) {
            for (const tok of s[1].split(/\s+/).filter(Boolean)) out.push(tok);
        }
    }
    for (const s of src.matchAll(/classList\.(?:add|remove|toggle|contains)\(\s*'([^']*)'/g)) out.push(s[1]);
    for (const s of src.matchAll(/querySelector(?:All)?\(\s*'([^']*)'/g)) {
        for (const tok of s[1].matchAll(/\.([A-Za-z0-9_-]+)/g)) out.push(tok[1]);
    }
    return out;
}

function stripComments(css) {
    return css.replace(/\/\*[\s\S]*?\*\//g, '');
}

function matchBrace(text, open) {
    let depth = 0;
    for (let i = open; i < text.length; i++) {
        if (text[i] === '{') depth++;
        else if (text[i] === '}') {
            depth--;
            if (depth === 0) return i;
        }
    }
    return -1;
}

function splitTop(text, sep) {
    const out = [];
    let depth = 0;
    let cur = '';
    for (const c of text) {
        if (c === '(') depth++;
        if (c === ')') depth--;
        if (c === sep && depth === 0) {
            out.push(cur);
            cur = '';
        } else cur += c;
    }
    if (cur.trim()) out.push(cur);
    return out;
}

function decls(body) {
    return splitTop(body, ';').map((d) => d.trim()).filter(Boolean).map((d) => {
        const k = d.indexOf(':');
        return { prop: d.slice(0, k).trim(), value: d.slice(k + 1).trim() };
    });
}

// → [{ selector, decls, media, keyframes }]
function parseCss(css, media = null, out = []) {
    let i = 0;
    const text = stripComments(css);
    while (i < text.length) {
        while (i < text.length && /\s/.test(text[i])) i++;
        if (i >= text.length) break;
        const open = text.indexOf('{', i);
        const semi = text.indexOf(';', i);
        if (semi >= 0 && (open < 0 || semi < open)) {
            out.push({ selector: text.slice(i, semi).trim(), decls: [], media, statement: true });
            i = semi + 1;
            continue;
        }
        if (open < 0) break;
        const prelude = text.slice(i, open).trim();
        const close = matchBrace(text, open);
        const inner = text.slice(open + 1, close);
        if (/^@media/.test(prelude)) parseCss(inner, prelude, out);
        else if (/^@keyframes/.test(prelude)) {
            const frames = [];
            let j = 0;
            while (j < inner.length) {
                const o = inner.indexOf('{', j);
                if (o < 0) break;
                const c = matchBrace(inner, o);
                frames.push(...decls(inner.slice(o + 1, c)));
                j = c + 1;
            }
            out.push({ selector: prelude, decls: frames, media, keyframes: true });
        } else out.push({ selector: prelude, decls: decls(inner), media });
        i = close + 1;
    }
    return out;
}

const COLOUR_NAMES = ['aliceblue', 'antiquewhite', 'aqua', 'aquamarine', 'azure', 'beige', 'bisque', 'black', 'blanchedalmond', 'blue', 'blueviolet',
    'brown', 'burlywood', 'cadetblue', 'chartreuse', 'chocolate', 'coral', 'cornflowerblue', 'cornsilk', 'crimson', 'cyan', 'darkblue', 'darkcyan',
    'darkgray', 'darkgreen', 'darkgrey', 'darkorange', 'darkred', 'dimgray', 'dimgrey', 'firebrick', 'fuchsia', 'gainsboro', 'gold', 'goldenrod',
    'gray', 'green', 'greenyellow', 'grey', 'honeydew', 'hotpink', 'indianred', 'indigo', 'ivory', 'khaki', 'lavender', 'lightblue', 'lightgray',
    'lightgreen', 'lightgrey', 'lightyellow', 'lime', 'limegreen', 'linen', 'magenta', 'maroon', 'navy', 'olive', 'orange', 'orangered', 'orchid',
    'peru', 'pink', 'plum', 'purple', 'red', 'royalblue', 'salmon', 'sandybrown', 'seagreen', 'sienna', 'silver', 'skyblue', 'slategray', 'snow',
    'tan', 'teal', 'tomato', 'turquoise', 'violet', 'wheat', 'white', 'whitesmoke', 'yellow', 'yellowgreen'];

const PALETTE = {
    '--stt-g-accent': 'var(--stt-amber)', '--stt-g-ok': 'var(--stt-good)', '--stt-g-danger': 'var(--stt-bad)',
    '--stt-g-font-head': 'var(--stt-font-display)', '--stt-g-ink': '#e8e2d0', '--stt-g-ink-dim': '#9a9686',
    '--stt-g-panel': '#10141ce6', '--stt-g-line': '#3a4252', '--stt-g-scrim': '#05070c8c', '--stt-g-blueprint-bg': '#0d2a44',
    '--stt-g-blueprint-grid': '#2f5f86', '--stt-g-blueprint-ink': '#cfe8ff'
};

// ---- family declarations for the key tests --------------------------------------------------------

const FAMILIES = {
    'startrader.stat.': ['hp', 'shield', 'energy', 'speed', 'accel', 'turn', 'cargo', 'hidden', 'fuel', 'range', 'mass', 'dps', 'slots', 'tech'],
    'startrader.statinfo.': ['hp', 'shield', 'speed', 'accel', 'turn', 'cargo', 'range', 'fuel', 'mass', 'dps', 'slots', 'tech'],
    'startrader.yard.preset_': ['default', 'faction', 'sunset', 'checker', 'navy', 'desert'],
    'startrader.outfit.slot_': ['primary', 'secondary', 'turret', 'utility'],
    'startrader.outfit.abbr_': ['primary', 'secondary', 'turret', 'utility'],
    'startrader.outfit.cat_': ['primary', 'secondary', 'turret', 'defence', 'drive', 'cargo', 'systems'],
    'startrader.status.section_': ['ship', 'cargo', 'missions', 'news', 'log', 'ranks'],
    'startrader.status.stat_': ['profit', 'trades', 'jumps', 'kills', 'piracy', 'bounties', 'missions', 'days', 'distance', 'systems', 'galaxies'],
    'startrader.status.legality_': ['legal', 'restricted', 'illegal', 'embargo']
};

// The dictionary is the merge of all fragments on disk. g1.json and g2.json belong to this package; a key whose
// owner fragment (c, d, e or m) is not on disk yet is pending with --allow-missing.
const OWNER_FRAGMENTS = ['c', 'd', 'e', 'm'];

function loadKeys() {
    const dict = {};
    const owners = {};
    const dir = path.join(ROOT_DIR, 'assets/startrader/i18n/en');
    const present = fs.readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5)).sort();
    for (const frag of present) {
        const rel = 'assets/startrader/i18n/en/' + frag + '.json';
        const obj = JSON.parse(readRel(rel));
        for (const [k, v] of Object.entries(obj)) {
            assert.equal(typeof v, 'string', k + ' must be a string');
            if (k in dict && (I18N.includes(rel) || I18N.includes(owners[k]))) assert.fail('key of g1/g2 defined twice: ' + k + ' (' + owners[k] + ', ' + rel + ')');
            if (!(k in dict)) { dict[k] = v; owners[k] = rel; }
        }
    }
    return { dict, owners, absentOwners: OWNER_FRAGMENTS.filter((n) => !present.includes(n)) };
}

// =================================================================================================
// load and static

await check('g-load', async () => {
    const ST = pureST();
    assert.ok(ST.screensG, 'ST.screensG');
    for (const name of ['shipyard', 'outfitter', 'status']) {
        assert.equal(typeof ST.screens[name].create, 'function', name + '.create');
    }
    const later = { cantina: 'screens-cantina', admin: 'screens-admin', comm: 'screens-comm', gameover: 'screens-end', victory: 'screens-end' };
    for (const [name, file] of Object.entries(later)) {
        if (!exists(file)) {
            assert.ok(ALLOW, file + ' is missing');
            pending += 1;
            console.log('PENDING g-load ' + name + ' (not on disk yet: ' + file + ')');
            continue;
        }
        assert.equal(typeof ST.screens[name].create, 'function', name + '.create');
    }
});

await check('g-static', async () => {
    const forbidden = [[/\.innerHTML\b/, 'innerHTML'], [/insertAdjacentHTML/, 'insertAdjacentHTML'], [/document\.write/, 'document.write'],
        [/\bfetch\s*\(/, 'fetch('], [/\beval\s*\(/, 'eval'], [/new\s+Function\b/, 'new Function'], [/\bimport\s*\(/, 'import('],
        [/https?:\/\//, 'http(s) url'], [/^\s*(import|export)\s/m, 'module syntax'], [/ST\.music\b/, 'ST.music']];
    for (const name of gFiles()) {
        const rel = APP_DIR + '/' + name + '.js';
        const src = readRel(rel);
        for (const [re, label] of forbidden) assert.ok(!re.test(src), name + ' uses ' + label);
        const lines = src.split('\n').length - (src.endsWith('\n') ? 1 : 0);
        assert.ok(lines < 1000, name + ' has ' + lines + ' lines');
        assert.ok(src.includes('const ST = root.StarTrader = root.StarTrader || {};'), name + ' lacks the namespace line');
        for (const tok of classLiterals(src)) assert.ok(/^stt-/.test(tok), name + ' has class "' + tok + '"');
    }
});

await check('g-css', async () => {
    let seen = 0;
    for (const rel of CSS_FILES) {
        if (!existsRel(rel)) continue;
        seen += 1;
        const own = rel.endsWith('screens.css');
        const css = readRel(rel);
        assert.ok(!/@import/.test(css), rel + ' imports');
        assert.ok(!/url\(/.test(css), rel + ' has url()');
        const rules = parseCss(css);
        let paletteRules = 0;
        for (const r of rules) {
            if (r.statement) assert.fail(rel + ' has a statement: ' + r.selector);
            const motion = /prefers-reduced-motion:\s*no-preference/.test(r.media || '');
            if (!r.keyframes) {
                for (const sel of splitTop(r.selector, ',')) assert.ok(/^\.stt-app\b/.test(sel.trim()), rel + ' selector "' + sel.trim() + '"');
            } else {
                assert.ok(/^@keyframes\s+stt-/.test(r.selector), rel + ' keyframes name ' + r.selector);
                assert.ok(motion, rel + ' keyframes outside the motion block');
            }
            const palette = !r.keyframes && r.selector.trim() === '.stt-app .stt-g';
            if (palette) paletteRules += 1;
            for (const d of r.decls) {
                const value = d.value.replace(/var\([^)]*\)/g, 'VAR');
                assert.ok(!/\b(rgba?|hsla?|hwb|lab|lch|oklab|oklch)\(/.test(value), rel + ' colour function in ' + d.prop);
                for (const n of COLOUR_NAMES) assert.ok(!new RegExp('(^|[^-\\w])' + n + '($|[^-\\w(])', 'i').test(value), rel + ' colour name ' + n + ' in ' + d.prop);
                if (/#[0-9a-f]{3,8}\b/i.test(value)) {
                    assert.ok(own && palette && /^--stt-g-/.test(d.prop), rel + ' hex outside the palette rule: ' + d.prop);
                }
                if (/^--stt-/.test(d.prop)) assert.ok(own && palette && /^--stt-g-/.test(d.prop), rel + ' declares ' + d.prop);
                if (/^(transition|animation)/.test(d.prop)) assert.ok(motion, rel + ' ' + d.prop + ' outside the motion block (' + r.selector + ')');
                if (/!important/.test(d.value)) assert.ok(/\[hidden\]\s*$/.test(r.selector.trim()), rel + ' !important in ' + r.selector);
            }
        }
        if (own) assert.equal(paletteRules, 1, rel + ' needs exactly one .stt-app .stt-g rule');
    }
    assert.ok(seen > 0, 'no stylesheet on disk');
});

await check('g-css-palette', async () => {
    const rules = parseCss(readRel(CSS_FILES[0]));
    const pal = rules.find((r) => r.selector.trim() === '.stt-app .stt-g');
    assert.ok(pal);
    const got = {};
    for (const d of pal.decls) if (/^--stt-g-/.test(d.prop)) got[d.prop] = d.value;
    eq(got, PALETTE);
});

await check('g-css-classes', async () => {
    const css = readRel(CSS_FILES[0]);
    const unstyled = new Set(['stt-yard-3dbtn', 'stt-yard-paintbtn', 'stt-yard-buybtn', 'stt-outfit-installbtn', 'stt-outfit-removebtn', 'stt-outfit-ammobuy',
        'stt-outfit-repairbtn', 'stt-outfit-fuelone', 'stt-outfit-fuelfill', 'stt-g-btn', 'stt-screen', 'stt-g', 'stt-shipyard', 'stt-outfitter', 'stt-status', 'stt-bubble', 'stt-is-disabled']);
    const shared = /^stt-(btn|screen|overlay)/;
    const used = new Set();
    for (const name of G1) for (const tok of classLiterals(readRel(APP_DIR + '/' + name + '.js'))) used.add(tok);
    const missing = [];
    for (const tok of used) {
        if (shared.test(tok) || unstyled.has(tok) || /^stt-(sel|up|down|on|ok|warn|low|full|locked|yours|gain|danger|energy|readonly|noyard|nohere|empty-slot|lg-)/.test(tok)) continue;
        if (tok.endsWith('-')) continue;
        if (!css.includes(tok)) missing.push(tok);
    }
    eq(missing, []);
});

await check('g-keys', async () => {
    const { dict, absentOwners } = loadKeys();
    const used = new Set();
    const prefixes = new Set();
    for (const name of gFiles()) {
        for (const m of readRel(APP_DIR + '/' + name + '.js').matchAll(/'(startrader\.[A-Za-z0-9_.]*)'/g)) {
            const key = m[1];
            if (key.endsWith('.') || key.endsWith('_')) prefixes.add(key);
            else used.add(key);
        }
    }
    const pendingKeys = [];
    const mine = /^startrader\.(yard|outfit|status|cantina|admin|comm|end|reason\.generic)/;
    const need = (what, key) => {
        if (!mine.test(key) && ALLOW && absentOwners.length) { pendingKeys.push(key); return; }
        assert.fail(what + ' ' + key);
    };
    for (const key of used) {
        if (!(key in dict)) need('unknown key', key);
    }
    for (const p of prefixes) {
        const ours = FAMILIES[p];
        if (ours) {
            for (const id of ours) assert.ok((p + id) in dict, 'missing family key ' + p + id);
            continue;
        }
        if (!Object.keys(dict).some((k) => k.startsWith(p))) need('unknown key family', p);
    }
    if (pendingKeys.length) {
        pending += 1;
        console.log('PENDING g-keys keys of ' + absentOwners.join(', ') + '.json (not on disk yet): ' + pendingKeys.length + ' (' + pendingKeys.slice(0, 6).join(', ') + ')');
    }
    // every key of g1 is used, literally or through a declared family
    const g1 = existsRel(I18N[0]) ? JSON.parse(readRel(I18N[0])) : {};
    const unused = [];
    for (const key of Object.keys(g1)) {
        if (used.has(key) || (key.endsWith('_one') && used.has(key.slice(0, -4)))) continue;
        const fam = Object.keys(FAMILIES).find((p) => key.startsWith(p));
        if (fam && prefixes.has(fam) && FAMILIES[fam].includes(key.slice(fam.length))) continue;
        unused.push(key);
    }
    eq(unused, []);
    for (const key of Object.keys(g1)) assert.ok(/^startrader\.(reason\.generic|yard|outfit|status)/.test(key), 'g1 key outside its prefixes: ' + key);
    const g2 = existsRel(I18N[1]) ? JSON.parse(readRel(I18N[1])) : {};
    const unused2 = Object.keys(g2).filter((key) => !used.has(key) && !(key.endsWith('_one') && used.has(key.slice(0, -4))) && ![...prefixes].some((p) => key.startsWith(p)));
    eq(unused2, [], 'unused keys in g2.json');
});

// =================================================================================================
// shared helpers

await check('g-reason', async () => {
    const ST = pureST();
    const ctx = stubCtx({ 'startrader.reason.generic': 'Generic', 'startrader.reason.no_credits': 'No credits for {what}', 'startrader.x.y': 'Text {n}' });
    const rt = (r, p) => ST.screensG.reasonText(ctx, r, p);
    assert.equal(rt('no_credits', { what: 'ore' }), 'No credits for ore');
    assert.equal(rt('no_such_code'), 'Generic');
    assert.equal(rt({ key: 'startrader.x.y', params: { n: 3 } }), 'Text 3');
    assert.equal(rt({ key: 'startrader.missing.key', params: {} }), 'Generic');
    assert.equal(rt(null), 'Generic');
    assert.equal(rt(undefined), 'Generic');
    assert.equal(rt(42), 'Generic');
});

await check('g-result', async () => {
    const ST = pureST();
    const ctx = stubCtx({ 'startrader.reason.generic': 'Generic', 'startrader.reason.no_space': 'No space', 'startrader.ok.k': 'Done {n}' });
    assert.equal(ST.screensG.result(ctx, { ok: true }, 'startrader.ok.k', { n: 2 }, 'yard.buy', 'shipyard'), true);
    eq(ctx.log.toasts, [{ msg: 'Done 2', tone: 'good' }]);
    eq(ctx.log.changed, ['shipyard']);
    eq(ctx.log.plays, ['buy']);
    assert.equal(ST.screensG.result(ctx, { ok: false, reason: 'no_space' }, 'startrader.ok.k', {}, 'yard.buy', 'shipyard'), false);
    eq(ctx.log.toasts[1], { msg: 'No space', tone: 'warn' });
    eq(ctx.log.changed, ['shipyard']);
    assert.equal(ctx.log.plays[1], 'error');
    assert.equal(ST.screensG.result(ctx, { ok: false, text: { key: 'startrader.ok.k', params: { n: 7 } } }, 'x', {}, 'yard.buy', 't'), false);
    assert.equal(ctx.log.toasts[2].msg, 'Done 7');
    assert.equal(ST.screensG.sfxName('outfit.remove'), 'sell');
    assert.equal(ST.screensG.sfxName('buy'), 'buy');
});

await check('g-specmax', async () => {
    const ST = pureST();
    const max = ST.screensG.specMax();
    for (const stat of ST.screensG.SPEC) {
        assert.equal(max[stat], Math.max(...ST.hulls.LIST.map((h) => h[stat])), stat);
    }
    const best = {};
    for (const hull of ST.hulls.LIST) {
        const list = ST.screensG.specs(hull, null);
        assert.equal(list.length, 8);
        for (const sp of list) {
            assert.ok(sp.frac >= 0 && sp.frac <= 1, hull.id + ' ' + sp.stat);
            assert.equal(sp.better, 0);
            assert.equal(sp.delta, 0);
            best[sp.stat] = Math.max(best[sp.stat] || 0, sp.frac);
        }
    }
    for (const stat of ST.screensG.SPEC) assert.equal(best[stat], 1, stat);
    const a = ST.hulls.get('sparrow');
    const b = ST.hulls.get('mule');
    const cmp = ST.screensG.specs(b, a);
    for (const sp of cmp) {
        assert.equal(sp.delta, b[sp.stat] - a[sp.stat]);
        assert.equal(sp.better, Math.sign(sp.delta));
    }
    assert.equal(ST.screensG.specs({ hp: 1e9 }, null)[0].frac, 1);
    assert.equal(ST.screensG.repBand(-60), 'hated');
});

// =================================================================================================
// shipyard

await check('yard-livery', async () => {
    const ST = pureST();
    const L = { a: '#112233', b: '#445566', glow: '#778899' };
    const world = { player: { ship: { hull: 'mule', livery: L } } };
    const pl = ST.screens.shipyard.previewLivery;
    eq(pl(world, 'mule'), L);
    const other = ST.ships && ST.ships.defaultLivery ? ST.ships.defaultLivery('sparrow') : null;
    eq(pl(world, 'sparrow'), other);
    world.player.ship.livery = null;
    eq(pl(world, 'mule'), ST.ships && ST.ships.defaultLivery ? ST.ships.defaultLivery('mule') : null);
});

await check('yard-swatches', async () => {
    const ST = pureST();
    const Y = ST.screens.shipyard;
    const hex = /^#[0-9a-f]{6}$/;
    assert.equal(Y.SWATCHES.length, 20);
    assert.equal(Y.GLOWS.length, 8);
    assert.equal(new Set(Y.SWATCHES).size, 20);
    assert.equal(new Set(Y.GLOWS).size, 8);
    for (const c of Y.SWATCHES.concat(Y.GLOWS)) assert.match(c, hex);
    eq(Y.SWATCHES, ['#f2ead8', '#d8d4c8', '#8c8f94', '#2b2d33', '#e0752d', '#f2b632', '#c8402c', '#8e2b3a', '#e86f8a', '#7a4fa0',
        '#2f5fa8', '#4fa3c7', '#1f7a6e', '#6c9a3a', '#a3b23a', '#7a5232', '#c49a6c', '#f0e050', '#1c3a5e', '#ffffff']);
    eq(Y.GLOWS, ['#ffb060', '#ff6a3a', '#ffe680', '#7fe0ff', '#7f9bff', '#c07fff', '#7fff9e', '#ffffff']);
    eq(Y.PRESETS.map((p) => p.id), ['sunset', 'checker', 'navy', 'desert']);
    for (const p of Y.PRESETS) for (const k of ['a', 'b', 'glow']) assert.match(p[k], hex);
});

await gate('yard-model', CORE, async () => {
    const ST = fullST();
    const world = newWorld(ST);
    const dock = dockWhere(ST, world, (d) => d.services.shipyard >= 2) || ST.world.dock(world);
    world.loc.dock = dock.id;
    const m = ST.screens.shipyard.model(world, dock);
    const ship = world.player.ship;
    const row0 = m.rows[0];
    assert.equal(row0.hull, ship.hull);
    assert.equal(row0.current, true);
    assert.equal(row0.ok, false);
    assert.equal(row0.reason, 'current');
    assert.equal(m.current.hull, ship.hull);
    assert.equal(m.credits, world.player.credits);
    const value = ST.ships.value(ship);
    const rest = m.rows.slice(1);
    assert.ok(rest.every((r) => !r.current && r.hull !== ship.hull));
    for (let i = 1; i < rest.length; i++) {
        assert.ok(rest[i - 1].price < rest[i].price || (rest[i - 1].price === rest[i].price && rest[i - 1].hull < rest[i].hull), 'row order');
    }
    for (const r of rest) {
        const offer = ST.player.shipOffer(world, dock, r.hull);
        assert.equal(r.tradeIn, offer.tradeIn);
        assert.ok(r.tradeIn <= value);
        assert.equal(r.net, r.price - r.tradeIn);
        assert.equal(r.affordable, world.player.credits >= Math.max(0, r.net));
        assert.equal(r.specs.length, 8);
        assert.ok(r.length > 0);
    }
});

// =================================================================================================
// outfitter

await gate('outfit-slots', CORE, async () => {
    const ST = fullST();
    const world = newWorld(ST);
    const dock = dockWhere(ST, world, (d) => d.services.outfitter >= 1) || ST.world.dock(world);
    for (const hull of ST.hulls.LIST) {
        world.player.ship = ST.ships.create(hull.id, {});
        const m = ST.screens.outfitter.model(world, dock, null);
        const total = hull.slots.primary + hull.slots.secondary + hull.slots.turret + hull.slots.utility;
        assert.equal(m.slots.length, total, hull.id);
        for (const slot of ['primary', 'secondary', 'turret', 'utility']) {
            assert.equal(m.slots.filter((s) => s.slot === slot).length, hull.slots[slot], hull.id + ' ' + slot);
        }
        assert.equal(m.tier, dock.services.outfitter);
    }
});

await check('outfit-category', async () => {
    const ST = pureST();
    const O = ST.screens.outfitter;
    const util = ST.equipment.LIST.filter((i) => i.slot === 'utility');
    assert.ok(util.length > 0);
    for (const item of util) assert.ok(['defence', 'drive', 'cargo', 'systems'].includes(O.category(item.id)), item.id);
    for (const item of ST.equipment.LIST.filter((i) => i.slot !== 'utility')) assert.equal(O.category(item.id), item.slot, item.id);
    assert.equal(O.category('shield_2'), 'defence');
    assert.equal(O.category('jump_drive_1'), 'drive');
    assert.equal(O.category('cargo_rack'), 'cargo');
    assert.equal(O.category('scanner_3'), 'systems');
    assert.equal(O.category('not_an_item'), 'systems');
});

await check('outfit-markers-fallback', async () => {
    const ST = pureST();
    const O = ST.screens.outfitter;
    function verify(list, w, h, label) {
        for (const m of list) {
            assert.ok(m.x >= 11 - 1e-9 && m.x <= w - 11 + 1e-9 && m.y >= 11 - 1e-9 && m.y <= h - 11 + 1e-9, label + ' inside');
        }
        for (let i = 0; i < list.length; i++) {
            for (let j = i + 1; j < list.length; j++) {
                assert.ok(Math.hypot(list[i].x - list[j].x, list[i].y - list[j].y) >= 22 - 1e-6, label + ' gap ' + i + '/' + j);
            }
        }
    }
    for (const hull of ST.hulls.LIST) {
        const n = hull.slots.primary + hull.slots.secondary + hull.slots.turret;
        const list = O.markers(hull.id, null);
        assert.equal(list.length, n, hull.id);
        verify(list, 384, 384, hull.id);
        verify(O.markers(hull.id, { w: 160, h: 220 }), 160, 220, hull.id + ' small');
    }
    // marker order: primary, secondary, turret, by index
    const order = O.markers('argosy', null).map((m) => m.slot + m.index);
    eq(order, ['primary0', 'primary1', 'secondary0', 'secondary1', 'turret0', 'turret1', 'turret2']);
    // real hardpoints: x = cx + u / mpp, y = cy - f / mpp; missing indexes use the generated layout
    const info = { w: 400, h: 400, cx: 200, cy: 200, mpp: 0.05, hardpoints: { primary: [[2, 5]], secondary: [], turret: [] } };
    const real = O.markers('mule', info);
    assert.equal(real.length, 2);
    assert.ok(Math.abs(real[0].x - 240) < 1e-6 && Math.abs(real[0].y - 100) < 1e-6);
    assert.equal(real[1].slot, 'secondary');
});

await gate('outfit-delta', CORE, async () => {
    const ST = fullST();
    const ship = ST.ships.create('sparrow', { fit: 'empty' });
    const O = ST.screens.outfitter;
    const add = O.delta(ship, 'utility', 0, 'shield_1');
    const shield = add.find((d) => d.stat === 'shield');
    assert.ok(shield && shield.to > shield.from && shield.better === 1);
    const mass = add.find((d) => d.stat === 'mass');
    if (mass) assert.equal(mass.better, mass.to > mass.from ? -1 : 1);
    assert.equal(ship.fit.utility[0], null, 'delta must not touch the ship');
    ST.ships.fit(ship, 'utility', 0, 'shield_1');
    const gone = O.delta(ship, 'utility', 0, null).find((d) => d.stat === 'shield');
    assert.ok(gone && gone.to < gone.from && gone.better === -1);
});

await check('outfit-ammocap', async () => {
    const ST = pureST();
    const O = ST.screens.outfitter;
    const per = ST.equipment.get('seeker_missile').weapon.ammo;
    assert.ok(per > 0);
    const ship = { fit: { primary: ['pulse_laser'], secondary: ['seeker_missile', 'seeker_missile'], turret: [], utility: [null, 'shield_1'] } };
    assert.equal(O.ammoCap(ship, 'seeker_missile'), per * 2);
    ship.fit.secondary = ['seeker_missile', null];
    assert.equal(O.ammoCap(ship, 'seeker_missile'), per);
    assert.equal(O.ammoCap(ship, 'shield_1'), 0);
    assert.equal(O.ammoCap(ship, 'nothing'), 0);
    const pulse = ST.equipment.get('pulse_laser').weapon.ammo;
    assert.equal(O.ammoCap(ship, 'pulse_laser'), pulse > 0 ? pulse : 0);
});

await check('outfit-fill', async () => {
    const ST = pureST();
    const f = ST.screens.outfitter.fillUnits;
    assert.equal(f(12, 12, 1000, 10), 0);
    assert.equal(f(6.2, 12, 20, 10), 2);
    assert.equal(f(6.2, 12, 10000, 10), 5.8);
    assert.equal(f(0, 10, 5, 3), 1.6);
    assert.equal(f(6, 12, 100, 0), 6);
    assert.equal(f(6, 12, 0, 10), 0);
    assert.equal(f(13, 12, 100, 1), 0);
});

// =================================================================================================
// status

await gate('status-manifest', CORE, async () => {
    const ST = fullST();
    const world = newWorld(ST);
    const dock = ST.world.dock(world);
    const byCat = {};
    for (const c of ST.goods.LIST) if (!byCat[c.cat]) byCat[c.cat] = c.id;
    const cats = ST.goods.CATEGORIES;
    const pick = [byCat[cats[cats.length - 1]], byCat[cats[0]], byCat[cats[2]]];
    world.player.cargo = {
        [pick[0]]: { qty: 3, cost: 101, hot: 2 },
        [pick[1]]: { qty: 3, cost: 100, hot: 0 },
        [pick[2]]: { qty: 0, cost: 0, hot: 0 }
    };
    const rows = ST.screens.status.manifest(world, null);
    assert.equal(rows.length, 2, 'empty stacks are skipped');
    assert.equal(rows[0].id, pick[1], 'category order');
    assert.equal(rows[0].avg, 33);
    assert.equal(rows[1].avg, 34);
    assert.equal(rows[0].hot, 0);
    assert.equal(rows[1].hot, 2);
    for (const r of rows) assert.equal(r.legality, null);
    const here = ST.screens.status.manifest(world, dock);
    for (const r of here) assert.ok(['legal', 'restricted', 'illegal', 'embargo'].includes(r.legality));
    // same category: id order
    const twin = ST.goods.LIST.filter((c) => c.cat === ST.goods.LIST[0].cat).slice(0, 2).map((c) => c.id).reverse();
    world.player.cargo = { [twin[0]]: { qty: 1, cost: 5, hot: 0 }, [twin[1]]: { qty: 1, cost: 5, hot: 0 } };
    eq(ST.screens.status.manifest(world, null).map((r) => r.id), twin.slice().sort());
    eq(ST.screens.status.SECTIONS, ['ship', 'cargo', 'missions', 'news', 'log', 'ranks']);
});

// =================================================================================================
// G2 screens (pending until their files exist)

await gate('cantina-room', ['screens-cantina'], async () => {
    const ST = pureST();
    const room = ST.screens.cantina.room;
    const calm = { government: 'democracy', economy: 'industrial', tech: 6 };
    assert.equal(room(calm), 'cantina-core');
    assert.equal(room({ ...calm, government: 'pirate', economy: 'pirate_haven' }), 'cantina-pirate');
    assert.equal(room({ ...calm, government: 'anarchy' }), 'cantina-pirate');
    assert.equal(room({ ...calm, economy: 'pirate_haven' }), 'cantina-pirate');
    assert.equal(room({ ...calm, tech: 3 }), 'cantina-frontier');
    assert.equal(room({ ...calm, economy: 'frontier' }), 'cantina-frontier');
    assert.equal(room({ ...calm, tech: 4 }), 'cantina-core');
    assert.equal(room({ government: 'anarchy', economy: 'frontier', tech: 1 }), 'cantina-pirate');
});

await gate('cantina-bartender', CORE.concat(['screens-cantina']), async () => {
    const ST = fullST();
    const world = newWorld(ST);
    const dock = ST.world.dock(world);
    const a = ST.screens.cantina.bartender(world, dock);
    const b = ST.screens.cantina.bartender(world, dock);
    eq(a, b);
    assert.match(a.char, /^b-/);
    const other = dockWhere(ST, world, (d) => d.id !== dock.id);
    assert.match(ST.screens.cantina.bartender(world, other).char, /^b-/);
});

await gate('cantina-topics', ['screens-cantina'], async () => {
    const ST = pureST();
    eq(ST.screens.cantina.TOPICS.map((t) => t.id), ['greet', 'rumour']);
});

await gate('cantina-card', ['screens-cantina'], async () => {
    const ST = pureST();
    const view = { title: { key: 'startrader.t', params: {} }, brief: { key: 'startrader.b', params: {} }, objective: { key: 'startrader.o', params: {} },
        risk: 9, dest: { name: 'Vesh Prime' }, cargo: { id: 'ore', qty: 2 }, daysLeft: 3.5 };
    ST.missions = { describe: () => view };
    const world = { day: 100 };
    const m = { id: 'm1', reward: 4200, deadline: 110, giver: { char: 'o-human-1' } };
    let card = ST.screens.cantina.card(world, m);
    assert.equal(card.id, 'm1');
    assert.equal(card.reward, 4200);
    assert.equal(card.riskPips, 5);
    assert.equal(card.daysLeft, 3.5);
    assert.equal(card.portrait, 'o-human-1');
    assert.equal(card.view.title.key, 'startrader.t');
    view.risk = -2;
    view.daysLeft = undefined;
    card = ST.screens.cantina.card(world, m);
    assert.equal(card.riskPips, 0);
    assert.equal(card.daysLeft, 10);
    view.risk = 2.4;
    assert.equal(ST.screens.cantina.card(world, m).riskPips, 2);
    // the route line and the late warning
    let asked = null;
    let need = { jumps: 7, days: 12.34, ok: true };
    ST.missionsGen = { tripDays: (w, from, to) => { asked = [from, to]; return need; } };
    const there = { ...world, loc: { g: 1, s: 2 } };
    view.dest = { name: 'Vesh Prime', systemId: 'g1-s9' };
    view.daysLeft = 20;
    card = ST.screens.cantina.card(there, m);
    assert.deepStrictEqual(asked, ['g1-s2', 'g1-s9']);
    assert.deepStrictEqual({ ...card.trip }, { here: false, jumps: 7, days: 12.3, late: false });
    assert.equal(ST.screens.cantina.routeKey(card.trip), 'startrader.cantina.route');
    need = { jumps: 1, days: 4.3, ok: true };
    assert.equal(ST.screens.cantina.routeKey(ST.screens.cantina.card(there, m).trip), 'startrader.cantina.route_one', 'one jump has its own line');
    need = { jumps: 7, days: 12.34, ok: true };
    view.daysLeft = 10;
    assert.equal(ST.screens.cantina.card(there, m).trip.late, true);
    // round trip: the warning needs twice the one-way days
    ST.missionsGen.tripFactor = (type) => (type === 'recon' ? 2 : 1);
    view.daysLeft = 20;
    need = { jumps: 7, days: 12, ok: true };
    assert.equal(ST.screens.cantina.card(there, { ...m, type: 'recon' }).trip.late, true);
    assert.equal(ST.screens.cantina.card(there, { ...m, type: 'courier' }).trip.late, false);
    assert.equal(ST.screens.cantina.card(there, { ...m, type: 'recon', state: 'ready' }).trip.late, false, 'a ready return is one-way');
    view.dest = { name: 'Here', systemId: 'g1-s2' };
    assert.deepStrictEqual({ ...ST.screens.cantina.card(there, m).trip }, { here: true, jumps: 0, days: 0, late: false });
});

await gate('admin-marque', CORE.concat(['screens-admin']), async () => {
    const ST = fullST();
    const world = newWorld(ST);
    const dock = dockWhere(ST, world, (d, sys, gal) => gal.owner0[sys.s] >= 0);
    assert.ok(dock, 'an owned dock');
    const state = ST.world.diplo(world);
    const owner = ST.diplomacy.ownerKey(world.seed, state, world.loc.s);
    assert.ok(owner);
    const idx = Number(/-f(\d+)$/.exec(owner)[1]);
    state.wars = [];
    assert.equal(ST.screens.admin.model(world, dock).marque.length, 0);
    const foe = (idx + 1) % state.relations.length;
    state.wars = [{ a: idx, b: foe, since: 0, exhaustion: 0 }];
    const rows = ST.screens.admin.model(world, dock).marque;
    assert.equal(rows.length, 1);
    assert.equal(rows[0].vsKey, 'g' + world.loc.g + '-f' + foe);
});

await gate('admin-band', ['screens-shared'], async () => {
    const ST = pureST();
    const band = ST.screensG.repBand;
    assert.equal(band(-100), 'hated');
    assert.equal(band(-60), 'hated');
    assert.equal(band(-59), 'hostile');
    assert.equal(band(-20), 'hostile');
    assert.equal(band(-19), 'neutral');
    assert.equal(band(19), 'neutral');
    assert.equal(band(20), 'friendly');
    assert.equal(band(59), 'friendly');
    assert.equal(band(60), 'allied');
    assert.equal(band(100), 'allied');
});

await gate('admin-legal', CORE.concat(['screens-admin']), async () => {
    const ST = fullST();
    const world = newWorld(ST);
    const dock = dockWhere(ST, world, (d, sys, gal) => gal.owner0[sys.s] >= 0);
    const state = ST.world.diplo(world);
    const owner = ST.diplomacy.ownerKey(world.seed, state, world.loc.s);
    const keys = ST.factions.list(world.seed, world.loc.g).map((f) => f.key).filter((k) => k !== owner);
    world.player.legal = {
        [keys[0]]: { fine: 700, bounty: 0, crimes: 2, last: world.day },
        [owner]: { fine: 300, bounty: 0, crimes: 1, last: world.day }
    };
    const rows = ST.screens.admin.model(world, dock).legal;
    assert.equal(rows[0].faction.key, owner);
    assert.equal(rows[0].payable, true);
    assert.ok(rows.length >= 2);
    assert.ok(rows.slice(1).every((r) => r.payable === false));
    world.player.legal[owner].fine = 0;
    world.player.legal[owner].crimes = 0;
    const clean = ST.screens.admin.model(world, dock).legal;
    assert.equal(clean[0].faction.key, owner, 'the owner stays first');
    assert.equal(clean[0].payable, false);
});

await gate('comm-reveal', ['screens-comm'], async () => {
    const ST = pureST();
    const r = ST.screens.comm.revealCount;
    assert.equal(r(100, 0, 40), 0);
    assert.equal(r(100, 25, 40), 1);
    assert.equal(r(100, 1000, 40), 40);
    assert.equal(r(10, 1000, 40), 10);
    assert.equal(r(0, 500, 40), 0);
});

await gate('comm-keys', ['screens-comm'], async () => {
    const ST = pureST();
    const pick = ST.screens.comm.choiceForKey;
    const choices = [
        { id: 'a', enabled: true, cancel: false },
        { id: 'b', enabled: false, cancel: false },
        { id: 'c', enabled: true, cancel: true },
        { id: 'd', enabled: true, cancel: true }
    ];
    assert.equal(pick(choices, '1').id, 'a');
    assert.equal(pick(choices, '2'), null);
    assert.equal(pick(choices, '3').id, 'c');
    assert.equal(pick(choices, '5'), null);
    assert.equal(pick(choices, '7'), null);
    assert.equal(pick(choices, 'Escape').id, 'c');
    assert.equal(pick(choices, 'x'), null);
    assert.equal(pick([{ id: 'z', enabled: false, cancel: true }], 'Escape'), null);
});

await gate('end-model', CORE.concat(['screens-end']), async () => {
    const ST = fullST();
    const world = newWorld(ST);
    const sum = ST.world.summary(world);
    const over = ST.screens.endModel(world, 'gameover');
    const won = ST.screens.endModel(world, 'victory');
    assert.equal(over.kind, 'gameover');
    assert.equal(over.art, 'key-gameover');
    assert.equal(over.titleKey, 'startrader.end.gameover');
    assert.equal(won.art, 'key-victory');
    assert.equal(won.titleKey, 'startrader.end.victory');
    const fields = ['days', 'netWorth', 'profit', 'trades', 'jumps', 'systems', 'galaxies', 'kills', 'bounties', 'missions'];
    assert.equal(over.stats.length, 12);
    fields.forEach((f, i) => assert.equal(over.stats[i].key, 'startrader.end.stat_' + f, f));
    eq(over.stats.slice(0, 10).map((s) => s.fmt), ['date', 'credits', 'credits', 'num', 'num', 'num', 'num', 'num', 'num', 'num']);
    eq(over.stats.slice(10).map((s) => s.fmt), ['text', 'text']);
    assert.equal(over.stats[0].value, sum.days);
    assert.equal(over.stats[1].value, sum.netWorth);
    eq(ST.screens.gameover.model(world), over);
    eq(ST.screens.victory.model(world), won);
});

await check('kit-el-children', async () => {
    const sandbox = createSandbox();
    class OffscreenStub { constructor(w, h) { this.width = w; this.height = h; } }
    const make = (tag) => ({
        nodeType: 1, localName: tag, childNodes: [], dataset: {}, style: { setProperty() {} },
        setAttribute() {}, addEventListener() {}, getContext: () => ({ drawImage() {} }),
        appendChild(c) {
            if (!c || typeof c.nodeType !== 'number') throw new TypeError('parameter 1 is not of type Node');
            this.childNodes.push(c);
            return c;
        }
    });
    const warns = [];
    sandbox.console = { warn: (m) => warns.push(String(m)) };
    sandbox.document = { createElement: make, createTextNode: (d) => ({ nodeType: 3, data: d }) };
    sandbox.OffscreenCanvas = OffscreenStub;
    loadInto(sandbox, ['ui-kit-text', 'ui-kit']);
    const el = sandbox.StarTrader.kit.el;
    const node = el('section', null, [null, undefined, false, 'a', 7, new OffscreenStub(4, 3), { not: 'a node' }]);
    eq(node.childNodes.map((c) => (c.nodeType === 3 ? c.data : c.localName)), ['a', '7', 'canvas']);
    eq([node.childNodes[2].width, node.childNodes[2].height], [4, 3]);
    eq(warns.length, 1);
    assert.ok(warns[0].includes('section'));
});

await check('kit-el-style', async () => {
    const sandbox = createSandbox();
    const set = [];
    const warns = [];
    sandbox.console = { warn: (m) => warns.push(String(m)) };
    sandbox.document = {
        createElement: (tag) => ({ nodeType: 1, localName: tag, childNodes: [], dataset: {}, style: { setProperty: (k, v) => set.push([k, v]) }, setAttribute() {}, addEventListener() {}, appendChild() {} }),
        createTextNode: (d) => ({ nodeType: 3, data: d })
    };
    loadInto(sandbox, ['ui-kit-text', 'ui-kit']);
    const el = sandbox.StarTrader.kit.el;
    el('div', { style: {
        backgroundColor: 'rgba(1, 2, 3, .5)', 'font-size': '12px', '--stt-fill': '40%', width: 'calc(100% - (2 * 4px))',
        transform: 'translate(2px, 3px) scale(1.2)', color: 'var(--stt-cream)',
        backgroundImage: 'url(x.png)', margin: 'expression(alert(1))', padding: '4px \x5c34', borderImage: 'foo( 1 )'
    } });
    eq(set.map((p) => p[0]), ['background-color', 'font-size', '--stt-fill', 'width', 'transform', 'color']);
    eq(warns.length, 4);
});

await check('newgame-name-clean', async () => {
    const sandbox = createSandbox();
    loadInto(sandbox, ['core', 'rng', 'names', 'screens-title']);
    const validate = sandbox.StarTrader.screens.newgame.validate;
    const bad = [0, 7, 0x7f, 0x85, 0x200e, 0x200f, 0x202a, 0x202b, 0x202c, 0x202d, 0x202e, 0x2066, 0x2067, 0x2068, 0x2069].map((c) => String.fromCharCode(c)).join('');
    eq(validate({ name: 'A' + bad + 'B' + String.fromCharCode(0x202e) + 'Cd' }).name, 'ABCd');
    eq(validate({ name: 'Zoë' }).name, 'Zoë');
    eq(validate({ name: 'N'.repeat(40) }).name.length, 24);
});

await check('kit-grain-tile', async () => {
    // the film grain tile is drawn by the kit (the stylesheets carry no url()) and handed to the game root as a custom property
    const sandbox = createSandbox();
    const puts = [];
    sandbox.document = {
        createElement: () => ({
            width: 0, height: 0,
            getContext: () => ({ createImageData: (w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }), putImageData: (img) => puts.push(img) }),
            toDataURL: () => 'data:image/png;base64,AAAA'
        })
    };
    loadInto(sandbox, ['ui-kit-text', 'ui-kit']);
    const kit = sandbox.StarTrader.kit;
    eq(kit.grainTile(), 'data:image/png;base64,AAAA');
    eq(puts.length, 1);
    const d = puts[0].data;
    const grays = new Set();
    for (let i = 0; i < d.length; i += 4) {
        assert.ok(d[i] === d[i + 1] && d[i] === d[i + 2] && d[i + 3] === 255, 'monochrome and opaque');
        grays.add(d[i]);
    }
    assert.ok(grays.size > 60, 'irregular grain: ' + grays.size + ' grey levels');
    const set = [];
    const app = { style: { setProperty: (k, v) => set.push([k, v]) } };
    eq(kit.installGrain({ closest: (sel) => (sel === '.stt-app' ? app : null) }), true);
    eq(set, [['--stt-grain-tile', 'url("data:image/png;base64,AAAA")']]);
    eq(kit.installGrain(null), false);
    const bare = createSandbox();
    loadInto(bare, ['ui-kit-text', 'ui-kit']);
    eq(bare.StarTrader.kit.grainTile(), '');
    eq(bare.StarTrader.kit.installGrain({ closest: () => app }), false);
});

// =================================================================================================
// final review round: quotes, keys, observers, damaged slots, durations

// A small fake DOM (the same shape as the flow suite's) so that real screens can be built and driven without a browser.
function domSandbox(modules, dict) {
    const sandbox = createSandbox();
    const observers = { live: 0, made: 0 };
    class FEl {
        constructor(tag) {
            Object.assign(this, { tagName: String(tag).toUpperCase(), childNodes: [], parentNode: null, attrs: new Map(), dataset: {}, cls: new Set(), listeners: [], nodeType: 1, disabled: false, tabIndex: 0 });
            this.style = { values: {}, setProperty(k, v) { this.values[k] = v; } };
            this.scrollTop = 0;
            this.scrollLeft = 0;
        }
        get children() { return this.childNodes.filter((n) => n.nodeType === 1); }
        get firstChild() { return this.childNodes[0] || null; }
        get className() { return Array.from(this.cls).join(' '); }
        set className(v) { this.cls = new Set(String(v).split(/\s+/).filter(Boolean)); }
        get classList() {
            const s = this.cls;
            const toggle = (c, f) => { const on = f === undefined ? !s.has(c) : !!f; if (on) s.add(c); else s.delete(c); return on; };
            return { add: (...c) => c.forEach((x) => s.add(x)), remove: (...c) => c.forEach((x) => s.delete(x)), contains: (c) => s.has(c), toggle };
        }
        get hidden() { return this.attrs.has('hidden'); }
        set hidden(v) { if (v) this.attrs.set('hidden', ''); else this.attrs.delete('hidden'); }
        get textContent() { return this.childNodes.map((n) => (n.nodeType === 3 ? n.data : n.textContent)).join(''); }
        set textContent(v) { this.childNodes.forEach((n) => { n.parentNode = null; }); this.childNodes = String(v) === '' ? [] : [{ nodeType: 3, data: String(v), parentNode: this }]; }
        get title() { return this.attrs.get('title') || ''; }
        set title(v) { this.attrs.set('title', String(v)); }
        setAttribute(k, v) { if (k === 'class') this.className = v; else this.attrs.set(k, String(v)); }
        getAttribute(k) { return k === 'class' ? this.className : (this.attrs.has(k) ? this.attrs.get(k) : null); }
        removeAttribute(k) { this.attrs.delete(k); }
        appendChild(n) { if (n.parentNode && n.parentNode.removeChild) n.parentNode.removeChild(n); n.parentNode = this; this.childNodes.push(n); return n; }
        insertBefore(n, ref) { if (n.parentNode && n.parentNode.removeChild) n.parentNode.removeChild(n); n.parentNode = this; const i = ref ? this.childNodes.indexOf(ref) : -1; if (i < 0) this.childNodes.push(n); else this.childNodes.splice(i, 0, n); return n; }
        removeChild(n) { const i = this.childNodes.indexOf(n); if (i >= 0) this.childNodes.splice(i, 1); n.parentNode = null; return n; }
        replaceChildren(...nodes) {
            this.childNodes.slice().forEach((n) => this.removeChild(n));
            nodes.flat().forEach((n) => { if (n !== null && n !== undefined && n !== '') this.appendChild(typeof n === 'string' ? { nodeType: 3, data: n, parentNode: null } : n); });
        }
        remove() { if (this.parentNode) this.parentNode.removeChild(this); }
        contains(n) { for (let x = n; x; x = x.parentNode) if (x === this) return true; return false; }
        closest() { return null; }
        querySelectorAll(sel) {
            const out = [];
            const walk = (n) => n.children.forEach((c) => {
                if (sel[0] === '.' ? c.cls.has(sel.slice(1)) : c.tagName.toLowerCase() === sel) out.push(c);
                walk(c);
            });
            walk(this);
            return out;
        }
        querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
        addEventListener(type, fn, opts) {
            if (opts && opts.signal) {
                if (opts.signal.aborted) return;
                opts.signal.addEventListener('abort', () => this.removeEventListener(type, fn));
            }
            this.listeners.push({ type, fn });
        }
        removeEventListener(type, fn) { this.listeners = this.listeners.filter((l) => l.type !== type || l.fn !== fn); }
        click() { if (!this.disabled) this.listeners.filter((l) => l.type === 'click').forEach((l) => l.fn({ target: this, preventDefault() {} })); }
        focus() { sandbox.document.activeElement = this; }
        getBoundingClientRect() { return { left: 0, top: 0, width: 300, height: 200, right: 300, bottom: 200 }; }
        getContext() { return new Proxy({}, { get: (t, k) => (k in t ? t[k] : () => ({ width: 0 })), set: (t, k, v) => { t[k] = v; return true; } }); }
    }
    sandbox.AbortController = AbortController;
    sandbox.setTimeout = () => 0;
    sandbox.clearTimeout = () => {};
    sandbox.requestAnimationFrame = () => 0;
    sandbox.cancelAnimationFrame = () => {};
    sandbox.ResizeObserver = class {
        constructor() { this.on = false; observers.made += 1; }
        observe() { if (!this.on) { this.on = true; observers.live += 1; } }
        disconnect() { if (this.on) { this.on = false; observers.live -= 1; } }
    };
    const doc = {
        activeElement: null,
        createElement(tag) { const n = new FEl(tag); n.ownerDocument = doc; return n; },
        createTextNode(data) { return { nodeType: 3, data, parentNode: null }; }
    };
    sandbox.document = doc;
    loadInto(sandbox, modules, { need: ['core'] });
    const ST = sandbox.StarTrader;
    const text = ST.kit.makeText({ dict, world: () => null });
    const fmt = ST.kit.format.create('en', (k, p) => text.fill(k, p));
    return { sandbox, ST, doc, observers, text, fmt };
}

const KIT_MODULES = CORE.concat(['ui-kit-text', 'ui-kit-icons', 'ui-kit']);

function screenCtx(H, world, dock, extra) {
    const ST = H.ST;
    const log = { toasts: [], confirms: [] };
    const ac = new AbortController();
    const kitOpts = { t: H.text.t, fill: H.text.fill, text: H.text.text, fmt: H.fmt, signal: ac.signal, layers: { modal: H.doc.createElement('div'), toast: H.doc.createElement('div') }, reduced: () => true };
    const kit = ST.kit.create(kitOpts);
    if (ST.kitIcons && ST.kitIcons.attach) ST.kitIcons.attach(kit, kitOpts);
    const ctx = Object.assign({
        el: kit.el, kit: kit, t: H.text.t, fill: H.text.fill, text: H.text.text, fmt: H.fmt, world: () => world, dock: () => dock,
        sim: () => null, art: { url: () => null, onChange: () => () => {} }, portraits: null, shipArt: null, planetArt: null,
        sfx: { play() {} }, settings: {}, setSetting() {}, onRefresh: () => () => {}, signal: ac.signal, reduced: () => true, isActive: () => true,
        layers: {}, log, abort: () => ac.abort(),
        actions: { changed() {}, back() {}, isActive: () => true }
    }, extra || {});
    Object.assign(kit, { toast: (m) => log.toasts.push(m), confirm: () => { log.confirms.push(1); return Promise.resolve(true); } });
    return ctx;
}

// R1/R6: an install and a removal are quoted with the ammunition, and the quote is what the core charges and pays.
await gate('outfit-quote-ammo', CORE.concat(['screens-outfitter-model', 'screens-outfitter']), async () => {
    const ST = fullST();
    const O = ST.screens.outfitter;
    assert.equal(typeof O.quoteInstall, 'function', 'quoteInstall');
    assert.equal(typeof O.quoteRemove, 'function', 'quoteRemove');
    const world = newWorld(ST);
    const dock = dockWhere(ST, world, (d) => d.services.outfitter >= 1) || ST.world.dock(world);
    world.loc.dock = dock.id;
    world.player.ship = ST.ships.create('caravel', {});
    const stock = ST.player.outfitterStock(world, dock);
    let checked = 0;
    let withAmmo = 0;
    for (const row of stock) {
        const eq = ST.equipment.get(row.id);
        if (!eq || !eq.weapon || !(eq.weapon.ammo > 0) || !(row.available !== undefined ? row.available : row.ok)) continue;
        const idx = world.player.ship.fit[eq.slot].findIndex((x) => !x);
        if (idx < 0) continue;
        const before = world.player.credits;
        const q = O.quoteInstall(world, eq.slot, idx, row);
        if (q.ammoCost > 0) withAmmo += 1;
        assert.equal(q.total, Math.max(0, q.price + q.ammoCost - q.refund), row.id + ' total');
        const res = ST.player.buyItem(world, dock, eq.slot, idx, row.id);
        assert.ok(res.ok, row.id + ' bought: ' + res.reason);
        assert.equal(before - world.player.credits, q.total, row.id + ': the quote is what the core takes');
        // removing it pays the item and the unspent rounds, as quoted
        const rq = O.quoteRemove(world, eq.slot, idx);
        const mid = world.player.credits;
        const sold = ST.player.sellItem(world, dock, eq.slot, idx);
        assert.ok(sold.ok, row.id + ' sold');
        assert.equal(world.player.credits - mid, rq.refund, row.id + ': the removal quote is what the core pays');
        if (q.ammoCost > 0) assert.ok(rq.refund > Math.round(0.5 * eq.price), row.id + ' refund includes the rounds');
        checked += 1;
    }
    assert.ok(checked > 0 && withAmmo > 0, 'at least one ammunition weapon with a magazine was checked');
    // one price rule: the screen carries no price formula of its own. Its quotes are the core's answers, and where the core
    // cannot answer (here: the quote functions are taken away) the screen refuses instead of inventing a price.
    const slotNow = ST.equipment.get(stock.map((r) => r.id).find((id) => ST.equipment.get(id) && ST.equipment.get(id).weapon)).slot;
    const rowNow = stock.find((r) => ST.equipment.get(r.id).slot === slotNow);
    const idxNow = world.player.ship.fit[slotNow].findIndex((x) => !x);
    if (idxNow >= 0) {
        const core = ST.player.quoteItem(world, slotNow, idxNow, rowNow.id);
        const screen = O.quoteInstall(world, slotNow, idxNow, rowNow);
        assert.equal(screen.total, core.total, 'the screen quote is the core quote');
        assert.equal(screen.reason, core.reason, 'the screen shows the core reason');
    }
    const qi = ST.player.quoteItem;
    const qr = ST.player.quoteRemove;
    ST.player.quoteItem = undefined;
    ST.player.quoteRemove = undefined;
    try {
        const none = O.quoteInstall(world, slotNow, 0, rowNow);
        assert.equal(none.ok, false, 'no core quote: an install is refused, not priced by a copy of the formula');
        assert.equal(O.quoteRemove(world, slotNow, 0).ok, false, 'no core quote: a removal is refused');
        assert.equal(O.quoteRemove(world, slotNow, 0).refund, 0);
    } finally {
        ST.player.quoteItem = qi;
        ST.player.quoteRemove = qr;
    }
});

// R2/R3: Tab keeps its job at the outfitter and a modal dialog wraps it.
await gate('outfit-keys-tab', CORE.concat(['screens-outfitter-model', 'screens-outfitter']), async () => {
    const ST = pureST();
    const intent = ST.screens.outfitter.keyIntent;
    assert.equal(typeof intent, 'function');
    assert.equal(intent('Tab', false), null, 'Tab is not consumed');
    eq(intent(']', false), { type: 'slot', dir: 1 });
    eq(intent('[', true), { type: 'slot', dir: -1 });
    eq(intent('ArrowRight', true), { type: 'tab', dir: 1 });
    eq(intent('ArrowLeft', true), { type: 'tab', dir: -1 });
    assert.equal(intent('ArrowLeft', false), null, 'the sideways arrows belong to the tab row');
    eq(intent('ArrowDown', false), { type: 'item', dir: 1 });
});

await gate('comm-tab-trap', ['screens-comm'], async () => {
    const ST = pureST();
    const trap = ST.screens.comm.tabTarget;
    const list = ['first', 'middle', 'last'];
    assert.equal(trap(list, 'last', false, true), 'first', 'Tab at the last wraps to the first');
    assert.equal(trap(list, 'first', true, true), 'last', 'Shift+Tab at the first wraps to the last');
    assert.equal(trap(list, 'middle', false, true), null, 'in the middle the browser steps on');
    assert.equal(trap(list, 'middle', true, true), null);
    assert.equal(trap(list, null, false, false), 'first', 'focus outside the dialog is pulled back in');
    assert.equal(trap(list, null, true, false), 'last');
    assert.equal(trap([], 'x', false, true), null);
});

// R4: the observers of a rebuilt picture are released with it; their number does not grow with the number of builds.
await gate('screens-observers-bounded', CORE.concat(['screens-admin', 'screens-cantina']), async () => {
    const { dict } = loadKeys();
    const H = domSandbox(KIT_MODULES.concat(['screens-shared', 'screens-admin', 'screens-cantina']), dict);
    const ST = H.ST;
    const world = ST.world.create({ seed: SEED, name: 'Tester', scenario: 'trader' });
    world.player.credits = 100000;
    const dock = ST.galaxy.dockables(ST.galaxy.system(world.seed, world.loc.g, world.loc.s)).find((d) => d.services && d.services.cantina && d.services.admin)
        || ST.world.dock(world);
    world.loc.dock = dock.id;
    for (const name of ['admin', 'cantina']) {
        const ctx = screenCtx(H, world, dock);
        const screen = ST.screens[name].create(ctx);
        screen.show({});
        const once = H.observers.live;
        for (let i = 0; i < 25; i++) screen.refresh();
        assert.ok(H.observers.live <= once + 1, name + ': observers stay bounded (' + once + ' -> ' + H.observers.live + ')');
        screen.dispose();
        ctx.abort();
    }
});

// R1 at the screen: the install button names the price with the magazine and is not offered when that is out of reach.
await gate('outfit-install-button', CORE.concat(['screens-outfitter-model', 'screens-outfitter']), async () => {
    const { dict } = loadKeys();
    const H = domSandbox(KIT_MODULES.concat(['screens-shared', 'screens-outfitter-model', 'screens-outfitter']), dict);
    const ST = H.ST;
    const world = ST.world.create({ seed: SEED, name: 'Tester', scenario: 'trader' });
    const dock = dockWhere(ST, world, (d) => d.services.outfitter >= 1);
    assert.ok(dock, 'a dock with an outfitter');
    world.loc.dock = dock.id;
    world.player.ship = ST.ships.create('caravel', {});
    const row = ST.player.outfitterStock(world, dock).find((r) => {
        const e = ST.equipment.get(r.id);
        return e && e.weapon && e.weapon.ammo > 0 && e.slot === 'secondary' && (r.available !== undefined ? r.available : r.ok);
    });
    assert.ok(row, 'an ammunition launcher in stock');
    const q = ST.screens.outfitter.quoteInstall(world, 'secondary', 0, row);
    assert.ok(q.ammoCost > 0);
    const ctx = screenCtx(H, world, dock);
    const screen = ST.screens.outfitter.create(ctx);
    // enough for the item but not for the magazine
    world.player.credits = row.price + Math.floor(q.ammoCost / 2);
    screen.show({ slot: 'secondary', index: 0 });
    const btn = screen.root.querySelector('.stt-outfit-installbtn');
    const tab = screen.root.querySelectorAll('.stt-outfit-tab').find((n) => n.textContent === dict['startrader.outfit.cat_secondary']);
    assert.ok(btn && tab);
    // select the launcher in the list
    const item = screen.root.querySelectorAll('.stt-outfit-item').find((n) => n.textContent.includes(dict[ST.equipment.nameKey(row.id)]));
    assert.ok(item, 'the launcher is listed');
    item.click();
    assert.ok(btn.textContent.includes(H.fmt.credits(row.price + q.ammoCost)), 'the label names the price with the magazine: ' + btn.textContent);
    assert.ok(btn.classList.contains('stt-is-disabled') || btn.disabled, 'out of reach: not offered');
    world.player.credits = row.price + q.ammoCost + 10;
    screen.refresh();
    assert.ok(!btn.disabled && !btn.classList.contains('stt-is-disabled'), 'in reach: offered');
    screen.dispose();
    ctx.abort();
});

// H3: the settings say why 3D is missing and the 3D choice cannot be picked then.
await gate('settings-view3d-note', CORE.concat(['screens-title', 'screens-menus']), async () => {
    const { dict } = loadKeys();
    const H = domSandbox(KIT_MODULES.concat(['screens-shared', 'screens-title', 'screens-menus']), dict);
    const ST = H.ST;
    const world = ST.world.create({ seed: SEED, name: 'Tester', scenario: 'trader' });
    const run = (probe) => {
        ST.view3d = probe === undefined ? undefined : { probe: () => probe };
        const picked = [];
        const ctx = screenCtx(H, world, ST.world.dock(world), { settings: { view: '3d', quality: 'auto' }, setSetting: (k, v) => picked.push([k, v]) });
        const screen = ST.screens.settings.create(ctx);
        screen.show({});
        const note = screen.root.querySelector('.stt-set__viewnote');
        const segs = screen.root.querySelectorAll('.stt-seg').filter((n) => n.textContent === dict['startrader.settings.view.3d'] || n.textContent === dict['startrader.settings.view.2d']);
        const out = { note, text: note ? note.textContent : '', shown: !!note && !note.hidden, three: segs[0], two: segs[1], picked };
        out.dispose = () => { screen.dispose(); ctx.abort(); };
        return out;
    };
    let r = run({ webgl2: false, software: false, ok: false, reason: 'webgl2' });
    assert.ok(r.shown, 'webgl2: the note is shown');
    assert.equal(r.text, dict['startrader.view3d.unavailable.webgl2']);
    assert.ok(r.three.classList.contains('stt-is-disabled'), 'the 3D choice is dimmed');
    r.three.click();
    assert.equal(r.picked.filter((p) => p[0] === 'view' && p[1] === '3d').length, 0, 'the 3D choice cannot be picked');
    assert.equal(r.two.getAttribute('aria-checked'), 'true', 'the 2D view is shown as the one in use');
    r.dispose();
    r = run({ webgl2: true, software: true, ok: false, reason: 'software' });
    assert.equal(r.text, dict['startrader.view3d.unavailable.software']);
    r.dispose();
    r = run({ webgl2: true, software: false, ok: false, reason: 'unsupported' });
    assert.equal(r.text, dict['startrader.view3d.unavailable.webgl2'], 'every other reason names the missing WebGL 2');
    r.dispose();
    r = run({ webgl2: true, software: false, ok: true, reason: '' });
    assert.ok(!r.shown, 'a fine machine gets no note');
    assert.ok(!r.three.classList.contains('stt-is-disabled'));
    r.two.click();
    assert.equal(r.picked.filter((p) => p[0] === 'view' && p[1] === '2d').length, 1, 'the 2D choice is picked');
    r.dispose();
    r = run(undefined);
    assert.ok(!r.shown, 'no probe: no note');
    r.dispose();
});

// R5: docked, the digit keys belong to the hub's tabs; in flight the sections keep them.
await gate('status-digits-hub', CORE.concat(['screens-outfitter-model', 'screens-outfitter', 'screens-status']), async () => {
    const { dict } = loadKeys();
    const H = domSandbox(KIT_MODULES.concat(['screens-shared', 'screens-outfitter-model', 'screens-outfitter', 'screens-status']), dict);
    const ST = H.ST;
    const world = ST.world.create({ seed: SEED, name: 'Tester', scenario: 'trader' });
    const dock = ST.world.dock(world);
    const ctx = screenCtx(H, world, dock);
    const screen = ST.screens.status.create(ctx);
    const press = (k) => screen.key({ key: k, ctrlKey: false, metaKey: false, altKey: false, preventDefault() {} });
    screen.show({ from: 'hub', section: 'ship' });
    assert.equal(press('1'), false, 'docked: 1 is left to the hub tab');
    assert.equal(press('3'), false);
    assert.equal(press('ArrowRight'), true, 'docked: the arrows walk through the sections');
    screen.show({ from: 'flight', section: 'ship', sim: null });
    assert.equal(press('3'), true, 'in flight: the digits select sections');
    screen.dispose();
    ctx.abort();
});

// L7: a damaged slot is never the one Continue picks.
await check('title-continue-skips-broken', async () => {
    const sandbox = createSandbox();
    loadInto(sandbox, ['core', 'rng', 'names', 'screens-title']);
    const pick = sandbox.StarTrader.screensF1.continueSlot;
    const slots = [{ slot: 1, exists: true, broken: true, savedAt: 9000 }, { slot: 2, exists: true, name: 'Ok', savedAt: 100 }];
    assert.equal(pick(slots, 1).slot, 2, 'the last used slot is damaged: the readable one is picked');
    assert.equal(pick([slots[0]], 1), null, 'only a damaged slot: nothing to continue');
    assert.equal(pick(slots, undefined).slot, 2);
});

// G9: a count of days in a news or rumour text reads through the duration format.
await check('text-days-duration', async () => {
    const sandbox = createSandbox();
    loadInto(sandbox, ['ui-kit-text']);
    const kit = sandbox.StarTrader.kit;
    const text = kit.makeText({ dict: { 'k.news': 'Cheap for about {days}.', 'startrader.fmt.days': '{n} d' } });
    const fmt = kit.format.create('en', (k, p) => text.fill(k, p));
    const t2 = kit.makeText({ dict: { 'k.news': 'Cheap for about {days}.', 'startrader.fmt.days': '{n} d' }, fmt });
    eq(t2.text({ key: 'k.news', params: { days: 3 } }), 'Cheap for about 3 d.');
    eq(t2.text({ key: 'k.news', params: { days: 2.6 } }), 'Cheap for about 3 d.');
    eq(t2.text({ key: 'k.news', params: { days: { days: 4 } } }), 'Cheap for about 4 d.', 'a whole typed duration has no decimals');
    eq(t2.text({ key: 'k.news', params: { days: { days: 2.5 } } }), 'Cheap for about 2.5 d.');
});

// The new texts of this round exist.
await check('hub-round-keys', async () => {
    const { dict } = loadKeys();
    for (const key of ['startrader.slots.broken', 'startrader.slots.brokenHint', 'startrader.slots.overwriteBroken', 'startrader.outfit.remove_title',
        'startrader.outfit.remove_confirm', 'startrader.outfit.replace_ammo', 'startrader.outfit.install_ammo_note', 'startrader.outfit.ammo_less',
        'startrader.outfit.ammo_more', 'startrader.yard.swatch_name']) {
        assert.equal(typeof dict[key], 'string', key);
    }
    // every key the menus and the title use is in the dictionary
    for (const name of ['screens-menus', 'screens-title']) {
        for (const m of readRel(APP_DIR + '/' + name + '.js').matchAll(/'(startrader\.slots\.[A-Za-z0-9_]+)'/g)) assert.equal(typeof dict[m[1]], 'string', m[1]);
    }
});

// ---- J1/J3 (hub package): a press that began on a control ends on the same node, the build stamp is short ---------------------

// The title buttons are made once. A refresh (a save appears, the label of the save changes, a save goes away, the music chip)
// updates the nodes in place: the node a press began on is the node the click ends on and its handler runs.
await gate('title-keeps-its-buttons', CORE.concat(['screens-title', 'screens-menus']), async () => {
    const { dict } = loadKeys();
    const H = domSandbox(KIT_MODULES.concat(['screens-shared', 'screens-title', 'screens-menus']), dict);
    const ST = H.ST;
    const world = ST.world.create({ seed: SEED, name: 'Tester', scenario: 'trader' });
    const calls = [];
    let slots = [];
    let music = { state: 'playing' };
    const ctx = screenCtx(H, world, ST.world.dock(world), {
        settings: { lastSlot: 1 },
        actions: {
            slots: () => slots, music: () => music, goto: (id) => calls.push('goto:' + id), continueGame: () => calls.push('continue'),
            openOverlay: (id) => calls.push('overlay:' + id), back() {}, changed() {}, isActive: () => true
        }
    });
    const screen = ST.screens.title.create(ctx);
    screen.show({});
    const menu = () => screen.root.querySelector('.stt-title__menu');
    const kids = () => menu().children.slice();
    const first = kids();
    assert.equal(first.length, 4, 'no save: new career, load, settings, help');
    assert.equal(first[1].disabled, true, 'no save: load is off');
    // a refresh with nothing new: the same nodes, in the same order
    screen.refresh();
    assert.deepEqual(kids(), first, 'a refresh without a change keeps every node');
    // a save appears: one node is added in front, the others are untouched
    slots = [{ slot: 1, exists: true, name: 'Ada', day: 3, savedAt: 5 }];
    screen.refresh();
    const withSave = kids();
    assert.equal(withSave.length, 5, 'the save adds the continue button');
    assert.deepEqual(withSave.slice(1), first, 'the other nodes are the very same');
    assert.equal(first[1].disabled, false, 'load turns on in place');
    assert.ok(withSave[0].textContent.includes('Ada'), 'the continue label shows the save');
    // the label of the save changes: still the same node
    slots = [{ slot: 1, exists: true, name: 'Bea', day: 9, savedAt: 9 }];
    screen.refresh();
    assert.equal(kids()[0], withSave[0], 'the continue node stays');
    assert.ok(kids()[0].textContent.includes('Bea') && !kids()[0].textContent.includes('Ada'), 'its label follows the save');
    // a press began on a button, a refresh ran, the click ends on the same node and its handler runs
    const pressed = kids()[1];
    screen.refresh();
    music = { state: 'blocked' };
    screen.refresh();
    assert.equal(kids()[1], pressed, 'the pressed node is still in the document');
    assert.ok(menu().contains(pressed), 'it is still a child of the menu');
    pressed.click();
    assert.deepEqual(calls, ['goto:newgame'], 'the click handler of that node ran');
    // the save goes away: only that node leaves
    slots = [];
    screen.refresh();
    assert.deepEqual(kids(), first, 'back to the four nodes of the start');
    screen.dispose();
    ctx.abort();
});

// The settings, load, help and pause screens: a refresh keeps the controls a press may be on.
await gate('menus-keep-their-nodes', CORE.concat(['screens-title', 'screens-menus']), async () => {
    const { dict } = loadKeys();
    const H = domSandbox(KIT_MODULES.concat(['screens-shared', 'screens-title', 'screens-menus']), dict);
    const ST = H.ST;
    const world = ST.world.create({ seed: SEED, name: 'Tester', scenario: 'trader' });
    let slots = [{ slot: 1, exists: true, name: 'Ada', day: 3, savedAt: 5 }, { slot: 2, exists: false }];
    const calls = [];
    const ctx = screenCtx(H, world, ST.world.dock(world), {
        settings: { view: '2d', quality: 'auto', music: 0.5, sfx: 0.5 }, setSetting() {},
        actions: {
            slots: () => slots, music: () => ({ state: 'playing' }), loadSlot: (s) => { calls.push('load:' + s); return true; }, saveSlot: () => true,
            deleteSlot: () => Promise.resolve(true), canSave: () => true, canLoad: () => true, closeOverlay() {}, openOverlay() {}, quitToTitle() {},
            back() {}, changed() {}, isActive: () => true
        },
        onRefresh: () => () => {}
    });
    const nodesOf = (screen) => screen.root.querySelectorAll('button').concat(screen.root.querySelectorAll('input'), screen.root.querySelectorAll('select'));
    for (const name of ['settings', 'load', 'help', 'pause']) {
        const screen = ST.screens[name].create(ctx);
        screen.show({ mode: 'load' });
        const before = nodesOf(screen);
        assert.ok(before.length > 0, name + ' has controls');
        screen.refresh();
        screen.refresh();
        const after = nodesOf(screen);
        assert.equal(after.length, before.length, name + ': the same number of controls');
        before.forEach((n, i) => assert.equal(after[i], n, name + ': control ' + i + ' is the very same node after a refresh'));
        if (name === 'load') {
            const loadBtn = screen.root.querySelectorAll('button').find((b) => b.textContent.includes(dict['startrader.slots.load']));
            screen.refresh();
            loadBtn.click();
            assert.deepEqual(calls, ['load:1'], 'a press on the load button of a slot still reaches its handler after a refresh');
            const rowTwo = screen.root.querySelectorAll('article').find((a) => a.dataset && a.dataset.slot === '2');
            slots = [{ slot: 1, exists: true, name: 'Bea', day: 4, savedAt: 6 }, { slot: 2, exists: false }];
            screen.refresh();
            assert.ok(screen.root.textContent.includes('Bea'), 'a real change of the slots is shown');
            if (rowTwo) assert.ok(screen.root.contains(rowTwo), 'a slot that did not change keeps its row');
        }
        screen.dispose();
    }
    ctx.abort();
});

// The hub holds a refresh of its tab while a mouse button is down inside it, and runs it after the release.
await gate('hub-refresh-waits-for-release', CORE.concat(['screens-hub']), async () => {
    const { dict } = loadKeys();
    const H = domSandbox(KIT_MODULES.concat(['screens-shared', 'screens-hub']), dict);
    const ST = H.ST;
    const world = ST.world.create({ seed: SEED, name: 'Tester', scenario: 'trader' });
    const dock = ST.world.dock(world);
    const docHandlers = {};
    H.doc.addEventListener = (type, fn) => { (docHandlers[type] = docHandlers[type] || []).push(fn); };
    const later = [];
    H.sandbox.setTimeout = (fn) => { later.push(fn); return later.length; };
    let refreshed = 0;
    const tabs = {};
    const ctx = screenCtx(H, world, dock, {
        screen: (id) => tabs[id] || (tabs[id] = { root: H.doc.createElement('div'), show() {}, hide() {}, refresh() { refreshed += 1; }, key() { return false; } }),
        actions: { tab() {}, launch() {}, nextHop: () => null, changed() {}, isActive: () => true }
    });
    const hub = ST.screens.hub.create(ctx);
    hub.show({ tab: 'market' });
    const content = hub.root.querySelector('.stt-hub__content');
    hub.refresh();
    assert.equal(refreshed, 1, 'without a press a refresh reaches the tab at once');
    content.listeners.filter((l) => l.type === 'pointerdown').forEach((l) => l.fn({ button: 0 }));
    hub.refresh();
    hub.refresh();
    assert.equal(refreshed, 1, 'a refresh under a pressed button does not reach the tab');
    (docHandlers.pointerup || []).forEach((fn) => fn({}));
    assert.equal(refreshed, 1, 'the refresh waits for the click that follows the release');
    later.splice(0).forEach((fn) => fn());
    assert.equal(refreshed, 2, 'one refresh runs after the release');
    hub.dispose();
    ctx.abort();
});

// The faction block of the hub head names the war of the port's owner: one enemy by name, several as "+N", none in peace.
await gate('hub-war-badge', CORE.concat(['screens-hub']), async () => {
    const { dict } = loadKeys();
    const H = domSandbox(KIT_MODULES.concat(['screens-shared', 'screens-hub']), dict);
    const ST = H.ST;
    const world = ST.world.create({ seed: SEED, name: 'Tester', scenario: 'trader' });
    const dock = ST.world.dock(world);
    const st = ST.world.diplo(world);
    const ownerKey = ST.diplomacy.ownerKey(world.seed, st, world.loc.s);
    assert.ok(ownerKey, 'the start port has an owner');
    const me = Number(/-f(\d+)$/.exec(ownerKey)[1]);
    const g = world.loc.g;
    const nameOf = (i) => ST.factions.get(world.seed, 'g' + g + '-f' + i).name;
    const others = st.owners.filter((o, i, a) => o >= 0 && o !== me && a.indexOf(o) === i);
    assert.ok(others.length >= 2, 'two other factions exist');
    const badge = (setup) => {
        setup();
        const ctx = screenCtx(H, world, dock, {
            screen: () => ({ root: H.doc.createElement('div'), show() {}, hide() {}, refresh() {}, key() { return false; } }),
            actions: { tab() {}, launch() {}, nextHop: () => null, changed() {}, isActive: () => true }
        });
        const hub = ST.screens.hub.create(ctx);
        hub.show({ tab: 'market' });
        const node = hub.root.querySelector('.stt-hub__war');
        const out = node ? node.textContent : null;
        hub.dispose();
        ctx.abort();
        return out;
    };
    const war = (list) => { st.wars = list.map((o) => ({ a: me, b: o, since: st.epoch, exhaustion: 0 })); };
    assert.equal(badge(() => war([])), null, 'no badge in peace');
    assert.equal(badge(() => war([others[0]])), 'At war with ' + nameOf(others[0]));
    const two = badge(() => war([others[0], others[1]]));
    assert.ok(/^At war with .+ \+1$/.test(two), 'several wars show +N: ' + two);
});

// A refresh and a resize that keeps the layout leave the nodes of the tab row, the news ticker and the Launch button alone, so a
// press that began on one of them still ends on it (the tab row is built by show() and by a resize across the compact threshold only).
await gate('hub-controls-keep-their-nodes', CORE.concat(['screens-hub']), async () => {
    const { dict } = loadKeys();
    const H = domSandbox(KIT_MODULES.concat(['screens-shared', 'screens-hub']), dict);
    const ST = H.ST;
    const world = ST.world.create({ seed: SEED, name: 'Tester', scenario: 'trader' });
    const dock = ST.world.dock(world);
    const seen = { tab: [], launch: 0 };
    const tabs = {};
    const ctx = screenCtx(H, world, dock, {
        screen: (id) => tabs[id] || (tabs[id] = { root: H.doc.createElement('div'), show() {}, hide() {}, refresh() {}, key() { return false; } }),
        actions: { tab: (id) => seen.tab.push(id), launch: () => { seen.launch += 1; }, nextHop: () => null, changed() {}, isActive: () => true }
    });
    const hub = ST.screens.hub.create(ctx);
    hub.show({ tab: 'market' });
    const grab = () => ({
        tabs: hub.root.querySelector('.stt-hub__tabs').querySelectorAll('button'),
        ticker: hub.root.querySelector('.stt-hub__ticker'),
        launch: hub.root.querySelector('.stt-hub__launch')
    });
    const before = grab();
    assert.ok(before.tabs.length >= 5 && before.ticker && before.launch, 'tab buttons, ticker and Launch button are there');
    const same = (what) => {
        const now = grab();
        assert.equal(now.tabs.length, before.tabs.length, what + ': same number of tab buttons');
        now.tabs.forEach((b, i) => assert.ok(b === before.tabs[i], what + ': tab button ' + i + ' is the same node'));
        assert.ok(now.ticker === before.ticker, what + ': the ticker is the same node');
        assert.ok(now.launch === before.launch, what + ': the Launch button is the same node');
        [before.ticker, before.launch].concat(before.tabs).forEach((b) => assert.ok(hub.root.contains(b), what + ': the node is still in the hub'));
    };
    hub.refresh();
    hub.refresh();
    same('after two refreshes');
    world.player.credits += 777;
    world.news = [{ text: { key: 'startrader.hub.noNews', params: {} } }].concat(world.news || []);
    hub.refresh();
    same('after a refresh with new credits and news');
    hub.resize(1000, 600);
    same('after a resize inside the same width class');
    // the handlers of the very same nodes still run
    const first = before.tabs.slice(1).find((b) => !b.disabled);
    first.click();
    before.ticker.click();
    before.launch.click();
    assert.equal(seen.launch, 1, 'the Launch button still launches');
    assert.ok(seen.tab.length >= 2, 'the tab button and the ticker still switch tabs');
    hub.dispose();
    ctx.abort();
});

// Chrome warns about repeated getImageData on a canvas that is not read-back optimised: the helper has an option for such a canvas,
// the shipyard asks for it for the off-screen blueprint canvas only, and every drawn-only canvas keeps the plain context.
await gate('yard-readback-canvas-flag', CORE.concat(['screens-shared', 'screens-shipyard']), async () => {
    const { dict } = loadKeys();
    const H = domSandbox(KIT_MODULES.concat(['screens-shared', 'screens-shipyard']), dict);
    const ST = H.ST;
    const asked = [];
    const make = H.doc.createElement;
    H.doc.createElement = (tag) => {
        const n = make(tag);
        if (String(tag).toLowerCase() === 'canvas') {
            const plain = n.getContext;
            n.getContext = function (kind, opts) { asked.push({ cls: n.className, opts: opts || null }); return plain.call(n, kind, opts); };
        }
        return n;
    };
    const world = ST.world.create({ seed: SEED, name: 'Tester', scenario: 'trader' });
    const dock = ST.world.dock(world);
    const ctx = screenCtx(H, world, dock, {});
    ST.screensG.canvas(ctx, 10, 10, 'stt-probe-plain');
    ST.screensG.canvas(ctx, 10, 10, 'stt-probe-read', true);
    assert.equal(asked.find((a) => a.cls === 'stt-probe-plain').opts, null, 'a canvas that is only drawn keeps the plain context');
    assert.deepEqual(plain(asked.find((a) => a.cls === 'stt-probe-read').opts), { willReadFrequently: true }, 'a read-back canvas says so');
    asked.length = 0;
    const yard = ST.screens.shipyard.create(ctx);
    const flagged = asked.filter((a) => a.opts && a.opts.willReadFrequently === true).map((a) => a.cls);
    assert.deepEqual(flagged, ['stt-yard-off'], 'only the off-screen blueprint canvas is read back: ' + JSON.stringify(asked));
    assert.ok(asked.some((a) => a.cls === 'stt-yard-bpcanvas' && !a.opts), 'the visible blueprint canvas is only drawn');
    if (yard && yard.dispose) yard.dispose();
    ctx.abort();
});

// The title prints at most eight characters of a build hash; a short stamp stays as it is.
await gate('title-build-stamp', CORE.concat(['screens-title']), async () => {
    const { dict } = loadKeys();
    const H = domSandbox(KIT_MODULES.concat(['screens-shared', 'screens-title']), dict);
    const ST = H.ST;
    const stamp = ST.screensF1.buildStamp;
    const hash = '0123456789abcdef'.repeat(4);
    assert.equal(stamp(hash), '01234567', 'a 64 character hash is cut to eight');
    assert.equal(stamp('1.4.2'), '1.4.2', 'a version number stays');
    assert.equal(stamp('abcdefgh'), 'abcdefgh', 'exactly eight stay');
    assert.equal(stamp(null), '');
    assert.equal(stamp(undefined), '');
    H.sandbox.BUILD_VERSION = hash;
    const world = ST.world.create({ seed: SEED, name: 'Tester', scenario: 'trader' });
    const ctx = screenCtx(H, world, ST.world.dock(world), { actions: { slots: () => [], music: () => null, goto() {}, openOverlay() {}, back() {}, changed() {}, isActive: () => true } });
    const screen = ST.screens.title.create(ctx);
    const line = screen.root.querySelector('.stt-title__version').textContent;
    assert.ok(line.includes('01234567'), 'the line shows the short stamp: ' + line);
    assert.ok(!line.includes('012345678'), 'and no more than eight characters of the hash: ' + line);
    screen.dispose();
    ctx.abort();
});

// J3: the layout follows the size of the game's own area (classes the hub and the flow set from it), never the height of the browser
// viewport, and no screen holds a fixed minimum height that a low window cannot give.
await check('css-follows-game-area', async () => {
    const files = ['ui/css/desktop-app-startrader.css', 'ui/css/desktop-app-startrader-hub.css', 'ui/css/desktop-app-startrader-screens.css',
        'ui/css/desktop-app-startrader-map.css', 'ui/css/desktop-app-startrader-talk.css'];
    for (const f of files) {
        const css = stripComments(readRel(f));
        assert.ok(!/@media[^{]*\b(?:max|min)-height\b/.test(css), f + ': no media query on the height of the browser viewport');
        assert.ok(!/\b\d+(?:\.\d+)?vh\b/.test(css.replace(/clamp\([^)]*\)/g, '')), f + ': no viewport-height lengths outside clamp()');
    }
    const hub = stripComments(readRel('ui/css/desktop-app-startrader-hub.css'));
    assert.ok(!/\.stt-hub__content\s*>\s*\.stt-market\s*\{[^}]*min-height:\s*[1-9]\d*px/.test(hub), 'the market has no fixed minimum height');
    assert.ok(/\.stt-hub\.stt-is-low\b/.test(hub) && /\.stt-hub\.stt-is-mid\b/.test(hub), 'the hub tiers exist');
    const js = readRel(APP_DIR + '/screens-hub.js');
    assert.ok(/stt-is-low/.test(js) && /stt-is-mid/.test(js) && /stt-is-tight/.test(js), 'the hub sets its tier classes from its own size');
});

// ---- first hour: steps, hub hint, price memory, locked controls, charter conditions, closed tabs, load confirm, damaged save ----

const toastText = (dict, m) => (typeof m === 'string' ? m : (m && m.key ? dict[m.key] : ''));
const btnByLabel = (root, label) => root.querySelectorAll('.stt-btn').find((b) => b.textContent.startsWith(label));

// H1: the four first steps are derived from the world.
await check('first-steps-derive', async () => {
    const ST = fullST();
    const world = newWorld(ST);
    const done = () => ST.player.firstSteps(world).map((s) => s.done);
    eq(ST.player.firstSteps(world).map((s) => s.id), ['buy', 'plan', 'land', 'sell']);
    eq(done(), [false, false, false, false], 'a fresh career has done nothing');
    world.player.cargo.grain = { qty: 2, cost: 20, hot: 0 };
    eq(done(), [true, false, false, false], 'cargo in the hold counts as the first purchase');
    delete world.player.cargo.grain;
    world.player.stats.trades = 1;
    assert.equal(done()[0], true, 'a trade counts');
    world.course = { g: world.loc.g, path: [world.loc.s, world.loc.s + 1], toG: null, day: world.day };
    assert.equal(done()[1], true, 'a planned course counts');
    world.course = null;
    world.player.stats.jumps = 1;
    assert.equal(done()[1], true, 'a jump counts');
    world.player.stats.profit = 5;
    assert.equal(done()[3], true, 'a profit counts');
    world.player.stats.profit = -5;
    assert.equal(done()[3], false, 'a loss does not');
    // landing elsewhere is remembered in a flag
    const start = world.loc.dock;
    const other = dockWhere(ST, world, (d) => d.id !== start);
    assert.ok(other, 'another dock exists');
    world.loc = { g: world.loc.g, s: ST.galaxy.parseId(other.id).s, dock: null, pos: null };
    assert.equal(done()[2], false, 'in flight nothing is landed yet');
    const res = ST.world.land(world, null, other.id);
    assert.ok(res.ok, 'landed: ' + res.reason);
    assert.equal(world.flags.landedElsewhere, 1);
    world.loc.dock = start;
    assert.equal(done()[2], true, 'the flag remembers the landing elsewhere');
});

// H4: charterChecks is what buyCharter decides on.
await check('charter-checks-match-buy', async () => {
    const ST = fullST();
    const docks = [];
    const world0 = newWorld(ST);
    for (const sys of ST.galaxy.galaxy(world0.seed, world0.loc.g).systems.slice(0, 40)) {
        for (const d of ST.galaxy.dockables(sys)) if (d.services && d.services.admin) docks.push([sys, d]);
    }
    assert.ok(docks.length > 3, 'admin offices exist');
    let sawOk = 0;
    let sawFail = 0;
    for (const [sys, d] of docks.slice(0, 14)) {
        for (const state of ['rich', 'poor', 'debt']) {
            const world = ST.util.deepCopy(newWorld(ST));
            world.loc = { g: world.loc.g, s: sys.s, dock: d.id, pos: null };
            world.player.credits = state === 'poor' ? 10 : ST.player.K.CHARTER + 1000;
            if (state === 'debt') world.player.debt = 500;
            const checks = ST.player.charterChecks(world, d);
            eq(checks.map((c) => c.key), ['tech', 'rep', 'legal', 'debt', 'no_credits']);
            const unmet = checks.find((c) => !c.ok);
            const res = ST.player.buyCharter(world, d);
            if (unmet) {
                sawFail += 1;
                assert.equal(res.ok, false);
                assert.equal(res.reason, unmet.key, 'the first open condition is the refusal');
            } else {
                sawOk += 1;
                assert.equal(res.ok, true);
            }
        }
    }
    assert.ok(sawFail > 0 && sawOk > 0, 'both outcomes were checked (' + sawOk + '/' + sawFail + ')');
});

// H1 (hub footer), H5 (closed tabs): the hint slot, the toast of a closed tab.
await gate('hub-hint-and-closed-tabs', CORE.concat(['screens-hub']), async () => {
    const { dict } = loadKeys();
    const H = domSandbox(KIT_MODULES.concat(['screens-shared', 'screens-hub']), dict);
    const ST = H.ST;
    const world = ST.world.create({ seed: SEED, name: 'Tester', scenario: 'trader' });
    const dock = Object.assign({}, ST.world.dock(world), { services: { shipyard: 0, cantina: false, admin: false } });
    const seen = [];
    let hop = null;
    let courseOnly = false;
    const tabs = {};
    const ctx = screenCtx(H, world, dock, {
        screen: (id) => tabs[id] || (tabs[id] = { root: H.doc.createElement('div'), show() {}, hide() {}, refresh() {}, key() { return false; } }),
        actions: { tab: (id) => seen.push(id), launch() {}, nextHop: () => hop, course: () => (hop || courseOnly ? {} : null), changed() {}, isActive: () => true }
    });
    const hub = ST.screens.hub.create(ctx);
    hub.show({ tab: 'market' });
    const hint = () => hub.root.querySelector('.stt-hub__hint');
    const hopEl = () => hub.root.querySelector('.stt-hub__hop');
    assert.equal(hint().hidden, false);
    assert.equal(hint().textContent, 'Next: ' + dict['startrader.hub.step.buy']);
    hint().click();
    eq(seen, ['market']);
    // the first step done: the next one is shown and opens its own tab
    world.player.stats.trades = 1;
    hub.refresh();
    assert.equal(hint().textContent, 'Next: ' + dict['startrader.hub.step.plan']);
    hint().click();
    assert.equal(seen[1], 'map');
    // a planned course keeps the slot
    hop = { kind: 'hop', s: world.loc.s };
    hub.refresh();
    assert.equal(hint().hidden, true, 'a course hides the hint');
    assert.equal(hopEl().hidden, false, 'and shows its hop');
    hop = null;
    courseOnly = true;
    hub.refresh();
    assert.equal(hint().hidden, true, 'a course that ends here still blocks the step text');
    courseOnly = false;
    // tips hidden: no hint at all (H1)
    world.flags.tipsOff = true;
    hub.refresh();
    assert.equal(hint().textContent, '');
    assert.equal(hint().hidden, true);
    // every step done and no course: the same pointer
    delete world.flags.tipsOff;
    world.player.stats.jumps = 1;
    world.flags.landedElsewhere = 1;
    world.player.stats.profit = 10;
    hub.refresh();
    assert.equal(hint().textContent, dict['startrader.hub.noCourse']);
    hint().click();
    assert.equal(seen[2], 'map');
    // closed tabs: key and click say why
    const toasts = ctx.log.toasts;
    toasts.length = 0;
    assert.equal(hub.key({ key: '2' }), true);
    assert.equal(toastText(dict, toasts[0]), 'No shipyard at this port');
    hub.key({ key: '4' });
    assert.equal(toastText(dict, toasts[1]), dict['startrader.hub.noTab.cantina']);
    hub.key({ key: '5' });
    assert.equal(toastText(dict, toasts[2]), dict['startrader.hub.noTab.admin']);
    const tabBtns = hub.root.querySelector('.stt-hub__tabs').querySelectorAll('.stt-tab');
    tabBtns[1].click();
    assert.equal(toasts.length, 4, 'a click on a closed tab explains too');
    assert.equal(toastText(dict, toasts[3]), 'No shipyard at this port');
    assert.equal(ST.screens.hub.closedKey('shipyard'), 'startrader.hub.noTab.shipyard');
    assert.ok(!seen.includes('shipyard'), 'a closed tab is never opened');
    hub.dispose();
    ctx.abort();
});

function openDealHub(H, world) {
    const ST = H.ST;
    const dock = ST.world.dock(world);
    H.sandbox.performance = { now: () => 1 };
    const ctx = screenCtx(H, world, dock);
    ctx.actions.nextHop = () => ST.course.nextHop(world);
    ctx.actions.course = () => world.course;
    const strip = ST.screens.marketDeals.create(ctx, { world: ctx.world, dock: ctx.dock, done() {} });
    ctx.screen = () => ({ root: strip.root, show: strip.refresh, refresh: strip.refresh, hide() {} });
    const hub = ST.screens.hub.create(ctx);
    hub.show({ tab: 'market' });
    return { ctx, strip, hub };
}

await gate('market-coach-only-recommends-an-available-freight-plan', CORE.concat(['screens-market-deals', 'screens-guide', 'screens-hub']), async () => {
    const { dict } = loadKeys();
    const H = domSandbox(KIT_MODULES.concat(['screens-shared', 'screens-market-deals', 'screens-guide', 'screens-hub']), dict);
    const ST = H.ST;
    const world = ST.world.create({ seed: 'starter22', name: 'Tester', scenario: 'trader' });
    const dock = ST.world.dock(world);
    const { ctx, strip, hub } = openDealHub(H, world);
    const welcome = hub.root.querySelector('.stt-guide-card--welcome');
    assert.ok(welcome.querySelector('.stt-btn--secondary'), 'the welcome card sees the first market');
    hub.key({ key: 'Enter' });
    const coach = hub.root.querySelector('.stt-guide-coach');
    world.player.credits = 125;
    assert.ok(ST.deals.best(world, dock).rows.length && !ST.deals.plans(world, dock).length);
    strip.refresh();
    hub.frame(1);
    assert.ok(coach.textContent.includes(dict['startrader.guide.sub.buy_deal']));
    world.player.credits = 2000;
    strip.refresh();
    hub.frame(1);
    assert.ok(coach.textContent.includes(dict['startrader.guide.plan_buy']));
    hub.dispose();
    ctx.abort();
});

await gate('market-empty-budget-discards-the-previous-quote', CORE.concat(['screens-market-deals']), async () => {
    const { dict } = loadKeys();
    const H = domSandbox(KIT_MODULES.concat(['screens-market-deals', 'screens-hub']), dict);
    H.sandbox.performance = { now: () => 1 };
    const world = H.ST.world.create({ seed: 'trade', name: 'Tester', scenario: 'trader' });
    const ctx = screenCtx(H, world, H.ST.world.dock(world));
    world.player.credits = 180;
    let panel, close;
    ctx.kit.modal = (o) => new Promise((resolve) => { panel = o.body; close = resolve; });
    const strip = H.ST.screens.marketDeals.create(ctx, { world: ctx.world, dock: ctx.dock, done() {} });
    strip.root.querySelector('.stt-deals__title').click();
    const buttons = panel.querySelector('.stt-freight__budget').querySelectorAll('button');
    assert.ok(panel.querySelector('.stt-freight__port'));
    buttons[0].click();
    assert.equal(buttons[0].getAttribute('aria-pressed'), 'true');
    assert.ok(panel.textContent.includes(dict['startrader.deals.low_budget']));
    assert.ok(!panel.querySelector('.stt-freight__port'));
    buttons[2].click();
    assert.ok(panel.querySelector('.stt-freight__port'), 'raising the budget restores a fresh offer');
    buttons[1].click();
    close(true);
    await new Promise(setImmediate);
    assert.equal(world.player.credits, 180, 'even a late submit cannot spend the old budget');
    assert.equal(Object.keys(world.player.cargo).length, 0);
    ctx.abort();
});

await gate('market-launch-targets-the-displayed-buyer', CORE.concat(['screens-market-deals', 'screens-hub']), async () => {
    const H = domSandbox(KIT_MODULES.concat(['screens-shared', 'screens-market-deals', 'screens-hub']), loadKeys().dict);
    const ST = H.ST;
    const world = ST.world.create({ seed: 'trade', name: 'Tester', scenario: 'trader' });
    const dock = ST.world.dock(world);
    const plan = ST.deals.plans(world, dock)[0];
    assert.ok(ST.deals.execute(world, dock, plan).ok);
    const other = ST.galaxy.dockables(ST.world.system(world)).find((p) => p.id !== dock.id && p.id !== plan.dockId);
    assert.ok(ST.course.plot(world, other.id));
    const buyer = ST.deals.best(world, dock).rows[0];
    assert.notEqual(buyer.dockId, other.id);
    world.player.ship.hp = 5;
    const { ctx, strip, hub } = openDealHub(H, world);
    let launched, approval = false;
    ctx.actions.launch = () => { launched = world.course.target; };
    ctx.kit.confirm = async () => approval;
    const button = strip.root.querySelector('.stt-deal');
    button.click();
    await new Promise(setImmediate);
    assert.ok(!launched && world.course.target === other.id, 'cancelling the damaged hull warning keeps the previous route');
    approval = true;
    button.click();
    await new Promise(setImmediate);
    assert.equal(launched, buyer.dockId);
    hub.dispose();
    ctx.abort();
});

// H2/H3: price memory without a Trade Computer, the margin hint and the cheapest-seen line, locked controls that explain themselves.
await gate('market-memory-and-locked-controls', CORE.concat(['screens-market']), async () => {
    const { dict } = loadKeys();
    const H = domSandbox(KIT_MODULES.concat(['screens-shared', 'screens-market-deals', 'screens-market']), dict);
    const ST = H.ST;
    const world = ST.world.create({ seed: SEED, name: 'Tester', scenario: 'trader' });
    world.player.credits = 100000;
    const here = ST.world.dock(world);
    assert.equal((ST.ships.stats(world.player.ship) || {}).trade || 0, 0, 'no Trade Computer');
    const ctx = screenCtx(H, world, here, { actions: { commit() {}, changed() {}, isActive: () => true } });
    const toasts = ctx.log.toasts;
    const m = ST.screens.market.create(ctx);
    m.show({});
    const rows = ST.screens.market.rowsFor(world, here, 'front', 'all').filter((r) => r.legality && r.legality.canBuy && r.stock >= 1);
    assert.ok(rows.length > 2, 'goods are on sale');
    const r0 = rows[0];
    // another port, remembered earlier: pays well for the first good and sells the second one cheaply
    const other = dockWhere(ST, newWorld(ST), (d) => d.id !== here.id);
    const known = world.known[world.loc.g];
    known.prices[other.id] = { day: world.day - 3, buy: { [rows[1].id]: Math.max(1, rows[1].buy - 3) }, sell: { [r0.id]: r0.buy * 2 } };
    m.refresh();
    const card = (id) => m.root.querySelector('.stt-grid').querySelectorAll('.stt-good').find((n) => n.dataset.id === id);
    const hintOf = (id) => card(id).querySelector('.stt-good__hint');
    assert.ok(hintOf(r0.id).textContent.includes(String(r0.buy)), 'the margin hint shows the profit per unit: ' + hintOf(r0.id).textContent);
    assert.ok(hintOf(r0.id).textContent.includes(String.fromCodePoint(0x25c6)));
    assert.equal(hintOf(r0.id).dataset.tone, 'good');
    assert.ok(hintOf(r0.id).title.length > 0, 'the tooltip names the port');
    assert.equal(card(r0.id).querySelector('.stt-good__best').hidden, false, 'the marker agrees with the hint');
    assert.equal(hintOf(rows[2].id).textContent, '', 'no hint without a better price');
    // the trade bar: best sell and cheapest seen
    card(rows[1].id).click();
    const cheap = m.root.querySelector('.stt-market__cheap');
    assert.equal(cheap.hidden, false);
    assert.ok(cheap.textContent.startsWith('Cheapest seen'), cheap.textContent);
    card(r0.id).click();
    assert.ok(m.root.querySelector('.stt-market__best').textContent.startsWith('Best sell'), 'best sell line without a Trade Computer');
    // a locked Buy: looks locked, stays clickable, says why (no credits)
    world.player.credits = 0;
    m.refresh();
    const buy = btnByLabel(m.root, dict['startrader.ui.buy']);
    assert.ok(buy.classList.contains('stt-is-disabled'));
    assert.equal(buy.getAttribute('aria-disabled'), 'true');
    assert.equal(buy.disabled, false, 'not natively disabled');
    const why = m.root.querySelector('.stt-market__why');
    assert.equal(why.hidden, false);
    assert.equal(why.textContent, dict['startrader.reason.no_credits']);
    toasts.length = 0;
    buy.click();
    assert.equal(toasts.length, 1);
    assert.equal(toastText(dict, toasts[0]), dict['startrader.reason.no_credits'], 'the click says what the key B would');
    toasts.length = 0;
    m.key({ key: 'b' });
    assert.equal(toastText(dict, toasts[0]), dict['startrader.reason.no_credits'], 'the key says the same');
    toasts.length = 0;
    btnByLabel(m.root, dict['startrader.ui.max']).click();
    assert.equal(toastText(dict, toasts[0]), dict['startrader.reason.no_credits'], 'Max explains');
    toasts.length = 0;
    btnByLabel(m.root, dict['startrader.ui.all']).click();
    assert.equal(toasts.length, 1, 'All explains');
    // haggle once, then it is locked with its own text
    world.player.credits = 100000;
    m.refresh();
    const haggle = btnByLabel(m.root, dict['startrader.market.haggle']);
    const oddsEl = m.root.querySelector('.stt-market__odds');
    assert.ok(oddsEl && oddsEl.hidden === false, 'odds label shown before haggling');
    assert.ok(/^Odds: (good|fair|poor|risky)$/.test(oddsEl.textContent), 'odds label text: ' + oddsEl.textContent);
    haggle.click();
    toasts.length = 0;
    m.refresh();
    assert.ok(haggle.classList.contains('stt-is-disabled'), 'haggle is locked after use');
    assert.equal(oddsEl.hidden, true, 'odds label hidden once the good was haggled');
    haggle.click();
    assert.equal(toastText(dict, toasts[0]), 'You can haggle over each good once per visit.');
    // the tank
    const stats = ST.ships.stats(world.player.ship);
    world.player.ship.fuel = stats.fuel;
    m.refresh();
    const fuel = btnByLabel(m.root, dict['startrader.market.fillUp']);
    assert.ok(fuel.classList.contains('stt-is-disabled'));
    toasts.length = 0;
    fuel.click();
    assert.equal(toastText(dict, toasts[0]), 'The tank is full.');
    m.dispose();
    ctx.abort();
});

// H1/H4: the status goals card and the charter card of the admin office.
await gate('status-goals-and-charter-card', CORE.concat(['screens-shipyard', 'screens-outfitter-model', 'screens-outfitter', 'screens-status', 'screens-admin']), async () => {
    const { dict } = loadKeys();
    const H = domSandbox(KIT_MODULES.concat(['screens-shared', 'screens-shipyard', 'screens-outfitter-model', 'screens-outfitter', 'screens-status', 'screens-admin']), dict);
    const ST = H.ST;
    const world = ST.world.create({ seed: SEED, name: 'Tester', scenario: 'trader' });
    const dock = ST.world.dock(world);
    const commits = [];
    const ctx = screenCtx(H, world, dock, { actions: { commit: (r) => commits.push(r), changed() {}, back() {}, isActive: () => true } });
    const status = ST.screens.status.create(ctx);
    status.show({ from: 'hub', section: 'ship' });
    const steps = () => status.root.querySelectorAll('li').filter((n) => n.attrs.has('data-step'));
    assert.equal(steps().length, 4);
    assert.ok(steps().every((n) => !n.classList.contains('stt-done')), 'fresh: all open');
    assert.equal(status.root.querySelectorAll('li').filter((n) => n.attrs.has('data-cond')).length, 5, 'five charter conditions');
    assert.ok(status.root.textContent.includes('Trade Dynasty charter'), 'the long goal is named');
    world.player.stats.trades = 2;
    status.refresh();
    assert.ok(steps()[0].classList.contains('stt-done'), 'a trade ticks the first step');
    const tip = status.root.querySelector('.stt-status-tipbtn');
    tip.click();
    assert.equal(world.flags.tipsOff, true, 'the switch hides the tips');
    eq(commits, ['tips']);
    status.dispose();
    // the charter card shows the conditions and a locked Buy explains the first open one
    const adminDock = ST.galaxy.dockables(ST.galaxy.system(world.seed, world.loc.g, world.loc.s)).find((d) => d.services && d.services.admin);
    if (adminDock) {
        world.loc.dock = adminDock.id;
        world.player.credits = 10;
        const actx = screenCtx(H, world, adminDock, { actions: { commit() {}, changed() {}, back() {}, victory() {}, isActive: () => true } });
        const admin = ST.screens.admin.create(actx);
        admin.show({});
        const conds = admin.root.querySelectorAll('li').filter((n) => n.attrs.has('data-cond'));
        assert.equal(conds.length, 5);
        const card = admin.root.querySelector('.stt-adm--charter');
        const buy = btnByLabel(card, dict['startrader.admin.buy']);
        assert.ok(buy.classList.contains('stt-is-disabled'));
        assert.equal(buy.disabled, false);
        const unmet = ST.player.charterChecks(world, adminDock).find((c) => !c.ok);
        actx.log.toasts.length = 0;
        buy.click();
        assert.equal(toastText(dict, actx.log.toasts[0]), dict['startrader.reason.' + unmet.key], 'the first open condition is named');
        admin.dispose();
        actx.abort();
    }
    ctx.abort();
});

// H6: the pause menu's load asks first when the hub has unsaved changes (the flow's own check, read from its source).
await check('flow-load-asks-when-dirty', async () => {
    const src = readRel(APP_DIR + '/flow.js');
    assert.ok(/S\.state === 'hub' && S\.dirty/.test(src), 'loadSlot asks in the hub when S.dirty');
    assert.ok(/startrader\.flow\.loadDirty/.test(src));
    const { dict } = loadKeys();
    assert.equal(dict['startrader.flow.loadDirty'], 'Load this save? Trades since your last landing will be lost.');
});

// H7: a damaged newest save is named on the title screen.
await gate('title-broken-save-note', CORE.concat(['screens-title']), async () => {
    const { dict } = loadKeys();
    const H = domSandbox(KIT_MODULES.concat(['screens-shared', 'screens-title']), dict);
    const ST = H.ST;
    const world = ST.world.create({ seed: SEED, name: 'Tester', scenario: 'trader' });
    let slots = [{ slot: 1, exists: true, broken: true, savedAt: 900 }];
    const ctx = screenCtx(H, world, ST.world.dock(world), {
        settings: { lastSlot: 1 }, actions: { slots: () => slots, music: () => null, goto() {}, continueGame() {}, openOverlay() {}, back() {}, changed() {}, isActive: () => true }
    });
    const screen = ST.screens.title.create(ctx);
    screen.show({});
    const note = () => screen.root.querySelector('.stt-title__note');
    assert.equal(note().hidden, false, 'only a damaged save: the note is shown');
    assert.equal(note().textContent, 'Your last save could not be read. Open Load to see it.');
    slots = [{ slot: 1, exists: true, name: 'Ok', savedAt: 100 }];
    screen.refresh();
    assert.equal(note().hidden, true, 'a readable save: no note');
    slots = [{ slot: 1, exists: true, broken: true, savedAt: 900 }, { slot: 2, exists: true, name: 'Ok', savedAt: 100 }];
    screen.refresh();
    assert.equal(note().hidden, false, 'a newer damaged save is named even when an older one continues');
    slots = [];
    screen.refresh();
    assert.equal(note().hidden, true, 'no saves: no note');
    screen.dispose();
    ctx.abort();
});

// ---- feedback round: hub, market, Ship tab, pause menu, new game ---------------------------------------------

const btnExact = (root, label) => root.querySelectorAll('.stt-btn').find((b) => b.querySelector('.stt-btn__label').textContent === label);

// F1/F7/F5: first-step tab, header labels, hull bar, launch confirm below half hull, bounty claims hint.
await gate('hub-feedback-round', CORE.concat(['screens-hub']), async () => {
    const { dict } = loadKeys();
    assert.ok(dict['startrader.status.goals_tip_land'].startsWith('In port L launches.'), 'the land tip');
    const H = domSandbox(KIT_MODULES.concat(['screens-shared', 'screens-hub']), dict);
    const ST = H.ST;
    const world = ST.world.create({ seed: SEED, name: 'Tester', scenario: 'trader' });
    const dock = Object.assign({}, ST.world.dock(world), { services: { shipyard: 0, cantina: false, admin: true } });
    const seen = [];
    const launches = [];
    const tabs = {};
    const ctx = screenCtx(H, world, dock, {
        screen: (id) => tabs[id] || (tabs[id] = { root: H.doc.createElement('div'), show() {}, hide() {}, refresh() {}, key() { return false; } }),
        actions: { tab: (id) => seen.push(id), launch: () => launches.push(1), nextHop: () => null, course: () => null, changed() {}, isActive: () => true }
    });
    const tips = [];
    const origTip = ctx.kit.tooltip;
    ctx.kit.tooltip = (n, c) => { tips.push(c.key); return origTip(n, c); };
    const asked = [];
    let answer = true;
    ctx.kit.confirm = (o) => { asked.push(o); return Promise.resolve(answer); };
    const hub = ST.screens.hub.create(ctx);
    hub.show({ tab: 'market' });
    const hint = () => hub.root.querySelector('.stt-hub__hint');
    // the land step opens the star map
    world.player.stats.trades = 1;
    world.player.stats.jumps = 1;
    hub.refresh();
    assert.equal(hint().textContent, 'Next: ' + dict['startrader.hub.step.land']);
    hint().click();
    assert.equal(seen[seen.length - 1], 'map', 'the land step opens the map tab');
    // header labels
    const head = hub.root.querySelector('.stt-hub__head').textContent;
    assert.ok(/Rep [+-]?\d|Rep ±0/.test(head), 'visible reputation label: ' + head);
    assert.ok(/Security \d\/5/.test(head), 'visible security label: ' + head);
    assert.ok(tips.includes('startrader.hub.techTip'), 'tech tooltip');
    assert.equal(dict['startrader.hub.techTip'], 'Tech level: higher-tech ports sell more advanced goods and equipment.');
    // hull bar
    const foot = hub.root.querySelector('.stt-hub__foot');
    assert.ok(foot.querySelector('.stt-hub__meter--hull'), 'a hull meter in the footer');
    // launch with a sound hull: no question, trip cleared
    world.flags.tripGain = 120;
    hub.key({ key: 'l' });
    assert.equal(launches.length, 1);
    assert.equal(asked.length, 0);
    assert.equal(ST.player.tripGain(world), 0, 'the trip result is cleared by the launch');
    // below half: asked first
    const stats = ST.ships.stats(world.player.ship);
    world.player.ship.hp = Math.floor(stats.hp * 0.3);
    world.flags.tripGain = 50;
    hub.refresh();
    hub.key({ key: 'L' });
    assert.equal(launches.length, 1, 'not launched before the answer');
    assert.equal(asked.length, 1);
    assert.equal(asked[0].message.key, 'startrader.hub.launchHull');
    assert.equal(asked[0].message.params.pct, Math.floor(100 * world.player.ship.hp / stats.hp));
    assert.ok(asked[0].message.params.cost.cr > 0, 'the repair cost is named');
    await Promise.resolve();
    await Promise.resolve();
    assert.equal(launches.length, 2, 'confirmed: launched');
    answer = false;
    world.flags.tripGain = 50;
    btnExact(hub.root, 'Launch').click();
    await Promise.resolve();
    await Promise.resolve();
    assert.equal(asked.length, 2);
    assert.equal(launches.length, 2, 'cancelled: no launch');
    assert.equal(ST.player.tripGain(world), 50, 'cancelled: the trip stays');
    // bounty claims come first, also with tips off
    world.player.ship.hp = stats.hp;
    world.flags.tipsOff = true;
    world.player.claims = { any: 1200 };
    hub.refresh();
    assert.equal(hint().hidden, false);
    assert.ok(hint().textContent.startsWith('Bounty claims waiting: '), hint().textContent);
    assert.ok(hint().textContent.endsWith('Admin office (5)'));
    hint().click();
    assert.equal(seen[seen.length - 1], 'admin');
    world.player.claims = {};
    hub.refresh();
    assert.equal(hint().hidden, true, 'no claims, tips off: nothing');
    hub.dispose();
    ctx.abort();
});

// F2: the pause menu keeps Save and Load, locked with a reason.
await gate('pause-save-load-locked-with-reason', CORE.concat(['screens-title', 'screens-menus']), async () => {
    const { dict } = loadKeys();
    const H = domSandbox(KIT_MODULES.concat(['screens-shared', 'screens-title', 'screens-menus']), dict);
    const ST = H.ST;
    const world = ST.world.create({ seed: SEED, name: 'Tester', scenario: 'trader' });
    const st = { save: false, load: true, saveKey: 'startrader.pause.noSaveFlight', loadKey: '' };
    const opened = [];
    const ctx = screenCtx(H, world, ST.world.dock(world), {
        actions: {
            canSave: () => st.save, canLoad: () => st.load, saveBlock: () => (st.save ? '' : st.saveKey), loadBlock: () => (st.load ? '' : st.loadKey),
            closeOverlay() {}, openOverlay: (n) => opened.push(n), quitToTitle() {}, back() {}, changed() {}, isActive: () => true
        },
        onRefresh: () => () => {}
    });
    const pause = ST.screens.pause.create(ctx);
    pause.show({});
    const row = (label) => btnExact(pause.root, label);
    assert.ok(row('Save game') && row('Load game'), 'both rows are visible in flight');
    assert.ok(row('Save game').classList.contains('stt-is-disabled'));
    assert.ok(row('Save game').textContent.includes('Saving works in port.'));
    assert.ok(!row('Load game').classList.contains('stt-is-disabled'));
    ctx.log.toasts.length = 0;
    row('Save game').click();
    assert.equal(opened.length, 0, 'a locked row opens nothing');
    assert.equal(ctx.log.toasts[0].key, 'startrader.pause.noSaveFlight');
    st.saveKey = 'startrader.pause.noSaveHard';
    st.loadKey = 'startrader.pause.noLoadHard';
    st.load = false;
    pause.refresh();
    assert.ok(row('Save game').textContent.includes('Hard career: autosave only.'));
    assert.ok(row('Load game').textContent.includes('Hard career: autosave only.'));
    st.save = true;
    st.load = true;
    pause.refresh();
    assert.ok(!row('Save game').classList.contains('stt-is-disabled'));
    row('Save game').click();
    eq(opened, ['save']);
    const src = readRel(APP_DIR + '/flow.js');
    assert.ok(/saveBlock: saveBlock, loadBlock: loadBlock/.test(src), 'flow exports the reasons');
    pause.dispose();
    ctx.abort();
});

// F3: what abandoning costs, named in the confirm text.
await check('abandon-cost-named', async () => {
    const { dict } = loadKeys();
    const ST = fullST();
    const D = ST.missionsData;
    const key = Object.keys(D.TEMPLATES).find((k) => D.TEMPLATES[k].collateral);
    const plain = Object.keys(D.TEMPLATES).find((k) => !D.TEMPLATES[k].collateral);
    const withColl = ST.player.abandonCost({}, { type: key, faction: 'g0-f1', data: { collateral: 2500 } });
    assert.equal(withColl.rep, Math.abs(D.TEMPLATES[key].rep.fail));
    assert.equal(withColl.collateral, 2500);
    const none = ST.player.abandonCost({}, { type: plain, faction: 'g0-f1', data: {} });
    assert.equal(none.collateral, 0);
    assert.equal(none.rep, Math.abs(D.TEMPLATES[plain].rep.fail));
    assert.equal(dict['startrader.status.abandon_body'], 'Abandon {title}? You lose {rep} reputation with {faction}.');
    assert.equal(dict['startrader.status.abandon_body_collateral'], 'Abandon {title}? You forfeit the collateral of {amount} and lose {rep} reputation with {faction}.');
    const src = readRel(APP_DIR + '/screens-status.js');
    assert.ok(/abandonCost\(ctx\.world\(\), card\.mission\)/.test(src), 'the Ship tab confirm reads the cost');
});

// F4/F8: trade journal (log line, toast with the gain, trip result) and the quantity stepper that follows the side.
await gate('market-trade-journal-and-side', CORE.concat(['screens-market']), async () => {
    const { dict } = loadKeys();
    const H = domSandbox(KIT_MODULES.concat(['screens-shared', 'screens-market-deals', 'screens-market']), dict);
    const ST = H.ST;
    const world = ST.world.create({ seed: SEED, name: 'Tester', scenario: 'trader' });
    world.player.credits = 100000;
    const here = ST.world.dock(world);
    const commits = [];
    const ctx = screenCtx(H, world, here, { actions: { commit: (r) => commits.push(r), changed() {}, isActive: () => true } });
    const toasts = [];
    ctx.kit.toast = (m, tone) => toasts.push({ m, tone });
    const m = ST.screens.market.create(ctx);
    m.show({});
    const rows = ST.screens.market.rowsFor(world, here, 'front', 'all').filter((r) => r.legality && r.legality.canBuy && r.legality.canSell && r.stock >= 3);
    assert.ok(rows.length > 0, 'a good that trades both ways');
    const r0 = rows[0];
    m.root.querySelector('.stt-grid').querySelectorAll('.stt-good').find((n) => n.dataset.id === r0.id).click();
    assert.ok(btnExact(m.root, 'Max buy') && btnExact(m.root, 'Sell all'), 'the new labels');
    const logBefore = world.log.length;
    btnExact(m.root, dict['startrader.ui.buy']).click();
    assert.equal(world.log.length, logBefore + 1, 'one log line for one trade');
    assert.equal(world.log[0].text.key, 'startrader.log.trade.buy');
    assert.equal(world.log[0].text.params.qty.qty, 1);
    assert.equal(toasts.length, 0, 'a buy has no gain toast');
    assert.equal(ST.player.tripGain(world), 0);
    // the stepper follows the active side
    const input = m.root.querySelector('.stt-stepper__input');
    const maxBuy = Number(input.max);
    btnExact(m.root, 'Sell all').click();
    const sellMax = ST.economy.quote(world, here, r0.id, 1, 'sell').max;
    assert.equal(Number(input.max), Math.max(1, sellMax), 'sell side: the stepper ends at what can be sold');
    assert.ok(Number(input.max) <= maxBuy);
    btnExact(m.root, 'Max buy').click();
    assert.ok(Number(input.max) > Math.max(1, sellMax) && Number(input.max) <= maxBuy, 'buy side again');
    // the remembered side is per good: another good starts on its own side
    btnExact(m.root, 'Sell all').click();
    const r1 = rows.find((r) => r.id !== r0.id);
    if (r1) {
        m.root.querySelector('.stt-grid').querySelectorAll('.stt-good').find((n) => n.dataset.id === r1.id).click();
        assert.equal(Number(input.max), Math.max(1, Math.floor(ST.economy.quote(world, here, r1.id, 1, 'buy').max)), 'another good: the stepper follows its own (buy) side');
        m.root.querySelector('.stt-grid').querySelectorAll('.stt-good').find((n) => n.dataset.id === r0.id).click();
        btnExact(m.root, 'Max buy').click();
    }
    // the sale
    btnExact(m.root, dict['startrader.ui.sell']).click();
    assert.equal(world.log[0].text.key, 'startrader.log.trade.sell');
    assert.equal(world.log.length, logBefore + 2);
    assert.equal(toasts.length, 1);
    assert.equal(toasts[0].m.key, 'startrader.market.sold');
    assert.equal(toasts[0].tone, world.player.stats.profit < 0 ? 'bad' : 'good');
    assert.equal(ST.player.tripGain(world), world.player.stats.profit, 'the trip holds the realised gain');
    assert.equal(dict['startrader.log.trade.buy'], 'Bought {qty} {good} for {total}.');
    assert.equal(dict['startrader.log.trade.sell'], 'Sold {qty} {good} for {total} ({gain} against what you paid).');
    m.dispose();
    ctx.abort();
});

// F4c/F9: the Ship tab shows the trip result; the charter bar has milestones and a cash-and-ship line.
await gate('status-trip-and-charter-ticks', CORE.concat(['screens-shipyard', 'screens-outfitter-model', 'screens-outfitter', 'screens-status']), async () => {
    const { dict } = loadKeys();
    const H = domSandbox(KIT_MODULES.concat(['screens-shared', 'screens-shipyard', 'screens-outfitter-model', 'screens-outfitter', 'screens-status']), dict);
    const ST = H.ST;
    const world = ST.world.create({ seed: SEED, name: 'Tester', scenario: 'trader' });
    world.player.credits = 6000000;
    const ctx = screenCtx(H, world, ST.world.dock(world), { actions: { commit() {}, changed() {}, back() {}, isActive: () => true } });
    const status = ST.screens.status.create(ctx);
    status.show({ from: 'hub', section: 'ship' });
    assert.equal(status.root.querySelectorAll('.stt-status-trip').length, 0, 'an old save has no trip line');
    const ticks = () => status.root.querySelectorAll('.stt-g-bar__tick').filter((n) => n.attrs.has('data-milestone'));
    eq(ticks().map((n) => n.attrs.get('data-milestone')), ['1000000', '5000000', '15000000']);
    eq(ticks().map((n) => n.classList.contains('stt-on')), [true, true, false]);
    const total = world.player.credits + ST.ships.value(world.player.ship);
    assert.ok(status.root.textContent.includes(H.text.fill('startrader.status.goals_total', { cr: { cr: total } })), 'cash and ship');
    world.flags.tripGain = 450;
    status.refresh();
    const trip = status.root.querySelector('.stt-status-trip');
    assert.ok(trip, 'the trip line');
    assert.ok(trip.textContent.includes('This trip so far') && trip.textContent.includes('+450'), trip.textContent);
    status.dispose();
    ctx.abort();
});

// F6: difficulty lines come from the real parameters.
await check('difficulty-lines-from-params', async () => {
    const { dict } = loadKeys();
    const ST = boot(CORE.concat(['sim-ai', 'screens-title']));
    const P = ST.simAi && ST.simAi.PARAMS;
    assert.ok(P, 'ST.simAi.PARAMS is exported');
    const pct = (v) => Math.round(Math.abs(v - 1) * 100);
    const fill = (k, p) => dict[k].replace(/\{(\w+)\}/g, (x, n) => String(p[n]));
    const easy = ST.screens.newgame.diffFacts('easy');
    eq(easy.params, { dmg: pct(P.easy.dmgMul), pirates: pct(P.easy.piratePop), scan: pct(P.easy.scanMul) });
    assert.ok(fill(easy.key, easy.params).startsWith('Enemies deal ' + pct(P.easy.dmgMul) + ' % less damage'));
    const hard = ST.screens.newgame.diffFacts('hard');
    eq(hard.params, { dmg: pct(P.hard.dmgMul), pirates: pct(P.hard.piratePop), scan: pct(P.hard.scanMul) });
    assert.ok(fill(hard.key, hard.params).includes('% more damage') && fill(hard.key, hard.params).includes('police scan'));
    assert.equal(dict['startrader.difficulty.normal.facts'], 'The standard game. Recommended for a first career.');
});

// Round 2C: rank lock text, standing tiers, arrears and insolvency, the tycoon goal, quartermaster badge.
await gate('yard-rank-lock-line', CORE, async () => {
    const { dict } = loadKeys();
    const ST = fullST();
    const world = newWorld(ST);
    const dock = dockWhere(ST, world, (d) => d.services.shipyard >= 2) || ST.world.dock(world);
    world.loc.dock = dock.id;
    const real = ST.player.shipyardStock;
    const target = ST.hulls.LIST.find((h) => h.id !== world.player.ship.hull).id;
    ST.player.shipyardStock = (w, d) => real(w, d).map((r) => (r.id === target
        ? Object.assign({}, r, { available: false, reason: 'rank', rankNeed: { kind: 'trade', index: 2, key: 'startrader.rank.trade.2' } }) : r));
    const m = ST.screens.shipyard.model(world, dock);
    const row = m.rows.find((r) => r.hull === target);
    assert.equal(row.ok, false);
    assert.equal(row.reason.key, 'startrader.reason.rank_need');
    assert.equal(row.reason.params.rank.key, 'startrader.rank.trade.2');
    assert.ok(dict['startrader.reason.rank_need'].includes('{rank}'));
    ST.player.shipyardStock = real;
});

await gate('admin-tiers-arrears-insolvency', CORE.concat(['screens-admin']), async () => {
    const ST = fullST();
    const world = newWorld(ST);
    const dock = dockWhere(ST, world, (d) => d.services.admin) || ST.world.dock(world);
    world.loc.dock = dock.id;
    const owner = ST.law.jurisdiction(world, dock.systemId).factionKey;
    const major = ST.factions.list(world.seed, world.loc.g).find((f) => f.key === owner);
    world.player.rep[major.key] = 59;
    const regular = ST.screens.admin.model(world, dock).gate;
    assert.equal(regular.price, regular.base);
    world.player.rep[major.key] = 60;
    let m = ST.screens.admin.model(world, dock);
    const row = m.rep.find((r) => r.faction.key === major.key);
    assert.equal(row.tier, 2, 'a major faction carries its tier');
    assert.ok(m.rep.filter((r) => r.faction.kind !== 'major').every((r) => r.tier === -1), 'clans carry none');
    assert.equal(m.gate.price, ST.player.gatePassPrice(world, dock));
    assert.equal(m.gate.base, ST.player.K.GATE_PASS);
    assert.equal(m.gate.price, 0.6 * m.gate.base, 'show the discount at the issuing office');
    assert.equal(m.bank.arrears, false);
    assert.equal(m.bank.insolvency, null, 'no debt, no insolvency row');
    world.player.debt = ST.player.debtCeiling(world) + 1000;
    world.player.credits = 0;
    m = ST.screens.admin.model(world, dock);
    assert.equal(m.bank.arrears, true, 'debt at the ceiling shows the arrears');
    assert.ok(m.bank.insolvency && m.bank.insolvency.ok, 'a broke captain may declare');
    assert.equal(m.bank.noLoansUntil, null);
    world.flags.insolvent = world.day;
    m = ST.screens.admin.model(world, dock);
    assert.equal(m.bank.noLoansUntil, world.day + 90, 'no loans for 90 days');
});

await gate('status-tycoon-goal', CORE.concat(['screens-shipyard', 'screens-outfitter-model', 'screens-outfitter', 'screens-status']), async () => {
    const { dict } = loadKeys();
    const H = domSandbox(KIT_MODULES.concat(['screens-shared', 'screens-shipyard', 'screens-outfitter-model', 'screens-outfitter', 'screens-status']), dict);
    const ST = H.ST;
    const world = ST.world.create({ seed: SEED, name: 'Tester', scenario: 'trader' });
    world.flags.victory = 12;
    const ctx = screenCtx(H, world, ST.world.dock(world), { actions: { commit() {}, changed() {}, back() {}, isActive: () => true } });
    const status = ST.screens.status.create(ctx);
    status.show({ from: 'hub', section: 'ship' });
    const root = status.root;
    assert.equal(root.querySelector('.stt-status-goals').attrs.get('data-goal'), 'tycoon');
    eq(root.querySelectorAll('.stt-g-bar__tick').filter((n) => n.attrs.has('data-milestone')).map((n) => n.attrs.get('data-milestone')), ['25000000', '50000000', '75000000']);
    assert.ok(root.textContent.includes('Tycoon: net worth'), 'the tycoon goal name');
    assert.ok(root.textContent.includes('Charter won on'), 'the charter date');
    assert.equal(root.querySelectorAll('.stt-status-goal__done').length, 1);
    world.flags.tycoon = 40;
    status.refresh();
    assert.equal(root.querySelectorAll('.stt-status-goal__done').length, 2);
    assert.ok(root.textContent.includes('Tycoon on'), 'the tycoon date');
    status.dispose();
    ctx.abort();
});

await gate('outfit-elite-flag', CORE, async () => {
    const ST = fullST();
    const world = newWorld(ST);
    const dock = dockWhere(ST, world, (d) => d.services.outfitter >= 1) || ST.world.dock(world);
    const real = ST.player.outfitterStock;
    ST.player.outfitterStock = (w, d) => real(w, d).map((r, i) => Object.assign({}, r, { elite: i === 0 }));
    const m = ST.screens.outfitter.model(world, dock, null);
    ST.player.outfitterStock = real;
    assert.ok(m.items.some((r) => r.elite === true), 'elite rows are marked');
    assert.ok(m.items.some((r) => r.elite === false));
});

await gate('admin-render-arrears-insolvency', CORE.concat(['screens-admin']), async () => {
    const { dict } = loadKeys();
    const H = domSandbox(KIT_MODULES.concat(['screens-shared', 'screens-admin']), dict);
    const ST = H.ST;
    const world = ST.world.create({ seed: SEED, name: 'Tester', scenario: 'trader' });
    const dock = dockWhere(ST, world, (d) => d.services.admin) || ST.world.dock(world);
    world.loc.dock = dock.id;
    const major = ST.factions.list(world.seed, world.loc.g).find((f) => f.kind === 'major');
    world.player.rep[major.key] = 30;
    world.player.debt = ST.player.debtCeiling(world) + 500;
    world.player.credits = 0;
    const ctx = screenCtx(H, world, dock, { actions: { commit() {}, changed() {}, back() {}, isActive: () => true } });
    const admin = ST.screens.admin.create(ctx);
    admin.show({ from: 'hub' });
    const text = admin.root.textContent;
    assert.ok(text.includes('At 60: gate pass 40 % off'), 'the next unlock of a tier-1 faction');
    assert.ok(text.includes('no bank will lend you more'), 'the arrears note');
    assert.ok(btnByLabel(admin.root, 'Declare insolvency'), 'the insolvency button');
    admin.dispose();
    ctx.abort();
});

// A loan rate is a decimal: the German bank card shows a comma, the English one a dot.
await gate('admin-bank-rate-locale', CORE.concat(['screens-admin']), async () => {
    const { dict } = loadKeys();
    const H = domSandbox(KIT_MODULES.concat(['screens-shared', 'screens-admin']), dict);
    const ST = H.ST;
    const world = ST.world.create({ seed: SEED, name: 'Tester', scenario: 'trader' });
    const dock = dockWhere(ST, world, (d) => d.services.admin) || ST.world.dock(world);
    world.loc.dock = dock.id;
    world.player.debt = 500;
    const seen = {};
    for (const loc of ['de', 'en']) {
        const fmt = ST.kit.format.create(loc, (k, p) => H.text.fill(k, p));
        const ctx = screenCtx(H, world, dock, { fmt, actions: { commit() {}, changed() {}, back() {}, isActive: () => true } });
        const admin = ST.screens.admin.create(ctx);
        admin.show({ from: 'hub' });
        const m = /(\d+[.,]\d\d) %/.exec(admin.root.textContent);
        assert.ok(m, loc + ': the bank card shows a rate with two decimals: ' + admin.root.textContent.slice(0, 300));
        seen[loc] = m[1];
        admin.dispose();
        ctx.abort();
    }
    assert.ok(/^\d+,\d\d$/.test(seen.de), 'German rate has a comma: ' + seen.de);
    assert.ok(/^\d+\.\d\d$/.test(seen.en), 'English rate has a dot: ' + seen.en);
});

// Starter help: the pure state (flags, transitions, sub-steps) of ST.guide.
await check('guide-state', async () => {
    const ST = fullST();
    const G = ST.guide;
    const world = ST.world.create({ seed: SEED, name: 'Tester', scenario: 'trader' });
    assert.equal(world.flags.guide, 1, 'a new career starts the help');
    const dock = ST.world.dock(world);
    const here = { tab: 'market', dockId: dock.id, selected: '', mapReady: false };
    assert.equal(G.view(world, here).mode, 'off', 'a fresh career shows nothing before begin');
    assert.equal(G.begin(world, { guideNew: false }), true);
    assert.equal(world.flags.guide, 3);
    assert.equal(world.flags.tipsOff, true, 'help switched off in the settings');
    assert.equal(G.view(world, here).mode, 'off');
    const w2 = ST.world.create({ seed: SEED, name: 'Tester', scenario: 'trader' });
    assert.equal(G.begin(w2, {}), true);
    assert.equal(w2.flags.guide, 2);
    assert.equal(G.begin(w2, {}), false, 'begin runs once');
    assert.equal(G.view(w2, here).mode, 'welcome');
    assert.equal(G.flightOn(w2), true);
    assert.equal(G.dismissWelcome(w2, true), true);
    assert.equal(w2.flags.guide, 3);
    assert.equal(w2.flags.tipsOff, undefined);
    const w3 = ST.world.create({ seed: SEED, name: 'Tester', scenario: 'trader' });
    G.begin(w3, {});
    G.dismissWelcome(w3, false);
    assert.equal(w3.flags.tipsOff, true, 'play without help');
    assert.equal(G.flightOn(w3), false);
    // an old save has no flag: nothing changes
    const old = ST.world.create({ seed: SEED, name: 'Tester', scenario: 'trader' });
    delete old.flags.guide;
    assert.equal(G.view(old, here).mode, 'legacy');
    assert.equal(G.begin(old, {}), false);
    assert.equal(G.flightOn(old), false);
    // sub-steps along the first trade loop
    const sub = (ui) => G.view(world, Object.assign({}, here, ui)).sub;
    delete world.flags.tipsOff;
    assert.equal(sub({ tab: 'shipyard' }), 'buy_go');
    const sug = G.suggestBuy(world, dock);
    assert.ok(sug && sug.id, 'a good is suggested');
    assert.equal(sub({}), 'buy_deal', 'the strip with the best deals is the easy way');
    assert.equal(G.view(world, here).target.kind, 'deal');
    // without a deal the guide names a good
    const best = ST.deals.best;
    ST.deals.best = () => ({ rows: [] });
    assert.ok(/^buy_pick/.test(sub({})), 'nothing picked yet');
    const pick = G.view(world, here);
    assert.equal(pick.target.id, sug.id, 'the ring points at the suggested good');
    assert.equal(pick.action.params.commodity, sug.id);
    ST.deals.best = best;
    assert.equal(sub({ selected: sug.id }), 'buy_press');
    assert.equal(G.view(world, Object.assign({}, here, { selected: sug.id })).target.kind, 'buy');
    world.player.stats.trades = 1;
    assert.equal(sub({}), 'plan_go');
    assert.ok(/^plan_pick/.test(sub({ tab: 'map' })), 'no target on the map yet');
    assert.equal(sub({ tab: 'map', mapReady: true }), 'plan_set');
    world.course = { g: world.loc.g, path: [world.loc.s, world.loc.s + 1], toG: null, day: world.day };
    assert.equal(sub({ tab: 'map' }), 'launch');
    assert.equal(G.view(world, here).target.kind, 'launch');
    world.course = null;
    // landing at another port skips the planning
    world.flags.landedElsewhere = 1;
    const m = ST.economy.market(world, dock);
    const gid = Object.keys(m.goods).find((id) => m.goods[id].sell > 2 && ST.economy.legality(world, dock, id).canSell);
    world.player.cargo[gid] = { qty: 3, cost: 3, hot: 0 };
    assert.equal(sub({ tab: 'shipyard' }), 'sell_go');
    assert.equal(sub({}), 'sell_deal');
    assert.equal(G.view(world, here).target.kind, 'deal');
    assert.equal(sub({ selected: gid }), 'sell_press');
    // the strip offers nothing: the guide names the good itself; it sends the goods on: launch
    ST.deals.best = () => ({ rows: [] });
    assert.equal(sub({}), 'sell_pick');
    ST.deals.best = best;
    world.player.cargo[gid].cost = 3000000;
    ST.deals.best = () => ({ rows: [{ kind: 'sell', here: false, jumps: 0, set: false, profit: 5 }] });
    assert.equal(sub({}), 'launch', 'a buyer in this system: take off');
    assert.equal(G.view(world, here).step, 'sell');
    ST.deals.best = () => ({ rows: [{ kind: 'sell', here: false, jumps: 1, set: false, profit: 5 }] });
    assert.equal(sub({}), 'sell_elsewhere');
    ST.deals.best = best;
    delete world.player.cargo[gid];
    assert.equal(sub({}), 'sell_none');
    // hide for now holds until the sub-step changes
    assert.equal(G.hideStep(world, 'sell_none'), true);
    assert.equal(G.view(world, here).mode, 'hidden');
    world.player.cargo[gid] = { qty: 3, cost: 3, hot: 0 };
    assert.equal(G.view(world, here).mode, 'step', 'another sub-step shows again');
    assert.equal(G.unhide(world), true);
    // the first profit: well done, then finish
    world.player.stats.profit = 480;
    assert.equal(G.view(world, here).mode, 'welldone');
    assert.equal(G.onLaunch(world), true, 'launching ends the help');
    assert.equal(world.flags.guide, 4);
    assert.equal(G.view(world, here).mode, 'done');
    assert.equal(G.finish(world), false);
    // tab tips: a bitmask, once per tab
    assert.equal(G.view(world, Object.assign({}, here, { tab: 'admin' })).tabTip, 'admin');
    assert.equal(G.markTab(world, 'admin'), true);
    assert.equal(G.markTab(world, 'admin'), false);
    assert.equal(G.view(world, Object.assign({}, here, { tab: 'admin' })).tabTip, null);
    assert.equal(world.flags.guideTabs, G.TAB_BITS.admin);
    // restart: back to the welcome card, on any save
    assert.equal(G.reset(world), true);
    assert.equal(world.flags.guide, 2);
    assert.equal(world.flags.guideTabs, undefined);
    assert.equal(G.reset(old), true);
    assert.equal(old.flags.guide, 2);
    // a restart on a career that already traded counts the steps from the restart on
    const vet = JSON.parse(JSON.stringify(world));
    vet.player.stats.trades = 9; vet.player.stats.jumps = 4; vet.player.stats.profit = 900; vet.flags.landedElsewhere = 1;
    vet.player.cargo = {};
    assert.equal(G.reset(vet), true);
    vet.flags.guide = 3;
    const vetHere = Object.assign({}, here, { tab: 'market' });
    assert.notEqual(G.view(vet, vetHere).mode, 'welldone', 'old profit does not count');
    assert.equal(G.view(vet, vetHere).step, 'buy', 'the loop starts again with buying');
    vet.player.stats.profit = 1000;
    assert.equal(G.view(vet, vetHere).mode, 'welldone', 'new profit ends the replay');
    assert.equal(G.profitSince(vet), 100);
    delete vet.flags.guideP0;
    // every flag is a scalar and survives the save clamp
    G.markTab(world, 'cantina');
    G.hideStep(world, 'buy_go');
    world.flags.tipsOff = true;
    const back = ST.save.clamp(JSON.parse(JSON.stringify(world)));
    ['guide', 'guideTabs', 'guideHide', 'tipsOff'].forEach((k) => assert.equal(back.flags[k], world.flags[k], k + ' survives the save'));
    // the flight panel table
    const f = (flags) => G.flightOn({ flags });
    assert.equal(f({ guide: 2 }), true);
    assert.equal(f({ guide: 3 }), true);
    assert.equal(f({ guide: 3, tipsOff: true }), false);
    assert.equal(f({ guide: 4 }), false);
    assert.equal(f({}), false);
});

// Starter help in the hub: welcome card, coach bar and the chip; old saves keep the old chip.
await gate('guide-hub-dom', CORE.concat(['screens-hub', 'screens-guide']), async () => {
    const { dict } = loadKeys();
    const H = domSandbox(KIT_MODULES.concat(['screens-shared', 'screens-hub', 'screens-guide']), dict);
    const ST = H.ST;
    const build = (setup) => {
        const world = ST.world.create({ seed: SEED, name: 'Tester', scenario: 'trader' });
        if (setup) setup(world);
        const dock = ST.world.dock(world);
        const tabs = {};
        const seen = [];
        const ctx = screenCtx(H, world, dock, {
            screen: (id) => tabs[id] || (tabs[id] = { root: H.doc.createElement('div'), show() {}, hide() {}, refresh() {}, key() { return false; } }),
            actions: { tab: (id, p) => seen.push([id, p]), launch() {}, nextHop: () => null, course: () => null, changed() {}, commit() {}, isActive: () => true }
        });
        const hub = ST.screens.hub.create(ctx);
        hub.show({ tab: 'market' });
        return { world, ctx, hub, seen };
    };
    const q = (hub, sel) => hub.root.querySelector(sel);
    // a new career: the welcome card, no coach, no chip text
    let h = build();
    assert.equal(h.world.flags.guide, 2);
    assert.ok(q(h.hub, '.stt-guide-overlay') && !q(h.hub, '.stt-guide-overlay').hidden, 'the welcome card shows');
    assert.equal(q(h.hub, '.stt-hub__hint').hidden, true, 'the chip stays quiet under the card');
    assert.ok(q(h.hub, '.stt-guide-coach').hidden);
    const cardBtn = (hub, label) => q(hub, '.stt-guide-overlay').querySelectorAll('.stt-btn').find((b) => b.querySelector('.stt-btn__label').textContent === label);
    const go = cardBtn(h.hub, dict['startrader.guide.welcome.go']);
    assert.equal(go.querySelector('.stt-btn__label').textContent, dict['startrader.guide.welcome.go']);
    go.click();
    assert.equal(h.world.flags.guide, 3);
    h.hub.refresh();
    assert.ok(q(h.hub, '.stt-guide-overlay').hidden, 'the card is gone');
    assert.equal(q(h.hub, '.stt-guide-coach').hidden, false, 'the coach shows');
    assert.ok(/^buy_(deal|pick)/.test(q(h.hub, '.stt-guide-coach').dataset.sub), 'first step on the market: ' + q(h.hub, '.stt-guide-coach').dataset.sub);
    assert.equal(q(h.hub, '.stt-hub__hint').hidden, true, 'the chip has no step text while the coach shows');
    const launchLabels = [...q(h.hub, '.stt-guide-coach').querySelectorAll('.stt-btn__label')].map((b) => b.textContent);
    assert.ok(!launchLabels.includes('Launch'), 'the coach has no Launch button');
    // hide for now: the coach goes, the chip tells the step as before
    [...q(h.hub, '.stt-guide-coach').querySelectorAll('.stt-btn')].find((b) => b.querySelector('.stt-btn__label').textContent === dict['startrader.guide.hide']).click();
    h.hub.refresh();
    assert.equal(q(h.hub, '.stt-guide-coach').hidden, true);
    assert.equal(q(h.hub, '.stt-hub__hint').textContent, 'Next: ' + dict['startrader.hub.step.buy']);
    h.hub.dispose();
    h.ctx.abort();
    // play without help: no coach, no chip
    h = build();
    cardBtn(h.hub, dict['startrader.guide.welcome.skip']).click();
    h.hub.refresh();
    assert.equal(h.world.flags.tipsOff, true);
    assert.equal(q(h.hub, '.stt-guide-coach').hidden, true);
    assert.equal(q(h.hub, '.stt-hub__hint').hidden, true);
    h.hub.dispose();
    h.ctx.abort();
    // an old save: nothing of it, the old chip
    h = build((w) => { delete w.flags.guide; });
    assert.ok(q(h.hub, '.stt-guide-overlay').hidden, 'no welcome card');
    assert.ok(q(h.hub, '.stt-guide-coach').hidden, 'no coach');
    assert.equal(q(h.hub, '.stt-hub__hint').textContent, 'Next: ' + dict['startrader.hub.step.buy']);
    h.hub.dispose();
    h.ctx.abort();
});

// The Ship tab brings the help back.
await gate('guide-status-reset', CORE.concat(['screens-outfitter-model', 'screens-outfitter', 'screens-status', 'screens-guide']), async () => {
    const { dict } = loadKeys();
    const H = domSandbox(KIT_MODULES.concat(['screens-shared', 'screens-outfitter-model', 'screens-outfitter', 'screens-status']), dict);
    const ST = H.ST;
    const world = ST.world.create({ seed: SEED, name: 'Tester', scenario: 'trader' });
    world.flags.guide = 4;
    world.flags.tipsOff = true;
    const ctx = screenCtx(H, world, ST.world.dock(world), { actions: { changed() {}, back() {}, commit() {}, isActive: () => true, tab() {} } });
    const status = ST.screens.status.create(ctx);
    status.show({ section: 'ship' });
    const btn = status.root.querySelectorAll('.stt-status-tipbtn').find((n) => n.textContent === dict['startrader.guide.reset']);
    assert.ok(btn, 'the restart button is on the goals card');
    assert.equal(btn.textContent, dict['startrader.guide.reset']);
    btn.click();
    assert.equal(world.flags.guide, 2);
    assert.equal(world.flags.tipsOff, undefined);
    ctx.abort();
});

summary();
if (pending) console.log('PENDING ' + pending + ' check(s) wait for files that are not on disk yet');
