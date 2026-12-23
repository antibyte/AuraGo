// StarTrader art suite (WP-I): atlas loader, portraits, planet painter, ship sprites and the shipped art pack.
// The core painter runs in the strict core sandbox of the test kit; the dom modules run in a vm sandbox with stub
// document, Image, fetch, fake timers, a fake frame loop and a canvas 2D recorder.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { loadCore } from './startrader-test-kit.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const appDir = path.join(root, 'ui/js/desktop/apps/startrader');
const imgDir = path.join(root, 'ui/img/startrader');
let failed = false;

async function check(name, fn) {
    try {
        await fn();
        console.log('PASS ' + name);
    } catch (e) {
        failed = true;
        console.log('FAIL ' + name + '\n' + (e && e.stack || e));
        process.exitCode = 1;
    }
}

const J = x => JSON.parse(JSON.stringify(x));
const tick = () => new Promise(r => setImmediate(r));
async function settle(n = 6) {
    for (let i = 0; i < n; i++) await tick();
}

// ---- dom sandbox ---------------------------------------------------------------------------------------------
function makeCtx() {
    const calls = [];
    const props = {};
    return new Proxy({}, {
        get(t, p) {
            if (p === 'calls') return calls;
            if (typeof p !== 'string') return undefined;
            if (p in props) return props[p];
            if (p === 'createLinearGradient' || p === 'createRadialGradient') {
                return (...a) => { calls.push([p, ...a]); return { addColorStop() {} }; };
            }
            if (p === 'getImageData') {
                return (x, y, w, h) => { calls.push([p, x, y, w, h]); return { data: new Uint8ClampedArray(w * h * 4), width: w, height: h }; };
            }
            if (p === 'createImageData') return (w, h) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h });
            return (...a) => { calls.push([p, ...a]); };
        },
        set(t, p, v) { props[p] = v; calls.push(['set:' + p, v]); return true; }
    });
}

function makeEnv(opts = {}) {
    const env = {
        t: 0, timers: [], nextTimer: 1, frames: [], images: [], warns: [], errors: [], canvases: 0, offscreen: 0, fetchCalls: [],
        fetchImpl: opts.fetchImpl || null, hold: false, fails: () => false, hasDecode: opts.hasDecode !== false
    };
    class FakeImage {
        constructor() {
            this.naturalWidth = 64;
            this.naturalHeight = 64;
            this._p = new Promise((res, rej) => { this._res = res; this._rej = rej; });
            this._p.catch(() => {});
            if (env.hasDecode) this.decode = () => this._p;
        }
        set src(v) {
            this._src = v;
            env.images.push(this);
            if (!env.hold) this.go();
        }
        get src() { return this._src; }
        go() {
            Promise.resolve().then(() => {
                if (env.fails(this._src)) {
                    this._rej(new Error('image'));
                    if (this.onerror) this.onerror();
                } else {
                    this._res();
                    if (this.onload) this.onload();
                }
            });
        }
    }
    const element = tag => {
        if (tag === 'canvas') {
            env.canvases++;
            const c = { tag, width: 300, height: 150, style: {}, attrs: {}, ctxOpts: [], setAttribute(k, v) { this.attrs[k] = String(v); }, appendChild() {} };
            let g = null;
            c.getContext = (kind, o) => { c.ctxOpts.push(o); return g || (g = makeCtx()); };
            (env.canvasList || (env.canvasList = [])).push(c);
            return c;
        }
        const e = { tag, style: {}, attrs: {}, children: [], className: '' };
        e.setAttribute = (k, v) => { e.attrs[k] = String(v); };
        e.getAttribute = k => e.attrs[k];
        e.appendChild = c => { e.children.push(c); return c; };
        return e;
    };
    const box = {
        console: { log: console.log, warn: (...a) => env.warns.push(a), error: (...a) => env.errors.push(a) },
        Math: opts.Math || Math,
        AbortController,
        document: { createElement: element },
        // Browsers offer an OffscreenCanvas that is no Node: appending it to the page throws. Results meant for the page must be elements.
        OffscreenCanvas: class FakeOffscreen {
            constructor(w, h) { env.offscreen++; this.width = w; this.height = h; this._g = null; }
            getContext() { return this._g || (this._g = makeCtx()); }
        },
        Image: FakeImage,
        ImageData: class { constructor(data, w, h) { this.data = data; this.width = w; this.height = h; } },
        performance: { now: () => env.t },
        requestAnimationFrame: fn => { env.frames.push(fn); return env.frames.length; },
        setTimeout: (fn, ms) => { const id = env.nextTimer++; env.timers.push({ id, at: env.t + (ms || 0), fn }); return id; },
        clearTimeout: id => { env.timers = env.timers.filter(x => x.id !== id); },
        fetch: (url, o) => {
            env.fetchCalls.push([url, o]);
            if (!env.fetchImpl) return Promise.reject(new Error('no fetch'));
            return env.fetchImpl(url, o);
        }
    };
    if (opts.version !== undefined) box.BUILD_VERSION = opts.version;
    vm.createContext(box);
    box.globalThis = box;
    for (const f of opts.modules || ['core', 'rng', 'data-hulls', 'data-species', 'planet-pixels', 'art', 'portraits', 'planet-art', 'ship-art', 'prop-art']) {
        vm.runInContext(fs.readFileSync(path.join(appDir, f + '.js'), 'utf8'), box, { filename: f + '.js' });
    }
    env.box = box;
    env.ST = box.StarTrader;
    env.flushFrames = (n = 1) => { for (let i = 0; i < n; i++) env.frames.splice(0).forEach(f => f(env.t)); };
    env.runTimers = async (limit = 5000) => {
        let guard = 0;
        while (env.timers.length && guard++ < limit) {
            env.timers.sort((a, b) => a.at - b.at || a.id - b.id);
            const t = env.timers.shift();
            env.t = Math.max(env.t, t.at);
            t.fn();
            await tick();
        }
    };
    env.advance = ms => {
        const end = env.t + ms;
        for (;;) {
            env.timers.sort((a, b) => a.at - b.at || a.id - b.id);
            if (!env.timers.length || env.timers[0].at > end) break;
            const t = env.timers.shift();
            env.t = t.at;
            t.fn();
        }
        env.t = end;
    };
    return env;
}

function sheetOf(id, cols, rows, cw, ch, frames, kind = 'icon') {
    const f = frames || Array.from({ length: cols * rows }, (_, i) => [(i % cols) * cw, Math.floor(i / cols) * ch, cw, ch, 0, 0]);
    return { file: id + '.webp', w: cols * cw, h: rows * ch, cols, rows, cw, ch, kind, frames: f };
}

const okFetch = atlas => () => Promise.resolve({ ok: true, text: () => Promise.resolve(typeof atlas === 'string' ? atlas : JSON.stringify(atlas)) });

async function loaded(sheets, opts = {}) {
    const env = makeEnv(Object.assign({ fetchImpl: okFetch({ version: 1, sheets }) }, opts));
    assert.equal(await env.ST.art.load(), true);
    return env;
}

// ---- art: atlas and drawing ----------------------------------------------------------------------------------
await check('art-atlas-validate', async () => {
    const bad = sheetOf('bad', 2, 1, 50, 50);
    bad.w = 99;
    const env = await loaded({ good: sheetOf('good', 2, 2, 10, 10), bad, 'Bad-Id': sheetOf('x', 1, 1, 4, 4) });
    assert.ok(env.ST.art.sheet('good'));
    assert.equal(env.ST.art.sheet('bad'), null);
    assert.equal(env.ST.art.sheet('Bad-Id'), null);
    assert.equal(env.warns.length, 2);
    const e2 = makeEnv({ fetchImpl: okFetch({ version: 2, sheets: {} }) });
    assert.equal(await e2.ST.art.load(), false);
    assert.equal(e2.ST.art.ready(), false);
});

await check('art-url-cache-bust', async () => {
    const env = await loaded({ a: sheetOf('a', 1, 1, 8, 8) }, { version: 'v 9.1' });
    assert.ok(env.fetchCalls[0][0].endsWith('/img/startrader/atlas.json?v=v%209.1'));
    assert.equal(env.fetchCalls[0][1].credentials, 'same-origin');
    assert.equal(env.ST.art.url('a'), '/img/startrader/a.webp?v=v%209.1');
    const dev = await loaded({ a: sheetOf('a', 1, 1, 8, 8) });
    assert.equal(dev.ST.art.url('a'), '/img/startrader/a.webp?v=dev');
    assert.equal(dev.ST.art.url('nope'), null);
    const fresh = makeEnv();
    assert.equal(fresh.ST.art.url('a'), null);
});

await check('art-load-never-rejects', async () => {
    const env = makeEnv({ fetchImpl: () => { throw new Error('boom'); } });
    assert.equal(await env.ST.art.load(), false);
    env.fetchImpl = () => Promise.resolve({ ok: false, status: 404, text: () => Promise.resolve('') });
    assert.equal(await env.ST.art.load(), false);
    env.fetchImpl = okFetch('x'.repeat(524289));
    assert.equal(await env.ST.art.load(), false);
    env.fetchImpl = okFetch('{not json');
    assert.equal(await env.ST.art.load(), false);
    env.fetchImpl = () => Promise.reject(new DOMException('aborted', 'AbortError'));
    assert.equal(await env.ST.art.load(), false);
    env.fetchImpl = okFetch({ version: 1, sheets: { a: sheetOf('a', 1, 1, 8, 8) } });
    assert.equal(await env.ST.art.load(), true);
    assert.equal(env.ST.art.ready(), true);
});

await check('art-lazy-first-use', async () => {
    const env = await loaded({ a: sheetOf('a', 1, 1, 8, 8, null, 'char'), b: sheetOf('b', 1, 1, 8, 8, null, 'char'), c: sheetOf('c', 1, 1, 8, 8, null, 'char') });
    env.ST.art.sheet('a');
    env.ST.art.frame('a', 0);
    env.ST.art.url('a');
    assert.equal(env.images.length, 0);
    assert.equal(env.ST.art.image('a'), null);
    assert.equal(env.images.length, 1);
    env.ST.art.draw(makeCtx(), 'b', 0, 0, 0, 8, 8);
    assert.equal(env.images.length, 2);
    env.ST.art.prefetch(['c']);
    assert.equal(env.images.length, 3);
    assert.ok(env.images[0].src.endsWith('/img/startrader/a.webp?v=dev'));
});

await check('art-warm-sisters-and-instant-redraw', async () => {
    const env = await loaded({
        g1: sheetOf('g1', 1, 1, 8, 8), g2: sheetOf('g2', 1, 1, 8, 8), g3: sheetOf('g3', 1, 1, 8, 8), ch: sheetOf('ch', 1, 1, 8, 8, null, 'char'),
        e1: sheetOf('e1', 1, 1, 8, 8, null, 'emblem'), e2: sheetOf('e2', 1, 1, 8, 8, null, 'emblem')
    });
    assert.equal(env.images.length, 0);
    env.ST.art.draw(makeCtx(), 'g1', 0, 0, 0, 8, 8);
    assert.equal(env.images.length, 3);          // g1 on demand, g2 and g3 in the background; nothing else
    await settle();
    env.ST.art.draw(makeCtx(), 'e1', 0, 0, 0, 8, 8);
    assert.equal(env.images.length, 5);
    await settle();
    // a sheet that is ready draws in the very same call, on every later request (no fallback frame)
    for (let i = 0; i < 3; i++) {
        const ctx = makeCtx();
        assert.equal(env.ST.art.draw(ctx, 'g2', 0, 0, 0, 8, 8), true);
        assert.ok(ctx.calls.some(c => c[0] === 'drawImage'));
        assert.ok(!ctx.calls.some(c => c[0] === 'arc'));
    }
    env.ST.art.draw(makeCtx(), 'ch', 0, 0, 0, 8, 8);
    assert.equal(env.images.length, 6);          // a character sheet warms nobody
});

await check('art-draw-trim-offsets', async () => {
    const f0 = [10, 5, 60, 30, 10, 5];
    const env = await loaded({ a: sheetOf('a', 2, 1, 100, 50, [f0, [110, 10, 40, 20, 10, 10]]) });
    assert.equal(env.ST.art.draw(makeCtx(), 'a', 0, 0, 0, 10, 10), false);
    await settle();
    let ctx = makeCtx();
    assert.equal(env.ST.art.draw(ctx, 'a', 0, 20, 30, 200, 100), true);
    let d = ctx.calls.filter(c => c[0] === 'drawImage')[0];
    assert.deepEqual(d.slice(2), [10, 5, 60, 30, 40, 40, 120, 60]);
    ctx = makeCtx();
    env.ST.art.draw(ctx, 'a', 0, 20, 30, 200, 200, { fit: 'contain' });
    d = ctx.calls.filter(c => c[0] === 'drawImage')[0];
    assert.deepEqual(d.slice(2), [10, 5, 60, 30, 40, 90, 120, 60]);
    ctx = makeCtx();
    env.ST.art.draw(ctx, 'a', 1, 0, 0, 100, 50, { alpha: 0.5, flipX: true });
    assert.ok(ctx.calls.some(c => c[0] === 'scale' && c[1] === -1));
    assert.equal(env.ST.art.frame('a', 5), null);
});

await check('art-draw-fallback', async () => {
    const env = await loaded({
        ic: sheetOf('ic', 1, 1, 8, 8, null, 'icon'), pt: sheetOf('pt', 1, 1, 8, 8, null, 'port'),
        ch: sheetOf('ch', 1, 1, 8, 8, null, 'char'), fx: sheetOf('fx', 1, 1, 8, 8, null, 'fx')
    });
    env.fails = () => true;
    const run = id => { const c = makeCtx(); const r = env.ST.art.draw(c, id, 0, 10, 10, 100, 80); return [r, c.calls.map(x => x[0])]; };
    let [r, calls] = run('ic');
    assert.equal(r, false);
    // an icon sheet that is on its way draws nothing (callers with a stand-in of their own would show two)
    assert.ok(!calls.includes('stroke'));
    await new Promise(res => setTimeout(res, 30));
    await new Promise(res => setTimeout(res, 30));
    [r, calls] = run('ic');
    assert.equal(r, false);
    assert.ok(calls.includes('stroke') && calls.includes('arc'));
    [r, calls] = run('pt');
    assert.equal(r, false);
    assert.ok(calls.includes('createLinearGradient') && calls.includes('fillRect'));
    for (const id of ['ch', 'fx', 'unknown']) {
        [r, calls] = run(id);
        assert.equal(r, false);
        assert.deepEqual(calls.filter(c => !['save', 'restore'].includes(c)), []);
    }
    const none = makeCtx();
    assert.equal(env.ST.art.draw(none, 'ic', 0, 0, 0, 10, 10, { fallback: 'none' }), false);
    assert.equal(none.calls.length, 0);
    assert.equal(env.ST.art.draw({}, 'ic', 0, 0, 0, 10, 10), false);
    assert.equal(env.ST.art.draw(null, 'ic', 0, 0, 0, 10, 10), false);
});

await check('art-onchange-coalesced', async () => {
    const env = makeEnv({ fetchImpl: okFetch({ version: 1, sheets: { a: sheetOf('a', 1, 1, 8, 8) } }) });
    const seen = [];
    const bad = env.ST.art.onChange(() => { throw new Error('listener'); });
    const off = env.ST.art.onChange(id => seen.push(id));
    await env.ST.art.load();
    env.ST.art.image('a');
    await settle();
    assert.equal(seen.length, 0);
    env.flushFrames();
    assert.deepEqual(seen.slice().sort(), ['*atlas', 'a']);
    assert.ok(env.errors.length >= 1);
    off();
    bad();
    env.ST.art.prefetch(['a']);
    env.flushFrames();
    assert.equal(seen.length, 2);
});

await check('art-lru-evicts', async () => {
    const big = id => sheetOf(id, 1, 1, 4096, 4096, null, 'port');
    const sheets = { a: big('a'), b: big('b'), c: big('c') };
    const env = await loaded(sheets);
    for (const id of ['a', 'b', 'c']) {
        env.ST.art.image(id);
        await settle();
        env.t += 2000;
        env.ST.art.image(id === 'c' ? 'c' : id);
    }
    const st = env.ST.art.stats();
    assert.equal(st.evictions, 1);
    assert.equal(env.ST.art.sheet('a').state, 'idle');
    assert.equal(env.ST.art.sheet('b').state, 'ready');
    assert.equal(env.ST.art.sheet('c').state, 'ready');
    assert.ok(st.decodedBytes <= 134217728);
    const hot = await loaded(sheets);
    for (const id of ['a', 'b', 'c']) hot.ST.art.image(id);
    await settle();
    assert.equal(hot.ST.art.stats().evictions, 0);
    assert.equal(hot.ST.art.stats().ready, 3);
});

await check('art-lru-keeps-small-sheets', async () => {
    const big = (id, kind) => sheetOf(id, 1, 1, 4096, 4096, null, kind);
    const env = await loaded({ ic: big('ic', 'icon'), a: big('a', 'port'), b: big('b', 'port') });
    for (const id of ['ic', 'a']) {
        env.ST.art.image(id);
        await settle();
    }
    env.t += 5000;
    env.ST.art.image('b');
    await settle();
    assert.equal(env.ST.art.stats().evictions, 1);
    assert.equal(env.ST.art.sheet('ic').state, 'ready', 'the oldest sheet is an icon sheet: it stays, a port sheet goes');
    assert.equal(env.ST.art.sheet('a').state, 'idle');
    assert.equal(env.ST.art.sheet('b').state, 'ready');
});

await check('art-dispose-refcount', async () => {
    const env = makeEnv({ fetchImpl: okFetch({ version: 1, sheets: { a: sheetOf('a', 1, 1, 8, 8) } }) });
    let ship = 0;
    let planet = 0;
    env.ST.shipArt.clear = () => { ship++; };
    env.ST.planetArt.clear = () => { planet++; };
    const p1 = env.ST.art.load();
    const p2 = env.ST.art.load();
    assert.equal(p1, p2);
    await p1;
    env.ST.art.image('a');
    await settle();
    env.ST.art.dispose();
    assert.equal(env.ST.art.ready(), true);
    assert.equal(ship + planet, 0);
    assert.ok(env.ST.art.image('a'));
    env.ST.art.dispose();
    assert.equal(env.ST.art.ready(), false);
    assert.equal(env.ST.art.image('a'), null);
    assert.equal(ship, 1);
    assert.equal(planet, 1);
});

const packPresent = fs.existsSync(path.join(root, 'assets/startrader/art/catalog.json'));
const readJson = rel => JSON.parse(fs.readFileSync(path.join(root, rel), 'utf8'));

await check('art-fx-frames', async () => {
    const env = makeEnv();
    const FX = env.ST.art.FX;
    assert.ok(Object.isFrozen(FX));
    assert.deepEqual(JSON.parse(JSON.stringify(FX)), {
        particles: 'fx-particles', debris: 'fx-debris', small: 'fx-explosion-a', large: 'fx-explosion-b',
        spark: 0, streak: 1, glow: 2, shieldArc: 3, impact: 4, smokeA: 5, smokeB: 6, warp: 7, flare: 8,
        explosionFrames: 16, debrisFrames: 9
    });
    const py = fs.readFileSync(path.join(root, 'scripts/build_startrader_art.py'), 'utf8');
    assert.match(py, /"fx-particles": \[\(3, ""\), \(6, ""\), \(0, ""\), \(4, ""\), \(1, ""\), \(2, ""\), \(2, "flipy"\), \(8, ""\), \(5, ""\)\]/);
    if (packPresent) {
        const atlas = readJson('ui/img/startrader/atlas.json');
        assert.equal(atlas.sheets['fx-particles'].frames.length, FX.debrisFrames);
        assert.equal(atlas.sheets['fx-debris'].frames.length, FX.debrisFrames);
        assert.equal(atlas.sheets[FX.small].frames.length, FX.explosionFrames);
        assert.equal(atlas.sheets[FX.large].frames.length, FX.explosionFrames);
    }
});

await check('art-pack', async () => {
    if (!packPresent) {
        console.log('NOTE pack absent');
        return;
    }
    const cat = readJson('assets/startrader/art/catalog.json');
    const atlas = readJson('ui/img/startrader/atlas.json');
    const prov = readJson('ui/img/startrader/provenance.json');
    assert.equal(cat.sheets.length, 131);
    assert.equal(prov.files.length, 131);
    assert.deepEqual(Object.keys(atlas.sheets), cat.sheets.map(s => s.id));
    assert.equal(prov.tool, 'Codex CLI image generation');
    let total = 0;
    cat.sheets.forEach((s, i) => {
        const a = atlas.sheets[s.id];
        const p = prov.files[i];
        assert.equal(p.file, s.file);
        assert.equal(s.tool, 'Codex CLI image generation');
        assert.ok(s.prompt.trim().length > 40, s.id);
        assert.match(s.sourceSha256, /^[0-9a-f]{64}$/);
        const data = fs.readFileSync(path.join(imgDir, s.file));
        total += data.length;
        assert.equal(p.bytes, data.length);
        assert.equal(p.sha256, crypto.createHash('sha256').update(data).digest('hex'));
        assert.equal(a.cols * a.cw, a.w);
        assert.equal(a.rows * a.ch, a.h);
        assert.equal(a.frames.length, a.cols * a.rows);
        a.frames.forEach(([sx, sy, sw, sh, ox, oy], k) => {
            assert.ok(ox >= 0 && oy >= 0 && ox + sw <= a.cw && oy + sh <= a.ch, s.id + ' frame ' + k);
            assert.equal(sx, (k % a.cols) * a.cw + ox);
            assert.equal(sy, Math.floor(k / a.cols) * a.ch + oy);
        });
    });
    assert.ok(total <= 37748736, 'total ' + total);
    // the runtime validation accepts every sheet of the real atlas
    const env = makeEnv({ fetchImpl: okFetch(fs.readFileSync(path.join(imgDir, 'atlas.json'), 'utf8')) });
    assert.equal(await env.ST.art.load(), true);
    assert.equal(env.warns.length, 0);
    assert.equal(env.ST.art.stats().sheets, 131);
});

await check('art-icon-refs', async () => {
    const ST = loadCore(['planet-pixels']);
    const ids = packPresent ? Object.keys(readJson('ui/img/startrader/atlas.json').sheets) : null;
    const atlas = packPresent ? readJson('ui/img/startrader/atlas.json').sheets : {};
    const refs = [];
    if (ST.goods) ST.goods.LIST.forEach(g => refs.push(['goods ' + g.id, g.icon]));
    if (ST.equipment) ST.equipment.LIST.forEach(e => refs.push(['equipment ' + e.id, e.icon]));
    for (const [what, [sheet, frame]] of refs) {
        assert.ok(Number.isInteger(frame) && frame >= 0 && frame < 6, what + ' frame');
        if (ids) assert.ok(atlas[sheet] && frame < atlas[sheet].frames.length, what + ' -> ' + sheet);
    }
    if (ST.factions && typeof ST.factions.emblem === 'function') {
        for (let e = 0; e < 24; e++) {
            const r = ST.factions.emblem({ kind: 'major', emblem: e, colors: { a: '#aa0000', b: '#00aa00' } });
            assert.equal(r.sheet, 'emblem-' + (1 + Math.floor(e / 6)));
            assert.equal(r.frame, e % 6);
        }
    }
    if (ids) {
        for (let n = 1; n <= 4; n++) assert.equal(atlas['emblem-' + n].frames.length, 6);
        const chars = ids.filter(i => i.startsWith('char-')).map(i => i.slice(5)).sort();
        // the six legends (char-l-1..6) are no species characters: they have a portrait but no row in the table
        const people = chars.filter(i => !/^l-[1-6]$/.test(i));
        assert.equal(people.length, 40);
        assert.equal(chars.length, 46);
        if (ST.species) assert.deepEqual(Object.keys(ST.species.CHARACTERS).sort(), people);
    }
});

// ---- planet pixels in the strict core sandbox ----------------------------------------------------------------
const CORE_ST = loadCore(['planet-pixels']);
const PP = CORE_ST.planetPixels;
const body = (kind, seed = 4242, extra = {}) => Object.assign({ id: 'g0-s3-b1', kind, seed, rings: 0, dock: { pop: 8 } }, extra);
const hash = a => { let h = 2166136261; for (let i = 0; i < a.length; i++) h = Math.imul(h ^ a[i], 16777619); return h >>> 0; };
const same = (a, b) => (a === null && b === null) || (a.length === b.length && a.every((v, i) => v === b[i]));

await check('planet-core-sandbox', async () => {
    assert.ok(PP);
    const src = fs.readFileSync(path.join(appDir, 'planet-pixels.js'), 'utf8');
    const code = src.replace(/^\}\)\(typeof window.*$/m, '');
    assert.ok(!/\b(window|document|performance|setTimeout|setInterval|requestAnimationFrame|Date\.now)\b|Math\.random/.test(code));
    assert.ok(PP.pixels(body('barren'), 256));
});

await check('planet-deterministic', async () => {
    const a = PP.pixels(body('terran'), 256);
    const b = PP.pixels(body('terran'), 256);
    assert.equal(hash(a.map), hash(b.map));
    assert.equal(a.mean, b.mean);
    assert.notEqual(hash(a.map), hash(PP.pixels(body('terran', 99), 256).map));
    assert.equal(a.w, 256);
    assert.equal(a.h, 128);
    assert.equal(PP.snap(300), 256);
    assert.equal(PP.snap(700), 512);
    assert.equal(PP.snap('x'), 512);
    assert.equal(PP.key(body('lava'), 900), 'g0-s3-b1|lava|4242|1024');
});

await check('planet-job-equals-pixels', async () => {
    const b = body('terran', 7, { rings: 1 });
    const full = PP.pixels(b, 256);
    for (const chunk of [1, 7, 64]) {
        const job = PP.job(b, 256);
        assert.equal(job.result(), null);
        let guard = 0;
        while (!job.step(chunk) && guard++ < 1000);
        assert.equal(job.done, job.h);
        const r = job.result();
        assert.ok(same(r.map, full.map), 'map chunk ' + chunk);
        assert.ok(same(r.clouds, full.clouds), 'clouds chunk ' + chunk);
        assert.ok(same(r.emissive, full.emissive), 'emissive chunk ' + chunk);
        assert.deepEqual(r.ring, full.ring);
        assert.equal(r.tilt, full.tilt);
    }
});

await check('planet-all-kinds', async () => {
    const kinds = PP.KINDS.filter(k => k !== 'station');
    assert.equal(kinds.length, 12);
    for (const k of kinds) {
        const p = PP.pixels(body(k), 256);
        assert.ok(p && p.map.length === 256 * 128 * 4, k);
        assert.equal(p.map[3], 255);
        assert.match(p.mean, /^#[0-9a-f]{6}$/);
        if (k === 'lava' || k === 'city') {
            assert.ok(p.emissive, k + ' emissive');
            let lit = 0;
            for (let i = 0; i < p.emissive.length; i += 4) if (p.emissive[i] + p.emissive[i + 1] > 60) lit++;
            assert.ok(lit > 20, k + ' lit pixels ' + lit);
        }
        if (k === 'gasgiant') assert.equal(p.clouds, null);
        if (k === 'barren' || k === 'asteroid') assert.equal(p.clouds, null);
        if (k === 'terran' || k === 'toxic') assert.ok(p.clouds);
        assert.equal(p.atmo, PP.ATMO[k] === undefined ? null : (k === 'gasgiant' ? p.atmo : PP.ATMO[k]));
    }
    assert.equal(PP.pixels(body('station'), 256), null);
    assert.equal(PP.job(body('station'), 256), null);
    assert.equal(PP.pixels(body('terran', NaN), 256), null);
    assert.equal(PP.pixels(body('nonsense'), 256), null);
    assert.equal(PP.pixels(null, 256), null);
});

await check('planet-seamless', async () => {
    // the seam column pair must be as smooth as any other pair of neighbouring columns (coast lines are sharp, so
    // the absolute limit of 6 only holds for smooth kinds)
    // smooth kinds keep the contract limit of 6; kinds with sharp coast lines need the relative seam bound
    const smooth = new Set(['gasgiant', 'lava']);
    for (const k of ['terran', 'ocean', 'gasgiant', 'desert', 'lava']) {
        const p = PP.pixels(body(k), 256);
        const diff = (i, j) => {
            let s = 0;
            for (let r = 0; r < p.h; r++) for (let c = 0; c < 3; c++) s += Math.abs(p.map[(r * p.w + i) * 4 + c] - p.map[(r * p.w + j) * 4 + c]);
            return s / p.h / 3;
        };
        let typical = 0;
        for (let i = 1; i < p.w - 2; i++) typical += diff(i, i + 1);
        typical /= p.w - 3;
        const seam = diff(0, p.w - 1);
        if (smooth.has(k)) assert.ok(seam < 6, k + ' seam ' + seam.toFixed(2));
        else assert.ok(seam <= typical * 2, k + ' seam ' + seam.toFixed(2) + ' typical ' + typical.toFixed(2));
    }
});

await check('planet-ring-tilt', async () => {
    const r = PP.pixels(body('gasgiant', 31, { rings: 2 }), 256);
    assert.ok(r.ring && r.ring.inner < r.ring.outer);
    assert.match(r.ring.color, /^#[0-9a-f]{6}$/);
    assert.ok(r.tilt >= -0.35 && r.tilt <= 0.35);
    assert.equal(PP.pixels(body('gasgiant', 31, { rings: 0 }), 256).ring, null);
    const barren = PP.pixels(body('barren', 31, { rings: 1 }), 256);
    assert.equal(barren.ring.color, '#cbbf9f');
});

await check('planet-starcolor', async () => {
    const t = { O: '#9bb0ff', b: '#aabfff', A: '#cad7ff', f: '#f8f7ff', G: '#fff4ea', k: '#ffd2a1', M: '#ffad51', WD: '#e8f0ff', white_dwarf: '#e8f0ff', ns: '#b8e6ff', Neutron: '#b8e6ff' };
    for (const [k, v] of Object.entries(t)) assert.equal(PP.starColor(k), v, k);
    assert.equal(PP.starColor('zz'), '#fff4ea');
    assert.equal(PP.starColor(undefined), '#fff4ea');
});

// ---- planet art ----------------------------------------------------------------------------------------------
await check('planet-request-dedupe-abort', async () => {
    const env = makeEnv();
    const PA = env.ST.planetArt;
    const hits = [];
    PA.onChange(id => hits.push(id));
    const b1 = body('barren', 5, { id: 'bodyA' });
    const p1 = PA.request(b1, 256);
    const p2 = PA.request(b1, 256);
    assert.equal(p1, p2);
    const ctl = new AbortController();
    const p3 = PA.request(body('ice', 6, { id: 'bodyB' }), 256, ctl.signal);
    ctl.abort();
    await env.runTimers();
    const tex = await p1;
    assert.ok(tex && tex.map && tex.tilt !== undefined);
    assert.equal(await p3, null);
    assert.deepEqual(hits, ['bodyA']);
    assert.equal(await PA.request(body('station'), 256), null);
    assert.equal(PA.texture(body('station'), 256), null);
    const again = await PA.request(b1, 256);
    assert.equal(again, tex);
    PA.clear();
    const p4 = PA.request(b1, 256);
    PA.clear();
    assert.equal(await p4, null);
});

for (const kind of ['terran', 'city']) await check('planet-texture-slices-stay-short-' + kind, async () => {
    // A fake clock that advances with the work: one millisecond per row painted (the soft spread of the city lights counts
    // one per row, too), one per sixteen rows handed to putImageData.
    const env = makeEnv();
    const PA = env.ST.planetArt;
    const pp = env.ST.planetPixels;
    const realJob = pp.job;
    pp.job = (...a) => {
        const j = realJob.apply(pp, a);
        const step = j.step;
        j.step = rows => { const before = j.done; const r = step(rows); env.t += Math.max(1, j.done - before); return r; };
        return j;
    };
    env.box.ImageData = class { constructor(data, w, h) { env.t += h / 16; this.data = data; this.width = w; this.height = h; } };
    let longest = 0;
    let slices = 0;
    let tex = null;
    PA.request(body(kind, 9, { id: 'slice1' }), 512).then(t => { tex = t; });
    for (let guard = 0; guard < 5000 && env.timers.length; guard++) {
        env.timers.sort((a, b) => a.at - b.at || a.id - b.id);
        const t = env.timers.shift();
        const t0 = env.t;
        t.fn();
        longest = Math.max(longest, env.t - t0);
        slices++;
        await tick();
    }
    assert.ok(tex && tex.map, 'the texture arrives');
    assert.ok(slices > 20, 'the work is spread over many turns (' + slices + ')');
    assert.ok(longest <= 7, 'no turn is longer than the slice budget plus one unit of work, longest ' + longest);
});

await check('planet-sphere-cache', async () => {
    const env = makeEnv();
    const PA = env.ST.planetArt;
    const pp = env.ST.planetPixels;
    let jobs = 0;
    let syncRuns = 0;
    const realJob = pp.job;
    const realPixels = pp.pixels;
    pp.job = (...a) => { jobs++; return realJob.apply(pp, a); };
    pp.pixels = (...a) => { syncRuns++; return realPixels.apply(pp, a); };
    const b = body('terran', 77, { id: 'sph1', rings: 1 });
    const ctx = makeCtx();
    assert.equal(PA.sphere(ctx, b, 50, 50, 40, {}), false);
    assert.ok(ctx.calls.some(c => c[0] === 'createRadialGradient'));
    assert.equal(syncRuns, 0);
    assert.equal(jobs, 1);
    await env.runTimers();
    pp.job = realJob;
    const canvasesBefore = env.canvases;
    const light = -3 * Math.PI / 4;
    assert.equal(PA.sphere(makeCtx(), b, 50, 50, 40, { light }), true);
    const afterFirst = env.canvases;
    assert.ok(afterFirst > canvasesBefore);
    assert.equal(PA.sphere(makeCtx(), b, 50, 50, 40, { light: light + 0.01 }), true);
    assert.equal(env.canvases, afterFirst);
    assert.equal(PA.sphere(makeCtx(), b, 50, 50, 40, { light: light + Math.PI * 2 / 64 }), true);
    assert.equal(env.canvases, afterFirst + 1);
    const t = PA.thumb(b, 48);
    assert.equal(t, PA.thumb(b, 48));
    assert.equal(PA.starColor('K'), '#ffd2a1');
    assert.equal(PA.sphere(makeCtx(), body('station'), 5, 5, 5), false);
});

// ---- ship art ------------------------------------------------------------------------------------------------
function refHsv(r, g, b) {
    r /= 255; g /= 255; b /= 255;
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
    let h = 0;
    if (d) h = (mx === r ? ((g - b) / d + 6) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4) / 6;
    return [h, mx ? d / mx : 0, mx];
}
function refRgb(h, s, v) {
    const f = n => { const k = (n + h * 6) % 6; return v - v * s * Math.max(0, Math.min(k, 4 - k, 1)); };
    return [f(5) * 255, f(3) * 255, f(1) * 255];
}
const hexRgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));

await check('shipart-recolour-rule', async () => {
    const env = makeEnv();
    const SA = env.ST.shipArt;
    const paints = [{ hsv: [0.07, 0.82, 0.9], rgb: '#e6792a' }, { hsv: [0.6, 0.7, 0.7], rgb: '#3657b3' }];
    const livery = { a: '#3a8f4a', b: '#b03aa0', glow: '#ffffff' };
    const px = new Uint8ClampedArray([230, 121, 42, 255, 60, 90, 180, 200, 100, 100, 100, 77, 10, 20, 30, 9]);
    const mask = new Uint8ClampedArray([255, 0, 0, 0, 0, 255, 0, 0, 128, 0, 255, 0, 0, 0, 255, 0]);
    const keepPx = Uint8ClampedArray.from(px);
    const keepMask = Uint8ClampedArray.from(mask);
    const out = SA.recolour(px, mask, paints, livery);
    assert.ok(out instanceof Uint8ClampedArray && out !== px);
    assert.deepEqual(Array.from(px), Array.from(keepPx));
    assert.deepEqual(Array.from(mask), Array.from(keepMask));
    // the rule of decision K1, written out independently of the module
    const KEEP = SA.HUE_KEEP, SATMAX = SA.SAT_MAX;
    assert.ok(KEEP >= 0.15 && KEEP <= 0.35, 'HUE_KEEP inside 0.15..0.35');
    assert.ok(SATMAX >= 1.1 && SATMAX <= 1.4, 'SAT_MAX inside 1.1..1.4');
    const wrap = d => d - Math.round(d);
    const repaint = (pix, refs, col) => {
        const [h, s, v] = refHsv(...pix), T = refHsv(...hexRgb(col));
        let R = refs[0], gap = 9;
        for (const q of refs) { const d = Math.abs(wrap(h - q[0])); if (d < gap) { gap = d; R = q; } }
        const nh = ((T[0] + wrap(h - R[0]) * KEEP) % 1 + 1) % 1;
        return refRgb(nh, Math.min(1, T[1] * Math.min(SATMAX, s / Math.max(R[1], 0.05))), Math.max(0, Math.min(1, v * Math.min(1.8, Math.max(0.35, T[2] / Math.max(R[2], 0.05))))));
    };
    const apply = (pix, refs, col, w) => {
        const c = repaint(pix, refs, col);
        return pix.map((p, i) => p + (c[i] - p) * w);
    };
    const near = (got, want, what, tol) => got.forEach((g, i) => assert.ok(Math.abs(g - want[i]) <= (tol || 1.01), what + ' ' + got + ' vs ' + want));
    near(Array.from(out.slice(0, 3)), apply([230, 121, 42], [paints[0].hsv], livery.a, 1), 'zone A');
    assert.equal(out[3], 255);
    near(Array.from(out.slice(4, 7)), apply([60, 90, 180], [paints[1].hsv], livery.b, 1), 'zone B');
    assert.equal(out[7], 200);
    near(Array.from(out.slice(8, 11)), apply([100, 100, 100], [paints[0].hsv], livery.a, 128 / 255), 'half weight');
    // a pixel of exactly the reference colour lands on the livery colour (the value ratio is inside the clamp)
    const one = (pix, ps, mk, lv) => Array.from(SA.recolour(new Uint8ClampedArray([...pix, 255]), new Uint8ClampedArray(mk), ps, lv).slice(0, 3));
    for (const [ref, liv] of [[[0.07, 0.82, 0.9], '#3a8f4a'], [[0.6, 0.7, 0.7], '#e02b66'], [[0.33, 0.5, 0.6], '#272835'], [[0.0, 0.8, 0.8], '#d2cce0']]) {
        const rgb = refRgb(...ref).map(Math.round), T = refHsv(...hexRgb(liv));
        const kv = T[2] / ref[2];
        if (kv < 0.35 || kv > 1.8) continue;
        const got = one(rgb, [{ hsv: ref }], [255, 0, 0, 255], { a: liv, b: liv });
        near(got, hexRgb(liv), 'reference lands on the livery ' + liv, 2.01);
    }
    // two pixels whose hues are 40 degrees apart end at most 12 degrees apart, and worn paint stays worn
    const P0 = { hsv: [0.1, 0.8, 0.8] };
    const p1 = refRgb(0.1 - 20 / 360, 0.8, 0.8).map(Math.round), p2 = refRgb(0.1 + 20 / 360, 0.8, 0.8).map(Math.round);
    const t1 = refHsv(...one(p1, [P0], [255, 0, 0, 255], { a: '#2fc4c9', b: '#2fc4c9' })), t2 = refHsv(...one(p2, [P0], [255, 0, 0, 255], { a: '#2fc4c9', b: '#2fc4c9' }));
    assert.ok(Math.abs(wrap(t1[0] - t2[0])) * 360 <= 12.5, 'hues 40 degrees apart end within 12 degrees: ' + Math.abs(wrap(t1[0] - t2[0])) * 360);
    const worn = refRgb(0.1, 0.25, 0.8).map(Math.round), fresh = refRgb(0.1, 0.8, 0.8).map(Math.round);
    const sw = refHsv(...one(worn, [P0], [255, 0, 0, 255], { a: '#d9e322', b: '#d9e322' }))[1], sf = refHsv(...one(fresh, [P0], [255, 0, 0, 255], { a: '#d9e322', b: '#d9e322' }))[1];
    assert.ok(sw < sf * 0.6, 'worn paint stays less saturated than fresh paint: ' + sw + ' vs ' + sf);
    // a zone with alts: every pixel follows the reference nearest in hue
    const alt = { hsv: [0.0, 0.7, 0.8], alts: [[0.62, 0.65, 0.6]] };
    const red = refRgb(0.0, 0.7, 0.8).map(Math.round), blue = refRgb(0.62, 0.65, 0.6).map(Math.round);
    near(one(red, [alt], [255, 0, 0, 255], { a: '#d9e322', b: '#d9e322' }), repaint(red, [alt.hsv, alt.alts[0]], '#d9e322'), 'alt: the first reference', 2.01);
    near(one(blue, [alt], [255, 0, 0, 255], { a: '#d9e322', b: '#d9e322' }), repaint(blue, [alt.hsv, alt.alts[0]], '#d9e322'), 'alt: the second reference', 2.01);
    near(one(blue, [alt], [255, 0, 0, 255], { a: '#d9e322', b: '#d9e322' }), hexRgb('#d9e322'), 'the alt reference lands on the livery colour too', 4.01);
    // mask weight 0 changes nothing
    assert.deepEqual(one([12, 200, 90], [P0], [0, 0, 0, 255], { a: '#d9e322', b: '#d9e322' }), [12, 200, 90]);
    assert.deepEqual(Array.from(out.slice(12, 16)), [10, 20, 30, 9]);
    for (const none of [null, undefined]) {
        const c = SA.recolour(px, mask, paints, none);
        assert.deepEqual(Array.from(c), Array.from(px));
        assert.notEqual(c, px);
    }
    assert.deepEqual(Array.from(SA.recolour(px, mask.slice(0, 8), paints, livery)), Array.from(px));
    assert.ok(SA.recolour(Array.from(px), Array.from(mask), paints, livery) instanceof Array);
});

await check('shipart-silhouette', async () => {
    const env = makeEnv();
    const ST = env.ST;
    assert.equal(ST.hulls.LIST.length, 14);
    for (const h of ST.hulls.LIST) {
        for (const view of ['top', 'side', 'hero']) {
            const c = ST.shipArt.sprite(h.id, view, null);
            assert.ok(c.width > 0 && c.height > 0, h.id + view);
            const i = ST.shipArt.info(h.id, view);
            assert.equal(i.fallback, true);
            assert.equal(i.length, 2 * h.radius);
            assert.equal(i.cx, i.w / 2);
            assert.equal(i.hardpoints, null);
            assert.equal(i.engines, null);
            if (view === 'top') assert.equal(i.mpp, 2 * h.radius / 112);
            if (view === 'hero') assert.equal(i.mpp, null);
        }
    }
    assert.equal(ST.shipArt.sprite('nonsense', 'weird', { a: '#ff0000', b: '#00ff00', glow: '#0000ff' }).width, 128);
    const ctx = makeCtx();
    assert.equal(ST.shipArt.draw(ctx, 'mule', 'top', null, 100, 100, { rot: 1, length: 60, flash: 0.4 }), false);
    const di = ctx.calls.filter(c => c[0] === 'drawImage');
    assert.equal(di.length, 2);
    assert.ok(Math.abs(di[0][4] - 128 * 60 / 112) < 1e-9);
    assert.equal(ST.shipArt.draw({}, 'mule', 'top', null, 0, 0), false);
});

function manifestFor(extra = {}) {
    return {
        version: 1,
        ships: {
            sparrow: Object.assign({
                file: 'ship-sparrow.glb', mask: 'ship-sparrow-mask.webp', texture: 1024, length: 12, width: 8.9, height: 9,
                paints: [{ hsv: [0.07, 0.82, 0.9], rgb: '#e6792a' }, { hsv: [0.6, 0.7, 0.7], rgb: '#3657b3' }],
                engines: [[4, 5, 6, 0.5]], hardpoints: { primary: [[1, 2, 3]], secondary: [], turret: [[-2, 0, 7]] },
                sprites: {
                    top: { file: 'sparrow-top.webp', mask: 'sparrow-top-mask.webp', w: 64, h: 64, mpp: 0.2 },
                    side: { file: 'sparrow-side.webp', mask: 'sparrow-side-mask.webp', w: 64, h: 64, mpp: 0.2 },
                    hero: { file: 'sparrow-hero.webp', mask: 'sparrow-hero-mask.webp', w: 64, h: 64 }
                }
            }, extra)
        }
    };
}

await check('shipart-hardpoint-mapping', async () => {
    const env = makeEnv();
    const ST = env.ST;
    let manifest = null;
    ST.models = { manifest: () => manifest };
    const seen = [];
    ST.shipArt.onChange(id => seen.push(id));
    assert.equal(ST.shipArt.info('sparrow', 'top').fallback, true);
    manifest = manifestFor();
    assert.equal(ST.shipArt.info('sparrow', 'top').pending, true);
    await settle();
    assert.ok(seen.includes('*manifest'));
    await settle();
    const top = ST.shipArt.info('sparrow', 'top');
    assert.equal(top.fallback, false);
    assert.equal(top.mpp, 0.2);
    assert.equal(top.length, 12);
    assert.equal(top.width, 8.9);
    assert.deepEqual(J(top.hardpoints.primary), [[-1, 3]]);
    assert.deepEqual(J(top.hardpoints.turret), [[2, 7]]);
    assert.deepEqual(J(top.engines), [[-4, 6, 0.5]]);
    ST.shipArt.info('sparrow', 'side');
    ST.shipArt.info('sparrow', 'hero');
    await settle();
    const side = ST.shipArt.info('sparrow', 'side');
    assert.deepEqual(J(side.hardpoints.primary), [[-3, 2]]);
    assert.deepEqual(J(side.engines), [[-6, 5, 0.5]]);
    const hero = ST.shipArt.info('sparrow', 'hero');
    assert.equal(hero.hardpoints, null);
    assert.equal(hero.engines, null);
    assert.equal(hero.mpp, null);
    assert.ok(env.images.every(i => /^\/img\/startrader\/ships\/[a-z-]+\.webp\?v=dev$/.test(i.src)));
    const ctx = makeCtx();
    assert.equal(ST.shipArt.draw(ctx, 'sparrow', 'top', null, 10, 20, { scale: 5, rot: 0.5 }), true);
    const d = ctx.calls.filter(c => c[0] === 'drawImage')[0];
    assert.ok(Math.abs(d[2] + 32) < 1e-9 && Math.abs(d[4] - 64) < 1e-9);
    ST.models.manifest = () => manifestFor({ sprites: { top: { file: '../evil.webp', w: 1, h: 1, mpp: 1 } } });
    ST.shipArt.clear();
    assert.equal(ST.shipArt.info('sparrow', 'top').fallback, true);
});

await check('shipart-cache-cap', async () => {
    const env = makeEnv();
    const ST = env.ST;
    ST.models = { manifest: () => manifestFor() };
    const seen = [];
    ST.shipArt.onChange(id => seen.push(id));
    const lv = i => ({ a: '#' + (0x100000 + i * 0x010101).toString(16).slice(-6), b: '#336699', glow: '#ffffff' });
    ST.shipArt.sprite('sparrow', 'top', lv(0));
    await settle();
    ST.shipArt.sprite('sparrow', 'top', lv(0));
    await settle();
    const base = ST.shipArt.sprite('sparrow', 'top', null);
    assert.ok(base.width === 64);
    const got = [];
    for (let i = 0; i < 5; i++) got.push(ST.shipArt.sprite('sparrow', 'top', lv(i)));
    assert.equal(ST.shipArt.info('sparrow', 'top').pending, true);
    assert.equal(got[4], base, 'the 5th recolour in one frame is deferred');
    assert.ok(got[0] !== base && got[3] !== base);
    seen.length = 0;
    env.flushFrames();
    assert.ok(seen.includes('sparrow'));
    assert.notEqual(ST.shipArt.sprite('sparrow', 'top', lv(4)), base);
    const first = got[0];
    for (let i = 5; i < 52; i++) {
        ST.shipArt.sprite('sparrow', 'top', lv(i));
        env.flushFrames(3);
        env.t += 20;
    }
    const again = ST.shipArt.sprite('sparrow', 'top', lv(0));
    assert.notEqual(again, first, 'the oldest recoloured sprite was evicted');
});

// ---- prop art: the station rule, prop info, buoys, pictures ---------------------------------------------------
const realManifest = JSON.parse(fs.readFileSync(path.join(root, 'ui/3d/startrader/v1/manifest.json'), 'utf8'));
const ECOS = ['agri', 'mining', 'industrial', 'refinery', 'hightech', 'tourism', 'military', 'research', 'frontier', 'pirate_haven', 'unknown'];

await check('proprart-station-rule', async () => {
    const R = realManifest.stations;
    assert.equal(R.default, 'station-ring');
    const dockOf = (economy, clan = null) => ({ economy, clan });
    const rows = [];
    for (const eco of ECOS) {
        rows.push([{ kind: 'station', dock: dockOf(eco) }, R.economy[eco] || R.default]);
        rows.push([{ kind: 'asteroid', dock: dockOf(eco) }, R.economy[eco] || R.asteroid]);
        rows.push([{ kind: 'station', dock: dockOf(eco, 'g0-c1') }, R.clan]);
        rows.push([{ kind: 'asteroid', dock: dockOf(eco, 'g0-c1') }, R.clan]);
    }
    rows.push([{ kind: 'asteroid', dock: null }, R.asteroid], [{ kind: 'station', dock: null }, R.default], [{ kind: 'asteroid' }, R.asteroid]);
    rows.push([{ kind: 'terran', dock: dockOf('mining') }, R.economy.mining], [null, R.default], [undefined, R.default], [{}, R.default]);
    const run = env => rows.forEach(([b, want]) => assert.equal(env.ST.propArt.stationProp(b), want, JSON.stringify(b)));
    const before = makeEnv();
    run(before);                                   // the built-in copy of the rule, before the manifest is loaded
    const after = makeEnv();
    after.ST.models = { manifest: () => realManifest };
    run(after);                                    // the loaded manifest
    // an id the loaded manifest lacks is never returned: clan -> asteroid -> default -> station-ring
    const cut = drop => {
        const m = J(realManifest);
        drop.forEach(id => delete m.props[id]);
        const e = makeEnv();
        e.ST.models = { manifest: () => m };
        return e.ST.propArt;
    };
    let P = cut(['station-haven', 'station-military']);
    assert.equal(P.stationProp({ kind: 'station', dock: dockOf('x', 'g0-c1') }), 'station-dock');
    assert.equal(P.stationProp({ kind: 'station', dock: dockOf('military') }), 'station-dock');
    assert.equal(P.stationProp({ kind: 'station', dock: dockOf('agri') }), 'station-agri');
    P = cut(['station-haven', 'station-dock', 'station-ring']);
    assert.equal(P.stationProp({ kind: 'asteroid', dock: dockOf('x', 'g0-c1') }), 'station-ring');
    P = cut(Object.keys(realManifest.props));
    assert.equal(P.stationProp({ kind: 'station', dock: dockOf('mining') }), 'station-ring');
});

await check('proprart-info-and-rocks', async () => {
    const env = makeEnv();
    const P = env.ST.propArt;
    assert.equal(P.info('station-ring'), null, 'unknown before the manifest is loaded');
    env.ST.models = { manifest: () => realManifest };
    assert.equal(env.ST.shipArt.manifest(), realManifest);
    assert.equal(env.fetchCalls.length, 0, 'the manifest is not fetched a second time');
    const ids = Object.keys(realManifest.props).filter(k => k !== 'asteroids');
    assert.ok(ids.length >= 14);
    for (const id of ids) {
        const def = realManifest.props[id];
        const i = P.info(id);
        assert.ok(i, id);
        assert.equal(i.length, def.length);
        assert.equal(i.width, def.width);
        assert.equal(i.height, def.height);
        assert.equal(i.radius, def.radius || def.length / 2, id);
        const top = def.sprites.top;
        assert.deepEqual(J(i.top), { file: top.file, w: top.w, h: top.h, mpp: top.mpp });
        assert.ok(fs.existsSync(path.join(imgDir, 'ships', top.file)), top.file);
        assert.ok(Math.abs(top.h * top.mpp - def.length) / def.length < 0.02, id + ' picture height vs length');
        assert.ok(Math.abs(top.w * top.mpp - def.width) / def.width < 0.02, id + ' picture width vs width');
    }
    const rocks = realManifest.props.asteroids.rocks;
    assert.deepEqual(realManifest.props.asteroids.nodes, ['rock_0', 'rock_1', 'rock_2']);
    for (const node of realManifest.props.asteroids.nodes) {
        const i = P.info(node);
        assert.equal(i.length, rocks[node].length);
        assert.equal(i.radius, 1);
        assert.equal(i.top.file, rocks[node].top.file);
        assert.ok(fs.existsSync(path.join(imgDir, 'ships', i.top.file)));
    }
    for (const bad of ['asteroids', 'rock_3', 'nonsense', '', null, undefined, 7, '__proto__', 'constructor']) assert.equal(P.info(bad), null, String(bad));
    assert.equal(P.rockNode(0), 'rock_0');
    assert.equal(P.rockNode(4), 'rock_1');
    assert.equal(P.rockNode(299), 'rock_2');
    assert.equal(P.rockNode(-1), 'rock_2');
    assert.equal(makeEnv().ST.propArt.rockNode(7), 'rock_1', 'built-in node list before the manifest');
});

await check('proprart-belt-generator', async () => {
    const mk = () => { const e = makeEnv(); e.ST.models = { manifest: () => realManifest }; return e.ST.propArt; };
    const P = mk();
    const sys = { belt: { r0: 7000, r1: 8800 } };
    const info = { seed: 'belt-seed', g: 1, s: 4 };
    const all = (b, x, y, rad) => Array.from(b.cellsNear(x, y, rad)).flatMap(k => Array.from(b.rocks(k), r => J(r)));
    assert.equal(P.belt({ belt: null }, info), null);
    assert.equal(P.belt(sys, null), null);
    assert.equal(P.belt({ belt: { r0: 5, r1: 5 } }, info), null);
    const b = P.belt(sys, info);
    assert.equal(b.inner, 7000);
    assert.equal(b.outer, 8800);
    assert.equal(b.cell, 600);
    // same seed, system and radii: the same rocks, from a fresh module instance as well; a number seed equals its string
    const near = [7900, 0, 3000];
    const first = all(b, ...near);
    assert.ok(first.length > 40, 'rocks near the belt: ' + first.length);
    assert.deepEqual(all(mk().belt(sys, info), ...near), first);
    assert.deepEqual(all(mk().belt(sys, { seed: 'belt-seed', g: 1, s: 4 }), ...near), first);
    assert.deepEqual(all(mk().belt(sys, { seed: 77, g: 1, s: 4 }), ...near), all(mk().belt(sys, { seed: '77', g: 1, s: 4 }), ...near));
    assert.notDeepEqual(all(mk().belt(sys, { seed: 'belt-seed', g: 1, s: 5 }), ...near), first, 'another system, other rocks');
    // every rock lies in its own cell and in the belt; no rock appears in two cells; size, height, node and rate are in range
    const seen = new Set();
    const nodes = new Set();
    for (const key of b.cellsNear(0, 0, 9000)) {
        const [cx, cy] = key.split(',').map(Number);
        const list = b.rocks(key);
        assert.equal(b.rocks(key), list, 'cached per cell');
        list.forEach((r, i) => {
            assert.ok(r.x >= cx * 600 && r.x < (cx + 1) * 600 && r.y >= cy * 600 && r.y < (cy + 1) * 600, 'in its cell');
            const d = Math.hypot(r.x, r.y);
            assert.ok(d >= 7000 && d <= 8800, 'in the belt ' + d);
            assert.ok(r.r >= 4 && r.r <= 90 && r.z >= -400 && r.z <= -30 && r.spin >= 0.05 && r.spin <= 0.4 && r.rot >= 0 && r.rot < Math.PI * 2);
            assert.ok(['rock_0', 'rock_1', 'rock_2'].includes(r.node) && realManifest.props.asteroids.rocks[r.node], r.node);
            assert.ok(i === 0 || list[i - 1].r >= r.r, 'largest first');
            assert.equal(r.keep, i / list.length);
            const id = r.x.toFixed(6) + '/' + r.y.toFixed(6);
            assert.ok(!seen.has(id), 'duplicate rock');
            seen.add(id);
            nodes.add(r.node);
        });
    }
    assert.equal(nodes.size, 3);
    assert.ok(seen.size > 300 && seen.size < 1200, 'rocks in the belt: ' + seen.size);
    // a rock is in the cell the generator names it for, whatever the query: overlapping queries agree
    const a = Array.from(b.cellsNear(7900, 0, 2000));
    const c = Array.from(b.cellsNear(7900, 0, 3000));
    a.forEach(k => assert.ok(c.includes(k)));
    assert.deepEqual(Array.from(b.cellsNear(7900, 0, 2000)), a, 'stable order');
    // the tier subset: nested, the largest rock of every cell always stays, and the shares keep the old budgets in range
    const share = t => P.beltShare(t);
    assert.ok(share('low') < share('medium') && share('medium') <= share('high') && share('high') <= share('ultra') && share('ultra') === 1);
    assert.equal(share('nonsense'), 1);
    const subset = t => all(b, ...near).filter(r => r.keep < share(t));
    assert.ok(subset('low').length < first.length && subset('low').length > first.length / 4);
    const lowSet = new Set(subset('low').map(r => r.x));
    assert.ok(subset('low').every(r => subset('medium').some(m => m.x === r.x)), 'nested');
    assert.equal(subset('ultra').length, first.length);
    for (const key of b.cellsNear(0, 0, 9000)) { const list = b.rocks(key); if (list.length) assert.ok(list[0].keep < share('low'), 'largest stays'); }
    assert.ok(lowSet.size > 0);
    // thinning of a huge query is fixed and cheap
    const wide = b.cellsNear(0, 0, 30000, 100);
    assert.ok(wide.length > 0 && wide.length <= 150, 'thinned: ' + wide.length);
    assert.deepEqual(Array.from(b.cellsNear(0, 0, 30000, 100)), Array.from(wide));
    assert.equal(b.cellsNear(NaN, 0, 5).length, 0);
    // memo: the same belt object is shared by both views, another system replaces it
    assert.equal(P.belt(sys, info), b);
    // one budget table for both views; non-canonical cell keys give the cached list
    assert.ok(P.beltBudget('low') < P.beltBudget('medium') && P.beltBudget('medium') < P.beltBudget('high') && P.beltBudget('high') <= P.beltBudget('ultra'));
    assert.equal(P.beltBudget('nonsense'), P.beltBudget('ultra'));
    const k0 = b.cellsNear(7900, 0, 2000)[0];
    const [kx, ky] = k0.split(',').map(Number);
    assert.equal(b.rocks(kx + '.0,' + ky), b.rocks(k0), 'normalised key hits the cache');
    // 2D angle of the top picture = the 3D yaw seen from above
    assert.ok(Math.abs(P.topAngle(0) - Math.PI) < 1e-12 && Math.abs(P.topAngle(Math.PI / 2) - Math.PI / 2) < 1e-12);
});

await check('proprart-buoys', async () => {
    const P = makeEnv().ST.propArt;
    const sim = {
        bodies: [
            { id: 's', kind: 'star', x: 0, y: 0, r: 300 }, { id: 'g1', kind: 'gate', x: 6000, y: 8000, r: 200 },
            { id: 'p', kind: 'terran', x: 100, y: 0, r: 50 }, { id: 'g2', kind: 'gate', x: -3000, y: 0 }
        ]
    };
    const snap = JSON.stringify(sim);
    const a = P.buoys(sim);
    assert.equal(a.length, 4);
    assert.deepEqual(J(P.buoys(sim)), J(a), 'deterministic');
    assert.equal(JSON.stringify(sim), snap, 'pure');
    // first gate: direction (0.6, 0.8), buoys 1.6 * 200 to either side along (-0.8, 0.6)
    const eq = (x, y) => assert.ok(Math.abs(x - y) < 1e-9, x + ' vs ' + y);
    eq(a[0].x, 6000 - 0.8 * 320); eq(a[0].y, 8000 + 0.6 * 320);
    eq(a[1].x, 6000 + 0.8 * 320); eq(a[1].y, 8000 - 0.6 * 320);
    // the second gate has no radius: the 3D default of 160
    eq(Math.hypot(a[2].x + 3000, a[2].y), 1.6 * 160);
    eq(Math.hypot(a[3].x + 3000, a[3].y), 1.6 * 160);
    for (const b of [a[0], a[1]]) eq((b.x - 6000) * 0.6 + (b.y - 8000) * 0.8, 0);
    assert.deepEqual(J(P.buoys(null)), []);
    assert.deepEqual(J(P.buoys({})), []);
    assert.deepEqual(J(P.buoys({ bodies: [{ kind: 'gate', x: NaN, y: 0 }, null, { kind: 'terran', x: 1, y: 1 }] })), []);
    assert.equal(P.buoys({ bodies: [{ kind: 'gate', x: 0, y: 0, r: 100 }] }).length, 2, 'a gate on the star still gets two buoys');
});

await check('proprart-sprite-load-recolour', async () => {
    const env = makeEnv();
    const P = env.ST.propArt;
    env.ST.models = { manifest: () => realManifest };
    env.ST.shipArt.manifest();
    env.hold = true;
    const ids = ['station-ring', 'station-dock', 'station-haven', 'gate', 'derelict', 'station-agri'];
    ids.forEach(id => assert.equal(P.sprite(id), null));
    assert.equal(env.images.length, 3, 'at most three pictures load at a time');
    assert.equal(env.images[0].src, '/img/startrader/ships/station-ring-top.webp?v=dev');
    env.hold = false;
    env.images.slice().forEach(i => i.go());
    await settle();
    await settle();
    assert.equal(env.images.length, 6);
    ids.forEach(id => P.sprite(id));
    const base = P.sprite('station-ring');
    assert.ok(base && base.width === 64);
    assert.equal(P.sprite('station-ring'), base);
    // a livery on a prop with a mask: the plain picture first, then the recoloured one, cached per id and livery
    const lv = { a: '#3a8f4a', b: '#b03aa0', glow: '#ffffff' };
    assert.equal(P.sprite('station-ring', lv), base);
    await settle();
    assert.equal(P.sprite('station-ring', lv), base, 'the job runs on the next frame');
    env.flushFrames();
    const tint = P.sprite('station-ring', lv);
    assert.ok(tint && tint !== base);
    assert.equal(P.sprite('station-ring', Object.assign({}, lv)), tint, 'cached per livery');
    const lv2 = { a: '#112233', b: '#445566' };
    P.sprite('station-ring', lv2);
    env.flushFrames();
    const tint2 = P.sprite('station-ring', lv2);
    assert.ok(tint2 && tint2 !== tint && tint2 !== base);
    // a prop without a mask ignores the livery
    P.sprite('pod');
    await settle();
    const pod = P.sprite('pod');
    assert.ok(pod);
    assert.equal(P.sprite('pod', lv), pod);
    assert.equal(realManifest.props.pod.sprites.top.mask, undefined);
    // rocks load by node name
    P.sprite('rock_1');
    assert.ok(env.images.some(i => i.src.includes('/rock-1-top.webp?')));
    assert.equal(P.sprite('rock_9'), null);
    assert.equal(P.sprite('nonsense', lv), null);
    // draw: centred on (x, y), `length` pixels for the prop length, angle and alpha as given
    const ctx = makeCtx();
    assert.equal(P.draw(ctx, 'station-ring', 10, 20, { length: 220, angle: 0.5, alpha: 0.5 }), true);
    const d = ctx.calls.find(c => c[0] === 'drawImage');
    const top = realManifest.props['station-ring'].sprites.top;
    assert.ok(Math.abs(d[4] - top.w * top.mpp) < 1e-9 && Math.abs(d[5] - top.h * top.mpp) < 1e-9, 'size from metres: ' + d.slice(2));
    assert.ok(Math.abs(d[2] + d[4] / 2) < 1e-9);
    assert.ok(ctx.calls.some(c => c[0] === 'translate' && c[1] === 10 && c[2] === 20));
    assert.ok(ctx.calls.some(c => c[0] === 'rotate' && c[1] === 0.5));
    assert.ok(ctx.calls.some(c => c[0] === 'set:globalAlpha' && c[1] === 0.5));
    assert.equal(P.draw(makeCtx(), 'nonsense', 0, 0, {}), false);
    assert.equal(P.draw({}, 'station-ring', 0, 0, {}), false);
    assert.equal(P.draw(makeCtx(), 'gate', 0, 0, { length: 100 }), true);
    assert.equal(env.errors.length, 0);
});

await check('proprart-capsule', async () => {
    const env = makeEnv();
    const P = env.ST.propArt;
    const ev = { type: 'death', id: 1, pod: true, x: 100, y: -50, vx: 100, vy: 0 };
    const a = 40 * Math.PI / 180;
    // nose first along the last velocity turned 40 degrees to the left, 60 units per second
    const c0 = P.capsule(ev, 0);
    assert.ok(Math.abs(c0.x - 100) < 1e-9 && Math.abs(c0.y + 50) < 1e-9 && Math.abs(c0.angle - a) < 1e-9);
    const c1 = P.capsule(ev, 1);
    assert.ok(Math.abs(c1.x - (100 + 60 * Math.cos(a))) < 1e-9 && Math.abs(c1.y - (-50 + 60 * Math.sin(a))) < 1e-9);
    // the turn is relative to the velocity, not to +x
    const up = P.capsule({ pod: true, x: 0, y: 0, vx: 0, vy: 30 }, 0.5);
    assert.ok(Math.abs(up.angle - (Math.PI / 2 + a)) < 1e-9);
    // without velocity the heading stands in, then +x
    assert.ok(Math.abs(P.capsule({ pod: true, x: 0, y: 0, heading: 1 }, 0).angle - (1 + a)) < 1e-9);
    assert.ok(Math.abs(P.capsule({ pod: true, x: 0, y: 0 }, 0).angle - a) < 1e-9);
    // no capsule fitted, malformed events and a finished sequence give null
    assert.equal(P.capsule({ pod: false, x: 0, y: 0 }, 0.5), null);
    assert.equal(P.capsule(null, 0.5), null);
    assert.equal(P.capsule({ pod: true, x: NaN, y: 0 }, 0.5), null);
    assert.equal(P.capsule(ev, -0.1), null);
    assert.equal(P.capsule(ev, NaN), null);
    assert.ok(P.capsule(ev, P.CAPSULE_SECONDS) && P.capsule(ev, P.CAPSULE_SECONDS + 0.01) === null);
});

await check('proprart-onchange-clear-fail', async () => {
    const env = makeEnv();
    const P = env.ST.propArt;
    env.ST.models = { manifest: () => realManifest };
    env.ST.shipArt.manifest();
    const seen = [];
    const off = P.onChange(id => seen.push(id));
    assert.equal(typeof off, 'function');
    assert.equal(typeof P.onChange(null), 'function');
    P.sprite('mine');
    await settle();
    assert.deepEqual(seen, ['mine-top.webp']);
    off();
    off();
    P.sprite('buoy');
    await settle();
    assert.equal(seen.length, 1, 'unsubscribed');
    // clear drops everything; a stale load never lands
    env.hold = true;
    P.sprite('escape-pod');
    const stale = env.images[env.images.length - 1];
    P.clear();
    env.hold = false;
    stale.go();
    await settle();
    const n = env.images.length;
    assert.equal(P.sprite('escape-pod'), null);
    assert.equal(env.images.length, n + 1, 'requested again after clear');
    // a failing picture never throws and keeps the caller on its fallback
    env.fails = () => true;
    assert.equal(P.sprite('gate'), null);
    await settle();
    assert.equal(P.sprite('gate'), null);
    assert.equal(P.draw(makeCtx(), 'gate', 0, 0, { length: 100 }), false);
    assert.ok(env.warns.length >= 1);
    // no Image at all: still no throw
    const bare = makeEnv();
    bare.ST.models = { manifest: () => realManifest };
    bare.box.Image = undefined;
    assert.equal(bare.ST.propArt.sprite('gate'), null);
});

await check('art-options-callers', async () => {
    const env = await loaded({ a: sheetOf('a', 1, 1, 100, 50, [[10, 5, 60, 30, 10, 5]], 'event'), ic: sheetOf('ic', 1, 1, 8, 8, null, 'icon') });
    assert.equal(env.ST.art.draw(makeCtx(), 'a', 0, 0, 0, 200, 100), false);
    await settle();
    // fit 'cover' fills the box and clips to it, alpha is applied
    let ctx = makeCtx();
    assert.equal(env.ST.art.draw(ctx, 'a', 0, 5, 7, 200, 100, { fit: 'cover', alpha: 0.45, fallback: 'none' }), true);
    assert.deepEqual(ctx.calls.find(c => c[0] === 'drawImage').slice(2), [10, 5, 60, 30, 5 + 20, 7 + 10, 120, 60]);
    assert.ok(ctx.calls.some(c => c[0] === 'rect' && c[1] === 5 && c[2] === 7 && c[3] === 200 && c[4] === 100));
    assert.ok(ctx.calls.some(c => c[0] === 'clip'));
    assert.ok(ctx.calls.some(c => c[0] === 'set:globalAlpha' && c[1] === 0.45));
    // a tint goes through a multiplied copy
    ctx = makeCtx();
    assert.equal(env.ST.art.draw(ctx, 'a', 0, 0, 0, 100, 50, { tint: '#ff0000', fit: 'contain' }), true);
    assert.equal(ctx.calls.find(c => c[0] === 'drawImage')[1].tag, 'canvas', 'drawn from the tinted copy');
    // fallback 'none' draws nothing while a sheet is missing
    const quiet = makeCtx();
    assert.equal(env.ST.art.draw(quiet, 'ic', 0, 0, 0, 10, 10, { fallback: 'none' }), false);
    assert.equal(quiet.calls.length, 0);
    // onChange of the three painters returns an unsubscribe function
    const e2 = makeEnv();
    const ST = e2.ST;
    ST.models = { manifest: () => manifestFor() };
    for (const mod of [ST.art, ST.planetArt, ST.shipArt]) {
        assert.equal(typeof mod.onChange(() => {}), 'function');
        assert.equal(typeof mod.onChange(null), 'function');
    }
    const seen = [];
    const offShip = ST.shipArt.onChange(id => seen.push(id));
    const offShip2 = ST.shipArt.onChange(id => seen.push('b' + id));
    offShip2();
    ST.shipArt.info('sparrow', 'top');
    await settle();
    assert.ok(seen.includes('*manifest') && !seen.some(x => x.startsWith('b')));
    offShip();
    // thumbnails are canvases
    const t = ST.planetArt.thumb(body('terran', 5, { id: 'opt1' }), 48);
    assert.ok(t && t.width === 48 && t.height === 48 && typeof t.getContext === 'function');
    assert.equal(ST.planetArt.thumb(body('station', 1, { id: 'st1' }), 32).width, 32);
    // every canvas a caller may put into the page is an element, never an OffscreenCanvas
    {
        const isElement = c => !!c && c.tag === 'canvas' && typeof c.setAttribute === 'function';
        assert.ok(isElement(ST.planetArt.thumb(body('terran', 5, { id: 'opt1' }), 48)), 'thumb is an element');
        assert.ok(isElement(ST.planetArt.thumb(body('gas', 7, { id: 'opt2' }), 40)), 'unpainted thumb is an element');
        assert.ok(isElement(ST.planetArt.thumb(body('station', 1, { id: 'st1' }), 32)), 'station thumb is an element');
        for (const sz of [24, 56, 96]) assert.ok(isElement(ST.planetArt.thumb(body('desert', 11, { id: 'opt3' }), sz)), 'thumb ' + sz);
        const tex = ST.planetArt.texture(body('terran', 5, { id: 'opt1' }), 64);
        if (tex) assert.ok(isElement(tex.map), 'texture map is an element');
        const spr = ST.shipArt.sprite('sparrow', 'top');
        if (spr) assert.ok(isElement(spr), 'ship sprite is an element');
        const pspr = ST.propArt.sprite('station-ring');
        if (pspr) assert.ok(isElement(pspr), 'prop sprite is an element');
        assert.equal(env.offscreen, 0, 'no OffscreenCanvas is created while a document exists');
    }
    // ship pictures: info carries the hardpoints (picture axes, metres), mpp and the centre; draw takes fit {w, h}
    await settle();
    const inf = ST.shipArt.info('sparrow', 'top');
    assert.equal(inf.mpp, 0.2);
    assert.equal(inf.cx, 32);
    assert.equal(inf.cy, 32);
    assert.deepEqual(J(inf.hardpoints.primary), [[-1, 3]]);
    for (const fit of [{ w: 100, h: 50 }, [100, 50]]) {
        const c = makeCtx();
        assert.equal(ST.shipArt.draw(c, 'sparrow', 'top', null, 0, 0, { fit }), true);
        const d = c.calls.find(x => x[0] === 'drawImage');
        assert.ok(Math.abs(d[4] - 50) < 1e-9 && Math.abs(d[5] - 50) < 1e-9, 'largest size that fits: ' + d.slice(2));
    }
});

// ---- portraits -----------------------------------------------------------------------------------------------
await check('portraits-fallback-species', async () => {
    const env = makeEnv();
    const ST = env.ST;
    const bySpecies = {};
    for (const [id, c] of Object.entries(ST.species.CHARACTERS)) if (!bySpecies[c.species]) bySpecies[c.species] = id;
    const species = Object.keys(bySpecies);
    assert.equal(species.length, 10);
    for (const sp of species) {
        for (let mood = 0; mood < 4; mood++) {
            const ctx = makeCtx();
            assert.equal(ST.portraits.draw(ctx, bySpecies[sp], ST.portraits.MOODS[mood], 100, 200, 120), false);
            assert.ok(ctx.calls.length > 5);
        }
        for (const framing of ['bust', 'head', 'thumb', 'card']) {
            const p = ST.portraits.create({ charId: bySpecies[sp], mood: 'pleased', framing, size: 100, label: 'x' });
            assert.equal(p.root.attrs['data-fallback'], '1');
            assert.equal(p.root.attrs['data-framing'], framing);
            assert.equal(p.root.attrs['data-mood'], 'pleased');
            p.dispose();
        }
    }
    assert.equal(ST.portraits.draw({}, 'zz', 0, 0, 0, 10), false);
    const odd = ST.portraits.create({ charId: 'unknown-char', species: 'nonsense' });
    assert.equal(odd.root.attrs['data-fallback'], '1');
    odd.dispose();
});

await check('portraits-talk-alternates', async () => {
    const calc = Object.create(Math);
    calc.random = () => 0.9;
    for (const reduced of [false, true]) {
        const env = makeEnv({ Math: calc });
        const ST = env.ST;
        const frames = [];
        ST.art = { draw: (c, id, idx) => { frames.push(idx); return false; }, onChange: () => () => {}, sheet: () => null, frame: () => null };
        const p = ST.portraits.create({ charId: 'm-human-1', mood: 'pleased', reducedMotion: () => reduced });
        assert.equal(frames.at(-1), 2);
        frames.length = 0;
        p.talk(true);
        env.advance(150 * 4);
        if (reduced) assert.deepEqual(frames, [1]);
        else assert.deepEqual(frames, [1, 2, 1, 2, 1]);
        frames.length = 0;
        p.talk(false);
        assert.deepEqual(frames, [2]);
        env.advance(1000);
        assert.deepEqual(frames, [2]);
        frames.length = 0;
        p.talk(300);
        env.advance(600);
        assert.equal(frames.at(-1), 2);
        assert.equal(env.timers.length, 0);
        p.talk(true);
        p.dispose();
        assert.equal(env.timers.length, 0);
    }
});

// decision E1: one sky colour source for both views
await check('sky-palette-final-colours', async () => {
    const ST = loadCore(['sky-palette']);
    const sp = ST.skyPalette;
    assert.equal(typeof sp.of, 'function');
    const hue = (c) => sp.hueOf(c);
    const gap = (a, b) => { const d = Math.abs(a - b) % 360; return d > 180 ? 360 - d : d; };
    const sat = (c) => (Math.max(...c) - Math.min(...c)) / Math.max(...c, 1);
    // the four galaxies of the first browser rounds: palette in, final colours out
    const pals = {
        ANDROMEDA: { a: '#dd3c7e', b: '#d23b2d', c: '#d9b98c', sky: '#1a0a10' },
        POLARIS: { a: '#3c6edd', b: '#d24b2d', c: '#c18cd9', sky: '#0a0f1a' },
        VEGA: { a: '#dd993c', b: '#3a2dd2', c: '#acd98c', sky: '#1a130a' },
        ORION: { a: '#4f3cdd', b: '#6cd22d', c: '#d98cd0', sky: '#0c0a1a' }
    };
    Object.entries(pals).forEach(([name, pal]) => {
        const r = sp.of(pal);
        assert.deepEqual(J(sp.of(pal)), J(r), name + ' is deterministic');
        ['base', 'cool', 'warm', 'third'].forEach((k) => {
            assert.equal(r[k].length, 3, name + ' ' + k);
            r[k].forEach((v) => assert.ok(Number.isInteger(v) && v >= 0 && v <= 255, name + ' ' + k + ' ' + v));
        });
        assert.ok(Math.max(...r.base) <= 40 && r.base[2] >= r.base[0] * 0.5, name + ' base is a deep blue-black');
        assert.equal(Math.max(...r.cool), 255, name + ' cool carries full value (the views scale it)');
        assert.ok(sat(r.cool) >= 0.6, name + ' cool reads as colour, not grey: ' + sat(r.cool));
        assert.ok(sat(r.warm) >= 0.5, name + ' warm reads as colour');
        assert.ok(gap(hue(r.third), hue(r.cool)) <= 12, name + ' third stays a wash of the cool hue');
    });
    // the cool colour keeps the palette hue where the palette has a blue-ish one
    assert.ok(gap(hue(sp.of(pals.POLARIS).cool), 225) < 12);
    // olive and yellow-green palettes lean towards blue instead of turning to mud
    const olive = sp.of({ a: '#8a9a3a', b: '#8a9a3a', c: '#8a9a3a', sky: '#05060a' });
    assert.ok(gap(hue(olive.cool), 225) < gap(hue([138, 154, 58]), 225), 'a yellow-green palette is pulled towards blue');
    // no warm hue in the palette: the hot cores still lean to amber
    const cold = sp.of({ a: '#3c6edd', b: '#3a5fd0', c: '#5a50dd', sky: '#05060a' });
    assert.ok(gap(hue(cold.warm), 32) <= 24, 'warm leans to amber: ' + hue(cold.warm));
    // broken input never throws
    [null, undefined, {}, { a: 'nope' }, { a: '#12', sky: 5 }].forEach((p) => {
        const r = sp.of(p);
        assert.equal(r.cool.length, 3);
    });
});

// ---- final round: shared helpers, info cache, mask retry, tint cache ----------------------------------------------
await check('shipart-shared-helpers', async () => {
    const A = makeEnv().ST.shipArt;
    assert.deepEqual(J(A.DAMAGE), { smoke: 0.5, heavy: 0.25 });
    for (const id of [0, 1, 7, 41, 1234]) {
        for (const t of [0, 10, 123.5]) {
            const want = t * 0.12 + ((id * 2.399963) % 6.283185);
            assert.ok(Math.abs(A.wreckSpin({ id }, t) - want) < 1e-12, 'wreckSpin ' + id + ' ' + t);
        }
    }
    // ten seconds later the wreck has turned by 1.2 rad more
    assert.ok(Math.abs(A.wreckSpin({ id: 9 }, 10) - A.wreckSpin({ id: 9 }, 0) - 1.2) < 1e-12);
    assert.deepEqual(J(A.blastOf(19.99)), { big: false, scale: 3.5 });
    assert.deepEqual(J(A.blastOf(20)), { big: true, scale: 4.5 });
    assert.deepEqual(J(A.blastOf(60)), { big: true, scale: 4.5 });
    assert.equal(A.stanceColor('hostile'), '#ff5b45');
    assert.equal(A.stanceColor('neutral'), '#ffcf6e');
    assert.equal(A.stanceColor('friendly'), '#64e0a0');
    assert.equal(A.stanceColor('whatever'), '#ffcf6e');
    assert.equal(A.stanceColor(undefined), '#ffcf6e');
    assert.equal(A.stanceColor('constructor'), '#ffcf6e');
});

await check('shipart-info-cache', async () => {
    const env = makeEnv();
    const ST = env.ST;
    const man = manifestFor();
    ST.models = { manifest: () => man };
    ST.shipArt.info('sparrow', 'top');
    await settle();
    await settle();
    const a = ST.shipArt.info('sparrow', 'top');
    assert.equal(a.fallback, false);
    assert.equal(a.pending, false);
    assert.equal(ST.shipArt.info('sparrow', 'top'), a, 'a finished record is built once');
    assert.notEqual(ST.shipArt.info('sparrow', 'side'), a);
    // anything that changes (a picture, a mask, the manifest) drops it
    ST.shipArt.clear();
    ST.shipArt.info('sparrow', 'top');
    await settle();
    await settle();
    const b = ST.shipArt.info('sparrow', 'top');
    assert.notEqual(b, a);
    assert.deepEqual(J(b), J(a));
    // a silhouette is never cached: it turns into the real picture as soon as that is there
    const fresh = makeEnv();
    fresh.ST.models = { manifest: () => null };
    const s1 = fresh.ST.shipArt.info('sparrow', 'top');
    assert.equal(s1.fallback, true);
    assert.notEqual(fresh.ST.shipArt.info('sparrow', 'top'), s1);
});

await check('art-canvases-read-often-are-cpu-backed', async () => {
    /* Chrome warns "Multiple readback operations using getImageData are faster with the willReadFrequently attribute":
       a canvas whose pixels are read back more than once (the base picture of every livery change) must say so. */
    const env = makeEnv();
    const ST = env.ST;
    ST.models = { manifest: () => realManifest };
    ST.shipArt.manifest();
    const reads = (c) => { const g = c.getContext(); return g.calls.filter((k) => k[0] === 'getImageData').length; };
    const liveries = [{ a: '#3a8f4a', b: '#b03aa0', glow: '#ffffff' }, { a: '#112233', b: '#445566', glow: '#ffffff' }, { a: '#aa5522', b: '#2255aa', glow: '#ffffff' }];
    ST.shipArt.sprite('sparrow', 'top', null);
    ST.propArt.sprite('station-ring');
    await settle();
    await settle();
    for (const lv of liveries) {
        ST.shipArt.sprite('sparrow', 'top', lv);
        ST.propArt.sprite('station-ring', lv);
        await settle();
        env.flushFrames(3);
    }
    const often = env.canvasList.filter((c) => reads(c) >= 2);
    assert.ok(often.length >= 2, 'a ship base picture and a prop base picture are read back once per livery (found ' + often.length + ')');
    for (const c of often) assert.ok(c.ctxOpts.some((o) => o && o.willReadFrequently === true), 'a canvas that is read ' + reads(c) + ' times needs { willReadFrequently: true }');
});

await check('shipart-mask-retry', async () => {
    const env = makeEnv();
    const ST = env.ST;
    const man = manifestFor();
    ST.models = { manifest: () => man };
    env.fails = (src) => env.maskFails && /mask/.test(src);
    env.maskFails = true;
    const lv = { a: '#33aa55', b: '#224488', glow: '#ffffff' };
    const masks = () => env.images.filter((i) => /top-mask/.test(i.src)).length;
    ST.shipArt.sprite('sparrow', 'top', lv);
    await settle();
    await settle();
    ST.shipArt.sprite('sparrow', 'top', lv);
    await settle();
    assert.equal(masks(), 1, 'one request so far');
    const base = ST.shipArt.sprite('sparrow', 'top', null);
    assert.equal(ST.shipArt.sprite('sparrow', 'top', lv), base, 'no recolour without the mask');
    // not again at once ...
    env.t += 5000;
    ST.shipArt.sprite('sparrow', 'top', lv);
    await settle();
    assert.equal(masks(), 1, 'not before the retry delay');
    // ... but once the delay is over and the network is back, the faction colours come
    env.t += 20000;
    env.maskFails = false;
    ST.shipArt.sprite('sparrow', 'top', lv);
    await settle();
    await settle();
    assert.equal(masks(), 2, 'asked again after the delay');
    ST.shipArt.sprite('sparrow', 'top', lv);
    env.flushFrames(3);
    const tinted = ST.shipArt.sprite('sparrow', 'top', lv);
    assert.notEqual(tinted, base, 'the livery is applied after the retry');
});

await check('art-tint-key-ignores-size', async () => {
    const env = await loaded({ a: sheetOf('a', 1, 1, 100, 50, [[10, 5, 60, 30, 10, 5]], 'event') });
    assert.equal(env.ST.art.draw(makeCtx(), 'a', 0, 0, 0, 100, 50), false);
    await settle();
    const ctx = makeCtx();
    assert.equal(env.ST.art.draw(ctx, 'a', 0, 0, 0, 100, 50, { tint: '#c9b8ff' }), true);
    const made = env.canvases;
    // the same picture eased through ten sizes makes no further copy
    for (let i = 0; i < 10; i++) env.ST.art.draw(ctx, 'a', 0, 0, 0, 20 + i * 7, 10 + i * 3.5, { tint: '#c9b8ff' });
    assert.equal(env.canvases, made, 'no tinted copy per size');
    const calls = ctx.calls.filter((c) => c[0] === 'drawImage');
    assert.equal(calls[0][1].width, 60, 'the copy has the frame size');
    const last = calls[calls.length - 1];
    assert.ok(last[1].tag === 'canvas' && last[8] !== calls[0][8], 'and is drawn scaled');
});

await check('art-file-lines', async () => {
    for (const f of ['art', 'portraits', 'planet-pixels', 'planet-art', 'ship-art', 'prop-art']) {
        const text = fs.readFileSync(path.join(appDir, f + '.js'), 'utf8');
        assert.ok(text.split('\n').length < 1000, f);
        assert.ok(!/\.innerHTML|insertAdjacentHTML|document\.write|\beval\(|new Function|import\(|https?:\/\//.test(text), f + ' forbidden api');
        assert.equal(/fetch\(/.test(text), f === 'art', f + ' fetch');
    }
});

process.exit(failed ? 1 : 0);
