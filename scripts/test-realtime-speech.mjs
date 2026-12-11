import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import './test-realtime-speech-avatar.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const languages = ['cs', 'da', 'de', 'el', 'en', 'es', 'fr', 'hi', 'it', 'ja', 'nl', 'no', 'pl', 'pt', 'sv', 'zh'];

function read(relativePath) {
  return readFileSync(path.join(root, relativePath), 'utf8').replace(/\r\n?/g, '\n');
}

class TestCustomEvent extends Event {
  constructor(type, options = {}) {
    super(type);
    this.detail = options.detail;
  }
}

function loadAudioGate() {
  class MockVAD {
    async load() {}
    async isSpeech(frame) {
      return frame[0] > 0;
    }
    reset() {}
  }
  const window = {
    AuraSileroVAD: { SileroVAD: MockVAD }
  };
  const context = {
    window,
    Event,
    EventTarget,
    CustomEvent: TestCustomEvent,
    Float32Array,
    Promise,
    navigator: {},
    console
  };
  vm.createContext(context);
  vm.runInContext(read('ui/js/realtime-speech/audio-engine.js'), context);
  return window.AuraRealtimeAudio;
}

async function testLocalAudioGate() {
  const audio = loadAudioGate();
  assert.deepEqual(
    { ...audio.constants },
    {
      SAMPLE_RATE: 16000,
      CHUNK_SAMPLES: 512,
      PRE_ROLL_SAMPLES: 4800,
      CONFIRM_SAMPLES: 1536,
      TURN_SILENCE_SAMPLES: 10400,
      WAKE_BUFFER_SAMPLES: 48000,
      WAVEFORM_SAMPLES: 4096
    },
    'V1 timing and wake-buffer constants must remain pinned'
  );

  const gate = new audio.RealtimeAudioGate();
  gate.started = true;
  const events = [];
  for (const type of ['speechstart', 'speechend', 'audio']) {
    gate.addEventListener(type, event => events.push({ type, detail: event.detail }));
  }
  const frame = value => {
    const output = new Float32Array(512);
    output.fill(value);
    return output;
  };

  for (let index = 0; index < 10; index++) await gate.processFrame(frame(0));
  await gate.processFrame(frame(1));
  await gate.processFrame(frame(1));
  assert.equal(events.filter(event => event.type === 'speechstart').length, 0, 'less than 96 ms must not confirm speech');
  await gate.processFrame(frame(1));
  const start = events.find(event => event.type === 'speechstart');
  assert.ok(start, '96 ms of speech must start a turn');
  assert.equal(start.detail.preRollSamples, 4608, 'the retained pre-roll must stay below the 300 ms cap');
  assert.equal(start.detail.audio.length, 6144, 'speech start must include retained pre-roll plus confirmation audio');

  for (let index = 0; index < 20; index++) await gate.processFrame(frame(0));
  assert.equal(events.filter(event => event.type === 'speechend').length, 0, '640 ms of silence must keep the turn open');
  await gate.processFrame(frame(0));
  assert.equal(events.filter(event => event.type === 'speechend').length, 1, 'silence crossing 650 ms must close the turn');

  // Visualisation taps: the rolling waveform keeps the newest frames in
  // chronological order for every input mode, and the spectrum tap stays
  // unavailable until a browser analyser exists (external headset path).
  const viz = new audio.RealtimeAudioGate();
  viz.started = true;
  const empty = new Float32Array(16);
  assert.equal(viz.getInputWaveform(empty), false, 'no audio seen yet must report no waveform');
  assert.equal(viz.getInputSpectrum(new Uint8Array(8)), false, 'no analyser must report no spectrum');
  for (let value = 1; value <= 9; value++) await viz.processFrame(frame(value / 10));
  const wave = new Float32Array(1024);
  assert.equal(viz.getInputWaveform(wave), true, 'processed frames must expose a waveform');
  assert.ok(Math.abs(wave[1023] - 0.9) < 1e-6, 'newest sample must be the last frame');
  assert.ok(Math.abs(wave[1023 - 512] - 0.8) < 1e-6, 'previous frame must precede the newest');
  assert.ok(Math.abs(wave[0] - 0.8) < 1e-6, 'a full target starts at the older retained frame');
  const full = new Float32Array(4096);
  assert.equal(viz.getInputWaveform(full), true);
  assert.ok(Math.abs(full[0] - 0.2) < 1e-6, 'the ring keeps the newest 4096 samples, oldest first');
  assert.ok(Math.abs(full[512] - 0.3) < 1e-6, 'ring frames must stay in chronological order');
  const padded = new Float32Array(8192);
  assert.equal(viz.getInputWaveform(padded), true);
  assert.equal(padded[0], 0, 'a target longer than the history must front-pad with silence');
  assert.ok(Math.abs(padded[8191] - 0.9) < 1e-6, 'the newest sample stays last when padded');

  viz.inputAnalyser = {
    fftSize: 2048,
    frequencyBinCount: 1024,
    getByteFrequencyData(target) {
      target.fill(10);
      target[42] = 240; // about 1 kHz at 48 kHz / 2048 bins
    }
  };
  viz.inputAnalyserBins = new Uint8Array(1024);
  viz.context = { sampleRate: 48000 };
  const bands = new Uint8Array(64);
  assert.equal(viz.getInputSpectrum(bands), true, 'an analyser must expose a spectrum');
  const peakBand = bands.indexOf(240);
  assert.ok(peakBand > 20 && peakBand < 44, `1 kHz peak must land mid-band, got band ${peakBand}`);
  assert.equal(bands[0], 10, 'the lowest speech band must stay at the noise floor here');
}

function testAudioWorkletResampling() {
  let Processor = null;
  class MockAudioWorkletProcessor {
    constructor() {
      this.port = {
        chunks: [],
        postMessage: chunk => this.port.chunks.push(chunk)
      };
    }
  }
  const context = {
    AudioWorkletProcessor: MockAudioWorkletProcessor,
    Float32Array,
    Math,
    sampleRate: 48000,
    registerProcessor(_name, implementation) {
      Processor = implementation;
    }
  };
  vm.createContext(context);
  vm.runInContext(read('ui/js/realtime-speech/audio-worklet.js'), context);
  assert.ok(Processor, 'the realtime audio worklet must register');
  const processor = new Processor();
  const quantum = new Float32Array(128);
  for (let index = 0; index < 375; index++) {
    processor.process([[quantum]]);
  }
  const emitted = processor.port.chunks.reduce((total, chunk) => total + chunk.length, 0);
  const total = emitted + processor.chunkOffset;
  assert.ok(total >= 15998 && total <= 16000, `one 48 kHz second must produce one 16 kHz second, got ${total} samples`);
}

function loadRuntimeForTimerTest(fetchImpl, options = {}) {
  let now = 0;
  let nextTimerId = 0;
  const timers = new Map();
  class FakeDate extends Date {
    static now() {
      return now;
    }
  }
  const listeners = new Map();
  const window = {
    t: options.t,
    navigator: { language: options.language || 'de-DE' },
    AudioContext: options.AudioContext,
    speechSynthesis: options.speechSynthesis,
    SpeechSynthesisUtterance: options.SpeechSynthesisUtterance,
    AuraRealtimeProviderCommon: {
      randomID: prefix => `${prefix}-test`,
      safeJSON: JSON.parse,
      apiFetch: fetchImpl || (async () => { throw new Error('network not expected'); }),
      analyserLevel: () => 0.4
    },
    AuraRealtimeAudio: { constants: { WAKE_BUFFER_SAMPLES: 48000 } },
    addEventListener(type, handler) {
      listeners.set(type, handler);
    },
    dispatchEvent(event) {
      listeners.get(event.type)?.(event);
    },
    clearTimeout(timerId) {
      timers.delete(timerId);
    },
    setTimeout(handler, delay) {
      const timerId = ++nextTimerId;
      timers.set(timerId, { handler, delay });
      return timerId;
    }
  };
  const context = {
    window,
    document: { documentElement: { lang: options.language || 'de-DE' }, createElement() { throw new Error('modal not expected'); }, body: {} },
    localStorage: { getItem: () => '', setItem() {} },
    BroadcastChannel: undefined,
    CustomEvent: TestCustomEvent,
    Event,
    EventTarget,
    Date: FakeDate,
    Error,
    Promise,
    JSON,
    String,
    Object,
    Array,
    Number,
    Math,
    fetch: fetchImpl || (async () => { throw new Error('network not expected'); }),
    console,
    TextDecoder,
    TextEncoder,
    Uint8Array,
    Audio: options.Audio,
    URL: options.URL,
    AbortController
  };
  vm.createContext(context);
  vm.runInContext(read('ui/js/realtime-speech/core.js'), context);
  return {
    Runtime: window.AuraRealtimeSpeechRuntime,
    window,
    timer: () => [...timers.values()][0]?.handler || null,
    timerDelay: () => [...timers.values()][0]?.delay || null,
    timers: () => [...timers.values()].map(timer => timer.delay),
    runTimer(delay) {
      const entry = [...timers].find(([, timer]) => timer.delay === delay);
      assert.ok(entry, `expected a ${delay} ms timer`);
      timers.delete(entry[0]);
      entry[1].handler();
    },
    setNow(value) {
      now = value;
    }
  };
}

async function testParkingTimerAndGuards() {
  const harness = loadRuntimeForTimerTest();
  const runtime = new harness.Runtime();
  let parked = 0;
  runtime.sessionId = 'session-test';
  runtime.adapter = {
    connected: true,
    async park() {
      parked++;
    }
  };
  runtime.config = { park_after_seconds: 5 };
  runtime.state = 'listening';
  runtime.lastActivityAt = 0;

  harness.setNow(0);
  runtime.schedulePark();
  assert.equal(harness.timerDelay(), 5000, 'complete inactivity must park at exactly five seconds');

  runtime.actionActive = true;
  runtime.schedulePark();
  assert.equal(harness.timer(), null, 'an AuraGo action must suppress parking');
  runtime.actionActive = false;
  runtime.providerSpeaking = true;
  runtime.schedulePark();
  assert.equal(harness.timer(), null, 'provider output must suppress parking');
  runtime.providerSpeaking = false;
  runtime.userSpeaking = true;
  runtime.schedulePark();
  assert.equal(harness.timer(), null, 'user speech must suppress parking');
  runtime.userSpeaking = false;

  await runtime.park();
  assert.equal(parked, 1);
  assert.equal(runtime.state, 'parked');
}

async function testActionResultDisplayDeduplication() {
  const responsePayload = new TextEncoder().encode(
    'data: {"event":"final_response","detail":"Das ist das Ergebnis."}\n\n'
  );
  const actionFetch = async url => {
    assert.equal(url, '/api/realtime-speech/actions');
    let delivered = false;
    return {
      ok: true,
      body: {
        getReader() {
          return {
            async read() {
              if (delivered) return { done: true, value: new Uint8Array() };
              delivered = true;
              return { done: false, value: responsePayload };
            }
          };
        }
      }
    };
  };

  const webHarness = loadRuntimeForTimerTest(actionFetch);
  const webRuntime = new webHarness.Runtime();
  webRuntime.surface = 'webchat';
  const webDisplays = [];
  webRuntime.addEventListener('display', event => webDisplays.push(event.detail));
  const webResult = await webRuntime.executeAction('Aktuelle KI-News');
  assert.equal(webResult.text, 'Das ist das Ergebnis.');
  assert.equal(webDisplays.length, 1, 'webchat actions must render one normalized final result');
  assert.equal(webDisplays[0].content, 'Das ist das Ergebnis.');
  assert.equal(webDisplays[0].kind, 'action');

  const desktopHarness = loadRuntimeForTimerTest(actionFetch);
  const desktopRuntime = new desktopHarness.Runtime();
  desktopRuntime.surface = 'desktop';
  const desktopDisplays = [];
  desktopRuntime.addEventListener('display', event => desktopDisplays.push(event.detail));
  const desktopResult = await desktopRuntime.executeAction('Aktuelle KI-News');
  assert.equal(desktopResult.text, 'Das ist das Ergebnis.');
  assert.equal(desktopDisplays.length, 1, 'desktop actions still need one local final display event');
  assert.equal(desktopDisplays[0].content, 'Das ist das Ergebnis.');
  assert.equal(desktopDisplays[0].kind, 'action');
}

async function testDesktopVoiceControlsAppsOnce() {
  const source = read('ui/js/desktop/core/sdk-events-bootstrap.js');
  const handlers = source.slice(source.indexOf('    async function handleDesktopEvent('), source.indexOf('    function showDesktopNotification('));
  const binding = source.match(/window\.addEventListener\('aurago:desktop-event',[^\n]+/)[0];
  const events = [
    { id: 'launch-calculator', type: 'open_app', payload: { app_id: 'calculator' } },
    { id: 'launch-document', type: 'open_app', payload: { app_id: 'writer', path: 'Documents/Notizen.md' } }
  ];
  for (const scenario of ['desktop', 'webchat', 'cancelled', 'superseded']) {
    let runtime;
    const harness = loadRuntimeForTimerTest(async () => {
      let delivered = false;
      return { ok: true, body: { getReader: () => ({ read: async () => {
        if (delivered) return { done: true, value: new Uint8Array() };
        delivered = true;
        if (scenario === 'cancelled') runtime.currentAction.cancelled = true;
        if (scenario === 'superseded') runtime.currentAction = null;
        const stream = events.map(payload => 'data: ' + JSON.stringify({ type: 'virtual_desktop_event', payload }) + '\n\n').join('') +
          'data: {"event":"final_response","detail":"Geöffnet."}\n\n';
        return { done: false, value: new TextEncoder().encode(stream) };
      } }) } };
    });
    runtime = new harness.Runtime();
    runtime.surface = scenario === 'webchat' ? 'webchat' : 'desktop';
    const launches = [];
    const shell = vm.createContext({ window: harness.window, isStandaloneWidgetPath: () => false, openApp: (app, context) => launches.push({ app, context }) });
    vm.runInContext(handlers + '\n' + binding, shell);
    await runtime.executeAction('Öffne den Taschenrechner und Documents/Notizen.md in Autor');
    assert.equal(launches.length, scenario === 'desktop' ? 2 : 0, scenario + ': only the current Desktop action may launch apps');
    if (scenario === 'desktop') {
      assert.equal(launches[0].app, 'calculator');
      assert.equal(launches[1].app, 'writer');
      assert.equal(launches[1].context.path, 'Documents/Notizen.md');
      for (const event of events) await shell.handleDesktopEvent(event);
      assert.equal(launches.length, 2, 'the same events from SSE must not launch either app twice');
      await shell.handleDesktopEvent({ ...events[1], id: 'reopen-document' });
      assert.equal(launches.length, 3, 'an explicit new request may reopen the same document');
    }
  }
}

async function testAgentProgressUsesConfiguredAudio() {
  let resolveRead;
  let reads = 0;
  const audioRequests = [];
  const audios = [];
  const revoked = [];
  const sources = [];
  const browserSpeech = { speak() { throw new Error('browser speech must never run'); } };
  class MockAudio {
    constructor(url) { this.url = url; this.paused = false; this.played = false; audios.push(this); }
    play() { this.played = true; return Promise.resolve(); }
    pause() { this.paused = true; }
  }
  class MockAudioContext {
    constructor() { this.state = 'running'; this.destination = {}; }
    createAnalyser() { return { fftSize: 256, connect() {} }; }
    createMediaElementSource() {
      const source = { connect() {}, disconnect() { this.disconnected = true; } };
      sources.push(source);
      return source;
    }
    async resume() {}
  }
  const urlAPI = {
    createObjectURL() { return 'blob:progress-test'; },
    revokeObjectURL(value) { revoked.push(value); }
  };
  const actionFetch = async (url, options) => {
    if (url.startsWith('/api/realtime-speech/sessions/')) return { ok: true };
    if (url === '/api/realtime-speech/progress-audio') {
      audioRequests.push({ body: JSON.parse(options.body), signal: options.signal });
      return { ok: true, blob: async () => ({ type: 'audio/wav' }) };
    }
    assert.equal(url, '/api/realtime-speech/actions');
    return {
      ok: true,
      body: { getReader() { return { read() {
        if (reads++ === 0) return Promise.resolve({ done: false, value: new TextEncoder().encode(
          'data: {"event":"progress","detail":"Ich schaue mir das an. Einen Moment."}\n\n'
        ) });
        if (reads > 3) return Promise.resolve({ done: true, value: new Uint8Array() });
        return new Promise(resolve => { resolveRead = resolve; });
      } }; } }
    };
  };
  const harness = loadRuntimeForTimerTest(actionFetch, { Audio: MockAudio, AudioContext: MockAudioContext, URL: urlAPI, speechSynthesis: browserSpeech });
  const runtime = new harness.Runtime();
  const microphoneMutes = [];
  const events = [];
  const displays = [];
  runtime.sessionId = 'session-test';
  runtime.adapter = { connected: true };
  runtime.audioGate = { setMuted: value => microphoneMutes.push(value) };
  runtime.addEventListener('action', event => events.push(event.detail));
  runtime.addEventListener('display', event => displays.push(event.detail));

  const task = runtime.executeAction('Prüfe den Status');
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(events.find(event => event.phase === 'progress')?.message, 'Ich schaue mir das an. Einen Moment.');
  assert.equal(audioRequests.length, 1);
  assert.equal(audioRequests[0].body.kind, 'ack');
  assert.equal(audioRequests[0].body.message, 'Ich schaue mir das an. Einen Moment.');
  assert.equal(audioRequests[0].body.session_id, 'session-test');
  assert.equal(audioRequests[0].body.request_id, 'voice-action-test');
  assert.equal(audios.length, 1);
  assert.equal(audios[0].played, true, 'progress uses server synthesized audio');
  assert.equal(runtime.getProgressOutputLevel(), 0.4, 'progress audio feeds the Persona output analyser');
  assert.equal(microphoneMutes.at(-1), true);
  assert.equal(displays.length, 0, 'progress is not a final chat message');
  assert.ok(!harness.timers().includes(1500), 'the browser must not invent a timed cue');

  runtime.stopActionProgress();
  const waitMessage = 'Das braucht gerade etwas Zeit. Ich bleibe dran.';
  resolveRead({ done: false, value: new TextEncoder().encode(`data: ${JSON.stringify({ event: 'progress', detail: waitMessage })}\n\n`) });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(events.filter(event => event.phase === 'progress').at(-1)?.message, waitMessage);
  assert.equal(audioRequests.length, 2);
  assert.equal(audioRequests[1].body.kind, 'wait');
  assert.equal(audioRequests[1].body.message, waitMessage, 'audio must use the selected waiting caption');
  assert.equal(audios[1].played, true);

  resolveRead({ done: false, value: new TextEncoder().encode('data: {"event":"final_response","detail":"Status geprüft."}\n\n') });
  const result = await task;
  assert.equal(result.text, 'Status geprüft.');
  assert.equal(displays.length, 1);
  assert.equal(displays[0].content, 'Status geprüft.');
  assert.equal(audios[0].paused, true, 'final response stops progress audio');
  assert.equal(audios[1].paused, true, 'final response stops the selected waiting audio');
  assert.equal(sources[0].disconnected, true);
  assert.equal(runtime.getProgressOutputLevel(), 0);
  assert.equal(audioRequests[0].signal.aborted, true);
  assert.equal(audioRequests[1].signal.aborted, true);
  assert.deepEqual(revoked, ['blob:progress-test', 'blob:progress-test']);
  assert.equal(microphoneMutes.at(-1), false);
}

async function testProgressCancellationAndUserSpeech() {
  let resolveAudio;
  let audioRequests = 0;
  let created = 0;
  const harness = loadRuntimeForTimerTest(async url => {
    if (url === '/api/realtime-speech/progress-audio') {
      audioRequests++;
      return new Promise(resolve => { resolveAudio = resolve; });
    }
    if (url.startsWith('/api/realtime-speech/actions/')) return { ok: true };
    throw new Error('unexpected network request');
  }, { Audio: class {}, URL: { createObjectURL() { created++; return 'blob:late'; }, revokeObjectURL() {} } });
  const runtime = new harness.Runtime();
  const action = { requestId: 'voice-action-test', cancelled: false };
  runtime.sessionId = 'session-test';
  runtime.adapter = { connected: true };
  runtime.currentAction = action;
  runtime.actionActive = true;
  runtime.userSpeaking = true;
  await runtime.playActionProgress(action, 'ack');
  assert.equal(audioRequests, 0, 'progress must not speak over the user');
  runtime.userSpeaking = false;
  const playback = runtime.playActionProgress(action, 'ack');
  assert.equal(audioRequests, 1);
  const cancellation = await runtime.cancelCurrentAction();
  assert.equal(cancellation.status, 'cancelled');
  assert.equal(runtime.actionProgressPlayback, null);
  resolveAudio({ ok: true, blob: async () => ({}) });
  await playback;
  assert.equal(created, 0, 'late synthesized audio must not play after cancellation');
}

async function testTakeoverPeerProbeAndModalContrast() {
  const harness = loadRuntimeForTimerTest();
  const runtime = new harness.Runtime();
  runtime.createSession = async () => ({ session_id: 'session-before-handshake' });
  runtime.adapter = {
    async connect(options) {
      await options.createSession({});
      throw new Error('provider handshake failed');
    }
  };
  await assert.rejects(runtime.connectAdapter(false), /provider handshake failed/);
  assert.equal(
    runtime.sessionId,
    'session-before-handshake',
    'a provider handshake failure must leave the backend lease available for stop() to release'
  );
  runtime.sessionId = '';

  assert.equal(
    await runtime.probeActiveSession('session-without-channel'),
    null,
    'a browser without BroadcastChannel support must keep the explicit takeover confirmation'
  );

  let listeners = new Set();
  runtime.channel = {
    addEventListener(type, handler) {
      if (type === 'message') listeners.add(handler);
    },
    removeEventListener(type, handler) {
      if (type === 'message') listeners.delete(handler);
    },
    postMessage(message) {
      if (message.type !== 'probe') return;
      for (const listener of [...listeners]) {
        listener({
          data: {
            type: 'active',
            tabId: 'tab-peer',
            sessionId: message.sessionId
          }
        });
      }
    }
  };

  assert.equal(await runtime.probeActiveSession('session-live'), true, 'a matching live tab must be detected');
  assert.equal(listeners.size, 0, 'the peer probe listener must be removed after a response');

  listeners = new Set();
  runtime.channel = {
    addEventListener(type, handler) {
      if (type === 'message') listeners.add(handler);
    },
    removeEventListener(type, handler) {
      if (type === 'message') listeners.delete(handler);
    },
    postMessage() {}
  };
  const staleProbe = runtime.probeActiveSession('session-stale');
  assert.equal(harness.timerDelay(), 500, 'the live-tab probe must remain short and deterministic');
  harness.timer()();
  assert.equal(await staleProbe, false, 'an unanswered lease must be treated as stale');
  assert.equal(listeners.size, 0, 'the peer probe listener must be removed after timeout');

  const core = read('ui/js/realtime-speech/core.js');
  assert.match(
    core,
    /const peerActive = await this\.probeActiveSession\(conflictSessionId\)/,
    'a lease conflict must verify that another tab is actually alive before showing the takeover modal'
  );

  const styles = read('ui/css/realtime-speech.css');
  assert.match(
    styles,
    /\.realtime-speech-modal-backdrop\s*\{[\s\S]*?--rt-accent:\s*var\(--accent,\s*#2fc5a9\)/,
    'the body-level takeover modal must define its own accent color'
  );
  assert.match(
    styles,
    /\.realtime-speech-modal-actions \.primary\s*\{[\s\S]*?background:\s*var\(--vd-mat-primary,\s*var\(--rt-accent,\s*#2fc5a9\)\)/,
    'the takeover action must retain a visible background when theme variables are absent'
  );
}

async function testGeminiBinarySetupFrames() {
  const sockets = [];
  class MockWebSocket extends EventTarget {
    static OPEN = 1;

    constructor(url) {
      super();
      this.url = url;
      this.readyState = MockWebSocket.OPEN;
      this.binaryType = '';
      sockets.push(this);
      queueMicrotask(() => this.dispatchEvent(new Event('open')));
    }

    send(payload) {
      const message = JSON.parse(payload);
      if (!message.setup) return;
      const bytes = new TextEncoder().encode(JSON.stringify({ setupComplete: {} }));
      const data = sockets.length === 1
        ? bytes.buffer
        : new Blob([bytes], { type: 'application/json' });
      queueMicrotask(() => {
        const event = new Event('message');
        Object.defineProperty(event, 'data', { value: data });
        this.dispatchEvent(event);
      });
    }

    close() {
      this.readyState = 3;
    }
  }

  const window = {
    setTimeout,
    clearTimeout,
    crypto,
    AuraRealtimeProviders: {}
  };
  const context = {
    window,
    WebSocket: MockWebSocket,
    Event,
    EventTarget,
    CustomEvent: TestCustomEvent,
    Blob,
    ArrayBuffer,
    Uint8Array,
    Int16Array,
    Float32Array,
    DataView,
    TextDecoder,
    TextEncoder,
    Promise,
    Error,
    String,
    Object,
    Array,
    Math,
    JSON,
    btoa,
    atob,
    console
  };
  vm.createContext(context);
  vm.runInContext(read('ui/js/realtime-speech/provider-common.js'), context);
  vm.runInContext(read('ui/js/realtime-speech/provider-gemini.js'), context);

  const Adapter = window.AuraRealtimeProviders.gemini;
  const adapter = new Adapter({});
  await adapter.openSocket({
    websocket_url: 'wss://example.invalid/live',
    access_token: 'ephemeral-test-token',
    setup: { model: 'models/test' }
  });

  assert.equal(sockets.length, 1);
  assert.equal(sockets[0].binaryType, 'arraybuffer', 'Gemini must request deterministic binary frame delivery');
  assert.equal(adapter.connected, true, 'a binary setupComplete frame must finish the handshake');

  const blobAdapter = new Adapter({});
  await blobAdapter.openSocket({
    websocket_url: 'wss://example.invalid/live',
    access_token: 'ephemeral-test-token',
    setup: { model: 'models/test' }
  });
  assert.equal(sockets.length, 2);
  assert.equal(blobAdapter.connected, true, 'a Blob setupComplete frame must finish the handshake');

  const transcripts = [];
  blobAdapter.addEventListener('transcript', event => transcripts.push(event.detail));
  blobAdapter.handleEvent({
    serverContent: {
      modelTurn: {
        parts: [{
          text: '**Gathering AI News** I will call aurago_execute.',
          thought: true
        }]
      }
    }
  });
  assert.equal(
    transcripts.length,
    0,
    'Gemini modelTurn text must not expose internal planning as an audio transcript'
  );
  blobAdapter.handleEvent({
    serverContent: {
      outputTranscription: { text: 'Ich prüfe das.' }
    }
  });
  assert.equal(transcripts.at(-1)?.text, 'Ich prüfe das.');
}

function testProviderContractAndSecurityBoundaries() {
  const required = ['connect', 'sendAudio', 'endTurn', 'sendToolResult', 'interruptOutput', 'park', 'resume', 'close'];
  for (const provider of ['openai', 'xai', 'gemini']) {
    const source = read(`ui/js/realtime-speech/provider-${provider}.js`);
    for (const method of required) {
      assert.match(source, new RegExp(`(?:async\\s+)?${method}\\s*\\(`), `${provider} must implement ${method}`);
    }
    assert.doesNotMatch(source, /localStorage|sessionStorage/, `${provider} adapter must not persist credentials`);
  }
  assert.doesNotMatch(
    read('ui/js/realtime-speech/provider-openai.js'),
    /remoteAudio\.addEventListener\(['"]play['"]/,
    'the warm WebRTC media track must not be mistaken for active provider speech'
  );
  assert.match(
    read('ui/js/realtime-speech/provider-xai.js'),
    /player\.whenIdle\(\)\.then/,
    'xAI must wait for queued acknowledgement audio before creating the post-tool response'
  );
  assert.match(
    read('ui/js/realtime-speech/provider-xai.js'),
    /input_audio_transcription\.updated/,
    'xAI must handle its cumulative transcription update event'
  );
  assert.match(
    read('ui/js/realtime-speech/provider-xai.js'),
    /const resuming = !!resumeConversationId[\s\S]*if \(!resuming\) await this\.syncContext/,
    'xAI must not replay visible chat context into a resumed provider conversation'
  );
  assert.match(
    read('ui/js/realtime-speech/provider-gemini.js'),
    /turnCompleteSeen[\s\S]*scheduleTurnFinalize/,
    'Gemini must tolerate transcripts that arrive after turnComplete'
  );
  assert.match(
    read('ui/js/realtime-speech/provider-gemini.js'),
    /const resuming = !!resumeHandle[\s\S]*if \(!resuming\) await this\.syncContext/,
    'Gemini must not replay visible chat context after session resumption'
  );
  assert.match(
    read('ui/js/realtime-speech/provider-gemini.js'),
    /payload\.error[\s\S]*rejectBeforeSetup\(new Error\('Gemini Live rejected session setup:/,
    'Gemini must surface a setup rejection instead of timing out'
  );
  assert.match(
    read('ui/js/realtime-speech/provider-gemini.js'),
    /socket\.addEventListener\('close', event => \{[\s\S]*rejectBeforeSetup\(new Error\('Gemini Live closed before setup completed'/,
    'Gemini must reject immediately when the socket closes before setup completes'
  );
  assert.match(
    read('ui/js/realtime-speech/provider-gemini.js'),
    /data instanceof Blob[\s\S]*data instanceof ArrayBuffer[\s\S]*TextDecoder/,
    'Gemini must decode the binary WebSocket frames used by the Live API'
  );
  assert.doesNotMatch(
    read('ui/js/realtime-speech/provider-gemini.js'),
    /part\.text[\s\S]{0,200}assistantTranscript/,
    'Gemini modelTurn text must never be exposed as the spoken audio transcript'
  );

  const core = read('ui/js/realtime-speech/core.js');
  assert.doesNotMatch(core, /\balert\s*\(/, 'microphone takeover must use an AuraGo modal');
  assert.match(core, /BroadcastChannel\(CHANNEL_NAME\)/, 'same-origin tabs must coordinate microphone ownership');
  assert.match(core, /MAX_WAKE_SAMPLES/, 'wake audio must be bounded');
  assert.match(core, /detail\.speech\s*===\s*true\)\s*this\.handleAudio/, 'VAD hangover silence must remain local');
  assert.match(core, /wake_latency_ms:\s*Math\.max/, 'provider wake latency must be reported without transcript content');
  assert.match(core, /syncServerState\(this\.state,\s*\{\s*usage:\s*this\.usage\s*\}\)/, 'numeric provider usage must be forwarded as lifecycle telemetry');
  assert.match(core, /error_message:\s*this\.lastErrorMessage/, 'provider setup errors must be reported to the backend');
  assert.match(core, /window\.console\.error\('\[RealtimeSpeech\] '/, 'provider setup errors must remain visible in the browser console');
  assert.match(
    read('ui/js/realtime-speech/panel.js'),
    /data-realtime-error-message[\s\S]*message\.textContent = errorMessage/,
    'the live speech panel must preserve the sanitized provider error during incremental updates'
  );
  const panelSource = read('ui/js/realtime-speech/panel.js');
  const refreshAllSource = panelSource.match(/function refreshAll\(\) \{[\s\S]*?\n    \}/)?.[0] || '';
  const updatePanelSource = panelSource.match(/function updatePanel\(root, options\) \{[\s\S]*?\n    \}\n\n    function render/)?.[0] || '';
  assert.doesNotMatch(
    refreshAllSource,
    /\brender\(root,\s*options\)/,
    'state changes must update the existing Live Speech card instead of recreating it'
  );
  assert.doesNotMatch(
    updatePanelSource,
    /root\.innerHTML\s*=/,
    'incremental Live Speech updates must preserve the mounted card DOM node'
  );
  const realtimeStyles = read('ui/css/realtime-speech.css');
  assert.match(
    realtimeStyles,
    /\.realtime-speech-conversation\s*\{[^}]*minmax\(0, 1fr\)/,
    'the Live Speech caption column must shrink within the card'
  );
  assert.match(
    realtimeStyles,
    /\.realtime-speech-live-caption\s*\{[^}]*max-height:[^}]*overflow-y:\s*auto;[^}]*overflow-wrap:\s*anywhere;[^}]*white-space:\s*pre-wrap;/,
    'long Live Speech captions must wrap and remain scrollable'
  );
  assert.match(core, /action\.cancelled\s*=\s*true/, 'explicit cancellation must mark the in-flight action');
  assert.match(core, /if \(action\.cancelled\) status = 'cancelled'/, 'a completed stream must not overwrite cancellation');
  assert.doesNotMatch(core, /profile\.api_key(?!_set)/, 'the browser runtime must not read a permanent provider key');
  assert.doesNotMatch(core, /['"]api_key['"]\s*:/, 'the browser runtime must not submit a permanent provider key');

  const webChat = read('ui/index.html');
  const desktop = read('ui/desktop.html');
  assert.match(webChat, /id="realtime-speech-btn"/);
  assert.match(desktop, /data-realtime-speech-launcher/);
  assert.match(read('ui/css/desktop-realtime-speech.css'), /data-theme="fruity"/);
  assert.match(read('ui/css/desktop-realtime-speech.css'), /data-theme="standard"/);
}

function testLauncherActivityIndicator() {
  const runtime = new EventTarget();
  Object.assign(runtime, {
    sessionId: '',
    state: 'idle',
    adapter: null,
    userSpeaking: false,
    muted: false,
    config: null,
    actionActive: false,
    async initialize() {}
  });
  const button = {
    dataset: {},
    attributes: {},
    setAttribute(name, value) {
      this.attributes[name] = String(value);
    }
  };
  const window = {
    AuraRealtimeSpeech: runtime,
    t: key => key
  };
  const context = {
    window,
    document: {
      querySelectorAll(selector) {
        assert.equal(selector, '[data-realtime-speech-launcher]');
        return [button];
      }
    },
    Event,
    EventTarget,
    CustomEvent: TestCustomEvent,
    Map,
    Set,
    String,
    Object,
    Array,
    Promise
  };
  vm.createContext(context);
  vm.runInContext(read('ui/js/realtime-speech/panel.js'), context);

  runtime.sessionId = 'session-test';
  runtime.state = 'parked';
  runtime.adapter = { connected: true };
  window.AuraRealtimeSpeechUI.refresh();
  assert.equal(button.dataset.session, 'true', 'a parked voice session must remain visible as an open session');
  assert.equal(button.dataset.active, 'false', 'a parked voice session must not look provider-active');
  assert.equal(button.dataset.transmitting, 'false', 'parked local detection must not look like LLM transmission');

  runtime.state = 'listening';
  window.AuraRealtimeSpeechUI.refresh();
  assert.equal(button.dataset.active, 'true', 'a connected, non-parked provider session must show as active');
  assert.equal(button.dataset.transmitting, 'false', 'silence must not look like audio transmission');

  runtime.userSpeaking = true;
  window.AuraRealtimeSpeechUI.refresh();
  assert.equal(button.dataset.transmitting, 'true', 'detected speech sent over a live provider connection must pulse the indicator');

  runtime.adapter.connected = false;
  window.AuraRealtimeSpeechUI.refresh();
  assert.equal(button.dataset.active, 'false', 'a disconnected provider must not show as active');
  assert.equal(button.dataset.transmitting, 'false', 'buffered local wake audio must not look like provider transmission');
  assert.equal(button.attributes['aria-pressed'], 'true', 'the start/stop toggle remains engaged while the session is parked or reconnecting');

  const desktopChat = read('ui/js/desktop/apps/agent-chat.js');
  assert.match(
    desktopChat,
    /data-chat-live-speech data-realtime-speech-launcher/,
    'the desktop chat launcher must receive the shared Live Speech activity state'
  );
}

function testProfileDeleteButtonAlignment() {
  const styles = read('ui/css/config-workspace.css');
  assert.match(read('ui/cfg/realtime_speech.js'), /cfgDeleteButton\(\{ iconOnly: true/);
  assert.match(
    styles,
    /\.cfg-delete-btn\s*\{[\s\S]*?justify-content:\s*center;/,
    'the realtime speech profile delete glyph must be centered inside its square button'
  );
}

function testTranslationParity() {
  const categoryFilters = {
    chat: key => key.startsWith('chat.realtime_'),
    config: key => key.includes('realtime_speech'),
    dashboard: key => key.includes('realtime_speech'),
    desktop: key => key.includes('live_speech')
  };
  for (const [category, filter] of Object.entries(categoryFilters)) {
    const english = JSON.parse(read(`ui/lang/${category}/en.json`));
    const keys = Object.keys(english).filter(filter);
    assert.ok(keys.length > 0, `${category} must contain realtime speech translations`);
    for (const language of languages) {
      const locale = JSON.parse(read(`ui/lang/${category}/${language}.json`));
      for (const key of keys) {
        assert.equal(typeof locale[key], 'string', `${category}/${language} is missing ${key}`);
        assert.ok(locale[key].trim(), `${category}/${language} has an empty ${key}`);
      }
    }
  }
}

await testLocalAudioGate();
testAudioWorkletResampling();
await testParkingTimerAndGuards();
await testActionResultDisplayDeduplication();
await testDesktopVoiceControlsAppsOnce();
await testAgentProgressUsesConfiguredAudio();
await testProgressCancellationAndUserSpeech();
await testTakeoverPeerProbeAndModalContrast();
await testGeminiBinarySetupFrames();
testProviderContractAndSecurityBoundaries();
testLauncherActivityIndicator();
testProfileDeleteButtonAlignment();
testTranslationParity();

console.log('Realtime Speech browser contract tests passed.');
