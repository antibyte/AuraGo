// StarTrader WP-F suite: app shell, flow, hub, market, the kit of WP-F1 and the stylesheets.
// Usage: node scripts/test-startrader-ui.mjs [--allow-missing]
// A check whose files are not on disk yet prints PENDING with --allow-missing and fails without it.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { execFileSync } from 'node:child_process';
import { APP_DIR, ROOT_DIR, loadInto } from './startrader-test-kit.mjs';

const allowMissing = process.argv.includes('--allow-missing');
const F_JS = ['ui-kit-text', 'ui-kit', 'ui-kit-icons', 'flow-space-view', 'flow-space-loading', 'flow-space-actions', 'flow-space-audio', 'flow-space', 'flow-keys', 'flow-logic', 'flow', 'app', 'screens-title', 'screens-menus', 'screens-hub', 'screens-market'];
const F_OWN = ['flow-space-view', 'flow-space-loading', 'flow-space-actions', 'flow-space-audio', 'flow-space', 'flow-keys', 'flow-logic', 'flow', 'app', 'screens-hub', 'screens-market'];
const REAL_CORE = ['core', 'rng', 'names', 'data-goods', 'data-hulls', 'data-equipment', 'data-species', 'galaxy', 'galaxy-layout',
    'galaxy-attrs', 'galaxy-routes', 'factions', 'diplomacy', 'ships', 'economy', 'economy-trade', 'events', 'npc', 'player',
    'player-services', 'law', 'missions-data', 'missions-gen', 'missions', 'missions-spawn', 'dialogue-data', 'dialogue-data-port',
    'dialogue-vars', 'dialogue', 'sim', 'sim-flight', 'sim-weapons', 'sim-weapons-hit', 'sim-ai', 'sim-ai-roles', 'sim-traffic',
    'sim-hails', 'sim-travel', 'world', 'course', 'save-clamp', 'save'];
const KIT = ['ui-kit-text', 'ui-kit', 'ui-kit-icons'];
const CSS_BASE = 'ui/css/desktop-app-startrader.css';
const CSS_HUB = 'ui/css/desktop-app-startrader-hub.css';

const jsPath = (n) => path.join(ROOT_DIR, APP_DIR, n + '.js');
const has = (token) => {
    if (token.startsWith('css:')) return fs.existsSync(path.join(ROOT_DIR, token.slice(4)));
    if (token.startsWith('json:')) return fs.existsSync(path.join(ROOT_DIR, 'assets/startrader/i18n/en', token.slice(5) + '.json'));
    return fs.existsSync(jsPath(token));
};
const read = (n) => fs.readFileSync(jsPath(n), 'utf8');
const readRel = (rel) => fs.readFileSync(path.join(ROOT_DIR, rel), 'utf8');
let passed = 0;
let pendingCount = 0;

async function run(name, files, fn) {
    const absent = files.filter((f) => !has(f));
    if (absent.length) {
        if (allowMissing) {
            pendingCount += 1;
            console.log('PENDING ' + name + ' (missing ' + absent.join(', ') + ')');
            return;
        }
        console.log('FAIL ' + name + ': missing ' + absent.join(', '));
        process.exit(1);
    }
    try {
        await fn();
    } catch (err) {
        console.log('FAIL ' + name);
        console.log(err && err.stack ? err.stack : String(err));
        process.exit(1);
    }
    passed += 1;
    console.log('PASS ' + name);
}

// ---- fake DOM, timers and animation frames ------------------------------------------------------------------------------

function makeEnv({ dom = true, intl = true } = {}) {
    const clock = { now: 0, id: 0, timers: new Map() };
    const raf = { queue: [], id: 0 };
    const g = { console };
    if (intl) g.Intl = Intl;
    g.AbortController = AbortController;
    g.setTimeout = (fn, ms) => {
        clock.id += 1;
        clock.timers.set(clock.id, { at: clock.now + (ms || 0), fn });
        return clock.id;
    };
    g.clearTimeout = (id) => { clock.timers.delete(id); };
    g.requestAnimationFrame = (fn) => {
        raf.id += 1;
        raf.queue.push({ id: raf.id, fn });
        return raf.id;
    };
    g.cancelAnimationFrame = (id) => { raf.queue = raf.queue.filter((r) => r.id !== id); };
    if (dom) {
        class FEl {
            constructor(tag) {
                Object.assign(this, { tagName: String(tag).toUpperCase(), childNodes: [], parentNode: null, attrs: new Map(), dataset: {}, cls: new Set(), listeners: [], nodeType: 1, disabled: false, tabIndex: -1 });
                this.style = { values: {}, setProperty(k, v) { this.values[k] = v; } };
            }
            get children() { return this.childNodes.filter((n) => n.nodeType === 1); }
            get firstElementChild() { return this.children[0] || null; }
            get nextElementSibling() { const sib = this.parentNode ? this.parentNode.children : []; return sib[sib.indexOf(this) + 1] || null; }
            get className() { return Array.from(this.cls).join(' '); }
            set className(v) { this.cls = new Set(String(v).split(/\s+/).filter(Boolean)); }
            get classList() {
                const s = this.cls;
                const toggle = (c, f) => {
                    const on = f === undefined ? !s.has(c) : !!f;
                    if (on) s.add(c); else s.delete(c);
                    return on;
                };
                return { add: (...c) => c.forEach((x) => s.add(x)), remove: (...c) => c.forEach((x) => s.delete(x)), contains: (c) => s.has(c), toggle };
            }
            get hidden() { return this.attrs.has('hidden'); }
            set hidden(v) { if (v) this.attrs.set('hidden', ''); else this.attrs.delete('hidden'); }
            get textContent() { return this.childNodes.map((n) => (n.nodeType === 3 ? n.data : n.textContent)).join(''); }
            set textContent(v) { this.childNodes.forEach((n) => { n.parentNode = null; }); this.childNodes = String(v) === '' ? [] : [{ nodeType: 3, data: String(v), parentNode: this }]; }
            get isConnected() { let n = this; while (n.parentNode) n = n.parentNode; return n === this.ownerDocument.body; }
            get clientWidth() { return 900; }
            get clientHeight() { return 600; }
            setAttribute(k, v) { if (k === 'class') this.className = v; else this.attrs.set(k, String(v)); }
            getAttribute(k) { return k === 'class' ? this.className : (this.attrs.has(k) ? this.attrs.get(k) : null); }
            removeAttribute(k) { this.attrs.delete(k); }
            appendChild(n) {
                if (n.parentNode && n.parentNode.removeChild) n.parentNode.removeChild(n);
                n.parentNode = this;
                this.childNodes.push(n);
                return n;
            }
            removeChild(n) {
                const i = this.childNodes.indexOf(n);
                if (i >= 0) this.childNodes.splice(i, 1);
                n.parentNode = null;
                return n;
            }
            replaceChildren(...nodes) {
                this.childNodes.slice().forEach((n) => this.removeChild(n));
                nodes.flat().forEach((n) => { if (n !== null && n !== undefined && n !== '') this.appendChild(typeof n === 'string' ? { nodeType: 3, data: n, parentNode: null } : n); });
            }
            remove() { if (this.parentNode) this.parentNode.removeChild(this); }
            contains(n) { for (let x = n; x; x = x.parentNode) if (x === this) return true; return false; }
            closest(sel) { for (let x = this; x; x = x.parentNode) if (x.cls && x.cls.has(sel.slice(1))) return x; return null; }
            querySelectorAll(sel) {
                const out = [];
                const m = /^\[([a-z-]+)="([^"]*)"\]$/.exec(sel);
                const walk = (n) => n.children.forEach((c) => {
                    if (m ? c.getAttribute(m[1]) === m[2] : (sel[0] === '.' ? c.cls.has(sel.slice(1)) : c.tagName.toLowerCase() === sel)) out.push(c);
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
            dispatchEvent(ev) {
                ev.target = ev.target || this;
                for (let n = this; n; n = n.parentNode) (n.listeners || []).filter((l) => l.type === ev.type).forEach((l) => l.fn(ev));
                return !ev.defaultPrevented;
            }
            focus() { this.ownerDocument.activeElement = this; }
            getContext() { return new Proxy({}, { get: (t, k) => (k in t ? t[k] : () => ({ width: 0 })), set: (t, k, v) => { t[k] = v; return true; } }); }
        }
        const doc = {
            hidden: false, activeElement: null, documentElement: { lang: 'en' }, listeners: [],
            createElement(tag) { const n = new FEl(tag); n.ownerDocument = doc; return n; },
            createTextNode(data) { return { nodeType: 3, data, parentNode: null }; },
            addEventListener(type, fn) { this.listeners.push({ type, fn }); }
        };
        doc.body = doc.createElement('body');
        g.document = doc;
        g.FEl = FEl;
    }
    g.performance = { now: () => clock.now };
    const ctx = vm.createContext(g);
    const env = {
        ctx, g, clock, ST: () => ctx.StarTrader,
        load(mods) { return loadInto(ctx, mods); },
        frame(ms) {
            clock.now += ms;
            const due = Array.from(clock.timers.entries()).filter(([, t]) => t.at <= clock.now).sort((a, b) => a[1].at - b[1].at);
            due.forEach(([id, t]) => { if (clock.timers.delete(id)) t.fn(); });
            raf.queue.splice(0).forEach((r) => r.fn(clock.now));
        },
        frames(n, ms = 1000 / 60) { for (let i = 0; i < n; i++) env.frame(ms); },
        advance(ms) {
            const end = clock.now + ms;
            while (clock.now < end) env.frame(Math.min(50, end - clock.now));
        },
        run(code) { return vm.runInContext(code, ctx); }
    };
    return env;
}

const settle = () => new Promise((r) => setImmediate(r));
const settleN = async (n = 6) => { for (let i = 0; i < n; i++) await settle(); };

// ---- stub world for the flow checks --------------------------------------------------------------------------------------

function stubHarness(opts = {}) {
    const env = makeEnv();
    env.load((opts.real ? REAL_CORE : ['core', 'rng']).concat(['music-tracks', 'flow-space-view', 'flow-space-loading', 'flow-space-actions', 'flow-space-audio', 'flow-space', 'flow-keys', 'flow-logic', 'flow']));
    const ST = env.ST();
    const log = { advance: [], order: [], shows: [], toasts: [], modes: [], loops: [], plays: [], setSystem: 0, msgs: [], errors: [] };
    const doc = env.g.document;
    const mkLayer = (cls) => { const n = doc.createElement('div'); n.className = cls; doc.body.appendChild(n); return n; };
    const layers = {};
    ['stage', 'hud', 'screen', 'overlay', 'music', 'modal', 'toast'].forEach((k) => { layers[k] = mkLayer('stt-' + k); });
    const rootEl = doc.createElement('div');
    doc.body.appendChild(rootEl);
    const kit = {
        el: (tag, props, kids) => {
            const n = doc.createElement(tag);
            if (props && props.className) n.className = Array.isArray(props.className) ? props.className.filter(Boolean).join(' ') : props.className;
            if (props && props.text !== undefined) n.textContent = props.text;
            [].concat(kids || []).forEach((k) => { if (k && typeof k === 'object') n.appendChild(k); });
            return n;
        },
        toast: (ref, o) => { log.toasts.push([typeof ref === 'string' ? ref : ref.key, typeof o === 'string' ? o : (o && o.tone) || 'info']); },
        confirm: () => Promise.resolve(true),
        panel: (p) => { const r = doc.createElement('div'); [].concat((p && p.children) || []).forEach((c) => r.appendChild(c)); return { root: r }; },
        modalOpen: () => false
    };
    const texts = { t: (k) => k, fill: (k) => k, text: (r) => (r && r.key) || String(r || '') };
    const settings = ST.flow.settings.sanitize({});
    let active = true;
    const sfx = { play: (n) => log.plays.push(n), loop: (n) => { log.loops.push(n); return { set() {}, stop() {} }; }, suspend() {}, resume() {}, setVolume() {}, setMuted() {} };
    const music = { setSituation: () => true, setVolume() {}, setMuted() {}, suspend() {}, resume() {}, state: () => ({ state: 'playing' }) };
    const storage = ST.flow.storage(null);
    const controller = new AbortController();
    const appCtx = {
        root: rootEl, layers, shell: {}, texts, kit, fmt: {}, locale: 'en', settings, saveSettings() {}, storage, signal: controller.signal,
        isActive: () => active, reduced: () => !!opts.reduced, sfx, music, portraits: null, now: () => env.clock.now,
        onError: (err, where) => log.errors.push(where + ': ' + (err && err.message ? err.message : err))
    };
    // screens
    const screens = {};
    let tabNow = 'market';
    ST.screens = {};
    ['title', 'newgame', 'hub', 'victory', 'gameover', 'pause', 'load', 'settings', 'help', 'comm', 'map', 'status'].forEach((name) => {
        ST.screens[name] = {
            create() {
                const s = {
                    root: doc.createElement('section'), name,
                    show(p) { if (p && p.tab) tabNow = p.tab; log.shows.push([name, p]); }, hide() { log.shows.push([name + '.hide']); }, refresh() {}, dispose() {},
                    current: () => tabNow
                };
                screens[name] = s;
                return s;
            }
        };
    });
    // core stubs, skipped when the real core is loaded
    const state = { landResult: null, deathRes: { outcome: 'dead', dock: null, lostCargo: 0, fee: 0 }, jumpResult: null };
    const dock = { id: 'g0-s0-b1', name: 'Port', services: {}, kind: 'station', tech: 5 };
    const player = { id: 1, x: 0, y: 0, vx: 0, vy: 0, hp: 10, ctl: { thrust: 0, boost: false }, mounts: [] };
    if (!opts.real) {
        const newWorld = (d) => ({
            v: 1, seed: 'seed', day: 3200, player: { name: 'T', credits: 1000, ship: { hull: 'sparrow', fuel: 5 }, passes: { gate: false }, cargo: {} },
            loc: { g: 0, s: 0, dock: dock.id, pos: null }, settings: { difficulty: d || 'normal' }, flags: {}, news: [], log: [], merchants: {}
        });
        ST.world = {
            K: { SECONDS_PER_DAY: 144 },
            create: (o) => newWorld(o.difficulty),
            galaxy: () => ({ name: 'G', palette: { a: '#111111', b: '#222222', c: '#333333', sky: '#000000' } }),
            system: () => ({ name: 'Sys' }), dock: (w) => (w.loc.dock ? dock : null), diplo: () => ({}), summary: () => ({}),
            advance: (w, d) => { log.advance.push(d); log.order.push('advance'); },
            launch: (w) => { w.loc.dock = null; log.order.push('launch'); return { ok: true, from: dock.id }; },
            land: (w, sim, id) => {
                log.order.push('land');
                if (state.landResult) return state.landResult;
                w.loc.dock = id;
                return { ok: true, dock: id };
            },
            jump: (w, sim, toS) => { log.order.push('jump'); w.loc.s = toS; return state.jumpResult || { ok: true }; },
            gateJump: (w) => { log.order.push('jump'); w.loc.g = 1; w.loc.s = 0; return { ok: true }; },
            death: (w, sim) => { log.order.push('death'); return state.deathRes; }
        };
        let simCount = 0;
        ST.sim = {
            C: { GATE_RANGE: 600, GATE_SPEED: 120 },
            create: (w, o) => { simCount += 1; return { id: simCount, tick: 0, speed: 1, playerId: 1, ents: [player], bodies: [], shots: [], pods: [], hail: null, end: null, nav: null, jump: null, alert: 0, cruise: false, autopilot: false, events: [], opts: o }; },
            step: (sim) => { sim.tick += 1; if (sim.script) sim.script(sim); },
            drain: (sim) => sim.events.splice(0), player: () => player, ent: (sim, id) => sim.ents.find((e) => e.id === id) || null,
            resume: (sim) => { sim.end = null; }, setNav() { return {}; }, setAutopilot: () => ({ ok: true }), toggleCruise: () => ({ ok: true }),
            setSpeed: () => ({ ok: true }), massLocked: () => false, hail: () => ({ ok: true }), requestDock: () => ({ ok: true }),
            requestJump: () => ({ ok: true }), board: () => ({ ok: true }), cycleTarget: (sim, mode) => { log.modes.push(mode); return 0; },
            spawn: () => ({ id: 9 })
        };
        const slotKey = (slot) => 'aurago.desktop.startrader.save.' + slot + '.v1';
        ST.save = {
            slots: (st) => ['auto', '1', '2', '3'].map((slot) => { const raw = st.get(slotKey(slot)); return raw ? { slot, exists: true, savedAt: JSON.parse(raw).savedAt, name: 'T' } : { slot, exists: false }; }),
            write: (st, slot, w, o) => { st.set(slotKey(slot), JSON.stringify({ world: w, savedAt: o.now })); return { ok: true }; },
            read: (st, slot) => { const raw = st.get(slotKey(slot)); return raw ? { ok: true, world: JSON.parse(raw).world } : { ok: false }; },
            remove: (st, slot) => { st.remove(slotKey(slot)); return true; }
        };
        ST.galaxy = { dockables: () => [dock] };
        ST.course = { get: () => null, nextHop: () => null, step: () => 'none' };
        ST.missions = { SIM_TYPES: ['kill', 'explode', 'board', 'dock', 'jumpout', 'crime'], onEvent: () => ({ changed: [], msgs: [] }), watch: () => ({ specs: [], msgs: [] }) };
        ST.law = { onSimEvent: () => [] };
        ST.dialogue = { open: () => ({ id: 'c' }), close: (w, sim) => { log.order.push('dialogue.close:' + (sim ? 'sim' : 'null')); return []; } };
        ST.simHails = { applyAll: () => { log.order.push('applyAll'); return { ok: true }; } };
    }
    // presentation stubs
    const inputHandlers = {};
    ST.input = {
        ACTIONS: Object.keys(ST.flow.ACTION_MAP),
        create: () => ({ read: () => ST.flow.IDLE_INPUT, on: (a, fn) => { inputHandlers[a] = fn; return () => {}; }, setMode: (m) => log.modes.push('mode:' + m), dispose() {} })
    };
    ST.hud = { create: (o) => { log.hudOpts = o; return { update() {}, message: (m) => log.msgs.push(m), dispose() {} }; } };
    ST.view2d = {
        create: () => ({
            kind: '2d', canvas: doc.createElement('canvas'), setSystem: () => { log.setSystem += 1; return Promise.resolve(); }, render() {}, resize() {},
            setQuality() {}, camera() { return Promise.resolve(); }, screenToWorld: () => null, dispose() {},
            hyper: (o) => (opts.hyper ? opts.hyper(o) : Promise.resolve())
        })
    };
    ST.view3d = { create: () => null };
    const flow = ST.flow.create(appCtx);
    flow.start();
    const shown = (n) => { const r = log.shows.filter((x) => x[0] === n).pop(); return r ? r[1] : undefined; };
    return { env, ST, flow, log, screens, layers, appCtx, state, player, inputHandlers, storage, shown, rootEl, setActive: (v) => { active = v; } };
}

// A cold 3D launch lets the browser paint the loading card first (a frame and a task), so the tests give it frames.
async function settleLaunch(h) {
    await settleN();
    h.env.frames(4);
    await settleN();
    h.env.frames(2);
}

async function launchStub(h, difficulty) {
    await h.flow.debug.newGame({ difficulty });
    h.flow.debug.launch();
    await settleLaunch(h);
    return h.flow.debug.sim();
}

await run('ui-files-parse', F_JS, () => {
    F_JS.forEach((n) => execFileSync(process.execPath, ['--check', jsPath(n)], { stdio: 'pipe' }));
});

await run('ui-line-budget', F_JS, () => {
    F_JS.forEach((n) => {
        const lines = read(n).split('\n').length;
        assert.ok(lines < 1000, n + ' has ' + lines + ' lines');
    });
});

await run('ui-forbidden-tokens', F_JS, () => {
    const bad = [/\.innerHTML/, /insertAdjacentHTML/, /document\.write/, /https?:\/\//, /\beval\(/, /new Function/, /\bimport\(/];
    let fetches = 0;
    F_JS.forEach((n) => {
        const s = read(n);
        bad.forEach((re) => assert.ok(!re.test(s), n + ' matches ' + re));
        const hits = (s.match(/\bfetch\(/g) || []).length;
        if (n !== 'app') assert.equal(hits, 0, n + ' calls fetch(');
        fetches += hits;
    });
    assert.equal(fetches, 1, 'exactly one fetch( in app.js');
});

await run('ui-no-literal-confirm', F_JS, () => {
    F_JS.forEach((n) => assert.ok(!/(confirm|alert)\(\s*['"][^'"]+['"]\s*\)/.test(read(n)), n + ' has a literal confirm or alert'));
    const env = makeEnv();
    env.load(KIT);
    const kit = env.ST().kit.create({ t: (k) => k, layers: {} });
    assert.throws(() => kit.confirm('x'), (e) => e.name === 'TypeError');
});

await run('ui-load-without-dom', F_JS, () => {
    const env = makeEnv({ dom: false });
    const seen = [];
    env.load(['core', 'rng', 'data-goods', 'data-hulls', 'data-equipment', 'data-species']);
    KIT.forEach((n, i) => {
        env.load([n]);
        const kit = env.ST().kit;
        seen.push(Object.assign({}, kit));
        for (let j = 0; j < i; j++) Object.keys(seen[j]).forEach((k) => assert.equal(kit[k], seen[j][k], n + ' overwrote kit.' + k));
    });
    env.load(['flow-space-loading', 'flow-space-actions', 'flow-space-audio', 'flow-space', 'flow-keys', 'flow-logic', 'flow', 'screens-title', 'screens-menus', 'screens-hub', 'screens-market', 'app']);
    const ST = env.ST();
    ['format', 'makeText', 'maxAffordable', 'el', 'create', 'SHARED_CLASSES'].forEach((k) => assert.ok(ST.kit[k], 'kit.' + k));
    assert.equal(typeof ST.kitIcons.attach, 'function');
    ['title', 'newgame', 'load', 'settings', 'help', 'pause', 'hub', 'market'].forEach((k) => assert.equal(typeof ST.screens[k].create, 'function', k));
    assert.equal(typeof ST.flow.create, 'function');
});

await run('kit-el-fake-dom', ['ui-kit'], () => {
    const env = makeEnv();
    env.load(['ui-kit-text', 'ui-kit']);
    const calls = [];
    const ctl = new AbortController();
    let ref = null;
    const node = env.ST().kit.el('div', {
        className: ['a', false, 'b', null], text: 'hi', attrs: { role: 'x', onclick: 'bad()', style: 'z', class: 'q', flag: true, off: false, none: null },
        data: { fooBar: 3 }, style: { color: 'red', background: 'url(x)' }, on: { click: () => calls.push(1) }, signal: ctl.signal, ref: (n) => { ref = n; }
    }, ['child', 5, null, false]);
    assert.equal(node.className, 'a b');
    assert.equal(node.textContent, 'hichild5');
    assert.equal(node.getAttribute('role'), 'x');
    assert.equal(node.getAttribute('onclick'), null);
    assert.equal(node.getAttribute('style'), null);
    assert.equal(node.getAttribute('flag'), '');
    assert.equal(node.getAttribute('off'), null);
    assert.equal(node.dataset.fooBar, '3');
    assert.equal(node.style.values.color, 'red');
    assert.equal(node.style.values.background, undefined);
    assert.equal(ref, node);
    node.dispatchEvent({ type: 'click' });
    assert.equal(calls.length, 1);
    ctl.abort();
    node.dispatchEvent({ type: 'click' });
    assert.equal(calls.length, 1, 'listener removed by the signal');
});

function textKit(env, dict, fallback, extT) {
    const ST = env.ST();
    let api = null;
    const fmt = ST.kit.format.create('en', (k, p) => api.fill(k, p));
    api = ST.kit.makeText({ dict, fallback: fallback || {}, extT, fmt });
    return { api, fmt };
}

await run('kit-text-fallback', ['ui-kit-text'], () => {
    const env = makeEnv({ dom: false });
    env.load(['ui-kit-text']);
    const { api } = textKit(env, { 'a.b': 'X' }, { 'a.b': 'no', 'a.c': 'Y' }, (k) => (k === 'a.d' ? 'Z' : k));
    assert.equal(api.t('a.b'), 'X');
    assert.equal(api.t('a.c'), 'Y');
    assert.equal(api.t('a.d'), 'Z');
    assert.equal(api.t('a.e'), 'a.e');
});

await run('kit-fill-unknown', ['ui-kit-text'], () => {
    const env = makeEnv({ dom: false });
    env.load(['ui-kit-text']);
    const { api } = textKit(env, { k: 'Hello {name} {zzz}' });
    assert.equal(api.fill('k', { name: 'A' }), 'Hello A {zzz}');
    assert.doesNotThrow(() => api.fill('k'));
    assert.doesNotThrow(() => api.fill('k', null));
});

await run('kit-fill-plural-one', ['ui-kit-text'], () => {
    const env = makeEnv({ dom: false });
    env.load(['ui-kit-text']);
    const dict = { r: '{jumps} jumps', r_one: '{jumps} jump', two: '{hops} hops, {jumps} jumps', two_one: 'WRONG', plain: '{n} things', fb: '{n} things', h: '{hops} hops', h_one: '{hops} hop' };
    const { api } = textKit(env, dict, { fb: 'x {n}', fb_one: 'one {n}', only: '{n} y', only_one: 'one y {n}' });
    assert.equal(api.fill('r', { jumps: 1 }), '1 jump');
    assert.equal(api.fill('h', { n: 1, hops: 1 }), '1 hop', 'the template\'s own count decides, not the order of the parameter names');
    assert.equal(api.fill('h', { n: 1, hops: 3 }), '3 hops');
    assert.equal(api.fill('r', { jumps: '1' }), '1 jump');
    assert.equal(api.fill('r', { jumps: 2 }), '2 jumps');
    assert.equal(api.fill('two', { hops: 1, jumps: 1 }), '1 hops, 1 jumps');
    assert.equal(api.fill('plain', { n: 1 }), '1 things');
    assert.equal(api.fill('only', { n: 1 }), 'one y 1', 'base only in the fallback uses the fallback _one');
    assert.equal(api.fill('fb', { n: 1 }), '1 things', 'the locale has the base key: no foreign _one');
    assert.equal(api.text({ key: 'r', params: { jumps: 1 } }), '1 jump');
    assert.equal(api.text({ key: 'r', params: { jumps: 3 } }), '3 jumps');
});

await run('kit-text-nested', ['ui-kit-text'], () => {
    const env = makeEnv({ dom: false });
    env.load(['core', 'rng', 'data-goods', 'ui-kit-text']);
    const dict = {
        'startrader.fmt.credits': '{n} cr', 'startrader.fmt.stardate': 'SD {sd}', 'startrader.ui.listSep': ', ', 'outer': 'O[{inner}]', 'leaf': 'L{x}',
        'chain': '{next}', 'cr': 'pay {v}', 'day': 'on {v}', 'cm': 'buy {v}', 'li': 'items {v}'
    };
    const nameKey = env.ST().goods.nameKey(env.ST().goods.LIST[0].id);
    dict[nameKey] = 'Grain';
    const { api } = textKit(env, dict);
    assert.equal(api.fill('outer', { inner: { key: 'leaf', params: { x: 1 } } }), 'O[L1]');
    const chain = (n) => {
        let ref = { key: 'leaf', params: { x: 'end' } };
        for (let i = 0; i < n; i++) ref = { key: 'chain', params: { next: ref } };
        return ref;
    };
    assert.equal(api.fill('chain', { next: chain(1) }), 'Lend');
    assert.ok(['chain', 'leaf'].includes(api.fill('chain', { next: chain(7) })), 'a chain deeper than 4 ends in a bare key');
    assert.equal(api.fill('cr', { v: { cr: 12 } }), 'pay 12 cr');
    assert.equal(api.fill('day', { v: { day: 14.46 } }), 'on SD 3,141.5');
    assert.equal(api.fill('cm', { v: { commodity: env.ST().goods.LIST[0].id } }), 'buy Grain');
    assert.equal(api.fill('li', { v: { list: ['a', 'b'] } }), 'items a, b');
    assert.equal(api.fill('li', { v: [1, 'b'] }), 'items 1, b');
});

function fmtCases(env) {
    const dict = { 'startrader.fmt.credits': '{n} cr', 'startrader.fmt.creditsM': '{n} M cr', 'startrader.fmt.creditsK': '{n} k cr', 'startrader.fmt.stardate': 'SD {sd}' };
    const { fmt } = textKit(env, dict);
    return fmt;
}

await run('kit-fmt-en', ['ui-kit-text'], () => {
    const env = makeEnv({ dom: false });
    env.load(['ui-kit-text']);
    const fmt = fmtCases(env);
    assert.equal(fmt.credits(1234567), '1,234,567 cr');
    assert.equal(fmt.creditsShort(12500000), '12.5 M cr');
    assert.equal(fmt.date(14.46), 'SD 3,141.5');
    assert.equal(fmt.signed(-3).charAt(0), '−');
});

await run('kit-fmt-no-intl', ['ui-kit-text'], () => {
    const withIntl = makeEnv({ dom: false });
    withIntl.load(['ui-kit-text']);
    const without = makeEnv({ dom: false, intl: false });
    without.load(['ui-kit-text']);
    const a = fmtCases(withIntl);
    const b = fmtCases(without);
    [1234567, 12.5, 999, 0].forEach((n) => assert.equal(b.credits(n), a.credits(n)));
    assert.equal(b.creditsShort(12500000), a.creditsShort(12500000));
    assert.equal(b.date(14.46), a.date(14.46));
    assert.equal(b.signed(-3), a.signed(-3));
});

await run('kit-max-affordable', ['ui-kit-text'], () => {
    const env = makeEnv({ dom: false });
    env.load(['ui-kit-text']);
    const max = env.ST().kit.maxAffordable;
    let seed = 12345;
    const rnd = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
    for (let i = 0; i < 200; i++) {
        const unit = 1 + Math.floor(rnd() * 40);
        const bulk = rnd() < 0.5 ? 0 : Math.floor(rnd() * 5);
        const limit = Math.floor(rnd() * 300);
        const credits = Math.floor(rnd() * 8000);
        let calls = 0;
        const total = (q) => { calls += 1; return q * unit + Math.floor(q * q * bulk / 10); };
        let want = 0;
        for (let q = 0; q <= limit; q++) if (total(q) <= credits) want = q;
        calls = 0;
        assert.equal(max(total, limit, credits), want);
        assert.ok(calls <= Math.ceil(Math.log2(limit + 1)) + 1, 'calls ' + calls + ' for limit ' + limit);
    }
    assert.equal(max(() => 0, 0, 100), 0);
});

function flowModule(extra = []) {
    const env = makeEnv({ dom: false });
    env.load(['core', 'rng', 'music-tracks'].concat(extra, ['flow-space-loading', 'flow-space-actions', 'flow-space-audio', 'flow-space', 'flow-keys', 'flow-logic', 'flow']));
    return { env, ST: env.ST() };
}

await run('flow-settings-sanitize', ['flow'], () => {
    const { ST } = flowModule();
    const s = ST.flow.settings;
    assert.equal(s.KEY, 'aurago.desktop.startrader.settings.v1');
    assert.deepEqual(JSON.parse(JSON.stringify(s.sanitize(null))), JSON.parse(JSON.stringify(s.DEFAULTS)));
    assert.deepEqual(JSON.parse(JSON.stringify(s.sanitize('junk'))), JSON.parse(JSON.stringify(s.DEFAULTS)));
    const r = s.sanitize({ music: 7, sfx: -2, muted: 'yes', quality: 'ultra', view: '4d', reducedMotion: 1, grain: false, controls: 'mouse', lastSlot: '2', extra: 1 });
    assert.equal(r.music, 1);
    assert.equal(r.sfx, 0);
    assert.equal(r.muted, false);
    assert.equal(r.quality, 'ultra');
    assert.equal(r.view, '3d');
    assert.equal(r.reducedMotion, false);
    assert.equal(r.grain, false);
    assert.equal(r.controls, 'mouse');
    assert.equal(r.lastSlot, '2');
    assert.equal('extra' in r, false);
    assert.equal(s.sanitize({ music: 0.62 }).music, 0.6);
    assert.equal(s.sanitize({ lastSlot: '9' }).lastSlot, 'auto');
    // text size (B7): an enum with the default 'normal'
    assert.equal(s.DEFAULTS.textSize, 'normal');
    assert.equal(s.sanitize({ textSize: 'large' }).textSize, 'large');
    assert.equal(s.sanitize({ textSize: 'huge' }).textSize, 'normal');
    // starter help in new games: on by default, only a real boolean counts
    assert.equal(s.DEFAULTS.guideNew, true);
    assert.equal(s.sanitize({ guideNew: false }).guideNew, false);
    assert.equal(s.sanitize({ guideNew: 'no' }).guideNew, true);
    assert.equal(s.sanitize({}).guideNew, true);
    // aim assist and the music player (round 8)
    assert.equal(s.DEFAULTS.aimAssist, 'auto');
    assert.equal(s.sanitize({ aimAssist: 'off' }).aimAssist, 'off');
    assert.equal(s.sanitize({ aimAssist: true }).aimAssist, 'auto');
    assert.equal(s.DEFAULTS.musicMode, 'recorded');
    assert.equal(s.sanitize({ musicMode: 'synth' }).musicMode, 'synth');
    assert.equal(s.sanitize({ musicMode: 'tape' }).musicMode, 'recorded');
    const FLG = ST.flowLogic;
    assert.equal(FLG.textZoom({ textSize: 'xlarge' }), 1.25);
    assert.equal(FLG.textZoom({ textSize: 'large' }), 1.12);
    assert.equal(FLG.textZoom({ textSize: 'bogus' }), 1);
    assert.equal(FLG.textZoom(null), 1);
    assert.equal(FLG.TEXT_ZOOM.normal, 1);
    const career = (assist, difficulty) => ({ flags: assist ? { assist: 1 } : {}, settings: { difficulty } });
    assert.equal(FLG.assistOn({ aimAssist: 'auto' }, career(true, 'normal')), true);
    assert.equal(FLG.assistOn({ aimAssist: 'auto' }, career(true, 'hard')), false);
    assert.equal(FLG.assistOn({ aimAssist: 'auto' }, career(false, 'normal')), false, 'an old save flies as before');
    assert.equal(FLG.assistOn({ aimAssist: 'on' }, career(false, 'hard')), true);
    assert.equal(FLG.assistOn({ aimAssist: 'off' }, career(true, 'easy')), false);
});

// the text size zooms the DOM layers: the setting reaches the root, and the width classes follow the zoomed layout size
await run('flow-text-size-setting', ['flow'], () => {
    const h = stubHarness();
    h.flow.resize(1280, 700, 1);
    assert.equal(h.rootEl.classList.contains('stt-w-narrow'), false);
    h.flow.actions.setSetting('textSize', 'xlarge');
    assert.equal(h.rootEl.dataset.sttText, 'xlarge');
    assert.equal(h.rootEl.classList.contains('stt-w-narrow'), false, '1280 / 1.25 = 1024 stays wide');
    h.flow.resize(1200, 700, 1);
    assert.equal(h.rootEl.classList.contains('stt-w-narrow'), true, '1200 / 1.25 = 960 is narrow');
    h.flow.actions.setSetting('textSize', 'normal');
    assert.equal(h.rootEl.dataset.sttText, 'normal');
    assert.equal(h.rootEl.classList.contains('stt-w-narrow'), false, 'back to the plain size: the layout is re-measured');
});

await run('flow-storage-prefix', ['flow'], () => {
    const { ST } = flowModule();
    const P = 'aurago.desktop.startrader.';
    const mem = ST.flow.storage(null);
    assert.equal(mem.set('other.key', 'x'), false);
    assert.equal(mem.get('other.key'), null);
    assert.equal(mem.set(P + 'a', 'v'), true);
    assert.equal(mem.get(P + 'a'), 'v');
    mem.remove(P + 'a');
    assert.equal(mem.get(P + 'a'), null);
    assert.equal(mem.set(P + 'big', 'x'.repeat(1048577)), false);
    const store = new Map();
    const ls = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => { if (v === 'boom') throw new Error('quota'); store.set(k, v); }, removeItem: (k) => store.delete(k) };
    const wrapped = ST.flow.storage(ls);
    assert.equal(wrapped.set(P + 'q', 'boom'), false);
    assert.equal(wrapped.set(P + 'q', 'ok'), true);
    assert.equal(wrapped.get(P + 'q'), 'ok');
    assert.equal(wrapped.set('foreign', 'x'), false);
    assert.equal(store.has('foreign'), false);
});

await run('flow-transitions-table', ['flow'], () => {
    const { ST } = flowModule();
    const F = ST.flow;
    F.STATES.forEach((s) => {
        assert.ok(Array.isArray(F.TRANSITIONS[s]) && F.TRANSITIONS[s].length > 0, s + ' has targets');
        F.TRANSITIONS[s].forEach((to) => assert.ok(F.STATES.includes(to), 'unknown target ' + to));
        assert.ok(Array.isArray(F.OVERLAYS_IN[s]), s + ' has an overlay row');
        F.OVERLAYS_IN[s].forEach((o) => assert.ok(F.OVERLAYS.includes(o), 'unknown overlay ' + o));
    });
    assert.deepEqual(Array.from(F.TRANSITIONS.boot), ['title']);
    assert.deepEqual(Array.from(F.TRANSITIONS.hyper), ['space']);
});

await run('flow-step-count', ['flow'], () => {
    const { ST } = flowModule();
    const F = ST.flow;
    assert.equal(F.stepCount(0, 0.5, 1).steps, 30);
    assert.equal(F.stepCount(0, 0.5, 4).steps, 30);
    assert.equal(F.stepCount(0, 0.5, 4).acc, 0);
    assert.equal(F.stepCount(0, 0.1, 1).steps, 6);
    assert.equal(F.stepCount(0, 0.1, 4).steps, 24);
    let acc = 0;
    for (let i = 0; i < 500; i++) {
        const r = F.stepCount(acc, 0.001 + (i % 17) * 0.004, 1);
        assert.ok(r.acc >= 0 && r.acc < F.DT + 1e-9, 'acc ' + r.acc);
        acc = r.acc;
    }
});

await run('flow-route-event', ['flow'], () => {
    const { ST } = flowModule();
    ST.missions = { SIM_TYPES: ['kill', 'explode', 'board', 'dock', 'jumpout', 'crime'] };
    const r = (ev) => Array.from(ST.flow.routeEvent(ev, 1));
    const expect = {
        fire: ['view', 'sfx'], hit: ['view', 'sfx'], shield: ['view', 'sfx'], disabled: ['view'], blast: ['view'], collide: ['view'],
        explode: ['view', 'sfx', 'missions'], kill: ['view', 'hud', 'law', 'missions'], crime: ['sfx', 'hud', 'law', 'missions'], death: ['view'],
        spawn: ['view', 'hud'], despawn: ['view'], jumpin: ['view', 'sfx'], jumpout: ['view', 'sfx', 'missions'], dock: ['missions'],
        launch: ['view', 'sfx'], pod: ['view'], scoop: ['view', 'sfx', 'hud'], board: ['missions'], hail: ['sfx', 'hud'], msg: ['sfx', 'hud'],
        alarm: ['sfx', 'hud'], charge: ['sfx', 'hud'], cruise: ['sfx', 'hud'], warp: ['hud'],
        rock: ['view', 'sfx'], signal: ['sfx', 'hud'], legend: ['view', 'sfx', 'hud']
    };
    Object.keys(expect).forEach((type) => assert.deepEqual(r({ type, id: 2 }), expect[type], type));
    assert.deepEqual(r({ type: 'shield', id: 1 }), ['view', 'sfx', 'hud']);
    assert.deepEqual(r({ type: 'dock', id: 1 }), ['sfx', 'missions']);
    assert.deepEqual(r({ type: 'nothing' }), []);
    assert.ok(!r({ type: 'death', id: 1 }).includes('missions'), 'the sim death event never reaches missions');
});

await run('flow-music-situations', ['flow', 'music-tracks'], () => {
    const { ST } = flowModule();
    ST.world = { dock: (w) => w.dock, diplo: () => ({}) };
    ST.diplomacy = { ownerKey: (seed, d, s) => (s === 1 ? null : (s === 2 ? 'g0-c1' : 'g0-f1')) };
    ST.factions = { get: (seed, k) => (k === 'g0-c1' ? { kind: 'clan', archetype: 'clans' } : { kind: 'major', archetype: 'republic' }) };
    const ok = new Set(ST.musicTracks.SITUATIONS);
    const world = (s) => ({ seed: 'x', loc: { g: 0, s }, dock: { id: 'd', tech: 7, clan: null } });
    const seen = new Set();
    ['boot', 'title', 'newgame', 'hub', 'space', 'hyper', 'end'].forEach((state) => {
        [0, 0.3, 0.8].forEach((alert) => [null, 'victory', 'gameover'].forEach((ov) => {
            const m = ST.flow.musicFor(state, ov, world(0), { alert, jump: null }, state === 'hub' ? world(0).dock : null);
            if (state === 'boot') return assert.equal(m, null);
            assert.ok(m && ok.has(m.id), state + ' gave ' + (m && m.id));
            seen.add(m.id);
        }));
    });
    assert.ok(seen.has('hyper') && seen.has('title') && seen.has('combat') && seen.has('win') && seen.has('loss'));
    assert.equal(ST.flow.archetypeFor(world(0), { clan: 'g0-c1' }), 'pirate');
    assert.equal(ST.flow.archetypeFor(world(1), null), 'frontier');
    assert.equal(ST.flow.archetypeFor(world(2), null), 'pirate');
    assert.equal(ST.flow.archetypeFor(world(0), null), 'republic');
});

await run('flow-death-plan', ['flow'], () => {
    const { ST } = flowModule();
    const cause = { key: 'c', params: {} };
    const plan = (outcome, auto) => JSON.parse(JSON.stringify(ST.flow.deathPlan({ outcome, dock: 'd', lostCargo: 0, fee: 77 }, auto, cause)));
    [true, false].forEach((auto) => {
        const rescued = plan('rescued', auto);
        assert.deepEqual([rescued.to, rescued.removeAuto, rescued.end, rescued.toast.key, rescued.toast.params.cr.cr], ['hub', false, null, 'startrader.flow.rescued', 77]);
        assert.deepEqual(plan('pod', auto).toast, { key: 'startrader.flow.podded', params: {} });
        assert.deepEqual(plan('dead', auto), { to: 'end', removeAuto: false, toast: null, end: { kind: 'gameover', cause, canLoad: auto } });
        assert.deepEqual(plan('gameover', auto), { to: 'end', removeAuto: true, toast: null, end: { kind: 'gameover', cause, canLoad: false } });
    });
});

async function killPlayer(h) {
    const dbg = h.flow.debug;
    const sim = dbg.sim();
    dbg.spawn({ role: 'pirate', at: { kind: 'near', dist: 600 } });
    const p = h.ST.sim.player(sim);
    p.hp = 0;
    p.shield = 0;
    for (let i = 0; i < 40 && h.flow.state().state === 'space'; i++) dbg.step(30);
}

const REAL_FILES = REAL_CORE.concat(['music-tracks', 'flow-logic', 'flow', 'flow-space-loading', 'flow-space-actions', 'flow-space-audio', 'flow-space', 'flow-keys']);

await run('flow-death-difficulties', REAL_FILES, async () => {
    for (const [difficulty, pod, expectState, expectCanLoad, removed] of [
        ['easy', false, 'hub', null, false], ['normal', true, 'hub', null, false], ['normal', false, 'end', true, false], ['hard', false, 'end', false, true]
    ]) {
        const h = stubHarness({ real: true });
        await h.flow.debug.newGame({ difficulty });
        if (pod) h.flow.debug.give({ item: { slot: 'utility', index: 0, id: 'escape_pod' } });
        h.flow.debug.launch();
        await settleN();
        await killPlayer(h);
        await settleN();
        const st = h.flow.state();
        const tag = difficulty + (pod ? '+pod' : '');
        assert.equal(st.state, expectState, tag);
        if (expectState === 'hub') assert.equal(st.sub, 'status', tag);
        assert.equal(h.ST.save.slots(h.storage).find((x) => x.slot === 'auto').exists, !removed, tag + ' auto slot');
        if (expectCanLoad !== null) assert.equal(h.shown('gameover').canLoad, expectCanLoad, tag + ' canLoad');
    }
});

await run('flow-death-clears-trip', REAL_FILES, async () => {
    const h = stubHarness({ real: true });
    await h.flow.debug.newGame({ difficulty: 'hard' });
    h.flow.debug.launch();
    await settleN();
    await killPlayer(h);
    await settleN();
    const world = h.flow.state().world;
    assert.equal(h.flow.state().state, 'end');
    h.ST.player.addTripGain(world, 400);
    h.flow.actions.continueAfterDeath();
    assert.equal(h.ST.player.tripGain(world), 0, 'the trip result does not survive the death');
});

await run('flow-hard-checkpoint', REAL_FILES, async () => {
    const a = stubHarness({ real: true });
    await a.flow.debug.newGame({ difficulty: 'hard' });
    a.flow.debug.launch();
    await settleN();
    assert.equal(a.flow.debug.world().flags.inFlight, true);
    a.flow.dispose();
    const b = stubHarness({ real: true });
    b.storage.set('aurago.desktop.startrader.save.auto.v1', a.storage.get('aurago.desktop.startrader.save.auto.v1'));
    b.storage.set('aurago.desktop.startrader.saves.v1', a.storage.get('aurago.desktop.startrader.saves.v1') || '');
    assert.equal(b.flow.actions.continueGame(), true);
    assert.equal(b.flow.state().state, 'end');
    const c = stubHarness({ real: true });
    await c.flow.debug.newGame({ difficulty: 'normal' });
    c.flow.debug.launch();
    await settleN();
    c.storage.set('aurago.desktop.startrader.settings.v1', '{}');
    assert.equal(c.flow.actions.continueGame(), true);
    await settleN();
    assert.equal(c.flow.state().state, 'hub');
});

await run('flow-gate-jump', REAL_FILES.concat(['screens-map']), async () => {
    const h = stubHarness({ real: true });
    const dbg = h.flow.debug;
    await dbg.newGame({ difficulty: 'easy' });
    const ST = h.ST;
    const w = dbg.world();
    const gal = ST.world.galaxy(w);
    const gate = gal.gates[0];
    const sys = ST.galaxy.system(w.seed, w.loc.g, gate.s);
    const docks = ST.galaxy.dockables(sys);
    assert.ok(docks.length, 'the gate system has a dock');
    w.loc.s = gate.s;
    w.loc.dock = docks[0].id;
    dbg.give({ credits: 200000, fuel: 99 });
    ST.course.set(w, { g: w.loc.g, path: [gate.s], toG: gate.toG });
    dbg.launch();
    await settleLaunch(h);
    const gateBody = dbg.sim().bodies.find((b) => b.kind === 'gate');
    const ship = ST.sim.player(dbg.sim());
    if (gateBody) Object.assign(ship, { x: gateBody.x, y: gateBody.y, vx: 0, vy: 0 });
    h.inputHandlers.jump({ action: 'jump' });
    await settleN();
    for (let i = 0; i < 400 && h.flow.state().state === 'space' && dbg.world().loc.g !== gate.toG; i++) dbg.step(60);
    await settleN();
    h.env.advance(6000);
    await settleN();
    assert.equal(dbg.world().loc.g, gate.toG);
});

await run('flow-headless-career', REAL_FILES, async () => {
    const h = stubHarness({ real: true });
    const env = h.env;
    const dbg = h.flow.debug;
    await dbg.newGame({});
    dbg.launch();
    await settleN();
    env.frames(120);
    env.advance(2500);
    assert.equal(dbg.dock(), true);
    await settleN();
    assert.deepEqual(Array.from(dbg.autosaves), ['newgame', 'launch', 'dock']);
    const row = h.ST.save.slots(h.storage).find((x) => x.slot === 'auto');
    assert.ok(row.exists && row.savedAt !== null);
    assert.deepEqual(Array.from(h.flow.state().errors), []);
});

// stub based flow checks (always run)

await run('flow-stub-clock-flush', ['flow-logic', 'flow', 'flow-space-loading', 'flow-space-actions', 'flow-space-audio', 'flow-space', 'flow-keys', 'music-tracks'], async () => {
    const h = stubHarness();
    let steps = 0;
    const orig = h.ST.sim.step;
    h.ST.sim.step = (s, w, i) => { steps += 1; orig(s, w, i); };
    const sim = await launchStub(h, 'normal');
    assert.ok(sim, 'launch created a sim');
    const before = h.log.advance.length;
    h.env.frames(300);
    assert.ok(h.log.advance.length - before <= 6, 'advances ' + (h.log.advance.length - before));
    h.env.frames(3);
    sim.end = { kind: 'dock', dockId: 'g0-s0-b1' };
    h.env.frames(2);
    const order = h.log.order;
    assert.ok(order.indexOf('land') >= 0, 'landed');
    assert.equal(order[order.indexOf('land') - 1], 'advance', 'the clock is flushed right before land');
    const total = h.log.advance.reduce((a, b) => a + b, 0);
    assert.ok(Math.abs(total - steps / 60 / 144) < 1e-9, 'days ' + total + ' vs ' + steps / 60 / 144);
    assert.equal(h.flow.state().state, 'hub');
});

await run('flow-stub-death-plans', ['flow-logic', 'flow', 'flow-space-loading', 'flow-space-actions', 'flow-space-audio', 'flow-space', 'flow-keys', 'music-tracks'], async () => {
    for (const [outcome, state, removed] of [['rescued', 'hub', false], ['pod', 'hub', false], ['dead', 'end', false], ['gameover', 'end', true]]) {
        const h = stubHarness();
        h.state.deathRes = { outcome, dock: 'g0-s0-b1', lostCargo: 0, fee: 5 };
        const sim = await launchStub(h, 'normal');
        h.storage.set('aurago.desktop.startrader.save.auto.v1', JSON.stringify({ world: h.flow.debug.world(), savedAt: 1 }));
        sim.events.push({ type: 'death', id: 1, killer: 0, pod: false });
        h.flow.debug.step(2);
        h.flow.debug.step(100);
        assert.equal(h.flow.state().state, state, outcome);
        assert.equal(h.ST.save.slots(h.storage).find((x) => x.slot === 'auto').exists, !removed, outcome + ' auto');
        if (state === 'hub') assert.equal(h.log.shows.filter((s) => s[0] === 'hub').pop()[1].tab, 'status');
        if (state === 'end') assert.equal(h.log.shows.filter((s) => s[0] === 'gameover').length, 1);
    }
});

await run('flow-hyper-mid', ['flow-logic', 'flow', 'flow-space-loading', 'flow-space-actions', 'flow-space-audio', 'flow-space', 'flow-keys', 'music-tracks'], async () => {
    for (const callMid of [false, true]) {
        const h = stubHarness({ hyper: (o) => { if (callMid) o.mid(); return new Promise(() => {}); } });
        const sim = await launchStub(h, 'normal');
        const before = h.log.setSystem;
        sim.end = { kind: 'jump', toS: 3 };
        h.env.frames(2);
        await settleN();
        assert.equal(h.flow.state().state, 'hyper');
        if (callMid) {
            h.setActive(false);
            h.env.frames(2);
        }
        h.env.advance(3000 + 2000 + 100);
        await settleN();
        h.setActive(true);
        h.env.frames(2);
        assert.equal(h.flow.state().state, 'space', 'timeout returns to space');
        assert.equal(h.flow.state().overlay === 'pause', callMid, 'only a hidden jump resumes paused');
        assert.equal(h.log.setSystem - before, 1, 'setSystem runs exactly once (mid called: ' + callMid + ')');
        assert.equal(h.flow.debug.world().loc.s, 3);
    }
});

await run('flow-sos-overlay-news-models', ['flow-logic', 'flow', 'flow-space-loading', 'flow-space-actions', 'flow-space-audio', 'flow-space', 'flow-keys', 'music-tracks'], async () => {
    // sos: refusals are named, a success shows nothing of its own (the hail opens the conversation)
    const h = stubHarness();
    const sim = await launchStub(h, 'normal');
    assert.equal(h.ST.flow.ACTION_MAP.sos, 'sos');
    assert.equal(typeof h.inputHandlers.sos, 'function', 'sos is bound');
    for (const [reason, key] of [['ended', 'startrader.sim.reason.ended'], ['busy', 'startrader.sim.reason.busy'], ['full', 'startrader.sim.reason.full'],
        ['cooldown', 'startrader.sim.reason.cooldown'], ['hostiles', 'startrader.sim.reason.hostiles'], ['weird', 'startrader.reason.generic']]) {
        h.ST.sim.callForHelp = () => ({ ok: false, reason });
        const n = h.log.msgs.length;
        h.inputHandlers.sos({ action: 'sos' });
        assert.equal(h.log.msgs.length, n + 1, reason);
        assert.equal(h.log.msgs[n].key, key, reason);
        // the HUD button takes the same path (decision E3) and shows the same line
        h.log.hudOpts.onAction('sos');
        assert.equal(h.log.msgs.length, n + 2, reason + ' via the HUD button');
        assert.equal(h.log.msgs[n + 1].key, key, reason + ' via the HUD button');
    }
    let calls = 0;
    h.ST.sim.callForHelp = (s, w) => { calls += 1; assert.ok(s === sim && w); return { ok: true, reason: null }; };
    const n0 = h.log.msgs.length;
    h.inputHandlers.sos({ action: 'sos' });
    assert.equal(calls, 1); assert.equal(h.log.msgs.length, n0);
    // debug.overlay opens through the game's own function
    assert.equal(h.flow.debug.overlay('help'), true);
    assert.equal(h.flow.state().overlay, 'help');
    assert.equal(h.flow.debug.overlay('nonsense'), false);
    h.flow.actions.closeOverlay();
    // mission messages come from the result and are shown once, also when the spy sees the same answer
    const ans = { changed: [{ state: 'done' }], msgs: [{ key: 'startrader.test.done', params: {} }] };
    h.ST.missions.onEvent = () => ans;
    h.ST.world.land = (w, s2, id) => { h.ST.missions.onEvent(w, { type: 'docked' }); w.loc.dock = id; return { ok: true, dock: id, msgs: ans.msgs, changed: true }; };
    sim.end = { kind: 'dock', dockId: 'g0-s0-b1' };
    h.env.frames(2);
    assert.equal(h.log.toasts.filter((t) => t[0] === 'startrader.test.done').length, 1, 'shown once');
    assert.ok(h.log.plays.includes('mission_complete'));
    // without the field the spy's answer is the fallback
    const h2 = stubHarness();
    const sim2 = await launchStub(h2, 'normal');
    h2.ST.missions.onEvent = () => ans;
    h2.ST.world.land = (w, s2, id) => { h2.ST.missions.onEvent(w, { type: 'docked' }); w.loc.dock = id; return { ok: true, dock: id }; };
    sim2.end = { kind: 'dock', dockId: 'g0-s0-b1' };
    h2.env.frames(2);
    assert.equal(h2.log.toasts.filter((t) => t[0] === 'startrader.test.done').length, 1, 'fallback shown once');
    // the loading card waits for view.pending()
    const h3 = stubHarness();
    await h3.flow.debug.newGame({ difficulty: 'normal' });
    let left = 3;
    h3.ST.view3d.create = () => ({
        kind: '3d', canvas: h3.env.g.document.createElement('canvas'), setSystem: () => Promise.resolve(), render() {}, resize() {}, setQuality() {},
        camera() { return Promise.resolve(); }, screenToWorld: () => null, dispose() {}, hyper: () => Promise.resolve(), pending: () => left
    });
    h3.flow.debug.launch();
    await settleN();
    h3.env.advance(400);
    await settleN();
    assert.ok(!h3.log.modes.includes('mode:flight'), 'no flight input while models load');
    assert.ok(h3.layers.screen.children.length > 0, 'the loading card is up');
    left = 0;
    h3.env.advance(300);
    await settleN();
    h3.env.frames(2);
    assert.ok(h3.log.modes.includes('mode:flight'), 'flight starts when the models are there');
    // a view that never finishes loading is let through after 8 seconds
    const h4 = stubHarness();
    await h4.flow.debug.newGame({ difficulty: 'normal' });
    h4.ST.view3d.create = () => ({
        kind: '3d', canvas: h4.env.g.document.createElement('canvas'), setSystem: () => Promise.resolve(), render() {}, resize() {}, setQuality() {},
        camera() { return Promise.resolve(); }, screenToWorld: () => null, dispose() {}, hyper: () => Promise.resolve(), pending: () => 5
    });
    h4.flow.debug.launch();
    await settleN();
    h4.env.advance(100);
    await settleN();
    h4.env.advance(7000);
    await settleN();
    assert.ok(!h4.log.modes.includes('mode:flight'));
    h4.env.advance(1500);
    await settleN();
    h4.env.frames(2);
    assert.ok(h4.log.modes.includes('mode:flight'), 'released after 8 s');
});

await run('flow-overlay-class-hud-actions', ['flow-logic', 'flow', 'flow-space-loading', 'flow-space-actions', 'flow-space-audio', 'flow-space', 'flow-keys', 'music-tracks'], async () => {
    const h = stubHarness();
    const sim = await launchStub(h, 'normal');
    const on = () => h.rootEl.classList.contains('stt-is-overlay');
    assert.equal(on(), false, 'free flight carries no overlay class');
    // decision E3: the HUD gets onAction and it takes the action path, with the same gate as a key
    assert.equal(typeof h.log.hudOpts.onAction, 'function');
    let calls = 0;
    h.ST.sim.callForHelp = () => { calls += 1; return { ok: true, reason: null }; };
    h.log.hudOpts.onAction('sos');
    assert.equal(calls, 1, 'the HUD button reaches callForHelp');
    assert.equal(h.log.hudOpts.onAction('nonsense'), false);
    // decision E2: any overlay, until the last one closes
    assert.equal(h.flow.actions.openOverlay('pause'), true);
    assert.equal(on(), true, 'pause');
    h.log.hudOpts.onAction('sos');
    assert.equal(calls, 1, 'no action behind an overlay');
    assert.equal(h.flow.actions.openOverlay('map'), true);
    h.flow.actions.closeOverlay();
    assert.equal(on(), true, 'one overlay is still open');
    h.flow.actions.closeOverlay();
    assert.equal(on(), false, 'the last overlay closed');
    // a comm overlay counts too
    assert.equal(h.flow.debug.overlay('comm', { convo: { id: 'c' }, sim }), true);
    assert.equal(on(), true, 'comm');
    h.flow.actions.closeOverlay();
    assert.equal(on(), false);
    // a flight that ends with an overlay open leaves no class behind
    assert.equal(h.flow.actions.openOverlay('help'), true);
    assert.equal(on(), true);
    assert.equal(h.flow.debug.dock(), true);
    await settleN();
    assert.equal(h.flow.state().state, 'hub');
    assert.equal(on(), false, 'the class goes with the flight');
    // the loading card: it sits on a backdrop and counts as an overlay
    const h2 = stubHarness();
    await h2.flow.debug.newGame({ difficulty: 'normal' });
    let left = 2;
    h2.ST.view3d.create = () => ({
        kind: '3d', canvas: h2.env.g.document.createElement('canvas'), setSystem: () => Promise.resolve(), render() {}, resize() {}, setQuality() {},
        camera() { return Promise.resolve(); }, screenToWorld: () => null, dispose() {}, hyper: () => Promise.resolve(), pending: () => left
    });
    h2.flow.debug.launch();
    await settleN();
    h2.env.advance(500);
    await settleN();
    const card = h2.layers.screen.children.find((n) => /stt-screen--loading/.test(n.className));
    assert.ok(card, 'the loading card is up');
    assert.ok(card.children.some((n) => /stt-backdrop/.test(n.className)), 'the card sits on a backdrop');
    const hasLoadbar = (n) => /stt-loadbar/.test(String(n.className)) || (n.children || []).some(hasLoadbar);
    assert.ok(hasLoadbar(card), 'the card shows a progress bar');
    assert.equal(h2.rootEl.classList.contains('stt-is-overlay'), true, 'the loading card counts');
    left = 0;
    h2.env.advance(400);
    await settleN();
    h2.env.frames(2);
    assert.equal(h2.rootEl.classList.contains('stt-is-overlay'), false, 'the card is gone');
    // a fault in flight opens the pause overlay and counts as well
    const h3 = stubHarness();
    await launchStub(h3, 'normal');
    h3.ST.sim.step = () => { throw new Error('sim boom'); };
    h3.env.frames(3);
    assert.equal(h3.rootEl.classList.contains('stt-is-overlay'), true, 'fault');
});

// Follow-up round FLOW: view fall-back texts, the too-slow 3D view, course messages, a stale title, the close question over another question
await run('flow-followup-view-course-close', ['flow-space-view', 'flow-logic', 'flow', 'flow-space-loading', 'flow-space-actions', 'flow-space-audio', 'flow-space', 'flow-keys', 'music-tracks'], async () => {
    const stub3d = (h, log) => (o) => {
        log.opts = o;
        log.created += 1;
        return {
            kind: '3d', canvas: h.env.g.document.createElement('canvas'), setSystem: () => Promise.resolve(), render() {}, resize() {}, setQuality() {},
            camera() { return Promise.resolve(); }, screenToWorld: () => null, dispose() { log.disposed += 1; }, hyper: () => Promise.resolve(), pending: () => 0
        };
    };
    // H2: no WebGL 2 reads with its own text, an unknown failure with the generic one
    for (const [why, key] of [['webgl2', 'startrader.view3d.fallback.webgl2'], ['software', 'startrader.view3d.fallback.software'], ['boom', 'startrader.view3d.fallback.error']]) {
        const h = stubHarness();
        h.appCtx.settings.view = '3d';
        h.ST.view3d = { create: () => null, lastFailure: why };
        await launchStub(h, 'normal');
        assert.equal(h.log.toasts.filter((t) => t[0] === key).length, 1, 'the player reads ' + key);
        assert.equal(h.log.toasts.filter((t) => t[0].indexOf('startrader.view3d.fallback.') === 0).length, 1, 'only one fall-back text for ' + why);
    }
    // H1: a view that reports itself too slow hands over to the 2D view, with a toast, and 3D is not chosen again by itself
    {
        const h = stubHarness();
        const log = { created: 0, disposed: 0, opts: null };
        h.appCtx.settings.view = '3d';
        h.ST.view3d = { create: stub3d(h, log) };
        let made2d = 0;
        const create2d = h.ST.view2d.create;
        h.ST.view2d.create = (o) => { made2d += 1; return create2d(o); };
        await launchStub(h, 'normal');
        assert.equal(log.created, 1, 'the flight starts in 3D');
        assert.equal(typeof log.opts.onSlow, 'function', 'the view gets onSlow');
        log.opts.onSlow();
        assert.equal(h.log.toasts.filter((t) => t[0] === 'startrader.flow.view3dSlow' && t[1] === 'warn').length, 1, 'the player is told');
        h.env.advance(50);
        await settleN();
        assert.equal(log.disposed, 1, 'the 3D view is gone');
        assert.equal(made2d, 1, 'the 2D view took over');
        assert.equal(h.flow.state().state, 'space', 'the flight goes on');
        assert.equal(h.appCtx.settings.view, '3d', 'the saved choice is not overwritten');
        h.flow.debug.dock();
        await settleN();
        h.flow.debug.launch();
        await settleLaunch(h);
        assert.equal(log.created, 1, 'the next flight does not try 3D by itself');
        assert.equal(h.flow.debug.setView('3d'), '3d');
        await settleLaunch(h);
        assert.equal(log.created, 2, 'an explicit choice of 3D tries it again');
    }
    // item 3: what became of the course is told, from the launch, the jump and a loaded game
    {
        const h = stubHarness();
        let answer = 'lost';
        h.ST.course.step = () => answer;
        await h.flow.debug.newGame({ difficulty: 'normal' });
        h.flow.debug.launch();
        await settleLaunch(h);
        assert.equal(h.log.toasts.filter((t) => t[0] === 'startrader.map.course_lost' && t[1] === 'warn').length, 1, 'lost at the launch');
        h.flow.debug.dock();
        await settleN();
        answer = 'replanned';
        h.flow.debug.launch();
        await settleLaunch(h);
        assert.equal(h.log.toasts.filter((t) => t[0] === 'startrader.map.course_replanned').length, 1, 'replanned at the launch');
        h.flow.debug.dock();
        await settleN();
        answer = 'onroute';
        h.log.toasts.length = 0;
        h.flow.debug.launch();
        await settleLaunch(h);
        assert.equal(h.log.toasts.filter((t) => t[0].indexOf('startrader.map.course_') === 0).length, 0, 'a course that holds says nothing');
        h.flow.debug.dock();
        await settleN();
        answer = 'lost';
        h.log.toasts.length = 0;
        assert.equal(h.flow.actions.loadSlot('auto'), true);
        assert.equal(h.log.toasts.filter((t) => t[0] === 'startrader.map.course_lost').length, 1, 'lost after loading');
        const none = stubHarness();
        delete none.ST.course;
        await launchStub(none, 'normal');
        assert.equal(none.flow.state().state, 'space', 'the flow works without the course module');
    }
    // item 4: a save that reads but has no dock is refused, and the title is rebuilt so its Continue button is not stale
    {
        const h = stubHarness();
        let refreshed = 0;
        const title = h.screens.title;
        assert.ok(title, 'the title is built');
        const refresh = title.refresh;
        title.refresh = () => { refreshed += 1; return refresh(); };
        h.storage.set('aurago.desktop.startrader.save.1.v1', JSON.stringify({ world: { v: 1, seed: 's', day: 1, player: { name: 'T', credits: 1, ship: { hull: 'sparrow', fuel: 1 }, passes: {}, cargo: {} }, loc: { g: 0, s: 0, dock: null, pos: null }, settings: { difficulty: 'normal' }, flags: {}, news: [], log: [], merchants: {} }, savedAt: 1 }));
        assert.equal(h.flow.actions.loadSlot('1'), false);
        assert.equal(h.flow.state().state, 'title');
        assert.ok(refreshed >= 1, 'the title is rebuilt after a refused load');
        assert.equal(h.log.toasts.some((t) => t[0] === 'startrader.slots.corrupt'), true);
    }
    // item 5: closing the window while another question is open leaves that question alone and asks nothing behind it
    {
        const h = stubHarness();
        const asks = [];
        await launchStub(h, 'normal');
        h.appCtx.kit.confirm = (o) => { asks.push(o.message.key); return new Promise(() => {}); };
        assert.equal(h.flow.actions.loadSlot('auto'), true, 'a question about loading in flight is open');
        assert.deepEqual(asks, ['startrader.flow.loadInSpace']);
        h.appCtx.kit.modalOpen = () => true; // the real kit shows that question as a modal
        let closeAnswer;
        h.flow.confirmClose().then((v) => { closeAnswer = v; });
        await settleN();
        assert.equal(closeAnswer, false, 'the window stays while a question is open');
        assert.deepEqual(asks, ['startrader.flow.loadInSpace'], 'no second question waits behind the first');
        const k = stubHarness();
        const kAsks = [];
        await launchStub(k, 'normal');
        k.appCtx.kit.confirm = (o) => { kAsks.push(o.message.key); return Promise.resolve(false); };
        k.appCtx.kit.modalOpen = () => true;
        assert.equal(await k.flow.confirmClose(), false);
        assert.deepEqual(kAsks, [], 'an open modal of the kit holds the question back');
        k.appCtx.kit.modalOpen = () => false;
        assert.equal(await k.flow.confirmClose(), false, 'with the screen clear the quit question is asked and a no keeps the game');
        assert.deepEqual(kAsks, ['startrader.flow.quitSpace']);
        assert.equal(k.flow.state().paused, false, 'nothing stays held after the no');
        assert.equal(k.flow.state().state, 'space');
        // the pause menu open: the question still comes and a no leaves the menu as it was
        k.flow.actions.openOverlay('pause');
        assert.equal(await k.flow.confirmClose(), false);
        assert.deepEqual(kAsks, ['startrader.flow.quitSpace', 'startrader.flow.quitSpace']);
        assert.equal(k.flow.state().overlay, 'pause', 'the pause menu is still there');
    }
    // decision J3 item 3: a close request is never swallowed by the answer of an earlier one, and one tick makes one question
    {
        const k = stubHarness();
        const asks = [];
        let answer = [];
        let modal = false;
        await launchStub(k, 'normal');
        k.appCtx.kit.confirm = (o) => new Promise((res) => {
            asks.push(o.message.key);
            modal = true;
            answer.push((v) => { modal = false; res(v); });
        });
        k.appCtx.kit.modalOpen = () => modal;
        // ask, cancel, ask again in the same tick as the cancel
        const first = k.flow.confirmClose();
        assert.equal(asks.length, 1);
        answer[0](false);
        const again = k.flow.confirmClose();
        assert.equal(asks.length, 2, 'the request right after the cancel asks again');
        assert.equal(await first, false);
        answer[1](false);
        assert.equal(await again, false);
        assert.equal(k.flow.state().paused, false, 'nothing stays held');
        // two requests in one tick: one question, one answer for both
        asks.length = 0;
        answer = [];
        const a = k.flow.confirmClose();
        const b = k.flow.confirmClose();
        assert.equal(asks.length, 1, 'two close requests in one tick make one question');
        answer[0](true);
        assert.deepEqual([await a, await b], [true, true]);
        // the pause menu closes in the same tick in which the window is asked to close
        asks.length = 0;
        answer = [];
        k.flow.actions.openOverlay('pause');
        k.flow.actions.closeOverlay();
        const c = k.flow.confirmClose();
        assert.equal(asks.length, 1, 'the question comes in the tick in which the pause menu closes');
        answer[0](false);
        assert.equal(await c, false);
        // and after it the next request asks once more
        const d = k.flow.confirmClose();
        assert.equal(asks.length, 2);
        answer[1](true);
        assert.equal(await d, true);
    }
});

// decision J2: the root takes the focus back when the focused node went away with a screen, only while the window is the active one
await run('flow-keyboard-focus', REAL_FILES.concat(['screens-title']), async () => {
    const h = stubHarness();
    const doc = h.env.g.document;
    const btn = doc.createElement('button');
    h.screens.title.root.appendChild(btn);
    h.rootEl.focus = function (o) { this.ownerDocument.activeElement = this; this.focusArgs = o; };
    btn.focus();
    assert.equal(doc.activeElement, btn);
    await h.flow.debug.newGame({ difficulty: 'normal' });
    assert.equal(doc.activeElement, h.rootEl, 'the root holds the focus after the screen changed');
    assert.equal(h.rootEl.focusArgs && h.rootEl.focusArgs.preventScroll, true);
    // an inactive window never takes the focus
    h.setActive(false);
    const other = doc.createElement('button');
    doc.body.appendChild(other);
    other.focus();
    h.flow.debug.goto('hub', { tab: 'shipyard' });
    assert.equal(doc.activeElement, other, 'no focus is taken while the window is not the active one');
    h.setActive(true);
    // a field of the game keeps the focus through a change of screen state
    const field = doc.createElement('input');
    h.screens.hub.root.appendChild(field);
    h.rootEl.appendChild(h.screens.hub.root);
    field.focus();
    h.flow.debug.goto('hub', { tab: 'market' });
    assert.equal(doc.activeElement, field, 'a text field inside the game keeps its focus');
    // an overlay that closes with the focused node inside: the root takes over
    const pane = doc.createElement('button');
    h.flow.actions.openOverlay('help');
    const help = h.screens.help;
    help.root.appendChild(pane);
    h.rootEl.appendChild(help.root);
    pane.focus();
    h.flow.actions.closeOverlay();
    assert.equal(doc.activeElement, h.rootEl, 'the root takes the focus when the overlay with it closes');
    // B3: a focused control that went away without a screen change (a panel that re-renders): claimFocus brings the root back
    const gone = doc.createElement('button');
    h.rootEl.appendChild(gone);
    gone.focus();
    h.rootEl.removeChild(gone);
    doc.activeElement = doc.body;
    h.flow.claimFocus();
    assert.equal(doc.activeElement, h.rootEl, 'claimFocus puts the root back when the focus fell to the body');
    // another window or an outside element keeps the focus while this window is not the active one
    h.setActive(false);
    doc.activeElement = other;
    h.flow.claimFocus();
    assert.equal(doc.activeElement, other, 'no focus is taken from an outside element while inactive');
    h.setActive(true);
});

// the title's music messages: a message that changes nothing the screens show refreshes nothing (decision J1)
await run('flow-music-refresh-only-on-change', REAL_FILES.concat(['screens-title']), async () => {
    const h = stubHarness();
    let titleRefresh = 0;
    const t = h.screens.title.refresh;
    h.screens.title.refresh = () => { titleRefresh += 1; return t(); };
    h.flow.musicChanged({ state: 'loading' });
    const afterFirst = { titleRefresh };
    h.flow.musicChanged({ state: 'loading' });
    h.flow.musicChanged({ state: 'loading' });
    assert.equal(titleRefresh, afterFirst.titleRefresh, 'a repeated state refreshes nothing');
    h.flow.musicChanged({ state: 'playing' });
    assert.equal(titleRefresh, afterFirst.titleRefresh, 'a change that the title does not show (loading to playing) refreshes no title');
    h.flow.musicChanged({ state: 'blocked' });
    assert.equal(titleRefresh, afterFirst.titleRefresh + 1, 'blocked shows the unlock chip of the title: one refresh');
    h.flow.musicChanged({ state: 'blocked' });
    assert.equal(titleRefresh, afterFirst.titleRefresh + 1, 'the same state again refreshes nothing');
    h.flow.musicChanged({ state: 'playing' });
    assert.equal(titleRefresh, afterFirst.titleRefresh + 2, 'leaving blocked refreshes the title once');
});

await run('flow-autosave-place', REAL_FILES.concat(['screens-title']), async () => {
    const h = stubHarness({ real: true });
    const dbg = h.flow.debug;
    const ST = h.ST;
    await dbg.newGame({ difficulty: 'normal', seed: 'AUTO1' });
    const w = dbg.world();
    const docks = ST.galaxy.dockables(ST.world.system(w));
    assert.ok(docks.length >= 1);
    dbg.launch();
    await settleN();
    h.env.frames(2);
    // a landing right after the launch (inside the autosave gap) still moves the autosave to the new place
    const target = docks[docks.length - 1];
    assert.equal(dbg.dock(target.id), true);
    await settleN();
    assert.equal(h.flow.state().state, 'hub');
    const row = ST.save.slots(h.storage).find((x) => x.slot === 'auto');
    assert.ok(row && row.exists, 'an autosave exists');
    assert.equal(row.dockName, target.name, 'the summary names the dock');
    assert.equal(row.systemName, ST.world.system(dbg.world()).name);
    // the continue card and the load list read the same summary
    const where = (s) => s.dockName || s.systemName || '';
    assert.equal(where(h.flow.actions.slots().find((x) => x.slot === 'auto')), target.name, 'load list');
    assert.equal(h.flow.actions.slots().filter((x) => x.exists).length, 1);
    // the continue card picks the same slot and shows the same place (screens-title helpers)
    h.env.load(['screens-title']);
    assert.ok(ST.screensF1, 'screens-title loaded');
    {
        const cont = ST.screensF1.continueSlot(h.flow.actions.slots().filter((x) => x.exists), h.flow.settings ? h.flow.settings().lastSlot : 'auto');
        assert.ok(cont && cont.slot === 'auto', 'the continue card points at the autosave');
        assert.equal(ST.screensF1.slotWhere(cont), target.name, 'continue card place');
    }
    // a second flight and landing: the autosave follows the player
    dbg.launch();
    await settleN();
    h.env.frames(2);
    const first = docks[0];
    assert.equal(dbg.dock(first.id), true);
    await settleN();
    assert.equal(ST.save.slots(h.storage).find((x) => x.slot === 'auto').dockName, first.name);
    // loading it lands at that place
    h.flow.actions.quitToTitle();
    await settleN();
    assert.equal(h.flow.state().state, 'title');
    assert.equal(h.flow.actions.continueGame(), true);
    await settleN();
    assert.equal(h.flow.state().state, 'hub');
    assert.equal(dbg.world().loc.dock, first.id, 'loading lands at the saved dock');
    // after a death the autosave is the last landing
    dbg.launch();
    await settleN();
    await killPlayer(h);
    await settleN();
    if (h.flow.state().state === 'end') assert.equal(h.flow.actions.loadSlot('auto'), true);
    await settleN();
    assert.equal(dbg.world().loc.dock, first.id, 'load autosave after a death lands at the last dock');
});

await run('flow-leave-saves-at-every-difficulty', REAL_FILES, async () => {
    // G1: a sale two hundred milliseconds after docking survives close and quit, at normal and at hard
    for (const difficulty of ['normal', 'hard']) {
        for (const how of ['close', 'quit']) {
            const h = stubHarness({ real: true });
            const dbg = h.flow.debug;
            await dbg.newGame({ difficulty, seed: 'LEAVE-' + difficulty });
            dbg.launch();
            await settleN();
            h.env.frames(2);
            assert.equal(dbg.dock(), true);
            await settleN();
            assert.equal(h.flow.state().state, 'hub');
            h.env.advance(200);
            const before = dbg.world().player.credits;
            h.ST.player.addCredits(dbg.world(), 777, 'sale');
            h.flow.actions.changed('market');
            assert.equal(h.flow.state().dirty, true);
            if (how === 'close') assert.equal(h.flow.autosave('close'), true, difficulty + ' close save is not skipped by the gap');
            else await h.flow.actions.quitToTitle();
            await settleN();
            const saved = h.ST.save.read(h.storage, 'auto');
            assert.ok(saved.ok, difficulty + ' ' + how);
            assert.equal(saved.world.player.credits, before + 777, difficulty + ' ' + how + ': the sale is in the save');
            assert.ok(Array.from(dbg.autosaves).indexOf(how) >= 0);
            if (how === 'close') assert.ok(h.ST.flowLogic.FORCED_AUTOSAVES.includes('quit'));
        }
    }
    assert.ok(!read('app').includes("difficulty !== 'hard'"), 'app.js has no hard exception for the close save');
});

await run('flow-final-faults', ['flow-logic', 'flow', 'flow-space-loading', 'flow-space-actions', 'flow-space-audio', 'flow-space', 'flow-keys', 'music-tracks'], async () => {
    // R2: a death that throws still ends the flight with the end screen, not a half-torn-down flight behind the pause menu
    {
        const h = stubHarness();
        h.ST.world.death = () => { throw new Error('death boom'); };
        const sim = await launchStub(h, 'normal');
        h.storage.set('aurago.desktop.startrader.save.auto.v1', JSON.stringify({ world: h.flow.debug.world(), savedAt: 1 }));
        sim.events.push({ type: 'death', id: 1, killer: 0, pod: false });
        h.flow.debug.step(2);
        h.flow.debug.step(100);
        assert.equal(h.flow.state().state, 'end', 'R2 end screen');
        assert.equal(h.flow.state().overlay, null, 'R2 no pause menu left over');
        assert.equal(h.log.shows.filter((x) => x[0] === 'gameover').length, 1);
        assert.equal(h.shown('gameover').canLoad, true, 'R2 the autosave can still be loaded');
    }
    // R4: a hard flight save whose death cannot be settled leaves the player where they were, with a message
    {
        const h = stubHarness();
        h.ST.world.death = () => { throw new Error('death boom'); };
        h.storage.set('aurago.desktop.startrader.save.auto.v1', JSON.stringify({
            world: { v: 1, seed: 's', day: 1, player: { name: 'T', credits: 1, ship: { hull: 'sparrow', fuel: 1 }, passes: {}, cargo: {} }, loc: { g: 0, s: 0, dock: 'g0-s0-b1', pos: null },
                settings: { difficulty: 'hard' }, flags: { inFlight: true }, news: [], log: [], merchants: {} }, savedAt: 1
        }));
        assert.equal(h.flow.actions.continueGame(), false);
        assert.equal(h.flow.state().state, 'title', 'R4 the title stays');
        assert.equal(h.flow.state().world, null, 'R4 no loaded world is left behind');
        assert.equal(h.log.toasts.some((t) => t[0] === 'startrader.slots.corrupt'), true, 'R4 a message');
        await h.flow.debug.newGame({ difficulty: 'normal' });
        const mine = h.flow.state().world;
        h.storage.set('aurago.desktop.startrader.save.1.v1', h.storage.get('aurago.desktop.startrader.save.auto.v1').replace('"normal"', '"hard"').replace('"flags":{}', '"flags":{"inFlight":true}'));
        h.log.toasts.length = 0;
        h.flow.actions.loadSlot('1');
        assert.equal(h.flow.state().state, 'hub', 'R4 from the hub the career goes on');
        assert.ok(h.flow.state().world === mine, 'R4 the running career is untouched');
    }
    // R6: a pane that fails to build has a Close button; the hub's own card keeps retry and quit only
    {
        const h = stubHarness();
        delete h.ST.screens.settings;
        assert.equal(h.flow.actions.openOverlay('settings'), true);
        const buttons = (node) => { const out = []; const walk = (n) => { if (n.tagName && String(n.tagName).toUpperCase() === 'BUTTON') out.push(n); (n.children || []).forEach(walk); }; walk(node); return out; };
        const pane = h.layers.overlay.children[0];
        assert.equal(buttons(pane).length, 2, 'R6 retry and close at the title');
        assert.ok(buttons(pane).some((b) => b.textContent === 'startrader.ui.close'));
    }
    // R5: a held Escape does not flicker the pause menu
    {
        const h = stubHarness();
        await h.flow.debug.newGame({ difficulty: 'normal' });
        const key = (extra) => h.rootEl.dispatchEvent(Object.assign({ type: 'keydown', key: 'Escape', repeat: false, preventDefault() {}, target: h.rootEl }, extra));
        key({ repeat: true });
        assert.equal(h.flow.state().overlay, null, 'R5 a repeat alone opens nothing');
        key({});
        assert.equal(h.flow.state().overlay, 'pause');
        key({ repeat: true });
        assert.equal(h.flow.state().overlay, 'pause', 'R5 the repeat does not close it again');
        key({});
        assert.equal(h.flow.state().overlay, null);
    }
    // R7: no view at all holds the flight behind the pause menu; Resume builds the view again
    {
        const h = stubHarness();
        const make = h.ST.view2d.create;
        h.ST.view2d.create = () => null;
        await h.flow.debug.newGame({ difficulty: 'normal' });
        h.flow.debug.launch();
        await settleLaunch(h);
        assert.equal(h.flow.state().state, 'space');
        assert.equal(h.flow.state().overlay, 'pause', 'R7 the pause menu opens');
        assert.equal(h.log.toasts.some((t) => t[0] === 'startrader.error.view'), true);
        const tick = h.flow.debug.sim().tick;
        h.env.frames(30);
        assert.equal(h.flow.debug.sim().tick, tick, 'R7 the flight does not run unseen');
        h.ST.view2d.create = make;
        h.flow.actions.closeOverlay();
        await settleLaunch(h);
        assert.equal(h.flow.state().view, '2d', 'R7 Resume builds the view');
        assert.equal(h.flow.state().overlay, null);
        h.env.frames(10);
        assert.ok(h.flow.debug.sim().tick > tick, 'R7 the flight runs again');
    }
    // R9: a music request that went back to the playing track must not leave the key of the cancelled change behind
    {
        const h = stubHarness();
        const asked = [];
        const sim = await launchStub(h, 'normal');
        asked.length = 0;
        // the third request returns to the playing track: the music drops the pending change and answers false
        h.appCtx.music.setSituation = (name) => { asked.push(name); return asked.length !== 3; };
        // the player holds a track for a while (nine seconds out of a fight), so the calm stretches are long
        for (const [alert, ms] of [[0.8, 600], [0.4, 10000], [0.8, 600], [0.4, 10000]]) {
            sim.alert = alert;
            h.env.advance(ms);
        }
        assert.deepEqual(asked.slice(-4), ['combat', 'tension', 'combat', 'tension'], 'R9 the second tension is asked for again');
    }
});

await run('flow-broken-slots-and-strain', REAL_FILES, async () => {
    // H1: a damaged slot is never picked by Continue; the replace question says the old save cannot be read
    {
        const h = stubHarness({ real: true });
        await h.flow.debug.newGame({ difficulty: 'normal', seed: 'BROKEN1' });
        assert.equal(h.flow.actions.saveSlot('1'), true);
        await h.flow.actions.quitToTitle();
        const real = h.ST.save.slots;
        h.ST.save.slots = (st) => real(st).map((r) => (r.slot === 'auto' ? { slot: 'auto', exists: true, broken: true, bytes: 9, savedAt: null } : r));
        assert.equal(h.flow.actions.continueGame(), true);
        assert.equal(h.appCtx.settings.lastSlot, '1', 'H1 continue skipped the damaged autosave');
        await h.flow.actions.quitToTitle();
        const asked = [];
        h.appCtx.kit.confirm = (o) => { asked.push(o.message.key); return Promise.resolve(false); };
        h.flow.actions.goto('newgame');
        assert.equal(await h.flow.actions.newGame({ seed: 'X', name: 'N', scenario: 'trader', difficulty: 'normal' }), false);
        assert.deepEqual(asked, ['startrader.flow.replaceAutoBroken'], 'H1 the question names the unreadable save');
    }
    // H2: a lane hop with too little fuel asks first and strains only on yes
    {
        let found = null;
        for (const seed of ['STRAIN1', 'STRAIN2', 'STRAIN3', 'STRAIN4']) {
            const h = stubHarness({ real: true });
            await h.flow.debug.newGame({ difficulty: 'normal', seed });
            const w = h.flow.debug.world();
            const stats = h.ST.ships.stats(w.player.ship);
            const hop = h.ST.routes.neighbors(h.ST.world.galaxy(w), w.loc.s, stats).find((x) => x.lane && x.fuel >= 2);
            if (hop) { found = { h, hop }; break; }
        }
        assert.ok(found, 'a seed with a lane hop exists');
        const { h, hop } = found;
        const dbg = h.flow.debug;
        const asks = [];
        let reply = false;
        h.appCtx.kit.confirm = (o) => { asks.push(o); return Promise.resolve(reply); };
        const w = dbg.world();
        dbg.give({ fuel: 0 });
        h.ST.course.set(w, { g: w.loc.g, path: [w.loc.s, hop.to] });
        const hp0 = w.player.ship.hp;
        dbg.launch();
        await settleLaunch(h);
        const sim = dbg.sim();
        const C = h.ST.sim.C;
        const free = sim.bodies.reduce((m, b) => Math.max(m, b.x + b.r + C.JUMP_CLEAR + 100), 0);
        Object.assign(h.ST.sim.player(sim), { x: free, y: 0, vx: 0, vy: 0 });
        h.inputHandlers.jump({ action: 'jump' });
        await settleN();
        assert.equal(asks.length, 1, 'H2 one question');
        assert.equal(asks[0].message.key, 'startrader.flow.strainText');
        assert.ok(asks[0].message.params.points > 0 && asks[0].message.params.percent > 0 && asks[0].message.params.days.days > 0);
        assert.equal(sim.jump, null, 'H2 a no starts nothing');
        assert.equal(h.flow.state().paused, false, 'H2 the hold ends with the answer');
        reply = true;
        h.inputHandlers.jump({ action: 'jump' });
        await settleN();
        assert.equal(asks.length, 2);
        assert.ok(sim.jump && sim.jump.strain === true, 'H2 the jump charges as a strained one');
        for (let i = 0; i < 600 && dbg.world().loc.s !== hop.to; i++) dbg.step(60);
        await settleN();
        h.env.advance(6000);
        assert.equal(dbg.world().loc.s, hop.to);
        assert.ok(dbg.world().player.ship.hp < hp0, 'H2 the hull took damage');
        assert.equal(dbg.world().player.ship.fuel, 0);
        assert.ok(dbg.world().log.some((l) => l.text && l.text.key === 'startrader.log.strain'), 'H2 the core wrote the strain line');
        assert.ok(h.log.msgs.some((m) => m.key === 'startrader.log.strain'), 'H2 the line is shown');
    }
});

await run('flow-actions-map', ['flow', 'input'], async () => {
    const env = makeEnv();
    env.load(['core', 'rng', 'input']);
    const input = env.ST().input;
    env.load(['music-tracks', 'flow-space-loading', 'flow-space-actions', 'flow-space-audio', 'flow-space', 'flow-keys', 'flow-logic', 'flow']);
    const actions = Array.from(input.ACTIONS);
    Object.keys(env.ST().flow.ACTION_MAP).forEach((k) => assert.ok(actions.includes(k), k + ' is an input action'));
    actions.forEach((k) => assert.ok(k in env.ST().flow.ACTION_MAP, k + ' has a flow handler'));
    const h = stubHarness();
    await launchStub(h, 'normal');
    ['target_next', 'target_nearest', 'target_cycle'].forEach((a) => h.inputHandlers[a]({ action: a }));
    assert.deepEqual(h.log.modes.filter((m) => !String(m).startsWith('mode:')), ['hostile', 'nearest', 'next']);
});

await run('flow-sfx-names', ['sfx'], () => {
    const env = makeEnv();
    env.load(['core', 'rng', 'sfx-recipes', 'sfx']);
    const names = new Set(env.ST().sfx.NAMES);
    F_JS.forEach((n) => {
        if (!has(n)) return;
        const s = read(n);
        for (const m of s.matchAll(/\bplay\(\s*'([a-z_]+)'/g)) assert.ok(names.has(m[1]), n + ' plays unknown cue ' + m[1]);
    });
});

await run('flow-overlays-port-comm', ['flow-logic', 'flow', 'flow-space-loading', 'flow-space-actions', 'flow-space-audio', 'flow-space', 'flow-keys', 'music-tracks'], async () => {
    const h = stubHarness();
    await h.flow.debug.newGame({});
    const a = h.flow.actions;
    const convo = { id: 'port' };
    assert.equal(a.overlay('comm', { convo, sim: null }), true);
    assert.equal(a.overlay('map'), false, 'map is not a hub overlay');
    assert.equal(a.openOverlay('pause'), true);
    assert.equal(a.openOverlay('help'), false, 'at most two overlays');
    assert.equal(h.flow.state().overlay, 'pause');
    a.back();
    assert.equal(h.flow.state().overlay, 'comm');
    a.endComm(convo);
    assert.equal(h.flow.state().overlay, null);
    assert.ok(h.log.order.includes('dialogue.close:null'));
    assert.ok(!h.log.order.includes('applyAll'), 'a port talk never touches the sim');
    assert.equal(h.flow.state().sim, null);
});

await run('flow-stub-career', ['flow-logic', 'flow', 'flow-space-loading', 'flow-space-actions', 'flow-space-audio', 'flow-space', 'flow-keys', 'music-tracks'], async () => {
    const h = stubHarness();
    await launchStub(h, 'normal');
    assert.equal(h.flow.debug.dock(), true);
    await settleN();
    assert.deepEqual(Array.from(h.flow.debug.autosaves), ['newgame', 'launch', 'dock']);
    assert.equal(h.flow.state().state, 'hub');
    assert.deepEqual(Array.from(h.flow.state().errors), []);
    assert.equal(h.flow.actions.canSave(), true);
    assert.equal(h.flow.actions.saveSlot('1'), true);
    assert.equal(h.flow.actions.loadSlot('1'), true);
    assert.equal(h.flow.state().state, 'hub');
    assert.equal(h.flow.goto('space'), false, 'space needs a sim');
    assert.equal(h.flow.goto('hyper'), false, 'hub to hyper is not in the table');
});

await run('flow-screen-fault', ['flow-logic', 'flow', 'flow-space-loading', 'flow-space-actions', 'flow-space-audio', 'flow-space', 'flow-keys', 'music-tracks'], async () => {
    const h = stubHarness();
    // a screen that throws while it shows: logged once, the transition completes, a card with a way out replaces the broken screen
    const orig = h.ST.screens.hub.create;
    let boom = 2;
    h.ST.screens.hub.create = (c) => {
        const sc = orig(c);
        const show = sc.show;
        sc.show = function (p) { if (boom-- > 0) throw new Error('hub boom'); return show.call(sc, p); };
        return sc;
    };
    await h.flow.debug.newGame({ difficulty: 'normal' });
    assert.equal(h.flow.state().state, 'hub', 'the transition completed');
    assert.deepEqual(h.log.errors.filter((e) => /hub boom/.test(e)).length, 1, 'logged once');
    const cards = () => h.layers.screen.children.filter((n) => /stt-screen--fault/.test(n.className));
    assert.equal(cards().length, 1, 'a fault card is in the screen layer');
    const buttons = (node) => { const out = []; const walk = (n) => { if (n.tagName && String(n.tagName).toUpperCase() === 'BUTTON') out.push(n); (n.children || []).forEach(walk); }; walk(node); return out; };
    assert.equal(buttons(cards()[0]).length, 2, 'retry and quit');
    // another failing show keeps one card; a working one removes it
    h.flow.actions.tab('market');
    assert.equal(cards().length, 1);
    h.flow.actions.tab('market');
    assert.equal(cards().length, 0, 'the card goes when the screen shows');
    // an overlay that cannot show is closed again
    const settingsCreate = h.ST.screens.settings.create;
    h.ST.screens.settings.create = (c) => { const sc = settingsCreate(c); sc.show = () => { throw new Error('settings boom'); }; return sc; };
    assert.equal(h.flow.actions.openOverlay('settings'), false);
    assert.equal(h.flow.state().overlay, null);
    assert.equal(h.log.toasts.some((t) => t[0] === 'startrader.error.screen'), true);
    // a missing screen module leaves a placeholder with the same card
    delete h.ST.screens.hub;
    h.flow.actions.quitToTitle();
    await settleN();
    assert.equal(h.flow.state().state, 'title');
});

await run('flow-mission-news', ['flow-logic', 'flow', 'flow-space-loading', 'flow-space-actions', 'flow-space-audio', 'flow-space', 'flow-keys', 'music-tracks'], async () => {
    const h = stubHarness();
    await launchStub(h, 'normal');
    // the core hands the mission answer to ST.missions.onEvent and drops it: the flow collects it around land
    const done = { state: 'done' };
    h.ST.missions.onEvent = (w, ev) => (ev && ev.type === 'docked'
        ? { changed: [done], msgs: [{ key: 'startrader.mission.msg.done', params: {} }] } : { changed: [], msgs: [] });
    const land = h.ST.world.land;
    h.ST.world.land = (w, sim, id) => { h.ST.missions.onEvent(w, { type: 'docked', dockId: id }); return land(w, sim, id); };
    const before = h.ST.missions.onEvent;
    assert.equal(h.flow.debug.dock(), true);
    await settleN();
    assert.equal(h.flow.state().state, 'hub');
    assert.equal(h.log.toasts.some((t) => t[0] === 'startrader.mission.msg.done' && t[1] === 'good'), true, 'the player reads the result');
    assert.equal(h.log.plays.indexOf('mission_complete') >= 0, true);
    assert.equal(h.ST.missions.onEvent, before, 'the wrapper is removed again');
    const launch = h.ST.world.launch;
    h.ST.missions.onEvent = () => ({ changed: [done], msgs: [{ key: 'startrader.mission.msg.chain_next', params: {} }] });
    h.ST.world.launch = (w) => { h.ST.missions.onEvent(w, { type: 'launched', dockId: w.loc.dock }); return launch(w); };
    assert.ok(h.flow.debug.launch());
    await settleN();
    assert.equal(h.log.toasts.filter(([key]) => key === 'startrader.mission.msg.chain_next').length, 1, 'launch shows the deferred step once');
});

await run('newgame-dice-validate', ['screens-title'], () => {
    const env = makeEnv({ dom: false });
    env.load(['core', 'rng', 'names', 'screens-title']);
    const ng = env.ST().screens.newgame;
    const a = ng.diceSeed('entropy-1');
    assert.equal(a, ng.diceSeed('entropy-1'));
    assert.match(a, /^[a-z]{1,8}(-[a-z]{1,8}){2}$/);
    assert.notEqual(a, ng.diceSeed('entropy-2'));
    const v = ng.validate({ name: '   ' + 'N'.repeat(40) + '\u0007  ', seed: '  hello world  ' });
    assert.equal(v.name.length <= 24, true);
    assert.equal(v.seed, 'hello world');
    assert.ok(Array.isArray(v.errors));
});

await run('hub-available', ['screens-hub'], () => {
    const env = makeEnv({ dom: false });
    env.load(['screens-hub']);
    const hub = env.ST().screens.hub;
    const av = (services) => JSON.parse(JSON.stringify(hub.available({ services })));
    assert.deepEqual(av({ shipyard: 0, outfitter: 0, cantina: false, admin: false }),
        { market: true, shipyard: false, outfitter: true, cantina: false, admin: false, map: true, status: true });
    assert.deepEqual(av({ shipyard: 2, outfitter: 3, cantina: true, admin: true }),
        { market: true, shipyard: true, outfitter: true, cantina: true, admin: true, map: true, status: true });
    assert.deepEqual(Array.from(hub.TABS), ['market', 'shipyard', 'outfitter', 'cantina', 'admin', 'map', 'status']);
    assert.deepEqual(Array.from(hub.securityDots(3)), [true, true, true, false, false]);
    assert.deepEqual(Array.from(hub.securityDots(0)), [false, false, false, false, false]);
    assert.equal(hub.securityDots(9).filter(Boolean).length, 5);
});

function marketEnv() {
    const env = makeEnv({ dom: false });
    env.load(['core', 'rng', 'data-goods', 'screens-market']);
    return env;
}

await run('market-rooms-rows', ['screens-market'], () => {
    const env = marketEnv();
    const ST = env.ST();
    const m = ST.screens.market;
    for (const canBuy of [true, false]) for (const canSell of [true, false]) for (const black of [true, false]) {
        const want = black ? 'back' : (canBuy || canSell ? 'front' : 'none');
        assert.equal(m.roomOf({ state: 'legal', canBuy, canSell, black }), want);
        assert.equal(m.roomOf({ state: 'legal', canBuy, canSell, black, room: want }), want);
    }
    const ids = ST.goods.LIST.slice(0, 6).map((g) => g.id);
    const goods = {};
    ids.forEach((id, i) => { goods[id] = { id, buy: 10 + i, sell: 8 + i, stock: 5 * i, s0: 20, trend: 0, specialty: null }; });
    const rooms = { [ids[0]]: 'front', [ids[1]]: 'front', [ids[2]]: 'back', [ids[3]]: 'back', [ids[4]]: 'none', [ids[5]]: 'front' };
    ST.economy = { market: () => ({ order: ids, goods }), legality: (w, d, id) => ({ state: 'legal', room: rooms[id], canBuy: rooms[id] !== 'none', canSell: rooms[id] !== 'none', black: rooms[id] === 'back' }) };
    const world = { player: { cargo: { [ids[3]]: { qty: 4, cost: 40, hot: 1 }, [ids[4]]: { qty: 2, cost: 10, hot: 0 } } } };
    const idsOf = (room, filter) => Array.from(m.rowsFor(world, {}, room, filter), (r) => r.id);
    assert.deepEqual(idsOf('front', 'all'), [ids[0], ids[1], ids[3], ids[4], ids[5]], 'front plus held goods of other rooms');
    assert.deepEqual(idsOf('back', 'all'), [ids[2], ids[3], ids[4]]);
    const cat = ST.goods.get(ids[0]).cat;
    idsOf('front', cat).forEach((id) => assert.equal(ST.goods.get(id).cat, cat));
    const row = m.rowsFor(world, {}, 'back', 'all').find((r) => r.id === ids[3]);
    assert.deepEqual([row.eq, row.qty, row.cost, row.hot, row.room], [20, 4, 40, 1, 'back']);
    assert.equal(m.rowsFor(world, {}, 'front', 'all').find((r) => r.id === ids[4]).room, 'none');
});

await run('market-supply-dir', ['screens-market'], () => {
    const m = marketEnv().ST().screens.market;
    assert.equal(m.supplyDir(10, 100, 1), 'up');
    assert.equal(m.supplyDir(500, 100, -1), 'down');
    assert.equal(m.supplyDir(10, 100, 0), 'flat');
    assert.equal(m.supplyDir(79, 100), 'up');
    assert.equal(m.supplyDir(80, 100), 'flat');
    assert.equal(m.supplyDir(120, 100), 'flat');
    assert.equal(m.supplyDir(121, 100), 'down');
});

await run('market-norm-band', ['screens-market'], () => {
    const m = marketEnv().ST().screens.market;
    const pick = (b) => b && [b.pct, b.tone, b.strong];
    assert.deepEqual(pick(m.normBand(53, 70, 'buy')), [-24, 'good', false]);
    assert.deepEqual(pick(m.normBand(95, 70, 'buy')), [36, 'bad', true]);
    assert.equal(m.normBand(72, 70, 'buy').tone, 'norm');
    assert.deepEqual(pick(m.normBand(80, 70, 'sell')), [14, 'good', false]);
    assert.equal(m.normBand(50, 70, 'sell').tone, 'bad');
    assert.equal(m.normBand(80, 0, 'buy'), null);
});

await run('market-portrait-mood', ['screens-market'], () => {
    const m = marketEnv().ST().screens.market;
    assert.equal(m.portraitMood(-1, 'fail', 10, true), 1, 'talking beats events');
    assert.equal(m.portraitMood(0, 'deal', 100, false), 2);
    assert.equal(m.portraitMood(0, 'win', 2499, false), 2);
    assert.equal(m.portraitMood(0, 'fail', 100, false), 3);
    assert.equal(m.portraitMood(0.9, 'insult', 100, false), 3);
    assert.equal(m.portraitMood(0.9, 'none', 100, false), 0);
    assert.equal(m.portraitMood(0, 'deal', 2500, false), 0, 'events expire');
    assert.equal(m.portraitMood(0.4, null, 0, false), 2);
    assert.equal(m.portraitMood(-0.4, null, 0, false), 3);
    assert.equal(m.portraitMood(0.39, null, 0, false), 0);
});

await run('screens-hub-market-render', ['screens-hub', 'screens-market', 'screens-market-deals', 'ui-kit', 'ui-kit-icons', 'ui-kit-text'], async () => {
    const env = makeEnv();
    env.load(['core', 'rng', 'data-goods', 'data-species', 'ui-kit-text', 'ui-kit', 'ui-kit-icons', 'screens-hub', 'screens-market-deals', 'screens-market']);
    const ST = env.ST();
    const doc = env.g.document;
    const ctl = new AbortController();
    const ids = ST.goods.LIST.slice(0, 8).map((g) => g.id);
    const goods = {};
    ids.forEach((id, i) => { goods[id] = { id, buy: 10 + i, sell: 8 + i, stock: 4 * i, s0: 20, trend: i % 3 - 1, specialty: i === 1 ? { localName: 'Local grain' } : null }; });
    const dock = { id: 'g0-s0-b1', name: 'Orvo II', kind: 'city', tech: 7, government: 'corporate', economy: 'industrial', pop: 9, clan: null, services: { shipyard: 1, outfitter: 1, cantina: true, admin: false, blackMarket: true } };
    const world = { seed: 's', day: 14, loc: { g: 0, s: 0, dock: dock.id }, merchants: {}, news: [{ text: { key: 'startrader.news.x', params: {} } }], player: { credits: 500, ship: { fuel: 3 }, cargo: { [ids[2]]: { qty: 3, cost: 30, hot: 0 } } } };
    const trades = [];
    ST.economy = {
        market: () => ({ order: ids, goods }), remember() {}, fuelPrice: () => 5, bestKnown: () => [], haggle: () => ({ ok: true, outcome: 'better' }),
        legality: (w, d, id) => ({ state: 'legal', room: id === ids[7] ? 'back' : 'front', canBuy: true, canSell: true, black: id === ids[7] }),
        quote: (w, d, id, q) => ({ ok: true, total: q * goods[id].buy }), trade: (w, d, id, q, side) => { trades.push([id, q, side]); return { ok: true }; }
    };
    ST.npc = { merchant: () => ({ name: 'Ossk', species: 'human', temper: 'shrewd', char: 'm-human-1' }), line: (n, sit) => ({ key: 'startrader.npc.' + sit, params: {} }), mood: () => 0 };
    ST.player = { cargoQty: () => 3, refuel: () => ({ units: 2, paid: 10 }), rep: () => 4 };
    ST.ships = { stats: () => ({ cargo: 20, fuel: 8, trade: 0 }), cargoFree: () => 10, cargoUsed: () => 3 };
    ST.law = { status: () => ({ state: 'clean' }) };
    ST.world = { dock: () => dock, diplo: () => ({}), system: () => ({ name: 'Orvo' }), galaxy: () => ({ name: 'Thessa' }) };
    ST.galaxy = { body: () => ({ kind: 'city' }), dock: () => dock };
    ST.diplomacy = { ownerKey: () => null, security: () => 3 };
    ST.factions = { get: () => null };
    const t = (k) => k;
    let api = null;
    const fmt = ST.kit.format.create('en', (k, p) => api.fill(k, p));
    api = ST.kit.makeText({ dict: {}, fallback: {}, fmt });
    const layers = { modal: doc.createElement('div'), toast: doc.createElement('div') };
    const kitOpts = { t: api.t, fill: api.fill, text: api.text, fmt, locale: 'en', signal: ctl.signal, sfx: null, layers, reduced: () => true };
    const kit = ST.kit.create(kitOpts);
    ST.kitIcons.attach(kit, kitOpts);
    const commits = [];
    const screens = {};
    const ctx = {
        el: ST.kit.el, kit, t: api.t, fill: api.fill, text: api.text, fmt, world: () => world, dock: () => dock, sim: () => null,
        screen: (name) => screens[name] || (screens[name] = name === 'market' ? ST.screens.market.create(ctx) : { root: doc.createElement('div'), show() {}, hide() {}, refresh() {}, dispose() {} }),
        actions: { commit: (r) => commits.push(r), tab: () => {}, launch: () => commits.push('launch'), nextHop: () => null },
        art: { url: () => null, onChange: () => () => {} }, portraits: { draw: () => true }, planetArt: { thumb: () => doc.createElement('canvas') },
        sfx: null, signal: ctl.signal, reduced: () => true
    };
    const hub = ST.screens.hub.create(ctx);
    hub.show({ tab: 'market' });
    assert.equal(hub.current(), 'market');
    assert.equal(hub.root.querySelector('.stt-hub__tabs').querySelectorAll('[role="tab"]').length, 7, 'seven hub tabs');
    const market = screens.market;
    const cards = market.root.querySelectorAll('.stt-good');
    assert.equal(cards.length, 7, 'front room cards plus held goods');
    assert.equal(market.key({ key: 'b' }), true);
    assert.equal(trades.length, 1);
    assert.equal(trades[0][2], 'buy');
    assert.ok(commits.includes('trade'));
    assert.equal(market.key({ key: 'r' }), true, 'back room toggle');
    assert.equal(market.root.classList.contains('stt-market--back'), true);
    assert.equal(market.root.querySelectorAll('.stt-good').length, 2, 'back room goods plus held goods');
    market.frame(1);
    hub.refresh();
    hub.resize(700, 500);
    hub.hide();
    ctl.abort();
});

await run('app-lifecycle', ['app', 'flow-logic', 'flow', 'flow-space-loading', 'flow-space-actions', 'flow-space-audio', 'flow-space', 'flow-keys', 'ui-kit', 'ui-kit-text', 'ui-kit-icons'], async () => {
    const env = makeEnv();
    const urls = [];
    env.g.fetch = async (url) => {
        urls.push(url);
        return { ok: true, text: async () => JSON.stringify({ 'startrader.boot.loading': 'Go', 'bad': 5 }) };
    };
    env.g.StarTraderDebug = true;
    env.load(['core', 'rng', 'music-tracks', 'ui-kit-text', 'ui-kit', 'ui-kit-icons', 'flow-space-loading', 'flow-space-actions', 'flow-space-audio', 'flow-space', 'flow-keys', 'flow-logic', 'flow', 'app']);
    const ST = env.ST();
    const doc = env.g.document;
    const quiet = () => ({ unlock: () => Promise.resolve(true), play() {}, loop() { return null; }, suspend() {}, resume() {}, setVolume() {}, setMuted() {}, setSituation: () => true, state: () => ({ state: 'blocked' }), dispose() {} });
    let artLoads = 0;
    let artDisposes = 0;
    ST.art = { load: () => { artLoads += 1; return Promise.resolve(true); }, dispose: () => { artDisposes += 1; } };
    ST.sfx = { NAMES: [], create: quiet };
    ST.music = { create: quiet };
    const missingModules = env.run('StarTraderApp');
    const host = doc.createElement('div');
    doc.body.appendChild(host);
    missingModules.render(host, 'w0', { t: (k) => k, isActive: () => true, lang: 'xx' });
    await settleN(10);
    const failed = host.children[0];
    assert.equal(failed.dataset.sttReady, undefined);
    assert.equal(failed.querySelector('.stt-boot__status').textContent, 'startrader.error.modules');
    assert.equal(failed.querySelectorAll('button').length, 1, 'retry button');
    missingModules.dispose('w0');
    assert.equal(host.children.length, 0);
    ST.world = { dock: () => null };
    ST.sim = {};
    ST.save = { slots: () => [] };
    ST.screens = { title: { create: () => ({ root: doc.createElement('section'), show() {}, hide() {}, refresh() {}, dispose() {} }) } };
    const app = env.run('StarTraderApp');
    app.render(host, 'w1', { t: (k) => (k === 'desktop.app_startrader' ? 'StarTrader' : k), isActive: () => true, lang: 'de-DE' });
    await settleN(10);
    const root = host.children[0];
    assert.equal(root.dataset.sttReady, '1');
    assert.equal(root.dataset.sttState, 'title');
    assert.equal(root.getAttribute('lang'), 'de');
    assert.equal(root.getAttribute('aria-label'), 'StarTrader');
    assert.equal(root.dataset.sttMusic, undefined);
    assert.ok(urls.some((u) => u.startsWith('/lang/startrader/de.json?v=')) && urls.some((u) => u.startsWith('/lang/startrader/en.json?v=')));
    const snap = app.debug.snapshot();
    assert.deepEqual([snap.ready, snap.state, snap.locale, snap.dictKeys, artLoads], [true, 'title', 'de', 1, 1]);
    assert.equal(app.debug.sim(), null);
    assert.equal(app.debug.dock(), false);
    // G2: a second window runs no game: it shows the card, writes no save and its button brings the first window forward
    const host2 = doc.createElement('div');
    doc.body.appendChild(host2);
    const focused = [];
    const writes = [];
    ST.save.write = (...args) => { writes.push(args); return { ok: true }; };
    app.render(host2, 'w2', { t: (k) => k, isActive: () => true, focusWindow: (id) => focused.push(id) });
    await settleN(10);
    const card = host2.children[0];
    assert.equal(card.dataset.sttCard, 'other-window');
    assert.equal(card.dataset.sttState, undefined, 'no game state in the card');
    assert.equal(card.dataset.sttReady, '1');
    assert.equal(card.querySelectorAll('button').length, 2);
    card.querySelectorAll('button')[0].dispatchEvent({ type: 'click' });
    assert.deepEqual(focused, ['w1']);
    assert.equal(app.debug.session(), 'w1', 'the card is not a game session');
    assert.equal(app.debug.snapshot().state, 'title');
    assert.equal(writes.length, 0, 'the second window writes no save');
    app.dispose('w2');
    assert.equal(host2.children.length, 0);
    // the first window gone: a window can start the game again
    app.dispose('w1');
    app.render(host, 'w3', { t: (k) => k, isActive: () => true });
    await settleN(10);
    assert.equal(host.children[0].dataset.sttReady, '1');
    assert.equal(app.debug.session(), 'w3');
    app.dispose('w3');
    assert.equal(app.debug.session(), null);
    assert.equal(host.children.length, 0);
    assert.equal(artDisposes, 2, 'one ST.art.dispose per session');
    assert.equal(app.debug.snapshot(), null);
    assert.equal(app.debug.step(3).length, 0);
});

await run('app-debug-switch-before-close', ['app', 'flow-logic', 'flow', 'flow-space-loading', 'flow-space-actions', 'flow-space-audio', 'flow-space', 'flow-keys', 'ui-kit', 'ui-kit-text', 'ui-kit-icons'], async () => {
    // G4: without window.StarTraderDebug the page gets no debug interface at all
    const bare = makeEnv();
    bare.load(['core', 'rng', 'music-tracks', 'ui-kit-text', 'ui-kit', 'ui-kit-icons', 'flow-space-loading', 'flow-space-actions', 'flow-space-audio', 'flow-space', 'flow-keys', 'flow-logic', 'flow', 'app']);
    const shipped = bare.run('StarTraderApp');
    assert.equal(shipped.debug, undefined, 'the shipped desktop has no debug object');
    assert.equal(typeof shipped.render, 'function');
    assert.equal(bare.run('typeof StarTraderApp.debug'), 'undefined');
    const harness = makeEnv();
    harness.g.StarTraderDebug = true;
    harness.load(['core', 'rng', 'music-tracks', 'ui-kit-text', 'ui-kit', 'ui-kit-icons', 'flow-space-loading', 'flow-space-actions', 'flow-space-audio', 'flow-space', 'flow-keys', 'flow-logic', 'flow', 'app']);
    assert.equal(typeof harness.run('StarTraderApp').debug.newGame, 'function');
    const lax = makeEnv();
    lax.g.StarTraderDebug = 'yes';
    lax.load(['app']);
    assert.equal(lax.run('StarTraderApp').debug, undefined, 'only the boolean true opens it');
    // G3: the window's before-close handler answers no in flight until the player confirms, yes at a dock
    const h = stubHarness({ real: true });
    const answers = [];
    let reply = false;
    h.appCtx.kit.confirm = (o) => { answers.push(o.message.key); return Promise.resolve(reply); };
    await h.flow.debug.newGame({ difficulty: 'normal' });
    assert.equal(await h.flow.confirmClose(), true, 'at a dock the window closes at once');
    assert.deepEqual(answers, []);
    h.flow.debug.launch();
    await settleLaunch(h);
    assert.equal(h.flow.state().state, 'space');
    assert.equal(await h.flow.confirmClose(), false, 'in flight the answer is no until the player confirms');
    assert.deepEqual(answers, ['startrader.flow.quitSpace']);
    reply = true;
    assert.equal(await h.flow.confirmClose(), true);
    assert.equal(h.flow.state().state, 'space', 'asking does not leave the flight by itself');
    const hard = stubHarness({ real: true });
    const hardAsks = [];
    hard.appCtx.kit.confirm = (o) => { hardAsks.push(o.message.key); return Promise.resolve(false); };
    await hard.flow.debug.newGame({ difficulty: 'hard' });
    hard.flow.debug.launch();
    await settleLaunch(hard);
    assert.equal(await hard.flow.confirmClose(), false);
    assert.deepEqual(hardAsks, ['startrader.flow.quitSpaceHard']);
    assert.equal(hard.flow.state().state, 'space');
    assert.equal(hard.flow.state().paused, false, 'the hold ends with the answer');
    // the app registers the handler through the shell and closes at once while no game runs
    const env = makeEnv();
    env.g.fetch = async () => ({ ok: true, text: async () => '{}' });
    env.g.StarTraderDebug = true;
    env.load(['core', 'rng', 'music-tracks', 'ui-kit-text', 'ui-kit', 'ui-kit-icons', 'flow-space-loading', 'flow-space-actions', 'flow-space-audio', 'flow-space', 'flow-keys', 'flow-logic', 'flow', 'app']);
    const ST = env.ST();
    ST.world = { dock: () => null };
    ST.sim = {};
    ST.save = { slots: () => [] };
    ST.screens = { title: { create: () => ({ root: env.g.document.createElement('section'), show() {}, hide() {}, refresh() {}, dispose() {} }) } };
    const host = env.g.document.createElement('div');
    env.g.document.body.appendChild(host);
    const handlers = new Map();
    const app = env.run('StarTraderApp');
    app.render(host, 'wc', { t: (k) => k, isActive: () => true, setWindowBeforeClose: (id, fn) => handlers.set(id, fn) });
    assert.equal(typeof handlers.get('wc'), 'function', 'the app registers a before-close handler');
    assert.equal(await handlers.get('wc')(), true, 'before the game booted the window closes at once');
    await settleN(10);
    assert.equal(await handlers.get('wc')(), true, 'at the title the window closes at once');
    app.dispose('wc');
    assert.equal(await handlers.get('wc')(), true, 'a disposed session never blocks the close');
});

await run('market-situations', ['screens-market', 'npc'], () => {
    const env = makeEnv({ dom: false });
    env.load(REAL_CORE.filter((n) => has(n)).concat(['screens-market']));
    const ST = env.ST();
    ST.screens.market.SITUATIONS.forEach((s) => assert.ok(ST.npc.SITUATIONS.includes(s), s));
});

function cssScope(css, label, allowFonts) {
    const stripped = css.replace(/\/\*[\s\S]*?\*\//g, '');
    assert.ok(!/@import/.test(stripped), label + ' has @import');
    const urls = stripped.match(/url\(/g) || [];
    assert.ok(allowFonts ? urls.length === 2 : urls.length === 0, label + ' has ' + urls.length + ' url() values');
    assert.ok(!/\.cc-/.test(stripped) && !/\.ad-|[\s.]ad-[a-z]/.test(stripped), label + ' uses a forbidden class prefix');
    const important = (stripped.match(/!important/g) || []).length;
    assert.equal(important, allowFonts ? 1 : 0, label + ' !important count');
    // selectors: walk the top level and the media blocks
    const walk = (text, inMotion) => {
        let i = 0;
        while (i < text.length) {
            const open = text.indexOf('{', i);
            if (open < 0) break;
            const head = text.slice(i, open).trim();
            let depth = 1;
            let j = open + 1;
            while (j < text.length && depth) {
                if (text[j] === '{') depth += 1;
                else if (text[j] === '}') depth -= 1;
                j += 1;
            }
            const body = text.slice(open + 1, j - 1);
            if (head.startsWith('@media')) {
                assert.ok(/prefers-reduced-motion:\s*no-preference/.test(head), label + ': unknown media ' + head);
                walk(body, true);
            } else if (head.startsWith('@container')) {
                // a size query on a named container of the game: its rules follow the same scope rules
                assert.ok(/^@container\s+stt-[a-z]+\s*\(/.test(head), label + ': unnamed container query ' + head);
                walk(body, inMotion);
            } else if (head.startsWith('@keyframes')) {
                assert.ok(/^@keyframes\s+stt-/.test(head), label + ': keyframes name ' + head);
                assert.ok(inMotion || !/animation/.test(''), 'keyframes');
            } else if (head.startsWith('@font-face')) {
                assert.ok(allowFonts, label + ': @font-face');
            } else if (head) {
                head.split(',').map((s) => s.trim()).forEach((sel) => assert.ok(/^\.stt-app\b/.test(sel), label + ': selector outside .stt-app: ' + sel));
                if (!inMotion) assert.ok(!/\b(transition|animation)\s*:/.test(body), label + ': motion outside the gate in ' + head);
                else assert.ok(/:not\(\.stt-reduced\)/.test(head), label + ': motion rule without :not(.stt-reduced): ' + head);
            }
            i = j;
        }
    };
    walk(stripped, false);
}

await run('css-scope-guards', ['css:' + CSS_HUB], () => {
    cssScope(readRel(CSS_HUB), 'hub.css', false);
    if (has('css:' + CSS_BASE)) {
        const base = readRel(CSS_BASE);
        assert.ok(/\.stt-music-host/.test(base) && /\.stt-music-host:not\(\.stt-is-open\)/.test(base), 'music slot rules');
        assert.ok(/\.stt-app \[hidden\] \{ display: none !important; \}/.test(base), 'hidden rule');
        assert.equal((base.replace(/\/\*[\s\S]*?\*\//g, '').match(/url\(/g) || []).length, 2, 'only the two fonts');
        assert.equal((base.match(/!important/g) || []).length, 1);
    }
});

await run('css-shared-classes', ['css:' + CSS_BASE, 'ui-kit'], () => {
    const env = makeEnv({ dom: false });
    env.load(['ui-kit-text', 'ui-kit']);
    const css = readRel(CSS_BASE);
    env.ST().kit.SHARED_CLASSES.forEach((c) => assert.ok(new RegExp('\\.' + c.replace(/[-_]/g, '\\$&') + '(?![\\w-])').test(css), 'sheet lacks .' + c));
});

await run('i18n-f-coverage', ['json:f2', 'json:f1', 'json:a'].concat(F_OWN), () => {
    const dir = path.join(ROOT_DIR, 'assets/startrader/i18n/en');
    const frags = {};
    fs.readdirSync(dir).filter((f) => f.endsWith('.json')).forEach((f) => { frags[f.slice(0, -5)] = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')); });
    // the dictionary is the merge of all fragments on disk; a key whose owner fragment is not written yet is pending
    const all = new Set(Object.values(frags).flatMap((o) => Object.keys(o)));
    const ownerFrags = ['c', 'd', 'e', 'm'];
    const absentOwners = ownerFrags.filter((n) => !frags[n]);
    const f2 = Object.keys(frags.f2);
    const owned = /^startrader\.(boot|error|hub|market|flow)\./;
    f2.forEach((k) => assert.ok(owned.test(k), 'f2.json holds a key of another family: ' + k));
    // no key of f1 or f2 is defined a second time in another fragment
    Object.keys(frags).filter((n) => n !== 'f1' && n !== 'f2').forEach((n) => {
        Object.keys(frags[n]).forEach((k) => assert.ok(!(k in frags.f1) && !(k in frags.f2), 'key of f1/f2 also defined in ' + n + '.json: ' + k));
    });
    const ownAreas = new Set(Object.keys(frags.f1).concat(f2).map((k) => k.split('.').slice(0, 2).join('.')));
    const used = new Set();
    const prefixes = [];
    F_OWN.forEach((n) => {
        for (const m of read(n).matchAll(/['"`](startrader\.[A-Za-z0-9_.]+)['"`]/g)) {
            const key = m[1];
            if (key.endsWith('.')) prefixes.push(key);
            else used.add(key);
        }
    });
    const pendingKeys = [];
    const missingKey = (k, what) => {
        const own = ownAreas.has(k.split('.').slice(0, 2).join('.'));
        if (!own && allowMissing && absentOwners.length) { pendingKeys.push(k); return; }
        assert.fail(what + ': ' + k);
    };
    used.forEach((k) => { if (!all.has(k)) missingKey(k, 'text key without a fragment entry'); });
    prefixes.forEach((p) => { if (!Array.from(all).some((k) => k.startsWith(p))) missingKey(p, 'no key under'); });
    f2.forEach((k) => assert.ok(used.has(k) || prefixes.some((p) => k.startsWith(p)), 'unused key in f2.json: ' + k));
    if (pendingKeys.length) {
        pendingCount += 1;
        console.log('PENDING i18n-f-coverage keys of ' + absentOwners.join(', ') + '.json (not on disk yet): ' + pendingKeys.length + ' (' + pendingKeys.slice(0, 6).join(', ') + ')');
    }
});

// the help screen builds its text keys from lists: every key the game listens to has a label there, every topic all its paragraphs
await run('help-texts', ['input', 'screens-menus'], () => {
    const env = makeEnv({ dom: false });
    env.load(['input', 'screens-menus']);
    const { input, screens } = env.ST();
    const dir = path.join(ROOT_DIR, 'assets/startrader/i18n/en');
    const en = Object.assign({}, ...fs.readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'))));
    Object.keys(input.BINDINGS).concat(Object.keys(input.CONTINUOUS)).forEach((id) => assert.ok(en['startrader.help.key.' + id], 'the help has no label for the key ' + id));
    const { TOPICS, PARAGRAPHS } = screens.help;
    assert.deepStrictEqual(Object.keys(PARAGRAPHS).sort(), Array.from(TOPICS).sort());
    TOPICS.forEach((id) => {
        assert.ok(en['startrader.help.' + id + '.title'], 'no title for the topic ' + id);
        const n = Object.keys(en).filter((k) => new RegExp('^startrader\\.help\\.' + id + '\\.p\\d+$').test(k)).length;
        assert.equal(PARAGRAPHS[id], n, 'paragraphs of the topic ' + id);
        for (let i = 1; i <= n; i++) assert.ok(en['startrader.help.' + id + '.p' + i], id + ' p' + i);
    });
});

await run('i18n-glossary', [], () => {
    // glossary (documentation/startrader.md, Texts and translations): en says "job", never "mission"; "Board" is only for boarding a ship,
    // the cantina list is the "Job board". de says Ruf (not Ansehen), Leicht (Easy), Auftrag (not Mission), Auftragstafel.
    const load = (loc) => {
        const dir = path.join(ROOT_DIR, 'assets/startrader/i18n', loc);
        const out = [];
        fs.readdirSync(dir).filter((f) => f.endsWith('.json')).forEach((f) => {
            const o = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
            Object.keys(o).forEach((k) => { if (typeof o[k] === 'string') out.push([f + ' ' + k, o[k]]); });
        });
        return out;
    };
    load('en').forEach(([k, v]) => {
        assert.ok(!/\bmissions?\b/i.test(v), 'en value says mission instead of job: ' + k);
        assert.ok(!/\b(the|cantina|mission|bounty) board\b/i.test(v), 'en value uses board for the job list (say Job board): ' + k);
    });
    load('de').forEach(([k, v]) => {
        assert.ok(!v.includes('Ansehen'), 'de value says Ansehen for standing (say Ruf): ' + k);
        assert.ok(!v.includes('Mission'), 'de value says Mission (say Auftrag): ' + k);
        assert.ok(!/^Einfach\b/.test(v), 'de value says Einfach (the difficulty is Leicht): ' + k);
        assert.ok(!/(^|[^s-])[Tt]afel\b/.test(v), 'de value says Tafel for the job list (say Auftragstafel): ' + k);
    });
    const de = Object.fromEntries(load('de'));
    assert.strictEqual(de['f1.json startrader.difficulty.easy.name'], 'Leicht');
});

console.log('ok ' + passed + ' checks, ' + pendingCount + ' pending');
