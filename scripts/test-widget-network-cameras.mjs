import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { mock } from 'node:test';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const source = readFileSync(path.join(root, 'ui/js/desktop/core/widget-network-cameras-runtime.js'), 'utf8').replace(/\r\n?/g, '\n');

class FakeEl {
  constructor(name) {
    this.name = name;
    this.textContent = '';
    this.hidden = false;
    this.disabled = false;
    this._attrs = {};
    this._handlers = {};
    this._classes = new Set();
    this._props = {};
    this.style = {
      setProperty: (name, value) => { this._props[name] = value; },
      getPropertyValue: (name) => this._props[name] || ''
    };
    this.classList = {
      add: (c) => this._classes.add(c),
      remove: (c) => this._classes.delete(c),
      toggle: (c, force) => { if (force) this._classes.add(c); else this._classes.delete(c); },
      contains: (c) => this._classes.has(c)
    };
  }
  setAttribute(key, value) { this._attrs[key] = value; }
  getAttribute(key) { return this._attrs[key]; }
  removeAttribute(key) {
    delete this._attrs[key];
    if (key === 'src') this.src = undefined;
  }
  addEventListener(type, fn) {
    (this._handlers[type] ||= []).push(fn);
  }
  fire(type) {
    (this._handlers[type] || []).slice().forEach((fn) => fn({ type }));
  }
  querySelector() { return null; }
  closest() { return null; }
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function loadWidget({ streams, disabledStreams = [], reducedMotion = false } = {}) {
  const els = {};
  for (const key of ['root', 'stage', 'name', 'counter', 'image', 'static', 'placeholder', 'hold', 'prev', 'next', 'open', 'openLabel']) {
    els[key] = new FakeEl(key);
  }
  const ctxCalls = { put: 0, lastData: null };
  const fakeCtx = {
    createImageData(width, height) {
      return { width, height, data: new Uint8ClampedArray(width * height * 4) };
    },
    putImageData(image) {
      ctxCalls.put++;
      ctxCalls.lastData = image.data;
    }
  };
  els.static.getContext = () => fakeCtx;
  els.open.querySelector = (sel) => (sel.includes('open-label') ? els.openLabel : null);

  const bySelector = new Map([
    ['.vd-cam', els.root],
    ['[data-cam="stage"]', els.stage],
    ['[data-cam="name"]', els.name],
    ['[data-cam="counter"]', els.counter],
    ['[data-cam="image"]', els.image],
    ['[data-cam="static"]', els.static],
    ['[data-cam="placeholder"]', els.placeholder],
    ['[data-cam="hold"]', els.hold],
    ['[data-cam="prev"]', els.prev],
    ['[data-cam="next"]', els.next],
    ['[data-cam="open"]', els.open]
  ]);
  const container = {
    _html: '',
    set innerHTML(value) { this._html = value; },
    get innerHTML() { return this._html; },
    querySelector(sel) { return bySelector.get(sel) || null; },
    closest() { return null; }
  };

  const cleanups = [];
  const context = {
    console,
    Date,
    Math,
    Uint8ClampedArray,
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
    document: Object.assign(new FakeEl('document'), {
      hidden: false,
      body: { dataset: {} },
      removeEventListener() {}
    }),
    iconMarkup: () => '<svg></svg>',
    t: (key) => key,
    api: async () => ({ streams, disabled_streams: disabledStreams }),
    registerWidgetCleanup: (fn) => cleanups.push(fn),
    desktopReadonly: () => false,
    persistWidgetRecord: async () => {},
    widgetConfig: (record) => (record && record.config) || {},
    openApp: () => {}
  };
  context.window = context;
  context.matchMedia = () => ({ matches: reducedMotion });
  vm.createContext(context);
  vm.runInContext(source, context);
  context.renderNetworkCamerasWidget(container, { id: 'builtin-network-cameras', config: {} });
  return { els, container, ctxCalls, cleanups, document: context.document };
}

// Each visible tick requests a fresh snapshot, even after an outage. A slow
// response must be allowed to finish before the next request replaces it.
{
  mock.timers.enable({ apis: ['Date', 'setTimeout', 'setInterval'] });
  try {
    const streams = [{ id: 'one', revision: 1 }, { id: 'two' }];
    const { els, cleanups, document } = loadWidget({ streams, reducedMotion: true });
    await new Promise(resolve => setImmediate(resolve));
    const first = els.image.src;
    els.image.complete = true;
    mock.timers.tick(999);
    assert.equal(els.image.src, first);
    mock.timers.tick(1);
    const second = els.image.src;
    assert.notEqual(second, first, 'request a new frame after one second');
    assert.match(second, /\/thumbnail\/one\.jpg\?.*cache=0&/, 'bypass the server snapshot cache');

    els.image.complete = false;
    mock.timers.tick(250);
    els.hold.fire('click');
    assert.equal(els.image.src, second, 'holding the camera must not restart a pending frame');
    mock.timers.tick(750);
    assert.equal(els.image.src, second, 'do not cancel a slow frame');
    els.image.complete = true;
    els.image.fire('error');
    mock.timers.tick(1000);
    assert.notEqual(els.image.src, second, 'retry on the next tick');
    const firstRetry = els.image.src;
    assert.match(firstRetry, /&preview=[a-z0-9-]+/i, 'preview has an ephemeral id');
    els.image.fire('error');
    mock.timers.tick(1999);
    assert.equal(els.image.src, firstRetry, 'a repeated outage backs off');
    mock.timers.tick(1);
    assert.notEqual(els.image.src, firstRetry, 'second failure retries after two seconds');
    const unchanged = els.image.src;
    els.image.fire('error');
    mock.timers.tick(100);
    document.fire('visibilitychange');
    mock.timers.tick(1);
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(els.image.src, unchanged, 'unchanged metadata preserves retry delay');
    streams[0].revision++;
    document.fire('visibilitychange');
    mock.timers.tick(1);
    await new Promise(resolve => setImmediate(resolve));
    assert.notEqual(els.image.src, unchanged, 'a replacement source retries immediately');
    assert.equal(els.image.src.split('&preview=')[1], firstRetry.split('&preview=')[1]);
    els.image.fire('load');
    els.image.fire('error');
    const beforeReset = els.image.src;
    mock.timers.tick(1000);
    assert.notEqual(els.image.src, beforeReset, 'a successful frame resets the delay');
    const retry = els.image.src;
    document.hidden = true;
    mock.timers.tick(1000);
    assert.equal(els.image.src, retry, 'pause in a hidden tab');
    document.hidden = false;
    document.fire('visibilitychange');
    assert.notEqual(els.image.src, retry, 'refresh immediately on return');
    els.image.complete = false;
    els.next.fire('click');
    assert.match(els.image.src, /\/thumbnail\/two\.jpg\?/, 'a camera switch replaces a pending frame');
    cleanups.forEach(fn => fn());
  } finally {
    mock.timers.reset();
  }
}

// A broken stream swaps the picture for animated analog static in the same
// stage rectangle; a successful frame swaps back and stops the noise timer.
{
  const { els, container, ctxCalls, cleanups } = loadWidget({ streams: [{ id: 'cam1', name: 'IPC_1' }] });
  assert.ok(container.innerHTML.includes('data-cam="static"'), 'stage markup must contain the static canvas');
  assert.ok(container.innerHTML.includes('vd-cam-static'), 'static canvas must carry its class');
  await sleep(30);
  assert.ok(String(els.image.src).includes('/thumbnail/cam1.jpg'), 'enabled camera must load its thumbnail');
  assert.equal(els.static.hidden, true, 'static stays hidden while a frame shows');

  els.image.fire('error');
  assert.equal(els.static.hidden, false, 'a broken stream must show the static canvas');
  assert.equal(els.image.hidden, true, 'the broken image must hide behind the static');
  assert.equal(els.stage.classList.contains('has-static'), true, 'stage must gain the has-static marker');
  assert.equal(els.placeholder.hidden, false, 'the unavailable label stays visible over the static');
  assert.equal(els.placeholder.textContent, 'desktop.widget_cameras_unavailable');

  const before = ctxCalls.put;
  await sleep(300);
  assert.ok(ctxCalls.put >= before + 2, `static must animate, only ${ctxCalls.put - before} frames in 300 ms`);
  const data = ctxCalls.lastData;
  assert.ok(data && data.length === 192 * 108 * 4, 'static frame must fill the low-res canvas');
  let varies = false;
  for (let i = 4; i < 4000; i += 4) {
    if (data[i] !== data[0]) { varies = true; break; }
  }
  assert.ok(varies, 'static frame must contain per-pixel noise, not a flat fill');

  els.image.naturalWidth = 640;
  els.image.naturalHeight = 360;
  els.image.fire('load');
  assert.equal(els.static.hidden, true, 'a recovered frame must hide the static');
  assert.equal(els.image.hidden, false, 'a recovered frame must show the image again');
  assert.equal(els.placeholder.hidden, true, 'a recovered frame must hide the label');
  assert.equal(els.stage.classList.contains('has-static'), false);
  assert.equal(els.stage.style.getPropertyValue('--vd-cam-aspect'), '640 / 360', 'a loaded frame must give the stage its own aspect ratio');
  const settled = ctxCalls.put;
  await sleep(220);
  assert.equal(ctxCalls.put, settled, 'the static timer must stop after recovery');

  els.image.fire('error');
  assert.equal(els.static.hidden, false, 'a second outage must show static again');
  assert.equal(els.stage.style.getPropertyValue('--vd-cam-aspect'), '640 / 360', 'the outage picture must keep the camera image rectangle');
  cleanups.forEach((fn) => fn());
  const disposed = ctxCalls.put;
  await sleep(220);
  assert.equal(ctxCalls.put, disposed, 'disposal must stop the static timer');
  assert.equal(els.image.src, undefined, 'disposal must drop the image source');
}

// The static must cover exactly the rectangle the camera image had: the stage
// keeps the last loaded frame's aspect ratio through the outage, and a frame
// without a natural size never resets it.
{
  const { els, cleanups } = loadWidget({ streams: [{ id: 'cam1', name: 'IPC_1' }] });
  await sleep(30);
  assert.equal(els.stage.style.getPropertyValue('--vd-cam-aspect'), '', 'without a frame the stylesheet default ratio applies');

  els.image.naturalWidth = 1280;
  els.image.naturalHeight = 720;
  els.image.fire('load');
  assert.equal(els.stage.style.getPropertyValue('--vd-cam-aspect'), '1280 / 720', 'the stage must follow the frame that loaded');

  els.image.fire('error');
  assert.equal(els.static.hidden, false, 'a broken stream must show the static canvas');
  assert.equal(els.stage.style.getPropertyValue('--vd-cam-aspect'), '1280 / 720', 'the static must stay as large as the camera image was');

  els.image.naturalWidth = 0;
  els.image.naturalHeight = 0;
  els.image.fire('load');
  assert.equal(els.stage.style.getPropertyValue('--vd-cam-aspect'), '1280 / 720', 'a frame without a natural size must keep the last known ratio');
  cleanups.forEach((fn) => fn());
}

// A disabled camera keeps its text placeholder; no static is shown.
{
  const { els, cleanups } = loadWidget({ streams: [], disabledStreams: [{ id: 'off1', name: 'Off' }] });
  await sleep(30);
  assert.equal(els.placeholder.textContent, 'desktop.widget_cameras_disabled');
  els.image.fire('error');
  assert.equal(els.static.hidden, true, 'a disabled camera must not show static');
  assert.equal(els.placeholder.textContent, 'desktop.widget_cameras_disabled');
  cleanups.forEach((fn) => fn());
}

// Reduced motion gets one still noise frame and no animation loop.
{
  const { els, ctxCalls, cleanups } = loadWidget({ streams: [{ id: 'cam1', name: 'IPC_1' }], reducedMotion: true });
  await sleep(30);
  els.image.fire('error');
  assert.equal(els.static.hidden, false, 'reduced motion still shows the static picture');
  assert.equal(ctxCalls.put, 1, 'reduced motion must paint exactly one static frame');
  await sleep(220);
  assert.equal(ctxCalls.put, 1, 'reduced motion must not animate the static');
  cleanups.forEach((fn) => fn());
}

console.log('network cameras widget refresh and static tests passed');
