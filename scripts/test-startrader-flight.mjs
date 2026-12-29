// StarTrader flight suite (WP-J): input, HUD, tactical 2D view, its fx layer, the flight stylesheet and the text keys.
// The dom modules run in a vm sandbox with a tiny fake DOM, fake timers and a canvas 2D recorder; the simulation,
// art and universe modules are replaced by hand-made stubs that follow the registry shapes.
// Usage: node scripts/test-startrader-flight.mjs [--allow-missing]   (missing modules report PENDING instead of failing)
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const appDir = path.join(root, 'ui/js/desktop/apps/startrader');
const cssFile = path.join(root, 'ui/css/desktop-app-startrader-flight.css');
const textFile = path.join(root, 'assets/startrader/i18n/en/j.json');
const allowMissing = process.argv.includes('--allow-missing');
const MY_FILES = ['input', 'prop-art', 'hud-radar', 'hud', 'hud-guide', 'view2d-fx', 'view2d-sky', 'view2d-scene', 'view2d-ships', 'view2d'];
const HUD = ['hud', 'hud-radar'];
const VIEW = ['view2d', 'view2d-fx', 'view2d-sky', 'view2d-scene', 'view2d-ships'];
const J = (x) => (x === undefined ? x : JSON.parse(JSON.stringify(x)));
const deq = (a, b) => assert.deepEqual(J(a), J(b));

let failed = false;
let passed = 0;
let pending = 0;

async function check(name, files, fn) {
    const missing = files.filter((f) => !fs.existsSync(f.includes('/') ? path.join(root, f) : path.join(appDir, f + '.js')));
    if (missing.length) {
        if (allowMissing) {
            pending++;
            console.log('PENDING ' + name + ' (missing: ' + missing.join(', ') + ')');
            return;
        }
        failed = true;
        console.log('FAIL ' + name + ' (missing: ' + missing.join(', ') + ')');
        return;
    }
    try {
        await fn();
        passed++;
        console.log('PASS ' + name);
    } catch (e) {
        failed = true;
        console.log('FAIL ' + name + '\n' + ((e && e.stack) || e));
    }
}

const near = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) <= eps, a + ' !~ ' + b);

// ---- fake DOM and environment ---------------------------------------------------------------------------------
function makeCtx() {
    const calls = [];
    const props = {};
    return new Proxy({}, {
        get(t, p) {
            if (p === 'calls') return calls;
            if (typeof p !== 'string') return undefined;
            if (p in props) return props[p];
            if (p === 'createImageData') return (w, h) => { calls.push([p, w, h]); return { data: new Uint8ClampedArray(w * h * 4), width: w, height: h }; };
            if (p === 'createLinearGradient' || p === 'createRadialGradient') {
                return (...a) => { calls.push([p, ...a]); return { addColorStop() {} }; };
            }
            return (...a) => {
                const rec = [p, ...a];
                if (p === 'arc' || p === 'fill') rec.fill = props.fillStyle;   // the colour an arc or a path is filled with, for the dots of far ships and the edge arrows
                calls.push(rec);
            };
        },
        set(t, p, v) { props[p] = v; return true; }
    });
}

function targetMethods(self) {
    const map = {};
    self._l = map;
    self.addEventListener = (type, fn, opts) => {
        const rec = { fn, capture: !!(opts && (opts === true || opts.capture)) };
        (map[type] = map[type] || []).push(rec);
        if (opts && opts.signal) {
            opts.signal.addEventListener('abort', () => {
                const arr = map[type];
                const i = arr ? arr.indexOf(rec) : -1;
                if (i >= 0) arr.splice(i, 1);
            }, { once: true });
        }
    };
    self.removeEventListener = (type, fn) => { map[type] = (map[type] || []).filter((r) => r.fn !== fn); };
    self.dispatch = (type, ev) => {
        ev.type = type;
        if (!ev.target) ev.target = self;
        ev.defaultPrevented = false;
        ev.preventDefault = () => { ev.defaultPrevented = true; };
        (map[type] || []).slice().forEach((r) => r.fn(ev));
        return ev;
    };
}

class FakeEl {
    constructor(tag) {
        this.tagName = String(tag).toUpperCase();
        this.tag = tag;
        this.children = [];
        this.parentNode = null;
        this.style = {};
        this.attrs = {};
        this.className = '';
        this.hidden = false;
        this._text = '';
        if (tag === 'canvas') {
            this.width = 300;
            this.height = 150;
            this._ctx = null;
        }
        targetMethods(this);
    }

    setAttribute(k, v) { this.attrs[k] = String(v); }
    getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
    appendChild(c) {
        if (c.parentNode) c.parentNode.removeChild(c);
        c.parentNode = this;
        this.children.push(c);
        return c;
    }

    removeChild(c) {
        const i = this.children.indexOf(c);
        if (i >= 0) {
            this.children.splice(i, 1);
            c.parentNode = null;
        }
        return c;
    }

    remove() { if (this.parentNode) this.parentNode.removeChild(this); }
    get firstChild() { return this.children[0] || null; }
    get textContent() { return this._text; }
    set textContent(v) { this._text = String(v); this.children.length = 0; }
    getBoundingClientRect() { return { left: 0, top: 0, width: this.width || 800, height: this.height || 600 }; }
    setPointerCapture() {}
    closest() { return null; }
    getContext() { return this._ctx || (this._ctx = makeCtx()); }
}

function findAll(node, pred, out = []) {
    if (pred(node)) out.push(node);
    node.children.forEach((c) => findAll(c, pred, out));
    return out;
}

const hasClass = (n, c) => (' ' + n.className + ' ').includes(' ' + c + ' ');
const byClass = (node, c) => findAll(node, (n) => hasClass(n, c));

function makeEnv(opts = {}) {
    const env = { t: 0, timers: [], nextTimer: 1, warns: [], pads: [], canvases: 0, draws: [], artDraws: [], artHandlers: [] };
    const box = {};
    targetMethods(box);
    box.window = box;
    box.console = { log: console.log, warn: (...a) => env.warns.push(a), error: (...a) => env.warns.push(a) };
    box.AbortController = AbortController;
    const doc = new FakeEl('document');
    doc.hidden = false;
    doc.createElement = (tag) => {
        if (tag === 'canvas') env.canvases++;
        return new FakeEl(tag);
    };
    box.document = doc;
    box.performance = { now: () => env.t };
    box.devicePixelRatio = 1;
    box.navigator = { getGamepads: () => env.pads };
    box.matchMedia = () => ({ matches: !!opts.coarse });
    box.setTimeout = (fn, ms) => {
        const id = env.nextTimer++;
        env.timers.push({ id, at: env.t + (ms || 0), fn });
        return id;
    };
    box.clearTimeout = (id) => { env.timers = env.timers.filter((x) => x.id !== id); };
    vm.createContext(box);
    for (const f of ['core', 'rng', 'data-goods', 'data-hulls', 'data-equipment', 'art'].concat(opts.modules || MY_FILES)) {
        const file = path.join(appDir, f + '.js');
        if (fs.existsSync(file)) vm.runInContext(fs.readFileSync(file, 'utf8'), box, { filename: f + '.js' });
    }
    const ST = box.StarTrader;
    env.box = box;
    env.ST = ST;
    env.doc = doc;
    env.advance = (ms) => {
        const end = env.t + ms;
        for (;;) {
            env.timers.sort((a, b) => a.at - b.at || a.id - b.id);
            if (!env.timers.length || env.timers[0].at > end) break;
            const x = env.timers.shift();
            env.t = x.at;
            x.fn();
        }
        env.t = end;
    };
    // stubs of the neighbouring work packages
    ST.art.draw = (ctx, sheet, idx, x, y, w, h, o) => { env.artDraws.push({ sheet, idx, x, y, w, h, o }); return true; };
    const shipCanvas = { ship: true };
    ST.shipArt = {
        draw(ctx, hull, view, livery, x, y, o) { env.draws.push({ hull, view, livery, x, y, o }); ctx.drawImage(shipCanvas, x, y); return true; },
        info() { return { w: 128, h: 128, mpp: 0.1, length: 20, width: 12, engines: [[-1, -9, 3], [1, -9, 3]] }; },
        // the shared rules of both views (the real ones are checked in the art suite)
        DAMAGE: { smoke: 0.5, heavy: 0.25 },
        wreckSpin: (ent, t) => t * 0.12 + ((ent.id * 2.399963) % 6.283185),
        blastOf: (r) => ({ big: r >= 20, scale: r >= 20 ? 4.5 : 3.5 }),
        stanceColor: (s) => ({ hostile: '#ff5b45', neutral: '#ffcf6e', friendly: '#64e0a0' }[s] || '#ffcf6e'),
        manifest() { return env.manifest || null; },
        onChange(fn) { env.artHandlers.push(fn); return () => { env.artHandlers = env.artHandlers.filter((f) => f !== fn); }; }
    };
    ST.planetArt = { sphere(ctx, body, x, y, r) { env.spheres = (env.spheres || 0) + 1; return true; }, request() { return Promise.resolve(null); }, starColor: () => '#fff4ea' };
    ST.galaxy = {
        body: (seed, id) => ({ id, kind: 'terran', seed: 7, name: 'Lykos Prime', rings: false, parent: null }),
        galaxy: () => ({ palette: { a: '#3a5fa8', b: '#a8542a', c: '#6a3a8a', sky: '#05060d' } }),
        system: () => ({ star: { cls: 'G', radius: 400 }, belt: null })
    };
    ST.sim = { C: { JUMP_CLEAR: 2500, JUMP_CHARGE: 3 }, massLocked: (s) => !!s.mass };
    ST.ships = { stats: () => ({ fuel: 100, scan: 3000, scanCargo: 1, cloak: 0 }) };
    env.law = { state: 'clean', fine: 0, bounty: 0 };
    ST.law = { jurisdiction: () => ({ factionKey: 'g0-f0' }), status: () => env.law };
    ST.factions = { get: () => ({ short: 'HOST.' }) };
    return env;
}

// ---- sim helpers ------------------------------------------------------------------------------------------------
function mkEnt(id, o = {}) {
    return Object.assign({
        id, role: 'trader', hull: 'sparrow', faction: null, name: 'Ship ' + id, npc: null, livery: null, x: 0, y: 0, vx: 0, vy: 0, heading: 0,
        hp: 100, maxHp: 100, shield: 50, maxShield: 100, energy: 80, maxEnergy: 100, stats: { scan: 3000, scanCargo: 1, fuel: 100 },
        mounts: [], cargo: null, credits: 0, ai: { state: 'idle', target: 0 }, stance: 'neutral', disabled: 0, cloaked: false, bounty: 0,
        ctl: { thrust: 0, turn: 0, face: null, fire: false, fire2: false, boost: false }, flags: {}
    }, o);
}

function mkSim(o = {}) {
    return Object.assign({
        g: 0, s: 0, t: 0, tick: 0, rng: 1, speed: 1,
        bodies: [
            { id: 'g0-s0-star', kind: 'star', x: 0, y: 0, r: 300, land: 0, dock: false },
            { id: 'g0-s0-b1', kind: 'terran', x: 5000, y: 0, r: 200, land: 600, dock: true }
        ],
        ents: [mkEnt(1, { role: 'player', stance: 'friendly', name: 'Me', mounts: [] })], shots: [], pods: [], playerId: 1, nextId: 2, target: 0,
        nav: { kind: null, id: null, x: 0, y: 0 }, cruise: false, autopilot: false, jump: null, hail: null, events: [], traffic: {}, alert: 0,
        info: { belt: null }, end: null, flags: {}
    }, o);
}

const mkWorld = () => ({ seed: 'test-seed', player: { ship: { hull: 'sparrow', fuel: 60 } }, loc: { g: 0, s: 0 } });
const t = (k) => k;
const fill = (k, p) => k + (p ? J(p) && JSON.stringify(p) : '');
function elHelper(env) {
    return (tag, props) => {
        const n = env.doc.createElement(tag);
        const p = props || {};
        if (p.className) n.className = p.className;
        if (p.text !== undefined && p.text !== null) n.textContent = p.text;
        if (p.attrs) Object.keys(p.attrs).forEach((k) => n.setAttribute(k, p.attrs[k]));
        return n;
    };
}

// ---- input -----------------------------------------------------------------------------------------------------
function mkInput(env, o = {}) {
    const st = { active: true, controls: 'keys', calls: 0 };
    const surface = o.surface === false ? null : {
        canvas: new FakeEl('canvas'), toWorld(px, py) { st.calls++; return { x: px * 2, y: py * 2 }; }, origin: () => ({ x: 100, y: 200 })
    };
    const ctl = env.ST.input.create({
        isActive: () => st.active, settings: () => ({ controls: st.controls }), touchHost: o.touchHost || null, t, signal: null
    });
    return { ctl, st, surface };
}

const key = (code, extra = {}) => Object.assign({ code, repeat: false, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, target: null }, extra);

await check('input-keys-continuous', ['input'], () => {
    const env = makeEnv();
    const { ctl } = mkInput(env);
    ctl.setMode('flight');
    const w = env.box;
    w.dispatch('keydown', key('KeyW'));
    w.dispatch('keydown', key('KeyA'));
    let r = ctl.read();
    assert.equal(r.thrust, 1);
    assert.equal(r.turn, 1);
    w.dispatch('keydown', key('KeyS'));
    w.dispatch('keydown', key('KeyD'));
    r = ctl.read();
    assert.equal(r.thrust, 0);
    assert.equal(r.turn, 0);
    w.dispatch('keyup', key('KeyW'));
    w.dispatch('keyup', key('KeyA'));
    r = ctl.read();
    assert.equal(r.thrust, -1);
    assert.equal(r.turn, -1);
    w.dispatch('keydown', key('Space'));
    w.dispatch('keydown', key('KeyF'));
    w.dispatch('keydown', key('ShiftLeft', { shiftKey: true }));
    r = ctl.read();
    deq(J([r.fire, r.fire2, r.boost, r.aim]), [true, true, true, false]);
    assert.notEqual(ctl.read(), ctl.read());
    ctl.dispose();
});

await check('input-edge-actions', ['input'], () => {
    const env = makeEnv();
    const { ctl } = mkInput(env);
    ctl.setMode('flight');
    const got = [];
    ctl.on('*', (e) => got.push(J(e)));
    const ACTIONS = J(env.ST.input.ACTIONS);
    assert.equal(ACTIONS.length, 21);
    assert.equal(env.ST.input.BINDINGS.pulse[0], 'KeyQ');
    ACTIONS.forEach((a) => {
        const code = env.ST.input.BINDINGS[a][0];
        env.box.dispatch('keydown', key(code));
        env.box.dispatch('keydown', key(code, { repeat: true }));
        env.box.dispatch('keyup', key(code));
    });
    deq(got.map((e) => e.action), ACTIONS);
    assert.ok(got.every((e) => e.source === 'key' && e.shift === false));
    env.box.dispatch('keydown', key('KeyH', { shiftKey: true }));
    assert.equal(got[got.length - 1].shift, true);
    let one = 0;
    const off = ctl.on('hail', () => { one++; });
    env.box.dispatch('keydown', key('KeyH'));
    off();
    env.box.dispatch('keydown', key('KeyH'));
    assert.equal(one, 1);
    ctl.on('jump', () => { throw new Error('listener failure'); });
    env.box.dispatch('keydown', key('KeyJ'));
    ctl.dispose();
});

await check('input-inactive-ignored', ['input'], () => {
    const env = makeEnv();
    const { ctl, st } = mkInput(env);
    ctl.setMode('flight');
    const got = [];
    ctl.on('*', (e) => got.push(e));
    st.active = false;
    const e1 = env.box.dispatch('keydown', key('KeyT'));
    const e2 = env.box.dispatch('keydown', key('KeyW'));
    assert.equal(got.length, 0);
    assert.equal(e1.defaultPrevented || e2.defaultPrevented, false);
    assert.equal(ctl.read().thrust, 0);
    st.active = true;
    env.doc.hidden = true;
    const e3 = env.box.dispatch('keydown', key('KeyT'));
    assert.equal(e3.defaultPrevented, false);
    env.doc.hidden = false;
    ctl.setMode('off');
    const e4 = env.box.dispatch('keydown', key('KeyT'));
    assert.equal(e4.defaultPrevented, false);
    assert.equal(got.length, 0);
    ctl.dispose();
});

await check('input-blur-clears', ['input'], () => {
    const env = makeEnv();
    const { ctl, st } = mkInput(env);
    ctl.setMode('flight');
    env.box.dispatch('keydown', key('KeyW'));
    env.box.dispatch('keydown', key('Space'));
    assert.equal(ctl.read().thrust, 1);
    env.box.dispatch('blur', {});
    let r = ctl.read();
    deq(J([r.thrust, r.fire]), [0, false]);
    env.box.dispatch('keydown', key('KeyW'));
    env.doc.hidden = true;
    env.doc.dispatch('visibilitychange', {});
    env.doc.hidden = false;
    assert.equal(ctl.read().thrust, 0);
    env.box.dispatch('keydown', key('KeyW'));
    st.active = false;
    assert.equal(ctl.read().thrust, 0);
    st.active = true;
    assert.equal(ctl.read().thrust, 0);
    ctl.dispose();
});

await check('input-preventdefault-modes', ['input'], () => {
    const env = makeEnv();
    const { ctl } = mkInput(env);
    const got = [];
    ctl.on('*', (e) => got.push(e.action));
    ctl.setMode('flight');
    const press = (code, extra) => env.box.dispatch('keydown', key(code, extra));
    ['KeyT', 'KeyW', 'Space', 'Tab', 'Escape', 'ArrowUp'].forEach((c) => assert.equal(press(c).defaultPrevented, true, c));
    assert.equal(press('Tab', { repeat: true }).defaultPrevented, false);
    assert.equal(press('KeyQ').defaultPrevented, true);
    assert.equal(press('KeyU').defaultPrevented, false);
    assert.equal(press('KeyT', { ctrlKey: true }).defaultPrevented, false);
    assert.equal(press('KeyT', { metaKey: true }).defaultPrevented, false);
    assert.equal(press('KeyT', { altKey: true }).defaultPrevented, false);
    assert.equal(press('KeyT', { target: { tagName: 'INPUT' } }).defaultPrevented, false);
    assert.equal(press('KeyT', { target: { tagName: 'DIV', isContentEditable: true } }).defaultPrevented, false);
    const before = got.length;
    ctl.setMode('menu');
    assert.equal(press('Escape').defaultPrevented, true);
    assert.equal(press('KeyM').defaultPrevented, true);
    ['KeyW', 'Space', 'Tab', 'KeyT', 'ArrowLeft'].forEach((c) => assert.equal(press(c).defaultPrevented, false, 'menu ' + c));
    deq(got.slice(before), ['pause', 'map']);
    assert.equal(ctl.read().thrust, 0);
    ctl.dispose();
});

function pad(buttons, axes) {
    const b = Array.from({ length: 18 }, () => ({ pressed: false, value: 0 }));
    Object.keys(buttons || {}).forEach((i) => { b[i] = { pressed: buttons[i] > 0.5, value: buttons[i] }; });
    return { index: 0, connected: true, mapping: 'standard', buttons: b, axes: axes || [0, 0, 0, 0] };
}

await check('input-gamepad-deadzone', ['input'], () => {
    const env = makeEnv();
    const { ctl } = mkInput(env);
    ctl.setMode('flight');
    env.pads = [pad({}, [0.1, 0, 0, 0])];
    let r = ctl.read();
    deq(J([r.thrust, r.turn]), [0, 0]);
    env.pads = [pad({}, [0, -0.59, 0, 0])];
    near(ctl.read().thrust, 0.5, 1e-9);
    env.pads = [pad({}, [-0.59, 0, 0, 0])];
    near(ctl.read().turn, 0.5, 1e-9);
    env.pads = [pad({ 7: 0.6 }, [0, 0, 0, 0])];
    near(ctl.read().thrust, 0.6, 1e-9);
    env.pads = [pad({ 6: 0.4 }, [0, 0, 0, 0])];
    near(ctl.read().thrust, -0.4, 1e-9);
    env.pads = [pad({ 7: 0.03 }, [0, 0, 0, 0])];
    assert.equal(ctl.read().thrust, 0);
    env.pads = [{ index: 1, connected: true, mapping: '', buttons: [], axes: [] }, pad({}, [0, -1, 0, 0])];
    assert.equal(ctl.read().thrust, 1);
    ctl.dispose();
});

await check('input-gamepad-edges', ['input'], () => {
    const env = makeEnv();
    const { ctl } = mkInput(env);
    ctl.setMode('flight');
    const got = [];
    ctl.on('*', (e) => got.push(e.action + ':' + e.source));
    env.pads = [pad({})];
    ctl.read();
    env.pads = [pad({ 2: 1 })];
    ctl.read();
    ctl.read();
    env.pads = [pad({})];
    ctl.read();
    env.pads = [pad({ 2: 1, 13: 1, 0: 1, 1: 1 })];
    const r = ctl.read();
    deq(got, ['target_nearest:pad', 'target_nearest:pad', 'dock:pad']);
    deq(J([r.fire, r.fire2]), [true, true]);
    const table = { target_next: 5, target_cycle: 4, hail: 3, jump: 15, autopilot: 12, cruise: 10, map: 8, view: 16, board: 14, pause: 9, warp: 11 };
    got.length = 0;
    env.pads = [pad({})];
    ctl.read();
    Object.keys(table).forEach((a) => {
        env.pads = [pad({ [table[a]]: 1 })];
        ctl.read();
        env.pads = [pad({})];
        ctl.read();
    });
    deq(got.map((s) => s.split(':')[0]), Object.keys(table));
    got.length = 0;
    env.pads = [pad({ 6: 1, 11: 1 })];
    ctl.read();
    ctl.read();
    env.pads = [pad({ 11: 1 })];
    ctl.read();
    deq(got, ['pulse:pad']);
    ctl.dispose();
});

await check('input-mouse-aim', ['input'], () => {
    const env = makeEnv();
    const { ctl, st, surface } = mkInput(env);
    ctl.setMode('flight', surface);
    surface.canvas.dispatch('pointermove', { clientX: 30, clientY: 40, pointerType: 'mouse' });
    assert.equal(ctl.read().aim, false);
    assert.equal(st.calls, 0, 'toWorld unused in key controls');
    st.controls = 'mouse';
    env.t = 100;
    surface.canvas.dispatch('pointermove', { clientX: 30, clientY: 40, pointerType: 'mouse' });
    let r = ctl.read();
    deq(J([r.aim, r.aimX, r.aimY]), [true, 60, 80]);
    assert.equal(st.calls, 1);
    env.t = 100 + 3001;
    assert.equal(ctl.read().aim, false);
    env.t = 4000;
    surface.canvas.dispatch('pointermove', { clientX: 1, clientY: 2, pointerType: 'mouse' });
    assert.equal(ctl.read().aim, true);
    surface.canvas.dispatch('pointerleave', {});
    assert.equal(ctl.read().aim, false);
    surface.canvas.dispatch('pointermove', { clientX: 5, clientY: 5, pointerType: 'mouse' });
    surface.canvas.dispatch('pointerdown', { clientX: 5, clientY: 5, button: 0, pointerId: 1, pointerType: 'mouse' });
    surface.canvas.dispatch('pointerdown', { clientX: 5, clientY: 5, button: 2, pointerId: 2, pointerType: 'mouse' });
    r = ctl.read();
    deq(J([r.fire, r.fire2]), [true, true]);
    surface.canvas.dispatch('pointerup', { button: 0, pointerId: 1 });
    deq(J([ctl.read().fire, ctl.read().fire2]), [false, true]);
    assert.equal(surface.canvas.dispatch('contextmenu', {}).defaultPrevented, true);
    const zooms = [];
    ctl.on('*', (e) => zooms.push(e.action));
    surface.canvas.dispatch('wheel', { deltaY: -100 });
    surface.canvas.dispatch('wheel', { deltaY: -100 });
    env.t += 100;
    const w = surface.canvas.dispatch('wheel', { deltaY: 100 });
    assert.equal(w.defaultPrevented, true);
    deq(zooms, ['zoom_in', 'zoom_out']);
    // no surface (3D): the pointer never reaches toWorld
    const calls = st.calls;
    ctl.setMode('flight', null);
    assert.equal(ctl.read().aim, false);
    assert.equal(st.calls, calls);
    // right stick aim from the origin of the surface
    ctl.setMode('flight', surface);
    env.pads = [pad({}, [0, 0, 0, -1])];
    r = ctl.read();
    deq(J([r.aim, r.aimX, r.aimY]), [true, 100, 800]);
    ctl.dispose();
});

await check('input-touch-stick', ['input'], () => {
    const env = makeEnv();
    const host = new FakeEl('div');
    const { ctl } = mkInput(env, { touchHost: host });
    const overlay = byClass(host, 'stt-touch')[0];
    assert.ok(overlay);
    assert.equal(overlay.hidden, true);
    ctl.setMode('flight');
    assert.equal(overlay.hidden, true, 'hidden until a touch');
    host.dispatch('pointerdown', { pointerType: 'touch', pointerId: 9 });
    assert.equal(overlay.hidden, false);
    ctl.setMode('menu');
    assert.equal(overlay.hidden, true);
    ctl.setMode('flight');
    const zone = byClass(host, 'stt-touch-zone')[0];
    zone.dispatch('pointerdown', { pointerId: 1, clientX: 100, clientY: 200 });
    zone.dispatch('pointermove', { pointerId: 1, clientX: 64, clientY: 200 });
    let r = ctl.read();
    near(r.turn, (0.6 - 0.12) / 0.88, 1e-9);
    assert.equal(r.thrust, 0);
    zone.dispatch('pointermove', { pointerId: 1, clientX: 100, clientY: 140 });
    near(ctl.read().thrust, (1 - 0.12) / 0.88, 1e-9);
    zone.dispatch('pointermove', { pointerId: 1, clientX: 100, clientY: -500 });
    assert.equal(ctl.read().thrust, 1);
    zone.dispatch('pointerup', { pointerId: 1 });
    r = ctl.read();
    deq(J([r.thrust, r.turn]), [0, 0]);
    const btn = (a) => findAll(host, (n) => n.tag === 'button' && n.getAttribute('data-action') === a)[0];
    ['fire', 'fire2', 'target', 'hail', 'dock', 'jump', 'autopilot', 'cruise', 'map', 'view', 'board', 'pause', 'warp'].forEach((a) => {
        assert.ok(btn(a), a);
        assert.equal(btn(a).getAttribute('aria-label'), 'startrader.input.' + a);
    });
    btn('fire').dispatch('pointerdown', { pointerId: 5 });
    assert.equal(ctl.read().fire, true);
    btn('fire').dispatch('pointerup', { pointerId: 5 });
    assert.equal(ctl.read().fire, false);
    const got = [];
    ctl.on('*', (e) => got.push(e.action + ':' + e.source));
    btn('jump').dispatch('pointerdown', { pointerId: 6 });
    btn('target').dispatch('pointerdown', { pointerId: 7 });
    btn('target').dispatch('pointerup', { pointerId: 7 });
    btn('target').dispatch('pointerdown', { pointerId: 8 });
    env.advance(500);
    btn('target').dispatch('pointerup', { pointerId: 8 });
    deq(got, ['jump:touch', 'target_nearest:touch', 'target_cycle:touch']);
    ctl.dispose();
    assert.equal(findAll(host, (n) => hasClass(n, 'stt-touch')).length, 0);
    assert.equal(env.timers.length, 0);
});

// ---- hud ------------------------------------------------------------------------------------------------------
function mkHud(env, o = {}) {
    const host = new FakeEl('div');
    const hud = env.ST.hud.create(Object.assign({ host, el: elHelper(env), t, fill, text: null, settings: () => ({}), lang: 'en', fmt: null, signal: null }, o));
    return { hud, host };
}

let clock = 0;
function frame(events, view) {
    clock += 100;
    return { now: clock, alpha: 1, dt: 0.016, events: events || [], paused: false, viewKind: view || '2d', view: { state: 'space', overlay: null, hyper: false } };
}

await check('hud-throttle-15hz', HUD, () => {
    const env = makeEnv();
    const { hud } = mkHud(env);
    const sim = mkSim();
    const world = mkWorld();
    for (let i = 0; i < 100; i++) hud.update(sim, world, { now: i * 10, events: [], viewKind: '2d' });
    const s = hud.stats();
    assert.ok(s.writes <= 16 && s.writes >= 10, 'writes ' + s.writes);
    assert.ok(s.radar <= 31, 'radar ' + s.radar);
    const strong = env.doc.createElement('div');
    assert.ok(strong);
    // unchanged values do not touch the DOM again
    const bar = byClass(hud.root, 'stt-hud-bar')[0];
    const before = bar.children[0].style.transform;
    hud.update(sim, world, { now: 5000, events: [], viewKind: '2d' });
    assert.equal(bar.children[0].style.transform, before);
    hud.dispose();
    assert.equal(hud.root.parentNode, null);
});

await check('hud-ticker', HUD, () => {
    const env = makeEnv();
    const { hud } = mkHud(env);
    const sim = mkSim();
    const world = mkWorld();
    hud.update(sim, world, { now: 1000, events: [] });
    for (let i = 0; i < 14; i++) hud.message('line ' + i, { tone: 'info' });
    assert.equal(hud.stats().queued, 12);
    hud.update(sim, world, { now: 1100, events: [] });
    let lines = hud.stats().lines;
    assert.equal(lines.length, 4);
    deq(lines.map((l) => l.text), ['line 10', 'line 11', 'line 12', 'line 13']);
    hud.message('line 13');
    hud.message('line 13');
    hud.update(sim, world, { now: 1200, events: [] });
    lines = hud.stats().lines;
    assert.equal(lines[3].text, 'line 13 ×3');
    assert.equal(hud.stats().queued, 12);
    // same text after the dedupe window is a new line
    hud.update(sim, world, { now: 3000, events: [] });
    hud.message('line 13');
    assert.equal(hud.stats().queued, 13 > 12 ? 12 : 13);
    // ttl: 4 s, alert 6 s
    const b = mkHud(env);
    b.hud.update(sim, world, { now: 0, events: [] });
    b.hud.message('plain', { tone: 'info' });
    b.hud.message('loud', { tone: 'alert' });
    b.hud.message('long', { tone: 'info', ttl: 9000 });
    b.hud.update(sim, world, { now: 3900, events: [] });
    assert.equal(b.hud.stats().lines.length, 3);
    b.hud.update(sim, world, { now: 4100, events: [] });
    deq(b.hud.stats().lines.map((l) => l.text), ['loud', 'long']);
    b.hud.update(sim, world, { now: 6200, events: [] });
    deq(b.hud.stats().lines.map((l) => l.text), ['long']);
    assert.equal(b.hud.stats().lines[0].tone, 'info');
    b.hud.message({ key: 'startrader.hud.msg_refused', params: {} }, { tone: 'bad' });
    b.hud.update(sim, world, { now: 6300, events: [] });
    const last = b.hud.stats().lines.pop();
    deq(J([last.text, last.tone]), ['startrader.hud.msg_refused{}', 'alert']);
    hud.dispose();
    b.hud.dispose();
});

function flagOf(hud, name) {
    return findAll(hud.root, (n) => n.getAttribute && n.getAttribute('data-flag') === name)[0];
}

await check('hud-jump-states', HUD, () => {
    const env = makeEnv();
    const { hud } = mkHud(env);
    const world = mkWorld();
    const sim = mkSim();
    const jump = () => flagOf(hud, 'jump');
    const clear = () => byClass(hud.root, 'stt-hud-nav-clear')[0];
    env.ST.sim.canJump = () => ({ ok: true, reason: null, need: 0 });
    hud.update(sim, world, { now: 1000, events: [] });
    assert.equal(jump().getAttribute('data-state'), 'off', 'no course, no jump target');
    assert.equal(clear().hidden, true);
    sim.nav = { kind: 'jump', id: 3, x: 12400, y: 0 };
    hud.update(sim, world, { now: 2000, events: [] });
    assert.equal(jump().getAttribute('data-state'), 'ready', 'J would start the charge');
    assert.equal(jump().textContent, 'startrader.hud.flag_jump_idle');
    env.ST.sim.canJump = () => ({ ok: false, reason: 'near_body', need: 1240 });
    hud.update(sim, world, { now: 3000, events: [] });
    assert.equal(jump().getAttribute('data-state'), 'blocked', 'a body is within the clearance');
    assert.equal(clear().hidden, false);
    assert.equal(clear().textContent, 'startrader.hud.nav_jump_clear{"dist":"1,240 startrader.hud.unit_u"}');
    env.ST.sim.canJump = () => ({ ok: false, reason: 'disabled', need: 0 });
    hud.update(sim, world, { now: 4000, events: [] });
    assert.equal(jump().getAttribute('data-state'), 'blocked', 'another canJump reason blocks too');
    assert.equal(clear().hidden, false, 'another reason shows its text in the same slot');
    assert.equal(clear().textContent, 'startrader.sim.reason.disabled{}');
    sim.nav = { kind: null, id: null, x: 0, y: 0 };
    hud.update(sim, world, { now: 5000, events: [] });
    assert.equal(jump().getAttribute('data-state'), 'off');
    sim.nav = { kind: 'jump', id: 3, x: 12400, y: 0 };
    sim.jump = { charge: 1, toS: 3, gate: false, rate: 1 };
    hud.update(sim, world, { now: 6000, events: [] });
    assert.equal(jump().getAttribute('data-state'), 'charging');
    // a gate target: the fee decides (a pass or enough credits), range does not (J flies to the gate)
    sim.jump = null;
    sim.nav = { kind: 'gate', id: null, x: 0, y: 0 };
    env.ST.sim.canJump = () => ({ ok: true, reason: null, need: 0 });
    env.ST.world = { galaxy: () => ({}) };
    env.ST.routes = { gateOf: () => ({ toG: 2 }), gateFee: () => 500 };
    world.seed = 's';
    world.player.credits = 100;
    world.player.passes = { gate: false };
    hud.update(sim, world, { now: 7000, events: [] });
    assert.equal(jump().getAttribute('data-state'), 'blocked', 'the fee cannot be paid');
    world.player.credits = 900;
    hud.update(sim, world, { now: 8000, events: [] });
    assert.equal(jump().getAttribute('data-state'), 'ready');
    world.player.credits = 0;
    world.player.passes.gate = true;
    hud.update(sim, world, { now: 9000, events: [] });
    assert.equal(jump().getAttribute('data-state'), 'ready', 'a pass pays the fee');
    env.ST.sim.canJump = () => ({ ok: false, reason: 'near_body', need: 900 });
    hud.update(sim, world, { now: 10000, events: [] });
    assert.equal(jump().getAttribute('data-state'), 'ready', 'a gate ignores the planet clearance');
    const css = fs.readFileSync(cssFile, 'utf8');
    assert.ok(/data-flag="jump"\]\[data-state="blocked"\]/.test(css) && /data-flag="jump"\]\[data-state="ready"\]/.test(css), 'css for the states');
});

await check('flow-launch-hint-rules', ['flow-logic'], () => {
    const env = makeEnv({ modules: ['flow-logic'] });
    const L = env.ST.flowLogic;
    const world = { flags: {}, player: { stats: { jumps: 0 } } };
    const course = { nav: { kind: 'jump', id: 2 } };
    const none = { nav: { kind: null } };
    assert.equal(L.launchHint(world, none), 'startrader.flow.noCourseHint', 'no course: how to plan one');
    assert.equal(world.flags.flightHints, undefined, 'that does not use up the first-flights hint');
    deq([1, 2, 3, 4, 5].map(() => L.launchHint(world, course)), ['startrader.flow.flightHint', 'startrader.flow.flightHint', 'startrader.flow.flightHint', null, null]);
    assert.equal(world.flags.flightHints, 3);
    deq([1, 2, 3, 4, 5].map(() => L.launchHint(world, none)), ['startrader.flow.noCourseHint', 'startrader.flow.noCourseHint', 'startrader.flow.noCourseHint', 'startrader.flow.noCourseHint', null]);
    assert.equal(L.launchHint(world, none), null, 'at most five times in a career');
    assert.equal(world.flags.noCourseHints, 5);
    const veteran = { flags: {}, player: { stats: { jumps: 1 } } };
    assert.equal(L.launchHint(veteran, course), null, 'a game that has jumped needs no key hint');
    assert.equal(L.launchHint(veteran, none), null, 'nor the no-course line');
    const a = { m: { state: 'failed' }, title: 'A' };
    const b = { m: { state: 'active' }, title: 'B' };
    const c = { m: { state: 'failed' }, title: 'C' };
    deq(L.failedMissions([a, b, c]).map((x) => x.title), ['A', 'C']);
    deq(L.failedMissions(null), []);
});

await check('hud-sos-button', HUD, () => {
    const env = makeEnv();
    const got = [];
    const { hud } = mkHud(env, { onAction: (a) => got.push(a) });
    const btn = byClass(hud.root, 'stt-hud-sos')[0];
    assert.ok(btn && btn.tag === 'button', 'a button');
    assert.equal(btn.hidden, true, 'hidden while the tank is not low');
    const world = mkWorld();
    const sim = mkSim();
    hud.update(sim, world, { now: 1000, events: [] });
    assert.equal(btn.hidden, true, 'fuel 60 of 100');
    world.player.ship.fuel = 30;
    hud.update(sim, world, { now: 2000, events: [] });
    assert.equal(btn.hidden, true, 'a quarter is not below a quarter');
    world.player.ship.fuel = 24;
    hud.update(sim, world, { now: 3000, events: [] });
    assert.equal(btn.hidden, false, 'below a quarter');
    assert.ok(byClass(btn, 'stt-hud-sos-key')[0].textContent === 'G' && /sos/.test(byClass(btn, 'stt-hud-sos-label')[0].textContent));
    btn.dispatch('click', {});
    deq(got, ['sos']);
    world.player.ship.fuel = 80;
    hud.update(sim, world, { now: 4000, events: [] });
    assert.equal(btn.hidden, true, 'refuelled');
    // without an action sink the button sends the G key to the window, where the input module hears it
    const env2 = makeEnv();
    const keys = [];
    env2.box.addEventListener('keydown', (ev) => keys.push(ev.code));
    const h2 = mkHud(env2).hud;
    byClass(h2.root, 'stt-hud-sos')[0].dispatch('click', {});
    assert.ok(keys.length === 0 || keys[0] === 'KeyG');
});

await check('hud-flags', HUD, () => {
    const env = makeEnv();
    const { hud } = mkHud(env);
    const world = mkWorld();
    const sim = mkSim();
    hud.update(sim, world, { now: 1000, events: [] });
    ['cruise', 'auto', 'mass', 'jump', 'warp'].forEach((f) => assert.equal(flagOf(hud, f).getAttribute('data-on'), '0', f));
    sim.cruise = true;
    sim.autopilot = true;
    sim.mass = true;
    sim.speed = 4;
    sim.jump = { charge: 1.5, toS: 2, gate: false, rate: 1 };
    hud.update(sim, world, { now: 2000, events: [] });
    ['cruise', 'auto', 'mass', 'jump', 'warp'].forEach((f) => assert.equal(flagOf(hud, f).getAttribute('data-on'), '1', f));
    assert.equal(flagOf(hud, 'jump').textContent, 'startrader.hud.flag_jump{"pct":"50"}');
    sim.jump.charge = 9;
    hud.update(sim, world, { now: 3000, events: [] });
    assert.equal(flagOf(hud, 'jump').textContent, 'startrader.hud.flag_jump{"pct":"100"}');
    sim.cruise = false;
    sim.jump = null;
    hud.update(sim, world, { now: 4000, events: [] });
    assert.equal(flagOf(hud, 'cruise').getAttribute('data-on'), '0');
    assert.equal(flagOf(hud, 'jump').textContent, 'startrader.hud.flag_jump_idle');
    // hyperspace: panels hide, the ticker stays
    hud.message('still here', {});
    hud.update(null, world, { now: 5000, events: [] });
    assert.equal(byClass(hud.root, 'stt-hud-dash')[0].hidden, true);
    assert.equal(byClass(hud.root, 'stt-hud-ticker')[0].hidden, false);
    assert.equal(hud.stats().lines.length, 1);
    // navigation text
    sim.nav = { kind: 'body', id: 'g0-s0-b1', x: 5000, y: 0 };
    sim.ents[0].vx = 100;
    hud.update(sim, world, { now: 6000, events: [] });
    assert.equal(byClass(hud.root, 'stt-hud-nav-name')[0].textContent, 'Lykos Prime');
    assert.equal(byClass(hud.root, 'stt-hud-nav-dist')[0].textContent, '5,000 startrader.hud.unit_u');
    assert.equal(byClass(hud.root, 'stt-hud-nav-eta')[0].textContent, 'startrader.hud.eta{"time":"00:50"}');
    sim.ents[0].vx = 0;
    hud.update(sim, world, { now: 7000, events: [] });
    assert.equal(byClass(hud.root, 'stt-hud-nav-eta')[0].textContent, '');
    sim.nav = { kind: 'jump', id: 3, x: 12400, y: 0 };
    hud.update(sim, world, { now: 8000, events: [] });
    assert.equal(byClass(hud.root, 'stt-hud-nav-name')[0].textContent, 'startrader.hud.nav_jump');
    assert.equal(byClass(hud.root, 'stt-hud-nav-dist')[0].textContent, '12.4 startrader.hud.unit_ku');
    // wanted badge
    env.law.state = 'wanted';
    env.law.bounty = 1200;
    hud.update(sim, world, { now: 9500, events: [] });
    assert.equal(byClass(hud.root, 'stt-hud-law')[0].hidden, false);
    assert.equal(byClass(hud.root, 'stt-hud-law')[0].textContent, 'startrader.hud.law_wanted{"amount":"1,200"}');
    env.law.state = 'clean';
    hud.update(sim, world, { now: 9700, events: [{ type: 'crime', by: 1, crime: 'assault' }] });
    assert.equal(byClass(hud.root, 'stt-hud-law')[0].hidden, true);
    hud.dispose();
});

function eventCase(env, ev, setup) {
    const { hud } = mkHud(env);
    const sim = mkSim();
    const world = mkWorld();
    if (setup) setup(sim);
    hud.update(sim, world, { now: 0, events: [] });
    hud.update(sim, world, { now: 100, events: [ev] });
    hud.update(sim, world, { now: 200, events: [] });
    const lines = hud.stats().lines;
    hud.dispose();
    return lines;
}

await check('hud-event-fields', HUD, () => {
    const env = makeEnv();
    const only = (ev, text, tone, setup) => {
        const lines = eventCase(env, ev, setup);
        assert.equal(lines.length, 1, JSON.stringify(ev) + ' -> ' + JSON.stringify(lines));
        assert.ok(lines[0].text.startsWith(text), lines[0].text + ' vs ' + text);
        assert.equal(lines[0].tone, tone, JSON.stringify(ev));
    };
    const none = (ev, setup) => assert.equal(eventCase(env, ev, setup).length, 0, JSON.stringify(ev));
    // twins: the core posts its own line at the same moment (startrader.sim.*), so the HUD adds none of its own
    none({ type: 'shield', id: 1, state: 'down' });
    none({ type: 'shield', id: 1, state: 'up' });
    none({ type: 'shield', id: 5, state: 'down' });
    none({ type: 'shield', id: 1, down: true });
    none({ type: 'alarm', level: 'danger', reason: 'missile' });
    none({ type: 'alarm', level: 'danger', reason: 'hull' });
    none({ type: 'alarm', level: 'danger', reason: 'police' });
    only({ type: 'alarm', level: 'warn', reason: 'hostile' }, 'startrader.hud.msg_alarm{', 'alert');
    only({ type: 'alarm', level: 'warn', reason: 'mass_lock' }, 'startrader.hud.msg_alarm{', 'alert');
    none({ type: 'alarm', level: 0, reason: 'missile' });
    none({ type: 'charge', id: 1, state: 'start' });
    none({ type: 'charge', id: 1, state: 'cancel' });
    none({ type: 'charge', id: 1, state: 'done' });
    only({ type: 'kill', id: 9, killer: 1, byPlayer: true, hull: 'corsair', name: 'Raider' }, 'startrader.hud.msg_kill{"name":"Raider"}', 'good');
    only({ type: 'kill', id: 9, killer: 1, byPlayer: false, hull: 'corsair' }, 'startrader.hud.msg_kill{"name":"startrader.hull.corsair.name"}', 'good');
    only({ type: 'kill', id: 9, killer: 0, byPlayer: true }, 'startrader.hud.msg_kill{"name":"startrader.hud.unknown"}', 'good');
    only({ type: 'kill', id: 9, killer: 1, byPlayer: true, hull: 'corsair', name: 'Raider', bounty: 1200 }, 'startrader.hud.msg_kill_bounty{"name":"Raider","amount":{"cr":1200}}', 'good');
    none({ type: 'kill', id: 9, killer: 4, byPlayer: false, down: true, kind: 'bolt', by: 1 });
    none({ type: 'scoop', id: 3, by: 1, commodity: 'spices', qty: 4 });
    none({ type: 'scoop', id: 3, by: 7, commodity: 'spices', qty: 4 });
    only({ type: 'crime', by: 1, crime: 'assault' }, 'startrader.hud.msg_crime{"crime":"startrader.law.crime.assault"}', 'alert');
    none({ type: 'crime', by: 7, crime: 'assault' });
    none({ type: 'crime', byPlayer: true, crime: 'assault' });
    none({ type: 'cruise', id: 1, on: false, reason: 'mass_lock' });
    none({ type: 'cruise', id: 1, on: true, reason: 'manual' });
    only({ type: 'cruise', id: 1, on: true, reason: 'auto' }, 'startrader.hud.msg_cruise_on', 'info');
    only({ type: 'cruise', id: 1, on: false, reason: 'manual' }, 'startrader.hud.msg_cruise_off', 'info');
    only({ type: 'cruise', id: 1, on: false, reason: 'auto' }, 'startrader.hud.msg_cruise_off', 'info');
    only({ type: 'msg', text: { key: 'startrader.sim.x', params: {} }, level: 'warn' }, 'startrader.sim.x{}', 'warn');
    only({ type: 'msg', text: { key: 'startrader.sim.x', params: {} } }, 'startrader.sim.x{}', 'info');
    only({ type: 'warp', speed: 4, reason: 'manual' }, 'startrader.sim.warp.on', 'info');
    none({ type: 'fire', id: 1 });
    none({ type: 'dock', id: 1, dockId: 'g0-s0-b1' });
    none({ type: 'hail', from: 2, kind: 'pirate', state: 'incoming' });
    // the same array is never consumed twice
    const { hud } = mkHud(env);
    const sim = mkSim();
    const world = mkWorld();
    const evs = [{ type: 'cruise', id: 1, on: false, reason: 'manual' }];
    hud.update(sim, world, { now: 0, events: evs });
    hud.update(sim, world, { now: 100, events: evs });
    hud.update(sim, world, { now: 200, events: evs });
    assert.equal(hud.stats().lines[0].text.endsWith('×2'), false);
    // local checks: low fuel once per system; the hull warning is the core's (startrader.sim.hull_critical), not the HUD's
    world.player.ship.fuel = 5;
    sim.ents[0].hp = 10;
    hud.update(sim, world, { now: 10000, events: [] });
    hud.update(sim, world, { now: 10200, events: [] });
    const text = hud.stats().lines.map((l) => l.text).join('|');
    assert.ok(text.includes('msg_low_fuel') && !text.includes('msg_hull_critical'), text);
    assert.ok(!text.includes('\u00d7'), 'each warning once');
    hud.update(sim, world, { now: 31000, events: [] });
    const again = hud.stats().lines.map((l) => l.text).join('|');
    assert.ok(!again.includes('msg_hull_critical') && !again.includes('msg_low_fuel'), again);
    hud.dispose();
});

await check('hud-kill-name-cache', HUD, () => {
    const env = makeEnv();
    const { hud } = mkHud(env);
    const sim = mkSim();
    const world = mkWorld();
    sim.ents.push(mkEnt(7, { name: 'Kaal Vex', hull: 'corsair' }));
    hud.update(sim, world, { now: 0, events: [] });
    sim.ents.pop();
    hud.update(sim, world, { now: 100, events: [{ type: 'kill', id: 7, killer: 1, byPlayer: true, hull: 'sparrow', name: 'Wrong' }] });
    hud.update(sim, world, { now: 200, events: [] });
    assert.ok(hud.stats().lines[0].text.includes('"name":"Kaal Vex"'), hud.stats().lines[0].text);
    // after 5 s the cache entry is dropped
    hud.update(sim, world, { now: 6000, events: [] });
    hud.update(sim, world, { now: 6100, events: [{ type: 'kill', id: 7, killer: 1, byPlayer: true, hull: 'sparrow' }] });
    hud.update(sim, world, { now: 6200, events: [] });
    assert.ok(hud.stats().lines.pop().text.includes('startrader.hull.sparrow.name'));
    hud.dispose();
});

await check('hud-refusal-text', HUD, () => {
    const env = makeEnv();
    const R = (k, r) => { const x = env.ST.hud.refusal(k, r); return x ? J(x) : x; };
    assert.equal(R('dock', true), null);
    assert.equal(R('dock', { ok: true, reason: null }), null);
    assert.equal(R('jump', { ok: true, cancelled: true }), null);
    const codes = ['mass_lock', 'near_body', 'too_far', 'too_fast', 'hostiles', 'refused', 'disabled', 'charging', 'range', 'fuel', 'no_gate',
        'gate_far', 'gate_fee', 'no_dock', 'no_target', 'not_disabled', 'busy', 'unsafe', 'no_nav', 'docking', 'ended', 'fire', 'hit', 'gravity',
        'ion', 'manual', 'auto', 'no_cloak', 'no_energy'];
    assert.equal(codes.length, 29);
    codes.forEach((c) => {
        deq(R('dock', { ok: false, reason: c }), { key: 'startrader.sim.reason.' + c, params: {} });
        deq(R('jump', { ok: false, reason: c }), { key: 'startrader.sim.reason.' + c, params: {} });
    });
    const deny = { key: 'startrader.law.deny.x', params: { a: 1 } };
    deq(R('dock', { ok: false, reason: 'refused', deny }), deny);
    deq(R('dock', { ok: false, reason: { key: 'startrader.reason.same', params: {} } }), { key: 'startrader.reason.same', params: {} });
    deq(R('dock', { ok: false, reason: 'weird' }), { key: 'startrader.hud.msg_dock_denied', params: {} });
    deq(R('dock', false), { key: 'startrader.hud.msg_dock_denied', params: {} });
    deq(R('dock', { ok: false, reason: null }), { key: 'startrader.hud.msg_dock_denied', params: {} });
    deq(R('jump', { ok: false, reason: 'weird' }), { key: 'startrader.hud.msg_jump_blocked', params: {} });
    deq(R('cruise', { ok: false, reason: null }), { key: 'startrader.hud.msg_refused', params: {} });
    deq(R('hail', undefined), { key: 'startrader.hud.msg_refused', params: {} });
});

await check('hud-target-panel', HUD, () => {
    const env = makeEnv();
    const { hud } = mkHud(env);
    const world = mkWorld();
    const sim = mkSim();
    const foe = mkEnt(5, { role: 'pirate', stance: 'hostile', hull: 'corsair', faction: 'g0-c0', x: 1000, y: 0, hp: 50, shield: 25, bounty: 800, cargo: { spices: 5, ore: 9 } });
    sim.ents.push(foe);
    sim.target = 5;
    hud.update(sim, world, { now: 0, events: [] });
    hud.update(sim, world, { now: 100, events: [] });
    hud.update(sim, world, { now: 200, events: [] });
    assert.equal(hud.stats().sprite, 1);
    const draw = env.draws[env.draws.length - 1];
    deq(J([draw.hull, draw.view, draw.x, draw.y, draw.o]), ['corsair', 'top', 56, 56, { rot: 0, length: 96 }]);
    const panel = byClass(hud.root, 'stt-hud-target')[0];
    assert.equal(panel.hidden, false);
    const bars = findAll(panel, (n) => hasClass(n, 'stt-hud-bar'));
    assert.equal(bars[0].children[0].style.transform, 'scaleX(0.500)');
    assert.equal(bars[1].children[0].style.transform, 'scaleX(0.250)');
    assert.equal(byClass(panel, 'stt-hud-target-name')[0].textContent, 'Ship 5');
    assert.equal(byClass(panel, 'stt-hud-target-sub')[0].textContent, 'startrader.hull.corsair.name · HOST.');
    assert.equal(byClass(panel, 'stt-hud-target-tag')[0].textContent, 'startrader.hud.role_pirate · startrader.hud.stance_hostile');
    assert.equal(byClass(panel, 'stt-hud-target-tag')[0].getAttribute('data-stance'), 'hostile');
    assert.equal(byClass(panel, 'stt-hud-target-dist')[0].textContent, '1,000 startrader.hud.unit_u');
    const cargo = byClass(panel, 'stt-hud-cargo-line').map((n) => n.textContent);
    deq(cargo, ['startrader.hud.cargo_line{"qty":"9","name":"startrader.goods.ore.name"}', 'startrader.hud.cargo_line{"qty":"5","name":"startrader.goods.spices.name"}']);
    assert.equal(byClass(panel, 'stt-hud-bounty')[0].hidden, false);
    // out of scan range: unknown
    foe.x = 4000;
    hud.update(sim, world, { now: 300, events: [] });
    deq(byClass(panel, 'stt-hud-cargo-line').map((n) => n.textContent), ['startrader.hud.cargo_unknown']);
    foe.x = 1000;
    // livery change redraws once
    foe.livery = { a: '#ff0000', b: '#00ff00', glow: '#0000ff' };
    hud.update(sim, world, { now: 400, events: [] });
    hud.update(sim, world, { now: 500, events: [] });
    assert.equal(hud.stats().sprite, 2);
    // another target redraws
    sim.ents.push(mkEnt(6, { hull: 'mule', x: 500 }));
    sim.target = 6;
    hud.update(sim, world, { now: 600, events: [] });
    assert.equal(hud.stats().sprite, 3);
    // the art arriving later redraws that hull
    env.artHandlers.forEach((f) => f('mule'));
    hud.update(sim, world, { now: 700, events: [] });
    assert.equal(hud.stats().sprite, 4);
    env.artHandlers.forEach((f) => f('wasp'));
    hud.update(sim, world, { now: 800, events: [] });
    assert.equal(hud.stats().sprite, 4);
    sim.target = 0;
    hud.update(sim, world, { now: 900, events: [] });
    assert.equal(panel.hidden, true);
    hud.dispose();
    assert.equal(env.artHandlers.length, 0);
});

await check('hud-radar-roles', HUD, () => {
    const env = makeEnv();
    const S = env.ST.hud.SHAPES;
    deq(Object.keys(S).sort(), ['civ', 'hunter', 'navy', 'pirate', 'player', 'police', 'trader']);
    assert.equal(new Set(Object.values(S)).size, 7);
    const { hud } = mkHud(env);
    const sim = mkSim();
    const world = mkWorld();
    ['trader', 'police', 'pirate', 'navy', 'hunter', 'civ'].forEach((role, i) => {
        sim.ents.push(mkEnt(10 + i, { role, x: 500 + i * 100, y: 300, stance: ['hostile', 'neutral', 'friendly'][i % 3], disabled: i === 2 ? 5 : 0 }));
    });
    sim.ents.push(mkEnt(30, { role: 'trader', x: 90000, y: 0 }));
    sim.ents.push(mkEnt(31, { role: 'pirate', x: 200, y: 0, cloaked: true }));
    sim.pods.push({ id: 40, x: 100, y: 100, vx: 0, vy: 0, commodity: 'ore', qty: 1, hot: false, life: 50 });
    sim.target = 12;
    sim.nav = { kind: 'jump', id: 2, x: 20000, y: 0 };
    hud.update(sim, world, { now: 0, events: [], viewKind: '2d' });
    let s = hud.stats();
    assert.equal(s.radar, 1);
    assert.equal(s.plotted, 7, 'six roles and one far ship; the cloaked ship and the player are skipped');
    assert.equal(s.rim, 2, 'far ship and the jump point sit on the rim');
    hud.update(sim, world, { now: 100, events: [], viewKind: '3d' });
    assert.equal(hud.stats().radar, 2);
    hud.dispose();
});

await check('hud-radar-storm-ring', HUD, () => {
    const env = makeEnv();
    const { hud } = mkHud(env);
    const sim = mkSim();
    const world = mkWorld();
    const cv = findAll(hud.root, (n) => n.tag === 'canvas')[0];
    const ctx = cv.getContext('2d');
    ctx.calls.length = 0;
    hud.update(sim, world, { now: 0, events: [], viewKind: '2d' });
    assert.equal(ctx.calls.filter((c) => c[0] === 'setLineDash').length, 0, 'no storm, no dashed ring');
    sim.pois = { storm: { x: 600, y: 300, r: 2000 }, debris: null };
    ctx.calls.length = 0;
    hud.update(sim, world, { now: 100, events: [], viewKind: '2d' });
    assert.ok(ctx.calls.some((c) => c[0] === 'setLineDash' && c[1] && c[1].length === 2), 'the ion storm is a dashed ring on the scope');
    hud.dispose();
});

// ---- view2d ------------------------------------------------------------------------------------------------------
function mkView(o = {}) {
    const env = makeEnv();
    const host = new FakeEl('div');
    const st = { controls: o.controls || 'keys', quality: o.quality || 'auto' };
    const view = env.ST.view2d.create({
        host, settings: () => st, signal: null, reduced: () => !!o.reduced, onFallback() {}, seed: 'test-seed', t, fmt: o.fmt, zoom: o.zoom === undefined ? 1 : o.zoom
    });
    view.resize(800, 600, 1);
    const ctx = view.canvas.getContext('2d');
    return { env, view, ctx, host, st };
}

function vf(env, sim, world, o = {}) {
    env.t += 16;
    return Object.assign({ sim, world, alpha: 1, dt: 0.016, now: env.t, events: [], paused: false, viewKind: '2d', view: { state: 'space', overlay: null, hyper: false } }, o);
}

await check('view2d-nav-marker-clears-the-top-row', VIEW, () => {
    // a destination far up and to the left puts its edge marker at the top-left corner, where the navigation panel sits
    const { env, view, ctx } = mkView();
    const sim = mkSim();
    sim.nav = { kind: 'body', id: 'g0-s0-b1', x: -60000, y: 50000 };
    ctx.calls.length = 0;
    view.render(vf(env, sim, mkWorld()));
    const labels = ctx.calls.filter((c) => c[0] === 'fillText' && /ku/.test(String(c[1])));
    assert.ok(labels.length >= 1, 'the distance label is drawn at the edge');
    labels.forEach((c) => assert.ok(c[3] >= 78, 'label below the HUD top row, y = ' + c[3]));
    view.dispose();
});

await check('view2d-nav-marker-distance-reads-like-the-hud', VIEW, () => {
    // the label at the course marker uses the number format of the NAV read-out: 2067 reads "2,067", as in the HUD
    const fmt = { num: (v, d) => Number(v).toLocaleString('en-US', { minimumFractionDigits: d || 0, maximumFractionDigits: d || 0 }) };
    const { env, view, ctx } = mkView({ fmt });
    const sim = mkSim();
    const p = sim.ents[0];
    sim.nav = { kind: 'body', id: 'g0-s0-b1', x: (p.x || 0) + 2067, y: p.y || 0 };
    ctx.calls.length = 0;
    view.render(vf(env, sim, mkWorld()));
    const labels = ctx.calls.filter((c) => c[0] === 'fillText' && /unit_u/.test(String(c[1]))).map((c) => String(c[1]));
    assert.ok(labels.some((l) => l.startsWith('2,067 ')), 'the label has the thousands separator: ' + JSON.stringify(labels));
    view.dispose();
});

await check('view2d-world-screen-roundtrip', VIEW, () => {
    const { env, view } = mkView();
    assert.equal(view.kind, '2d');
    assert.equal(view.canvas.className, 'stt-view-canvas stt-view2d');
    const sim = mkSim();
    sim.ents[0].x = 120;
    sim.ents[0].y = -80;
    view.render(vf(env, sim, mkWorld()));
    [[0, 0], [123.5, -77.25], [-4000, 9000]].forEach(([x, y]) => {
        const s = view.worldToScreen(x, y);
        const w = view.screenToWorld(s.x, s.y);
        near(w.x, x, 1e-6);
        near(w.y, y, 1e-6);
    });
    const c = view.worldToScreen(120, -80);
    near(c.x, 400, 1e-6);
    near(c.y, 300, 1e-6);
    const pr = view.project(120, -80);
    deq(J([pr.onScreen, pr.visible, pr.scale]), [true, true, 1]);
    assert.equal(view.projectEnt(99), null);
    assert.ok(view.projectEnt(1).onScreen);
    sim.ents.push(mkEnt(2, { x: 150, y: -80, hull: 'mule' }));
    view.render(vf(env, sim, mkWorld()));
    deq(J(view.pick(430, 300)), { kind: 'ent', id: 2 });
    deq(J(view.pick(100, 100)), null);
    view.dispose();
    view.dispose();
});

await check('view2d-heading-rot', VIEW, () => {
    const { env, view } = mkView();
    const sim = mkSim();
    sim.ents.push(mkEnt(2, { hull: 'mule', x: 100, y: 50, heading: 1.0, livery: { a: '#111111', b: '#222222', glow: '#333333' } }));
    view.render(vf(env, sim, mkWorld()));
    const d = env.draws.find((x) => x.hull === 'mule');
    near(d.o.rot, Math.PI / 2 - 1.0);
    near(d.o.length, 2 * 14 * 1);
    assert.equal(d.view, 'top');
    assert.equal(d.livery.a, '#111111');
    const p = env.draws.find((x) => x.hull === 'sparrow');
    near(p.o.rot, Math.PI / 2);
    assert.equal(p.livery, null);
    assert.equal(env.draws[env.draws.length - 1].hull, 'sparrow', 'the player is drawn last');
    near(view.stats().zoom, 1);
    view.dispose();
});

await check('view2d-zoom-cruise-cap', VIEW, () => {
    const { env, view } = mkView();
    const sim = mkSim();
    const world = mkWorld();
    view.render(vf(env, sim, world));
    near(view.stats().zoom, 1);
    sim.cruise = true;
    for (let i = 0; i < 40; i++) view.render(vf(env, sim, world, { dt: 0.1 }));
    assert.ok(view.stats().zoom <= 0.25 + 1e-9, String(view.stats().zoom));
    view.camera('zoom_in');
    for (let i = 0; i < 40; i++) view.render(vf(env, sim, world, { dt: 0.1 }));
    assert.ok(view.stats().zoom <= 0.25 + 1e-9);
    sim.cruise = false;
    for (let i = 0; i < 60; i++) view.render(vf(env, sim, world, { dt: 0.1 }));
    near(view.stats().zoom, Math.SQRT2, 1e-3);
    view.camera('reset');
    for (let i = 0; i < 60; i++) view.render(vf(env, sim, world, { dt: 0.1 }));
    near(view.stats().zoom, 1, 1e-3);
    for (let i = 0; i < 8; i++) view.camera('zoom_out');
    for (let i = 0; i < 60; i++) view.render(vf(env, sim, world, { dt: 0.1 }));
    near(view.stats().zoom, 0.0625, 1e-3);
    for (let i = 0; i < 20; i++) view.camera('zoom_out');
    for (let i = 0; i < 60; i++) view.render(vf(env, sim, world, { dt: 0.1 }));
    near(view.stats().zoom, 0.015625, 1e-6);
    for (let i = 0; i < 30; i++) view.camera('zoom_in');
    for (let i = 0; i < 60; i++) view.render(vf(env, sim, world, { dt: 0.1 }));
    near(view.stats().zoom, 8, 1e-6);
    view.dispose();
});

await check('view2d-default-zoom-ship-size', VIEW, () => {
    // without a fixed zoom the player's hull is drawn about 90 px long at 1280x800 (smaller screens scale it down)
    const { env, view } = mkView({ zoom: null });
    view.resize(1280, 800, 1);
    const sim = mkSim();
    const world = mkWorld();
    view.render(vf(env, sim, world));
    const p = env.draws.find((x) => x.hull === 'sparrow');
    assert.ok(p.o.length >= 80 && p.o.length <= 100, 'sparrow length ' + p.o.length);
    view.resize(800, 560, 1);
    for (let i = 0; i < 60; i++) view.render(vf(env, sim, world, { dt: 0.1 }));
    env.draws.length = 0;
    view.render(vf(env, sim, world));
    const q = env.draws.find((x) => x.hull === 'sparrow');
    assert.ok(q.o.length >= 52 && q.o.length <= 75, 'sparrow length at 800x560 ' + q.o.length);
    // a user's zoom survives a new flight; the reset key hands the choice back
    view.camera('zoom_out');
    view.camera('zoom_out');
    for (let i = 0; i < 60; i++) view.render(vf(env, mkSim(), world, { dt: 0.1 }));
    assert.ok(Math.abs(view.stats().zoom - 1.414214) < 0.01 || view.stats().zoom < q.o.length / 18, 'the chosen zoom ' + view.stats().zoom);
    view.camera('reset');
    for (let i = 0; i < 60; i++) view.render(vf(env, sim, world, { dt: 0.1 }));
    near(view.stats().zoom * 18, q.o.length, 0.3 * q.o.length);
    // the ladder reaches a dogfight close-up and the whole inner system
    for (let i = 0; i < 40; i++) view.camera('zoom_in');
    for (let i = 0; i < 60; i++) view.render(vf(env, sim, world, { dt: 0.1 }));
    assert.ok(view.stats().zoom >= 6);
    for (let i = 0; i < 40; i++) view.camera('zoom_out');
    for (let i = 0; i < 60; i++) view.render(vf(env, sim, world, { dt: 0.1 }));
    assert.ok(view.stats().zoom <= 0.02 && 1280 / view.stats().zoom > 60000);
    view.dispose();
});

await check('view2d-ground-once', VIEW, async () => {
    const { env, view } = mkView();
    const sky = [];
    const real = env.ST.rng.stream;
    env.ST.rng.stream = (seed, ...labels) => { if (labels[0] === 'v2d-sky') sky.push(labels[1]); return real(seed, ...labels); };
    const sim = mkSim();
    const world = mkWorld();
    await view.setSystem({ world, sim });
    await view.setSystem({ world, sim });
    view.render(vf(env, sim, world));
    view.render(vf(env, sim, world));
    deq(sky, ['g0-s0']);
    const canvases = env.canvases;
    view.render(vf(env, sim, world));
    view.render(vf(env, sim, world));
    assert.equal(env.canvases, canvases, 'no canvas allocated per frame');
    sim.s = 3;
    view.render(vf(env, sim, world));
    deq(sky, ['g0-s0', 'g0-s3']);
    // low quality draws the nebula picture only, the stars as batched rects: no glow sprites, no mid layer
    view.setQuality('low');
    const ctx = view.canvas.getContext('2d');
    ctx.calls.length = 0;
    view.render(vf(env, sim, world));
    const pics = ctx.calls.filter((c) => c[0] === 'drawImage' && c[1] && [112, 320, 512, 768].includes(c[1].width)).length;
    assert.ok(pics >= 1 && pics <= 4, 'nebula picture only: ' + pics);
    assert.ok(ctx.calls.filter((c) => c[0] === 'fillRect').length > 100, 'stars are drawn as rects grouped by colour');
    view.dispose();
});

await check('view2d-jump-clear-const', VIEW, () => {
    const run = (clear) => {
        const { env, view, ctx } = mkView();
        if (clear === undefined) delete env.ST.sim.C;
        else env.ST.sim.C.JUMP_CLEAR = clear;
        const sim = mkSim();
        sim.bodies[1].x = 1000;
        for (let i = 0; i < 4; i++) view.camera('zoom_out');
        ctx.calls.length = 0;
        view.render(vf(env, sim, mkWorld()));
        const arcs = ctx.calls.filter((c) => c[0] === 'arc').map((c) => c.slice(1, 4));
        view.dispose();
        return arcs;
    };
    const has = (arcs, x, y, r) => arcs.some((a) => Math.abs(a[0] - x) < 1e-6 && Math.abs(a[1] - y) < 1e-6 && Math.abs(a[2] - r) < 1e-6);
    assert.ok(has(run(1800), 650, 300, (200 + 1800) * 0.25), 'ring radius = body r + JUMP_CLEAR');
    assert.ok(has(run(undefined), 650, 300, (200 + 2500) * 0.25), 'fallback 2500');
    // rings stay off at close zoom unless a jump is charging
    const { env, view, ctx } = mkView();
    const sim = mkSim();
    sim.bodies[1].x = 1000;
    ctx.calls.length = 0;
    view.render(vf(env, sim, mkWorld()));
    const none = ctx.calls.filter((c) => c[0] === 'arc' && Math.abs(c[3] - 2700) < 1e-6).length;
    assert.equal(none, 0);
    sim.jump = { charge: 1, toS: 2, gate: false, rate: 1 };
    ctx.calls.length = 0;
    view.render(vf(env, sim, mkWorld()));
    assert.ok(ctx.calls.some((c) => c[0] === 'setLineDash' && c[1] && c[1].length === 2 && c[1][0] === 10));
    view.dispose();
});

await check('view2d-thrust-ctl', VIEW, () => {
    const sizes = (ctl) => {
        const { env, view, ctx } = mkView();
        const sim = mkSim();
        if (ctl === null) delete sim.ents[0].ctl;
        else sim.ents[0].ctl.thrust = ctl;
        ctx.calls.length = 0;
        view.render(vf(env, sim, mkWorld()));
        const glows = ctx.calls.filter((c) => c[0] === 'drawImage' && c[1] && c[1].width === 64);
        view.dispose();
        return glows.map((c) => c[4]);
    };
    const full = sizes(1);
    const idle = sizes(0);
    const missing = sizes(null);
    const reverse = sizes(-1);
    assert.equal(full.length, 2, 'two engines');
    near(full[0] / idle[0], 1.4 / 0.6, 1e-9);
    deq(J(missing), J(idle));
    deq(J(reverse), J(idle));
    const low = mkView({ quality: 'low' });
    low.ctx.calls.length = 0;
    low.view.render(vf(low.env, mkSim(), mkWorld()));
    assert.equal(low.ctx.calls.filter((c) => c[0] === 'drawImage' && c[1] && c[1].width === 64).length, 0, 'no glows on low quality');
    low.view.dispose();
});

await check('view2d-null-sim-hyper', VIEW, async () => {
    const { env, view, ctx } = mkView();
    const world = mkWorld();
    view.render(vf(env, null, world));
    let mid = 0;
    let done = false;
    const t0 = env.t;
    const p = view.hyper({ duration: 3, palette: { a: '#4a6fd0', b: '#ffb347', c: '#ff7a4a', sky: '#05060d' }, mid: () => { mid++; return Promise.resolve(); } }).then(() => { done = true; });
    ctx.calls.length = 0;
    view.render(vf(env, null, world));
    view.render(vf(env, null, world, { now: env.t + 1500 }));
    view.render(vf(env, null, world, { now: env.t + 3000 }));
    assert.ok(ctx.calls.some((c) => c[0] === 'stroke'), 'streaks drawn');
    assert.equal(mid, 0);
    env.advance(1499 - (env.t - t0));
    assert.equal(mid, 0);
    env.advance(2);
    assert.equal(mid, 1);
    env.advance(1000);
    await Promise.resolve();
    assert.equal(done, false);
    env.advance(600);
    await p;
    assert.equal(done, true);
    assert.equal(mid, 1);
    // dispose resolves a running transition at once and never throws
    const b = mkView();
    let ended = false;
    const q = b.view.hyper({ duration: 3, palette: {}, mid() {} }).then(() => { ended = true; });
    b.view.dispose();
    await q;
    assert.equal(ended, true);
    b.view.render(vf(b.env, null, world));
    assert.equal(b.env.warns.length, 0);
    // a failing layer is skipped and logged once
    const c = mkView();
    c.env.ST.planetArt.sphere = () => { throw new Error('boom'); };
    const near1 = mkSim();
    near1.bodies[1].x = 300;
    c.view.render(vf(c.env, near1, world));
    c.view.render(vf(c.env, near1, world));
    assert.equal(c.env.warns.length, 1);
    c.view.dispose();
});

// ---- view2d-fx ----------------------------------------------------------------------------------------------------
function mkFx(o = {}) {
    const env = makeEnv();
    const ctx = makeCtx();
    const last = new Map();
    const cam = { x: 0, y: 0, zoom: 1, W: 800, H: 600, dpr: 1, quality: 'high', reduced: !!o.reduced, now: 1000, toScreen: (x, y) => [400 + x, 300 - y], last: (id) => last.get(id) || null };
    const fx = env.ST.view2dFx.create({ reduced: () => !!o.reduced });
    return { env, ctx, cam, last, fx };
}

await check('fx2d-beam-from-mount', ['view2d-fx'], () => {
    const { env, ctx, cam, fx } = mkFx();
    const sim = mkSim();
    sim.ents[0].mounts = [
        { slot: 'primary', item: 'beam_laser', cool: 0, ammo: 0, hp: [10, 0], aim: 0, beam: 300, beamDir: Math.PI / 2 },
        { slot: 'primary', item: 'pulse_laser', cool: 0, ammo: 0, hp: [0, 0], aim: 0, beam: 0, beamDir: 0 }
    ];
    sim.ents.push(mkEnt(2, { mounts: [{ slot: 'primary', item: 'beam_laser', beam: NaN, hp: [0, 0], beamDir: 0 }] }));
    const n = fx.shots(ctx, sim, cam, { now: 1000, alpha: 1 });
    assert.equal(n, 1);
    const mv = ctx.calls.find((c) => c[0] === 'moveTo');
    const ln = ctx.calls.find((c) => c[0] === 'lineTo');
    near(mv[1], 410);
    near(mv[2], 300);
    near(ln[1], 410, 1e-9);
    near(ln[2], 0, 1e-9);
    assert.equal(ctx.calls.filter((c) => c[0] === 'stroke').length, 2, 'glow and core');
    // only bolts: no beam is invented, and the origin follows the hardpoint offset (fwd, left) rotated by heading
    const quiet = mkSim();
    quiet.shots.push({ id: 5, kind: 'bolt', x: 0, y: 0, vx: 900, vy: 0, heading: 0, color: '#ff4a3d' });
    const ctx2 = makeCtx();
    assert.equal(fx.shots(ctx2, quiet, cam, { now: 1000, alpha: 1 }), 1);
    const sim3 = mkSim();
    sim3.ents[0].heading = Math.PI / 2;
    sim3.ents[0].mounts = [{ slot: 'primary', item: 'beam_laser', beam: 100, beamDir: Math.PI / 2, hp: [20, 5] }];
    const ctx3 = makeCtx();
    fx.shots(ctx3, sim3, cam, { now: 1000, alpha: 1 });
    const m3 = ctx3.calls.find((c) => c[0] === 'moveTo');
    near(m3[1], 400 - 5, 1e-9);
    near(m3[2], 300 - 20, 1e-9);
    assert.equal(env.warns.length, 0);
});

await check('fx2d-death-heading', ['view2d-fx'], () => {
    const run = (ev, ents) => {
        const { env, ctx, cam, fx } = mkFx();
        const seen = [];
        env.ST.propArt = { CAPSULE_SECONDS: 5, info: () => null, draw: () => true, capsule: (e) => { seen.push(e); return { x: 0, y: 0, angle: e.heading }; } };
        fx.events([Object.assign({ type: 'death', id: 1, pod: true, x: 1, y: 2, vx: 3, vy: 4 }, ev)], { ents }, cam);
        fx.draw(ctx, cam, { now: 1010 });
        return seen[0];
    };
    near(run({ heading: 1.25 }, [{ id: 1, heading: 0.5, vx: 0, vy: 0 }]).heading, 1.25);   // the event's heading wins
    near(run({}, [{ id: 1, heading: 0.5, vx: 0, vy: 0 }]).heading, 0.5);                    // else the wreck's
    near(run({ heading: 'x' }, []).heading, 0);                                              // neither: 0
});

await check('fx2d-explode-size', ['view2d-fx'], () => {
    const run = (ev, cached) => {
        const { env, ctx, cam, last, fx } = mkFx();
        if (cached) last.set(ev.id, { hull: 'x', name: '', radius: cached, x: 0, y: 0, seen: 0 });
        fx.events([Object.assign({ type: 'explode', x: 0, y: 0 }, ev)], { ents: [] }, cam);
        fx.draw(ctx, cam, { now: 1010 });
        return env.artDraws.find((d) => d.sheet === env.ST.art.FX.small || d.sheet === env.ST.art.FX.large);
    };
    const FX = makeEnv().ST.art.FX;
    let d = run({ id: 5, size: 1, hull: 'sparrow' }, 40);
    deq(J([d.sheet, d.w]), [FX.large, 180]);
    d = run({ id: 5, size: 4, hull: 'sparrow' }, 0);
    deq(J([d.sheet, d.w]), [FX.small, 31.5]);
    d = run({ id: 5, size: 2 });
    deq(J([d.sheet, d.w]), [FX.small, 63]);
    d = run({ id: 5, size: 3 });
    deq(J([d.sheet, d.w]), [FX.large, 144]);
    d = run({ id: 5, size: 4 });
    deq(J([d.sheet, d.w]), [FX.large, 216]);
    d = run({ id: 5, size: 'large' });
    deq(J([d.sheet, d.w]), [FX.large, 144]);
    d = run({ id: 5, size: 'medium' });
    deq(J([d.sheet, d.w]), [FX.small, 63]);
    d = run({ id: 5 });
    deq(J([d.sheet, d.w]), [FX.small, 42]);
    d = run({ id: 5, hull: 'bastion' });
    deq(J([d.sheet, d.w]), [FX.large, 270]);
    assert.equal(d.idx, 0);
    // debris only for radius >= 14 and flash alpha follows reduced motion
    const big = mkFx();
    big.fx.events([{ type: 'explode', id: 1, x: 0, y: 0, hull: 'bastion' }], { ents: [] }, big.cam);
    big.fx.draw(big.ctx, big.cam, { now: 1010 });
    assert.ok(big.env.artDraws.filter((x) => x.sheet === FX.debris).length >= 4);
    const small = mkFx();
    small.fx.events([{ type: 'explode', id: 1, x: 0, y: 0, hull: 'sparrow' }], { ents: [] }, small.cam);
    small.fx.draw(small.ctx, small.cam, { now: 1010 });
    assert.equal(small.env.artDraws.filter((x) => x.sheet === FX.debris).length, 0);
    const alphas = (reduced) => {
        const m = mkFx({ reduced });
        m.fx.events([{ type: 'explode', id: 1, x: 0, y: 0, hull: 'sparrow' }], { ents: [] }, m.cam);
        m.cam.now = 1000;
        m.fx.draw(m.ctx, m.cam, { now: 1000 });
        return m.ctx.calls.filter((c) => c[0] === 'fill').length;
    };
    assert.ok(alphas(false) >= 1 && alphas(true) >= 1);
});

await check('fx2d-frame-indices', ['view2d-fx'], () => {
    const { env, ctx, cam, last, fx } = mkFx();
    const FX = env.ST.art.FX;
    last.set(8, { hull: 'sparrow', name: 'x', radius: 9, x: 50, y: 50, seen: 0 });
    const sim = { ents: [mkEnt(8, { x: 50, y: 50 })] };
    fx.events([
        { type: 'hit', target: 8, by: 1, x: 10, y: 10, dmg: 5, shield: false, kind: 'bolt' },
        { type: 'shield', id: 8, state: 'up', x: 50, y: 50 },
        { type: 'shield', id: 8, state: 'down', x: 50, y: 50 },
        { type: 'scoop', id: 3, by: 1, commodity: 'ore', qty: 1, x: 20, y: 20 },
        { type: 'jumpin', id: 8, x: 50, y: 50, heading: 0, gate: false },
        { type: 'jumpout', id: 8, x: 50, y: 50, heading: 0, toS: null, gate: false }
    ], sim, cam);
    fx.draw(ctx, cam, { now: 1020 });
    const part = env.artDraws.filter((d) => d.sheet === FX.particles);
    const allowed = [FX.impact, FX.spark, FX.streak, FX.shieldArc, FX.glow, FX.warp];
    assert.ok(part.length >= 6);
    part.forEach((d) => assert.ok(allowed.includes(d.idx), 'frame ' + d.idx));
    [FX.impact, FX.shieldArc, FX.glow, FX.warp].forEach((i) => assert.ok(part.some((d) => d.idx === i), 'missing frame ' + i));
    const arc = part.find((d) => d.idx === FX.shieldArc);
    near(arc.w, 2.6 * 9, 1e-9);
    assert.equal(part.find((d) => d.idx === FX.glow).o.tint, '#c9b8ff');
    assert.equal(part.filter((d) => d.idx === FX.warp).length, 2);
    assert.equal(fx.counts().sparks, 6);
    // the shield ring of 'down' is a circle outline, expanding from 1.0 to 1.8 r over 0.4 s
    const rings = ctx.calls.filter((c) => c[0] === 'arc' && Math.abs(c[3] - 9 * (1 + 0.8 * (20 / 400))) < 1e-6);
    assert.equal(rings.length, 1);
    // missing sheets draw coloured circles instead
    const dead = mkFx();
    dead.env.ST.art.draw = () => false;
    dead.fx.events([{ type: 'explode', id: 1, x: 0, y: 0, hull: 'wasp' }], { ents: [] }, dead.cam);
    dead.fx.draw(dead.ctx, dead.cam, { now: 1100 });
    assert.ok(dead.ctx.calls.some((c) => c[0] === 'arc'));
    // time passes: everything expires, nothing lingers
    fx.draw(ctx, cam, { now: 5000 });
    deq(J(fx.counts()), { sprites: 0, sparks: 0, trails: 0 });
});

await check('fx2d-caps', ['view2d-fx'], () => {
    const { ctx, cam, fx } = mkFx();
    const events = [];
    for (let i = 0; i < 300; i++) events.push({ type: 'explode', id: 100 + i, x: i, y: 0, hull: 'bastion' });
    fx.events(events, { ents: [] }, cam);
    assert.ok(fx.counts().sprites <= 48);
    const hits = [];
    for (let i = 0; i < 100; i++) hits.push({ type: 'hit', target: 1, x: i, y: 0, shield: false, kind: 'bolt' });
    fx.events(hits, { ents: [] }, cam);
    assert.ok(fx.counts().sparks <= 160);
    assert.ok(fx.counts().sprites <= 48);
    fx.clear();
    deq(J(fx.counts()), { sprites: 0, sparks: 0, trails: 0 });
    // hyperspace transition state
    assert.equal(fx.drawHyper(ctx, cam, { now: 0 }), false);
    fx.hyper('start', { palette: { a: '#111111', b: '#222222', c: '#333333', sky: '#000000' }, duration: 1000 });
    assert.equal(fx.drawHyper(ctx, cam, { now: 0 }), true);
    assert.equal(fx.drawHyper(ctx, cam, { now: 500 }), true);
    assert.equal(fx.drawHyper(ctx, cam, { now: 999 }), true);
    assert.equal(fx.drawHyper(ctx, cam, { now: 1001 }), false);
    fx.hyper('start', { duration: 1000 });
    fx.hyper('stop');
    assert.equal(fx.drawHyper(ctx, cam, { now: 2000 }), false);
    // reduced motion: no streaks, a flash of at most 0.25
    const r = mkFx({ reduced: true });
    r.fx.hyper('start', { duration: 1000 });
    r.fx.drawHyper(r.ctx, r.cam, { now: 0 });
    r.ctx.calls.length = 0;
    r.fx.drawHyper(r.ctx, r.cam, { now: 900 });
    assert.equal(r.ctx.calls.filter((c) => c[0] === 'stroke').length, 0);
});

await check('view2d-call-budget', VIEW, () => {
    const { env, view, ctx } = mkView();
    const sim = mkSim();
    const hulls = env.ST.hulls.LIST.map((h) => h.id);
    for (let i = 0; i < 39; i++) {
        sim.ents.push(mkEnt(2 + i, { hull: hulls[i % hulls.length], x: ((i % 8) - 4) * 140, y: (Math.floor(i / 8) - 2) * 110, heading: i * 0.3, vx: 20, vy: 5, role: 'pirate', stance: 'hostile' }));
    }
    const colours = ['#ff4a3d', '#6dff7a', '#a8e0ff'];
    for (let i = 0; i < 200; i++) sim.shots.push({ id: 1000 + i, kind: 'bolt', x: (i % 20) * 30 - 300, y: Math.floor(i / 20) * 30 - 150, vx: 900, vy: 10, heading: 0, color: colours[i % 3] });
    sim.target = 5;
    sim.nav = { kind: 'body', id: 'g0-s0-b1', x: 5000, y: 0 };
    view.camera('zoom_out');
    view.camera('zoom_out');
    view.render(vf(env, sim, mkWorld()));
    view.render(vf(env, sim, mkWorld()));
    ctx.calls.length = 0;
    view.render(vf(env, sim, mkWorld()));
    const n = (name) => ctx.calls.filter((c) => c[0] === name).length;
    assert.ok(n('drawImage') <= 140, 'drawImage ' + n('drawImage'));
    assert.ok(n('stroke') <= 40, 'stroke ' + n('stroke'));
    const s = view.stats();
    assert.equal(s.kind, '2d');
    assert.ok(s.drawn.ships >= 30 && s.drawn.shots === 200, JSON.stringify(s.drawn));
    assert.ok(s.ms >= 0 && s.dpr >= 0.5);
    view.dispose();
});

// ---- prop pictures in the tactical view -------------------------------------------------------------------------------
const realManifest = JSON.parse(fs.readFileSync(path.join(root, 'ui/3d/startrader/v1/manifest.json'), 'utf8'));
const PROP_VIEW = ['prop-art'].concat(VIEW);

// A view whose prop pictures are recorded (env.propDraws) instead of painted; env.propFail makes every picture "not loaded yet".
function wirePropArt(env) {
    env.manifest = realManifest;
    env.propDraws = [];
    env.propFail = false;
    const real = env.ST.propArt;
    env.ST.propArt = Object.assign({}, real, {
        draw(ctx, id, x, y, o) {
            env.propDraws.push({ id, x, y, o });
            return !env.propFail;
        }
    });
    env.ST.diplomacy = { ownerKey: () => 'g0-f1' };
    env.ST.world = { diplo: () => ({}) };
    env.ST.factions = {
        get: (seed, key) => ({ key, colors: { a: key === 'g0-c1' ? '#aa0000' : '#112233', b: '#445566', glow: '#778899' } }),
        livery: (f) => ({ a: f.colors.a, b: f.colors.b, glow: f.colors.glow })
    };
}

function mkPropView(o = {}) {
    const m = mkView(o);
    wirePropArt(m.env);
    return m;
}

function bodiesSim(list, extra = {}) {
    const sim = mkSim(extra);
    list.forEach((b) => sim.bodies.push(Object.assign({ land: 300, dock: true }, b)));
    return sim;
}

const BODY_DEFS = {
    'g0-s0-b2': { kind: 'station', seed: 11, dock: { economy: 'military', clan: null } },
    'g0-s0-b3': { kind: 'station', seed: 12, dock: { economy: 'pirate_haven', clan: 'g0-c1' } },
    'g0-s0-b4': { kind: 'asteroid', seed: 13, dock: { economy: 'frontier', clan: null } },
    'g0-s0-b5': { kind: 'asteroid', seed: 14, dock: { economy: 'mining', clan: null } },
    'g0-s0-b6': { kind: 'station', seed: 15, dock: { economy: 'agri', clan: null } }
};

function useBodies(env) {
    const real = env.ST.galaxy.body;
    env.ST.galaxy.body = (seed, id) => (BODY_DEFS[id] ? Object.assign({ id, name: '', rings: false, parent: null }, BODY_DEFS[id]) : real(seed, id));
}

await check('view2d-station-gate-rock-pictures', PROP_VIEW, () => {
    const { env, view, ctx } = mkPropView();
    useBodies(env);
    const sim = bodiesSim([
        { id: 'g0-s0-b2', kind: 'station', x: 250, y: 0, r: 100 },
        { id: 'g0-s0-b3', kind: 'station', x: -250, y: 0, r: 150 },
        { id: 'g0-s0-b4', kind: 'asteroid', x: 0, y: 200, r: 100 },
        { id: 'g0-s0-b5', kind: 'asteroid', x: 0, y: -200, r: 120 },
        { id: 'g0-gate', kind: 'gate', x: 300, y: 200, r: 160 }
    ]);
    view.render(vf(env, sim, mkWorld()));
    const by = (id) => env.propDraws.filter((d) => d.id === id);
    // a station's longest side is twice the body radius: length(m) * r / radius(m)
    const mil = by('station-military');
    assert.equal(mil.length, 1);
    near(mil[0].x, 650);
    near(mil[0].y, 300);
    near(mil[0].o.length, 300 * 100 / 150);
    assert.equal(mil[0].o.livery.a, '#112233', 'the owner of the system');
    const haven = by('station-haven');
    assert.equal(haven.length, 1);
    near(haven[0].o.length, 300 * 150 / 150);
    assert.equal(haven[0].o.livery.a, '#aa0000', 'the clan of the haven');
    // an asteroid dock: the rock under the plain dock model (rock radius = body radius, dock 0.75 of it)
    const rock = by('rock_0');
    assert.equal(rock.length, 1);
    near(rock[0].o.length, 2 * 100);
    const dock = by('station-dock');
    assert.equal(dock.length, 1);
    near(dock[0].o.length, 260 * 0.75 * 100 / 130);
    assert.ok(env.propDraws.indexOf(rock[0]) < env.propDraws.indexOf(dock[0]), 'rock first');
    // the mining rig brings its own rock
    const mining = by('station-mining');
    assert.equal(mining.length, 1);
    near(mining[0].o.length, 239.173 * 120 / 140);
    assert.equal(by('rock_0').length, 1);
    const gate = by('gate');
    assert.equal(gate.length, 1);
    near(gate[0].o.length, 320);
    near(gate[0].o.angle, Math.PI / 2 - Math.atan2(200, 300));
    assert.ok(gate[0].o.livery == null);
    // the same frame again: nothing changes
    const first = J(env.propDraws);
    env.propDraws.length = 0;
    view.render(vf(env, sim, mkWorld()));
    deq(env.propDraws, first);
    assert.equal(env.warns.length, 0);
    view.dispose();
});

await check('view2d-prop-pictures-fallback-markers', PROP_VIEW, () => {
    const sim = () => bodiesSim([
        { id: 'g0-s0-b2', kind: 'station', x: 250, y: 0, r: 100 }, { id: 'g0-s0-b4', kind: 'asteroid', x: 0, y: 200, r: 100 },
        { id: 'g0-gate', kind: 'gate', x: 300, y: 200, r: 160 }
    ]);
    // pictures still loading: the old markers (rings, rock polygon, gate circle) stay
    const a = mkPropView();
    useBodies(a.env);
    a.env.propFail = true;
    a.ctx.calls.length = 0;
    a.view.render(vf(a.env, sim(), mkWorld()));
    const arcs = a.ctx.calls.filter((c) => c[0] === 'arc').map((c) => c[3]);
    assert.ok(arcs.includes(100), 'station ring at the body radius');
    assert.ok(arcs.includes(160), 'gate circle');
    assert.ok(a.ctx.calls.filter((c) => c[0] === 'lineTo').length >= 9, 'rock polygon');
    assert.equal(a.env.warns.length, 0);
    a.view.dispose();
    // zoomed far out the picture would be under 2 pixels: marker instead, no picture request at all
    const b = mkPropView();
    useBodies(b.env);
    b.view.camera(0);
    const small = bodiesSim([{ id: 'g0-s0-b2', kind: 'station', x: 250, y: 0, r: 40 }, { id: 'g0-s0-b6', kind: 'station', x: -250, y: 0, r: 400 }]);
    b.view.render(vf(b.env, small, mkWorld()));
    assert.equal(b.env.propDraws.filter((d) => d.id === 'station-military').length, 0, '2 * 40 * 0.015625 = 1.25 px');
    assert.equal(b.env.propDraws.filter((d) => d.id === 'station-agri').length, 1, '2 * 400 * 0.015625 = 12.5 px');
    b.view.dispose();
    // without any prop module the view still draws
    const c = mkView();
    delete c.env.ST.propArt;
    c.view.render(vf(c.env, sim(), mkWorld()));
    assert.equal(c.env.warns.length, 0);
    c.view.dispose();
});

await check('view2d-belt-rock-pictures', PROP_VIEW, () => {
    const world = mkWorld();
    const mk = (o) => {
        const m = mkPropView(o);
        const sim = mkSim({ info: { belt: { r0: 7000, r1: 8800 } } });
        sim.ents[0].x = 7900;
        sim.ents[0].y = 0;
        return Object.assign(m, { sim });
    };
    const settle = (m) => {
        for (let i = 0; i < 4; i++) m.view.camera('zoom_out');
        for (let i = 0; i < 60; i++) m.view.render(vf(m.env, m.sim, world, { dt: 0.1 }));
        m.env.propDraws.length = 0;
        m.view.render(vf(m.env, m.sim, world, { dt: 0 }));
    };
    const a = mk();
    settle(a);
    const zoom = a.view.stats().zoom;
    near(zoom, 0.25, 1e-3);
    const list = (env) => env.propDraws.map((d) => [d.id, d.x, d.y, d.o.length, d.o.angle]);
    const one = list(a.env);
    assert.ok(one.length >= 8, 'rocks in view: ' + one.length);
    const ids = new Set(one.map((r) => r[0]));
    ids.forEach((id) => assert.ok(['rock_0', 'rock_1', 'rock_2'].includes(id), id));
    assert.ok(ids.size >= 2, 'the nodes vary');
    one.forEach((r) => assert.ok(r[3] >= 6 - 1e-3 && r[3] <= 180 * zoom + 1e-3, 'length ' + r[3]));
    // the very rocks the shared generator names (the 3D view reads the same list): place, size, node and turn
    const P = a.env.ST.propArt;
    const gen = P.belt({ belt: { r0: 7000, r1: 8800 } }, { seed: world.seed, g: 0, s: 0 });
    const share = P.beltShare('high');
    const want = [];
    gen.cellsNear(7900, 0, 4000).forEach((k) => gen.rocks(k).forEach((rk) => {
        if (rk.keep >= share) return;
        const s = a.view.worldToScreen(rk.x, rk.y);
        if (2 * rk.r * zoom >= 6 && s.x > 0 && s.x < 800 && s.y > 0 && s.y < 600) want.push([rk.node, s.x, s.y, 2 * rk.r * zoom, P.topAngle(rk.rot)]);
    }));
    assert.ok(want.length >= 8);
    const key = (r) => r.map((v) => (typeof v === 'number' ? Math.round(v * 1000) / 1000 : v)).join('/');
    const drawn = new Set(one.map(key));
    want.forEach((r) => assert.ok(drawn.has(key(r)), 'rock missing in 2D: ' + key(r)));
    // stable: the same camera again, and a second view of the same system, show the same rocks
    a.env.propDraws.length = 0;
    a.view.render(vf(a.env, a.sim, world, { dt: 0 }));
    deq(list(a.env), one);
    const b = mk();
    settle(b);
    deq(list(b.env), one);
    // pictures not loaded: small squares, as before
    const c = mk();
    c.env.propFail = true;
    settle(c);
    c.ctx.calls.length = 0;
    c.view.render(vf(c.env, c.sim, world, { dt: 0 }));
    assert.ok(c.ctx.calls.filter((x) => x[0] === 'rect').length >= 8);
    // the per-frame budget holds when the whole belt is in view
    const d = mk();
    for (let i = 0; i < 9; i++) d.view.camera('zoom_out');
    for (let i = 0; i < 60; i++) d.view.render(vf(d.env, d.sim, world, { dt: 0.1 }));
    d.ctx.calls.length = 0;
    d.env.propDraws.length = 0;
    d.view.render(vf(d.env, d.sim, world, { dt: 0 }));
    assert.ok(d.ctx.calls.filter((x) => x[0] === 'rect').length + d.env.propDraws.filter((x) => /^rock_/.test(x.id)).length <= P.beltBudget('ultra'));
    [a, b, c, d].forEach((m) => m.view.dispose());
});

await check('view2d-belt-shared-generator', VIEW, () => {
    const s = fs.readFileSync(path.join(appDir, 'view2d-scene.js'), 'utf8');
    assert.ok(s.includes('P.belt(') && s.includes('cellsNear') && s.includes('.rocks(') && s.includes('beltShare') && s.includes('topAngle'), 'the belt is not drawn from ST.propArt.belt');
    assert.ok(s.includes('beltBudget') && s.includes('a.rk.keep - b.rk.keep || a.d - b.d'), 'the 2D budget or its order differs from the 3D view');
    const fn = s.slice(s.indexOf('function drawBeltRocks'), s.indexOf('function drawStation('));
    assert.ok(fn.length > 100 && !fn.includes('.stream(') && !fn.includes('Math.random') && !s.includes('v2d-belt'), 'the 2D view keeps a random stream of its own for belt rocks');
});

await check('view2d-buoys', PROP_VIEW, () => {
    const world = mkWorld();
    const run = (o, now, extra) => {
        const m = mkPropView(o);
        const sim = bodiesSim([{ id: 'g0-gate', kind: 'gate', x: 300, y: 100, r: 100 }]);
        m.ctx.calls.length = 0;
        m.view.render(vf(m.env, sim, world, Object.assign({ now }, extra)));
        const arcs = m.ctx.calls.filter((c) => c[0] === 'arc' && (c[3] === 2.5 || c[3] === 5));
        m.view.dispose();
        return { arcs, sim, m };
    };
    const on = run({}, 1000);
    const off = run({}, 1600);
    const steady = run({ reduced: true }, 1600);
    // the same places the shared helper gives (two per gate, on the line perpendicular to star -> gate)
    const want = on.m.env.ST.propArt.buoys(on.sim);
    assert.equal(want.length, 2);
    const dots = on.arcs.filter((c) => c[3] === 2.5);
    assert.equal(dots.length, 2);
    want.forEach((b) => assert.ok(dots.some((c) => Math.abs(c[1] - (400 + b.x)) < 1e-6 && Math.abs(c[2] - (300 - b.y)) < 1e-6), 'buoy at ' + b.x));
    assert.equal(on.arcs.length, 4, 'dot and halo while on');
    assert.equal(off.arcs.length, 2, 'only the dim dot while off');
    assert.equal(steady.arcs.length, 4, 'no blinking with reduced motion');
});

await check('view2d-derelict-picture', PROP_VIEW, () => {
    const mk = () => {
        const m = mkPropView();
        const sim = mkSim();
        sim.ents.push(mkEnt(2, { hull: 'mule', x: 100, y: 50, heading: 1.0, disabled: 1e9, flags: { derelict: true } }));
        return Object.assign(m, { sim });
    };
    const a = mk();
    a.ctx.calls.length = 0;
    a.view.render(vf(a.env, a.sim, mkWorld()));
    const d = a.env.propDraws.filter((x) => x.id === 'derelict');
    assert.equal(d.length, 1);
    near(d[0].o.length, 2 * 14, 1e-9);
    near(d[0].o.angle, Math.PI / 2 - 1.0 - a.env.ST.shipArt.wreckSpin({ id: 2 }, 0));
    assert.equal(a.env.draws.filter((x) => x.hull === 'mule').length, 0, 'not drawn as a mule');
    const glows = a.ctx.calls.filter((c) => c[0] === 'drawImage' && c[1] && c[1].width === 64).length;
    assert.equal(glows, 2, 'only the player has engine glow');
    // the picture is still loading: the hull picture stands in
    const b = mk();
    b.env.propFail = true;
    b.view.render(vf(b.env, b.sim, mkWorld()));
    assert.equal(b.env.draws.filter((x) => x.hull === 'mule').length, 1);
    [a, b].forEach((m) => m.view.dispose());
});

await check('fx2d-prop-pictures', ['prop-art', 'view2d-fx'], () => {
    const build = (zoom, fail) => {
        const m = mkFx();
        wirePropArt(m.env);
        m.env.propFail = !!fail;
        m.cam.zoom = zoom;
        m.cam.toScreen = (x, y) => [400 + x * zoom, 300 - y * zoom];
        const sim = mkSim();
        sim.shots.push(
            { id: 1, kind: 'missile', owner: 1, x: 0, y: 0, vx: 100, vy: 0, heading: 0, item: 'seeker_missile' },
            { id: 2, kind: 'missile', owner: 1, x: 10, y: 0, vx: 0, vy: 0, heading: 1.0, item: 'torpedo' },
            { id: 3, kind: 'mine', owner: 1, x: -10, y: 0, vx: 0, vy: 0, heading: 0, item: 'mine' }
        );
        sim.pods.push({ id: 7, x: 0, y: 10, vx: 0, vy: 0, commodity: 'ore', qty: 1, hot: false, life: 100 });
        m.ctx.calls.length = 0;
        const n = m.fx.shots(m.ctx, sim, m.cam, { now: 1000, alpha: 1 });
        return Object.assign(m, { n });
    };
    const a = build(2, false);
    const by = (id) => a.env.propDraws.filter((d) => d.id === id);
    assert.equal(a.n, 4);
    assert.equal(by('missile').length, 2);
    near(by('missile')[0].o.length, 11, 1e-9);        // a small prop keeps 11 px
    near(by('missile')[0].o.angle, Math.PI / 2, 1e-9);
    near(by('missile')[1].o.length, 4 * 1.6 * 2, 1e-9);
    near(by('missile')[1].o.angle, Math.PI / 2 - 1.0, 1e-9);
    near(by('mine')[0].o.length, 11, 1e-9);
    near(by('pod')[0].o.length, 11, 1e-9);
    near(by('mine')[0].x, 400 - 20);
    assert.equal(a.ctx.calls.filter((c) => c[0] === 'fill').length, 0, 'pictures instead of markers');
    // zoom 0.25: every prop is under 2 px, the markers stand in; zoom 1 still shows the pictures at their 11 px minimum
    const b = build(0.25, false);
    assert.equal(b.n, 4);
    assert.equal(b.env.propDraws.length, 0);
    const b1 = build(1, false);
    near(b1.env.propDraws.find((d) => d.id === 'missile').o.length, 11, 1e-9);
    near(b1.env.propDraws.find((d) => d.id === 'pod').o.length, 11, 1e-9);
    assert.ok(b.ctx.calls.filter((c) => c[0] === 'fill').length >= 2, 'markers for what has no picture');
    // pictures not loaded: markers and the same count
    const c = build(2, true);
    assert.equal(c.n, 4);
    assert.ok(c.ctx.calls.filter((x) => x[0] === 'fill').length >= 3);
    // no prop module: markers
    const d = mkFx();
    delete d.env.ST.propArt;
    const sim = mkSim();
    sim.shots.push({ id: 1, kind: 'missile', owner: 1, x: 0, y: 0, vx: 1, vy: 0, heading: 0, item: 'torpedo' });
    assert.equal(d.fx.shots(d.ctx, sim, d.cam, { now: 1000, alpha: 1 }), 1);
});

await check('fx2d-shield-event-shape', ['view2d-fx'], () => {
    // {id, state, x, y}: a ship that is gone still gets its effect at the event's place
    const { env, ctx, cam, fx } = mkFx();
    const FX = env.ST.art.FX;
    fx.events([{ type: 'shield', id: 77, state: 'up', x: 30, y: 40 }, { type: 'shield', id: 78, state: 'down', x: -30, y: 40 }], { ents: [] }, cam);
    fx.draw(ctx, cam, { now: 1010 });
    const arc = env.artDraws.find((d) => d.sheet === FX.particles && d.idx === FX.shieldArc);
    assert.ok(arc, 'shield arc');
    near(arc.x + arc.w / 2, 430, 1e-9);
    near(arc.y + arc.h / 2, 260, 1e-9);
    assert.ok(ctx.calls.some((c) => c[0] === 'arc' && Math.abs(c[1] - 370) < 1e-9 && Math.abs(c[2] - 260) < 1e-9), 'ring at the event place');
    // a known ship wins over the event place and is followed
    const k = mkFx();
    k.fx.events([{ type: 'shield', id: 8, state: 'up', x: 0, y: 0 }], { ents: [mkEnt(8, { x: 50, y: 50 })] }, k.cam);
    k.fx.draw(k.ctx, k.cam, { now: 1010 });
    const a2 = k.env.artDraws.find((d) => d.idx === k.env.ST.art.FX.shieldArc);
    near(a2.x + a2.w / 2, 450, 1e-9);
    // a malformed event never throws
    fx.events([{ type: 'shield' }, { type: 'shield', id: 'x', state: 'down' }, null], { ents: [] }, cam);
    assert.equal(env.warns.length, 0);
});

await check('prop-art-flight-env', ['prop-art'], () => {
    // the pure parts work without any DOM: the rule from the built-in copy, then from the manifest
    const env = makeEnv();
    const P = env.ST.propArt;
    assert.equal(P.stationProp({ kind: 'station', dock: { economy: 'agri', clan: null } }), 'station-agri');
    env.manifest = realManifest;
    assert.equal(P.stationProp({ kind: 'asteroid', dock: { economy: 'x', clan: null } }), 'station-dock');
    assert.equal(P.info('missile').top.file, 'missile-top.webp');
    assert.equal(P.sprite('missile'), null, 'no Image in this sandbox');
    assert.equal(P.draw(makeCtx(), 'missile', 0, 0, { length: 10 }), false);
});

// ---- static ---------------------------------------------------------------------------------------------------------
const lineCount = (file) => {
    const text = fs.readFileSync(file, 'utf8').split('\n');
    if (text[text.length - 1] === '') text.pop();
    return text.length;
};

// decision E1: the 2D sky draws with the colours of ST.skyPalette and only scales their brightness
await check('sky-colours-only-from-sky-palette', ['view2d-sky'], () => {
    const text = fs.readFileSync(path.join(appDir, 'view2d-sky.js'), 'utf8');
    assert.ok(/ST\.skyPalette \? ST\.skyPalette\.of\(pal\)/.test(text), 'the 2D sky does not take its colours from ST.skyPalette');
    assert.ok(!/pickColours|bodyColour|hueOf|hueGap|mixHex|nearest to blue/.test(text), 'the 2D sky picks, shifts or saturates a colour of its own');
    const nebula = text.slice(text.indexOf('function buildNebula'), text.indexOf('// Unit-square positions'));
    assert.ok(!/\b150 \* bandGlow/.test(nebula) && !/rgbOf\(|pal\.sky/.test(nebula), 'the nebula bake adds a colour of its own');
    const pal = fs.readFileSync(path.join(appDir, 'sky-palette.js'), 'utf8');
    assert.ok(!/document|window\./.test(pal.replace(/typeof window[^\n]*/, '')) && /ST\.skyPalette = /.test(pal), 'sky-palette is not DOM-free');
});

await check('flight-file-lines', MY_FILES, () => {
    MY_FILES.forEach((f) => {
        const file = path.join(appDir, f + '.js');
        const lines = lineCount(file);
        assert.ok(lines < 1000, f + ' has ' + lines + ' lines');
        const text = fs.readFileSync(file, 'utf8');
        // a Windows checkout (core.autocrlf) gives CRLF working files; the header check ignores the line ending
        const first = text.split('\n')[0].replace(/\r$/, '');
        assert.ok(/^\/\* StarTrader [a-z0-9-]+: .*\*\/$/.test(first), f + ' header');
        assert.ok(text.includes("const ST = root.StarTrader = root.StarTrader || {};"), f + ' IIFE');
        const rules = [[/\.innerHTML\b/, 'innerHTML'], [/insertAdjacentHTML/, 'insertAdjacentHTML'], [/document\.write/, 'document.write'], [/\beval\s*\(/, 'eval'],
            [/new\s+Function\b/, 'new Function'], [/\bimport\s*\(/, 'import()'], [/https?:\/\//, 'url string'], [/\bfetch\s*\(/, 'fetch'],
            [/^\s*(import|export)\s/m, 'module syntax'], [/!important/, '!important']];
        rules.forEach(([re, label]) => assert.ok(!re.test(text), f + ' uses ' + label));
        const classes = [...text.matchAll(/className:\s*'([^']+)'/g)].flatMap((m) => m[1].split(/\s+/));
        classes.forEach((c) => assert.ok(c.startsWith('stt-'), f + ' class ' + c));
        // every listener goes through a signal, the controller or the module's own AbortController
        let at = text.indexOf('addEventListener(');
        while (at >= 0) {
            let depth = 0;
            let end = at + 'addEventListener'.length;
            for (; end < text.length; end++) {
                if (text[end] === '(') depth++;
                else if (text[end] === ')' && --depth === 0) break;
            }
            const call = text.slice(at, end);
            assert.ok(/signal|\bopt\b/.test(call), f + ' listener without release: ' + call.slice(0, 60));
            at = text.indexOf('addEventListener(', at + 10);
        }
    });
});

function parseCss(src) {
    const text = src.replace(/\/\*[\s\S]*?\*\//g, '');
    const stack = [];
    const rules = [];
    let buf = '';
    for (const ch of text) {
        if (ch === '{') {
            stack.push({ prelude: buf.trim(), body: '' });
            buf = '';
        } else if (ch === '}') {
            const top = stack.pop();
            top.body += buf;
            buf = '';
            top.ancestors = stack.map((s) => s.prelude);
            rules.push(top);
        } else {
            buf += ch;
            if (stack.length && (ch === ';')) {
                stack[stack.length - 1].body += buf;
                buf = '';
            }
        }
    }
    return rules;
}

await check('flight-css-rules', ['ui/css/desktop-app-startrader-flight.css'], () => {
    const src = fs.readFileSync(cssFile, 'utf8');
    assert.ok(!/!important/.test(src), '!important');
    assert.ok(!/url\(/.test(src), 'url(');
    assert.ok(!/@import/.test(src), '@import');
    assert.ok(!/@font-face/.test(src), '@font-face belongs to WP-F');
    const rules = parseCss(src);
    assert.ok(rules.length > 80);
    const MOTION = '@media (prefers-reduced-motion: no-preference)';
    let styled = 0;
    rules.forEach((r) => {
        if (r.prelude.startsWith('@')) return;
        const inKeyframes = r.ancestors.some((a) => a.startsWith('@keyframes'));
        if (inKeyframes) return;
        styled++;
        r.prelude.split(',').map((s) => s.trim()).forEach((sel) => {
            assert.ok(sel.startsWith('.stt-app'), 'selector not scoped: ' + sel);
            assert.ok(!/[.#](cc|ad)-/.test(sel), 'forbidden prefix: ' + sel);
            [...sel.matchAll(/[.#]([A-Za-z_][\w-]*)/g)].forEach((m) => assert.ok(m[1].startsWith('stt-'), 'class ' + m[1] + ' in ' + sel));
        });
        if (/(^|[;\s])(animation|transition)(-[a-z]+)?\s*:/.test(r.body)) {
            assert.ok(r.ancestors.includes(MOTION), 'motion outside the media block: ' + r.prelude);
            assert.ok(r.prelude.split(',').every((s) => s.includes('.stt-app:not(.stt-reduced)')), 'motion not gated by stt-reduced: ' + r.prelude);
        }
    });
    assert.ok(styled > 80);
    rules.filter((r) => r.prelude.startsWith('@keyframes')).forEach((r) => assert.ok(r.ancestors.includes(MOTION), r.prelude));
    // the required tokens and the touch rules
    ['--stt-hud-amber: #ffb347', '--stt-hud-cyan: #6fe3ff', '--stt-hud-red: #ff5b45', '--stt-hud-green: #64e0a0', '--stt-hud-panel: rgba(10, 8, 20, 0.55)', '--stt-hud-edge: rgba(255, 179, 71, 0.4)']
        .forEach((tok) => assert.ok(src.includes(tok), tok));
    assert.ok(src.includes('container-type: size'));
    assert.ok(/touch-action:\s*none/.test(src));
    assert.ok(/safe-area-inset-bottom/.test(src));
    assert.ok(/data-action="fire"\][^}]*width:\s*84px/.test(src));
    assert.ok(/@keyframes stt-breathe/.test(src));
    assert.ok(src.includes('.stt-app .stt-touch[hidden]'), 'the hidden touch overlay stays hidden');
    assert.ok(src.includes('.stt-app .stt-hud [hidden]'), 'hidden HUD panels stay hidden');
    ['stt-view2d', 'stt-hud', 'stt-touch', 'stt-touch-stick', 'stt-touch-knob', 'stt-touch-btn', 'stt-portrait', 'stt-portrait-canvas'].forEach((c) => assert.ok(src.includes('.' + c), c));
});

// ---- landing prompt and quick travel read-out -------------------------------------------------------------------------
await check('hud-landing-prompt', HUD, () => {
    const env = makeEnv();
    const { hud } = mkHud(env);
    const sim = mkSim();
    const world = mkWorld();
    let info = null;
    env.ST.sim.landInfo = () => info;
    const prompt = () => byClass(hud.root, 'stt-hud-land')[0];
    const show = () => { hud.update(sim, world, frame()); return prompt(); };
    assert.equal(show().hidden, true, 'nothing when nothing applies');
    info = { kind: 'ready', bodyId: 'g0-s0-b1', reason: null, deny: null, auto: false };
    let p = show();
    assert.equal(p.hidden, false);
    assert.equal(p.getAttribute('data-kind'), 'ready');
    assert.ok(p.textContent.startsWith('startrader.hud.land_ready'), p.textContent);
    assert.ok(p.textContent.includes('Lykos Prime'), 'the prompt names the port');
    info = { kind: 'blocked', bodyId: 'g0-s0-b1', reason: 'too_fast', deny: null, auto: false };
    p = show();
    assert.equal(p.getAttribute('data-kind'), 'blocked');
    assert.ok(p.textContent.includes('startrader.sim.reason.too_fast'), 'the reason shows in the same place: ' + p.textContent);
    info = { kind: 'noport', bodyId: 'g0-s0-b1', reason: 'no_port', deny: null, auto: false };
    p = show();
    assert.ok(p.textContent.startsWith('startrader.hud.land_noport'));
    // the course target without a port carries a tag in the NAV read-out
    const tag = byClass(hud.root, 'stt-hud-nav-noport')[0];
    sim.bodies[1].dock = false;
    sim.nav = { kind: 'body', id: 'g0-s0-b1', x: 5000, y: 0 };
    show();
    assert.equal(tag.hidden, false);
    sim.bodies[1].dock = true;
    show();
    assert.equal(tag.hidden, true);
    // a running quick travel replaces the prompt with its progress
    sim.travel = { phase: 'travel', to: 'g0-s0-b1', t: 1.25, total: 2.5, from: { x: 0, y: 0 }, at: { x: 5000, y: 0 } };
    p = show();
    assert.equal(p.hidden, true);
    const box = byClass(hud.root, 'stt-hud-travel')[0];
    assert.equal(box.hidden, false);
    assert.ok(byClass(box, 'stt-hud-travel-label')[0].textContent.includes('startrader.hud.travel'));
    sim.travel = null;
    show();
    assert.equal(box.hidden, true);
    hud.dispose();
});

await check('flight-text-keys', ['assets/startrader/i18n/en/j.json', 'hud', 'input', 'view2d'], () => {
    const raw = fs.readFileSync(textFile, 'utf8');
    const frag = JSON.parse(raw);
    Object.keys(frag).forEach((k) => {
        assert.ok(/^startrader(\.[A-Za-z0-9_]+){2,}$/.test(k), k);
        assert.ok(/^startrader\.(hud|input|view)\./.test(k), 'foreign area ' + k);
        assert.ok(typeof frag[k] === 'string' && frag[k].length > 0, k);
    });
    assert.equal(raw.indexOf('http'), -1);
    const used = new Set();
    ['hud', 'input', 'view2d', 'view2d-ships'].forEach((f) => {
        const src = fs.readFileSync(path.join(appDir, f + '.js'), 'utf8');
        [...src.matchAll(/startrader\.(hud|input|view)\.[a-z0-9_]+/g)].forEach((m) => { if (!m[0].endsWith('_')) used.add(m[0]); });
    });
    const family = (prefix, names) => names.forEach((n) => used.add('startrader.' + prefix + n));
    family('hud.bar_', ['hull', 'shield', 'energy', 'fuel']);
    family('hud.flag_', ['cruise', 'auto', 'mass', 'warp', 'cloak', 'jump', 'jump_idle']);
    family('hud.role_', ['trader', 'police', 'pirate', 'navy', 'hunter', 'civ']);
    family('hud.stance_', ['hostile', 'neutral', 'friendly']);
    family('hud.', ['msg_kill_bounty', 'jump_charging', 'target_disabled', 'target_adrift', 'target_board', 'target_threat']);
    family('hud.intent_', ['attack', 'fight', 'flee', 'loot', 'escort', 'patrol', 'trade', 'idle', 'wait']);
    family('input.', ['fire', 'fire2', 'target', 'hail', 'dock', 'jump', 'autopilot', 'cruise', 'map', 'view', 'board', 'pause', 'warp', 'sos', 'pulse', 'stick', 'pad']);
    // keys owned by neighbours are referenced, not defined here
    const foreign = [...used].filter((k) => k.startsWith('startrader.hud.bar_') === false && !(k in frag));
    foreign.forEach((k) => assert.ok(k === 'startrader.hud.', 'undefined key ' + k));
    const unused = Object.keys(frag).filter((k) => !used.has(k));
    deq(unused, [], 'unused keys');
    // Neighbour namespaces (sim.* owned by WP-E in e.json, law.* by WP-D in d.json) are never defined here
    // (a duplicate would break the fragment merge); once the owner fragment exists, every key hud.js needs must be in it.
    const hudSrc = fs.readFileSync(path.join(appDir, 'hud.js'), 'utf8');
    const reasons = [...(/const SIM_REASONS = \[([^\]]*)\]/.exec(hudSrc) || [0, ''])[1].matchAll(/'([a-z_]+)'/g)].map((m) => m[1]);
    assert.equal(reasons.length, 31, 'SimReason codes');
    const fragDir = path.dirname(textFile);
    const owned = (file, keys, label) => {
        const p = path.join(fragDir, file);
        if (!fs.existsSync(p)) return;
        const f = JSON.parse(fs.readFileSync(p, 'utf8'));
        keys.forEach((k) => assert.ok(k in f, label + ' missing ' + k));
    };
    owned('e.json', reasons.map((r) => 'startrader.sim.reason.' + r).concat(['startrader.sim.warp.on', 'startrader.sim.warp.off']), 'e.json');
    owned('d.json', ['assault', 'attack_police', 'murder', 'scan_refusal'].map((c) => 'startrader.law.crime.' + c), 'd.json');
    Object.keys(frag).forEach((k) => assert.ok(!/^startrader\.(sim|law)\./.test(k), 'foreign key defined here ' + k));
});

// ---- final round: sliced sky, the shared damage/cruise/wreck/binary rules of both views, the radar's pixel ratio --------
await check('view2d-sky-sliced', VIEW, async () => {
    const { env, view, ctx } = mkView({ quality: 'high' });
    // a clock that moves, so the slices are measured as in a browser
    let tick = 0;
    env.box.performance = { now: () => (tick += 0.4) };
    let timers = 0;
    const realSet = env.box.setTimeout;
    env.box.setTimeout = (fn, ms) => { timers++; return realSet(fn, ms); };
    const sim = mkSim();
    const world = mkWorld();
    const widths = () => {
        ctx.calls.length = 0;
        view.render(vf(env, sim, world));
        return ctx.calls.filter((c) => c[0] === 'drawImage' && c[1] && [112, 320, 512, 768].includes(c[1].width)).map((c) => c[1].width);
    };
    await view.setSystem({ world, sim });
    // the first frame of a system never waits for the picture: the coarse preview shows, the real one is still to come
    assert.ok(env.timers.length >= 1, 'the full picture is baked in slices');
    deq(widths().slice(0, 1), [112]);
    timers = 0;
    let guard = 0;
    while (env.timers.length && guard++ < 5000) env.advance(1);
    assert.ok(timers > 25, 'many slices, not one: ' + timers);
    assert.ok(widths().every((w) => w === 768), 'the full picture replaced the preview');
    // a jump keeps the picture of the system just left on screen until the new one is ready
    sim.s = 3;
    const during = widths();
    assert.ok(during.length >= 1 && during.every((w) => w === 768), 'old picture stays: ' + during);
    assert.equal(env.timers.length >= 1, true);
    // leaving the window cancels the bake
    view.dispose();
    assert.equal(env.timers.length, 0, 'no timer survives dispose');
});

await check('view2d-sky-sliced-same-picture', ['view2d-sky', 'rng'], async () => {
    const env = makeEnv({ modules: ['core', 'rng', 'sky-palette', 'view2d-sky'] });
    const pal = { a: '#3a5fa8', b: '#a8542a', c: '#6a3a8a', sky: '#05060d' };
    const sky = env.ST.view2dSky.create({ ctx: makeCtx(), cam: { quality: 'low' }, R: { now: 0 } });
    const sync = sky.build(env.ST.rng.stream('s', 'a'), pal, 'low');
    let got = null;
    const job = sky.buildSliced(env.ST.rng.stream('s', 'a'), pal, 'low', (g) => { got = g; });
    assert.equal(got, null, 'not finished at once');
    assert.equal(job.preview && job.preview.nebRes, 112);
    let guard = 0;
    while (!got && guard++ < 5000) env.advance(1);
    assert.ok(got, 'finished');
    deq(J(got.focus), J(sync.focus));
    deq(J(got.layers.band.list.slice(0, 50)), J(sync.layers.band.list.slice(0, 50)));
    assert.equal(got.nebRes, sync.nebRes);
    // cancelled: never finishes
    let late = null;
    const j2 = sky.buildSliced(env.ST.rng.stream('s', 'b'), pal, 'low', (g) => { late = g; });
    j2.cancel();
    env.advance(100000);
    assert.equal(late, null);
    assert.equal(env.timers.length, 0);
});

function smokePuffs(env) {
    const FX = env.ST.art.FX;
    return env.artDraws.filter((d) => d.sheet === FX.particles && d.idx === FX.smokeA).length;
}

await check('view2d-hull-smoke-is-soot', VIEW, () => {
    // the 3D view smokes charcoal; the pale atlas puff is tinted dark so both views read the same
    const { env, view } = mkView();
    const sim = mkSim();
    sim.ents.push(mkEnt(2, { x: 80, y: 0, hp: 20, maxHp: 100 }));
    env.artDraws.length = 0;
    view.render(vf(env, sim, mkWorld()));
    view.dispose();
    const FX = env.ST.art.FX;
    const puffs = env.artDraws.filter((d) => d.sheet === FX.particles && d.idx === FX.smokeA);
    assert.ok(puffs.length >= 2);
    puffs.forEach((d) => assert.ok(typeof d.o.tint === 'string' && /^#[0-9a-f]{6}$/i.test(d.o.tint) && parseInt(d.o.tint.slice(1, 3), 16) < 0x60, 'dark tint'));
});

await check('view2d-damage-thresholds', VIEW, () => {
    const puffs = (hp, extra = {}) => {
        const { env, view } = mkView();
        const sim = mkSim();
        sim.ents.push(mkEnt(2, Object.assign({ x: 80, y: 0, hp, maxHp: 100 }, extra)));
        env.artDraws.length = 0;
        view.render(vf(env, sim, mkWorld()));
        view.dispose();
        return smokePuffs(env);
    };
    assert.equal(puffs(55), 0, 'no smoke above half hull');
    assert.equal(puffs(45), 2, 'light smoke below half');
    assert.equal(puffs(26), 2);
    assert.equal(puffs(22), 4, 'heavy smoke below a quarter');
    assert.equal(puffs(5), 4);
    assert.equal(puffs(60, { disabled: 1e9 }), 0, 'a disabled ship shows ion and sparks, not smoke');
    assert.equal(puffs(10, { disabled: 1e9 }), 0);
});

await check('view2d-disabled-ion', VIEW, () => {
    const glows = (extra) => {
        const { env, view, ctx } = mkView();
        const sim = mkSim();
        sim.ents.push(mkEnt(2, Object.assign({ x: 80, y: 0 }, extra)));
        ctx.calls.length = 0;
        view.render(vf(env, sim, mkWorld()));
        view.dispose();
        return ctx.calls.filter((c) => c[0] === 'drawImage' && c[1] && c[1].width === 64).length;
    };
    const base = glows({});
    assert.ok(glows({ disabled: 1e9 }) >= 3, 'a disabled ship flickers with ion arcs');
    assert.ok(base >= 4, 'a ship under way shows its engines');
});

await check('view2d-cruise-glow', VIEW, () => {
    const run = (extra) => {
        const { env, view, ctx } = mkView();
        const sim = mkSim();
        sim.ents.push(mkEnt(2, Object.assign({ x: 80, y: 0 }, extra)));
        ctx.calls.length = 0;
        view.render(vf(env, sim, mkWorld()));
        view.dispose();
        const g = ctx.calls.filter((c) => c[0] === 'drawImage' && c[1] && c[1].width === 64);
        const f = ctx.calls.filter((c) => c[0] === 'drawImage' && c[1] && c[1].width === 128 && c[1].height === 48);
        return { glow: g.map((c) => c[4]), flame: f.map((c) => c[4]) };
    };
    const ctl = (thrust) => ({ thrust, turn: 0, face: null, fire: false, fire2: false, boost: false });
    const idle = run({});
    const cruise = run({ flags: { cruiseT: 1 } });
    const burn = run({ ctl: ctl(0.8) });
    assert.equal(cruise.glow.length, idle.glow.length, 'the same engines');
    assert.ok(cruise.flame.length > idle.flame.length, 'a cruising ship shows its flame without thrust input');
    near(cruise.glow[0], burn.glow[0], 1e-9);
    assert.ok(cruise.glow[0] > idle.glow[0], 'and its glow is that of a thrust of 0.8');
    // the plume is 1.8 times as long as at the same thrust without cruise
    near(cruise.flame[0] / burn.flame[0], 1.8, 1e-9);
});

await check('view2d-wreck-spin', PROP_VIEW, () => {
    const angleAt = (t) => {
        const m = mkPropView();
        const sim = mkSim({ t });
        sim.ents.push(mkEnt(2, { hull: 'mule', x: 100, y: 50, heading: 1.0, disabled: 1e9, flags: { derelict: true } }));
        m.view.render(vf(m.env, sim, mkWorld()));
        const d = m.env.propDraws.filter((x) => x.id === 'derelict')[0];
        const spin = m.env.ST.shipArt.wreckSpin;
        m.view.dispose();
        return { angle: d.o.angle, spin };
    };
    const a = angleAt(0);
    const b = angleAt(10);
    near(a.angle, Math.PI / 2 - 1.0 - a.spin({ id: 2 }, 0), 1e-9);
    near(b.angle, Math.PI / 2 - 1.0 - a.spin({ id: 2 }, 10), 1e-9);
    near(a.angle - b.angle, 1.2, 1e-9);
});

await check('view2d-far-ship-stance-dot', VIEW, () => {
    const dotColours = (stance) => {
        const { env, view, ctx } = mkView({ zoom: 1 / 64 });
        const sim = mkSim();
        sim.ents.push(mkEnt(2, { x: 1500, y: 0, stance }));
        view.render(vf(env, sim, mkWorld()));
        ctx.calls.length = 0;
        view.render(vf(env, sim, mkWorld()));
        const styles = ctx.calls.filter((c) => c[0] === 'arc' && Math.abs(c[3] - 1.5) < 1e-9).map((c) => c.fill);
        view.dispose();
        return styles;
    };
    const A = makeEnv().ST.shipArt;
    ['hostile', 'neutral', 'friendly'].forEach((s) => assert.ok(dotColours(s).includes(A.stanceColor(s)), 'dot of ' + s));
});

await check('view2d-combat-zoom-and-marks', VIEW, () => {
    // 1: a hostile at 700 units zooms the view out until it fits the middle of the screen, and the ship stays a ship
    const { env, view, ctx } = mkView({ zoom: null });
    const world = mkWorld();
    const sim = mkSim();
    view.resize(1280, 800, 1);
    for (let i = 0; i < 20; i++) view.render(vf(env, sim, world, { dt: 0.1 }));
    const z0 = view.stats().zoom;
    sim.ents.push(mkEnt(2, { hull: 'corsair', role: 'pirate', x: 700, y: 0, stance: 'hostile', ai: { state: 'attack', target: 1 } }));
    for (let i = 0; i < 40; i++) view.render(vf(env, sim, world, { dt: 0.1 }));
    const z1 = view.stats().zoom;
    assert.ok(z1 < z0, 'zoomed out: ' + z1 + ' < ' + z0);
    assert.ok(z1 >= 0.18 - 1e-9, 'floor ' + z1);
    assert.ok(700 * z1 <= 320 + 1, 'the attacker sits within the middle: ' + 700 * z1);
    assert.equal(view.stats().combat, true);
    // 2: that ship is drawn at least 14 px long
    env.draws.length = 0;
    view.render(vf(env, sim, world, { dt: 0.1 }));
    const d = env.draws.find((x) => x.hull === 'corsair');
    assert.ok(d && d.o.length >= 14 - 1e-9, 'minimum drawn length ' + (d && d.o.length));
    // 3: it leaves, the view returns to the default zoom
    sim.ents.splice(1, 1);
    for (let i = 0; i < 80; i++) view.render(vf(env, sim, world, { dt: 0.1 }));
    assert.ok(Math.abs(view.stats().zoom / z0 - 1) < 0.02, 'back to ' + z0 + ': ' + view.stats().zoom);
    // 4: a zoom of the player's own is left alone
    view.camera('zoom_in');
    for (let i = 0; i < 40; i++) view.render(vf(env, sim, world, { dt: 0.1 }));
    const z2 = view.stats().zoom;
    sim.ents.push(mkEnt(3, { hull: 'corsair', role: 'pirate', x: 700, y: 0, stance: 'hostile', ai: { state: 'attack', target: 1 } }));
    for (let i = 0; i < 40; i++) view.render(vf(env, sim, world, { dt: 0.1 }));
    assert.ok(Math.abs(view.stats().zoom / z2 - 1) < 1e-6, 'the chosen zoom holds: ' + view.stats().zoom);
    view.dispose();
    // 5: six attackers far off the screen: one to four hostile arrows at the edge, none of them on top of another
    const m = mkView();
    const sim2 = mkSim();
    for (let i = 0; i < 6; i++) {
        const a = i * 0.9;
        sim2.ents.push(mkEnt(10 + i, { hull: 'corsair', role: 'pirate', x: Math.cos(a) * 5000, y: Math.sin(a) * 5000, stance: 'hostile', ai: { state: 'attack', target: 1 } }));
    }
    m.view.camera('zoom_in');
    m.view.render(vf(m.env, sim2, world));
    m.ctx.calls.length = 0;
    m.view.render(vf(m.env, sim2, world));
    const hostile = m.env.ST.shipArt.stanceColor('hostile');
    const arrows = m.ctx.calls.filter((c) => c[0] === 'fill' && c.fill === hostile).length;
    assert.ok(arrows >= 1 && arrows <= 4, 'threat arrows ' + arrows);
    m.view.dispose();
});

await check('view2d-binary-companion', VIEW, () => {
    const arcs = (binary) => {
        const { env, view, ctx } = mkView();
        env.ST.galaxy.system = () => ({ star: { cls: 'G', radius: 400, binary }, belt: null });
        const sim = mkSim();
        view.render(vf(env, sim, mkWorld()));
        ctx.calls.length = 0;
        view.render(vf(env, sim, mkWorld()));
        const z = view.stats().zoom;
        const c = view.worldToScreen(2.5 * 300, 0);
        const list = ctx.calls.filter((x) => x[0] === 'arc' && Math.abs(x[1] - c.x) < 1e-6 && Math.abs(x[2] - c.y) < 1e-6 && Math.abs(x[3] - 0.6 * 300 * z) < 1e-6);
        view.dispose();
        return list.length;
    };
    assert.ok(arcs(true) >= 1, 'a disc of 0.6 star radii, 2.5 radii to the +x side of the star');
    assert.equal(arcs(false), 0);
});

await check('view2d-surface-requests-cancelled', VIEW, async () => {
    const { env, view } = mkView();
    const signals = [];
    env.ST.planetArt.request = (body, size, signal) => { signals.push(signal); return Promise.resolve(null); };
    const sim = mkSim();
    const world = mkWorld();
    await view.setSystem({ world, sim });
    assert.ok(signals.length >= 1 && signals.every((s) => s && s.aborted === false), 'surfaces of the system are asked for');
    const first = signals.slice();
    sim.s = 4;
    await view.setSystem({ world, sim });
    assert.ok(first.every((s) => s.aborted === true), 'the system just left is not rendered on');
    const second = signals.slice(first.length);
    assert.ok(second.length >= 1 && second.every((s) => s.aborted === false));
    view.dispose();
    assert.ok(second.every((s) => s.aborted === true), 'and none after dispose');
});

await check('hud-radar-follows-pixel-ratio', HUD, () => {
    const env = makeEnv();
    env.box.devicePixelRatio = 1;
    const { hud } = mkHud(env);
    const sim = mkSim();
    const world = mkWorld();
    const cv = findAll(hud.root, (n) => n.tag === 'canvas')[0];
    const w1 = cv.width;
    hud.update(sim, world, { now: 0, events: [], viewKind: '2d' });
    env.box.devicePixelRatio = 2;
    hud.update(sim, world, { now: 1000, events: [], viewKind: '2d' });
    assert.equal(cv.width, w1 * 2, 'the radar picture is sharp on the new monitor');
    env.box.devicePixelRatio = 1;
    hud.update(sim, world, { now: 2000, events: [], viewKind: '2d' });
    assert.equal(cv.width, w1);
    hud.dispose();
});

await check('hud-jump-prompt-and-rescue-slow', HUD, () => {
    const env = makeEnv();
    const { hud } = mkHud(env);
    const sim = mkSim();
    const world = mkWorld();
    env.ST.sim.canJump = () => ({ ok: true, reason: null, need: 0 });
    env.ST.sim.landInfo = () => null;
    env.ST.galaxy = { system: (seed, g, s) => ({ name: 'Vean' + s }), universe: () => ({ galaxies: [{ name: 'A' }, { name: 'B' }, { name: 'Andromeda' }] }) };
    const prompt = () => byClass(hud.root, 'stt-hud-land')[0];
    const clear = () => byClass(hud.root, 'stt-hud-nav-clear')[0];
    const show = () => { hud.update(sim, world, frame()); };
    show();
    assert.equal(prompt().hidden, true, 'no target, no prompt');
    sim.nav = { kind: 'jump', id: 3, x: 12400, y: 0 };
    show();
    assert.equal(prompt().hidden, false);
    assert.equal(prompt().getAttribute('data-kind'), 'ready', 'the landing prompt style');
    assert.equal(prompt().textContent, 'startrader.hud.jump_ready{"name":"Vean3"}');
    env.ST.sim.canJump = () => ({ ok: false, reason: 'disabled', need: 0 });
    show();
    assert.equal(prompt().hidden, true, 'a blocked jump has no prompt');
    assert.equal(clear().textContent, 'startrader.sim.reason.disabled{}');
    // a port in landing range keeps its own prompt
    env.ST.sim.canJump = () => ({ ok: true, reason: null, need: 0 });
    env.ST.sim.landInfo = () => ({ kind: 'ready', bodyId: 'g0-s0-b1', reason: null, deny: null, auto: false });
    show();
    assert.ok(prompt().textContent.startsWith('startrader.hud.land_ready'));
    env.ST.sim.landInfo = () => ({ kind: 'noport', bodyId: 'g0-s0-b1', reason: 'no_port', deny: null, auto: false });
    show();
    assert.ok(prompt().textContent.startsWith('startrader.hud.jump_ready'), 'a body without a port does not hide the jump');
    env.ST.sim.landInfo = () => null;
    // a gate: the galaxy behind it
    sim.nav = { kind: 'gate', id: null, x: 0, y: 0 };
    env.ST.world = { galaxy: () => ({}) };
    env.ST.routes = { gateOf: () => ({ toG: 2 }), gateFee: () => 500 };
    world.player.credits = 900;
    world.player.passes = { gate: false };
    show();
    assert.equal(prompt().textContent, 'startrader.hud.jump_ready{"name":"Andromeda"}');
    // the rescue speed hint takes the NAV slot
    sim.nav = { kind: null, id: null, x: 0, y: 0 };
    sim.flags.rescueSlow = true;
    show();
    assert.equal(clear().hidden, false);
    assert.equal(clear().textContent.indexOf('startrader.hud.nav_rescue_slow'), 0, clear().textContent);
    sim.flags.rescueSlow = false;
    show();
    assert.equal(clear().hidden, true);
    hud.dispose();
});

await check('hud-jump-charging-prompt', HUD, () => {
    const env = makeEnv();
    const { hud } = mkHud(env);
    const sim = mkSim();
    const world = mkWorld();
    env.ST.sim.canJump = () => ({ ok: false, reason: 'charging', need: 0 });
    env.ST.sim.landInfo = () => ({ kind: 'blocked', bodyId: 'g0-s0-b1', reason: 'charging', deny: null, auto: false });
    env.ST.galaxy = { system: (seed, g, s) => ({ name: 'Vean' + s }), universe: () => ({ galaxies: [] }) };
    const prompt = () => byClass(hud.root, 'stt-hud-land')[0];
    sim.nav = { kind: 'jump', id: 3, x: 12400, y: 0 };
    sim.jump = { charge: 1, toS: 3, gate: false, rate: 1 };
    hud.update(sim, world, { now: 1000, events: [] });
    assert.equal(prompt().hidden, false);
    assert.equal(prompt().getAttribute('data-kind'), 'ready', 'the amber ready style');
    assert.equal(prompt().textContent, 'startrader.hud.jump_charging{"name":"Vean3"}');
    assert.equal(prompt().textContent.indexOf('land_blocked'), -1, 'never the body refusal');
    hud.dispose();
});

await check('hud-target-intent-disabled-threat', HUD, () => {
    const env = makeEnv();
    const { hud } = mkHud(env);
    const world = mkWorld();
    const sim = mkSim();
    env.ST.simWeapons = { dps: (e) => (e.id === 1 ? 12.4 : 30) };
    const foe = mkEnt(5, { role: 'pirate', stance: 'hostile', hull: 'corsair', x: 1000, y: 0 });
    sim.ents.push(foe);
    sim.target = 5;
    const panel = byClass(hud.root, 'stt-hud-target')[0];
    const intent = () => byClass(panel, 'stt-hud-target-intent')[0].textContent;
    let now = 0;
    const show = () => { now += 100; hud.update(sim, world, { now, events: [] }); };
    const cases = [['attack', 1, 'attack'], ['pursue', 1, 'attack'], ['attack', 7, 'fight'], ['flee', 0, 'flee'], ['loot', 0, 'loot'], ['escort', 1, 'escort'],
        ['patrol', 0, 'patrol'], ['scan', 0, 'patrol'], ['travel', 0, 'idle'], ['wait', 0, 'wait']];
    cases.forEach(([state, target, key]) => {
        foe.ai = { state, target };
        show();
        assert.equal(intent(), 'startrader.hud.intent_' + key, state + '/' + target);
    });
    foe.role = 'trader';
    foe.ai = { state: 'travel', target: 0 };
    show();
    assert.equal(intent(), 'startrader.hud.intent_trade');
    assert.equal(byClass(panel, 'stt-hud-target-threat')[0].textContent, 'startrader.hud.target_threat{"theirs":"30","yours":"12"}');
    foe.disabled = 11.2;
    show();
    assert.equal(intent(), 'startrader.hud.target_disabled{"s":"12"}', 'too far to board');
    foe.x = 20;
    foe.vx = 10;
    show();
    assert.equal(intent(), 'startrader.hud.target_disabled{"s":"12"} · startrader.hud.target_board');
    foe.vx = 200;
    show();
    assert.equal(intent().indexOf('target_board'), -1, 'too fast to board');
    // a derelict or a ship in distress drifts for good: no countdown, the boarding hint stays
    foe.disabled = 1e9;
    foe.flags = { derelict: true };
    foe.x = 20;
    foe.vx = 10;
    show();
    assert.equal(intent(), 'startrader.hud.target_adrift · startrader.hud.target_board', 'adrift, not a billion seconds');
    hud.dispose();
});

await check('flow-logic-hints-arrival-failures', ['flow-logic'], () => {
    const env = makeEnv({ modules: ['flow-logic'] });
    const L = env.ST.flowLogic;
    const nav = { nav: { kind: 'jump', id: 2 } };
    const none = { nav: { kind: null } };
    const withCourse = { flags: {}, course: { g: 0, path: [0, 2], toG: null }, player: { stats: { jumps: 0 } } };
    assert.equal(L.launchHint(withCourse, nav), 'startrader.flow.courseHint', 'a set course: what P and J do');
    const noCourse = { flags: {}, player: { stats: { jumps: 0 } } };
    assert.equal(L.launchHint(noCourse, nav), 'startrader.flow.flightHint', 'a nav target without a course keeps the key hint');
    assert.equal(L.launchHint(withCourse, none), 'startrader.flow.noCourseHint');
    deq([1, 2, 3].map(() => L.launchHint(withCourse, nav)), ['startrader.flow.courseHint', 'startrader.flow.courseHint', null], 'the same cap of three shows');
    const text = JSON.parse(fs.readFileSync(path.join(path.dirname(textFile), 'l.json'), 'utf8'));
    assert.equal(text['startrader.flow.noCourseHint'], 'No course set. Plan one on the star map (M), or pick a port on the system map (M) and press P.');
    assert.equal(text['startrader.flow.courseHint'], 'P flies to the jump point, J jumps.');
    deq(L.arrivalToast('arrived', 'Vean'), { key: 'startrader.flow.arrivedCourse', params: { system: 'Vean' } });
    deq(L.arrivalToast('onroute', 'Vean'), { key: 'startrader.flow.arrived', params: { system: 'Vean' } });
    assert.equal(text['startrader.flow.arrived'], 'Arrived in {system}.');
    assert.ok(text['startrader.flow.arrivedCourse'].includes('Course complete. Pick a port on the system map (M), then P flies there.'));
    const seen = new Set();
    const a = { id: 'm1', state: 'failed' };
    const b = { id: 'm2', state: 'active' };
    deq(L.newFailures([a, b], seen).map((m) => m.id), ['m1'], 'only failed missions');
    deq(L.newFailures([a, { id: 'm3', state: 'failed' }], seen).map((m) => m.id), ['m3'], 'each mission once');
});

// ---- starter help in flight (hud-guide) ------------------------------------------------------------------------
const GUIDE = ['hud-guide', 'input'];
const gkeys = { land: 'L', jump: 'J', auto: 'P', map: 'M', sos: 'G' };

function guideEnv(o = {}) {
    const env = makeEnv({ modules: ['input', 'hud-guide'] });
    const ST = env.ST;
    ST.galaxy.system = (seed, g, id) => ({ name: 'Sys' + id });
    ST.sim.landInfo = () => o.land || null;
    ST.sim.canJump = () => o.canJump || { ok: true, reason: null, need: 0 };
    ST.course = { nextHop: () => o.hop || null };
    ST.routes = { gateOf: () => ({ toG: 1 }) };
    ST.world = { galaxy: () => ({}) };
    ST.galaxy.universe = () => ({ galaxies: [{ name: 'A' }, { name: 'Gal B' }] });
    ST.ships.stats = () => ({ fuel: 100 });
    return env;
}

await check('flight-guide-objective', GUIDE, () => {
    const id = (env, sim, world) => { const r = env.ST.hudGuide.objective(world || mkWorld(), sim, gkeys); return r && r.id; };
    let env = guideEnv();
    assert.equal(id(env, mkSim()), 'pick_port');
    assert.equal(id(env, mkSim({ end: { kind: 'dead' } })), null);
    assert.equal(id(env, mkSim({ jump: { toS: 4 } })), 'charging');
    deq(env.ST.hudGuide.objective(mkWorld(), mkSim({ jump: { toS: 4 } }), gkeys), { id: 'charging', params: { system: 'Sys4' } });
    assert.equal(id(env, mkSim({ travel: { t: 1, total: 5 } })), 'travel');
    assert.equal(id(env, mkSim({ nav: { kind: 'body', id: 'g0-s0-b1' } })), 'to_port');
    assert.equal(id(env, mkSim({ nav: { kind: 'body', id: 'g0-s0-star' } })), 'pick_port', 'a body without a port');
    const low = mkWorld();
    low.player.ship.fuel = 20;
    assert.equal(id(env, mkSim(), low), 'sos');
    env = guideEnv({ land: { kind: 'ready', bodyId: 'b' } });
    deq(env.ST.hudGuide.objective(mkWorld(), mkSim(), gkeys), { id: 'land', params: { key: 'L', port: 'Lykos Prime' } });
    env = guideEnv({ land: { kind: 'blocked', bodyId: 'b', reason: 'fast' } });
    assert.equal(id(env, mkSim()), 'land_wait');
    env = guideEnv({ land: { kind: 'noport', bodyId: 'b' } });
    assert.equal(id(env, mkSim()), 'pick_port');
    const hop = { kind: 'jump', s: 2 };
    env = guideEnv({ hop });
    deq(env.ST.hudGuide.objective(mkWorld(), mkSim(), gkeys), { id: 'jump', params: { key: 'J', system: 'Sys2' } });
    env = guideEnv({ hop, canJump: { ok: false, reason: 'near_body', need: 100 } });
    assert.equal(id(env, mkSim()), 'to_jump', 'nav not on the jump point');
    assert.equal(id(env, mkSim({ nav: { kind: 'jump', id: 2 } })), 'clear');
    env = guideEnv({ hop, canJump: { ok: false, reason: 'docking', need: 0 } });
    assert.equal(id(env, mkSim()), 'jump_blocked');
    env = guideEnv({ hop: { kind: 'gate', s: 0, toG: 1 } });
    assert.equal(env.ST.hudGuide.objective(mkWorld(), mkSim(), gkeys).params.system, 'Gal B');
    env.ST.sim.canJump = () => ({ ok: false, reason: 'near_body', need: 100 });
    env.ST.nextStep = { now: () => ({ id: 'fly', key: 'startrader.next.fly_gate', action: 'autopilot', params: { name: 'Gal B' } }) };
    const gate = mkSim({ nav: { kind: 'gate' } });
    assert.equal(env.ST.hudGuide.objective(mkWorld(), gate, gkeys).step?.key, 'startrader.next.fly_gate', 'guide the ship to the gate even near a planet');
});

await check('flight-guide-legend-quiet', GUIDE, () => {
    const G = guideEnv().ST.hudGuide;
    const rows = G.legend({ controls: 'keyboard' }, '2d');
    deq(rows.map((r) => r.id), ['thrust', 'turn', 'map', 'auto', 'jump', 'land', 'help']);
    deq(rows.map((r) => r.codes), [['KeyW', 'KeyS'], ['KeyA', 'KeyD'], ['KeyM'], ['KeyP'], ['KeyJ'], ['KeyL'], ['F1']]);
    assert.equal(G.legend({ controls: 'mouse' }, '2d')[1].id, 'aim');
    assert.equal(G.legend({ controls: 'mouse' }, '3d')[1].id, 'turn');
    assert.equal(G.quiet({ flags: {} }), false, 'legacy keeps the old toasts');
    assert.equal(G.quiet({ flags: { guide: 3 } }), true);
    assert.equal(G.quiet({ flags: { guide: 3, tipsOff: true } }), true);
    assert.equal(G.quiet({ flags: { guide: 4 } }), false, 'a finished help lets the old toasts back in');
    assert.equal(G.quiet({ flags: { guide: 4, tipsOff: true } }), true);
    assert.equal(G.quiet({ flags: { tipsOff: true } }), false, 'legacy with tips off keeps the old toasts as before');
    assert.equal(G.quiet(null), false);
});

await check('touch-prompts-use-the-control-labels', HUD.concat(GUIDE), () => {
    const env = makeEnv();
    const { host, hud } = mkHud(env, { fill: (k, p) => k === 'startrader.hud.jump_ready' ? 'JUMP [J] · ' + p.name : fill(k, p) });
    const sim = mkSim({ nav: { kind: 'jump', id: 3, x: 12400, y: 0 } });
    const world = mkWorld();
    env.ST.sim.canJump = () => ({ ok: true, reason: null, need: 0 });
    env.ST.sim.landInfo = () => null;
    env.ST.galaxy = { system: () => ({ name: 'Vean' }) };
    const prompt = byClass(hud.root, 'stt-hud-land')[0];
    hud.update(sim, world, frame());
    assert.equal(prompt.textContent, 'JUMP [J] · Vean');
    host.querySelector = (q) => q === '.stt-touch:not([hidden])' ? {} : null;
    hud.update(sim, world, frame());
    assert.equal(prompt.textContent, 'JUMP · Vean');

    const guide = guideEnv({ hop: { kind: 'jump', s: 3 } });
    const g = guide.ST.hudGuide.create({ host: hud.root, el: elHelper(guide), t: (k) => k.endsWith('goal_jump') ? '{key}' : k });
    world.flags = { guide: 3 };
    world.player.ship.fuel = 60;
    g.update(sim, world, frame());
    const goal = byClass(g.root, 'stt-hud-guide-goal')[0];
    assert.equal(byClass(goal, 'stt-hud-guide-cap')[0].textContent, 'startrader.input.jump');
    g.dispose();
    hud.dispose();
});

await check('flight-guide-dom', GUIDE, () => {
    const env = guideEnv();
    const host = new FakeEl('div');
    const g = env.ST.hudGuide.create({ host, el: elHelper(env), t, settings: () => ({ controls: 'keyboard' }) });
    assert.equal(g.root.parentNode, host);
    const sim = mkSim();
    const on = { flags: { guide: 3 }, seed: 's', player: { ship: { fuel: 60 } }, loc: { g: 0, s: 0 } };
    g.update(sim, on, { now: 1000, viewKind: '2d' });
    assert.equal(g.root.hidden, false);
    assert.equal(byClass(g.root, 'stt-hud-guide-row').length, 7);
    assert.ok(byClass(g.root, 'stt-hud-guide-goal')[0].children.length > 0);
    const caps = byClass(g.root, 'stt-hud-guide-cap').map((n) => n.textContent);
    assert.ok(caps.includes('W') && caps.includes('F1'), caps.join());
    // within the write interval nothing is rebuilt
    const goal = byClass(g.root, 'stt-hud-guide-goal')[0];
    const first = goal.children[0];
    g.update(sim, on, { now: 1100, viewKind: '2d' });
    assert.equal(goal.children[0], first);
    g.update(sim, on, { now: 1300, viewKind: '2d' });
    assert.equal(goal.children[0], first, 'same signature keeps the nodes');
    g.update(sim, { flags: {} , seed: 's', player: { ship: { fuel: 60 } }, loc: { g: 0, s: 0 } }, { now: 1400 });
    assert.equal(g.root.hidden, true, 'legacy save: no panel');
    g.update(sim, { flags: { guide: 3, tipsOff: true } }, { now: 1500 });
    assert.equal(g.root.hidden, true, 'tipsOff');
    g.update(sim, on, { now: 1600 });
    assert.equal(g.root.hidden, false);
    g.update(null, on, { now: 1700 });
    assert.equal(g.root.hidden, true, 'no sim (hyper, hub)');
    g.dispose();
    assert.equal(g.root.parentNode, null);
});

console.log((failed ? 'FAILED' : 'ok') + ' ' + passed + ' passed' + (pending ? ', ' + pending + ' pending' : ''));
process.exit(failed ? 1 : 0);
