### Task 4: Foundation: `kit`, `net`, the fake browser for tests, the Go guards for DOM modules

`kit` is the only module that touches browser globals (document, timers, animation frames, the clock, randomness, motion preference). `net` is the only module that reads from the network: same-origin, versioned paths built from validated parts, size caps, timeouts, and a result object instead of an exception. Every other DOM module goes through these two, which is what makes the app testable in Node.

`scripts/aura-saga-dom-kit.mjs` is the fake browser all later suites use: an element tree, a clock the test advances by hand, fake canvas, audio, storage and fetch. The Go guards then enforce the seams for all 51 files. Contract: sections 1.3, 12.1 (kits), 12.2 and 18.

**Files:**
- Modify: `ui/js/desktop/apps/aura-saga/kit.js` (replaces the stub)
- Modify: `ui/js/desktop/apps/aura-saga/net.js` (replaces the stub)
- Create: `scripts/aura-saga-dom-kit.mjs`
- Test: `scripts/test-aura-saga-dom.mjs`
- Test: `ui/desktop_aura_saga_test.go`

- [ ] **Step 1: Write the failing suite**

The suite replaces the stub of Task 1. Its checks are the complete test list of this task.

File: `scripts/aura-saga-dom-kit.mjs`

```js
// AuraSaga DOM test kit: a fake browser for the DOM modules of AuraSaga (Part C). Node only, no real time, no network.
//
// USE
//   import { loadApp, createEnv, pressKey, click } from './aura-saga-dom-kit.mjs';
//   const env = loadApp(['kit', 'net']);            // or loadApp(need, { language: 'de', storage: 'quota' })
//   const { SG } = env;                             // `const { SG, env } = loadApp(...)` works too (env.env === env)
//   loadApp(need, env2)  with env2 = createEnv(opts) loads into an environment you built earlier.
//   loadApp loads every module that exists (like loadCore) into a vm sandbox that holds the fake globals below.
//   `need` lists modules that must exist. Options (all optional): language 'en', seed 1, frameMs 1000/60, storage
//   'ok'|'quota'|'throw', storageLimit (chars), buildVersion, width 1280, height 800, dpr 1, active true,
//   audioState 'running'|'suspended', wallStart (ms), strings {desktopKey: text}.
//   The sandbox has the real Math, Date and Intl, except Math.random (seeded by `seed`) and Date (the fake clock).
//
// TIME (manual clock, starts at 0; performance.now() = env.now(); Date.now() = wallStart + now)
//   env.advance(ms)         run timers and animation frames in time order until now + ms
//   env.frame()             advance to the next vsync and run the animation-frame callbacks registered before it
//   env.frames(n)           n times env.frame()   (vsync every frameMs = 16.67 ms; a callback gets performance.now())
//   await env.settle()      let promises and zero-delay timers finish (use after fetch and image requests)
//   await env.elapse(ms)    env.advance(ms) then settle
//   env.now()               ms on the fake clock; env.pendingTimers(), env.pendingFrames(), env.frameRequests (total
//                           requestAnimationFrame calls, never reset); env.setRandom(fn) replaces Math.random
//
// DOM (document, elements, text nodes, fragments; no layout, no CSS cascade)
//   Elements: tagName, className, classList (add remove toggle contains replace item length), id, hidden, disabled,
//   tabIndex, type, value, placeholder, maxLength, dataset (data-sg-id <-> dataset.sgId), attributes helpers
//   (get/set/has/removeAttribute, getAttributeNames), style (setProperty/getPropertyValue/removeProperty for
//   '--sg-*', plus plain properties), textContent, children, childNodes, parentNode, first/last/next/previous,
//   appendChild append prepend insertBefore removeChild replaceChild replaceChildren remove contains cloneNode,
//   querySelector(All) matches closest getElementsByClassName (selectors: tag .cls #id [a] [a=v] [a^=v] [a$=v]
//   [a*=v], :first-child :last-child :not(x) :focus :disabled, descendant and > combinators, comma lists),
//   focus() blur() click(), getBoundingClientRect getClientRects clientWidth clientHeight scrollTop scrollHeight.
//   innerHTML, outerHTML and insertAdjacentHTML THROW (modules must not use them).
//   document: body, documentElement, createElement createTextNode createDocumentFragment getElementById querySelector(All)
//   getElementsByClassName activeElement hidden visibilityState hasFocus() addEventListener ...; events bubble
//   element -> ancestors -> document -> window. Listeners support {once, signal, capture}. Errors thrown in a listener
//   propagate to the dispatcher (they are not swallowed).
//   env.mount(cls?) -> div appended to body with size env.width x env.height.
//   env.setSize(el, w, h)   set the layout size (client*, getBoundingClientRect); a canvas without it uses its attributes.
//   env.resize(el, w, h)    setSize and call the ResizeObserver callbacks that observe el
//   env.hideWindow(el, bool)  display none on el (getClientRects() becomes empty, like a minimised window)
//   env.setHidden(bool)     document.hidden + visibilitychange;   env.setActive(bool) is what shell.isActive() returns
//   env.setMedia(query, bool)  e.g. env.setMedia('prefers-reduced-motion: reduce', true) fires 'change' on its lists
//   env.shell = { lang, t(key, params), esc(s), isActive() }  (t returns the key when env.strings has no entry)
//
// EVENTS AND QUERIES
//   env.fire(target, type, props)  dispatch a bubbling, cancelable event with props merged in; returns the event
//   click(el, props)               pointerdown, (focus), pointerup, click; nothing for a disabled element.
//                                  el.click() or env.fire(el, 'click') sends the bare click
//   pressKey(el, key, mods)        keydown (el, or the active element when el is null), then the default action when
//                                  not prevented (a character or Backspace in an input edits value and fires 'input';
//                                  Tab moves focus), then keyup. Returns the keydown event. mods: ctrlKey shiftKey ...
//   typeText(el, text)             pressKey for each character
//   env.find(root, cls)  env.findAll(root, cls)    by class name (one token, no selector)
//   env.byData(root, name, value)  env.allByData    by data-sg-<name> value, e.g. byData(root, 'id', 'bank')
//   env.text(el)  env.tree(el)                       text content, indented outline for debugging
//
// CANVAS  (canvas.getContext('2d') returns a recorder; other context types give null)
//   ctx.calls = [{ op, args, fillStyle, alpha }]; ctx.fills = [{ op, style, key, alpha, args }] for fill, fillRect, fillText.
//   ctx.count(op), ctx.ofOp(op), ctx.last(op), ctx.clearCalls(), ctx.distinctFillStyles() (keys of fill styles; a gradient
//   key lists its stops), ctx.distinctColors() (every plain colour and every gradient stop used in a fill), ctx.images
//   (arguments of drawImage), ctx.resets (canvas width/height assigned), ctx.stack depth via save/restore.
//   Gradients: { kind, args, stops: [[offset, colour]] }. measureText gives width = chars * 0.5 * font px.
//
// NETWORK
//   env.route(match, spec)   match: path string without query, RegExp (tested on the full url) or function(url, opts);
//                            spec: { status = 200, json, text, headers, delay (ms), hang, reject: 'message' } or a function
//                            (url, opts) returning a spec. An unrouted request answers 404. env.json(path, value, extra)
//                            is the short form. env.fetches = [{ url, path, opts }] records every call.
//   Images: env.images.set(path, { w, h, delay } | { error: true } | { hang: true }); env.images.default (null = error);
//   env.images.requests = [url]. An Image loads on the fake clock (env.advance / settle).
//
// STORAGE  localStorage in three modes: env.storage.mode = 'ok' | 'quota' (setItem throws QuotaExceededError) | 'throw'
//   (reading the global localStorage throws inside the sandbox, and so does every method). env.storage.data is a Map; .get(k) .set(k, v) bypass the mode.
//   env.storage.limit caps the total characters of values (quota error above it).
//
// AUDIO  new AudioContext() records everything in env.audio.contexts (env.audio.last()).
//   ctx: state, currentTime (fake clock), sampleRate, destination, nodes (all created), connections [{from, to}], calls
//   ['resume', 'suspend', 'close'], nodesOf(kind), reaches(a, b), liveSources(), isConnected(a, b).
//   node.kind (not node.type, which is the oscillator wave or the filter type): gain, dynamicscompressor, bufferSource,
//   oscillator, biquad, stereopanner, delay, waveshaper, constantsource, analyser, destination. node.connections = nodes and params it feeds. AudioParams keep events [{ type, value, time, ... }]
//   (value, setValueAtTime, linearRampToValueAtTime, exponentialRampToValueAtTime, setTargetAtTime, setValueCurveAtTime,
//   cancelScheduledValues); param.final() = the value the last event moves towards. Sources: started, stopped, ended,
//   startTime, stopTime; start twice or stop before start throws; ended fires at stop time or buffer end on the fake clock.
//   Buffers hold real Float32Arrays.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { ROOT_DIR, APP_DIR, MODULES } from './aura-saga-test-kit.mjs';

const SANDBOX_BOOT = `(function (g, hooks) {
    const FakeMath = Object.create(Math);
    Object.defineProperty(FakeMath, 'random', { value: function () { return hooks.random(); } });
    g.Math = FakeMath;
    const Native = Date;
    class FakeDate extends Native {
        constructor(...args) {
            if (args.length === 0) super(hooks.wall()); else super(...args);
        }
        static now() { return hooks.wall(); }
    }
    g.Date = FakeDate;
    g.window = g;
    g.self = g;
})`;

function domError(name, message) {
    const err = new Error(message || name);
    err.name = name;
    return err;
}

function kebab(prop) {
    return String(prop).replace(/[A-Z]/g, (c) => '-' + c.toLowerCase());
}

function camel(name) {
    return String(name).replace(/-([a-z])/g, (m, c) => c.toUpperCase());
}

function readText(file) {
    const text = fs.readFileSync(file, 'utf8');
    return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

// ---- selectors ------------------------------------------------------------------------------

const IDENT = /[A-Za-z0-9_-]/;

function parseSelectorList(src) {
    const s = String(src).trim();
    const list = [];
    let parts = [];
    let comb = null;
    let i = 0;
    const readIdent = () => {
        const start = i;
        while (i < s.length && IDENT.test(s[i])) i += 1;
        if (i === start) throw new Error('selector: identifier expected at ' + i + ' in ' + s);
        return s.slice(start, i);
    };
    const readCompound = () => {
        const comp = { tag: null, id: null, classes: [], attrs: [], pseudos: [] };
        let any = false;
        while (i < s.length) {
            const ch = s[i];
            if (ch === '*') { i += 1; any = true; }
            else if (ch === '#') { i += 1; comp.id = readIdent(); any = true; }
            else if (ch === '.') { i += 1; comp.classes.push(readIdent()); any = true; }
            else if (ch === '[') {
                const end = s.indexOf(']', i);
                if (end < 0) throw new Error('selector: unclosed [ in ' + s);
                const body = s.slice(i + 1, end);
                const m = /^\s*([A-Za-z0-9_-]+)\s*(?:([~^$*]?=)\s*(?:"([^"]*)"|'([^']*)'|([^\s\]]*)))?\s*$/.exec(body);
                if (!m) throw new Error('selector: bad attribute ' + body);
                comp.attrs.push({ name: m[1].toLowerCase(), op: m[2] || null, value: m[3] ?? m[4] ?? m[5] ?? '' });
                i = end + 1;
                any = true;
            } else if (ch === ':') {
                i += 1;
                const name = readIdent();
                if (s[i] === '(') {
                    let depth = 1;
                    let j = i + 1;
                    while (j < s.length && depth) {
                        if (s[j] === '(') depth += 1;
                        if (s[j] === ')') depth -= 1;
                        j += 1;
                    }
                    comp.pseudos.push({ name, arg: parseSelectorList(s.slice(i + 1, j - 1)) });
                    i = j;
                } else comp.pseudos.push({ name, arg: null });
                any = true;
            } else if (IDENT.test(ch) && !any) { comp.tag = readIdent().toLowerCase(); any = true; }
            else break;
        }
        if (!any) throw new Error('selector: unsupported syntax at ' + i + ' in ' + s);
        return comp;
    };
    while (i <= s.length) {
        while (s[i] === ' ') i += 1;
        if (i >= s.length) break;
        parts.push({ comb, comp: readCompound() });
        comb = null;
        let spaced = false;
        while (s[i] === ' ') { i += 1; spaced = true; }
        if (s[i] === '>') { comb = '>'; i += 1; }
        else if (s[i] === ',') { list.push(parts); parts = []; i += 1; comb = null; }
        else if (s[i] === '+' || s[i] === '~') throw new Error('selector: sibling combinators are not supported');
        else if (spaced && i < s.length) comb = ' ';
    }
    if (parts.length) list.push(parts);
    if (!list.length) throw new Error('selector: empty');
    return list;
}

function matchCompound(el, comp, env) {
    if (comp.tag && el.localName !== comp.tag) return false;
    if (comp.id !== null && el.id !== comp.id) return false;
    for (const c of comp.classes) if (!el.classList.contains(c)) return false;
    for (const a of comp.attrs) {
        if (!el.hasAttribute(a.name)) return false;
        const v = el.getAttribute(a.name);
        if (a.op === '=' && v !== a.value) return false;
        if (a.op === '^=' && !v.startsWith(a.value)) return false;
        if (a.op === '$=' && !v.endsWith(a.value)) return false;
        if (a.op === '*=' && !v.includes(a.value)) return false;
        if (a.op === '~=' && !v.split(/\s+/).includes(a.value)) return false;
    }
    for (const p of comp.pseudos) {
        if (p.name === 'first-child') { if (!el.parentNode || el.parentNode.children[0] !== el) return false; }
        else if (p.name === 'last-child') { if (!el.parentNode || el.parentNode.children.slice(-1)[0] !== el) return false; }
        else if (p.name === 'not') { if (matchesList(el, p.arg, env)) return false; }
        else if (p.name === 'focus') { if (env.document.activeElement !== el) return false; }
        else if (p.name === 'disabled') { if (!el.disabled) return false; }
        else throw new Error('selector: pseudo-class :' + p.name + ' is not supported');
    }
    return true;
}

function matchParts(el, parts, idx, env) {
    if (!matchCompound(el, parts[idx].comp, env)) return false;
    if (idx === 0) return true;
    const comb = parts[idx].comb;
    if (comb === '>') return !!el.parentElement && matchParts(el.parentElement, parts, idx - 1, env);
    for (let p = el.parentElement; p; p = p.parentElement) if (matchParts(p, parts, idx - 1, env)) return true;
    return false;
}

function matchesList(el, list, env) {
    return list.some((parts) => matchParts(el, parts, parts.length - 1, env));
}

// ---- environment -----------------------------------------------------------------------------

export function createEnv(opts = {}) {
    const env = { fake: true, errors: [] };
    env.options = opts;
    env.language = opts.language || 'en';
    env.width = opts.width || 1280;
    env.height = opts.height || 800;
    env.strings = Object.assign({}, opts.strings);
    const FRAME_MS = opts.frameMs || 1000 / 60;
    const WALL_START = opts.wallStart || 1800000000000;
    const EPS = 1e-9;

    // -- random --
    let seed = (opts.seed === undefined ? 1 : opts.seed) >>> 0;
    let rnd = () => {
        seed = (seed + 0x6d2b79f5) >>> 0;
        let t = seed;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    env.setRandom = (fn) => { rnd = fn; };

    // -- clock --
    let t = 0;
    let seq = 0;
    let ids = 0;
    const timers = new Map();
    let rafs = [];
    env.frameRequests = 0;
    env.now = () => t;
    env.wallNow = () => Math.floor(WALL_START + t);
    env.pendingTimers = () => timers.size;
    env.pendingFrames = () => rafs.length;
    const vsyncAfter = (time) => (Math.floor(time / FRAME_MS + EPS) + 1) * FRAME_MS;
    const setTimer = (fn, ms, every, args) => {
        if (typeof fn !== 'function') return 0;
        const delay = Number.isFinite(Number(ms)) && Number(ms) > 0 ? Number(ms) : 0;
        ids += 1;
        timers.set(ids, { id: ids, due: t + delay, every: every ? Math.max(1, delay) : 0, fn, args: args || [], seq: (seq += 1) });
        return ids;
    };
    const clearTimer = (id) => { timers.delete(id); };
    const nextTimer = () => {
        let best = null;
        for (const tm of timers.values()) if (!best || tm.due < best.due || (tm.due === best.due && tm.seq < best.seq)) best = tm;
        return best;
    };
    env.advance = (ms) => {
        const end = t + Math.max(0, Number(ms) || 0);
        for (let guard = 0; guard < 2000000; guard += 1) {
            const tm = nextTimer();
            const tmDue = tm && tm.due <= end + EPS ? tm.due : Infinity;
            let rafAt = Infinity;
            for (const r of rafs) if (r.at < rafAt) rafAt = r.at;
            if (rafAt > end + EPS) rafAt = Infinity;
            if (tmDue === Infinity && rafAt === Infinity) break;
            if (tmDue <= rafAt) {
                t = Math.max(t, tm.due);
                if (tm.every) { tm.due = t + tm.every; tm.seq = (seq += 1); } else timers.delete(tm.id);
                tm.fn(...tm.args);
            } else {
                t = Math.max(t, rafAt);
                const due = rafs.filter((r) => r.at <= rafAt + EPS);
                rafs = rafs.filter((r) => r.at > rafAt + EPS);
                for (const r of due) if (!r.cancelled) r.fn(t);
            }
        }
        t = Math.max(t, end);
    };
    env.frame = () => { env.advance(vsyncAfter(t) - t); };
    env.frames = (n) => { for (let i = 0; i < n; i += 1) env.frame(); };
    env.settle = async (rounds = 6) => {
        for (let i = 0; i < rounds; i += 1) {
            await new Promise((resolve) => setImmediate(resolve));
            env.advance(0);
        }
    };
    env.elapse = async (ms) => { env.advance(ms); await env.settle(); };
    const requestFrame = (fn) => {
        if (typeof fn !== 'function') return 0;
        ids += 1;
        env.frameRequests += 1;
        rafs.push({ id: ids, fn, at: vsyncAfter(t), cancelled: false });
        return ids;
    };
    const cancelFrame = (id) => {
        for (const r of rafs) if (r.id === id) r.cancelled = true;
        rafs = rafs.filter((r) => r.id !== id);
    };

    // -- events --
    class FakeEvent {
        constructor(type, init = {}) {
            this.type = String(type);
            this.bubbles = false;
            this.cancelable = false;
            this.defaultPrevented = false;
            this.target = null;
            this.currentTarget = null;
            this.timeStamp = t;
            Object.assign(this, init);
        }
        preventDefault() { if (this.cancelable) this.defaultPrevented = true; }
        stopPropagation() { this._stop = true; }
        stopImmediatePropagation() { this._stop = true; this._stopNow = true; }
    }
    const invoke = (node, ev, capturePhase) => {
        const list = node._listeners.get(ev.type);
        if (!list) return;
        for (const rec of list.slice()) {
            if (capturePhase !== null && rec.capture !== capturePhase) continue;
            if (!list.includes(rec)) continue;
            if (rec.once) list.splice(list.indexOf(rec), 1);
            ev.currentTarget = node;
            rec.fn.call(node, ev);
            if (ev._stopNow) return;
        }
    };
    class FakeTarget {
        constructor() { this._listeners = new Map(); }
        addEventListener(type, fn, options) {
            if (typeof fn !== 'function') return;
            const capture = typeof options === 'boolean' ? options : !!(options && options.capture);
            const signal = options && options.signal;
            if (signal && signal.aborted) return;
            if (!this._listeners.has(type)) this._listeners.set(type, []);
            const list = this._listeners.get(type);
            if (list.some((r) => r.fn === fn && r.capture === capture)) return;
            list.push({ fn, capture, once: !!(options && options.once) });
            if (signal) signal.addEventListener('abort', () => this.removeEventListener(type, fn, capture));
        }
        removeEventListener(type, fn, options) {
            const capture = typeof options === 'boolean' ? options : !!(options && options.capture);
            const list = this._listeners.get(type);
            if (!list) return;
            const at = list.findIndex((r) => r.fn === fn && r.capture === capture);
            if (at >= 0) list.splice(at, 1);
        }
        dispatchEvent(ev) {
            ev.target = this;
            const route = [];
            for (let n = this; n; n = n._parentTarget()) route.push(n);
            for (let i = route.length - 1; i >= 1 && !ev._stop; i -= 1) invoke(route[i], ev, true);
            if (!ev._stop) invoke(route[0], ev, null);
            if (ev.bubbles) for (let i = 1; i < route.length && !ev._stop; i += 1) invoke(route[i], ev, false);
            ev.currentTarget = null;
            return !ev.defaultPrevented;
        }
        _parentTarget() { return null; }
        listenerCount(type) { return (this._listeners.get(type) || []).length; }
    }
    const windowTarget = new FakeTarget();
    env.window = windowTarget;

    // -- DOM nodes --
    class FakeNode extends FakeTarget {
        constructor(nodeType) {
            super();
            this.nodeType = nodeType;
            this.parentNode = null;
        }
        get ownerDocument() { return env.document; }
        get parentElement() { const p = this.parentNode; return p && p.nodeType === 1 ? p : null; }
        get isConnected() { let n = this; while (n.parentNode) n = n.parentNode; return n === env.document; }
        get nextSibling() { const p = this.parentNode; return p ? p.childNodes[p.childNodes.indexOf(this) + 1] || null : null; }
        get previousSibling() { const p = this.parentNode; return p ? p.childNodes[p.childNodes.indexOf(this) - 1] || null : null; }
        get nextElementSibling() { let n = this.nextSibling; while (n && n.nodeType !== 1) n = n.nextSibling; return n; }
        get previousElementSibling() { let n = this.previousSibling; while (n && n.nodeType !== 1) n = n.previousSibling; return n; }
        _parentTarget() { return this.parentNode; }
        remove() { if (this.parentNode) this.parentNode.removeChild(this); }
        contains(node) { for (let n = node; n; n = n.parentNode) if (n === this) return true; return false; }
    }
    class FakeText extends FakeNode {
        constructor(data) { super(3); this.data = String(data); }
        get textContent() { return this.data; }
        set textContent(v) { this.data = String(v); }
        get nodeValue() { return this.data; }
        get nodeName() { return '#text'; }
        cloneNode() { return new FakeText(this.data); }
    }
    const toNode = (x) => (x && typeof x === 'object' && x.nodeType ? x : new FakeText(x));
    class FakeContainer extends FakeNode {
        constructor(nodeType) { super(nodeType); this.childNodes = []; }
        get children() { return this.childNodes.filter((n) => n.nodeType === 1); }
        get childElementCount() { return this.children.length; }
        get firstChild() { return this.childNodes[0] || null; }
        get lastChild() { return this.childNodes[this.childNodes.length - 1] || null; }
        get firstElementChild() { return this.children[0] || null; }
        get lastElementChild() { const c = this.children; return c[c.length - 1] || null; }
        _insert(node, ref) {
            if (node.nodeType === 11) {
                for (const child of node.childNodes.slice()) this._insert(child, ref);
                return node;
            }
            if (node === this || (node.contains && node.contains(this))) throw domError('HierarchyRequestError');
            if (node.parentNode) node.parentNode.removeChild(node);
            const at = ref ? this.childNodes.indexOf(ref) : -1;
            if (ref && at < 0) throw domError('NotFoundError');
            if (at < 0) this.childNodes.push(node); else this.childNodes.splice(at, 0, node);
            node.parentNode = this;
            return node;
        }
        appendChild(node) { return this._insert(toNode(node), null); }
        insertBefore(node, ref) { return this._insert(toNode(node), ref || null); }
        removeChild(node) {
            const at = this.childNodes.indexOf(node);
            if (at < 0) throw domError('NotFoundError');
            this.childNodes.splice(at, 1);
            node.parentNode = null;
            const doc = env.document;
            if (doc && doc._active && node.contains(doc._active)) doc._active = null;
            return node;
        }
        replaceChild(node, old) { this.insertBefore(node, old); return this.removeChild(old); }
        append(...nodes) { for (const n of nodes) this._insert(toNode(n), null); }
        prepend(...nodes) { const first = this.firstChild; for (const n of nodes) this._insert(toNode(n), first); }
        replaceChildren(...nodes) { for (const c of this.childNodes.slice()) this.removeChild(c); this.append(...nodes); }
        get textContent() { return this.childNodes.map((n) => n.textContent).join(''); }
        set textContent(v) {
            for (const c of this.childNodes.slice()) this.removeChild(c);
            const s = v === null || v === undefined ? '' : String(v);
            if (s !== '') this._insert(new FakeText(s), null);
        }
        * _elements() {
            for (const c of this.childNodes) {
                if (c.nodeType !== 1) continue;
                yield c;
                yield* c._elements();
            }
        }
        querySelectorAll(sel) {
            const list = parseSelectorList(sel);
            return [...this._elements()].filter((el) => matchesList(el, list, env));
        }
        querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
        getElementsByClassName(cls) { return [...this._elements()].filter((el) => el.classList.contains(cls)); }
        getElementsByTagName(tag) { const n = String(tag).toLowerCase(); return [...this._elements()].filter((el) => n === '*' || el.localName === n); }
    }
    class FakeFragment extends FakeContainer {
        constructor() { super(11); }
        get nodeName() { return '#document-fragment'; }
    }

    class FakeStyle {
        constructor() { Object.defineProperty(this, '_vars', { value: new Map() }); }
        setProperty(name, value) {
            const v = value === null || value === undefined ? '' : String(value);
            if (String(name).startsWith('--')) {
                if (v === '') this._vars.delete(name); else this._vars.set(name, v);
            } else this[camel(name)] = v;
        }
        getPropertyValue(name) {
            if (String(name).startsWith('--')) return this._vars.get(name) || '';
            const v = this[camel(name)];
            return v === undefined ? '' : String(v);
        }
        removeProperty(name) { const old = this.getPropertyValue(name); this.setProperty(name, ''); if (!String(name).startsWith('--')) delete this[camel(name)]; return old; }
        get cssText() {
            const out = [];
            for (const [k, v] of this._vars) out.push(k + ': ' + v + ';');
            for (const k of Object.keys(this)) if (this[k] !== '') out.push(kebab(k) + ': ' + this[k] + ';');
            return out.join(' ');
        }
        set cssText(v) { this._vars.clear(); for (const k of Object.keys(this)) delete this[k]; void v; }
    }

    const BOOL_ATTRS = ['hidden', 'disabled', 'checked', 'readonly'];
    const FOCUS_TAGS = new Set(['button', 'input', 'textarea', 'select']);
    class FakeElement extends FakeContainer {
        constructor(tag) {
            super(1);
            this.localName = String(tag).toLowerCase();
            this._attrs = new Map();
            this.style = new FakeStyle();
            this._w = null;
            this._h = null;
            this.value = '';
            this.scrollTop = 0;
            this.scrollLeft = 0;
            this.selectionStart = 0;
            this.selectionEnd = 0;
        }
        get tagName() { return this.localName.toUpperCase(); }
        get nodeName() { return this.tagName; }
        get className() { return this._attrs.get('class') || ''; }
        set className(v) { this._attrs.set('class', String(v)); }
        get classList() {
            if (this._cl) return this._cl;
            const el = this;
            const tokens = () => (el._attrs.get('class') || '').split(/\s+/).filter(Boolean);
            const write = (a) => el._attrs.set('class', a.join(' '));
            const check = (x) => {
                if (x === '') throw domError('SyntaxError', 'empty class token');
                if (/\s/.test(x)) throw domError('InvalidCharacterError', 'class token with whitespace');
                return String(x);
            };
            this._cl = {
                add(...ts) { const a = tokens(); for (const x of ts.map(check)) if (!a.includes(x)) a.push(x); write(a); },
                remove(...ts) { const rm = ts.map(check); write(tokens().filter((x) => !rm.includes(x))); },
                toggle(x, force) {
                    const tok = check(x);
                    const has = tokens().includes(tok);
                    const want = force === undefined ? !has : !!force;
                    if (want && !has) write(tokens().concat(tok));
                    if (!want && has) write(tokens().filter((y) => y !== tok));
                    return want;
                },
                contains(x) { return tokens().includes(String(x)); },
                replace(a, b) { const list = tokens(); const at = list.indexOf(a); if (at < 0) return false; list[at] = b; write(list.filter((x, i) => list.indexOf(x) === i)); return true; },
                item(i) { return tokens()[i] || null; },
                get length() { return tokens().length; },
                get value() { return tokens().join(' '); },
                toString() { return tokens().join(' '); },
                forEach(fn) { tokens().forEach(fn); },
                [Symbol.iterator]() { return tokens()[Symbol.iterator](); }
            };
            return this._cl;
        }
        get dataset() {
            if (this._ds) return this._ds;
            const el = this;
            this._ds = new Proxy({}, {
                get: (o, k) => (typeof k === 'string' && el.hasAttribute('data-' + kebab(k)) ? el.getAttribute('data-' + kebab(k)) : undefined),
                set: (o, k, v) => { el.setAttribute('data-' + kebab(k), v); return true; },
                deleteProperty: (o, k) => { el.removeAttribute('data-' + kebab(k)); return true; },
                has: (o, k) => typeof k === 'string' && el.hasAttribute('data-' + kebab(k)),
                ownKeys: () => el.getAttributeNames().filter((n) => n.startsWith('data-')).map((n) => camel(n.slice(5))),
                getOwnPropertyDescriptor: (o, k) => (typeof k === 'string' && el.hasAttribute('data-' + kebab(k))
                    ? { value: el.getAttribute('data-' + kebab(k)), enumerable: true, configurable: true, writable: true } : undefined)
            });
            return this._ds;
        }
        getAttribute(name) { const v = this._attrs.get(String(name).toLowerCase()); return v === undefined ? null : v; }
        setAttribute(name, value) {
            const n = String(name).toLowerCase();
            if (!/^[a-z_:][a-z0-9_:.-]*$/.test(n)) throw domError('InvalidCharacterError', 'bad attribute name ' + name);
            this._attrs.set(n, String(value));
        }
        hasAttribute(name) { return this._attrs.has(String(name).toLowerCase()); }
        removeAttribute(name) { this._attrs.delete(String(name).toLowerCase()); }
        toggleAttribute(name, force) {
            const has = this.hasAttribute(name);
            const want = force === undefined ? !has : !!force;
            if (want && !has) this.setAttribute(name, '');
            if (!want && has) this.removeAttribute(name);
            return want;
        }
        getAttributeNames() { return [...this._attrs.keys()]; }
        get attributes() { return [...this._attrs].map(([name, value]) => ({ name, value })); }
        get tabIndex() { const v = this.getAttribute('tabindex'); return v !== null && v !== '' ? Number(v) : (FOCUS_TAGS.has(this.localName) ? 0 : -1); }
        set tabIndex(v) { this.setAttribute('tabindex', v); }
        get type() { const v = this.getAttribute('type'); return v === null ? (this.localName === 'button' ? 'submit' : (this.localName === 'input' ? 'text' : '')) : v; }
        set type(v) { this.setAttribute('type', v); }
        get maxLength() { const v = this.getAttribute('maxlength'); return v === null ? -1 : Number(v); }
        set maxLength(v) { this.setAttribute('maxlength', v); }
        get innerHTML() { throw domError('Error', 'innerHTML is not allowed in AuraSaga modules'); }
        set innerHTML(v) { throw domError('Error', 'innerHTML is not allowed in AuraSaga modules'); }
        get outerHTML() { throw domError('Error', 'outerHTML is not allowed in AuraSaga modules'); }
        set outerHTML(v) { throw domError('Error', 'outerHTML is not allowed in AuraSaga modules'); }
        insertAdjacentHTML() { throw domError('Error', 'insertAdjacentHTML is not allowed in AuraSaga modules'); }
        get innerText() { return this.textContent; }
        set innerText(v) { this.textContent = v; }
        matches(sel) { return matchesList(this, parseSelectorList(sel), env); }
        closest(sel) {
            const list = parseSelectorList(sel);
            for (let n = this; n && n.nodeType === 1; n = n.parentNode) if (matchesList(n, list, env)) return n;
            return null;
        }
        cloneNode(deep) {
            const c = env.document.createElement(this.localName);
            for (const [k, v] of this._attrs) c._attrs.set(k, v);
            c.value = this.value;
            if (deep) for (const n of this.childNodes) c.appendChild(n.cloneNode(true));
            return c;
        }
        get _focusable() {
            if (this.hasAttribute('disabled') || !this.isConnected) return false;
            return FOCUS_TAGS.has(this.localName) || this.hasAttribute('tabindex');
        }
        focus() {
            const doc = env.document;
            if (!this._focusable || doc.activeElement === this) return;
            const prev = doc._active;
            if (prev) {
                doc._active = null;
                prev.dispatchEvent(new FakeEvent('blur', { relatedTarget: this }));
                prev.dispatchEvent(new FakeEvent('focusout', { bubbles: true, relatedTarget: this }));
            }
            doc._active = this;
            this.dispatchEvent(new FakeEvent('focus', { relatedTarget: prev }));
            this.dispatchEvent(new FakeEvent('focusin', { bubbles: true, relatedTarget: prev }));
        }
        blur() {
            const doc = env.document;
            if (doc._active !== this) return;
            doc._active = null;
            this.dispatchEvent(new FakeEvent('blur'));
            this.dispatchEvent(new FakeEvent('focusout', { bubbles: true }));
        }
        click() {
            if (this.hasAttribute('disabled')) return;
            this.dispatchEvent(new FakeEvent('click', { bubbles: true, cancelable: true, button: 0, clientX: 0, clientY: 0 }));
        }
        select() { this.selectionStart = 0; this.selectionEnd = String(this.value).length; }
        setSelectionRange(a, b) { this.selectionStart = a; this.selectionEnd = b; }
        setPointerCapture() {}
        releasePointerCapture() {}
        scrollIntoView() {}
        scrollTo(a, b) { this.scrollTop = typeof a === 'object' ? (a.top || 0) : (b || 0); }
        get clientWidth() { return this._w === null ? 0 : this._w; }
        get clientHeight() { return this._h === null ? 0 : this._h; }
        get offsetWidth() { return this.clientWidth; }
        get offsetHeight() { return this.clientHeight; }
        get scrollHeight() { return this._scrollH === undefined ? this.clientHeight : this._scrollH; }
        set scrollHeight(v) { this._scrollH = v; }
        getBoundingClientRect() {
            const w = this.clientWidth;
            const h = this.clientHeight;
            return { x: 0, y: 0, left: 0, top: 0, right: w, bottom: h, width: w, height: h };
        }
        _rendered() {
            if (!this.isConnected) return false;
            for (let n = this; n && n.nodeType === 1; n = n.parentNode) {
                if (n.hasAttribute('hidden') || n.style.display === 'none') return false;
            }
            return true;
        }
        getClientRects() { return this._rendered() ? [this.getBoundingClientRect()] : []; }
    }
    for (const name of ['id', 'title', 'lang', 'dir', 'placeholder', 'role', 'name', 'autocomplete']) {
        Object.defineProperty(FakeElement.prototype, name, {
            get() { const v = this.getAttribute(name); return v === null ? '' : v; },
            set(v) { this.setAttribute(name, v); }
        });
    }
    for (const name of BOOL_ATTRS) {
        Object.defineProperty(FakeElement.prototype, name, {
            get() { return this.hasAttribute(name); },
            set(v) { this.toggleAttribute(name, !!v); }
        });
    }

    // -- canvas --
    const colorKey = (style) => {
        if (style && typeof style === 'object' && style.kind) return style.kind + '(' + style.stops.map((s) => s[0] + ' ' + s[1]).join(',') + ')';
        return String(style);
    };
    class FakeGradient {
        constructor(kind, args) { this.kind = kind; this.args = args; this.stops = []; }
        addColorStop(offset, color) { this.stops.push([offset, String(color)]); }
    }
    const STATE_KEYS = ['fillStyle', 'strokeStyle', 'globalAlpha', 'font', 'textAlign', 'textBaseline', 'lineWidth', 'lineCap',
        'lineJoin', 'globalCompositeOperation', 'filter', 'shadowBlur', 'shadowColor', 'shadowOffsetX', 'shadowOffsetY',
        'imageSmoothingEnabled', 'letterSpacing'];
    const VOID_OPS = ['translate', 'rotate', 'scale', 'transform', 'setTransform', 'resetTransform', 'beginPath', 'closePath',
        'moveTo', 'lineTo', 'bezierCurveTo', 'quadraticCurveTo', 'arc', 'arcTo', 'ellipse', 'rect', 'roundRect', 'stroke', 'clip',
        'strokeRect', 'clearRect', 'strokeText', 'putImageData', 'setLineDash'];
    const MAX_CALLS = 50000;
    class Fake2D {
        constructor(canvas) {
            this.canvas = canvas;
            this.calls = [];
            this.fills = [];
            this.images = [];
            this.resets = 0;
            this.dropped = 0;
            this.stack = [];
            this._reset();
        }
        _reset() {
            Object.assign(this, { fillStyle: '#000000', strokeStyle: '#000000', globalAlpha: 1, font: '10px sans-serif', textAlign: 'start',
                textBaseline: 'alphabetic', lineWidth: 1, lineCap: 'butt', lineJoin: 'miter', globalCompositeOperation: 'source-over',
                filter: 'none', shadowBlur: 0, shadowColor: 'rgba(0, 0, 0, 0)', shadowOffsetX: 0, shadowOffsetY: 0,
                imageSmoothingEnabled: true, letterSpacing: '0px' });
            this.stack = [];
        }
        _rec(op, args) {
            if (this.calls.length >= MAX_CALLS) { this.dropped += 1; return; }
            this.calls.push({ op, args, fillStyle: this.fillStyle, alpha: this.globalAlpha });
        }
        _fill(op, args) {
            this._rec(op, args);
            if (this.fills.length < MAX_CALLS) this.fills.push({ op, style: this.fillStyle, key: colorKey(this.fillStyle), alpha: this.globalAlpha, args });
        }
        fill(...a) { this._fill('fill', a); }
        fillRect(...a) { this._fill('fillRect', a); }
        fillText(...a) { this._fill('fillText', a); }
        save() { this._rec('save', []); this.stack.push(Object.fromEntries(STATE_KEYS.map((k) => [k, this[k]]))); }
        restore() { this._rec('restore', []); const s = this.stack.pop(); if (s) Object.assign(this, s); }
        drawImage(...a) { this._rec('drawImage', a); this.images.push(a); }
        createLinearGradient(...a) { return new FakeGradient('linear', a); }
        createRadialGradient(...a) { return new FakeGradient('radial', a); }
        createConicGradient(...a) { return new FakeGradient('conic', a); }
        createPattern(img, rep) { return { pattern: true, image: img, repeat: rep }; }
        measureText(text) {
            const m = /(\d+(?:\.\d+)?)px/.exec(this.font);
            return { width: String(text).length * 0.5 * (m ? Number(m[1]) : 10) };
        }
        getImageData(x, y, w, h) { return { width: w, height: h, data: new Uint8ClampedArray(Math.max(0, w * h * 4)) }; }
        createImageData(w, h) { return { width: w, height: h, data: new Uint8ClampedArray(Math.max(0, w * h * 4)) }; }
        getLineDash() { return []; }
        isPointInPath() { return false; }
        count(op) { return this.calls.filter((c) => c.op === op).length; }
        ofOp(op) { return this.calls.filter((c) => c.op === op); }
        last(op) { const l = op ? this.ofOp(op) : this.calls; return l[l.length - 1] || null; }
        clearCalls() { this.calls = []; this.fills = []; this.images = []; this.dropped = 0; }
        distinctFillStyles() { return [...new Set(this.fills.map((f) => f.key))]; }
        distinctColors() {
            const out = new Set();
            for (const f of this.fills) {
                if (f.style && typeof f.style === 'object' && f.style.stops) f.style.stops.forEach((s) => out.add(s[1]));
                else out.add(String(f.style));
            }
            return [...out];
        }
    }
    for (const op of VOID_OPS) {
        Fake2D.prototype[op] = function (...a) { this._rec(op, a); };
    }
    class FakeCanvas extends FakeElement {
        constructor() { super('canvas'); this._cw = 300; this._ch = 150; this._ctx = null; }
        get width() { return this._cw; }
        set width(v) { this._cw = Math.max(0, Math.floor(Number(v)) || 0); this._resized(); }
        get height() { return this._ch; }
        set height(v) { this._ch = Math.max(0, Math.floor(Number(v)) || 0); this._resized(); }
        _resized() { if (this._ctx) { this._ctx._reset(); this._ctx.resets += 1; } }
        get clientWidth() { return this._w === null ? this._cw : this._w; }
        get clientHeight() { return this._h === null ? this._ch : this._h; }
        setAttribute(name, value) {
            super.setAttribute(name, value);
            const n = String(name).toLowerCase();
            if (n === 'width') this.width = value;
            if (n === 'height') this.height = value;
        }
        getContext(type) {
            if (type !== '2d') return null;
            if (!this._ctx) this._ctx = new Fake2D(this);
            return this._ctx;
        }
        toDataURL() { return 'data:image/png;base64,'; }
    }

    // -- document --
    class FakeDocument extends FakeContainer {
        constructor() {
            super(9);
            this._active = null;
            this._hidden = !!opts.hidden;
        }
        _parentTarget() { return windowTarget; }
        get nodeName() { return '#document'; }
        get textContent() { return null; }
        set textContent(v) { void v; }
        createElement(tag) {
            const name = String(tag).toLowerCase();
            if (!/^[a-z][a-z0-9-]*$/.test(name)) throw domError('InvalidCharacterError', 'bad tag ' + tag);
            return name === 'canvas' ? new FakeCanvas() : new FakeElement(name);
        }
        createTextNode(text) { return new FakeText(text); }
        createDocumentFragment() { return new FakeFragment(); }
        getElementById(id) { return [...this._elements()].find((el) => el.id === id) || null; }
        get activeElement() { return this._active || this.body; }
        get hidden() { return this._hidden; }
        get visibilityState() { return this._hidden ? 'hidden' : 'visible'; }
        hasFocus() { return !this._hidden; }
        get defaultView() { return windowTarget; }
        get readyState() { return 'complete'; }
    }
    const doc = new FakeDocument();
    doc._env = env;
    env.document = doc;
    const html = doc.createElement('html');
    doc.appendChild(html);
    doc.documentElement = html;
    doc.head = doc.createElement('head');
    doc.body = doc.createElement('body');
    html.append(doc.head, doc.body);
    env.setSize = (el, w, h) => { el._w = w; el._h = h; };
    env.mount = (cls) => {
        const host = doc.createElement('div');
        if (cls) host.className = cls;
        doc.body.appendChild(host);
        env.setSize(host, env.width, env.height);
        return host;
    };
    env.setHidden = (b) => { doc._hidden = !!b; doc.dispatchEvent(new FakeEvent('visibilitychange', { bubbles: true })); };
    env.hideWindow = (el, b) => { el.style.display = b === false ? '' : 'none'; };
    let active = opts.active !== false;
    env.setActive = (b) => { active = !!b; };

    // -- events API --
    const KEY_CODES = { Enter: 'Enter', Escape: 'Escape', Tab: 'Tab', Backspace: 'Backspace', ' ': 'Space' };
    env.fire = (target, type, props) => {
        const ev = new FakeEvent(type, Object.assign({ bubbles: true, cancelable: true }, props));
        target.dispatchEvent(ev);
        return ev;
    };
    const pointerProps = (props) => Object.assign({ button: 0, buttons: 1, clientX: 0, clientY: 0, pointerId: 1, pointerType: 'mouse',
        ctrlKey: false, shiftKey: false, altKey: false, metaKey: false }, props);
    const click = (el, props) => {
        if (!el || el.hasAttribute('disabled')) return null;
        env.fire(el, 'pointerdown', pointerProps(props));
        if (el._focusable) el.focus();
        else for (let n = el.parentElement; n; n = n.parentElement) if (n._focusable) { n.focus(); break; }
        env.fire(el, 'pointerup', pointerProps(props));
        return env.fire(el, 'click', pointerProps(props));
    };
    const focusables = () => [...doc._elements()].filter((el) => el._focusable && el.tabIndex >= 0);
    const pressKey = (el, key, mods) => {
        const target = el || doc.activeElement;
        const base = Object.assign({ key, code: KEY_CODES[key] || (key.length === 1 ? 'Key' + key.toUpperCase() : key),
            ctrlKey: false, shiftKey: false, altKey: false, metaKey: false, repeat: false }, mods);
        const down = env.fire(target, 'keydown', base);
        if (!down.defaultPrevented) {
            if (target.localName === 'input' && !base.ctrlKey && !base.metaKey) {
                const max = target.maxLength;
                if (key.length === 1 && (max < 0 || String(target.value).length < max)) {
                    target.value = String(target.value) + key;
                    env.fire(target, 'input', { cancelable: false, inputType: 'insertText', data: key });
                } else if (key === 'Backspace' && String(target.value).length) {
                    target.value = String(target.value).slice(0, -1);
                    env.fire(target, 'input', { cancelable: false, inputType: 'deleteContentBackward', data: null });
                }
            }
            if (key === 'Tab') {
                const list = focusables();
                if (list.length) {
                    const at = list.indexOf(doc.activeElement);
                    const step = base.shiftKey ? -1 : 1;
                    list[(at + step + list.length) % list.length].focus();
                }
            }
        }
        env.fire(target, 'keyup', base);
        return down;
    };
    const typeText = (el, text) => { for (const ch of Array.from(String(text))) pressKey(el, ch); };
    env.click = click;
    env.pressKey = pressKey;
    env.typeText = typeText;
    env.find = (rootEl, cls) => rootEl.getElementsByClassName(cls)[0] || null;
    env.findAll = (rootEl, cls) => rootEl.getElementsByClassName(cls);
    env.byData = (rootEl, name, value) => [...rootEl._elements()].find((el) => el.getAttribute('data-sg-' + name) === String(value)) || null;
    env.allByData = (rootEl, name, value) => [...rootEl._elements()].filter((el) => el.getAttribute('data-sg-' + name) === String(value));
    env.text = (el) => (el ? el.textContent : '');
    env.tree = (el, depth = 0) => {
        if (el.nodeType === 3) return '  '.repeat(depth) + JSON.stringify(el.data) + '\n';
        const attrs = [...el._attrs].map(([k, v]) => k + '=' + JSON.stringify(v)).join(' ');
        let out = '  '.repeat(depth) + '<' + el.localName + (attrs ? ' ' + attrs : '') + '>\n';
        for (const c of el.childNodes) out += env.tree(c, depth + 1);
        return out;
    };

    // -- media, observers, shell --
    const normQuery = (q) => String(q).toLowerCase().replace(/[()\s]/g, '');
    const media = new Map([['prefers-reduced-motion:reduce', false]]);
    const mediaLists = [];
    class FakeMediaList extends FakeTarget {
        constructor(query) { super(); this.media = String(query); this._key = normQuery(query); }
        get matches() {
            if (media.has(this._key)) return media.get(this._key);
            const m = /^(min|max)-(width|height):(\d+)px$/.exec(this._key);
            if (!m) return false;
            const size = m[2] === 'width' ? env.width : env.height;
            return m[1] === 'min' ? size >= Number(m[3]) : size <= Number(m[3]);
        }
        addListener(fn) { this.addEventListener('change', fn); }
        removeListener(fn) { this.removeEventListener('change', fn); }
    }
    env.setMedia = (query, on) => {
        const key = normQuery(query);
        media.set(key, !!on);
        for (const ml of mediaLists.filter((m) => m._key === key)) ml.dispatchEvent(new FakeEvent('change', { matches: !!on, media: ml.media }));
    };
    const observers = [];
    class FakeResizeObserver {
        constructor(cb) { this._cb = cb; this._targets = new Map(); observers.push(this); }
        observe(el) {
            if (this._targets.has(el)) return;
            this._targets.set(el, { w: 0, h: 0 });
            setTimer(() => this._notify(el), 0, false);
        }
        unobserve(el) { this._targets.delete(el); }
        disconnect() { this._targets.clear(); }
        _notify(el) {
            const last = this._targets.get(el);
            if (!last) return;
            const w = el.clientWidth;
            const h = el.clientHeight;
            if (last.w === w && last.h === h) return;
            last.w = w;
            last.h = h;
            const rect = { x: 0, y: 0, left: 0, top: 0, right: w, bottom: h, width: w, height: h };
            this._cb([{ target: el, contentRect: rect, contentBoxSize: [{ inlineSize: w, blockSize: h }] }], this);
        }
    }
    env.resize = (el, w, h) => {
        env.setSize(el, w, h);
        for (const ro of observers) ro._notify(el);
    };
    env.shell = {
        lang: env.language,
        t: (key, params) => {
            let s = Object.prototype.hasOwnProperty.call(env.strings, key) ? env.strings[key] : key;
            if (params) for (const k of Object.keys(params)) s = s.split('{' + k + '}').join(String(params[k]));
            return s;
        },
        esc: (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])),
        isActive: () => active
    };

    // -- fetch and images --
    const routes = [];
    env.fetches = [];
    env.route = (match, spec) => { const r = { match, spec }; routes.push(r); return r; };
    env.json = (p, value, extra) => env.route(p, Object.assign({ json: value }, extra));
    const pathOf = (url) => String(url).split('?')[0];
    const findRoute = (url, o) => {
        for (let i = routes.length - 1; i >= 0; i -= 1) {
            const m = routes[i].match;
            const hit = typeof m === 'string' ? m === pathOf(url) : (m instanceof RegExp ? m.test(String(url)) : (typeof m === 'function' ? !!m(url, o) : false));
            if (hit) return typeof routes[i].spec === 'function' ? routes[i].spec(url, o) : routes[i].spec;
        }
        return { status: 404, text: '' };
    };
    const fakeFetch = (url, o) => {
        env.fetches.push({ url: String(url), path: pathOf(url), opts: o });
        return new Promise((resolve, reject) => {
            const signal = o && o.signal;
            let settled = false;
            const done = (fn, v) => { if (!settled) { settled = true; fn(v); } };
            if (signal && signal.aborted) { done(reject, domError('AbortError')); return; }
            if (signal) signal.addEventListener('abort', () => done(reject, domError('AbortError')));
            const spec = findRoute(url, o) || { status: 404, text: '' };
            if (spec.hang) return;
            const answer = () => {
                if (spec.reject) { done(reject, new TypeError(String(spec.reject))); return; }
                const body = spec.json !== undefined ? JSON.stringify(spec.json) : (spec.text === undefined ? '' : String(spec.text));
                const status = spec.status === undefined ? 200 : spec.status;
                const headers = Object.assign({}, spec.headers);
                const lower = {};
                for (const k of Object.keys(headers)) lower[k.toLowerCase()] = String(headers[k]);
                done(resolve, {
                    status, ok: status >= 200 && status < 300, statusText: '', url: String(url),
                    headers: { get: (k) => (Object.prototype.hasOwnProperty.call(lower, String(k).toLowerCase()) ? lower[String(k).toLowerCase()] : null) },
                    text: () => Promise.resolve(body),
                    json: () => Promise.resolve().then(() => JSON.parse(body))
                });
            };
            if (spec.delay) setTimer(answer, spec.delay, false); else answer();
        });
    };
    const imageRoutes = new Map();
    env.images = {
        requests: [],
        default: null,
        set: (p, spec) => { imageRoutes.set(p, spec); },
        clear: () => { imageRoutes.clear(); }
    };
    class FakeImage extends FakeTarget {
        constructor(w, h) {
            super();
            this.width = w || 0;
            this.height = h || 0;
            this.naturalWidth = 0;
            this.naturalHeight = 0;
            this.complete = false;
            this.onload = null;
            this.onerror = null;
            this._src = '';
        }
        get src() { return this._src; }
        set src(v) {
            this._src = String(v);
            if (this._src === '') return;
            env.images.requests.push(this._src);
            const spec = imageRoutes.has(pathOf(this._src)) ? imageRoutes.get(pathOf(this._src)) : env.images.default;
            if (spec && spec.hang) return;
            const load = !!spec && !spec.error;
            setTimer(() => {
                if (this._src !== String(v)) return;
                if (load) {
                    this.naturalWidth = spec.w || 16;
                    this.naturalHeight = spec.h || 16;
                    this.width = this.naturalWidth;
                    this.height = this.naturalHeight;
                    this.complete = true;
                }
                const ev = new FakeEvent(load ? 'load' : 'error', { target: this });
                const handler = load ? this.onload : this.onerror;
                if (typeof handler === 'function') handler.call(this, ev);
                this.dispatchEvent(ev);
            }, spec && spec.delay ? spec.delay : 0, false);
        }
        decode() { return Promise.resolve(); }
    }

    // -- localStorage --
    const store = new Map();
    env.storage = {
        mode: opts.storage || 'ok',
        limit: opts.storageLimit === undefined ? Infinity : opts.storageLimit,
        data: store,
        get: (k) => (store.has(k) ? store.get(k) : null),
        set: (k, v) => { store.set(k, String(v)); },
        keys: () => [...store.keys()]
    };
    const chars = () => { let n = 0; for (const v of store.values()) n += v.length; return n; };
    const lsGuard = () => { if (env.storage.mode === 'throw') throw domError('SecurityError', 'localStorage is not available'); };
    const localStorageFake = {
        getItem(k) { lsGuard(); return store.has(String(k)) ? store.get(String(k)) : null; },
        setItem(k, v) {
            lsGuard();
            const key = String(k);
            const value = String(v);
            const room = chars() - (store.has(key) ? store.get(key).length : 0) + value.length;
            if (env.storage.mode === 'quota' || room > env.storage.limit) {
                const err = domError('QuotaExceededError', 'storage quota exceeded');
                err.code = 22;
                throw err;
            }
            store.set(key, value);
        },
        removeItem(k) { lsGuard(); store.delete(String(k)); },
        clear() { lsGuard(); store.clear(); },
        key(i) { lsGuard(); return [...store.keys()][i] ?? null; },
        get length() { lsGuard(); return store.size; }
    };

    // -- audio --
    env.audio = { contexts: [], last() { return this.contexts[this.contexts.length - 1] || null; } };
    class FakeParam {
        constructor(owner, name, value, ctx) { this.owner = owner; this.name = name; this._value = value; this.defaultValue = value; this.events = []; this._ctx = ctx; }
        get value() { return this._value; }
        set value(v) { this._value = Number(v); this.events.push({ type: 'value', value: Number(v), time: this._ctx.currentTime }); }
        _ev(type, value, time, extra) { this.events.push(Object.assign({ type, value: Number(value), time: Number(time) }, extra)); return this; }
        setValueAtTime(v, time) { if (time <= this._ctx.currentTime) this._value = Number(v); return this._ev('set', v, time); }
        linearRampToValueAtTime(v, time) { return this._ev('linear', v, time); }
        exponentialRampToValueAtTime(v, time) { return this._ev('exp', v, time); }
        setTargetAtTime(v, time, timeConstant) { return this._ev('target', v, time, { timeConstant: Number(timeConstant) }); }
        setValueCurveAtTime(values, time, duration) {
            const list = Array.from(values);
            return this._ev('curve', list[list.length - 1], time, { values: list, duration: Number(duration) });
        }
        cancelScheduledValues(time) { this.events = this.events.filter((e) => e.time < time); return this; }
        cancelAndHoldAtTime(time) { return this.cancelScheduledValues(time); }
        last() { return this.events[this.events.length - 1] || null; }
        final() { const e = this.events[this.events.length - 1]; return e ? e.value : this._value; }
    }
    class FakeAudioNode {
        constructor(ctx, type) {
            this.context = ctx;
            this.kind = type;
            this.id = ctx.nodes.length;
            this.connections = [];
            this.numberOfInputs = 1;
            this.numberOfOutputs = type === 'destination' ? 0 : 1;
            this.type = undefined;
            ctx.nodes.push(this);
        }
        _param(name, value) { this[name] = new FakeParam(this, name, value, this.context); }
        connect(dest) {
            if (!dest || (!(dest instanceof FakeAudioNode) && !(dest instanceof FakeParam))) throw domError('InvalidAccessError', 'connect needs an AudioNode or AudioParam');
            this.connections.push(dest);
            this.context.connections.push({ from: this, to: dest });
            return dest instanceof FakeAudioNode ? dest : undefined;
        }
        disconnect(dest) {
            this.connections = dest ? this.connections.filter((d) => d !== dest) : [];
            this.context.connections = this.context.connections.filter((c) => c.from !== this || (dest && c.to !== dest));
        }
    }
    class FakeSource extends FakeAudioNode {
        constructor(ctx, type) {
            super(ctx, type);
            this.started = false;
            this.stopped = false;
            this.ended = false;
            this.startTime = null;
            this.stopTime = null;
            this.onended = null;
            this.numberOfInputs = 0;
        }
        _end() {
            if (this.ended) return;
            this.ended = true;
            if (typeof this.onended === 'function') this.onended({ type: 'ended', target: this });
        }
        _schedule(atSeconds) {
            const delay = Math.max(0, (atSeconds - this.context.currentTime) * 1000);
            setTimer(() => this._end(), delay, false);
        }
        start(when = 0, offset = 0, duration) {
            if (this.started) throw domError('InvalidStateError', 'start called twice');
            this.started = true;
            this.startTime = Math.max(Number(when) || 0, this.context.currentTime);
            if (this.kind === 'bufferSource' && this.buffer && !this.loop) {
                const len = duration === undefined ? Math.max(0, this.buffer.duration - (Number(offset) || 0)) : Number(duration);
                this._schedule(this.startTime + len);
            }
        }
        stop(when = 0) {
            if (!this.started) throw domError('InvalidStateError', 'stop before start');
            this.stopped = true;
            const at = Math.max(Number(when) || 0, this.context.currentTime);
            this.stopTime = this.stopTime === null ? at : Math.min(this.stopTime, at);
            this._schedule(this.stopTime);
        }
    }
    class FakeAudioContext extends FakeTarget {
        constructor(options) {
            super();
            this.options = options || {};
            this.nodes = [];
            this.connections = [];
            this.calls = [];
            this._t0 = t;
            this.sampleRate = (options && options.sampleRate) || 48000;
            this.state = opts.audioState || 'running';
            this.onstatechange = null;
            this.baseLatency = 0.01;
            this.destination = new FakeAudioNode(this, 'destination');
            env.audio.contexts.push(this);
        }
        get currentTime() { return (t - this._t0) / 1000; }
        _set(state) {
            if (this.state === state) return;
            this.state = state;
            const ev = new FakeEvent('statechange', { target: this });
            if (typeof this.onstatechange === 'function') this.onstatechange(ev);
            this.dispatchEvent(ev);
        }
        resume() { this.calls.push('resume'); if (this.state === 'closed') return Promise.reject(domError('InvalidStateError')); this._set('running'); return Promise.resolve(); }
        suspend() { this.calls.push('suspend'); if (this.state === 'closed') return Promise.reject(domError('InvalidStateError')); this._set('suspended'); return Promise.resolve(); }
        close() { this.calls.push('close'); this._set('closed'); return Promise.resolve(); }
        decodeAudioData() { return Promise.reject(domError('EncodingError', 'no audio files in the fake')); }
        createGain() { const n = new FakeAudioNode(this, 'gain'); n._param('gain', 1); return n; }
        createDynamicsCompressor() {
            const n = new FakeAudioNode(this, 'dynamicscompressor');
            n._param('threshold', -24); n._param('knee', 30); n._param('ratio', 12); n._param('attack', 0.003); n._param('release', 0.25);
            n.reduction = 0;
            return n;
        }
        createBiquadFilter() {
            const n = new FakeAudioNode(this, 'biquad');
            n.type = 'lowpass';
            n._param('frequency', 350); n._param('Q', 1); n._param('gain', 0); n._param('detune', 0);
            return n;
        }
        createOscillator() {
            const n = new FakeSource(this, 'oscillator');
            n.type = 'sine';
            n._param('frequency', 440); n._param('detune', 0);
            n.setPeriodicWave = () => {};
            return n;
        }
        createBufferSource() {
            const n = new FakeSource(this, 'bufferSource');
            n.buffer = null; n.loop = false; n.loopStart = 0; n.loopEnd = 0;
            n._param('playbackRate', 1); n._param('detune', 0);
            return n;
        }
        createBuffer(channels, length, rate) {
            if (!(channels >= 1 && channels <= 32) || !(length >= 1 && length <= 60000000) || !(rate >= 3000 && rate <= 768000)) throw domError('NotSupportedError', 'bad buffer size');
            const data = Array.from({ length: channels }, () => new Float32Array(length));
            return {
                numberOfChannels: channels, length, sampleRate: rate, duration: length / rate,
                getChannelData: (i) => { if (i < 0 || i >= channels) throw domError('IndexSizeError'); return data[i]; },
                copyToChannel: (src, i) => { data[i].set(src); },
                copyFromChannel: (dst, i) => { dst.set(data[i].subarray(0, dst.length)); }
            };
        }
        createStereoPanner() { const n = new FakeAudioNode(this, 'stereopanner'); n._param('pan', 0); return n; }
        createDelay() { const n = new FakeAudioNode(this, 'delay'); n._param('delayTime', 0); return n; }
        createWaveShaper() { const n = new FakeAudioNode(this, 'waveshaper'); n.curve = null; n.oversample = 'none'; return n; }
        createConstantSource() { const n = new FakeSource(this, 'constantsource'); n._param('offset', 1); return n; }
        createAnalyser() { const n = new FakeAudioNode(this, 'analyser'); n.fftSize = 2048; n.getByteTimeDomainData = () => {}; n.getByteFrequencyData = () => {}; return n; }
        createPeriodicWave(real, imag) { return { real, imag }; }
        nodesOf(kind) { return this.nodes.filter((n) => n.kind === kind); }
        isConnected(a, b) { return this.connections.some((c) => c.from === a && c.to === b); }
        reaches(a, b) {
            const seen = new Set();
            const walk = (n) => {
                if (n === b) return true;
                if (seen.has(n)) return false;
                seen.add(n);
                return this.connections.some((c) => c.from === n && walk(c.to instanceof FakeParam ? c.to.owner : c.to));
            };
            return walk(a);
        }
        liveSources() { return this.nodes.filter((n) => n instanceof FakeSource && n.started && !n.ended); }
    }

    // -- globals the sandbox gets --
    class FakeNavigator {
        constructor() { this.language = env.language; this.languages = [env.language]; this.userAgent = 'aura-saga-dom-kit'; }
    }
    env.navigator = new FakeNavigator();
    env.globals = {
        console,
        document: doc,
        navigator: env.navigator,
        setTimeout: (fn, ms, ...args) => setTimer(fn, ms, false, args),
        clearTimeout: clearTimer,
        setInterval: (fn, ms, ...args) => setTimer(fn, ms, true, args),
        clearInterval: clearTimer,
        requestAnimationFrame: requestFrame,
        cancelAnimationFrame: cancelFrame,
        performance: { now: () => t, timeOrigin: WALL_START },
        matchMedia: (q) => { const ml = new FakeMediaList(q); mediaLists.push(ml); return ml; },
        ResizeObserver: FakeResizeObserver,
        Image: FakeImage,
        fetch: fakeFetch,
        AbortController,
        AbortSignal,
        AudioContext: FakeAudioContext,
        Event: FakeEvent,
        CustomEvent: FakeEvent,
        KeyboardEvent: FakeEvent,
        MouseEvent: FakeEvent,
        PointerEvent: FakeEvent,
        getComputedStyle: () => ({ getPropertyValue: () => '' }),
        devicePixelRatio: opts.dpr || 1,
        innerWidth: env.width,
        innerHeight: env.height,
        addEventListener: (...a) => windowTarget.addEventListener(...a),
        removeEventListener: (...a) => windowTarget.removeEventListener(...a),
        dispatchEvent: (ev) => windowTarget.dispatchEvent(ev)
    };
    if (opts.buildVersion !== undefined) env.globals.BUILD_VERSION = opts.buildVersion;
    env.hooks = { random: () => rnd(), wall: () => env.wallNow() };
    env.localStorage = localStorageFake;
    return env;
}

export function pressKey(el, key, mods) {
    if (!el || !el.ownerDocument || !el.ownerDocument._env) throw new Error('pressKey: use env.pressKey(el, key) or pass an element made by the fake DOM');
    return el.ownerDocument._env.pressKey(el, key, mods);
}

export function click(el, props) {
    if (!el || !el.ownerDocument || !el.ownerDocument._env) throw new Error('click: use env.click(el) or pass an element made by the fake DOM');
    return el.ownerDocument._env.click(el, props);
}

export function loadApp(need = [], envOrOptions) {
    const env = envOrOptions && envOrOptions.fake === true ? envOrOptions : createEnv(envOrOptions || {});
    const sandbox = Object.assign({}, env.globals);
    vm.createContext(sandbox);
    Object.defineProperty(sandbox, 'localStorage', {
        get() { if (env.storage.mode === 'throw') { const e = new Error('localStorage is not available'); e.name = 'SecurityError'; throw e; } return env.localStorage; },
        configurable: true,
        enumerable: true
    });
    vm.runInContext(SANDBOX_BOOT, sandbox, { filename: 'aura-saga-dom-kit-bootstrap.js' })(sandbox, env.hooks);
    const loaded = [];
    for (const name of MODULES) {
        const file = path.join(ROOT_DIR, APP_DIR, name + '.js');
        if (!fs.existsSync(file)) continue;
        vm.runInContext(readText(file), sandbox, { filename: file });
        loaded.push(name);
    }
    const missing = need.filter((name) => !loaded.includes(name));
    if (missing.length) throw new Error('aura-saga-dom-kit: missing module ' + missing.join(', '));
    env.sandbox = sandbox;
    env.SG = sandbox.AuraSaga;
    env.env = env;
    return env;
}
```

File: `scripts/test-aura-saga-dom.mjs`

```js
// AuraSaga dom suite: kit.js and net.js against the fake browser of aura-saga-dom-kit.mjs.
import assert from 'node:assert/strict';
import { loadCore, check, summary } from './aura-saga-test-kit.mjs';
import { loadApp } from './aura-saga-dom-kit.mjs';

const j = (v) => JSON.parse(JSON.stringify(v));

await check('kit.el sets class and text only; attr allow-list', () => {
    // loading kit and net needs no document: the core sandbox has none
    const bare = loadCore(['kit', 'net']);
    assert.equal(typeof bare.kit.el, 'function');
    assert.equal(typeof bare.net.json, 'function');

    const { SG, env } = loadApp(['kit']);
    const { kit } = SG;
    const node = kit.el('div', 'sg-a sg-b', '<b>x</b>');
    assert.equal(node.className, 'sg-a sg-b');
    assert.equal(node.textContent, '<b>x</b>');
    assert.equal(node.children.length, 0);
    assert.equal(kit.el('div', 'sg-ok "bad" x<y').className, 'sg-ok');
    assert.equal(kit.el('script', 'sg-x').tagName, 'DIV');
    assert.equal(kit.el('button', 'sg-btn', 0).textContent, '0');
    assert.equal(kit.el('span').className, '');

    for (const [name, value] of [['aria-label', 'Karte'], ['data-sg-id', 'bank'], ['data-sg-kind', 'thing'], ['role', 'img'],
        ['tabindex', 0], ['maxlength', 200], ['placeholder', '...'], ['lang', 'de'], ['dir', 'ltr'], ['width', 10]]) {
        assert.equal(kit.attr(node, name, value), true, name);
        assert.equal(node.getAttribute(name), String(value), name);
    }
    for (const name of ['onclick', 'style', 'id', 'href', 'src', 'srcdoc', 'data-x', 'aria-', 'data-sg-', 'formaction']) {
        assert.equal(kit.attr(node, name, 'x'), false, name);
        assert.equal(node.getAttribute(name), null, name);
    }
    kit.attr(node, 'disabled', true);
    assert.equal(node.getAttribute('disabled'), '');
    kit.attr(node, 'disabled', false);
    assert.equal(node.hasAttribute('disabled'), false);
    kit.attr(node, 'aria-hidden', true);
    assert.equal(node.getAttribute('aria-hidden'), 'true');
    kit.attr(node, 'aria-hidden', null);
    assert.equal(node.hasAttribute('aria-hidden'), false);
    assert.equal(kit.attr(node, 'data-sg-id', 'x'.repeat(900)), true);
    assert.equal(node.getAttribute('data-sg-id').length, 400);

    node.appendChild(kit.el('span'));
    kit.clear(node);
    assert.equal(node.childNodes.length, 0);
    const c = kit.canvas(100.7, 50);
    assert.equal(c.tagName, 'CANVAS');
    assert.deepEqual([c.width, c.height], [100, 50]);
    assert.deepEqual([kit.canvas(99999, -3).width, kit.canvas(99999, -3).height], [4096, 1]);

    // listeners: removed by off and by the signal
    const ctl = new AbortController();
    let hits = 0;
    const off = kit.on(node, 'click', () => { hits += 1; }, ctl.signal);
    env.fire(node, 'click');
    off();
    env.fire(node, 'click');
    assert.equal(hits, 1);
    kit.on(node, 'input', () => { hits += 10; }, ctl.signal);
    ctl.abort();
    env.fire(node, 'input');
    assert.equal(hits, 1);
    assert.equal(kit.on(node, 'input', () => { hits += 10; }, ctl.signal)(), undefined);
    env.fire(node, 'input');
    assert.equal(hits, 1);
});

await check('fake clock drives after and frame', async () => {
    const { SG, env } = loadApp(['kit']);
    const { kit } = SG;
    const log = [];
    kit.clock.after(100, () => log.push('a'));
    const cancel = kit.clock.after(50, () => log.push('b'));
    kit.clock.after(0, () => log.push('z'));
    cancel();
    env.advance(99);
    assert.deepEqual(log, ['z']);
    env.advance(1);
    assert.deepEqual(log, ['z', 'a']);

    // frames: vsync every 16.67 ms; the callback gets a growing, fractional timestamp on the scale of clock.now()
    const stamps = [];
    const loop = () => kit.clock.frame((ts) => { stamps.push(ts); if (stamps.length < 4) loop(); });
    const t0 = kit.clock.now();
    loop();
    assert.equal(env.pendingFrames(), 1);
    env.advance(10);
    assert.equal(stamps.length, 0);
    env.frames(5);
    assert.equal(stamps.length, 4);
    assert.ok(stamps[1] - stamps[0] > 16 && stamps[1] - stamps[0] < 17.5);
    assert.ok(stamps[0] > t0);
    assert.equal(env.pendingFrames(), 0);
    const stop = kit.clock.frame(() => log.push('never'));
    stop();
    env.frames(2);
    assert.ok(!log.includes('never'));
    assert.equal(env.frameRequests, 5);

    // now() is wall time with the origin of the fake clock; random is seeded
    assert.ok(Math.abs(kit.clock.now() - t0 - (env.now() - 100)) < 1e-3);
    const a = kit.random();
    assert.ok(a >= 0 && a < 1);
    assert.notEqual(kit.random(), a);
    assert.equal(loadApp(['kit']).SG.kit.random(), a);

    // motion: setting wins, 'system' follows the media query, and changes are reported
    assert.equal(kit.reduced({ motion: 'reduced' }), true);
    assert.equal(kit.reduced({ motion: 'full' }), false);
    assert.equal(kit.reduced({ motion: 'system' }), false);
    // the desktop's animations switch counts as reduced motion while the setting is 'system'
    env.document.body.dataset.animations = 'false';
    assert.equal(kit.reduced({ motion: 'system' }), true);
    assert.equal(kit.reduced({ motion: 'full' }), false);
    assert.equal(kit.reduced({ motion: 'reduced' }), true);
    delete env.document.body.dataset.animations;
    assert.equal(kit.reduced({ motion: 'system' }), false);
    // kit.date never throws: an out-of-range timestamp gives an empty string
    for (const bad of [1e20, -1e20, 8.64e15 + 1, NaN, Infinity, '5', null]) assert.equal(kit.date(bad), '', String(bad));
    assert.notEqual(kit.date(1785000000000), '');
    const seen = [];
    const ctl = new AbortController();
    kit.onMotion((r) => seen.push(r), ctl.signal);
    env.setMedia('prefers-reduced-motion: reduce', true);
    assert.equal(kit.reduced({ motion: 'system' }), true);
    assert.equal(kit.reduced({ motion: 'full' }), false);
    ctl.abort();
    env.setMedia('prefers-reduced-motion: reduce', false);
    assert.deepEqual(seen, [true]);

    // activity: reported at the start, on a shell change (poll) and on visibilitychange; stop ends it
    const root = env.mount('sg-app');
    const states = [];
    const stopWatch = kit.watchActive(env.shell, root, (on) => states.push(on));
    assert.deepEqual(states, [true]);
    env.setActive(false);
    env.advance(399);
    assert.deepEqual(states, [true]);
    env.advance(1);
    assert.deepEqual(states, [true, false]);
    env.setActive(true);
    env.setHidden(true);
    assert.deepEqual(states, [true, false]);
    env.setHidden(false);
    assert.deepEqual(states, [true, false, true]);
    env.hideWindow(root, true);
    env.advance(400);
    assert.deepEqual(states, [true, false, true, false]);
    stopWatch();
    env.hideWindow(root, false);
    env.advance(2000);
    assert.equal(states.length, 4);
    assert.equal(env.pendingTimers(), 0);

    // size observer
    const sizes = [];
    const stopSize = kit.observeSize(root, (w, h) => sizes.push([w, h]));
    env.advance(0);
    assert.deepEqual(sizes, [[1280, 800]]);
    env.resize(root, 900, 500);
    assert.deepEqual(sizes[1], [900, 500]);
    stopSize();
    env.resize(root, 100, 100);
    assert.equal(sizes.length, 2);

    assert.equal(typeof kit.date(1800000000000, 'de'), 'string');
    assert.ok(kit.date(1800000000000, 'de').length > 5);
    assert.equal(kit.date(NaN, 'de'), '');
    assert.equal(kit.root.document, env.document);
    await env.settle();
});

await check('net caps size, maps errors, never throws', async () => {
    const { SG, env } = loadApp(['kit', 'net'], { buildVersion: '1.2.3' });
    const { net } = SG;
    const get = async (url, opts, ms = 0) => {
        const p = net.json(url, opts);
        if (ms) env.advance(ms);
        await env.settle();
        return p;
    };

    env.json('/3d/aura-saga/v1/shelf.json', { v: 1, stories: [] });
    let r = await get(net.paths.shelf());
    assert.deepEqual(j(r), { ok: true, value: { v: 1, stories: [] }, status: 200, error: '' });
    const call = env.fetches[env.fetches.length - 1];
    assert.equal(call.url, '/3d/aura-saga/v1/shelf.json?v=1.2.3');
    assert.equal(call.opts.credentials, 'same-origin');

    env.route('/big.json', { text: JSON.stringify({ pad: 'x'.repeat(200) }) });
    r = await get(net.url('/big.json'), { maxChars: 100 });
    assert.deepEqual([r.ok, r.error], [false, 'size']);
    env.route('/header.json', { text: '{}', headers: { 'Content-Length': '999999999' } });
    r = await get(net.url('/header.json'));
    assert.deepEqual([r.ok, r.error], [false, 'size']);
    r = await get(net.url('/big.json'), { maxChars: 1000 });
    assert.equal(r.ok, true);

    r = await get(net.url('/missing.json'));
    assert.deepEqual([r.ok, r.error, r.status], [false, 'http', 404]);
    env.route('/busy.json', { status: 409, text: '{}' });
    const before = env.fetches.length;
    r = await get(net.url('/busy.json'));
    assert.deepEqual([r.ok, r.error, r.status], [false, 'http', 409]);
    assert.equal(env.fetches.length - before, 1);
    env.route('/bad.json', { text: '{"a":' });
    r = await get(net.url('/bad.json'));
    assert.deepEqual([r.ok, r.error], [false, 'json']);
    env.route('/down.json', { reject: 'offline' });
    r = await get(net.url('/down.json'));
    assert.deepEqual([r.ok, r.error], [false, 'network']);
    env.route('/slow.json', { hang: true });
    r = await get(net.url('/slow.json'), {}, 8000);
    assert.deepEqual([r.ok, r.error], [false, 'timeout']);
    const pending = (p) => {
        const s = { done: false };
        p.then(() => { s.done = true; });
        return s;
    };
    env.route('/slow2.json', { hang: true });
    let p = net.json(net.url('/slow2.json'), { timeoutMs: 500 });
    let s = pending(p);
    env.advance(499);
    await env.settle();
    assert.equal(s.done, false);
    env.advance(1);
    r = await p;
    assert.deepEqual([r.ok, r.error], [false, 'timeout']);

    const ctl = new AbortController();
    p = net.json(net.url('/slow2.json'), { signal: ctl.signal });
    await env.settle();
    ctl.abort();
    r = await p;
    assert.deepEqual([r.ok, r.error], [false, 'abort']);
    const count = env.fetches.length;
    r = await net.json(net.url('/slow2.json'), { signal: ctl.signal });
    assert.deepEqual([r.ok, r.error], [false, 'abort']);
    for (const bad of ['', null, undefined, 42, {}, 'https://evil.test/x.json', '//evil.test/x.json', 'x.json', '/a/../b.json', '/a b.json', '/x.json?w=1']) {
        r = await net.json(bad);
        assert.deepEqual([r.ok, r.error, r.value], [false, 'path', null], String(bad));
    }
    assert.equal(env.fetches.length, count);

    env.sandbox.fetch = () => { throw new Error('boom'); };
    r = await net.json(net.url('/x.json'));
    assert.deepEqual([r.ok, r.error], [false, 'network']);
    env.sandbox.fetch = () => Promise.resolve(null);
    r = await net.json(net.url('/x.json'));
    assert.equal(r.ok, false);
    env.sandbox.fetch = () => Promise.reject(new Error('boom'));
    r = await net.json(net.url('/x.json'));
    assert.deepEqual([r.ok, r.error], [false, 'network']);
    env.sandbox.fetch = (u, o) => env.globals.fetch(u, o);

    // images: size limit 4096, timeout 15 s, errors and bad paths without a request
    const art = (file) => net.paths.art('probe', file);
    const loadImage = async (url, opts) => {
        const q = net.image(url, opts);
        await env.settle();
        return q;
    };
    env.images.set('/3d/aura-saga/v1/probe/art/a.webp', { w: 1600, h: 900 });
    env.images.set('/3d/aura-saga/v1/probe/art/wide.webp', { w: 5000, h: 100 });
    env.images.set('/3d/aura-saga/v1/probe/art/slow.webp', { hang: true });
    r = await loadImage(art('a'));
    assert.deepEqual(Object.keys(r).sort(), ['error', 'ok', 'value']);
    assert.equal(r.ok, true);
    assert.equal(r.value.naturalWidth, 1600);
    assert.equal(env.images.requests[0], '/3d/aura-saga/v1/probe/art/a.webp?v=1.2.3');
    r = await loadImage(art('wide'));
    assert.deepEqual([r.ok, r.error, r.value], [false, 'size', null]);
    r = await loadImage(art('nothing'));
    assert.deepEqual([r.ok, r.error], [false, 'network']);
    p = net.image(art('slow'));
    s = pending(p);
    env.advance(14999);
    await env.settle();
    assert.equal(s.done, false);
    env.advance(1);
    r = await p;
    assert.deepEqual([r.ok, r.error], [false, 'timeout']);
    const requested = env.images.requests.length;
    for (const bad of ['', null, 'https://evil.test/a.webp', '//evil.test/a.webp', '/a/../b.webp']) {
        r = await net.image(bad);
        assert.deepEqual([r.ok, r.error], [false, 'path'], String(bad));
    }
    assert.equal(env.images.requests.length, requested);
    assert.equal(env.pendingTimers(), 0);
});

await check('net builds versioned same-origin paths only; bad ids give path error', () => {
    const { net } = loadApp(['kit', 'net']).SG;
    const { paths } = net;
    assert.equal(paths.shelf(), '/3d/aura-saga/v1/shelf.json?v=dev');
    assert.equal(paths.pack('probe', 'story'), '/3d/aura-saga/v1/probe/story.json?v=dev');
    assert.equal(paths.pack('probe', 'story.json'), paths.pack('probe', 'story'));
    assert.equal(paths.uiTable('de'), '/lang/aura-saga/de.json?v=dev');
    assert.equal(paths.storyTable('probe', 'de'), '/lang/aura-saga/probe/de.json?v=dev');
    assert.equal(paths.art('probe', 'cover'), '/3d/aura-saga/v1/probe/art/cover.webp?v=dev');
    assert.equal(paths.art('probe', 'sheet_1.webp'), '/3d/aura-saga/v1/probe/art/sheet_1.webp?v=dev');
    assert.equal(paths.art('probe', 'atlas'), '/3d/aura-saga/v1/probe/art/atlas.json?v=dev');
    for (const code of ['cs', 'da', 'de', 'el', 'en', 'es', 'fr', 'hi', 'it', 'ja', 'nl', 'no', 'pl', 'pt', 'sv', 'zh']) {
        assert.notEqual(paths.uiTable(code), '', code);
    }

    // every invalid part gives '' (json() then answers with the error path and sends no request)
    for (const story of ['', '../x', 'Probe', 'a/b', 'probe/..', 'a-b', 'a'.repeat(41), null, undefined, 7, {}]) {
        assert.equal(paths.pack(story, 'story'), '', String(story));
        assert.equal(paths.storyTable(story, 'de'), '', String(story));
        assert.equal(paths.art(story, 'cover'), '', String(story));
    }
    for (const file of ['', '../story', 'story/x', 'Story', 'story.json.bak', 'a b', null, 5]) assert.equal(paths.pack('probe', file), '', String(file));
    for (const file of ['', '../x', 'a/b', 'A', 'x.png', 'x.webp.exe', '.webp', 'a'.repeat(65), null, 5]) assert.equal(paths.art('probe', file), '', String(file));
    for (const code of ['', 'xx', 'DE', 'de-DE', '../de', 'de.json', 'e', null, 5]) {
        assert.equal(paths.uiTable(code), '', String(code));
        assert.equal(paths.storyTable('probe', code), '', String(code));
    }

    // url() keeps same-origin absolute paths, nothing else
    assert.equal(net.url('/x.json'), '/x.json?v=dev');
    assert.equal(net.url('/x.json?v=abc'), '/x.json?v=abc');
    for (const bad of ['https://a.test/x', '//a.test/x', 'x.json', '/a/../b', '/a\\b', '/a b', '/x.json?evil=1', '/x.json?v=a&w=1', '', null, 5]) {
        assert.equal(net.url(bad), '', String(bad));
    }

    // version: BUILD_VERSION when it matches the pattern, else dev
    for (const [value, want] of [['1.2.3', '1.2.3'], ['rc-2_x', 'rc-2_x'], ['a b', 'dev'], ['<x>', 'dev'], ['v'.repeat(41), 'dev'], ['', 'dev'], [12, 'dev']]) {
        const app = loadApp(['kit', 'net'], { buildVersion: value });
        assert.equal(app.SG.net.paths.shelf(), '/3d/aura-saga/v1/shelf.json?v=' + want, String(value));
    }
});

summary();
```

- [ ] **Step 2: Run the suite and see it fail**

It fails because the modules of this task are still the empty stubs of Task 1.

Run: `node scripts/test-aura-saga-dom.mjs`

Expected: FAIL (exit code not 0). The output contains a line like: `FAIL kit.el sets class and text only; attr allow-list`

- [ ] **Step 3: Write `kit.js`: the one door to the browser**

File: `ui/js/desktop/apps/aura-saga/kit.js`

```js
/* AuraSaga kit: element creation, events, clock, randomness, motion and activity watchers; the only file that touches browser globals. DOM. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    // Tags a module may create. No script, style, link, iframe, form, img or a: the text of an element is set with
    // textContent, and attributes pass the allow-list below.
    const TAGS = Object.freeze({
        div: 1, span: 1, p: 1, h1: 1, h2: 1, h3: 1, h4: 1, ol: 1, ul: 1, li: 1, button: 1, canvas: 1, input: 1,
        section: 1, aside: 1, header: 1, nav: 1, article: 1, main: 1, footer: 1, dl: 1, dt: 1, dd: 1, label: 1,
        b: 1, i: 1, em: 1, strong: 1, small: 1, br: 1, hr: 1, pre: 1, figure: 1
    });
    const ATTR_NAMES = Object.freeze({
        role: 1, tabindex: 1, type: 1, maxlength: 1, autocomplete: 1, autocapitalize: 1, spellcheck: 1, inputmode: 1,
        placeholder: 1, disabled: 1, hidden: 1, width: 1, height: 1, lang: 1, dir: 1
    });
    const BOOLEAN_ATTRS = Object.freeze({ disabled: 1, hidden: 1 });
    const ARIA_RE = /^aria-[a-z]{3,24}$/;
    const DATA_RE = /^data-sg-[a-z0-9]+(-[a-z0-9]+)*$/;
    const CLASS_TOKEN_RE = /^[A-Za-z0-9_-]{1,64}$/;
    const LOCALE_RE = /^[a-z]{2,3}(-[A-Za-z0-9]{2,8}){0,3}$/;
    const REDUCED_QUERY = '(prefers-reduced-motion: reduce)';
    const ACTIVE_POLL_MS = 400;
    const ATTR_MAX = 400;
    const CANVAS_MAX = 4096;

    function classString(cls) {
        if (typeof cls !== 'string') return '';
        return cls.split(/\s+/).filter(function (token) { return CLASS_TOKEN_RE.test(token); }).join(' ');
    }

    function el(tag, cls, text) {
        const name = typeof tag === 'string' ? tag.toLowerCase() : '';
        const node = document.createElement(TAGS[name] === 1 ? name : 'div');
        const c = classString(cls);
        if (c) node.className = c;
        if (text !== undefined && text !== null) node.textContent = String(text);
        return node;
    }

    function clear(node) {
        if (!node) return;
        while (node.firstChild) node.removeChild(node.firstChild);
    }

    function attrAllowed(name) {
        return ATTR_NAMES[name] === 1 || ARIA_RE.test(name) || DATA_RE.test(name);
    }

    // Returns true when the attribute was set or removed, false when the name is not on the allow-list.
    function attr(node, name, value) {
        if (!node || typeof node.setAttribute !== 'function' || typeof name !== 'string') return false;
        const n = name.toLowerCase();
        if (!attrAllowed(n)) return false;
        if (value === null || value === undefined || value === false) {
            node.removeAttribute(n);
            return true;
        }
        let v;
        if (value === true) v = BOOLEAN_ATTRS[n] === 1 ? '' : 'true';
        else v = String(value).slice(0, ATTR_MAX);
        node.setAttribute(n, v);
        return true;
    }

    function on(target, type, fn, signal) {
        const noop = function () {};
        if (!target || typeof fn !== 'function' || typeof type !== 'string') return noop;
        if (signal && signal.aborted) return noop;
        let live = true;
        const add = typeof target.addEventListener === 'function';
        const off = function () {
            if (!live) return;
            live = false;
            if (add) target.removeEventListener(type, fn);
            else if (typeof target.removeListener === 'function') target.removeListener(fn);
        };
        if (add) target.addEventListener(type, fn);
        else if (typeof target.addListener === 'function' && type === 'change') target.addListener(fn);
        else return noop;
        if (signal && typeof signal.addEventListener === 'function') signal.addEventListener('abort', off);
        return off;
    }

    function canvas(w, h) {
        const c = el('canvas');
        const width = Math.floor(Number(w));
        const height = Math.floor(Number(h));
        c.width = Number.isFinite(width) ? Math.max(1, Math.min(CANVAS_MAX, width)) : 1;
        c.height = Number.isFinite(height) ? Math.max(1, Math.min(CANVAS_MAX, height)) : 1;
        return c;
    }

    // Wall-clock milliseconds with fractional precision: the origin is captured on first use, not at load.
    let clockBase = null;
    function now() {
        if (clockBase === null) clockBase = Date.now() - performance.now();
        return clockBase + performance.now();
    }

    function after(ms, fn) {
        let live = true;
        const delay = Number.isFinite(ms) && ms > 0 ? ms : 0;
        const id = setTimeout(function () {
            if (!live) return;
            live = false;
            fn();
        }, delay);
        return function cancel() {
            if (!live) return;
            live = false;
            clearTimeout(id);
        };
    }

    // `fn(ts)` gets the same scale as clock.now(), so differences between two frames are milliseconds.
    function frame(fn) {
        let live = true;
        const id = requestAnimationFrame(function () {
            if (!live) return;
            live = false;
            fn(now());
        });
        return function cancel() {
            if (!live) return;
            live = false;
            cancelAnimationFrame(id);
        };
    }

    function random() {
        return Math.random();
    }

    function systemReduced() {
        if (typeof matchMedia !== 'function') return false;
        try {
            return !!matchMedia(REDUCED_QUERY).matches;
        } catch (err) {
            return false;
        }
    }

    // The desktop sets body[data-animations="false"] when the user turns animations off.
    function animationsOff() {
        try {
            return typeof document !== 'undefined' && !!document.body && !!document.body.dataset &&
                document.body.dataset.animations === 'false';
        } catch (err) {
            return false;
        }
    }

    function reduced(settings) {
        const motion = settings && settings.motion;
        if (motion === 'reduced') return true;
        if (motion === 'full') return false;
        return systemReduced() || animationsOff();
    }

    // `fn(systemReduced)` runs when the system setting or the desktop's animations switch changes.
    function onMotion(fn, signal) {
        if (typeof matchMedia !== 'function' || typeof fn !== 'function') return function () {};
        let mq = null;
        try {
            mq = matchMedia(REDUCED_QUERY);
        } catch (err) {
            return function () {};
        }
        const offMedia = on(mq, 'change', function () { fn(!!mq.matches || animationsOff()); }, signal);
        let observer = null;
        if (typeof MutationObserver === 'function' && typeof document !== 'undefined' && document.body) {
            try {
                observer = new MutationObserver(function () { fn(!!mq.matches || animationsOff()); });
                observer.observe(document.body, { attributes: true, attributeFilter: ['data-animations'] });
            } catch (err) {
                observer = null;
            }
        }
        let live = true;
        const off = function () {
            if (!live) return;
            live = false;
            offMedia();
            if (observer) observer.disconnect();
        };
        if (observer && signal && typeof signal.addEventListener === 'function') signal.addEventListener('abort', off);
        return off;
    }

    function visible(rootEl) {
        if (typeof document !== 'undefined' && document.hidden) return false;
        if (!rootEl) return false;
        if (rootEl.isConnected === false) return false;
        if (typeof rootEl.getClientRects === 'function') return rootEl.getClientRects().length > 0;
        return true;
    }

    // `fn(active)` runs once at the start and after every change. Active = shell.isActive() is not false, the page is
    // visible and the root element is shown. Polls every 400 ms and listens to visibilitychange.
    function watchActive(shell, rootEl, fn, signal) {
        let last = null;
        let stopped = false;
        let timer = null;
        const offs = [];
        const probe = function () {
            if (stopped) return;
            let active = true;
            if (shell && typeof shell.isActive === 'function') {
                try {
                    active = shell.isActive() !== false;
                } catch (err) {
                    active = true;
                }
            }
            active = active && visible(rootEl);
            if (active !== last) {
                last = active;
                fn(active);
            }
        };
        const stop = function () {
            if (stopped) return;
            stopped = true;
            if (timer !== null) clearInterval(timer);
            timer = null;
            while (offs.length) offs.pop()();
        };
        if (signal && signal.aborted) return stop;
        timer = setInterval(probe, ACTIVE_POLL_MS);
        offs.push(on(document, 'visibilitychange', probe));
        if (signal && typeof signal.addEventListener === 'function') signal.addEventListener('abort', stop);
        probe();
        return stop;
    }

    // `fn(w, h)` gets the content box size. Without ResizeObserver it reports the current client size once.
    function observeSize(node, fn, signal) {
        if (!node || typeof fn !== 'function' || (signal && signal.aborted)) return function () {};
        let stopped = false;
        let ro = null;
        let cancelFallback = null;
        const stop = function () {
            if (stopped) return;
            stopped = true;
            if (ro) ro.disconnect();
            if (cancelFallback) cancelFallback();
        };
        if (typeof ResizeObserver === 'function') {
            ro = new ResizeObserver(function (entries) {
                if (stopped || !entries || !entries.length) return;
                const rect = entries[entries.length - 1].contentRect;
                if (rect) fn(rect.width, rect.height);
            });
            ro.observe(node);
        } else {
            cancelFallback = after(0, function () { fn(node.clientWidth || 0, node.clientHeight || 0); });
        }
        if (signal && typeof signal.addEventListener === 'function') signal.addEventListener('abort', stop);
        return stop;
    }

    function date(at, locale) {
        if (typeof at !== 'number' || !Number.isFinite(at) || Math.abs(at) > 8.64e15) return '';
        const when = new Date(at);
        const code = typeof locale === 'string' && LOCALE_RE.test(locale) ? locale : undefined;
        try {
            return new Intl.DateTimeFormat(code, { dateStyle: 'medium', timeStyle: 'short' }).format(when);
        } catch (err) {
            return when.toISOString().slice(0, 16).replace('T', ' ');
        }
    }

    SG.kit = {
        el: el, clear: clear, attr: attr, on: on, canvas: canvas,
        clock: { now: now, after: after, frame: frame },
        random: random, reduced: reduced, onMotion: onMotion, visible: visible, watchActive: watchActive,
        observeSize: observeSize, date: date, root: root
    };
})(typeof window !== 'undefined' ? window : globalThis);
```

- [ ] **Step 4: Write `net.js`: the one door to the network**

File: `ui/js/desktop/apps/aura-saga/net.js`

```js
/* AuraSaga net: every network read: versioned same-origin paths with validated parts, size caps and timeouts. DOM. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    const BASE = '/3d/aura-saga/v1/';
    const LANG_BASE = '/lang/aura-saga/';
    const LOCALES = Object.freeze(['cs', 'da', 'de', 'el', 'en', 'es', 'fr', 'hi', 'it', 'ja', 'nl', 'no', 'pl', 'pt', 'sv', 'zh']);
    const VERSION_RE = /^[A-Za-z0-9._-]{1,40}$/;
    const NAME_RE = /^[a-z0-9_-]{1,64}$/;
    const WEBP_RE = /^[a-z0-9_-]{1,64}\.webp$/;
    const SAFE_PATH_RE = /^\/[A-Za-z0-9._\/-]*$/;
    const MAX_IMAGE_SIDE = 4096;
    const DEFAULTS = { maxChars: 1048576, jsonMs: 8000, imageMs: 15000 };

    function version() {
        const v = root.BUILD_VERSION;
        return typeof v === 'string' && VERSION_RE.test(v) ? v : 'dev';
    }

    function isStoryId(id) {
        return !!(SG.util && SG.util.isId(id));
    }

    // A same-origin absolute path (one leading slash, no dot segments, no query), else ''.
    function cleanPath(path) {
        if (typeof path !== 'string' || path.length > 300 || !SAFE_PATH_RE.test(path)) return '';
        if (path.indexOf('//') !== -1 || path.indexOf('..') !== -1) return '';
        return path;
    }

    // Adds ?v=<version>. A value that already carries a query is returned unchanged when it has a v parameter.
    function url(path) {
        if (typeof path !== 'string') return '';
        const cut = path.indexOf('?');
        const base = cleanPath(cut === -1 ? path : path.slice(0, cut));
        if (!base) return '';
        if (cut !== -1) {
            const query = path.slice(cut + 1);
            return /^v=[A-Za-z0-9._-]{1,40}$/.test(query) ? base + '?' + query : '';
        }
        return base + '?v=' + version();
    }

    function locale(code) {
        return typeof code === 'string' && LOCALES.indexOf(code) !== -1 ? code : '';
    }

    function packFile(file) {
        const name = typeof file === 'string' && file.slice(-5) === '.json' ? file.slice(0, -5) : file;
        return typeof name === 'string' && NAME_RE.test(name) ? name + '.json' : '';
    }

    function artFile(file) {
        if (typeof file !== 'string') return '';
        if (file === 'atlas' || file === 'atlas.json') return 'atlas.json';
        if (WEBP_RE.test(file)) return file;
        return NAME_RE.test(file) ? file + '.webp' : '';
    }

    const paths = {
        shelf: function () {
            return url(BASE + 'shelf.json');
        },
        pack: function (story, file) {
            const f = packFile(file);
            return isStoryId(story) && f ? url(BASE + story + '/' + f) : '';
        },
        uiTable: function (code) {
            const l = locale(code);
            return l ? url(LANG_BASE + l + '.json') : '';
        },
        storyTable: function (story, code) {
            const l = locale(code);
            return isStoryId(story) && l ? url(LANG_BASE + story + '/' + l + '.json') : '';
        },
        art: function (story, file) {
            const f = artFile(file);
            return isStoryId(story) && f ? url(BASE + story + '/art/' + f) : '';
        }
    };

    function positive(value, fallback) {
        return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : fallback;
    }

    // Runs `start(settle)` under a timeout and an optional abort signal. The promise resolves once and never rejects.
    // `cleanup` is called after the result is known (stop a request that is still running).
    function guarded(opts, timeoutMs, start, cleanup) {
        return new Promise(function (resolve) {
            let finished = false;
            let cancelTimer = function () {};
            let offAbort = function () {};
            const finish = function (result) {
                if (finished) return;
                finished = true;
                cancelTimer();
                offAbort();
                try {
                    cleanup(result);
                } catch (err) { /* nothing to clean */ }
                resolve(result);
            };
            try {
                const signal = opts && opts.signal;
                if (signal && signal.aborted) {
                    finish({ ok: false, value: null, status: 0, error: 'abort' });
                    return;
                }
                cancelTimer = SG.kit.clock.after(timeoutMs, function () {
                    finish({ ok: false, value: null, status: 0, error: 'timeout' });
                });
                if (signal && typeof signal.addEventListener === 'function') {
                    const onAbort = function () { finish({ ok: false, value: null, status: 0, error: 'abort' }); };
                    signal.addEventListener('abort', onAbort);
                    offAbort = function () { signal.removeEventListener('abort', onAbort); };
                }
                start(finish);
            } catch (err) {
                finish({ ok: false, value: null, status: 0, error: 'network' });
            }
        });
    }

    function fail(error, status) {
        return { ok: false, value: null, status: status || 0, error: error };
    }

    function json(target, opts) {
        const o = opts || {};
        const maxChars = positive(o.maxChars, DEFAULTS.maxChars);
        const timeoutMs = positive(o.timeoutMs, DEFAULTS.jsonMs);
        const href = typeof target === 'string' ? url(target) : '';
        if (!href) return Promise.resolve(fail('path'));
        let controller = null;
        return guarded(o, timeoutMs, function (finish) {
            if (typeof AbortController === 'function') controller = new AbortController();
            fetch(href, {
                method: 'GET',
                credentials: 'same-origin',
                headers: { Accept: 'application/json' },
                signal: controller ? controller.signal : undefined
            }).then(function (res) {
                const status = res && typeof res.status === 'number' ? res.status : 0;
                if (status < 200 || status > 299) {
                    finish(fail('http', status));
                    return null;
                }
                const length = res.headers && typeof res.headers.get === 'function' ? Number(res.headers.get('content-length')) : NaN;
                if (Number.isFinite(length) && length > maxChars * 4) {
                    finish(fail('size', status));
                    return null;
                }
                return res.text().then(function (text) {
                    if (typeof text !== 'string' || text.length > maxChars) {
                        finish(fail('size', status));
                        return;
                    }
                    let value;
                    try {
                        value = JSON.parse(text);
                    } catch (err) {
                        finish(fail('json', status));
                        return;
                    }
                    finish({ ok: true, value: value, status: status, error: '' });
                });
            }).catch(function () {
                finish(fail('network'));
            });
        }, function () {
            if (controller) controller.abort();
        });
    }

    function image(target, opts) {
        const o = opts || {};
        const timeoutMs = positive(o.timeoutMs, DEFAULTS.imageMs);
        const href = typeof target === 'string' ? url(target) : '';
        if (!href) return Promise.resolve({ ok: false, value: null, error: 'path' });
        let img = null;
        return guarded(o, timeoutMs, function (finish) {
            img = new Image();
            img.onload = function () {
                const w = img.naturalWidth || img.width || 0;
                const h = img.naturalHeight || img.height || 0;
                if (w > MAX_IMAGE_SIDE || h > MAX_IMAGE_SIDE) finish(fail('size'));
                else finish({ ok: true, value: img, status: 200, error: '' });
            };
            img.onerror = function () { finish(fail('network')); };
            img.src = href;
        }, function (result) {
            if (!img) return;
            img.onload = null;
            img.onerror = null;
            if (!result.ok) img.src = '';
        }).then(function (r) {
            return { ok: r.ok, value: r.value, error: r.error };
        });
    }

    SG.net = { url: url, paths: paths, json: json, image: image };
})(typeof window !== 'undefined' ? window : globalThis);
```

- [ ] **Step 5: Run the suite and see it pass**

Run: `node scripts/test-aura-saga-dom.mjs`

Expected: exit code 0 and 4 lines that start with `PASS`.

- [ ] **Step 6: Add the Go guards for DOM modules**

`TestAuraSagaDomModules` checks header, size, forbidden calls and the seams; `TestAuraSagaClassPrefix` checks that every class name starts with `sg-`. The guards read comments too, so a forbidden name may not appear in a comment either. Apply the diff with `git apply` (save the block to a file outside the repository first). If it does not apply because the file has changed since this plan was written, make the same edits by hand.

```diff
diff --git a/ui/desktop_aura_saga_test.go b/ui/desktop_aura_saga_test.go
index 9ee1a9e10..6cd86ba0e 100644
--- a/ui/desktop_aura_saga_test.go
+++ b/ui/desktop_aura_saga_test.go
@@ -6,6 +6,7 @@ import (
 	"path/filepath"
 	"regexp"
 	"sort"
+	"strconv"
 	"strings"
 	"testing"
 )
@@ -194,3 +195,381 @@ func TestAuraSagaProbeLocaleFolder(t *testing.T) {
 		}
 	}
 }
+
+// ---- P2 guards (contract section 12.2): DOM module rules, seams and the class prefix ----------------------------------
+
+const auraSagaDomLineLimit = 700
+
+var auraSagaDomHeaderRE = regexp.MustCompile(`^/\* AuraSaga ([a-z0-9-]+): \S.*\. DOM\. \*/$`)
+
+type auraSagaDomRule struct {
+	name   string
+	re     *regexp.Regexp
+	owners []string // modules that may contain the construct; empty means nobody
+}
+
+// Forbidden in every module, core and DOM. They match the text anywhere on a line (comments included), like scanDom
+// of scripts/aura-saga-test-kit.mjs.
+var auraSagaDomForbidden = []auraSagaDomRule{
+	{name: ".innerHTML", re: regexp.MustCompile(`\.innerHTML\b`)},
+	{name: "outerHTML", re: regexp.MustCompile(`outerHTML`)},
+	{name: "insertAdjacentHTML", re: regexp.MustCompile(`insertAdjacentHTML`)},
+	{name: "document.write", re: regexp.MustCompile(`\bdocument\s*\.\s*write\b`)},
+	{name: "eval(", re: regexp.MustCompile(`\beval\s*\(`)},
+	{name: "new Function", re: regexp.MustCompile(`\bnew\s+Function\b`)},
+	{name: "import(", re: regexp.MustCompile(`\bimport\s*\(`)},
+	{name: "XMLHttpRequest", re: regexp.MustCompile(`XMLHttpRequest`)},
+	{name: "http://", re: regexp.MustCompile(`http://`)},
+	{name: "https://", re: regexp.MustCompile(`https://`)},
+}
+
+// Seams: a construct may appear only in the listed module(s).
+var auraSagaDomSeams = []auraSagaDomRule{
+	{name: "fetch(", re: regexp.MustCompile(`\bfetch\s*\(`), owners: []string{"net"}},
+	{name: "new Image", re: regexp.MustCompile(`\bnew\s+Image\b`), owners: []string{"net"}},
+	{name: "localStorage", re: regexp.MustCompile(`\blocalStorage\b`), owners: []string{"save"}},
+	{name: "AudioContext", re: regexp.MustCompile(`AudioContext`), owners: []string{"audio"}},
+	{name: "document.", re: regexp.MustCompile(`\bdocument\s*\.`), owners: []string{"kit"}},
+	{name: "setTimeout", re: regexp.MustCompile(`\bsetTimeout\b`), owners: []string{"kit"}},
+	{name: "setInterval", re: regexp.MustCompile(`\bsetInterval\b`), owners: []string{"kit"}},
+	{name: "requestAnimationFrame", re: regexp.MustCompile(`\brequestAnimationFrame\b`), owners: []string{"kit"}},
+	{name: "performance.now", re: regexp.MustCompile(`\bperformance\s*\.\s*now\b`), owners: []string{"kit"}},
+	{name: "Date.now(", re: regexp.MustCompile(`\bDate\.now\s*\(`), owners: []string{"kit"}},
+	{name: "Math.random(", re: regexp.MustCompile(`\bMath\.random\s*\(`), owners: []string{"kit"}},
+	{name: "matchMedia", re: regexp.MustCompile(`\bmatchMedia\b`), owners: []string{"kit"}},
+	{name: "ResizeObserver", re: regexp.MustCompile(`\bResizeObserver\b`), owners: []string{"kit"}},
+	{name: "Intl.", re: regexp.MustCompile(`\bIntl\s*\.`), owners: []string{"kit"}},
+}
+
+func auraSagaDomSplitLines(src string) []string {
+	src = strings.ReplaceAll(src, "\r\n", "\n")
+	lines := strings.Split(src, "\n")
+	if len(lines) > 0 && lines[len(lines)-1] == "" {
+		lines = lines[:len(lines)-1]
+	}
+	return lines
+}
+
+// auraSagaDomScan returns the problems of one module file. kind "dom" adds the header, loader line and size rules;
+// the forbidden constructs and the seams apply to every module.
+func auraSagaDomScan(module, kind, src string) []string {
+	var out []string
+	lines := auraSagaDomSplitLines(src)
+	if kind == "dom" {
+		first := ""
+		if len(lines) > 0 {
+			first = strings.TrimRight(lines[0], " \t")
+		}
+		if hm := auraSagaDomHeaderRE.FindStringSubmatch(first); hm == nil || hm[1] != module {
+			out = append(out, module+".js:1 header must be /* AuraSaga "+module+": <summary>. DOM. */")
+		}
+		last := len(lines) - 1
+		for last > 0 && strings.TrimSpace(lines[last]) == "" {
+			last--
+		}
+		if last < 0 || strings.TrimSpace(lines[last]) != auraSagaLoaderLine {
+			out = append(out, module+".js: last line must be "+auraSagaLoaderLine)
+		}
+		if len(lines) >= auraSagaDomLineLimit {
+			out = append(out, module+".js has "+strconv.Itoa(len(lines))+" lines, the limit is below "+strconv.Itoa(auraSagaDomLineLimit))
+		}
+	}
+	for i, line := range lines {
+		if strings.TrimSpace(line) == auraSagaLoaderLine {
+			continue
+		}
+		at := module + ".js:" + strconv.Itoa(i+1)
+		for _, f := range auraSagaDomForbidden {
+			if f.re.MatchString(line) {
+				out = append(out, at+" forbidden "+f.name)
+			}
+		}
+		for _, s := range auraSagaDomSeams {
+			if !s.re.MatchString(line) {
+				continue
+			}
+			allowed := false
+			for _, owner := range s.owners {
+				if owner == module {
+					allowed = true
+				}
+			}
+			if !allowed {
+				out = append(out, at+" "+s.name+" is only allowed in "+strings.Join(s.owners, ", "))
+			}
+		}
+	}
+	return out
+}
+
+func TestAuraSagaDomModules(t *testing.T) {
+	t.Run("rules catch violations and pass clean code", func(t *testing.T) {
+		clean := "/* AuraSaga demo: a demo. DOM. */\n(function (root) {\n    'use strict';\n    const k = SG.kit.el('div', 'sg-x');\n" + auraSagaLoaderLine + "\n"
+		if got := auraSagaDomScan("demo", "dom", clean); len(got) != 0 {
+			t.Fatalf("clean sample reported %v", got)
+		}
+		empty := "/* AuraSaga demo: a stub. DOM. */\n(function (root) {\n    'use strict';\n    SG.demo = {};\n" + auraSagaLoaderLine + "\n"
+		if got := auraSagaDomScan("demo", "dom", empty); len(got) != 0 {
+			t.Fatalf("stub sample reported %v", got)
+		}
+		bad := "/* AuraSaga other: wrong name. DOM. */\nx.innerHTML = 1; fetch('/a'); document.title = 1; new Image(); localStorage.a; Intl.NumberFormat; setTimeout(f, 1);\n"
+		got := strings.Join(auraSagaDomScan("demo", "dom", bad), "\n")
+		for _, want := range []string{"header must be", "last line must be", "forbidden .innerHTML", "fetch( is only allowed in net", "document. is only allowed in kit",
+			"new Image is only allowed in net", "localStorage is only allowed in save", "Intl. is only allowed in kit", "setTimeout is only allowed in kit"} {
+			if !strings.Contains(got, want) {
+				t.Errorf("bad sample: missing report %q in\n%s", want, got)
+			}
+		}
+		if got := auraSagaDomScan("net", "dom", "/* AuraSaga net: n. DOM. */\nfetch('/a'); new Image();\n"+auraSagaLoaderLine+"\n"); len(got) != 0 {
+			t.Errorf("net may fetch and load images, got %v", got)
+		}
+		if got := auraSagaDomScan("kit", "dom", "/* AuraSaga kit: k. DOM. */\nconst a = document.body; setTimeout(f, 1); Intl.DateTimeFormat; requestAnimationFrame(f);\n"+auraSagaLoaderLine+"\n"); len(got) != 0 {
+			t.Errorf("kit may use the browser globals, got %v", got)
+		}
+	})
+
+	dom := 0
+	for _, m := range loadAuraSagaManifest(t).Modules {
+		raw, err := os.ReadFile(filepath.Join(auraSagaModuleDir, m.File))
+		if err != nil {
+			t.Errorf("module %s: %v", m.File, err)
+			continue
+		}
+		if m.Kind == "dom" {
+			dom++
+		}
+		for _, problem := range auraSagaDomScan(strings.TrimSuffix(m.File, ".js"), m.Kind, string(raw)) {
+			t.Error(problem)
+		}
+	}
+	if dom == 0 {
+		t.Error("assets/aura-saga/modules.json has no dom module")
+	}
+}
+
+// ---- class prefix -------------------------------------------------------------------------------------------------------
+
+var (
+	auraSagaDomElCallRE    = regexp.MustCompile("(?m)(?:\\bkit\\.el|(?:^|[^.\\w$])el)\\s*\\(")
+	auraSagaDomClassListRE = regexp.MustCompile(`\bclassList\s*\.\s*(add|remove|toggle|contains|replace)\s*\(`)
+	auraSagaDomClassNameRE = regexp.MustCompile(`\bclassName\s*\+?=`)
+)
+
+func auraSagaDomIsWord(c byte) bool {
+	return c == '_' || c == '$' || (c >= '0' && c <= '9') || (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z')
+}
+
+// auraSagaDomSkipString returns the index after the string literal that starts at src[i] (a quote character). A template
+// literal ends at its closing backtick; ${...} parts are skipped as part of it.
+func auraSagaDomSkipString(src string, i int) int {
+	quote := src[i]
+	depth := 0
+	for j := i + 1; j < len(src); j++ {
+		c := src[j]
+		switch {
+		case c == '\\':
+			j++
+		case quote == '`' && c == '$' && j+1 < len(src) && src[j+1] == '{':
+			depth++
+			j++
+		case quote == '`' && depth > 0 && c == '}':
+			depth--
+		case c == quote && depth == 0:
+			return j + 1
+		case c == '\n' && quote != '`':
+			return j
+		}
+	}
+	return len(src)
+}
+
+// auraSagaDomArgs splits the arguments of the call whose '(' is at src[open], at top-level commas.
+func auraSagaDomArgs(src string, open int) []string {
+	var args []string
+	depth := 0
+	start := open + 1
+	for i := open; i < len(src); i++ {
+		c := src[i]
+		switch c {
+		case '\'', '"', '`':
+			i = auraSagaDomSkipString(src, i) - 1
+		case '(', '[', '{':
+			depth++
+		case ')', ']', '}':
+			depth--
+			if depth == 0 {
+				if tail := strings.TrimSpace(src[start:i]); tail != "" || len(args) > 0 {
+					args = append(args, tail)
+				}
+				return args
+			}
+		case ',':
+			if depth == 1 {
+				args = append(args, strings.TrimSpace(src[start:i]))
+				start = i + 1
+			}
+		}
+	}
+	return args
+}
+
+// auraSagaDomClassLiterals returns the string literals of an expression that can be class names: a literal counts when it
+// starts the expression or follows ? : , or a ( that is not a call. Comparisons (=== 'x'), indexes and the tail of a
+// concatenation (a + 'x') are skipped. A template literal counts up to its first ${.
+func auraSagaDomClassLiterals(expr string) []string {
+	var out []string
+	for i := 0; i < len(expr); i++ {
+		c := expr[i]
+		if c != '\'' && c != '"' && c != '`' {
+			continue
+		}
+		end := auraSagaDomSkipString(expr, i)
+		body := expr[i+1 : max(i+1, end-1)]
+		if c == '`' {
+			if cut := strings.Index(body, "${"); cut >= 0 {
+				body = body[:cut]
+			}
+		}
+		p := i - 1
+		for p >= 0 && (expr[p] == ' ' || expr[p] == '\t' || expr[p] == '\n') {
+			p--
+		}
+		counts := p < 0 || expr[p] == '?' || expr[p] == ':' || expr[p] == ','
+		if p >= 0 && expr[p] == '(' {
+			q := p - 1
+			for q >= 0 && expr[q] == ' ' {
+				q--
+			}
+			counts = q < 0 || !auraSagaDomIsWord(expr[q])
+		}
+		if counts {
+			out = append(out, body)
+		}
+		i = end - 1
+	}
+	return out
+}
+
+// auraSagaDomStatement returns the source text from i to the end of the statement (a ; or a newline outside brackets).
+func auraSagaDomStatement(src string, i int) string {
+	depth := 0
+	for j := i; j < len(src); j++ {
+		c := src[j]
+		switch c {
+		case '\'', '"', '`':
+			j = auraSagaDomSkipString(src, j) - 1
+		case '(', '[', '{':
+			depth++
+		case ')', ']', '}':
+			depth--
+			if depth < 0 {
+				return src[i:j]
+			}
+		case ';', '\n':
+			if depth <= 0 {
+				return src[i:j]
+			}
+		}
+	}
+	return src[i:]
+}
+
+// auraSagaDomClassProblems lists every class literal in src that does not start with sg-.
+func auraSagaDomClassProblems(file, src string) []string {
+	src = strings.ReplaceAll(src, "\r\n", "\n")
+	var out []string
+	check := func(at int, expr string) {
+		for _, lit := range auraSagaDomClassLiterals(expr) {
+			for _, token := range strings.Fields(lit) {
+				if !strings.HasPrefix(token, "sg-") {
+					out = append(out, file+":"+strconv.Itoa(1+strings.Count(src[:at], "\n"))+" class "+strconv.Quote(token)+" does not start with sg-")
+				}
+			}
+		}
+	}
+	for _, loc := range auraSagaDomElCallRE.FindAllStringIndex(src, -1) {
+		args := auraSagaDomArgs(src, loc[1]-1)
+		if len(args) >= 2 {
+			check(loc[0], args[1])
+		}
+	}
+	for _, loc := range auraSagaDomClassListRE.FindAllStringSubmatchIndex(src, -1) {
+		method := src[loc[2]:loc[3]]
+		args := auraSagaDomArgs(src, loc[1]-1)
+		limit := len(args)
+		if method == "toggle" && limit > 1 {
+			limit = 1
+		}
+		if method == "replace" && limit > 2 {
+			limit = 2
+		}
+		for _, arg := range args[:limit] {
+			check(loc[0], arg)
+		}
+	}
+	for _, loc := range auraSagaDomClassNameRE.FindAllStringIndex(src, -1) {
+		if loc[1] < len(src) && src[loc[1]] == '=' {
+			continue // className == x, a comparison
+		}
+		check(loc[0], auraSagaDomStatement(src, loc[1]))
+	}
+	return out
+}
+
+func TestAuraSagaClassPrefix(t *testing.T) {
+	t.Run("finder catches bad literals and accepts the call forms", func(t *testing.T) {
+		good := []string{
+			"",
+			"const a = kit.el('div', 'sg-app');",
+			"const a = SG.kit.el(tag, 'sg-chip sg-chip--cand', label);",
+			"const a = el('span', `sg-meter sg-meter--${kind}`);",
+			"const a = kit.el('div', on ? 'sg-a' : 'sg-b');",
+			"const a = kit.el('div', 'sg-verb--' + name);",
+			"const a = kit.el('div', cls);",
+			"node.classList.add('sg-a', 'sg-b');",
+			"node.classList.toggle('sg-x', mode === 'beat');",
+			"node.classList.toggle('sg-x', f('a', 'b'));",
+			"node.classList.remove(prefix + 'x');",
+			"node.className = 'sg-a ' + (on ? 'sg-b' : '');",
+			"node.className += ' sg-y';",
+			"if (node.className === 'beat') return;",
+			"const m = kit.el('div', 'sg-m'); m.classList.contains('sg-m');",
+		}
+		for _, src := range good {
+			if got := auraSagaDomClassProblems("good.js", src); len(got) != 0 {
+				t.Errorf("good sample %q reported %v", src, got)
+			}
+		}
+		bad := map[string]string{
+			"kit.el('div', 'chip')":                       "chip",
+			"SG.kit.el('div', 'sg-a b')":                  "b",
+			"el('div', on ? 'sg-a' : 'plain', 'text')":    "plain",
+			"el('div', `meter ${kind}`)":                  "meter",
+			"node.classList.add('sg-a', 'oops')":          "oops",
+			"node.classList.remove('x')":                  "x",
+			"node.classList.toggle('x', true)":            "x",
+			"node.classList.replace('sg-a', 'b')":         "b",
+			"node.className = 'wide'":                     "wide",
+			"node.className += ' narrow'":                 "narrow",
+			"x.classList.contains('active')":              "active",
+			"node.className = on ? 'sg-ok' : 'off';\nfoo": "off",
+		}
+		for src, token := range bad {
+			got := strings.Join(auraSagaDomClassProblems("bad.js", src), "\n")
+			if !strings.Contains(got, strconv.Quote(token)) {
+				t.Errorf("bad sample %q: expected a report for %q, got %q", src, token, got)
+			}
+		}
+	})
+
+	for _, m := range loadAuraSagaManifest(t).Modules {
+		raw, err := os.ReadFile(filepath.Join(auraSagaModuleDir, m.File))
+		if err != nil {
+			t.Errorf("module %s: %v", m.File, err)
+			continue
+		}
+		for _, problem := range auraSagaDomClassProblems(m.File, string(raw)) {
+			t.Error(problem)
+		}
+	}
+}
```

- [ ] **Step 7: Run the whole AuraSaga chain and the Go guards**

Run: `npm run test:aura-saga`

Expected: exit code 0 and 240 lines that start with `PASS`.

Run: `go test ./ui -run "(?i)(AuraSaga)" -count=1`

Expected: exit code 0. The output ends with a line that starts with `ok` and names `aurago/ui`.

- [ ] **Step 8: Commit**

Run the graph check of section 0 first. `git diff --cached --name-only` must list only files of this task.

```bash
git add ui/js/desktop/apps/aura-saga/kit.js ui/js/desktop/apps/aura-saga/net.js scripts/aura-saga-dom-kit.mjs scripts/test-aura-saga-dom.mjs ui/desktop_aura_saga_test.go
git diff --cached --name-only
git commit -m "feat(aura-saga): kit and net seams, fake browser, DOM guards" -m "Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>" -- ui/js/desktop/apps/aura-saga/kit.js ui/js/desktop/apps/aura-saga/net.js scripts/aura-saga-dom-kit.mjs scripts/test-aura-saga-dom.mjs ui/desktop_aura_saga_test.go
```
