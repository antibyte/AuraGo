// The phone booth's speech parts: the output line and its router, the muted
// WebRTC element, start({ noTakeover }) with error codes, and the exchange
// tones. Web Audio is a small double that records the graph.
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

console.log('System World phone checks passed.');
