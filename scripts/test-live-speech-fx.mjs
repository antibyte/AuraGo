import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const source = readFileSync(path.join(root, 'ui/js/desktop/apps/live-speech-fx.js'), 'utf8').replace(/\r\n?/g, '\n');

class TestCustomEvent extends Event {
  constructor(type, options = {}) {
    super(type);
    this.detail = options.detail;
  }
}

function fakeGradient(calls) {
  return {
    addColorStop(offset, color) {
      calls.gradients.push([offset, color]);
    }
  };
}

function loadFX({ reducedMotion = false, lightSurface = false } = {}) {
  const calls = { rects: 0, roundRects: 0, arcs: 0, strokes: 0, lines: 0, gradients: [], clears: 0 };
  const ctx = {
    fillStyle: '', strokeStyle: '', lineWidth: 1, lineCap: '', lineDashOffset: 0,
    globalAlpha: 1, globalCompositeOperation: 'source-over',
    clearRect() { calls.clears++; },
    setTransform() {},
    setLineDash() {},
    fillRect() { calls.rects++; },
    roundRect() { calls.roundRects++; },
    beginPath() {},
    arc() { calls.arcs++; },
    fill() {},
    stroke() { calls.strokes++; },
    moveTo() {},
    lineTo() { calls.lines++; },
    createRadialGradient() { return fakeGradient(calls); },
    createLinearGradient() { return fakeGradient(calls); }
  };
  const canvas = {
    width: 0,
    height: 0,
    getContext: () => ctx,
    getBoundingClientRect: () => ({ width: 440, height: 520 })
  };
  let rafCallback = null;
  let rafCanceled = 0;
  class FakeObserver {
    observe() {}
    disconnect() {}
  }
  const documentFake = {
    hidden: false,
    body: {},
    addEventListener() {},
    removeEventListener() {}
  };
  const context = {
    console,
    Event,
    EventTarget,
    CustomEvent: TestCustomEvent,
    Float32Array,
    Uint8Array,
    performance,
    document: documentFake,
    devicePixelRatio: 1,
    matchMedia: () => ({ matches: reducedMotion }),
    getComputedStyle: () => ({
      getPropertyValue(name) {
        if (name === '--vd-accent') return '#2fc5a9';
        if (name === '--vd-mat-canvas') return lightSurface ? '#f6f1e9' : '#101820';
        return '';
      }
    }),
    ResizeObserver: FakeObserver,
    IntersectionObserver: FakeObserver,
    MutationObserver: FakeObserver,
    requestAnimationFrame(callback) { rafCallback = callback; return 1; },
    cancelAnimationFrame() { rafCanceled++; rafCallback = null; }
  };
  context.window = context;
  vm.createContext(context);
  vm.runInContext(source, context);
  return {
    calls,
    canvas,
    LiveSpeechFX: context.LiveSpeechFX,
    driveFrames(count, start = 0) {
      let now = start;
      for (let i = 0; i < count; i++) {
        const callback = rafCallback;
        rafCallback = null;
        if (!callback) return;
        now += 16;
        callback(now);
      }
    },
    hasPendingFrame: () => rafCallback !== null,
    canceled: () => rafCanceled
  };
}

function fakeRuntime({ withTaps = true } = {}) {
  const runtime = new EventTarget();
  runtime.state = 'listening';
  runtime.muted = false;
  runtime.adapter = {
    getOutputLevel: () => 0,
    getOutputSpectrum: (target) => { target.fill(0); return false; }
  };
  if (withTaps) {
    runtime.getInputSpectrum = (target) => {
      target.fill(120);
      target[20] = 255;
      return true;
    };
    runtime.getInputWaveform = (target) => {
      for (let i = 0; i < target.length; i++) target[i] = Math.sin(i / 18) * 0.8;
      return true;
    };
  }
  return runtime;
}

function level(runtime, rms, speech) {
  runtime.dispatchEvent(new TestCustomEvent('level', { detail: { rms, speech } }));
}

// Real microphone taps drive the halo, the waveform ribbon and the bottom
// equalizer bars.
{
  const harness = loadFX();
  const runtime = fakeRuntime();
  const fx = harness.LiveSpeechFX.create({ canvas: harness.canvas, runtime, enabled: true });
  level(runtime, 0.25, true);
  harness.driveFrames(6);
  assert.ok(harness.calls.roundRects >= 64 * 3, `bottom bars must draw, got ${harness.calls.roundRects} roundRects`);
  assert.ok(harness.calls.arcs > 0, 'halo/orb arcs must draw');
  assert.ok(harness.calls.lines > 0, 'waveform ribbon must draw');
  assert.ok(harness.calls.gradients.length > 0, 'aurora gradients must draw');
  fx.dispose();
}

// Without taps the RMS level event still shapes the fallback animation.
{
  const harness = loadFX();
  const runtime = fakeRuntime({ withTaps: false });
  const fx = harness.LiveSpeechFX.create({ canvas: harness.canvas, runtime, enabled: true });
  level(runtime, 0.3, true);
  harness.driveFrames(6);
  assert.ok(harness.calls.roundRects > 0, 'RMS fallback must still draw bottom bars');
  fx.dispose();
}

// Disabled FX draws nothing new; disposal removes the runtime listeners.
{
  const harness = loadFX();
  const runtime = fakeRuntime();
  const fx = harness.LiveSpeechFX.create({ canvas: harness.canvas, runtime, enabled: true });
  level(runtime, 0.25, true);
  harness.driveFrames(3);
  fx.setEnabled(false);
  assert.ok(harness.canceled() > 0, 'disabling must cancel the animation frame');
  const afterDisable = { ...harness.calls };
  level(runtime, 0.4, true);
  harness.driveFrames(3);
  assert.deepEqual(harness.calls, afterDisable, 'a disabled FX must not draw');
  fx.setEnabled(true);
  harness.driveFrames(2);
  fx.dispose();
  const afterDispose = { ...harness.calls };
  level(runtime, 0.4, true);
  harness.driveFrames(3);
  assert.deepEqual(harness.calls, afterDispose, 'a disposed FX must not draw');
}

// Reduced motion paints one static poster frame and schedules nothing.
{
  const harness = loadFX({ reducedMotion: true });
  const runtime = fakeRuntime();
  const fx = harness.LiveSpeechFX.create({ canvas: harness.canvas, runtime, enabled: true });
  assert.ok(harness.calls.rects > 0, 'reduced motion must paint the static frame');
  assert.equal(harness.hasPendingFrame(), false, 'reduced motion must not animate');
  fx.dispose();
}

console.log('live-speech-fx tests passed');
