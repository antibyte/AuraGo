// The phone booth: the output line and its router, the muted WebRTC element,
// start({ noTakeover }) with error codes, the exchange tones, the call with
// every way it can end, and the booth itself. Web Audio is a small double that
// records the graph.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');

class Param {
    constructor(value = 0) { this.value = value; this.events = []; }
    setValueAtTime(v, t) { this.events.push(['set', v, t]); }
    linearRampToValueAtTime(v, t) { this.events.push(['ramp', v, t]); }
    cancelScheduledValues() { }
}
class Node {
    constructor(context, kind) { Object.assign(this, { context, kind, out: new Set() }); }
    connect(to) { this.out.add(to); return to; }
    disconnect(to) {
        if (to === undefined) return this.out.clear();
        if (!this.out.delete(to)) throw new Error('not connected');
    }
}
class Context {
    constructor(sampleRate = 48000) {
        Object.assign(this, { sampleRate, currentTime: 1, state: 'suspended', nodes: [] });
        this.destination = this.node('destination');
    }
    node(kind, params = {}) {
        const node = Object.assign(new Node(this, kind), params);
        this.nodes.push(node);
        return node;
    }
    source(kind, params) {
        return this.node(kind, Object.assign({ started: null, stopped: null, start(at = 0) { this.started = at; }, stop(at = 0) { this.stopped = at; } }, params));
    }
    createGain() { return this.node('gain', { gain: new Param(1) }); }
    createBiquadFilter() { return this.node('biquad', { frequency: new Param(350), Q: new Param(1), gain: new Param(0) }); }
    createWaveShaper() { return this.node('shaper'); }
    createDynamicsCompressor() { return this.node('compressor', { threshold: new Param(), knee: new Param(), ratio: new Param(), attack: new Param(), release: new Param() }); }
    createAnalyser() { return this.node('analyser', { getFloatTimeDomainData(b) { b.fill(0.2); } }); }
    createMediaStreamSource() { return this.node('stream'); }
    createBufferSource() { return this.source('bufferSource', { buffer: null, loop: false }); }
    createOscillator() { return this.source('oscillator', { frequency: new Param(440), setPeriodicWave() { } }); }
    createPeriodicWave() { return {}; }
    createBuffer(channels, length, sampleRate) {
        const data = new Float32Array(length);
        return { length, sampleRate, getChannelData: () => data };
    }
    resume() { return Promise.resolve(); }
    close() { this.state = 'closed'; return Promise.resolve(); }
    edges() { return this.nodes.flatMap(n => [...n.out].map(to => this.nodes.indexOf(n) + '>' + (to instanceof Param ? 'param' : this.nodes.indexOf(to)))).sort(); }
    running() { return this.nodes.filter(n => n.start && n.started !== null && n.stopped === null); }
}

function page(extra = {}) {
    const window = Object.assign(new EventTarget(), { setTimeout, clearTimeout, console: { warn() { }, error() { } }, AuraRealtimeProviders: {} }, extra.window);
    const context = vm.createContext(Object.assign({ window, EventTarget, Event, CustomEvent, setTimeout, clearTimeout, Float32Array, Int16Array, Uint8Array, Math }, extra.globals));
    const load = path => vm.runInContext(read(path), context, { filename: path });
    return { window, context, load };
}

// --- router and line ---------------------------------------------------------
{
    const { window, load } = page();
    load('ui/js/realtime-speech/provider-common.js');
    load('ui/js/realtime-speech/phone-line.js');
    const out = window.AuraRealtimeAudioOutput, line = window.AuraRealtimePhoneLine;
    let changes = 0;
    out.addEventListener('linechange', () => changes++);

    const context = new Context();
    const input = out.destination(context, 0);
    const clean = context.edges();
    assert.deepEqual([...input.out], [context.destination]);

    out.setLine(line);
    out.setLine(line);
    assert.equal(changes, 1, 'setting the same line again does nothing');
    assert.ok(!input.out.has(context.destination) && input.out.size === 1, 'the voice goes through the line only');
    assert.equal(context.running().length, 2, 'noise and hum run');
    const filters = context.nodes.filter(n => n.kind === 'biquad');
    const order = type => 12 * filters.filter(f => f.type === type && f.frequency.value > 100).length;
    assert.ok(order('highpass') >= 24 && order('lowpass') >= 24, 'steep band edges');

    out.setLine(null);
    assert.deepEqual(context.edges(), clean, 'without a line the graph is the old one, edge for edge');
    assert.equal(context.running().length, 0, 'nothing keeps running');

    // Server headset: the line sits in front of the tap.
    const bridged = new Context();
    const tap = bridged.node('tap');
    out.destination(bridged, 0);
    const entry = [...out.entries].find(e => e.context === bridged);
    entry.tap = tap;
    out.setLine(line);
    out.setBridge({ sendOutput() { }, flush() { } });
    await new Promise(r => setTimeout(r, 0));
    assert.ok(!entry.input.out.has(tap) && !entry.input.out.has(bridged.destination));
    assert.ok(bridged.nodes.some(n => n.out.has(tap) && n.kind === 'gain'), 'the line ends in the headset tap');
    assert.equal(bridged.running().length, 2, 'two re-routes leave one line');
    out.setLine(null);
    await new Promise(r => setTimeout(r, 0));
    assert.deepEqual([...entry.input.out], [tap]);
    assert.equal(bridged.running().length, 0);
    out.setBridge(null);

    // The WebRTC tap is silent without a line and audible with one.
    const rtc = new Context();
    const silentInput = out.destination(rtc, 0, { localSilent: true });
    const [mute] = silentInput.out;
    assert.equal(mute.gain.value, 0);
    out.setLine(line);
    assert.ok(!silentInput.out.has(mute));
    out.setLine(null);
    assert.deepEqual([...silentInput.out], [mute]);

    // A running context fades the input around the swap.
    const live = new Context();
    live.state = 'running';
    const liveInput = out.destination(live, 0);
    out.setLine(line);
    assert.deepEqual([...liveInput.out], [live.destination], 'nothing is cut before the fade');
    assert.deepEqual(liveInput.gain.events.at(-1).slice(0, 2), ['ramp', 0]);
    out.setLine(null);
    out.setLine(line);
    await new Promise(r => setTimeout(r, 60));
    assert.equal(live.running().length, 2, 'the pending swap applies the newest line once');
    assert.deepEqual(liveInput.gain.events.at(-1).slice(0, 2), ['ramp', 1]);
    out.release(live);
    assert.equal(live.running().length, 0, 'release stops the line');

    out.setLine(() => { throw new Error('broken'); });
    assert.deepEqual([...input.out], [context.destination], 'a failing line leaves the voice clean');
    out.setLine(null);
}

// --- the WebRTC element -------------------------------------------------------
{
    let audioContext;
    const { window, load } = page({ window: { AudioContext: class extends Context { constructor() { super(); this.state = 'running'; audioContext = this; } } } });
    load('ui/js/realtime-speech/provider-common.js');
    load('ui/js/realtime-speech/provider-openai.js');
    const out = window.AuraRealtimeAudioOutput;
    const adapter = new window.AuraRealtimeProviders.openai({});
    out.addEventListener('linechange', adapter.onOutputMode);
    const audio = adapter.remoteAudio = { muted: false, paused: false, ended: false, volume: 1 };
    const passThrough = (context, from, to) => { from.connect(to); return () => from.disconnect(to); };

    adapter.attachOutputTap({});
    assert.equal(audio.muted, false);
    out.setLine(passThrough);
    assert.equal(audio.muted, true, 'the element is silent while the line plays');
    assert.ok(adapter.getOutputLevel() > 0, 'the speech level survives the mute');
    out.setLine(null);
    assert.equal(audio.muted, false);
    audio.muted = true;
    assert.equal(adapter.getOutputLevel(), 0, 'any other mute still reads as silence');

    audio.muted = false;
    out.setLine(passThrough);
    audioContext.state = 'suspended';
    audioContext.onstatechange();
    assert.equal(audio.muted, false, 'a tap that cannot play must not mute the call');
    out.setLine(null);

    // Speaking over the agent pauses the element; its next answer plays again.
    audio.pause = () => { audio.paused = true; };
    audio.play = async () => { audio.paused = false; };
    adapter.interruptOutput();
    assert.equal(audio.paused, true);
    adapter.handleEvent({ type: 'response.created' });
    assert.equal(audio.paused, false, 'the answer after an interruption is heard');
}

// --- start({ noTakeover }) and error codes ------------------------------------
{
    let status = 409, micError = null, peerAlive = true, sessions = 0, deleted = 0, micOpen = false, hold = null, holdSession = null;
    const reply = (code, body) => ({ ok: code < 300, status: code, headers: { get: () => 'application/json' }, json: async () => body });
    const fetch = async (url, options = {}) => {
        if (url.endsWith('/config')) return reply(200, { enabled: true, default_profile: 'p', profiles: [{ id: 'p', enabled: true, provider: 'fake', api_key_set: true }] });
        if (url.endsWith('/catalog')) return reply(200, {});
        if (options.method === 'DELETE') deleted++;
        if (url.endsWith('/sessions') && options.method === 'POST') {
            sessions++;
            await holdSession;
            if (status === 409 && !JSON.parse(options.body).takeover) return reply(409, { error: 'another microphone session is active', active_session_id: 'rts-other', takeover_available: true });
            return reply(200, { session_id: 'rts-mine' });
        }
        return reply(200, {});
    };
    class Gate extends EventTarget {
        async start() { await hold; if (micError) throw micError; micOpen = true; }
        async stop() { micOpen = false; }
        setMuted() { }
    }
    const { window, load } = page({
        window: { AuraRealtimeAudio: { constants: {}, RealtimeAudioGate: Gate }, addEventListener() { } },
        globals: { fetch, localStorage: { getItem: () => '', setItem() { } } },
    });
    load('ui/js/realtime-speech/provider-common.js');
    class Fake extends window.AuraRealtimeProviderCommon.ProviderAdapter {
        async connect(o) { const r = await o.createSession({}); this.connected = true; return r; }
        async close() { }
    }
    window.AuraRealtimeProviders.fake = Fake;
    load('ui/js/realtime-speech/core.js');
    const runtime = window.AuraRealtimeSpeech, codes = [];
    let dialogs = 0;
    runtime.confirmTakeover = async () => { dialogs++; return false; };
    runtime.probeActiveSession = async () => peerAlive;
    runtime.addEventListener('state', e => { if (e.detail.state === 'error') codes.push(e.detail.code); });
    const rejects = (options, code) => assert.rejects(runtime.start(options), error => error.code === code);

    await rejects({ noTakeover: true }, 'session_busy');
    assert.equal(dialogs, 0, 'noTakeover never opens the dialog');
    assert.equal(codes.at(-1), 'session_busy');
    assert.equal(runtime.state, 'error');
    await rejects({}, 'session_busy');
    assert.equal(dialogs, 1, 'other callers are still asked');

    peerAlive = false;
    await runtime.start({ noTakeover: true });
    assert.equal(runtime.sessionId, 'rts-mine', 'a stale session is taken over silently');
    const before = sessions;
    await rejects({ noTakeover: true }, 'session_active');
    assert.equal(sessions, before);
    assert.equal(runtime.sessionId, 'rts-mine', 'the running session is left alone');
    await runtime.start({});
    await runtime.stop();

    // A DOMException has a numeric read-only code; the string code must win.
    status = 200;
    micError = new DOMException('denied', 'NotAllowedError');
    await rejects({ noTakeover: true }, 'mic_denied');
    assert.equal(codes.at(-1), 'mic_denied');
    micError = null;

    // Hanging up while the microphone prompt or the server still waits.
    const tick = () => new Promise(r => setTimeout(r, 10));
    let release;
    hold = new Promise(r => { release = r; });
    const before2 = sessions;
    let pending = rejects({ noTakeover: true }, 'cancelled');
    await tick();
    await runtime.stop();
    release();
    await pending;
    assert.equal(micOpen, false, 'a microphone granted after hang-up is closed again');
    assert.equal(sessions, before2, 'no server session is created');
    assert.equal(runtime.state, 'idle');

    hold = null;
    holdSession = new Promise(r => { release = r; });
    const deletedBefore = deleted;
    pending = rejects({ noTakeover: true }, 'cancelled');
    await tick();
    await runtime.stop();
    release();
    await pending;
    assert.equal(deleted, deletedBefore + 1, 'a session created after hang-up is ended');
    assert.equal(runtime.sessionId, '');
    assert.equal(micOpen, false);
    assert.equal(runtime.state, 'idle');
}

// --- exchange tones -----------------------------------------------------------
{
    const { window, load } = page({ window: { SysWorld: {} } });
    load('ui/js/desktop/apps/sysworld-phone-tones.js');
    const context = new Context(48000);
    const tones = window.SysWorld.createPhoneTones(context, context.destination);
    const last = () => context.nodes.filter(n => n.start).at(-1);
    const tone = (data, from, seconds) => {
        const length = Math.round(seconds * 48000), start = Math.round(from * 48000);
        let crossings = 0, peak = 0;
        for (let i = start + 1; i < start + length; i++) {
            if ((data[i] >= 0) !== (data[i - 1] >= 0)) crossings++;
            peak = Math.max(peak, Math.abs(data[i]));
        }
        return { hz: peak ? crossings / 2 / seconds : 0, peak };
    };
    const near = (value, expected) => assert.ok(Math.abs(value - expected) <= expected * 0.01, value + ' != ' + expected);

    const at = tones.dial();
    assert.ok(at >= context.currentTime);
    assert.equal(last().frequency.value, 425);
    const dial = last();

    tones.ring();
    assert.notEqual(dial.stopped, null, 'one exchange tone at a time');
    let data = last().buffer.getChannelData(0);
    assert.ok(last().loop && data.length === 5 * 48000 && data[0] === 0);
    near(tone(data, 0.1, 0.8).hz, 425);
    assert.equal(tone(data, 1.001, 3.99).peak, 0);

    tones.busy();
    data = last().buffer.getChannelData(0);
    assert.equal(data.length, Math.round(0.96 * 48000));
    near(tone(data, 0.05, 0.4).hz, 425);
    assert.equal(tone(data, 0.481, 0.47).peak, 0);

    tones.none();
    data = last().buffer.getChannelData(0);
    assert.equal(data.length, 1.5 * 48000);
    [950, 1400, 1800].forEach((hz, i) => near(tone(data, i * 0.33 + 0.02, 0.29).hz, hz));
    assert.equal(tone(data, 0.991, 0.5).peak, 0);

    tones.click();
    data = last().buffer.getChannelData(0);
    assert.ok(data.length < 2400 && data[0] === 0 && data.at(-1) === 0);

    const first = tones.key('5'), second = tones.key('#');
    assert.ok(second >= first + 0.15, 'keys queue up');
    data = last().buffer.getChannelData(0);
    for (const [hz, present] of [[941, true], [1477, true], [852, false], [1336, false]]) {
        let re = 0, im = 0;
        data.forEach((v, i) => { re += v * Math.cos(2 * Math.PI * hz * i / 48000); im += v * Math.sin(2 * Math.PI * hz * i / 48000); });
        assert.equal(2 * Math.hypot(re, im) / data.length > 0.04, present, 'DTMF # at ' + hz);
    }
    assert.equal(tones.key('x'), null);

    tones.busy();
    const busy = last();
    context.currentTime += 1;
    tones.stop();
    assert.equal(busy.stopped, context.currentTime + 0.01, 'stop fades for 10 ms');
    assert.equal(context.running().length, 0);
}

// --- the call from the booth ---------------------------------------------------
// A tiny page: elements, a hand-driven clock and a Live Speech runtime that
// counts what is open. Every way out must leave nothing behind.
class Element {
    constructor(tag = 'div') {
        Object.assign(this, { tag, children: [], parent: null, attributes: {}, listeners: new Map(), classes: new Set(), textContent: '', hidden: false });
        this.classList = {
            add: (...n) => n.forEach(c => this.classes.add(c)), remove: (...n) => n.forEach(c => this.classes.delete(c)),
            contains: c => this.classes.has(c), toggle: (c, on) => (on ? this.classes.add(c) : this.classes.delete(c)),
        };
    }
    set className(v) { this.classes = new Set(v.split(' ').filter(Boolean)); }
    get className() { return [...this.classes].join(' '); }
    append(...nodes) { nodes.forEach(n => { n.remove(); n.parent = this; this.children.push(n); }); }
    insertBefore(node, before) { node.parent = this; this.children.splice(this.children.indexOf(before), 0, node); }
    remove() { if (this.parent) this.parent.children.splice(this.parent.children.indexOf(this), 1); this.parent = null; }
    contains(node) { while (node) { if (node === this) return true; node = node.parent; } return false; }
    setAttribute(k, v) { this.attributes[k] = String(v); }
    closest() { return null; }
    focus() { }
    addEventListener(type, run) { if (!this.listeners.has(type)) this.listeners.set(type, new Set()); this.listeners.get(type).add(run); }
    removeEventListener(type, run) { this.listeners.get(type)?.delete(run); }
    dispatch(type, event = {}) {
        const full = Object.assign({ target: this, prevented: false, stopped: false, preventDefault() { this.prevented = true; }, stopPropagation() { this.stopped = true; } }, event);
        [...this.listeners.get(type) || []].forEach(run => run(full));
        return full;
    }
    listening() { return [...this.listeners.values()].reduce((n, set) => n + set.size, 0); }
    find(name) {
        if (this.classes.has(name)) return this;
        for (const child of this.children) { const hit = child.find(name); if (hit) return hit; }
        return null;
    }
}
const codeError = code => Object.assign(new Error(code || 'provider'), { code });

function booth(plan = {}) {
    const clock = { t: 1000, id: 0, timers: new Map() };
    const flush = async () => { for (let i = 0; i < 4; i++) await new Promise(r => setImmediate(r)); };
    const advance = async ms => {
        const end = clock.t + ms;
        for (;;) {
            await flush();
            const next = [...clock.timers].sort((a, b) => a[1].at - b[1].at || a[0] - b[0])[0];
            if (!next || next[1].at > end) break;
            clock.timers.delete(next[0]);
            clock.t = next[1].at;
            next[1].run();
        }
        clock.t = end;
        await flush();
    };
    const later = (run, ms) => { clock.timers.set(++clock.id, { run, at: clock.t + (ms || 0) }); return clock.id; };

    const contexts = [], lines = [], starts = [], opened = [];
    let micOpen = false, line = null;
    const runtimeListeners = new Set();
    class Runtime extends EventTarget {
        constructor() {
            super();
            Object.assign(this, { sessionId: '', adapter: null, audioGate: null, state: 'idle', muted: !!plan.muted, stops: 0,
                config: plan.config || { enabled: true, default_profile: 'b', profiles: [{ id: 'a', enabled: true, provider: 'x', api_key_set: true }, { id: 'b', enabled: true, provider: 'x', api_key_set: true }] } });
        }
        addEventListener(type, run) { runtimeListeners.add(run); super.addEventListener(type, run); }
        removeEventListener(type, run) { runtimeListeners.delete(run); super.removeEventListener(type, run); }
        emit(type, detail) { this.dispatchEvent(new CustomEvent(type, { detail })); }
        set(state, code = '') { this.state = state; this.emit('state', { state, code }); }
        async initialize() { if (plan.init) throw plan.init; }
        setMuted(m) { this.muted = !!m; this.audioGate?.setMuted(m); this.emit('mute', { muted: m }); }
        async start(options) {
            starts.push({ options, lineAtStart: line, mutedAtStart: this.muted });
            if (this.sessionId || this.adapter) throw codeError('session_active');
            this.state = 'connecting';
            await null;
            const open = () => {
                this.adapter = { level: .5, getOutputLevel() { return this.level; } };
                this.audioGate = { muted: false, setMuted(m) { this.muted = !!m; } };
                micOpen = true;
                return this.adapter;
            };
            let adapter = open();
            await new Promise(r => later(r, plan.delay ?? 400));
            // The runtime's own retry after a stale session ignores an earlier stop().
            if (plan.stubborn) adapter = open();
            if (this.adapter !== adapter) throw codeError('cancelled');
            if (plan.fail !== undefined) {
                this.adapter = this.audioGate = null;
                micOpen = false;
                this.set('error', plan.fail);
                throw codeError(plan.fail);
            }
            this.sessionId = 'mine';
            this.set('listening');
        }
        async stop() {
            this.stops++;
            await null;
            this.adapter = this.audioGate = null;
            this.sessionId = '';
            micOpen = false;
            this.set('idle');
        }
    }
    const runtime = new Runtime();
    if (plan.busyElsewhere) Object.assign(runtime, { sessionId: 'theirs', adapter: {}, state: 'listening' });
    const output = { setLine(l) { line = l; lines.push(l); } };
    const phoneLine = () => { };
    const root = new Element(), canvas = new Element('canvas');
    Object.assign(root, { clientWidth: 1366, clientHeight: 768 });
    root.append(canvas);
    const storage = new Map();
    const channels = { music: .6, effects: .8 };
    const city = { canvas, booth: false, duck: 0, phone: null, setBooth(on) { this.booth = on; if (!on) this.phone.hangUp(); }, setDuck(v) { this.duck = v; } };
    const windowTarget = new Element('window');
    const window = Object.assign(windowTarget, {
        setTimeout: later, clearTimeout: id => clock.timers.delete(id), isSecureContext: !plan.insecure,
        AudioContext: class extends Context { constructor() { super(); contexts.push(this); } },
        AuraRealtimeAudioOutput: output, AuraRealtimePhoneLine: phoneLine, SysWorld: {},
        AuraDesktopModules: {
            async loadAppScript(id) {
                if (plan.loadFails === id) throw new Error('404');
                if (id === 'live-speech') window.AuraRealtimeSpeech = runtime;
            },
        },
    });
    const vmContext = vm.createContext({
        window, console: { warn() { }, error() { } }, Math, Float32Array, performance: { now: () => clock.t },
        document: { createElement: tag => new Element(tag), activeElement: null, pointerLockElement: null },
        navigator: plan.noDevices ? {} : { mediaDevices: { getUserMedia() { } }, permissions: { query: async () => ({ state: 'prompt' }) } },
        localStorage: { getItem: k => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, String(v)), removeItem: k => storage.delete(k) },
    });
    for (const file of ['ui/js/desktop/apps/sysworld-phone-tones.js', 'ui/js/desktop/apps/sysworld-phone.js']) vm.runInContext(read(file), vmContext, { filename: file });
    const inst = {
        root, city, L: key => key, ctx: { openApp: id => opened.push(id) },
        sound: {
            enabled: () => true, stats: () => ({ volume: .34, channels: { ...channels } }),
            setChannel(k, v) { channels[k] = v; storage.set('aurago.desktop.sysworld.channels', JSON.stringify(channels)); },
        },
    };
    const phone = city.phone = window.SysWorld.createPhone(inst);
    const caption = () => root.find('sw-phone-words')?.textContent || '';
    const clean = async label => {
        await advance(20000);
        assert.equal(root.children.length, 1, label + ': no nodes left');
        assert.equal(root.classes.size, 0, label + ': no classes left');
        assert.equal(root.listening() + canvas.listening() + window.listening(), 0, label + ': no listeners left');
        assert.equal(runtimeListeners.size, 0, label + ': runtime listeners gone');
        assert.equal(clock.timers.size, 0, label + ': no timers left');
        contexts.forEach(c => { assert.equal(c.state, 'closed', label + ': tone context closed'); assert.equal(c.running().filter(n => n.loop || n.kind === 'oscillator').length, 0, label + ': silence'); });
        if (!plan.busyElsewhere) {
            assert.equal(micOpen, false, label + ': microphone closed');
            assert.equal(runtime.sessionId, '', label + ': no session');
            assert.equal(runtime.adapter, null, label + ': no adapter');
        }
        assert.equal(line, null, label + ': clean audio again');
        assert.equal(runtime.muted, !!plan.muted, label + ': mute as before');
        assert.equal(window.SysWorld.boothLine ?? null, null, label);
        assert.equal(city.booth, false, label);
        assert.equal(city.duck, 0, label);
        assert.equal(channels.music, .6, label + ': music back');
        assert.equal(storage.get('aurago.desktop.sysworld.channels'), undefined, label + ': the stored mix is untouched');
    };
    const lifted = () => { if (window.SysWorld.boothLine) window.SysWorld.boothLine.lifted = true; };
    // Start, lift the receiver as the booth does and run for ms.
    const call = async ms => { phone.start(); lifted(); await advance(ms); };
    return { phone, runtime, root, canvas, window, city, channels, contexts, starts, opened, lines, phoneLine, clock, advance, call, lifted, caption, clean, get line() { return line; }, get mic() { return micOpen; } };
}

// A whole call.
{
    const t = booth();
    t.phone.start();
    const state = t.window.SysWorld.boothLine;
    t.phone.start();
    assert.equal(t.contexts.length, 1, 'a second E changes nothing');
    assert.deepEqual([t.city.booth, t.city.duck, t.channels.music, t.mic], [true, .55, 0, false]);
    await t.advance(500);
    assert.equal(t.contexts[0].running().length, 0, 'no tone before the receiver is at the ear');
    state.lifted = true;
    await t.advance(300);
    assert.equal(t.contexts[0].running().length, 1, 'dial tone');
    assert.equal(t.starts.length, 0, 'the microphone is not asked for before dialling is done');
    await t.advance(2000);
    assert.equal(state.dialled, '247');
    assert.equal(state.state, 'ring');
    assert.equal(t.starts.length, 1);
    assert.deepEqual({ ...t.starts[0].options }, { surface: 'desktop', noTakeover: true, profileId: 'b', audioDevice: '' });
    assert.equal(t.starts[0].lineAtStart, t.phoneLine, 'the line is set before the first sound');
    assert.equal(t.starts[0].mutedAtStart, true, 'closed while it rings');
    const rang = t.clock.t;
    await t.advance(600);
    assert.equal(t.runtime.sessionId, 'mine');
    assert.equal(state.state, 'ring', 'at least one full ring');
    assert.equal(state.voice(), .5);
    while (state.state === 'ring') await t.advance(50);
    assert.equal(state.state, 'talk');
    assert.ok(state.since - rang >= 1900 && state.since > 0);
    assert.equal(t.runtime.muted, false);
    assert.equal(t.caption(), 'Connected. Just talk.');
    t.runtime.emit('transcript', { speaker: 'assistant', text: 'Hello there. The harbour is calm today.' });
    assert.equal(t.caption(), 'The harbour is calm today.');
    assert.equal(t.root.find('sw-phone-who').textContent, 'Agent: ');
    t.runtime.emit('transcript', { speaker: 'user', text: 'Thanks' });
    assert.equal(t.root.find('sw-phone-who').textContent, 'You: ');

    // Buttons and keys.
    const mute = t.root.find('sw-phone-mute');
    mute.dispatch('click');
    assert.deepEqual([t.runtime.muted, mute.attributes['aria-pressed'], mute.attributes['aria-label']], [true, 'true', 'Switch microphone on']);
    assert.equal(t.root.dispatch('keydown', { key: 'm', code: 'KeyM', target: t.canvas }).prevented, true);
    assert.equal(t.runtime.muted, false);
    t.runtime.setMuted(true);
    assert.equal(mute.attributes['aria-pressed'], 'true', 'a mute from elsewhere shows');
    t.runtime.setMuted(false);
    const captions = t.root.find('sw-phone-captions'), line = t.root.find('sw-phone-caption');
    captions.dispatch('click');
    assert.ok(line.classes.has('sw-phone-empty') && t.caption() === '');
    t.runtime.emit('repeat', {});
    assert.ok(!line.classes.has('sw-phone-empty'), 'trouble is told even without captions');
    captions.dispatch('click');

    assert.equal(t.root.dispatch('keydown', { code: 'ArrowLeft', key: 'ArrowLeft', target: t.canvas }).stopped, true);
    assert.equal(t.root.dispatch('keydown', { code: 'KeyW', key: 'w', target: t.canvas }).stopped, true, 'no walking on the phone');
    assert.equal(t.root.dispatch('keydown', { code: 'Escape', key: 'Escape', target: t.canvas }).stopped, false, 'the scene handles Escape itself');
    assert.ok(state.lookX > 0);
    t.canvas.dispatch('pointerdown', { pointerId: 1, clientX: 0, clientY: 0 });
    t.canvas.dispatch('pointermove', { pointerId: 1, clientX: 4000, clientY: -4000 });
    assert.deepEqual([state.lookX, state.lookY], [-.8, .3]);

    t.root.dispatch('keydown', { code: 'KeyE', key: 'e', target: mute });
    assert.equal(t.city.booth, false);
    await t.clean('hang up with E');
    assert.equal(t.runtime.stops, 1);
}

// Hanging up in every phase, also while the session is still being made.
for (const at of [0, 40, 400, 1000, 1500, 1800, 2200, 2500, 3000, 4000, 6000, 9000]) {
    for (const extra of [{ delay: 400 }, { delay: 3000 }, { delay: 3000, stubborn: true }, { muted: true }]) {
        const t = booth(extra);
        await t.call(at);
        t.phone.hangUp();
        t.phone.hangUp();
        await t.clean('hang up after ' + at + ' ms ' + JSON.stringify(extra));
    }
}

// Every way it can fail: one sentence, at most one button, nothing left open.
for (const [name, plan, sentence, button] of [
    ['insecure', { insecure: true }, /not secure/],
    ['no microphone API', { noDevices: true }, /not secure/],
    ['speech does not load', { loadFails: 'live-speech' }, /cannot be reached/],
    ['tones do not load', { loadFails: 'system-world-phone' }, /cannot be reached/],
    ['server offline', { init: new TypeError('fetch failed') }, /cannot be reached/],
    ['server error', { init: Object.assign(new Error('x'), { status: 502 }) }, /server has a problem/],
    ['rate limit', { init: Object.assign(new Error('x'), { status: 429 }) }, /Too many/],
    ['forbidden', { init: Object.assign(new Error('x'), { status: 403 }) }, /not allowed/],
    ['switched off', { config: { enabled: false } }, /switched off/, 'settings'],
    ['not set up', { config: { enabled: true, profiles: [] } }, /No number/, 'settings'],
    ['no key', { config: { enabled: true, profiles: [{ id: 'a', enabled: true, provider: 'x' }] } }, /no API key/, 'settings'],
    ['unknown provider', { fail: 'unsupported_provider' }, /No number/, 'settings'],
    ['busy here', { busyElsewhere: true }, /already talking/, 'open'],
    ['busy in another tab', { fail: 'session_busy' }, /already talking/],
    ['microphone refused', { fail: 'mic_denied' }, /may not use the microphone/],
    ['microphone missing', { fail: 'mic_missing' }, /no microphone/],
    ['microphone taken', { fail: 'mic_unavailable' }, /does not answer/],
    ['provider connect', { fail: '' }, /did not go through/],
]) {
    const t = booth(plan);
    await t.call(5000);
    assert.equal(t.window.SysWorld.boothLine.state, 'fail', name);
    assert.match(t.caption(), sentence, name);
    assert.ok(t.root.find('sw-phone-mute').hidden && t.root.find('sw-phone-hangup'), name);
    const action = t.root.find('sw-phone-action');
    assert.equal(!!action, !!button, name + ': button');
    if (button === 'settings') assert.equal(action.href, '/config#realtime_speech');
    if (button === 'open') { action.dispatch('click'); assert.deepEqual(t.opened, ['live-speech']); }
    assert.equal(t.mic, false, name);
    assert.equal(t.line, null, name);
    if (plan.busyElsewhere) assert.deepEqual([t.runtime.stops, t.runtime.sessionId], [0, 'theirs'], 'a call elsewhere is left alone');
    else assert.ok(t.runtime.state === 'idle', name + ': the runtime is reset');
    t.phone.hangUp();
    await t.clean(name);
    if (plan.busyElsewhere) assert.equal(t.runtime.sessionId, 'theirs');
}

// The other side ends the call.
for (const [name, end, sentence] of [
    ['connection lost', t => t.runtime.set('error', 'connection_lost'), /connection was lost/],
    ['provider error', t => t.runtime.set('error', 'provider_error'), /ended the call/],
    ['stopped elsewhere', t => { void t.runtime.stop(); }, /was ended/],
    ['taken over', t => t.runtime.emit('takeover', {}), /was ended/],
]) {
    const t = booth();
    await t.call(9000);
    const state = t.window.SysWorld.boothLine;
    assert.equal(state.state, 'talk', name);
    end(t);
    await t.advance(500);
    assert.equal(state.state, 'end', name);
    assert.match(t.caption(), sentence);
    assert.deepEqual([t.mic, t.line, t.city.booth], [false, null, true], name);
    await t.advance(2600);
    assert.equal(t.city.booth, false, name + ': the receiver goes back by itself');
    assert.match(t.caption(), sentence, 'the sentence stays a moment');
    assert.equal(t.root.find('sw-phone-row'), null);
    await t.clean(name);
}

// Page hidden, app closed, and ringing again right after a hang-up.
{
    let t = booth();
    await t.call(9000);
    t.window.dispatch('pagehide');
    await t.clean('page hidden');

    t = booth();
    await t.call(3000);
    t.phone.dispose();
    t.phone.start();
    await t.clean('disposed');

    t = booth({ delay: 3000 });
    await t.call(2800);
    t.phone.hangUp();
    await t.call(9000);
    assert.equal(t.window.SysWorld.boothLine.state, 'talk', 'the next call works');
    assert.equal(t.runtime.sessionId, 'mine');
    assert.equal(t.line, t.phoneLine);
    t.phone.hangUp();
    await t.clean('second call');
    assert.equal(t.lines.at(-1), null);
}

// --- captions: the last sentence, never too long ------------------------------
{
    const { window, load } = page({ window: { SysWorld: {} } });
    load('ui/js/desktop/apps/sysworld-phone.js');
    const last = window.SysWorld.phoneText.lastSentence;
    assert.equal(last('One. Two?  Three'), 'Three');
    assert.equal(last('Es ist 3.5 Grad warm.'), 'Es ist 3.5 Grad warm.');
    assert.equal(last('一。二。'), '二。');
    const long = last('word '.repeat(80));
    assert.ok(long.length <= 151 && long.startsWith('…word'));
    assert.equal(last(''), '');
}

// --- the booth: way in, receiver, door, view ----------------------------------
{
    const THREE = await import('../node_modules/three/build/three.module.js');
    const { createBooth, TIMES } = await import('../ui/js/desktop/apps/sysworld-booth.js');
    const canvasContext = new Proxy({}, { get: (o, k) => k in o ? o[k] : () => ({ addColorStop() { } }), set: (o, k, v) => (o[k] = v, true) });
    globalThis.document = { createElement: () => ({ width: 0, height: 0, getContext: () => canvasContext }) };
    const model = () => {
        const root = new THREE.Group();
        for (const name of ['door', 'door-glass', 'receiver', 'cord-rest', 'cord-up', 'screen', 'keys']) {
            const node = name === 'screen' || name.startsWith('door') || name === 'keys' ? new THREE.Mesh(new THREE.BoxGeometry(.1, .1, .1), new THREE.MeshBasicMaterial()) : new THREE.Group();
            node.name = name;
            root.add(node);
        }
        return root;
    };
    const group = new THREE.Group(), sounds = [], stops = [], solids = new Set(), loads = [];
    let removed = 0;
    const view = createBooth({
        group, load: async (id, lod) => { loads.push([id, lod]); return model(); }, addStop: stop => { stops.push(stop); return () => removed++; },
        traffic: { solid: id => solids.add(id), removeOwner: () => solids.clear() }, onSound: kind => sounds.push(kind), reduced: () => false,
    });
    view.start();
    await new Promise(r => setImmediate(r));
    assert.deepEqual(loads, [['phone-booth', 0]]);
    assert.deepEqual([stops.length, stops[0].kind, solids.size, view.view()], [1, 'booth', 1, null]);
    const run = seconds => { for (let i = 0; i < seconds * 20; i++) view.update(.05, 1); };
    const object = name => group.getObjectByName(name);

    const line = { state: 'dial', dialled: '', key: '', since: 0, until: 0, lookX: 0, lookY: 0, lifted: false, voice: () => 1 };
    globalThis.SysWorld = { boothLine: line };
    view.setReceiver(true);
    run(.6);
    assert.ok(view.door() > .9 && view.view(), 'door open, view on its way in');
    run(TIMES.up);
    assert.equal(view.door(), 0);
    assert.equal(line.lifted, true);
    assert.deepEqual([object('cord-rest').visible, object('cord-up').visible], [false, true]);
    const straight = view.view().quaternion.slice();
    line.lookX = .5;
    run(1);
    assert.notDeepEqual(view.view().quaternion, straight, 'the pointer turns the view');
    line.state = 'dial'; line.key = '5'; run(.1); line.key = ''; run(.1);
    for (const state of ['ring', 'talk', 'fail', 'end']) { line.state = state; line.since = performance.now() - 61000; run(.2); }
    view.setReceiver(false);
    view.setDoor(true);
    run(1);
    assert.deepEqual([object('cord-rest').visible, view.door(), view.view()], [true, 1, null]);
    run(3);
    assert.equal(view.door(), 0, 'the door falls shut again');
    assert.deepEqual(sounds, ['booth-door', 'phone-lift', 'booth-door', 'phone-hang', 'booth-door']);

    sounds.length = 0;
    view.setReceiver(true); run(.3); view.setReceiver(false); run(4);
    assert.ok(!sounds.includes('phone-hang') && !sounds.includes('phone-lift'), 'left before the receiver was touched');

    view.setTier('low');
    await new Promise(r => setImmediate(r));
    assert.deepEqual(loads.at(-1), ['phone-booth', 2]);
    assert.equal(group.children.length, 1, 'the old copy is gone');
    view.dispose();
    view.dispose();
    view.update(.05, 0);
    assert.deepEqual([group.children.length, removed, solids.size], [0, 1, 0]);
    delete globalThis.document;
    delete globalThis.SysWorld;
}

console.log('System World phone checks passed.');
