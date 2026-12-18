// Called from test-runner-unit with its real runtime and fake IDE frame.
// No audio hardware, permissions, network or timers are needed.
import assert from 'node:assert/strict';

export async function checkLiveAudio(R, fakeDOM, build) {
  const calls = [];
  const host = R.createHost({ audioDevice: {
    start() {},
    play(...args) { calls.push(args); },
    level(band) { return band / 4; },
  } });
  const snd = host.imports.wb_snd;
  const handle = host.snd.addSound('buffer');
  assert.equal(snd.loop_sound(0, 1, 0, 1), 5);
  assert.equal(snd.loop_sound(handle, 9, -9, 0.1), 0);
  assert.deepEqual(calls, [['buffer', 4, -1, 0.25, handle, null, true]]);
  assert.equal(snd.sound_level(2), 0.5);
  assert.equal(snd.sound_level(4), 0);
  assert.equal(snd.mic_level(0), -1);
  host.snd.mic = [0.2, 0.15, 0.1, 0.05];
  assert.equal(snd.mic_level(3), 0.05);
  assert.equal(snd.mic_level(-1), -1);
  const msg = { type: 'wb:levels', runId: 'live', levels: host.snd.mic, seq: 1 };
  const clean = R.checkRunnerMessage({ ...msg, extra: true });
  assert.deepEqual(clean, msg);
  assert.notEqual(clean.levels, msg.levels);
  for (const levels of [[], [0, 0, 0, NaN], [0, 0, 1, -1], [1, 1, 1, 1.1], [0, 0, 0, '0'], new Array(4)]) {
    assert.equal(R.checkRunnerMessage({ ...msg, levels }), null);
  }
  assert.equal(R.checkRunnerMessage({ ...msg, levels: null }).levels, null);
  const dom = fakeDOM();
  let tick, share, cancel, ended, request;
  let closed = 0, stopped = 0, denied = 0;
  const stream = { getTracks: () => [{
    stop() { stopped++; },
    addEventListener(name, fn) { if (name === 'ended') ended = fn; },
  }] };
  const listeners = new Map();
  const button = {
    dataset: {}, isConnected: true, setAttribute() {},
    addEventListener(name, fn) { share = fn; },
    removeEventListener() { share = null; },
  };
  document.addEventListener = (name, fn) => listeners.set(name, fn);
  document.removeEventListener = name => listeners.delete(name);
  const saved = new Map();
  function replace(o, key, value) {
    const desc = Object.getOwnPropertyDescriptor(o, key);
    saved.set(key, () => desc ? Object.defineProperty(o, key, desc) : delete o[key]);
    Object.defineProperty(o, key, { value, configurable: true });
  }
  replace(globalThis, 'setInterval', (fn, ms) => { if (ms !== 40) return 101; tick = fn; return 100; }); // 40 ms is the level meter; the watchdog is not driven here
  replace(globalThis, 'clearInterval', id => { if (id === 100) tick = null; });
  replace(globalThis, 'AudioContext', class {
    sampleRate = 48000;
    async resume() {}
    async close() { closed++; }
    createMediaStreamSource() { return { connect(node) { assert.ok(node.getByteFrequencyData); } }; }
    createAnalyser() {
      return {
        frequencyBinCount: 512,
        getFloatTimeDomainData(v) { v.fill(0.25); },
        getByteFrequencyData(v) { v[2] = 50; v[23] = 100; v[90] = 150; },
      };
    }
  });
  replace(globalThis, 'navigator', { mediaDevices: {
    getUserMedia(opts) {
      assert.deepEqual(opts, { audio: true, video: false });
      return new Promise((resolve, reject) => { request = resolve; cancel = reject; });
    },
  } });
  // The parent sends device data over a MessageChannel port; the fake records it with the frame's other posts.
  replace(globalThis, 'MessageChannel', class {
    port1 = { postMessage: (msg, transfer) => dom.frames[0].posted.push({ msg, origin: 'port', transfer }), close() {} };
    port2 = {};
  });
  let runner;
  try {
    const imports = [];
    runner = dom.IDE.createRunner({ host: dom.host, micButton: button, onMicError: () => denied++, api: async () => ({ ...build, imports }) });
    const frame = dom.frames[0];
    dom.send(frame, { type: 'wb:ready' });
    await runner.run({});
    const exit = () => {
      const run = frame.posted.filter(p => p.msg.type === 'wb:run').at(-1).msg;
      dom.send(frame, { type: 'wb:exit', runId: run.runId, status: 'done', exitCode: 0 });
    };
    assert.equal(button.hidden, true);
    exit();
    imports.push('wb_snd.mic_level');
    await runner.run({});
    assert.equal(button.hidden, false);
    await share({ isTrusted: false });
    assert.equal(request, undefined);
    const click = () => share({ isTrusted: true });
    const settle = () => new Promise(resolve => setImmediate(resolve)); // the device shell answers after a few microtasks
    click();
    await Promise.resolve();
    assert.equal(button.dataset.mic, 'pending');
    exit();
    request(stream);
    await settle();
    assert.equal(stopped, 1, 'a stream granted after exit must be stopped immediately');
    assert.equal(button.hidden, true);
    await runner.run({});
    click();
    await Promise.resolve();
    cancel(new Error('permission denied'));
    await settle();
    assert.equal(denied, 1);
    click();
    await Promise.resolve();
    request(stream);
    await settle();
    assert.equal(button.dataset.mic, 'on');
    tick();
    const update = frame.posted.at(-1).msg;
    assert.equal(update.type, 'wb:levels');
    assert.deepEqual(update.levels, [64, 50, 100, 150].map(n => n / 255));
    document.hidden = true;
    listeners.get('visibilitychange')();
    assert.equal(tick, null);
    assert.deepEqual(frame.posted.filter(p => p.msg.type === 'wb:levels').at(-1).msg, { ...update, levels: null, seq: update.seq + 1 });
    ended();
    assert.equal(stopped, 2);
    assert.equal(closed, 3);
  } finally {
    runner?.dispose();
    for (const restore of saved.values()) restore();
  }
  assert.equal(listeners.size, 0);
  assert.equal(share, null);
}
