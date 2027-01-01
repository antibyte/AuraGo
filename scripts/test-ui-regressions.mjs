import { loadConfigRuntime, configTestElement } from './config-test-runtime.mjs';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function read(relativePath) {
  return readFileSync(path.join(root, relativePath), 'utf8').replace(/\r\n?/g, '\n');
}

function sourceBetween(source, startMarker, endMarker) {
  const start = source.indexOf(startMarker);
  const end = source.indexOf(endMarker, start + startMarker.length);
  assert.notEqual(start, -1, `missing source marker ${startMarker}`);
  assert.notEqual(end, -1, `missing source marker ${endMarker}`);
  return source.slice(start, end);
}

function testDesktopRecentFilesExcludeDirectoryContexts() {
  const source = read('ui/js/desktop/core/session-runtime.js');
  const helperSource = source.slice(source.indexOf("const RECENT_FILES_KEY ="));
  const stored = new Map([['aurago.desktop.recentFiles.v2', [
    { path: 'desktop', name: 'desktop', appId: 'files', openedAt: 1 },
    { path: 'projects/demo', name: 'demo', appId: 'terminal', openedAt: 2 },
    { path: 'documents/report.md', name: 'stale', appId: 'notes', openedAt: 3 }
  ]]]);
  const context = {
    Set,
    Date,
    JSON,
    normalizeDesktopPath: value => String(value || '').replace(/\\/g, '/').replace(/\/+/g, '/').replace(/^\.\//, '').trim(),
    pathBaseName: value => String(value || '').split('/').filter(Boolean).pop() || '',
    readJSONStorage: (key, fallback) => stored.has(key) ? stored.get(key) : fallback,
    writeJSONStorage: (key, value) => stored.set(key, value)
  };
  vm.createContext(context);
  vm.runInContext(`${helperSource}; globalThis.readRecentFilesForTest = readRecentFiles; globalThis.recordRecentFileForTest = recordRecentFile;`, context);

  assert.deepEqual(Array.from(context.readRecentFilesForTest(), entry => ({ path: entry.path, kind: entry.kind })), [
    { path: 'documents/report.md', kind: 'file' }
  ]);
  context.recordRecentFileForTest('documents', 'files', 'directory');
  context.recordRecentFileForTest('documents/guide.md', 'viewer');
  assert.deepEqual(Array.from(context.readRecentFilesForTest(), entry => entry.path), [
    'documents/guide.md',
    'documents/report.md'
  ]);
  assert.equal(stored.get('aurago.desktop.recentFiles.v2').some(entry => entry.path === 'documents'), false);

  const shell = read('ui/js/desktop/core/window-shell-runtime.js');
  assert.match(shell, /recordRecentFile\(context\.path, appId, context\.pathKind\)/);
  assert.match(shell, /if \(!sessionRestore && windowContext\.path\) recordRecentFile\(windowContext\.path, appId, windowContext\.pathKind\)/);
  const gameMaker = read('ui/js/desktop/apps/game-maker-studio.js');
  assert.match(gameMaker, /openApp\('code-studio', \{ path: state\.project\.project_key, pathKind: 'directory' \}\)/);
}

async function testBrowserAudioLeaseUsesExclusiveWebLock() {
  const source = read('ui/js/shared/browser-audio-lease.js');
  const values = new Map();
  let lockHeld = false;
  let nextID = 0;
  const locks = {
    request(_name, options, callback) {
      assert.equal(options.mode, 'exclusive');
      assert.equal(options.ifAvailable, true);
      if (lockHeld) return Promise.resolve(callback(null));
      lockHeld = true;
      return Promise.resolve(callback({ name: 'aurago-browser-audio' })).finally(() => {
        lockHeld = false;
      });
    }
  };
  const localStorage = {
    getItem(key) { return values.has(key) ? values.get(key) : null; },
    setItem(key, value) { values.set(key, String(value)); },
    removeItem(key) { values.delete(key); }
  };
  function loadLeaseRuntime() {
    const sessionValues = new Map();
    const window = {
      crypto: { randomUUID: () => `lease-${++nextID}` },
      addEventListener() {}
    };
    const context = {
      window,
      navigator: { locks },
      localStorage,
      sessionStorage: {
        getItem(key) { return sessionValues.has(key) ? sessionValues.get(key) : null; },
        setItem(key, value) { sessionValues.set(key, String(value)); }
      },
      BroadcastChannel: class {
        addEventListener() {}
        postMessage() {}
      },
      Uint8Array,
      Array,
      Date,
      JSON,
      String,
      Number,
      Error,
      setInterval,
      clearInterval,
      setTimeout
    };
    vm.runInNewContext(source, context);
    return window.AuraBrowserAudioLease;
  }

  const first = loadLeaseRuntime();
  const second = loadLeaseRuntime();
  const firstLease = await first.acquire('sip-phone', 'first-tab');
  await assert.rejects(
    second.acquire('realtime-speech', 'second-tab'),
    error => error && error.code === 'audio_session_busy'
  );
  first.release(firstLease.token);
  await Promise.resolve();
  await Promise.resolve();
  const secondLease = await second.acquire('realtime-speech', 'second-tab');
  second.release(secondLease.token);
}

function testVersionedServiceWorkerRegistration() {
  const shared = read('ui/js/shared/shared-core.js');
  const helperSource = sourceBetween(shared, 'function serviceWorkerURL()', 'async function initPWA()');
  const context = {
    URL,
    encodeURIComponent,
    window: { AURAGO_BUILD_VERSION: 'build 42' },
    document: { querySelector: () => null }
  };
  vm.createContext(context);
  vm.runInContext(`${helperSource}; globalThis.result = serviceWorkerURL();`, context);
  assert.equal(context.result, '/sw.js?v=build%2042');
  context.window.AURAGO_BUILD_VERSION = 'dev';
  vm.runInContext('globalThis.devResult = serviceWorkerURL();', context);
  assert.equal(context.devResult, '/sw.js');
  assert.match(sourceBetween(shared, 'function initShared()', 'function initHeaderTouchActivation()'), /entryPage === 'setup'[\s\S]*initPWA\(\)/);

  const initPWA = sourceBetween(shared, 'async function initPWA()', 'async function _subscribePush');
  // Registration uses a versioned URL helper and may retry once after a transient failure.
  assert.match(initPWA, /const swURL = serviceWorkerURL\(\);/);
  assert.match(initPWA, /navigator\.serviceWorker\.register\(swURL,\s*\{\s*updateViaCache:\s*'none'\s*\}\)/);
  assert.match(initPWA, /await new Promise\(resolve => setTimeout\(resolve, 1500\)\)/);
  assert.doesNotMatch(initPWA, /register\('\/sw\.js'\)/);

  const chat = read('ui/index.html');
  assert.match(chat, /data-sw-url="\/sw\.js\?v=\{\{\.BuildVersion\}\}"/);
  const chatRegistration = read('ui/js/shared/register-sw.js');
  const registrations = [];
  vm.runInNewContext(chatRegistration, {
    console,
    location: { protocol: 'https:' },
    navigator: {
      serviceWorker: {
        register(url, options) {
          registrations.push({ url, options });
          return Promise.resolve({ scope: '/' });
        }
      }
    },
    document: { currentScript: { dataset: { swUrl: '/sw.js?v=chat-build' } } }
  });
  assert.equal(registrations.length, 1);
  assert.equal(registrations[0].url, '/sw.js?v=chat-build');
  assert.equal(registrations[0].options.updateViaCache, 'none');
}

function testAuraSSEResumesWhenVisibleAfterFrozenConnection() {
  const shared = read('ui/js/shared/shared-core.js');
  const source = sourceBetween(shared, 'window.AuraSSE = (function ()', '// TAILSCALE LOGIN WATCHER');
  const sources = [];
  const documentListeners = {};
  const windowListeners = {};
  class FakeEventSource {
    constructor(url) {
      this.url = url;
      this.readyState = FakeEventSource.CONNECTING;
      sources.push(this);
    }
    close() {
      this.readyState = FakeEventSource.CLOSED;
      this.closed = true;
    }
  }
  FakeEventSource.CONNECTING = 0;
  FakeEventSource.OPEN = 1;
  FakeEventSource.CLOSED = 2;

  const document = {
    visibilityState: 'visible',
    addEventListener(type, fn) {
      (documentListeners[type] = documentListeners[type] || []).push(fn);
    }
  };
  const window = {
    location: { pathname: '/' },
    navigator: { standalone: true },
    matchMedia(query) {
      return { matches: query === '(display-mode: standalone)' };
    },
    AuraDisposer: { add() {} },
    addEventListener(type, fn) {
      (windowListeners[type] = windowListeners[type] || []).push(fn);
    }
  };
  const context = {
    window,
    document,
    EventSource: FakeEventSource,
    localStorage: { getItem: () => 's1' },
    encodeURIComponent,
    setTimeout() { return 0; },
    clearTimeout() {},
    fetch() { return Promise.resolve({ ok: true, status: 200, json: async () => ({}) }); }
  };
  vm.runInNewContext(`${source}\nthis.AuraSSE = window.AuraSSE;`, context);

  assert.ok(documentListeners.visibilitychange, 'PWA resume must listen for visibilitychange');
  assert.ok(windowListeners.pageshow, 'PWA resume must listen for pageshow');
  assert.ok(windowListeners.online, 'PWA resume must listen for online');
  assert.ok(documentListeners.freeze, 'frozen PWAs must drop the dead EventSource');

  context.AuraSSE.connect();
  assert.equal(sources.length, 1);
  sources[0].readyState = FakeEventSource.OPEN;
  sources[0].onopen();
  assert.equal(context.AuraSSE.isConnected(), true);

  document.visibilityState = 'hidden';
  documentListeners.visibilitychange.forEach(fn => fn({ type: 'visibilitychange' }));
  assert.equal(sources.length, 1, 'backgrounding must not tear down a browser EventSource');

  document.visibilityState = 'visible';
  documentListeners.visibilitychange.forEach(fn => fn({ type: 'visibilitychange' }));
  assert.equal(sources.length, 2, 'foregrounding a standalone PWA must open a new EventSource');
  assert.equal(sources[0].closed, true);
  assert.match(sources[1].url, /session_id=s1/);
}

// Evaluate the actual lazy modules and override only services outside each test.
function loadGameMakerModules(context) {
  context.window ||= {};
  context.window.GameMakerStudioModals = context;
  Object.assign(context, { TextEncoder, AbortController, setInterval: () => 1, clearInterval() {} });
  vm.createContext(context);
  for (const suffix of ['-projects', '-conversation', '-events', '-viewport', '-dialogs', '-jobs', '']) {
    vm.runInContext(read('ui/js/desktop/apps/game-maker-studio' + suffix + '.js'), context);
  }
  const parts = context.window.GameMakerStudioParts;
  context.realParts = { ...parts };
  for (const key of Object.keys(parts)) {
    if (key in context) parts[key] = context[key];
    else context[key] = parts[key];
  }
}

function gameMakerOutcomeCard(context, state) {
  let card;
  const conversation = { querySelector: () => null, appendChild(value) { card = value; } };
  context.scrollConversation = () => {};
  context.renderOutcomeCard({ ...state, container: {
    querySelector: selector => selector === '[data-gm-conversation]' ? conversation : null
  } });
  return card;
}

async function testGameMakerAsyncIsolation() {
  const notices = [], listeners = new Map();
  const context = {
    EventSource: class { addEventListener(type, cb) { listeners.set(type, cb); } close() {} },
    autoGrow() {}, renderConversation() {}, syncJobControls() {}, scrollConversation() {},
    syncDiagnosticsControls() {}, stopElapsed() {}, renderPlanCard() {}, clearDiagnostics() {}
  };
  loadGameMakerModules(context);
  const input = {}, button = {};
  const form = { querySelector: key => key === 'textarea' ? input : button };
  const state = {
    context: { t: String, esc: String, notify: notice => notices.push(notice) },
    capabilities: { allow_edit: true }, api: {}, messages: [], project: { id: 'a' },
    container: { querySelector: key => key === '[data-gm-change-form]' ? form : null }
  };
  for (const resume of [false, true]) {
    for (const reject of [false, true]) {
      const job = Promise.withResolvers();
      state.api.startJob = () => job.promise;
      input.disabled = false;
      input.value = 'first';
      const pending = context.submitChange(state, resume, '', { model: 'old', provider_id: 'p' });
      assert.ok(state.pendingStart);
      context.releaseView(state);
      state.project = { id: 'b' };
      if (reject) {
        context.releaseView(state);
        state.project = { id: 'a' };
      }
      state.messages = [{ content: 'current' }];
      input.value = 'current';
      if (reject) job.reject(new Error('old'));
      else job.resolve({ id: 'late', status: 'queued', prompt: 'old' });
      assert.equal(await pending, false);
      assert.equal(state.job, null);
      assert.equal(state.project.model, undefined);
      assert.equal(input.value, 'current');
      assert.deepEqual(state.messages, [{ content: 'current' }]);
    }
  }
  for (const reject of [false, true]) {
    state.project = { id: 'a' };
    const grant = Promise.withResolvers();
    state.api.previewGrant = () => grant.promise;
    const pending = context.refreshPreview(state, { skipFlush: true });
    const signal = state.previewAbort.signal;
    context.releaseView(state);
    state.project = null;
    assert.equal(signal.aborted, true);
    if (reject) grant.reject(new Error('deleted'));
    else grant.resolve({ url: 'old' });
    await pending;
    assert.equal(state.frame, null);
    assert.equal(state.previewGrant, null);
  }
  assert.equal(notices.length, 0);
  state.project = { id: 'a' };
  state.lastEventID = 33;
  state.api.eventURL = (id, after) => { assert.equal(after, 33); return '/events'; };
  context.connectEvents(state);
  listeners.get('build_started')({ data: JSON.stringify({ id: 34, payload: { build_id: 'fresh' } }) });
  assert.equal(state.buildID, 'fresh', 'new events between snapshot and stream_ready must be applied');
  assert.equal(state.lastEventID, 34);
}

async function testGameMakerDiagnosticBudgetAndHistory() {
  const context = {}, notices = [];
  loadGameMakerModules(context);
  vm.runInContext(read('ui/js/desktop/apps/game-maker-studio-api.js'), context);
  const state = { project: { id: 'p' }, previewProjectID: 'p',
    context: { t: String, esc: String, notify: notice => notices.push(notice) },
    diagnostics: Array.from({ length: 110 }, (_, n) => ({ level: 'runtime', message: n + '\u0001'.repeat(2000) })),
    previewDiagnostics: [{ level: 'runtime', message: 'same' }] };
  state.diagnostics.push({ level: 'error', message: 'same', file: 'main.js' });
  const api = context.window.GameMakerStudioAPI.create(async () => {
    throw Object.assign(new Error('/private/data'), { status: 409, body: { code: 'busy' } });
  }, String);
  await api.startJob('p', {}).catch(error => context.fail(state, error));
  assert.equal(notices[0].message, 'game_maker.error_busy');
  for (const n of [10, 80000]) {
    const body = { prompt: '界'.repeat(n) };
    const items = body.preview_diagnostics = context.currentPreviewDiagnostics(state, body);
    assert.equal(items[0].file, 'main.js');
    assert.equal(items.filter(item => item.message === 'same').length, 1);
    assert.equal(items.some(item => item.message === notices[0].message), false);
    assert.ok(items.every(item => item.message.length <= 1000));
    if (n === 10) assert.equal(items.length, 20);
    assert.ok(Buffer.byteLength(JSON.stringify(body)) <= 256 * 1024);
  }
  const button = { insertAdjacentHTML(where, html) {
    assert.equal(where, 'afterend'); assert.ok(html.includes('old')); log.scrollHeight += 90;
  }, remove() { this.removed = true; } };
  const log = { scrollHeight: 200, scrollTop: 7, querySelector: () => button };
  state.container = { querySelector: () => log };
  state.messages = [{ id: 5 }];
  state.hasOlder = true;
  let calls = 0;
  state.api = { async olderMessages(id, before) {
    calls++; assert.equal(id, 'p'); assert.equal(before, 5);
    return { messages: [{ id: 2, content: 'old' }, { id: 5 }], has_older: false };
  }};
  await Promise.all([context.loadOlderMessages(state), context.loadOlderMessages(state)]);
  assert.equal(calls, 1);
  assert.deepEqual(state.messages.map(item => item.id), [2, 5]);
  assert.equal(log.scrollTop, 97);
  assert.ok(button.removed);
}

async function testGameMakerEventConnectionLifecycle() {
  const sources = [], statuses = [], phases = {};
  const context = {
    EventSource: class { constructor() { sources.push(this); } addEventListener() {} close() { this.closed = true; } },
    document: { createElement: () => ({ setAttribute() {} }) },
    eventTypes: ['job_status'], terminalStatuses: new Set(['ready', 'failed', 'cancelled']),
    updateStatus(_state, status) { statuses.push(status); }, syncJobControls() {}, stopElapsed() {},
    renderProjects() {},
    async reloadProjectRecord() {}, refreshWorkspaceDrift() {}, window: {}
  };
  loadGameMakerModules(context);
  const state = { project: { id: 'bo', status: 'draft' }, job: { id: 'job', status: 'building', started_at: '2026-01-02T00:00:00Z' },
    api: { eventURL: () => '/events' }, container: { querySelector: selector => selector === '[data-gm-phases]' ? phases : null }, context: { t: key => key, esc: String } };
  context.connectEvents(state);
  const first = sources[0];
  first.onerror();
  assert.equal(statuses.at(-1), 'reconnecting');
  first.onopen();
  assert.equal(statuses.at(-1), 'building', 'open without replayed events restores job state');
  assert.equal(state.reconnecting, false);
  context.handleJobStatus(state, { status: 'cancelled', error: 'Game creation exceeded its time limit.' });
  await Promise.resolve();
  assert.equal(state.jobStartedAt, Date.parse(state.job.started_at), 'reload retains the server start time');
  assert.ok(phases.innerHTML.includes('data-phase="building"') && !phases.innerHTML.includes('is-current'), 'terminal jobs leave the active building phase');
  assert.equal(state.latestJob.status, 'cancelled');
  assert.equal(state.latestJob.error, 'Game creation exceeded its time limit.');
  const card = gameMakerOutcomeCard(context, state);
  assert.equal(card.className, 'gm-result-card is-cancelled');
  assert.ok(card.innerHTML.includes(state.latestJob.error), 'the result card retains the cancellation reason');
  assert.ok(card.innerHTML.includes('<details class="gm-result-details">'), 'the raw reason sits behind a details control');
  // Old jobs carry code "internal" with the raw message: the message decides the hint.
  const code = (error, error_code, kind = 'error') => gameMakerOutcomeCard(context, {
    ...state, context: { ...state.context, t: key => key.replace('game_maker.failure_hint_', '') },
    latestJob: { status: kind === 'error' ? 'failed' : 'cancelled', error, error_code }
  }).innerHTML.match(/class="gm-result-hint">([^<]+)/)[1];
  assert.equal(code('Game Maker agent loop: model response incomplete (length); output was not applied', 'internal'), 'model');
  assert.equal(code('Game Maker agent loop: tool_limit_final_response_invalid', 'internal'), 'tool_limit');
  assert.equal(code('agent stopped without finish; draft retained', 'internal'), 'unfinished');
  assert.equal(code('build failed', 'unfinished'), 'unfinished');
  assert.equal(code('boom', 'internal'), 'internal');
  assert.equal(code('boom', '', 'cancelled'), 'cancelled');
  const editCard = gameMakerOutcomeCard(context, { ...state, project: { id: 'bo', current_revision: 3 }, latestJob: { status: 'failed', error: 'x' } });
  assert.ok(editCard.innerHTML.includes('game_maker.job_failed_edit_title') && editCard.innerHTML.includes('game_maker.failure_live_unchanged'), 'a failed edit names the unchanged live version');
  for (const status of ['cancelled', 'failed', 'ready']) {
    state.job.status = status;
    first.onerror(); first.onopen();
    assert.deepEqual(statuses.slice(-2), [status, status], 'transport cannot obscure a terminal job');
  }
  context.closeEvents(state);
  assert.equal(first.closed, true);
  assert.equal(state.reconnecting, false);
  context.connectEvents(state);
  const count = statuses.length;
  first.onerror(); first.onopen();
  assert.equal(statuses.length, count, 'old project stream cannot update the new project');
  state.disposed = true;
  sources[1].onerror(); sources[1].onopen();
  assert.equal(statuses.length, count, 'disposed windows ignore late callbacks');

  // A project refresh must retain the terminal job badge and ignore old responses.
  context.window.GameMakerStudioParts.setButton = () => {};
  state.disposed = false; state.capabilities = {}; state.job.status = 'cancelled';
  const meta = new Map([['[data-gm-title]', {}], ['[data-gm-engine]', {}]]);
  state.container.querySelector = selector => meta.get(selector) || null;
  context.renderProjectMeta(state);
  assert.equal(statuses.at(-1), 'cancelled', 'draft project metadata must not overwrite cancelled job');
  let resolve;
  state.api.getProject = () => new Promise(done => { resolve = done; });
  context.reloadProjectRecord = context.realParts.reloadProjectRecord;
  const pending = context.reloadProjectRecord(state);
  state.project = { id: 'new-project' };
  resolve({ project: { id: 'bo' } });
  await pending;
  assert.equal(state.project.id, 'new-project');
}

async function testGameMakerJobEventOwnership() {
  const listeners = new Map(), phases = {};
  const context = {
    EventSource: class { addEventListener(type, fn) { listeners.set(type, fn); } },
    document: { createElement: () => ({ setAttribute() {} }) },
    eventTypes: ['job_status', 'phase', 'preview_reload', 'validation_reset', 'stream_ready'],
    terminalStatuses: new Set(['ready', 'failed', 'cancelled']),
    updateStatus(state, status) { state.displayStatus = status; },
    stopElapsed() {}, phaseMarkup: (_state, phase) => phase,
    renderProjects() {}, async reloadProjectRecord() {},
    refreshWorkspaceDrift() {},
    refreshPreview(state) { state.reloads = (state.reloads || 0) + 1; }, window: {}
  };
  context.syncJobControls = state => { state.jobActive = !context.terminalStatuses.has(state.job.status); };
  loadGameMakerModules(context);
  const job = { id: 'new', status: 'building', created_at: '2026-01-02T00:00:00Z' };
  const state = { project: { id: 'project' }, job: { ...job }, activeJob: { job_id: 'new' }, jobActive: true,
    api: { eventURL: () => '/events' }, container: { querySelector: selector => selector === '[data-gm-phases]' ? phases : null }, context: { t: String, esc: String } };
  const emit = (type, id, payload) => listeners.get(type)({ data: JSON.stringify({ type, job_id: id, payload }) });
  context.connectEvents(state);
  for (const replay of [true, false]) {
    if (!replay) emit('stream_ready', '', {});
    emit('job_status', 'old', { status: 'queued', job: { id: 'old', created_at: '2026-01-01T00:00:00Z' } });
    emit('job_status', 'old', { status: 'ready', job: { id: 'old', status: 'ready' } });
    emit('phase', 'old', { phase: 'planning' });
    emit('preview_reload', 'old', {});
    emit('validation_reset', 'old', {});
    assert.equal(state.job.id, 'new');
    assert.equal(state.job.status, 'building');
    assert.equal(state.jobActive, true);
    assert.equal(state.activeJob.job_id, 'new');
    assert.equal(state.reloads, undefined);
    assert.equal(state.latestJob, undefined);
  }
  // A job started in another Studio window still advances this window.
  emit('job_status', 'next', { status: 'queued', job: { id: 'next', status: 'queued', created_at: '2026-01-03T00:00:00Z' } });
  emit('phase', 'next', { phase: 'building' });
  emit('job_status', 'new', { status: 'cancelled' });
  assert.equal(state.job.id, 'next');
  assert.equal(state.job.status, 'building');
  assert.equal(state.activeJob.job_id, 'next');
  emit('preview_reload', '', {});
  assert.equal(state.reloads, 1, 'project revision events without a job remain valid');
  emit('job_status', 'next', { status: 'ready' });
  await Promise.resolve();
  assert.equal(state.activeJob, null);
  assert.equal(state.jobActive, false);
  assert.equal(state.latestJob.status, 'ready');
  assert.equal(state.latestJob.id, 'next');
  assert.equal(gameMakerOutcomeCard(context, state).className, 'gm-result-card is-success');
  // An active job from capabilities has no timestamp until its own replayed start.
  state.job = { id: 'active', status: 'building' };
  context.connectEvents(state);
  emit('job_status', 'old', { status: 'queued', job: { id: 'old', created_at: '2026-01-01T00:00:00Z' } });
  assert.equal(state.job.id, 'active');
  emit('job_status', 'active', { status: 'queued', job: { id: 'active', status: 'queued', created_at: '2026-01-04T00:00:00Z' } });
  emit('phase', 'active', { phase: 'building' });
  emit('stream_ready', '', {});
  assert.equal(state.job.id, 'active');
  assert.equal(state.job.status, 'building');
  state.activeJob = { job_id: 'another-project-job', project_id: 'another-project' };
  emit('job_status', 'active', { status: 'ready' });
  assert.equal(state.activeJob.job_id, 'another-project-job', 'history must not clear another project writer');
}

function testGameMakerAgentCapturesPreserveInteractivePreview() {
  const images = [], status = {}, frame = { contentWindow: {} }, grant = { token: 'parent-only', revision: 3 };
  const panel = {
    hidden: true,
    querySelector: selector => selector === '[data-gm-visual-status]' ? status : images[0],
    querySelectorAll: () => images,
    append: image => images.push(image),
    replaceChildren: () => images.splice(0)
  };
  const context = { window: {}, document: { createElement(tag) {
    assert.equal(tag, 'img');
    const image = { dataset: {}, addEventListener(type, listener, options) {
      assert.equal(type, 'error');
      assert.equal(options.once, true);
      image.fail = listener;
    }, remove() { images.splice(images.indexOf(image), 1); } };
    return image;
  } } };
  vm.runInNewContext(read('ui/js/desktop/apps/game-maker-studio-preview.js'), context);
  const preview = context.window.GameMakerStudioPreview;
  const state = { frame, previewGrant: grant, project: { id: 'p' }, context: { t: String },
    container: { querySelector: () => panel } };
  const capture = id => ({ id: String(id), build_id: 'build-' + id,
    url: '/api/game-maker/projects/p/agent-captures/job/' + id });
  for (const url of ['/api/game-maker/projects/other/agent-captures/job/0', '/api/game-maker/projects/p/preview',
    'https://example.test/api/game-maker/projects/p/agent-captures/job/0', 'data:image/png;base64,AA==']) {
    preview.showAgentCapture(state, { ...capture(0), url });
  }
  assert.equal(images.length, 0, 'only same-project capture URLs are admitted');
  assert.equal(panel.hidden, true);
  for (let id = 0; id < 4; id++) preview.showAgentCapture(state, capture(id));
  assert.deepEqual(images.map(image => image.dataset.captureId), ['1', '2', '3']);
  assert.equal(panel.hidden, false);
  assert.equal(status.textContent, 'game_maker.agent_view');
  assert.equal(images[2].src, capture(3).url);
  assert.equal(images[2].alt, 'game_maker.agent_view');
  assert.equal(images[2].title, 'game_maker.agent_view · build-3');
  assert.equal(state.agentBuildID, 'build-3');
  assert.equal(state.frame, frame, 'agent screenshots must not replace the running game');
  assert.equal(state.previewGrant, grant, 'agent screenshots must not replace save credentials');
  preview.cancelVisual(state);
  assert.equal(images.length, 3, 'interactive reload keeps the independent agent view');
  images[2].fail();
  assert.deepEqual(images.map(image => image.dataset.captureId), ['1', '2'], 'failed images are removed');
  state.disposed = true;
  preview.cancelVisual(state);
  assert.equal(images.length, 0, 'disposing the Studio releases its captures');
}

function testVoxelInputOwnership() {
  const source = read('internal/gamemaker/runtime/aurago-voxel-1.js');
  const keys = new Set(), inputs = new Map();
  const context = { keys, inputs, blocked: () => false, performance: { now: () => 0 }, jumpUntil: 0 };
  vm.createContext(context);
  vm.runInContext(sourceBetween(source, 'function action(', 'function respawn('), context);
  context.action('primary', true);
  context.action('primary', false, 'pointer:4');
  assert.equal(keys.has('primary'), true, 'ending look cannot end the Mine button');
  context.action('primary', true, 'keyboard:KeyE');
  context.action('primary', true, 'keyboard:KeyE');
  context.action('primary', false);
  assert.equal(keys.has('primary'), true, 'ending touch cannot end a held keyboard key');
  context.action('primary', false, 'keyboard:KeyE');
  assert.equal(keys.has('primary'), false, 'one keyup clears repeated keydowns');
  assert.equal(inputs.size, 0);
  context.blocked = () => true;
  context.action('primary', true);
  assert.equal(keys.size, 0, 'paused games cannot acquire input');
}

async function testGameMakerPreviewDiagnosticsReachNextRequest() {
  const sent = [];
  const shown = [];
  let submitted, loadingCleared = 0;
  const state = {
    previewLoadClear() { loadingCleared++; },
    frame: { contentWindow: { postMessage() {} } }, project: { id: 'snake' }, channelID: 'channel',
    container: { querySelector: () => null },
    previewProjectID: 'snake', previewGrant: { token: 'parent-only-token', validation_id: 'build', expires_at: new Date(Date.now() + 60000).toISOString() },
    previewReported: new Set(), previewDiagnostics: [], messages: [], selectedAssetPackIDs: ['space-shooter'],
    api: {
      async reportPreview(id, report) { sent.push({ id, ...report }); },
      async startJob(id, body) { submitted = { id, ...body }; return { id: 'job', status: 'queued' }; }
    }
  };
  const context = {
    window: {}, addDiagnostic(_state, diagnostic) { shown.push(diagnostic); },
    setTimeout() { return 1; }, clearTimeout() {},
    autoGrow() {}, renderConversation() {}, scrollConversation() {}, syncJobControls() {},
    fail(_state, error) { throw error; }
  };
  loadGameMakerModules(context);
  vm.runInNewContext(read('ui/js/desktop/apps/game-maker-studio-preview.js'), context);
  state.addDiagnostic = diagnostic => context.addDiagnostic(state, diagnostic);
  const data = { source: 'aurago-game', channel: 'channel', type: 'runtime_error',
    message: 'Uncaught TypeError: this.scale.setSize is not a function' };
  const event = { source: state.frame.contentWindow, data };
  context.handlePreviewMessage(state, { ...event, source: {} });
  context.handlePreviewMessage(state, { ...event, data: { ...data, channel: 'old' } });
  context.handlePreviewMessage(state, { ...event, data: { ...data, source: 'foreign' } });
  assert.equal(shown.length, 0, 'foreign frames, channels and sources cannot supply diagnostics');
  assert.equal(state.previewDiagnostics.length, 0);
  context.handlePreviewMessage(state, { ...event, data: { ...data, type: 'ready' } });
  assert.equal(loadingCleared, 1, 'plain HTML readiness settles loading without a canvas verdict');
  context.handlePreviewMessage(state, event);
  context.handlePreviewMessage(state, event);
  assert.equal(sent.length, 0, 'interactive errors stay local until an explicit change request');
  assert.equal(state.previewDiagnostics.length, 1, 'duplicate runtime errors are reported once');
  assert.equal(shown.length, 1);
  const input = { value: 'Fix the snake', disabled: false };
  const button = {};
  const form = { querySelector(selector) { return selector.includes('button') ? button : input; } };
  state.container = { querySelector: selector => selector === '[data-gm-change-form]' ? form : null };
  await context.submitChange(state);
  assert.equal(submitted.preview_diagnostics.length, 1);
  assert.equal(submitted.preview_diagnostics[0].message, data.message);
  assert.equal(submitted.id, 'snake');
  assert.equal(JSON.stringify(submitted).includes('parent-only-token'), false, 'change requests cannot expose preview grants');
  assert.equal(submitted.prompt, 'Fix the snake');
  assert.deepEqual(submitted.asset_pack_ids, ['space-shooter']);
  state.project = { id: 'other-project' };
  context.handlePreviewMessage(state, { ...event, data: { ...data, message: 'late old error' } });
  assert.equal(shown.length, 1, 'a switched project cannot receive old iframe errors');
  state.jobActive = false; input.disabled = false; input.value = 'Change the other game';
  await context.submitChange(state);
  assert.equal(submitted.id, 'other-project');
  assert.equal(submitted.preview_diagnostics.length, 0, 'another project cannot inherit preview diagnostics');
  assert.equal(sent.length, 0);
}

async function testGameMakerAssetSelectionReachesCreateAndEdit() {
  for (const { dimension, packs, models } of [
    { dimension: '2d', packs: [], models: [] },
    { dimension: '2d', packs: ['space-shooter', 'platformer'], models: [] },
    { dimension: '3d', packs: [], models: ['robot', 'tree'] }
  ]) {
    const submitted = [];
    let create;
    const input = { value: 'Change the game' }, button = {}, limitsLine = {};
    const provider = { value: 'local', addEventListener() {} };
    const model = { value: 'small-model', addEventListener() {} };
    const fieldsBySelector = new Map([
      ['textarea', input], ['button[type="submit"]', button],
      ['select[name="provider_id"]', provider], ['[name="provider_id"]', provider], ['[name="model"]', model]
    ]);
    const form = {
      querySelector: selector => fieldsBySelector.get(selector) || null,
      addEventListener(type, handler) { if (type === 'submit') create = handler; }
    };
    const layer = { querySelector: selector => selector === '[data-gm-create]' ? form : limitsLine, querySelectorAll: () => [] };
    const project = { id: 'new-game', dimension, provider_id: provider.value, model: model.value };
    const state = {
      capabilities: {}, context: { esc: String, t: String }, projects: [], messages: [],
      selectedAssetPackIDs: [...packs], selectedModelAssetIDs: [...models],
      container: { querySelector: selector => selector === '[data-gm-change-form]' ? form : null },
      api: {
        async modelLimits() { return { context_window: 2048, max_output_tokens: 512 }; },
        async createProject(request) {
          assert.equal(request.dimension, dimension);
          assert.equal(request.provider_id, provider.value);
          assert.equal(request.model, model.value);
          return project;
        },
        async startJob(id, body) { submitted.push({ id, body }); return { id: 'job', status: 'queued' }; }
      }
    };
    const fields = { name: 'New game', description: 'Create the game', dimension, provider_id: provider.value, model: model.value };
    const context = {
      window: {}, FormData: class { get(key) { return fields[key] || ''; } },
      capabilityState: () => ({ status: 'ready' }), mediaToggle: () => '', setTimeout, clearTimeout,
      showModal(_state, _html, mount) { mount(layer); }, closeModal() {}, setModalBusy() {},
      modalError(_layer, message) { assert.fail(message); }, fail(_state, error) { throw error; },
      async openProject(current) { current.project = project; },
      syncJobControls() {}, autoGrow() {}, renderConversation() {}, scrollConversation() {}
    };
    loadGameMakerModules(context);
    vm.runInContext(read('ui/js/desktop/apps/game-maker-studio-assets.js'), context);
    context.showCreateModal(state);
    await create({ preventDefault() {} });
    assert.equal(submitted.length, 1, 'create starts exactly one job');
    assert.equal(submitted[0].id, project.id);
    assert.deepEqual(Array.from(submitted[0].body.asset_pack_ids), packs, 'create sends selected packs');
    assert.equal(submitted[0].body.prompt, fields.description);
    assert.equal(limitsLine.hidden, false, 'small model limits remain visible and informational');
    assert.equal(limitsLine.textContent, 'game_maker.model_limits_line');

    await context.submitChange(state);
    assert.equal(submitted.length, 2, 'edit starts exactly one job');
    assert.deepEqual(Array.from(submitted[1].body.asset_pack_ids), packs, 'edit sends selected packs');
    assert.equal(submitted[1].body.prompt, 'Change the game');
    assert.equal(submitted[1].body.resume, false);
    state.selectedAssetPackIDs.push('later-selection');
    state.selectedModelAssetIDs.push('later-model');
    for (const { body } of submitted) {
      assert.deepEqual(Array.from(body.model_asset_ids), models, 'model selections are sent and detached');
      assert.equal(body.provider_id, provider.value);
      assert.equal(body.model, model.value);
      assert.deepEqual(Array.from(body.asset_pack_ids), packs, 'submitted selection is detached from later edits');
    }
  }
}

async function testGameMakerSpriteBrowserOwnsSelectionAndCleanup() {
  const mobile = {};
  const mobileContext = {};
  loadGameMakerModules(mobileContext);
  mobileContext.renderMobileSelect({ context: { esc: value => String(value).replaceAll('<', '&lt;') }, projects: [{id:'one',name:'<Ranger>'}], project:{id:'one'},container:{querySelector:()=>mobile} });
  assert.ok(mobile.innerHTML.includes('&lt;Ranger>'));
  const nodes = new Map();
  function node(key) {
    if (!nodes.has(key)) nodes.set(key, { value: '', innerHTML: '', handlers: {},
      addEventListener(type, fn) { this.handlers[type] = fn; } });
    return nodes.get(key);
  }
  const layer = { querySelector: node };
  node('[data-asset-kind]').value = 'all';
  const selection = {};
  let finishCatalog, finishDetail, requestSignal, detailSignal, starts = 0;
  const state = { context: { t: key => key, esc: String }, selectedAssetPackIDs: [],
    container: { querySelectorAll: () => [selection] }, api: {
      assetPacks(options) { requestSignal = options.signal; return new Promise(resolve => { finishCatalog = resolve; }); },
      assetPack(id, options) {
        assert.equal(id, 'space-shooter');
        detailSignal = options.signal;
        return new Promise(resolve => { finishDetail = resolve; });
      },
      assetPackImageURL: id => '/packs/' + id, startJob() { starts++; }
    } };
  let pendingFilter;
  const context = { window: {}, AbortController,
    setTimeout(fn) { pendingFilter = fn; return 1; }, clearTimeout() { pendingFilter = null; } };
  vm.runInNewContext(read('ui/js/desktop/apps/game-maker-studio-assets.js'), context);
  const assets = context.window.GameMakerStudioAssets;
  assets.show(state, { showModal(_state, _html, mount) { mount(layer); }, modalError() { assert.fail('late request touched closed modal'); } });
  finishCatalog({ packs: [{ id: 'space-shooter', kind: 'sprite2d', tags: ['space'], description: 'Ships' }] });
  await Promise.resolve();
  const cards = node('[data-asset-cards]');
  assert.match(cards.innerHTML, /data-pack="space-shooter"/);
  const search = node('[data-asset-search]');
  search.value = 'ships';
  search.handlers.input();
  pendingFilter();
  search.value = 'other';
  search.handlers.input();
  assert.equal(typeof pendingFilter, 'function');
  search.value = ' Ships ';
  search.handlers.input();
  assert.equal(pendingFilter, null, 'returning to the current query must keep the original click targets');
  assert.equal(typeof finishDetail, 'function', 'the first sprite pack must load its detail');
  cards.handlers.change({ target: { dataset: { selectPack: 'space-shooter' }, checked: true } });
  assert.equal(state.selectedAssetPackIDs.join(), 'space-shooter');
  assert.ok(selection.textContent.includes('pack_space_shooter'));
  assert.equal(starts, 0, 'selection must never start a job');
  assert.ok(assets.selectionMarkup({ ...state, selectedAssetPackIDs: [] }).includes('assets_automatic'));
  state.assetBrowserCleanup();
  const closedHTML = node('[data-asset-detail]').innerHTML;
  finishDetail({ id: 'space-shooter' });
  await Promise.resolve();
  assert.equal(node('[data-asset-detail]').innerHTML, closedHTML);
  assert.equal(requestSignal.aborted, true);
  assert.equal(detailSignal.aborted, true, 'closing the browser must abort the pending detail request');
  assert.equal(state.assetBrowserCleanup, null);
  assets.clearSelection(state);
  assert.equal(state.selectedAssetPackIDs.length, 0);
  const pack = JSON.parse(read('internal/gamemaker/asset_packs/aurago-sounds/manifest.json'));
  const sounds = pack.assets.slice(0, 41).map(({ id }) => ({ event: 'interact', sound: id }));
  const snapshot = assets.selectionSnapshot({ selectedPresentation: { sounds: [sounds[0], ...sounds] } });
  assert.equal(snapshot.presentation.sounds.length, 40);
  assert.deepEqual(JSON.parse(JSON.stringify(snapshot.presentation.sounds)), sounds.slice(0, 40));
}

async function testGameMakerDiagnosticsFollowBuildLifetime() {
  const nodes = new Map();
  const panel = { open: false, classList: {
    toggle(_name, value) { panel.hasErrors = value; },
    remove() { panel.hasErrors = false; }
  } };
  const fixButton = { hidden: true, disabled: false, removeAttribute() {} };
  nodes.set('[data-gm-diagnostics]', panel);
  nodes.set('[data-gm-fix-diagnostics]', fixButton);
  nodes.set('[data-gm-preview]', { replaceChildren() {}, querySelector: () => null });
  nodes.set('[data-gm-diagnostic-list]', {});
  nodes.set('[data-gm-diagnostic-count]', {});
  const state = {
    project: { id: 'snake' }, diagnostics: [],
    context: { esc: String, t: String },
    container: { querySelector: selector => nodes.get(selector) || null },
    api: { async previewGrant() { return { url: '/preview', validation_id: 'build', expires_at: new Date(Date.now() + 60000).toISOString() }; } }
  };
  let nextChannel = 0;
  const context = {
    failures: [], fail(_state, error) { context.failures.push(error.message); },
    window: {}, crypto: { getRandomValues: () => [++nextChannel] },
    setTimeout() { return 1; }, clearTimeout() {},
    document: { createElement: () => ({ contentWindow: { postMessage() {} }, setAttribute() {}, addEventListener() {} }) },
    IntersectionObserver: class { observe() {} disconnect() {} }
  };
  loadGameMakerModules(context);
  vm.runInNewContext(read('ui/js/desktop/apps/game-maker-studio-preview.js'), context);
  // Loading overlays have their own DOM/lifecycle test below.
  context.window.GameMakerStudioPreview.showLoading = () => {};
  state.addDiagnostic = diagnostic => context.addDiagnostic(state, diagnostic);
  context.clearDiagnostics(state);
  await context.refreshPreview(state);
  assert.equal(state.diagnostics.length, 0, 'preview setup must succeed before testing late reports');

  const oldEvent = { source: state.frame.contentWindow, data: {
    source: 'aurago-game', channel: state.channelID, type: 'runtime_error', message: 'Old image error'
  } };
  context.handlePreviewMessage(state, oldEvent);
  assert.equal(panel.hasErrors, true);
  assert.equal(fixButton.hidden, false);
  assert.equal(state.previewDiagnostics.length, 1);
  await context.refreshPreview(state);
  context.handlePreviewMessage(state, { ...oldEvent, data: { ...oldEvent.data, message: 'late old frame' } });
  assert.equal(state.diagnostics.length, 1, 'iframe reload retains build diagnostics but rejects old frame messages');
  assert.equal(state.previewDiagnostics.length, 1);
  context.handleEvent(state, { type: 'build_started', payload: { build_id: 'next-build' } });
  assert.equal(state.buildID, 'next-build');
  assert.equal(state.diagnostics.length, 0);
  assert.equal(state.previewDiagnostics.length, 0);
  assert.equal(nodes.get('[data-gm-diagnostic-list]').innerHTML, '');
  assert.equal(nodes.get('[data-gm-diagnostic-count]').textContent, '0');
  assert.equal(panel.hasErrors, false);
  assert.equal(fixButton.hidden, true);
  assert.equal(panel.open, false);
  const currentEvent = { ...oldEvent, source: state.frame.contentWindow,
    data: { ...oldEvent.data, channel: state.channelID } };
  context.handlePreviewMessage(state, currentEvent);
  context.handlePreviewMessage(state, { ...currentEvent,
    data: { ...currentEvent.data, type: 'ready', boot: true, visible: true } });
  assert.equal(state.diagnostics.length, 1, 'ready must preserve errors from the current run');
  assert.equal(panel.open, true);
  let rejectGrant;
  state.api.previewGrant = () => new Promise((_resolve, reject) => { rejectGrant = reject; });
  const staleRefresh = context.refreshPreview(state);
  await new Promise(setImmediate); // Let the save/flush gate obtain the old grant before replacing it.
  state.api.previewGrant = async () => ({ url: '/new-preview' });
  await context.refreshPreview(state);
  rejectGrant(new Error('Late grant failure'));
  await staleRefresh;
  assert.equal(state.diagnostics.length, 1, 'old grant failures cannot add errors or clear current diagnostics');
  context.handleEvent(state, { type: 'preview_diagnostic', payload: { build_id: 'old-build', diagnostic: { message: 'stale build' } } });
  assert.equal(state.diagnostics.length, 1, 'agent diagnostics from an old build are ignored');
  context.handleEvent(state, { type: 'build_started', payload: { build_id: 'third-build' } });
  context.handleEvent(state, { type: 'preview_diagnostic', payload: { build_id: 'third-build', diagnostic: { message: 'agent error', level: 'runtime' } } });
  assert.equal(state.diagnostics.length, 1);
  assert.equal(state.diagnostics[0].message, 'agent error');
  context.clearDiagnostics(state);
  context.addDiagnostic(state, { level: 'runtime', message: 'Current error' });
  state.api.previewGrant = async () => { throw new Error('Current grant failure'); };
  await context.refreshPreview(state);
  assert.equal(state.diagnostics.length, 1, 'transport failures never enter game diagnostics');
  assert.equal(context.failures.at(-1), 'Current grant failure');
  context.clearDiagnostics(state);
  assert.equal(nodes.get('[data-gm-diagnostic-count]').textContent, '0');
}

function testGameMakerPreviewDiagnosticsStayLocalAndBounded() {
  const window = {};
  vm.runInNewContext(read('ui/js/desktop/apps/game-maker-studio-preview.js'), { window });
  const shown = [];
  const state = {
    frame: { contentWindow: {} }, project: { id: 'breakout' }, previewProjectID: 'breakout',
    channelID: 'channel', job: { status: 'building' }, previewReported: new Set(), previewDiagnostics: [],
    previewGrant: { token: 'parent-only', validation_id: 'old-build', expires_at: '2000-01-01T00:00:00Z' },
    addDiagnostic: item => shown.push(item),
    api: { reportPreview() { assert.fail('interactive diagnostics cannot revive the retired validation API'); } }
  };
  const send = (type, message) => window.GameMakerStudioPreview.handleMessage(state, {
    source: state.frame.contentWindow, data: { source: 'aurago-game', channel: 'channel', type, message }
  });
  for (const type of ['capture', 'gameplay', 'visual_result', 'unknown']) send(type, 'ignored');
  assert.equal(shown.length, 0, 'only supported diagnostic types enter the local history');
  for (const status of ['building', 'failed', 'cancelled', 'ready']) {
    state.job.status = status;
    send('runtime_error', status);
    send('runtime_error', status);
  }
  assert.equal(shown.length, 4, 'expired validation and terminal jobs do not hide current game errors');
  send('resource_error', 'missing image');
  send('diagnostic', 'browser feedback');
  send('runtime_error', 'x'.repeat(3000));
  assert.equal(shown[4].message, 'missing image');
  assert.equal(shown[5].message, 'browser feedback');
  assert.equal(shown[6].message.length, 2000);
  send('runtime_error', 'x'.repeat(2000) + 'different tail');
  assert.equal(shown.length, 7, 'deduplication uses the bounded message');
  for (let i = 0; i < 250; i++) send('runtime_error', 'error-' + i);
  assert.equal(shown.length, 200);
  assert.equal(state.previewDiagnostics.length, 200);
  assert.equal(state.previewReported.size, 200);
  assert.equal(shown.at(-1).message, 'error-192', 'overflow cannot evict or grow the bounded history');
  assert.ok(shown.every(item => item.level === 'runtime'));
  assert.equal(JSON.stringify(shown).includes('parent-only'), false);
}

function testGameMakerBootSupportsHTMLAndCapturesEngineErrors() {
  const template = sourceBetween(read('internal/gamemaker/preview.go'), 'const previewBootScript =', 'func injectPreviewBoot(');
  const script = template.slice(template.indexOf('>') + 1, template.indexOf('</script>'));
  for (const readyState of ['loading', 'complete']) {
    for (const channel of ['test', '']) {
      const messages = [], originalErrors = [], listeners = new Map();
      const context = {
        addEventListener(type, handler, options) { listeners.set(type, { handler, options }); },
        console: { error: (...args) => originalErrors.push(args) },
        parent: { postMessage(message, target) { assert.equal(target, '*'); messages.push(message); } },
        location: { hash: channel ? '#gm-channel=' + channel : '' }, URLSearchParams,
        document: { readyState, querySelector() { assert.fail('HTML readiness cannot require a canvas'); } }
      };
      vm.runInNewContext(script, context);
      if (readyState === 'loading') {
        assert.equal(messages.length, 0, 'readiness waits for the DOM');
        assert.equal(listeners.get('DOMContentLoaded').options.once, true);
        listeners.get('DOMContentLoaded').handler();
      }
      assert.equal(messages.length, channel ? 1 : 0);
      if (channel) assert.equal(messages[0].type, 'ready');
      assert.equal(listeners.get('error').options, true, 'capture phase sees resource errors');
      listeners.get('error').handler({ message: 'Uncaught TypeError: broken engine' });
      listeners.get('error').handler({ target: { src: '/missing.png' } });
      listeners.get('error').handler({ target: { href: '/missing.css' } });
      listeners.get('unhandledrejection').handler({ reason: 'rejected promise' });
      context.console.error('Failed to process file:', 'image', 'snake');
      context.console.error('x'.repeat(3000));
      assert.equal(originalErrors.length, 2, 'the original console remains usable');
      if (!channel) {
        assert.equal(messages.length, 0, 'an unbound page cannot send preview feedback');
        continue;
      }
      assert.deepEqual(messages.map(item => item.type), ['ready', 'runtime_error', 'resource_error', 'resource_error', 'runtime_error', 'runtime_error', 'runtime_error']);
      assert.deepEqual(messages.slice(1, 6).map(item => item.message), ['Uncaught TypeError: broken engine',
        'Failed resource: /missing.png', 'Failed resource: /missing.css', 'rejected promise', 'Failed to process file: image snake']);
      assert.equal(messages.at(-1).message.length, 2000);
      assert.ok(messages.every(item => item.source === 'aurago-game' && item.channel === channel));
    }
  }
}

function testDesktopMediaKeysAreInBootstrapScope() {
  let source = read('ui/js/desktop/bundles/main.bundle.js');
  source = source.slice(source.indexOf('/* ui/js/desktop/core/desktop-foundation.js */'));
  source = source.replace('(function () {', '(function () { throw new Error("scope:" + typeof initDesktopMediaKeysRuntime);');
  assert.throws(() => vm.runInNewContext(source), /scope:function/);
}

function testGameMakerPreviewLoadingIgnoresStaleFrameSettlement() {
  const source = read('ui/js/desktop/apps/game-maker-studio-preview.js');
  const timers = new Map();
  let nextTimerID = 0;
  const overlays = [];
  const document = {
    fullscreenElement: null,
    createElement() {
      const overlay = {
        className: '',
        innerHTML: '',
        attrs: {},
        removed: false,
        setAttribute(name, value) {
          this.attrs[name] = value;
        },
        remove() {
          this.removed = true;
        }
      };
      overlays.push(overlay);
      return overlay;
    }
  };
  const window = {};
  const context = {
    window,
    document,
    setTimeout(callback, delay) {
      const id = ++nextTimerID;
      timers.set(id, { callback, delay });
      return id;
    },
    clearTimeout(id) {
      timers.delete(id);
    }
  };
  vm.runInNewContext(source, context);
  const preview = window.GameMakerStudioPreview;
  const state = {
    context: {
      esc: value => value,
      t: key => key
    },
    previewLoadTimer: null,
    previewLoadClear: null,
    container: { querySelector: () => null },
    addDiagnostic() {}
  };
  const shell = {
    appendChild() {}
  };
  const frameHandlers = [];
  const newFrame = () => ({
    addEventListener(type, callback) {
      assert.equal(type, 'load');
      frameHandlers.push(callback);
    }
  });

  preview.showLoading(state, shell, newFrame());
  preview.showLoading(state, shell, newFrame());
  assert.equal(overlays[0].removed, true, 'a replacement preview must remove the previous loading overlay');
  const activeClear = state.previewLoadClear;
  const activeTimer = state.previewLoadTimer;

  frameHandlers[0]();
  const staleSettlement = [...timers.entries()].find(([, timer]) => timer.delay === 600);
  assert.ok(staleSettlement, 'the stale frame load should schedule its delayed settlement');
  timers.delete(staleSettlement[0]);
  staleSettlement[1].callback();

  assert.equal(overlays[1].removed, false, 'a stale frame must not clear the current loading overlay');
  assert.equal(state.previewLoadClear, activeClear, 'a stale frame must not clear the current cleanup callback');
  assert.equal(state.previewLoadTimer, activeTimer, 'a stale frame must not clear the current timeout');
  assert.equal(timers.has(activeTimer), true, 'the current timeout must remain armed');

  frameHandlers[1]();
  const currentSettlement = [...timers.entries()].find(([, timer]) => timer.delay === 600);
  assert.ok(currentSettlement, 'the current frame load should schedule its delayed settlement');
  currentSettlement[1].callback();
  assert.equal(overlays[1].removed, true);
  assert.equal(state.previewLoadClear, null);
  assert.equal(state.previewLoadTimer, null);
}

async function testServiceWorkerPrecachesOnlyVersionedBuilds() {
  for (const query of ['', '?v=', '?v=dev', '?v=build%2042']) {
    const handlers = {};
    const precached = [];
    let activated = false;
    vm.runInNewContext(read('ui/sw.js'), {
      URL,
      caches: {
        open: async () => ({
          add: async url => {
            precached.push(url);
            throw new Error('simulated unavailable asset');
          }
        })
      },
      self: {
        location: new URL(`https://aurago.test/sw.js${query}`),
        addEventListener(type, handler) { handlers[type] = handler; },
        skipWaiting: async () => { activated = true; }
      }
    });

    let installWork;
    handlers.install({ waitUntil(work) { installWork = work; } });
    await installWork;
    assert.equal(activated, true, 'unavailable precache assets must not block installation');
    if (query === '?v=build%2042') {
      assert.equal(precached.length, 6);
      for (const asset of precached) {
        assert.equal(new URL(asset, 'https://aurago.test').searchParams.get('v'), 'build 42');
      }
    } else {
      assert.deepEqual(precached, [], 'unversioned and dev workers must not invent asset versions');
    }
  }
}

async function testServiceWorkerPreservesMediaRangeResponses() {
  const handlers = {};
  let cacheOpened = false;
  let networkRequests = 0;
  const context = {
    URL,
    Response,
    fetch: async request => {
      networkRequests++;
      if (request.headers.has('Range')) {
        assert.equal(request.headers.get('Range'), 'bytes=0-1023');
        return new Response('audio bytes', { status: 206 });
      }
      return new Response('script bytes', { status: 200 });
    },
    caches: {
      open: async () => {
        cacheOpened = true;
        throw new Error('range requests must bypass Cache Storage');
      },
      keys: async () => []
    },
    self: {
      location: { href: 'https://aurago.test/sw.js?v=test', origin: 'https://aurago.test' },
      addEventListener(type, handler) { handlers[type] = handler; },
      skipWaiting: async () => {},
      clients: { claim: async () => {} },
      registration: { showNotification: async () => {} }
    },
    console
  };
  vm.runInNewContext(read('ui/sw.js'), context);

  let responsePromise;
  const request = new Request('https://aurago.test/img/audio/galaga.mp3?v=test', {
    headers: { Range: 'bytes=0-1023' }
  });
  handlers.fetch({ request, respondWith(value) { responsePromise = Promise.resolve(value); } });
  assert.ok(responsePromise, 'range request must be handled directly');
  const response = await responsePromise;
  assert.equal(response.status, 206);
  assert.equal(networkRequests, 1);
  assert.equal(cacheOpened, false);

  responsePromise = null;
  handlers.fetch({ request: new Request('https://aurago.test/img/audio/galaga.mp3', { headers: { Range: 'bytes=0-1023' } }), respondWith(value) { responsePromise = value; } });
  assert.equal(responsePromise, null, 'unversioned media must remain browser network requests');
  assert.equal(networkRequests, 1);
  assert.equal(cacheOpened, false);

  let cacheWriteAttempted = false;
  context.caches.open = async () => {
    cacheOpened = true;
    return {
      match: async () => null,
      put: async () => {
        cacheWriteAttempted = true;
        throw new Error('simulated quota failure');
      }
    };
  };
  responsePromise = null;
  const scriptRequest = new Request('https://aurago.test/js/example.js?v=test');
  handlers.fetch({ request: scriptRequest, respondWith(value) { responsePromise = Promise.resolve(value); } });
  const scriptResponse = await responsePromise;
  assert.equal(scriptResponse.status, 200, 'cache write failures must not replace valid responses');
  assert.equal(cacheOpened, true);
  assert.equal(cacheWriteAttempted, true);
  assert.equal(networkRequests, 2);
}

function loadSkillSnapshotRuntime() {
  const skills = read('ui/js/skills/main.js');
  const snapshotSource = sourceBetween(skills, 'function sortedSnapshotArray', 'function shouldUpdateSkill');
  const context = {
    Array,
    JSON,
    String,
    daemonSystemEnabled: false,
    daemonStates: {}
  };
  context.getDaemonState = skillID => context.daemonStates[skillID] || null;
  vm.createContext(context);
  vm.runInContext(`${snapshotSource}; globalThis.skillSnapshot = skillStateHash;`, context);
  return context;
}

async function testSkillRejectionReasons() {
  const skills = read('ui/js/skills/main.js');
  const source = sourceBetween(skills, 'async function submitImportSkill()', 'async function submitGenerateSkill()');
  const messages = [];
  const context = {
    selectedImportFile: { text: async () => '{}' },
    t: key => key, document: { getElementById: () => ({}) },
    showToast: msg => messages.push(msg),
    fetch: async () => ({ json: async () => ({ status: 'rejected', message: 'File validation failed', validation: { reason: 'binary' } }) })
  };
  vm.runInNewContext(source, context);
  await context.submitImportSkill();
  assert.deepEqual(messages, ['skills.upload_binary']);
  for (const [reason, key] of [['extension', 'upload_py_only'], ['size', 'upload_too_large'], ['unsafe', 'upload_rejected']]) {
    assert.equal(context.getResponseError({ status: 'rejected', validation: { reason } }), 'skills.' + key);
  }
  assert.equal(context.getResponseError({ message: 'duplicate' }), 'duplicate');
}

async function testSkillDraftCancellation() {
  const skills = read('ui/js/skills/main.js');
  const dialog = sourceBetween(skills, 'function showGenerateModal()', 'function parseCSV(');
  const fields = {};
  const signals = [];
  const messages = [];
  const context = {
    AbortController, t: key => key, parseCSV: () => [], showToast: msg => messages.push(msg),
    document: { getElementById: id => fields[id] ||= { value: 'sample' } },
    openModal: (_, options) => { context.close = options.onClose; },
    fetch: async (_, { signal }) => {
      signals.push(signal);
      return { ok: false, status: 504, text: async () => '{}' };
    },
  };
  vm.runInNewContext(dialog + '\nsetGenerateStatus = () => {};', context);
  context.showGenerateModal();
  fields['generate-prompt'].value = 'make a test';
  const pending = context.submitGenerateSkill();
  context.close();
  await pending;
  assert.equal(signals[0].aborted, true);
  assert.deepEqual(messages, []);
  await context.submitGenerateSkill();
  assert.deepEqual(messages, ['skills.generate_timeout']);
  assert.equal(fields['generate-submit-btn'].disabled, false);
}

function testSkillSnapshotDifferences() {
  const context = loadSkillSnapshotRuntime();
  const skill = {
    ID: 'demo',
    Name: 'demo',
    Description: 'Example',
    IsDaemon: false,
    Tags: ['beta', 'alpha']
  };

  const baseline = context.skillSnapshot(skill);
  const reordered = context.skillSnapshot({ ...skill, Tags: ['alpha', 'beta'] });
  assert.equal(reordered, baseline, 'sorted render arrays must be deterministic');

  const daemonSkill = context.skillSnapshot({ ...skill, IsDaemon: true });
  assert.notEqual(daemonSkill, baseline, 'is_daemon must invalidate the rendered card');
  assert.equal(JSON.parse(daemonSkill).isDaemon, true);

  context.daemonSystemEnabled = true;
  const daemonSystemEnabled = context.skillSnapshot({ ...skill, IsDaemon: true });
  assert.notEqual(daemonSystemEnabled, daemonSkill, 'global daemon system state must invalidate daemon actions');
  assert.equal(JSON.parse(daemonSystemEnabled).daemonSystemEnabled, true);

  context.daemonStates.demo = { status: 'running', auto_disabled: false };
  const running = context.skillSnapshot({ ...skill, IsDaemon: true });
  context.daemonStates.demo = { status: 'disabled', auto_disabled: true };
  const autoDisabled = context.skillSnapshot({ ...skill, IsDaemon: true });
  assert.notEqual(autoDisabled, running, 'daemon status and auto-disabled state must invalidate badges and actions');
}

function loadSkillCardRuntime() {
  const skills = read('ui/js/skills/main.js');
  const snapshotSource = sourceBetween(skills, 'function sortedSnapshotArray', 'function shouldUpdateSkill');
  const renderCardSource = sourceBetween(skills, 'function renderCard', 'function agentSkillStateHash');
  const agentSnapshotSource = sourceBetween(skills, 'function agentSkillStateHash', 'function shouldUpdateAgentSkill');
  const renderAgentCardSource = sourceBetween(skills, 'function renderAgentSkillCard', 'function renderSecurityBadge');
  const context = {
    Array,
    JSON,
    String,
    daemonSystemEnabled: true,
    daemonStates: {},
    credentialMap: {},
    esc: value => String(value),
    pwIcon: name => '<svg class="pw-ic pw-ic-' + name + '" aria-hidden="true"></svg>',
    t: key => key,
    renderSecurityBadge: () => '',
    renderDaemonBadge: () => '',
    renderDaemonActions: () => ''
  };
  context.getDaemonState = skillID => context.daemonStates[skillID] || null;
  vm.createContext(context);
  vm.runInContext(
    `${snapshotSource}\n${renderCardSource}\n${agentSnapshotSource}\n${renderAgentCardSource}\n` +
    'globalThis.renderPythonCard = renderCard; globalThis.renderAgentCard = renderAgentSkillCard;',
    context
  );
  return context;
}

function testSkillCardOrderingMatchesSnapshots() {
  const context = loadSkillCardRuntime();
  const pythonSkill = {
    ID: 'ordered',
    Name: 'Ordered',
    Description: 'Stable order',
    Dependencies: ['zeta', 'alpha'],
    Tags: ['zeta', 'alpha'],
    VaultKeys: ['zeta', 'alpha'],
    InternalTools: ['zeta', 'alpha']
  };
  const reorderedPythonSkill = {
    ...pythonSkill,
    Dependencies: ['alpha', 'zeta'],
    Tags: ['alpha', 'zeta'],
    VaultKeys: ['alpha', 'zeta'],
    InternalTools: ['alpha', 'zeta']
  };
  assert.equal(
    context.skillStateHash(pythonSkill),
    context.skillStateHash(reorderedPythonSkill),
    'equivalent Python arrays must keep the same snapshot'
  );
  assert.equal(
    context.renderPythonCard(pythonSkill),
    context.renderPythonCard(reorderedPythonSkill),
    'equivalent Python arrays must render in the same visible order'
  );
}

function testAgentSkillCardOrderingMatchesSnapshot() {
  const context = loadSkillCardRuntime();
  const agentSkill = {
    id: 'agent-order',
    name: 'Agent order',
    description: 'Stable script order',
    scripts: [{ path: 'zeta.js' }, { path: 'alpha.js' }]
  };
  const reorderedAgentSkill = {
    ...agentSkill,
    scripts: [{ path: 'alpha.js' }, { path: 'zeta.js' }]
  };
  assert.equal(
    context.agentSkillStateHash(agentSkill),
    context.agentSkillStateHash(reorderedAgentSkill),
    'equivalent Agent scripts must keep the same snapshot'
  );
  assert.equal(
    context.renderAgentCard(agentSkill),
    context.renderAgentCard(reorderedAgentSkill),
    'equivalent Agent scripts must render in the same visible order'
  );
}

function testBundleCheckRejectsNonCanonicalBytesWithoutWriting() {
  const relativeBundle = 'ui/js/chat/bundles/chat-vendor.bundle.js';
  const bundlePath = path.join(root, relativeBundle);
  const original = readFileSync(bundlePath);
  const nonCanonical = Buffer.from(original.toString('utf8').replace(/\n/g, '\r\n').replace(/\r\n/, ' \t\r\n'));
  assert.notDeepEqual(nonCanonical, original);

  try {
    writeFileSync(bundlePath, nonCanonical);
    const result = spawnSync(process.execPath, ['scripts/build-ui-bundles.js', '--check'], {
      cwd: root,
      encoding: 'utf8'
    });
    assert.notEqual(result.status, 0, `--check accepted non-canonical bytes:\n${result.stdout}${result.stderr}`);
    assert.deepEqual(readFileSync(bundlePath), nonCanonical, '--check must remain read-only on failure');
  } finally {
    writeFileSync(bundlePath, original);
  }
}

function testChatKeepsJSONResults() {
  for (const [file, end] of [
    ['ui/js/shared/chat-core.js', 'function replaceRedactedMarkers('],
    ['ui/js/chat/chat-messages.js', 'function personaAvatarMarkup(']
  ]) {
    const source = sourceBetween(read(file), 'function containsLeakedToolMarkup(text)', end);
    const strip = vm.runInNewContext(source + '\nstripLeakedToolMarkup', { window: {} });
    const result = '```json\n{"count":3,"sums":{"a":4,"b":13}}\n```';
    const plain = '```\n{\n  "product": 4284\n}\n```';
    assert.equal(strip(result), result, file);
    const explanation = 'Confirmed.\n**`[Suggested next step]`** was a hint.\n\nNo retry.';
    assert.equal(strip(explanation), explanation, file);
    assert.equal(strip('Confirmed.\n[Suggested next step]\nInternal hint.'), 'Confirmed.', file);
    assert.equal(strip('Result\n' + plain + '\nDone'), 'Result\n' + plain + '\nDone', file);
    for (const call of ['{"action":"run_tool"}', '{"args":[], "tool_name":"run_tool"}', '{"parameters":{"code":"pass"}}']) {
      assert.equal(strip(result + '\n```json\n' + call + '\n```'), result, file);
    }
  }
}

function testRedactedMarkerDoesNotConsumeFollowingContent() {
  const chatCore = read('ui/js/shared/chat-core.js');
  const helperSource = sourceBetween(
    chatCore,
    'function replaceRedactedMarkers(html, label = \'[removed]\')',
    'function isDebugOnlyHistoryMessage(msg)'
  );
  const context = {
    String,
    escapeAttr: value => String(value),
    escapeHtml: value => String(value)
  };
  vm.createContext(context);
  vm.runInContext(
    `${helperSource}; globalThis.replaceMarker = replaceRedactedMarkers;`,
    context
  );

  const rendered = context.replaceMarker(
    '<p>Source liegt unter [redacted] /tmp/llama.cpp, aber der Build fehlt.</p>',
    '[removed]'
  );
  assert.match(rendered, /<span class="redacted-badge">\[removed\]<\/span>/);
  assert.match(rendered, / \/tmp\/llama\.cpp, aber der Build fehlt\./);
  assert.doesNotMatch(rendered, /redacted-reason/);
}

// show_detection_event sends /api/go2rtc/detection/images/<frame id> as a chat image; the
// allow-list accepts exactly that same-origin shape.
function testChatMediaAllowsDetectionFrames() {
  const chatCore = read('ui/js/shared/chat-core.js');
  const helperSource = sourceBetween(chatCore, 'function isSafeMediaSource(value, tag) {', 'function decorateEmojiGlyphs(root) {');
  const context = { URL, window: { location: { origin: 'https://aurago.test' } } };
  vm.createContext(context);
  vm.runInContext(`${helperSource}; globalThis.isSafe = isSafeMediaSource;`, context);
  for (const ok of ['/api/go2rtc/detection/images/7', '/api/go2rtc/detection/images/123456?thumb=1', 'https://aurago.test/api/go2rtc/detection/images/42']) {
    assert.equal(context.isSafe(ok, 'img'), true, ok);
  }
  for (const bad of ['/api/go2rtc/detection/images/0', '/api/go2rtc/detection/images/abc', '/api/go2rtc/detection/images/7/x',
    '/api/go2rtc/detection/events/7', 'https://evil.test/api/go2rtc/detection/images/7', '/api/go2rtc/detection/images/%2e%2e']) {
    assert.equal(context.isSafe(bad, 'img'), false, bad);
  }
  assert.equal(context.isSafe('/api/go2rtc/proxy/api/frame.jpeg?src=garden', 'img'), true, 'live camera frames stay allowed');
}

function testVirtualComputersVNCPreferencesSurviveReconnect() {
  const controller = read('ui/js/desktop/apps/virtual-computers-vnc.js');
  const helperSource = sourceBetween(controller, 'function applyVNCPreferences', 'function mount');
  const context = {};
  vm.createContext(context);
  vm.runInContext(`${helperSource}; globalThis.applyPreferences = applyVNCPreferences;`, context);

  const rfb = {};
  context.applyPreferences(rfb, { viewOnly: true, scaleMode: 'one-to-one' });
  assert.equal(rfb.viewOnly, true, 'reconnect must preserve view-only input protection');
  assert.equal(rfb.scaleViewport, false, 'reconnect must preserve 1:1 scaling');
  assert.equal(rfb.resizeSession, false, '1:1 scaling must not resize the remote session');

  context.applyPreferences(rfb, { viewOnly: false, scaleMode: 'fit' });
  assert.equal(rfb.viewOnly, false);
  assert.equal(rfb.scaleViewport, true);
  assert.equal(rfb.resizeSession, true);
}

function testVirtualComputersVNCExpansionUsesAppContentOnly() {
  const app = read('ui/js/desktop/bundles/virtual-computers.bundle.js');
  const helperSource = sourceBetween(app, 'function setVNCExpanded', 'function openVNC');
  const classes = new Set();
  const root = {
    classList: {
      toggle(name, active) {
        if (active) classes.add(name);
        else classes.delete(name);
      }
    }
  };
  const state = {
    host: { querySelector: selector => selector === '.vc-app' ? root : null },
    vncExpanded: false
  };
  const context = {};
  vm.createContext(context);
  vm.runInContext(`${helperSource}; globalThis.setExpanded = setVNCExpanded;`, context);

  context.setExpanded(state, true);
  assert.equal(state.vncExpanded, true);
  assert.equal(classes.has('is-vnc-expanded'), true);
  context.setExpanded(state, false);
  assert.equal(state.vncExpanded, false);
  assert.equal(classes.has('is-vnc-expanded'), false);
  assert.doesNotMatch(helperSource, /vd-window|maximized|toggleMaximize/);
}

function testVirtualComputersTerminalBinaryLifecycle() {
  const controller = read('ui/js/desktop/apps/virtual-computers-terminal.js');
  const sent = [];
  const written = [];
  const copied = [];
  const sockets = [];
  const clearedTimers = [];
  let terminalDisposed = 0;
  let terminalInstance = null;
  let observerDisconnected = 0;
  let observerInstance = null;
  let onCloseCalls = 0;

  class MockNode {
    constructor() {
      this.dataset = {};
      this.hidden = false;
      this.textContent = '';
      this.listeners = new Map();
      this.classList = { add() {}, toggle() {} };
    }
    addEventListener(type, callback) { this.listeners.set(type, callback); }
    click() { this.listeners.get('click')?.({ currentTarget: this }); }
    focus() {}
  }
  const nodes = new Map([
    ['[data-role="terminal-stage"]', new MockNode()],
    ['[data-role="terminal-canvas"]', new MockNode()],
    ['[data-role="terminal-status"]', new MockNode()],
    ['[data-terminal-action="reconnect"]', new MockNode()],
    ['[data-terminal-action="disconnect"]', new MockNode()]
  ]);
  const container = new MockNode();
  container.querySelector = selector => nodes.get(selector) || null;

  class MockFitAddon {
    fit() { this.fitCalls = (this.fitCalls || 0) + 1; }
  }
  class MockTerminal {
    constructor(options) { this.options = options; terminalInstance = this; }
    loadAddon(addon) { this.addon = addon; }
    open(node) { this.node = node; }
    onData(callback) { this.dataCallback = callback; return { dispose() { terminalDisposed += 1; } }; }
    attachCustomKeyEventHandler(callback) { this.keyCallback = callback; }
    write(data) { written.push(data); }
    focus() { this.focused = true; }
    hasSelection() { return true; }
    getSelection() { return 'selected terminal text'; }
    dispose() { terminalDisposed += 1; }
  }
  class MockWebSocket {
    static OPEN = 1;
    constructor(url) {
      this.url = url;
      this.readyState = 0;
      this.listeners = new Map();
      sockets.push(this);
    }
    addEventListener(type, callback) { this.listeners.set(type, callback); }
    emit(type, event = {}) { this.listeners.get(type)?.(event); }
    send(data) { sent.push(data); }
    close() { this.closed = true; this.readyState = 3; }
  }
  class MockResizeObserver {
    constructor(callback) { this.callback = callback; observerInstance = this; }
    observe(node) { this.node = node; }
    disconnect() { observerDisconnected += 1; }
  }

  let timerID = 0;
  const context = {
    ArrayBuffer,
    Uint8Array,
    TextDecoder,
    TextEncoder,
    ResizeObserver: MockResizeObserver,
    navigator: { clipboard: { writeText(value) { copied.push(value); return Promise.resolve(); } } },
    setTimeout(callback) { timerID += 1; callback(); return timerID; },
    clearTimeout(id) { clearedTimers.push(id); },
    window: {
      Terminal: MockTerminal,
      FitAddon: { FitAddon: MockFitAddon },
      WebSocket: MockWebSocket
    }
  };
  context.window.window = context.window;
  vm.createContext(context);
  vm.runInContext(controller, context);

  const session = context.window.VirtualComputersTerminal.mount(container, {
    url: 'wss://example.test/api/virtual-computers/machines/vm-1/tty',
    machineId: 'vm-1',
    t: key => key,
    notify() {},
    onClose() { onCloseCalls += 1; }
  });
  assert.deepEqual(Object.keys(session).sort(), ['disconnect', 'fit', 'reconnect']);
  assert.equal(sockets.length, 1);
  assert.equal(sockets[0].binaryType, 'arraybuffer');
  const canvasNode = nodes.get('[data-role="terminal-canvas"]');
  assert.equal(terminalInstance.node, canvasNode, 'xterm must mount into the padding-free canvas so the fit addon measures the box the terminal fills');
  assert.equal(observerInstance?.node, canvasNode, 'the resize observer must watch the canvas, not the session frame');

  sockets[0].readyState = MockWebSocket.OPEN;
  sockets[0].emit('open');
  const terminal = terminalInstance;
  terminal.dataCallback('ä');
  assert.equal(Buffer.from(sent[0]).toString('utf8'), 'ä', 'terminal input must use UTF-8 binary frames');
  sockets[0].emit('message', { data: new Uint8Array([111, 107]).buffer });
  assert.equal(Buffer.from(written[0]).toString('utf8'), 'ok', 'binary TTY output must be written unchanged');

  assert.equal(terminal.keyCallback({ key: 'c', ctrlKey: true, shiftKey: true, metaKey: false }), false);
  assert.deepEqual(copied, ['selected terminal text']);
  session.fit();
  session.reconnect();
  assert.equal(sockets.length, 2);
  assert.equal(sockets[0].closed, true);
  session.disconnect();
  assert.equal(sockets[1].closed, true);
  assert.equal(observerDisconnected, 1);
  assert.ok(terminalDisposed >= 2, 'terminal data subscription and terminal must be disposed');
  assert.ok(clearedTimers.length >= 1, 'pending terminal timers must be cleared');
  assert.equal(onCloseCalls, 0, 'programmatic cleanup must not recursively close the app view');

  const disposedBeforeFailedMount = terminalDisposed;
  context.ResizeObserver = class FailingResizeObserver {
    constructor() { throw new Error('resize unavailable'); }
  };
  assert.throws(() => context.window.VirtualComputersTerminal.mount(container, {
    url: 'wss://example.test/api/virtual-computers/machines/vm-2/tty',
    machineId: 'vm-2'
  }), /resize unavailable/);
  assert.ok(terminalDisposed >= disposedBeforeFailedMount + 2, 'partial terminal mounts must dispose subscriptions and xterm');
}

function testVirtualComputersTerminalSessionReconciliation() {
  const app = read('ui/js/desktop/bundles/virtual-computers.bundle.js');
  const permissionSource = sourceBetween(app, 'function canUseVNC', 'function isHealthy');
  const lifecycleSource = sourceBetween(app, 'function disconnectVNC', 'async function launch');
  let terminalDisconnects = 0;
  let vncDisconnects = 0;
  const context = { setVNCExpanded() {} };
  vm.createContext(context);
  vm.runInContext(
    `${permissionSource}\n${lifecycleSource}\n` +
    'globalThis.reconcileTerminalSession = reconcileTerminal; globalThis.disconnectSessions = disconnectRemoteSessions;',
    context
  );

  const state = {
    status: { enabled: true, readonly: false },
    context: { readonly: false },
    machines: [{ id: 'vm-headless', display: false }],
    detailMode: 'terminal',
    terminalMachineId: 'vm-headless',
    terminalSession: { disconnect() { terminalDisconnects += 1; } },
    vncMachineId: null,
    vncSession: null,
    selectedShot: null
  };
  context.reconcileTerminalSession(state);
  assert.equal(terminalDisconnects, 0, 'refresh must preserve an eligible active terminal');
  assert.equal(state.detailMode, 'terminal');

  state.machines = [{ id: 'vm-headless', display: true }];
  context.reconcileTerminalSession(state);
  assert.equal(terminalDisconnects, 1, 'display changes must close the headless terminal');
  assert.equal(state.detailMode, 'overview');

  const both = {
    vncSession: { disconnect() { vncDisconnects += 1; } },
    vncMachineId: 'vm-display',
    vncExpanded: false,
    terminalSession: { disconnect() { terminalDisconnects += 1; } },
    terminalMachineId: 'vm-headless'
  };
  context.disconnectSessions(both);
  assert.equal(vncDisconnects, 1);
  assert.equal(terminalDisconnects, 2);
  assert.equal(both.vncSession, null);
  assert.equal(both.terminalSession, null);
}

function testVirtualComputersTerminalActionGating() {
  const app = read('ui/js/desktop/bundles/virtual-computers.bundle.js');
  const detailSource = sourceBetween(app, 'function detailPane', 'function workspacePane');
  const context = {
    Array,
    Number,
    encodeURIComponent,
    esc: value => String(value == null ? '' : value),
    tx: (_ctx, key) => key,
    icon: () => '',
    isMutable: () => true,
    capabilities: () => ({ agent_tasks: false }),
    canUseVNC: (_state, machine) => machine?.display === true,
    canUseTerminal: (_state, machine) => machine?.display === false,
    formatDuration: value => String(value || 0),
    formatDate: value => String(value || ''),
    expiryCountdownMarkup: () => '<span>00:30</span>'
  };
  vm.createContext(context);
  vm.runInContext(`${detailSource}; globalThis.renderDetail = detailPane;`, context);

  const state = {
    context: {},
    resourceLoading: { machines: false },
    selectedMachineId: 'vm-1',
    detailMode: 'overview',
    selectedShot: null,
    screenshotLoading: false,
    status: { enabled: true, readonly: false }
  };
  state.machines = [{ id: 'vm-1', name: 'Headless', display: false, web_ports: [] }];
  const headless = context.renderDetail(state);
  assert.match(headless, /data-action="terminal"/);
  assert.doesNotMatch(headless, /data-action="vnc"|data-action="screenshot"/);

  state.machines = [{ id: 'vm-1', name: 'Desktop', display: true, web_ports: [] }];
  const display = context.renderDetail(state);
  assert.match(display, /data-action="vnc"/);
  assert.match(display, /data-action="screenshot"/);
  assert.doesNotMatch(display, /data-action="terminal"/);
}

function testVirtualComputersExpiryCountdownFormatting() {
  const app = read('ui/js/desktop/bundles/virtual-computers.bundle.js');
  const helperSource = sourceBetween(app, 'function formatExpiryCountdown', 'function expiryCountdownMarkup');
  const context = { Date, Number, Math, String };
  vm.createContext(context);
  vm.runInContext(`${helperSource}; globalThis.formatCountdown = formatExpiryCountdown;`, context);

  const now = Date.parse('2026-07-16T18:00:00Z');
  const translations = JSON.parse(read('ui/lang/desktop/en.json'));
  const i18n = { t: (key, args) => translations[key].replace(/\{\{(\w+)\}\}/g, (_, name) => args[name]) };
  assert.equal(context.formatCountdown('2026-07-16T18:01:05Z', now), '01:05');
  assert.equal(context.formatCountdown('2026-07-16T19:01:01Z', now), '01:01:01');
  assert.equal(context.formatCountdown('2026-07-17T19:01:01Z', now, i18n), '1d 01:01:01');
  assert.equal(context.formatCountdown('2026-07-17T19:01:01Z', now), '1 01:01:01');
  assert.equal(context.formatCountdown('2026-07-16T17:59:59Z', now), '00:00');
  assert.equal(context.formatCountdown('', now), '—');
}

function testVirtualComputersScreenshotSettlementIgnoresStaleRequests() {
  const app = read('ui/js/desktop/bundles/virtual-computers.bundle.js');
  const helperSource = sourceBetween(app, 'function isCurrentScreenshotRequest', 'async function screenshot');
  const context = {};
  vm.createContext(context);
  vm.runInContext(`${helperSource}; globalThis.settleScreenshot = settleScreenshot;`, context);

  const state = {
    detailMode: 'screenshot',
    selectedMachineId: 'vm-new',
    screenshotRequestID: 2,
    screenshotLoading: true,
    selectedShot: null
  };
  assert.equal(context.settleScreenshot(state, 'vm-old', 1, { data_base64: 'old' }), false);
  assert.equal(state.screenshotLoading, true, 'stale response must not end the active loading state');
  assert.equal(state.selectedShot, null, 'stale response must not replace the active screenshot');

  const shot = { data_base64: 'new' };
  assert.equal(context.settleScreenshot(state, 'vm-new', 2, shot), true);
  assert.equal(state.screenshotLoading, false);
  assert.equal(state.selectedShot, shot);
}

function testVirtualComputersResourceFailuresStayIsolated() {
  const app = read('ui/js/desktop/bundles/virtual-computers.bundle.js');
  const machineHelpers = sourceBetween(app, 'function normalizeMachineList', 'function isMachinePollingVisible');
  const helperSource = sourceBetween(app, 'function applyResourceResult', 'async function refresh');
  const context = {};
  vm.createContext(context);
  vm.runInContext(`${machineHelpers}; ${helperSource}; globalThis.applyResult = applyResourceResult;`, context);

  const state = {
    machines: [{ id: 'vm-existing' }],
    templates: [],
    templatesFallback: false,
    resourceErrors: { machines: '', templates: '' },
    resourceLoading: { machines: true, templates: true }
  };
  context.applyResult(state, 'machines', {
    status: 'fulfilled',
    value: { machines: [{ id: 'vm-current' }] }
  });
  context.applyResult(state, 'templates', {
    status: 'rejected',
    reason: new Error('template service unavailable')
  });

  assert.equal(state.machines[0].id, 'vm-current', 'a template failure must not discard loaded machines');
  assert.equal(state.resourceErrors.machines, '');
  assert.equal(state.resourceErrors.templates, 'template service unavailable');
  assert.equal(state.templatesFallback, true, 'template failures must enable the labeled fallback');
}

function testVirtualComputersSelectionSurvivesRefresh() {
  const app = read('ui/js/desktop/bundles/virtual-computers.bundle.js');
  const helperSource = sourceBetween(app, 'function reconcileSelection', 'function showOverview');
  const context = {};
  vm.createContext(context);
  vm.runInContext(`${helperSource}; globalThis.reconcile = reconcileSelection;`, context);

  const state = {
    machines: [{ id: 'vm-one' }, { id: 'vm-two' }],
    selectedMachineId: 'vm-two',
    selectedShot: { data_base64: 'shot' },
    screenshotLoading: false,
    detailMode: 'screenshot'
  };
  context.reconcile(state);
  assert.equal(state.selectedMachineId, 'vm-two');
  assert.equal(state.detailMode, 'screenshot', 'refresh must preserve the selected machine workspace');

  state.machines = [{ id: 'vm-one' }];
  context.reconcile(state);
  assert.equal(state.selectedMachineId, 'vm-one');
  assert.equal(state.detailMode, 'overview');
  assert.equal(state.selectedShot, null);
}

function testVirtualComputersHidesUnavailableCapabilitySections() {
  const app = read('ui/js/desktop/bundles/virtual-computers.bundle.js');
  const helperSource = sourceBetween(app, 'function reconcileSection', 'function showOverview');
  let disconnected = 0;
  const context = {
    capabilities: state => state.status.capabilities,
    disconnectVNC() { disconnected += 1; }
  };
  vm.createContext(context);
  vm.runInContext(`${helperSource}; globalThis.reconcileSection = reconcileSection;`, context);

  const state = { activeSection: 'volumes', status: { capabilities: { volumes: false, agent_control: true } } };
  context.reconcileSection(state);
  assert.equal(state.activeSection, 'machines');
  assert.equal(disconnected, 1, 'removing an active capability must close its live workspace');

  state.activeSection = 'workspaces';
  context.reconcileSection(state);
  assert.equal(state.activeSection, 'workspaces', 'available capability sections must stay selected');
}

function testVirtualComputersMutationLocksAreIdempotent() {
  const app = read('ui/js/desktop/bundles/virtual-computers.bundle.js');
  const helperSource = sourceBetween(app, 'function isPending', 'function formatDate');
  const context = {};
  vm.createContext(context);
  vm.runInContext(`${helperSource}; globalThis.isPending = isPending; globalThis.setPending = setPending;`, context);

  const state = { pendingActions: new Set() };
  context.setPending(state, 'destroy', true);
  context.setPending(state, 'destroy', true);
  assert.equal(context.isPending(state, 'destroy'), true);
  assert.equal(state.pendingActions.size, 1, 'double clicks must share one mutation lock');
  context.setPending(state, 'destroy', false);
  assert.equal(context.isPending(state, 'destroy'), false);
}

function testVirtualComputersCanOpenIndependentWindows() {
  const shell = read('ui/js/desktop/core/window-shell-runtime.js');
  const helperSource = sourceBetween(shell, 'function matchesExistingAppWindow', 'function isStandaloneWidgetPath');
  const virtualWindow = { id: 'vc-1', appId: 'virtual-computers', element: { isConnected: true }, context: {} };
  const serialWindow = { id: 'qc-1', appId: 'quick-connect', element: { isConnected: true }, context: {} };
  const regularWindow = { id: 'settings-1', appId: 'settings', element: { isConnected: true }, context: {} };
  const context = {
    state: { windows: new Map([[virtualWindow.id, virtualWindow], [serialWindow.id, serialWindow], [regularWindow.id, regularWindow]]), activeWindowId: '' },
    clearWindowMenus() {},
    disposeAppWindow() {},
    normalizeDesktopPath: value => String(value || ''),
    isWindowOnActiveSpace: () => true
  };
  vm.createContext(context);
  vm.runInContext(`${helperSource}; globalThis.findExisting = findExistingAppWindow;`, context);

  assert.equal(context.findExisting('virtual-computers', {}), undefined, 'Virtual Computers must allow a new independent window');
  assert.equal(context.findExisting('quick-connect', {}), undefined, 'Quick Connect must allow independent connections in multiple windows');
  assert.equal(context.findExisting('settings', {}), regularWindow, 'other single-instance apps must keep their existing behavior');
}

function testVirtualComputersMobileLayoutUsesAvailableWindowHeight() {
  const css = read('ui/css/desktop-app-virtual-computers.css');
  const mobile = css.slice(css.indexOf('@media (max-width: 760px)'));
  assert.doesNotMatch(mobile, /min-height:\s*56vh/, 'mobile preview must not overflow the clipped desktop window');
  assert.match(mobile, /grid-template-rows:\s*minmax\(/, 'mobile rows must divide the available app height');
  assert.match(mobile, /\.vc-list\s*\{[^}]*max-height:\s*none;/s, 'mobile list must use its grid row instead of viewport height');
}

function loadVirtualComputersMachinePollingRuntime() {
  const app = read('ui/js/desktop/bundles/virtual-computers.bundle.js');
  const helperSource = sourceBetween(app, 'function normalizeMachineList', 'function scheduleWorkspaceRefresh');
  const requests = [];
  const scheduled = [];
  const cleared = [];
  const draws = [];
  const reconciled = [];
  let requestImpl = () => Promise.resolve({ machines: [] });
  const context = {
    Array,
    JSON,
    request(path) {
      requests.push(path);
      return requestImpl(path);
    },
    setTimeout(callback, delay) {
      scheduled.push({ callback, delay });
      return scheduled.length;
    },
    clearTimeout(id) { cleared.push(id); },
    reconcileSelection() { reconciled.push('selection'); },
    reconcileVNC() { reconciled.push('vnc'); },
    reconcileTerminal() { reconciled.push('terminal'); },
    draw(state) { draws.push(state.machines.map(machine => machine.id)); }
  };
  vm.createContext(context);
  vm.runInContext(
    `const machinePollIntervalMs = 5000; ${helperSource}; globalThis.storeMachines = storeMachines; ` +
    'globalThis.pollMachines = pollMachines; globalThis.scheduleMachineRefresh = scheduleMachineRefresh;',
    context
  );
  return {
    context,
    requests,
    scheduled,
    cleared,
    draws,
    reconciled,
    setRequestImpl(impl) { requestImpl = impl; }
  };
}

function newVirtualComputersPollingState() {
  const appWindow = { hidden: false, style: { display: '' } };
  const ownerDocument = { visibilityState: 'visible' };
  const host = {
    ownerDocument,
    closest(selector) { return selector === '.vd-window' ? appWindow : null; },
    getClientRects() { return [{}]; }
  };
  return {
    state: {
      host,
      machines: [],
      machineSnapshot: JSON.stringify([]),
      machinePollTimer: null,
      machinePollInFlight: false,
      resourceLoading: { machines: false },
      resourceErrors: { machines: 'old error' },
      refreshGeneration: 1,
      disposed: false
    },
    appWindow,
    ownerDocument
  };
}

async function testVirtualComputersMachinePollingLifecycle() {
  const runtime = loadVirtualComputersMachinePollingRuntime();
  const { state, appWindow, ownerDocument } = newVirtualComputersPollingState();

  runtime.context.scheduleMachineRefresh(state);
  assert.equal(runtime.scheduled.length, 1);
  assert.equal(runtime.scheduled[0].delay, 5000);

  runtime.setRequestImpl(() => Promise.resolve({ machines: [] }));
  await runtime.scheduled.shift().callback();
  assert.deepEqual(runtime.requests, ['/api/virtual-computers/machines']);
  assert.equal(runtime.draws.length, 0, 'unchanged machines must not redraw');
  assert.equal(runtime.scheduled.length, 1, 'each completed poll must schedule its successor');

  ownerDocument.visibilityState = 'hidden';
  await runtime.scheduled.shift().callback();
  assert.equal(runtime.requests.length, 1, 'hidden tabs must not request machines');
  assert.equal(runtime.scheduled.length, 1);

  ownerDocument.visibilityState = 'visible';
  appWindow.style.display = 'none';
  await runtime.scheduled.shift().callback();
  assert.equal(runtime.requests.length, 1, 'minimized app windows must not request machines');
  assert.equal(runtime.scheduled.length, 1);

  appWindow.style.display = '';
  state.host.getClientRects = () => [];
  await runtime.scheduled.shift().callback();
  assert.equal(runtime.requests.length, 1, 'invisible app hosts must not request machines');
  assert.equal(runtime.scheduled.length, 1);

  state.host.getClientRects = () => [{}];
  runtime.setRequestImpl(() => Promise.resolve({ machines: [{ id: 'vm-1', display: false }] }));
  await runtime.scheduled.shift().callback();
  assert.equal(runtime.requests.length, 2);
  assert.deepEqual(runtime.draws, [['vm-1']]);
  assert.deepEqual(runtime.reconciled, ['selection', 'vnc', 'terminal']);
  assert.equal(state.resourceErrors.machines, '');
  assert.equal(runtime.scheduled.length, 1);

  runtime.setRequestImpl(() => Promise.reject(new Error('offline')));
  await runtime.scheduled.shift().callback();
  assert.equal(runtime.draws.length, 1, 'background failures must retain the rendered list');
  assert.equal(runtime.scheduled.length, 1, 'background failures must retry on the next cycle');

  runtime.context.storeMachines(state, [{ id: 'vm-1', display: false }]);
  runtime.setRequestImpl(() => Promise.resolve({ machines: [{ id: 'vm-1', display: false }] }));
  await runtime.context.pollMachines(state);
  assert.equal(runtime.draws.length, 1, 'a full-refresh baseline must prevent a redundant redraw');

  let releaseSlowRequest;
  runtime.setRequestImpl(() => new Promise(resolve => { releaseSlowRequest = resolve; }));
  const firstPoll = runtime.context.pollMachines(state);
  const secondPoll = runtime.context.pollMachines(state);
  assert.equal(runtime.requests.length, 5, 'an in-flight poll must suppress overlap');
  releaseSlowRequest({ machines: [{ id: 'vm-2', display: false }] });
  await Promise.all([firstPoll, secondPoll]);
  assert.deepEqual(state.machines.map(machine => machine.id), ['vm-2']);

  let releaseLateRequest;
  runtime.setRequestImpl(() => new Promise(resolve => { releaseLateRequest = resolve; }));
  const latePoll = runtime.context.pollMachines(state);
  state.disposed = true;
  releaseLateRequest({ machines: [{ id: 'vm-late', display: false }] });
  await latePoll;
  assert.deepEqual(state.machines.map(machine => machine.id), ['vm-2'], 'late responses after dispose must be ignored');
}

function testVirtualComputersMachinePollingDisposeClearsTimer() {
  const app = read('ui/js/desktop/bundles/virtual-computers.bundle.js');
  const disposeSource = sourceBetween(app, 'function dispose(windowId)', 'window.VirtualComputersApp');
  const cleared = [];
  const state = {
    disposed: false,
    refreshGeneration: 2,
    workspaceRefreshTimer: 7,
    machinePollTimer: 8,
    expiryCountdownTimer: 9,
    clickHandler: null,
    changeHandler: null,
    keyHandler: null,
    host: {}
  };
  const context = {
    instanceMap: new Map([['vc-1', state]]),
    clearTimeout(id) { cleared.push(id); },
    disconnectRemoteSessions() {}
  };
  vm.createContext(context);
  vm.runInContext(
    `const instances = globalThis.instanceMap; ${disposeSource}; globalThis.disposeApp = dispose;`,
    context
  );
  context.disposeApp('vc-1');
  assert.deepEqual(cleared, [7, 8, 9]);
  assert.equal(state.disposed, true);
  assert.equal(state.refreshGeneration, 3);
  assert.equal(context.instanceMap.has('vc-1'), false);
}

function testVirtualComputersWorkspacePolling() {
  const app = read('ui/js/desktop/bundles/virtual-computers.bundle.js');
  const helperSource = sourceBetween(app, 'function scheduleWorkspaceRefresh', 'function dispose');
  const scheduled = [];
  const refreshed = [];
  const context = {
    clearTimeout() {},
    setTimeout(callback, delay) {
      scheduled.push({ callback, delay });
      return scheduled.length;
    },
    capabilities: state => state.status.capabilities,
    refreshResource(_state, resource) { refreshed.push(resource); }
  };
  vm.createContext(context);
  vm.runInContext(
    `${helperSource}; globalThis.scheduleWorkspaceRefresh = scheduleWorkspaceRefresh;`,
    context
  );

  const state = {
    activeSection: 'workspaces',
    status: { capabilities: { agent_control: true } },
    workspaces: [{ state: 'ready' }],
    disposed: false,
    workspaceRefreshTimer: null
  };
  context.scheduleWorkspaceRefresh(state);
  assert.equal(scheduled.length, 1);
  assert.equal(scheduled[0].delay, 3000);
  scheduled.shift().callback();
  assert.deepEqual(refreshed, ['workspaces']);

  state.workspaces = [{ state: 'closed' }];
  context.scheduleWorkspaceRefresh(state);
  assert.equal(scheduled.length, 0, 'inactive workspaces must stop polling');
}

function testLocalGraniteMultimodalObserverIsIdempotent() {
  const main = read('ui/js/config/main.js');
  const helperSource = sourceBetween(
    main,
    'function _embeddingsBindMultimodal()',
    'let embeddingsRuntimeRefreshTimer = 0;'
  );
  const classes = new Set(['on']);
  const formatField = { style: { display: '' } };
  const provider = {
    value: 'local-granite',
    addEventListener(_event, callback) {
      this.changeListener = callback;
    }
  };
  const runtimeCardClasses = new Set();
  const runtimeCard = {
    attributes: {},
    classList: {
      toggle(name, active) {
        if (active) runtimeCardClasses.add(name);
        else runtimeCardClasses.delete(name);
      }
    },
    setAttribute(name, value) {
      this.attributes[name] = value;
    }
  };
  let observerCallbacks = 0;
  const maxObserverCallbacks = 25;
  const toggle = {
    dataset: {},
    attributes: {},
    nextElementSibling: { textContent: '' },
    title: '',
    classList: {
      contains(name) {
        return classes.has(name);
      },
      remove(name) {
        classes.delete(name);
        notifyClassMutation();
      },
      toggle(name, force) {
        const active = force === undefined ? !classes.has(name) : Boolean(force);
        if (classes.has(name) === active) return active;
        if (active) classes.add(name);
        else classes.delete(name);
        notifyClassMutation();
        return active;
      }
    },
    setAttribute(name, value) {
      this.attributes[name] = value;
    }
  };

  function notifyClassMutation() {
    if (!toggle.classObserver || observerCallbacks >= maxObserverCallbacks) return;
    observerCallbacks += 1;
    toggle.classObserver();
  }

  class FakeMutationObserver {
    constructor(callback) {
      this.callback = callback;
    }
    observe(target) {
      target.classObserver = this.callback;
    }
  }

  const context = {
    MutationObserver: FakeMutationObserver,
    document: {
      getElementById(id) {
        return id === 'emb-local-runtime-card' ? runtimeCard : null;
      },
      querySelector(selector) {
        if (selector === '[data-path="embeddings.multimodal"]') return toggle;
        if (selector === '[data-path="embeddings.multimodal_format"]') {
          return { closest: () => formatField };
        }
        if (selector === '[data-path="embeddings.provider"]') return provider;
        return null;
      }
    },
    t: key => key
  };
  vm.createContext(context);
  vm.runInContext(
    `${helperSource}; globalThis.bindMultimodal = _embeddingsBindMultimodal;`,
    context
  );

  context.bindMultimodal();
  provider.changeListener();
  assert.equal(observerCallbacks, 0, 'selecting local Granite must not create an observer feedback loop');
  assert.equal(classes.has('on'), false);
  assert.equal(toggle.dataset.disabled, 'true');
  assert.equal(formatField.style.display, 'none');
  assert.equal(runtimeCardClasses.has('is-hidden'), false);

  provider.value = 'openai';
  provider.changeListener();
  toggle.classList.toggle('on');
  assert.equal(observerCallbacks, 2, 'class observation must remain active without recursive mutations');
  assert.equal(formatField.style.display, '');
  assert.equal(runtimeCardClasses.has('is-hidden'), true);
  assert.equal(runtimeCard.attributes['aria-hidden'], 'true');
}

function testRemoteEmbeddingStatusNeverRendersGraniteCPUState() {
  const main = read('ui/js/config/main.js');
  const helperSource = sourceBetween(
    main,
    'function renderEmbeddingsRuntimeStatus(status)',
    'window.addEventListener(\'cfg:section-leave\''
  );
  const visibility = [];
  const context = {
    configData: { embeddings: { provider: 'openrouter-embeddings' } },
    document: {
      getElementById() { return null; },
      querySelector() {
        return { value: 'openrouter-embeddings' };
      }
    },
    syncEmbeddingsRuntimeVisibility(local) {
      visibility.push(local);
    }
  };
  vm.createContext(context);
  vm.runInContext(
    `${helperSource}; globalThis.renderEmbeddingStatus = renderEmbeddingsRuntimeStatus;`,
    context
  );

  context.renderEmbeddingStatus({
    provider: 'openrouter-embeddings',
    model_id: 'qwen/qwen3-embedding-8b',
    gpu: false
  });
  assert.deepEqual(visibility, [false], 'remote providers must hide the local Granite runtime card');
}

function testNetworkCamerasDesktopContracts() {
  const app = read('ui/js/desktop/apps/network-cameras.js');
  const loader = read('ui/js/desktop/core/module-loader.js');
  const routing = read('ui/js/desktop/core/menus-and-routing.js');
  const foundation = read('ui/js/desktop/core/desktop-foundation.js');
  const windowRuntime = read('ui/js/desktop/core/window-shell-runtime.js');
  const dashboard = read('ui/js/dashboard/sections/system.js');

  assert.match(loader, /'network-cameras'[\s\S]*desktop-app-network-cameras\.css[\s\S]*network-cameras\.js/);
  assert.match(routing, /appId === 'network-cameras'[\s\S]*NetworkCamerasApp/);
  assert.match(foundation, /'network-cameras': 'NetworkCamerasApp'/);
  assert.match(windowRuntime, /'network-cameras': \{ width: 1120, height: 720 \}/);
  assert.match(windowRuntime, /'network-cameras': \{ width: 680, height: 480 \}/);
  assert.match(dashboard, /go2rtc: '\/desktop\?app=network-cameras'/);
  assert.match(dashboard, /if \(href\) return `<a class="int-badge [^"]+" href="\$\{href\}"/);

  const preferenceSource = sourceBetween(app, 'function savePreferences(state)', 'function createState');
  let cameraPreferences;
  const preferenceContext = { preferenceKey: 'fixture', localStorage: { setItem: (_, value) => { cameraPreferences = JSON.parse(value); } } };
  vm.createContext(preferenceContext);
  vm.runInContext(`${preferenceSource}; globalThis.save = savePreferences;`, preferenceContext);
  preferenceContext.save({ mode: 'snapshots', selected: 'one', sourceRoles: { one: 'sub' }, source: 'rtsp://private/', username: 'secret', password: 'secret', token: 'secret' });
  const { sound = false, ...viewingPreferences } = cameraPreferences;
  assert.equal(sound, false, 'omitted sound preferences remain silent');
  assert.deepEqual(viewingPreferences, { mode: 'snapshots', selected: 'one', sourceRoles: { one: 'sub' } }, 'only non-secret viewing preferences are stored');

  const gridSource = sourceBetween(app, 'function liveGridIDs(state, streams)', 'function cardMarkup');
  const gridContext = { Set };
  vm.createContext(gridContext);
  vm.runInContext(`${gridSource}; globalThis.liveGridIDsForTest = liveGridIDs;`, gridContext);
  const streams = ['a', 'b', 'c', 'd', 'e', 'f'].map(id => ({ id, enabled: true }));
  assert.deepEqual(Array.from(gridContext.liveGridIDsForTest({ mode: 'live', visible: true, selected: 'a' }, streams)), ['a', 'b', 'c', 'd']);
  assert.equal(gridContext.liveGridIDsForTest({ mode: 'snapshots', visible: true, selected: 'a' }, streams).size, 0);
  assert.equal(gridContext.liveGridIDsForTest({ mode: 'live', visible: false, selected: 'a' }, streams).size, 0);
  assert.deepEqual(Array.from(gridContext.liveGridIDsForTest({ mode: 'live', visible: true, selected: 'hidden' }, streams)), ['a', 'b', 'c', 'd'], 'a filtered-out selection must not consume a live-grid slot');

  const thumbnailSource = sourceBetween(app, 'function visibleThumbnailNodes(state)', 'async function loadThumbnail');
  const thumbnailContext = { Array };
  vm.createContext(thumbnailContext);
  vm.runInContext(`${thumbnailSource}; globalThis.visibleThumbnailNodesForTest = visibleThumbnailNodes;`, thumbnailContext);
  const thumbnailNodes = ['front', 'garage'].map(id => ({ dataset: { thumbnail: id } }));
  const thumbnailState = {
    focus: false,
    visibleIDs: new Set(),
    host: { querySelectorAll: () => thumbnailNodes }
  };
  assert.deepEqual(Array.from(thumbnailContext.visibleThumbnailNodesForTest(thumbnailState), node => node.dataset.thumbnail), [], 'an empty visibility set must not fetch every thumbnail');
  thumbnailState.visibleIDs.add('front');
  assert.deepEqual(Array.from(thumbnailContext.visibleThumbnailNodesForTest(thumbnailState), node => node.dataset.thumbnail), ['front']);
  thumbnailState.focus = true;
  assert.deepEqual(Array.from(thumbnailContext.visibleThumbnailNodesForTest(thumbnailState), node => node.dataset.thumbnail), [], 'focus mode must stop grid thumbnail requests');
  assert.match(app, /if \(!\('IntersectionObserver' in window\)\) \{\s*cards\.forEach\(card => state\.visibleIDs\.add\(card\.dataset\.streamCard\)\)/);

  const noticeSource = sourceBetween(app, 'function mutationNoticeKey(result, successKey)', 'function readPreferences');
  const noticeContext = {};
  vm.createContext(noticeContext);
  vm.runInContext(`${noticeSource}; globalThis.mutationNoticeKeyForTest = mutationNoticeKey;`, noticeContext);
  assert.equal(noticeContext.mutationNoticeKeyForTest({ status: 'degraded' }, 'camera_saved'), 'saved_degraded');
  assert.equal(noticeContext.mutationNoticeKeyForTest({ status: 'ok' }, 'camera_saved'), 'camera_saved');

  const createSource = sourceBetween(app, 'async function createStream(state)', 'async function saveManagedStream');
  const saveSource = sourceBetween(app, 'async function saveManagedStream(state)', 'async function deleteManagedStream');
  assert.doesNotMatch(createSource, /catch \(error\) \{\s*modal\.source\s*=\s*''/, 'failed create must retain a manual source and setup token for retry');
  assert.doesNotMatch(saveSource, /catch \(error\) \{\s*modal\.source\s*=\s*''/, 'failed update must retain a replacement source for retry');

  const streamSource = sourceBetween(app, 'function activeStreams(state)', 'function filteredStreams');
  const streamContext = { Array, Object };
  vm.createContext(streamContext);
  vm.runInContext(`${streamSource}; globalThis.allStreamsForTest = allStreams;`, streamContext);
  const viewerState = { data: { can_manage: false, streams: [{ id: 'front', enabled: true }], disabled_streams: [{ id: 'garage', enabled: false }] } };
  assert.deepEqual(Array.from(streamContext.allStreamsForTest(viewerState), item => item.id), ['front']);
  viewerState.data.can_manage = true;
  assert.deepEqual(Array.from(streamContext.allStreamsForTest(viewerState), item => item.id), ['front', 'garage']);

  assert.match(app, /Math\.min\(4, nodes\.length\)/);
  assert.match(app, /state\.controllers\.forEach\(controller => controller\.abort\(\)\)/);
  assert.match(app, /frame\.src = 'about:blank'/);
  assert.match(app, /originalEnabled[\s\S]*disable_confirm_message[\s\S]*replace_confirm_message[\s\S]*confirmDialog/);
  assert.match(app, /const iconAliases[\s\S]*radar: 'search'[\s\S]*link: 'globe'/, 'camera setup methods must resolve to installed theme icons');
  assert.match(app, /nc-discovery-progress[\s\S]*role="status" aria-live="polite"[\s\S]*nc-spinner/, 'ONVIF discovery must expose a visible busy state');
  assert.match(app, /data-delete=[\s\S]*async function deleteStream[\s\S]*method: 'DELETE'/, 'admins must have a direct camera deletion path');
  assert.match(app, /const live = enabled && liveIDs\.has\(stream\.id\)/, 'selected cards must render live inside live-grid mode');
  assert.match(app, /const liveGrid = state\.mode === 'live'[\s\S]*\(liveGrid \? '' : detailMarkup\(state\)\)/, 'live-grid mode must replace the detail pane instead of duplicating it');
  assert.match(app, /if \(state\.mode === 'live'\) state\.mode = 'snapshots'[\s\S]*state\.focus = !state\.focus/, 'focus mode must return to the dedicated detail layout');
  assert.match(app, /window\.NetworkCamerasApp = \{ render, dispose, open \}/);
  assert.doesNotMatch(app, /\b(?:alert|confirm|prompt)\s*\(/);

  const languages = ['cs', 'da', 'de', 'el', 'en', 'es', 'fr', 'hi', 'it', 'ja', 'nl', 'no', 'pl', 'pt', 'sv', 'zh'];
  const english = JSON.parse(read('ui/lang/desktop/en.json'));
  const expectedKeys = Object.keys(english).filter(key => key === 'desktop.app_network_cameras' || key.startsWith('desktop.network_cameras.')).sort();
  for (const language of languages) {
    const locale = JSON.parse(read(`ui/lang/desktop/${language}.json`));
    const actualKeys = Object.keys(locale).filter(key => key === 'desktop.app_network_cameras' || key.startsWith('desktop.network_cameras.')).sort();
    assert.deepEqual(actualKeys, expectedKeys, `${language} must cover every Network Cameras string`);
  }
}

function loadNetworkCamerasDetectionViews() {
  const source = read('ui/js/desktop/apps/network-cameras-detection-views.js');
  const context = { window: {} };
  vm.createContext(context);
  vm.runInContext(source, context);
  return context.window.NetworkCamerasDetectionViews;
}

function testNetworkCamerasDetectionViews() {
  const views = read('ui/js/desktop/apps/network-cameras-detection-views.js');
  assert.match(views, /const API = '\/api\/desktop\/integrations\/go2rtc\/detection\/'/);
  assert.match(views, /const POLL_MS = 5000/);
  assert.match(views, /window\.NetworkCamerasDetectionViews = Object\.freeze\(\{/);
  assert.doesNotMatch(views, /innerHTML|addEventListener|localStorage|eval\(|new Function/, 'the views module only builds strings');
  assert.doesNotMatch(views, /\b(?:alert|confirm|prompt)\s*\(/);

  const ncd = loadNetworkCamerasDetectionViews();
  const escape = value => String(value == null ? '' : value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;');
  const ctx = {
    t: (key, params) => key + (params && Object.keys(params).length ? JSON.stringify(params) : ''),
    esc: escape,
    iconMarkup: () => '<i></i>'
  };
  const ns = 'desktop.network_cameras.detection.';

  assert.equal(ncd.armSummary(ctx, { mode: 'on', armed: true }), ns + 'armed_now');
  assert.equal(ncd.armSummary(ctx, { mode: 'off', armed: false }), ns + 'disarmed_now');
  assert.equal(ncd.armSummary(ctx, { mode: 'schedule', armed: false, next_change: null }), ns + 'disarmed_schedule_empty');
  assert.match(ncd.armSummary(ctx, { mode: 'schedule', armed: true, next_change: '2026-10-12T04:00:00Z' }, new Date('2026-10-11T20:00:00Z')), /armed_schedule_until\{"time":".+"\}/);
  assert.match(ncd.armSummary(ctx, { mode: 'schedule', armed: false, next_change: '2026-10-12T20:00:00Z' }, new Date('2026-10-11T08:00:00Z')), /disarmed_schedule_from\{"time":".+"\}/);

  const square = [[0.1, 0.1], [0.9, 0.1], [0.9, 0.9], [0.1, 0.9]];
  const valid = ncd.cameraPayload(Object.assign(ncd.cameraDefaults({}), { zones: [{ name: ' Einfahrt ', points: square }] }));
  assert.equal(valid.zones[0].name, ' Einfahrt ', 'stored zone names go out untouched (the server normalizes them; the editor trims edited names)');
  assert.equal(ncd.validateCameraSettings(valid), null);
  const invalid = (patch, key) => assert.equal((ncd.validateCameraSettings(Object.assign({}, valid, patch)) || {}).key, key, key);
  invalid({ interval_seconds: 0 }, 'invalid_interval');
  invalid({ interval_seconds: 31 }, 'invalid_interval');
  invalid({ min_score: 0.2 }, 'invalid_min_score');
  invalid({ cooldown_seconds: 86401 }, 'invalid_cooldown');
  invalid({ zones: [{ name: 'A', points: square.slice(0, 2) }] }, 'invalid_zone_points');
  invalid({ zones: [{ name: 'A', points: [[0.1, 0.1], [1.2, 0.1], [0.5, 0.5]] }] }, 'invalid_zone_points');
  invalid({ zones: [{ name: 'Hof', points: square }, { name: 'hof', points: square }] }, 'invalid_zone_name');
  invalid({ zones: [{ name: 'x'.repeat(49), points: square }] }, 'invalid_zone_name');
  invalid({ zones: Array.from({ length: 9 }, (_, index) => ({ name: 'Z' + index, points: square })) }, 'zone_limit');
  invalid({ actions: Object.assign({}, valid.actions, { agent_instruction: '😀'.repeat(501) }) }, 'invalid_instruction');
  assert.equal(ncd.validateCameraSettings(Object.assign({}, valid, { actions: Object.assign({}, valid.actions, { agent_instruction: '😀'.repeat(500) }) })), null, 'the instruction limit counts runes, not UTF-16 units');

  assert.deepEqual(JSON.parse(JSON.stringify(ncd.cameraDefaults(null))), { enabled: false, interval_seconds: 2, min_score: 0.5, cooldown_seconds: 300, zones: [], actions: { message: false, channel: 'all', agent: false, agent_instruction: '', desktop: true } });
  const kept = ncd.cameraDefaults({ enabled: true, interval_seconds: 5, min_score: 0.7, cooldown_seconds: 0, zones: [{ name: 'Tor', points: [[-1, 2], [0.5, 0.5], [0.2, 0.3]] }], actions: { message: true, channel: 'telegram', agent: true, agent_instruction: 'x', desktop: false } });
  assert.equal(kept.cooldown_seconds, 0);
  assert.equal(kept.actions.desktop, false);
  assert.equal(kept.actions.channel, 'telegram');
  assert.deepEqual(JSON.parse(JSON.stringify(kept.zones[0].points[0])), [0, 1], 'zone points are clamped to the frame');

  const global = ncd.settingsPayload(ncd.globalDefaults({ enabled: true, model: 'accurate', backend: 'gpu', retention_days: 7, max_storage_mb: 500, schedule: [{ days: ['sun', 'mon'], from: '22:00', to: '06:00' }] }));
  assert.deepEqual(JSON.parse(JSON.stringify(global)), { enabled: true, model: 'accurate', backend: 'gpu', retention_days: 7, max_storage_mb: 500, schedule: [{ days: ['mon', 'sun'], from: '22:00', to: '06:00' }] });
  assert.equal(ncd.validateGlobalSettings(global), null);
  assert.equal(ncd.validateGlobalSettings(Object.assign({}, global, { retention_days: 0 })).key, 'invalid_retention');
  assert.equal(ncd.validateGlobalSettings(Object.assign({}, global, { max_storage_mb: 99 })).key, 'invalid_storage');
  assert.equal(ncd.validateGlobalSettings(Object.assign({}, global, { schedule: [{ days: [], from: '22:00', to: '06:00' }] })).key, 'invalid_window');
  assert.equal(ncd.validateGlobalSettings(Object.assign({}, global, { schedule: [{ days: ['mon'], from: '24:00', to: '06:00' }] })).key, 'invalid_window');
  assert.deepEqual(JSON.parse(JSON.stringify(ncd.globalDefaults(null))), { enabled: false, model: 'standard', backend: 'auto', retention_days: 14, max_storage_mb: 2048, schedule: [] });

  const events = [
    { id: 2, camera_id: 'front', camera_name: 'Front', started_at: '2026-10-11T10:00:00Z', ended_at: '2026-10-11T10:01:05Z', max_score: 0.91, max_persons: 2, zones: [], armed: true, cover_frame_id: 21, alerts: {} },
    { id: 1, camera_id: 'garage', camera_name: 'Garage', started_at: '2026-10-11T08:00:00Z', ended_at: null, max_score: 0.6, max_persons: 1, zones: ['Tor'], armed: false, cover_frame_id: null, alerts: {} }
  ];
  const armLog = [{ id: 9, at: '2026-10-11T09:00:00Z', mode: 'on', armed: true, actor: 'user' }, { id: 8, at: '2026-10-10T07:00:00Z', mode: 'off', armed: false, actor: 'agent' }];
  assert.deepEqual(Array.from(ncd.timelineEntries(events, armLog, { camera: '', day: '' }, false), entry => entry.kind + entry.item.id), ['event2', 'arm9', 'event1', 'arm8']);
  assert.deepEqual(Array.from(ncd.timelineEntries(events, armLog, { camera: '', day: '' }, true), entry => entry.kind + entry.item.id), ['event2', 'arm9', 'event1'], 'arm rows older than the loaded page wait for the next page');
  assert.deepEqual(Array.from(ncd.timelineEntries(events, armLog, { camera: 'front', day: '' }, false), entry => entry.kind + entry.item.id), ['event2', 'event1'], 'a camera filter hides the global arm log');
  assert.deepEqual(Array.from(ncd.upsertEvents([events[1]], [Object.assign({}, events[1], { max_persons: 3 }), events[0]]), event => event.id + ':' + event.max_persons), ['2:2', '1:3']);

  const view = { status: { enabled: true, detector: { state: 'ready' }, cameras: [{ id: 'front' }] }, loaded: true, events: [], filter: { camera: '', day: '' } };
  assert.equal(ncd.mainKind(Object.assign({}, view, { status: null })), 'loading');
  assert.equal(ncd.mainKind(Object.assign({}, view, { status: null, connectionLost: true })), 'error');
  assert.equal(ncd.mainKind(Object.assign({}, view, { status: { enabled: false } })), 'off');
  assert.equal(ncd.mainKind(Object.assign({}, view, { status: { enabled: true, detector: { state: 'downloading' }, cameras: [] } })), 'preparing');
  assert.equal(ncd.mainKind(Object.assign({}, view, { status: { enabled: true, detector: { state: 'ready' }, cameras: [] } })), 'no_camera');
  assert.equal(ncd.mainKind(view), 'workspace');
  assert.equal(ncd.mainKind(Object.assign({}, view, { status: { enabled: false }, events })), 'workspace', 'past events stay visible while detection is off');

  const hostile = '<img src=x onerror=alert(1)>';
  const row = ncd.eventRowMarkup(ctx, Object.assign({}, events[0], { camera_name: hostile, zones: ['"><script>'], alerts: { message: { status: 'failed', detail: '<b>telegram</b>' }, mission: { status: 'evil"' } } }), new Date(events[0].started_at), 2);
  assert.doesNotMatch(row, /<img src=x|<script>|<b>telegram/);
  assert.match(row, /&lt;img src=x onerror=alert\(1\)&gt;/);
  assert.match(row, /class="ncd-alert is-skipped"/, 'unknown alert states fall back to skipped');
  assert.match(row, /data-event="2" data-focus-key="event-2" aria-current="true"/);
  assert.match(row, /src="\/api\/desktop\/integrations\/go2rtc\/detection\/images\/21\?thumb=1"/);
  const timeline = ncd.timelineMarkup(ctx, { events: [Object.assign({}, events[0], { id: '3" onclick="x', cover_frame_id: 'x' })], armLog: [], filter: { camera: '"><svg>', day: '' }, streams: [{ id: '"><svg>', name: hostile }], status: null, hasMore: false });
  assert.doesNotMatch(timeline, /onclick="x|<svg>|<img src=x/, 'non-numeric ids are dropped and names escaped');
  assert.doesNotMatch(ncd.chipMarkup(ctx, { id: 'a', name: hostile, state: 'active', analyses_per_minute: 29.5, last_error: '"><script>' }), /<script>|<img src=x/);

  const svg = ncd.boxesSvg([{ x1: '0.1" onload="x', y1: 0.1, x2: 0.5, y2: 0.9, score: 0.9 }, { x1: 0.1, y1: 0.2, x2: 0.3, y2: 0.9, score: 0.912, counts: true }, { x1: 0.5, y1: 0.2, x2: 0.6, y2: 0.8, score: 0.4, counts: false }], 1280, 720, 'test');
  assert.doesNotMatch(svg, /onload|NaN|undefined/);
  assert.equal((svg.match(/<rect /g) || []).length, 2);
  assert.match(svg, /<rect class="ncd-box is-counted" x="128" y="144" width="256" height="504"/);
  assert.match(svg, /class="ncd-box is-ignored"/);
  assert.match(svg, />91 %<\/text>/);
  const editor = ncd.zoneEditorSvg({ zones: [{ name: 'A', points: square }], selected: 0, drawing: null, width: 1000, height: 500, boxes: [] });
  assert.equal((editor.match(/<circle class="ncd-vertex" data-zone="0" data-point="\d"/g) || []).length, 4);
  assert.doesNotMatch(ncd.zoneEditorSvg({ zones: [{ name: 'A', points: [['x', 1], [0.2, 0.2], [0.3, 0.3]] }], selected: '0" onload="x', drawing: [[0.1, 0.1]], width: 'x', height: 720, boxes: [] }), /onload|NaN/);

  const detail = ncd.detailMarkup(ctx, { windowKey: 'w1', selectedId: 2, detail: Object.assign({}, events[0], { frames: [{ id: 21, seq: 1, width: 1280, height: 720, boxes: [{ x1: 0.1, y1: 0.1, x2: 0.2, y2: 0.5, score: 0.9 }] }, { id: 22, seq: 2, width: 1280, height: 720, boxes: [] }] }), frameIndex: 1, canManage: true });
  assert.match(detail, /src="\/api\/desktop\/integrations\/go2rtc\/detection\/images\/22"/);
  assert.match(detail, /frame_position\{&quot;current&quot;:2,&quot;total&quot;:2\}/);
  assert.match(detail, /data-ncd-action="next-frame"[^>]* disabled/);
  assert.match(detail, /data-ncd-action="delete-event"/);
  assert.doesNotMatch(ncd.detailMarkup(ctx, { windowKey: 'w1', selectedId: 2, detail: Object.assign({}, events[0], { frames: [] }), frameIndex: 0, canManage: false }), /delete-event/, 'viewers cannot delete events');

  const settings = values => ncd.settingsMarkup(ctx, { windowKey: 'w1', dialog: { values: ncd.globalDefaults(values), busy: false, error: '' }, status: { detector: { fallback_reason: 'GPU not accessible: /dev/dri/renderD128: permission denied' } } });
  assert.match(settings({}), /sudo usermod -aG render aurago/);
  assert.doesNotMatch(ncd.settingsMarkup(ctx, { windowKey: 'w1', dialog: { values: ncd.globalDefaults({}), busy: false, error: '' }, status: { detector: { fallback_reason: '' } } }), /usermod/);
  assert.match(settings({ schedule: [{ days: ['mon'], from: '22:00', to: '06:00' }] }), /data-window-day="0:mon"[^>]*aria-pressed="true"/);
  assert.match(ncd.settingsMarkup(ctx, { windowKey: 'w1', dialog: { values: null, busy: false, error: '' }, status: null }), /data-ncd-action="save-settings"[^>]* disabled/, 'without loaded settings nothing can be saved');

  const strip = ncd.stripMarkup(ctx, { canManage: false, status: { enabled: true, arm: { mode: 'on', armed: true }, detector: { state: 'degraded', backend: 'cpu', model_name: 'D-FINE-N', fallback_reason: 'self-test: <x>' }, cameras: [] } });
  assert.doesNotMatch(strip, /data-arm=/, 'viewers see the arm state read-only');
  assert.match(strip, /self-test: &lt;x&gt;/);
  assert.match(ncd.stripMarkup(ctx, { canManage: true, status: { enabled: true, arm: { mode: 'schedule', armed: true }, detector: { state: 'error', error: 'boom' }, cameras: [] } }), /data-arm="schedule"[^>]*aria-pressed="true"[\s\S]*data-ncd-action="retry"/);

  const cameraForm = ncd.cameraSettingsMarkup({ id: 'front"door', detection: { enabled: true, interval_seconds: 3, min_score: 0.6, cooldown_seconds: 60, zones: [{ name: hostile, points: square }], actions: { message: false, channel: 'all', agent: false, agent_instruction: '</textarea><script>', desktop: true } } }, ctx, { windowKey: 'win"1' });
  assert.doesNotMatch(cameraForm, /<script>|<img src=x|front"door/);
  assert.match(cameraForm, /thumbnail\/front%22door\.jpg\?width=1280&amp;height=720&amp;cache=0/);
  assert.match(cameraForm, /data-cam-field="actions.channel" disabled/, 'the channel only applies to messages');
  assert.match(cameraForm, /data-cam-field="enabled" aria-describedby="ncd-restart-hint-win1-frontdoor"[\s\S]*<p class="ncd-hint ncd-restart-hint" id="ncd-restart-hint-win1-frontdoor">desktop\.network_cameras\.detection\.cam_restart_hint<\/p>/, 'the detection switch carries the go2rtc restart hint');
  assert.deepEqual(JSON.parse(JSON.stringify(ncd.launchTarget({ event_id: 7, camera_id: 'front-door' }))), { eventId: 7, camera: 'front-door' });
  assert.deepEqual(JSON.parse(JSON.stringify(ncd.launchTarget({ event_id: 7, camera_id: 'Front Door' }))), { eventId: 7, camera: '' });
  assert.equal(ncd.launchTarget({ event_id: '7"><x' }), null);
  assert.equal(ncd.launchTarget({ event_id: 0 }), null);
  assert.equal(ncd.launchTarget(null), null);
  assert.equal(ncd.nextZoneName(ctx, [{ name: ns + 'zone_default_name{"n":1}' }]), ns + 'zone_default_name{"n":2}');
  assert.deepEqual(Array.from(ncd.normalizedPoint(150, 50, { left: 100, top: 0, width: 200, height: 100 })), [0.25, 0.5]);
  assert.deepEqual(Array.from(ncd.normalizedPoint(-50, 500, { left: 0, top: 0, width: 200, height: 100 })), [0, 1]);
  assert.equal(ncd.isNearPoint([0.5, 0.5], [0.503, 0.497]), true);
  assert.equal(ncd.isNearPoint([0.5, 0.5], [0.52, 0.5]), false);
  // Adaptations (controller notes): C5 zone-name rules, strict int64 ids, edge snap,
  // nonzero fill, flat zones, server time zone, sanitized window keys.
  assert.doesNotMatch(views, /evenodd/, 'zones use the default nonzero fill rule, like the backend');
  const zoneNameKey = name => (ncd.validateCameraSettings(Object.assign({}, valid, { zones: [{ name, points: square }] })) || {}).key || null;
  const cp = code => String.fromCodePoint(code);
  assert.equal(zoneNameKey(cp(0x200B) + 'Hof'), 'invalid_zone_name', 'format characters are rejected');
  assert.equal(zoneNameKey('Hof' + cp(0x202E)), 'invalid_zone_name', 'bidi controls are rejected');
  assert.equal(zoneNameKey('Hof' + cp(7)), 'invalid_zone_name', 'control characters are rejected');
  assert.equal(zoneNameKey('Hof' + String.fromCharCode(0xD800)), 'invalid_zone_name', 'lone surrogates are not valid UTF-8');
  assert.equal(zoneNameKey(cp(0x200D) + ' ' + cp(0x200C)), 'invalid_zone_name', 'a name needs a visible character');
  assert.equal(zoneNameKey(cp(0x1F468) + cp(0x200D) + cp(0x1F469)), null, 'the joiners ZWJ/ZWNJ are allowed');
  assert.equal(zoneNameKey('é'.repeat(48)), null, 'the name limit counts runes');
  assert.equal((ncd.validateCameraSettings(Object.assign({}, valid, { zones: [{ name: 'Cafe' + cp(0x301), points: square }, { name: 'CAFÉ', points: square }] })) || {}).key, 'invalid_zone_name', 'names compare in NFC, case-folded');
  assert.deepEqual(JSON.parse(JSON.stringify(ncd.launchTarget({ event_id: '1800000000001' }))), { eventId: 1800000000001, camera: '' }, 'int64 ids stay exact');
  for (const bad of ['0x10', '1e3', ' 7', '7.0', 1.5, -3, 2 ** 53]) assert.equal(ncd.idOf(bad), null, 'id ' + bad);
  assert.deepEqual(Array.from(ncd.normalizedPoint(198, 1, { left: 0, top: 0, width: 200, height: 100 })), [1, 0], 'points within 0.015 of a frame edge snap to it');
  assert.deepEqual(Array.from(ncd.normalizedPoint(196, 98, { left: 0, top: 0, width: 200, height: 100 })), [0.98, 0.98], 'points farther from the edge stay');
  assert.equal(ncd.isFlatZone([[0, 0], [0.5, 0.5], [1, 1]]), true, 'points on one line make a flat zone');
  assert.equal(ncd.isFlatZone(square), false);
  const at = new Date('2026-10-11T20:00:00Z');
  const localOffset = -at.getTimezoneOffset();
  const offsetText = minutes => (minutes < 0 ? '-' : '+') + String(Math.floor(Math.abs(minutes) / 60)).padStart(2, '0') + ':' + String(Math.abs(minutes) % 60).padStart(2, '0');
  const scheduleArm = offset => ({ mode: 'schedule', armed: true, next_change: '2026-10-12T04:00:00Z', time_zone: 'XST', utc_offset: offsetText(offset) });
  const stripWith = arm => ncd.stripMarkup(ctx, { canManage: false, now: at, status: { enabled: true, arm, detector: { state: 'ready' }, cameras: [] } });
  assert.match(stripWith(scheduleArm(localOffset + 60)), /arm_server_zone\{&quot;zone&quot;:&quot;XST, UTC[+-]\d{2}:\d{2}&quot;\}/, 'the arm status names the server zone when the browser offset differs');
  assert.doesNotMatch(stripWith(scheduleArm(localOffset)), /arm_server_zone/, 'no zone label when browser and server agree');
  assert.doesNotMatch(stripWith(Object.assign(scheduleArm(localOffset + 60), { time_zone: '<b>' })), /<b>|&lt;b&gt;/, 'an unexpected zone name is dropped');
  assert.match(ncd.settingsMarkup(ctx, { windowKey: 'w1', dialog: { values: ncd.globalDefaults({}), busy: false, error: '' }, status: { arm: scheduleArm(localOffset) } }), /schedule_server_zone\{&quot;zone&quot;:&quot;XST, UTC[+-]\d{2}:\d{2}&quot;\}/, 'the schedule editor names the server zone');
  assert.doesNotMatch(ncd.detailMarkup(ctx, { windowKey: 'w1"><x', selectedId: null }), /"><x/, 'window keys are sanitized');
  assert.doesNotMatch(ncd.settingsMarkup(ctx, { windowKey: 'w1"><x', dialog: { values: ncd.globalDefaults({}), busy: false, error: '' }, status: null }), /"><x/);

  // Batch 4A review add-ons (fixed in batch 4B).
  const sameInstant = '2026-10-11T10:00:00Z';
  const tieEvents = [{ id: 5, camera_id: 'a', started_at: sameInstant }, { id: 6, camera_id: 'a', started_at: sameInstant }];
  const tieArm = [{ id: 7, at: sameInstant, mode: 'on', armed: true, actor: 'user' }, { id: 8, at: sameInstant, mode: 'off', armed: false, actor: 'user' }];
  const tieOrder = (list, arm) => Array.from(ncd.timelineEntries(list, arm, { camera: '', day: '' }, false), entry => entry.kind + entry.item.id).join(',');
  assert.equal(tieOrder(tieEvents, tieArm), 'event6,event5,arm8,arm7', 'rows of the same instant sort by id (add-on 2)');
  assert.equal(tieOrder(tieEvents.slice().reverse(), tieArm.slice().reverse()), 'event6,event5,arm8,arm7', 'the order does not depend on the input order');
  assert.equal(ncd.validateCameraSettings(Object.assign({}, valid, { zones: [{ name: 'Hof', points: square }, { name: 'Hof ', points: square }] })), null, 'stored names that differ only in whitespace do not block a save (add-on 3)');
  assert.doesNotMatch(ncd.zoneListMarkup(ctx, [{ name: 'Hof', points: square }], -1), /maxlength/, 'no UTF-16 maxlength on zone names (add-on 4)');
  assert.match(ncd.zoneListMarkup(ctx, [{ name: '😀'.repeat(49), points: square }], -1), /aria-invalid="true"/, 'a name over 48 runes is marked invalid');
  assert.match(ncd.zoneListMarkup(ctx, [{ name: '😀'.repeat(48), points: square }], -1), /aria-invalid="false"/, '48 emoji are 48 runes, not 96 units');
  const perWindow = ['w1', 'w2'].map(windowKey => ncd.cameraSettingsMarkup({ id: 'front', detection: {} }, ctx, { windowKey }));
  assert.match(perWindow[0], /id="ncd-zone-help-w1-front"[\s\S]*/, 'zone help ids carry the window key (add-on 5)');
  assert.match(perWindow[1], /id="ncd-restart-hint-w2-front"/);
  assert.doesNotMatch(perWindow[1], /-w1-/);
  assert.equal(ncd.serverZone({ time_zone: 'UTC', utc_offset: '+00:00' }).label, 'UTC', 'a UTC server reads UTC (add-on 10)');
  assert.equal(ncd.serverZone({ time_zone: 'CET', utc_offset: '+01:00' }).label, 'CET, UTC+01:00');
  assert.equal(ncd.isFlatZone([[0.5, 0.5], [0.51, 0.5], [0.5, 0.51]]), true, 'a 1 % x 1 % triangle is too small (add-on 11)');
  assert.match(JSON.parse(read('ui/lang/desktop/en.json'))['desktop.network_cameras.detection.zone_flat'], /too small or flat/, 'the warning names tiny zones too');
  for (const [field, key] of [['detection.interval_seconds', 'invalid_interval'], ['detection.min_score', 'invalid_min_score'], ['detection.cooldown_seconds', 'invalid_cooldown'], ['detection.zones', 'zone_limit'], ['detection.zones[2].name', 'invalid_zone_name'], ['detection.zones[0].points[3]', 'invalid_zone_points'], ['detection.actions.agent_instruction', 'invalid_instruction'], ['detection.actions.channel', ''], [undefined, '']]) {
    assert.equal(ncd.fieldErrorKey(field), key, `400 field ${field} maps to a localized text (add-on 8)`);
  }
}

function testNetworkCamerasDetectionZones() {
  const zones = read('ui/js/desktop/apps/network-cameras-detection-zones.js');
  assert.match(zones, /window\.NetworkCamerasDetectionZones = Object\.freeze\(\{ bindCameraSettings \}\)/);
  assert.match(zones, /\} = window\.NetworkCamerasDetectionViews;/, 'zones reuse the shared views helpers');
  assert.match(zones, /stage\.setPointerCapture\(event\.pointerId\)/, 'dragging uses pointer capture for mouse and touch');
  assert.match(zones, /if \(background && JPEG_DATA_URL\.test\(image\)\) background\.src = image;/, 'only JPEG data URLs from the test endpoint become the editor background');
  assert.match(zones, /event\.key === 'Enter' && ed\.drawing[\s\S]*event\.key === 'Escape' && ed\.drawing[\s\S]*event\.key === 'Backspace'/, 'Enter closes, Escape cancels, Backspace removes the last point');
  assert.doesNotMatch(zones, /\b(?:alert|confirm|prompt)\s*\(/);
  assert.doesNotMatch(zones, /eval\(|new Function|document\.write|outerHTML|insertAdjacentHTML|localStorage/);
  for (const line of zones.split('\n').filter(entry => entry.includes('.innerHTML ='))) {
    assert.match(line.trim(), /^(?:svg\.innerHTML = zoneEditorSvg\(|if \(list\) list\.innerHTML = zoneListMarkup\()/, `unexpected innerHTML assignment: ${line.trim()}`);
  }
  // Adaptations (controller notes): edge snap through the shared helper, flat-zone warning,
  // localized test errors.
  assert.match(zones, /const pointFromEvent = event => normalizedPoint\(event\.clientX, event\.clientY, svg\.getBoundingClientRect\(\)\);/, 'every editor point passes the 0.015 edge snap');
  assert.match(zones, /if \(isFlatZone\(zone\.points\)\) setStatus\(T\(ctx, 'zone_flat', \{ name: zone\.name \}\), true\);/, 'a zone on one line gets a warning');
  assert.match(zones, /if \(code === 'detection_disabled'\) return T\(ctx, 'test_disabled'\);/, 'test mode explains a disabled detector');
  // Batch 4A review add-ons (fixed in batch 4B).
  assert.match(zones, /if \(code === 'detection_unavailable' \|\| \(error && error\.status === 503\)\) return T\(ctx, 'test_unavailable'\);/, 'a 503 test is localized (add-on 8)');
  assert.match(zones, /if \(code === 'stream_not_found'\) return T\(ctx, 'test_stream_not_found'\);/, 'a 404 test is localized');
  assert.match(zones, /const key = fieldErrorKey\(body\.field\);\s*return key \? T\(ctx, key\) : T\(ctx, 'test_failed'\);/, '400 field errors are localized');
  assert.match(zones, /if \(!svg \|\| event\.isPrimary === false \|\| \(event\.pointerType === 'mouse'/, 'only the primary pointer edits (add-on 6)');
  assert.match(zones, /if \(ed\.drag\) finishDrag\(\);/, 'a new primary press ends a drag whose pointerup got lost (4B review 3h)');
  assert.match(zones, /listen\(stage, 'pointercancel', finishDrag\);/, 'pointercancel always ends the drag');
  assert.match(zones, /moved: false, pointerId: event\.pointerId \}/);
  assert.match(zones, /listen\(stage, 'pointermove', event => \{\s*if \(!ed\.drag \|\| event\.pointerId !== ed\.drag\.pointerId\) return;/, 'a drag moves only with its own pointer');
  assert.match(zones, /const endDrag = event => \{\s*if \(ed\.drag && event\.pointerId === ed\.drag\.pointerId\) finishDrag\(\);/, 'a drag ends only with its own pointer');
  assert.match(zones, /const clearTestBoxes = \(\) => \{\s*ed\.revision \+= 1;\s*if \(!ed\.boxes\.length\) return;\s*ed\.boxes = \[\];\s*redraw\(\);/, 'stale test boxes are cleared (add-on 7)');
  assert.ok((zones.match(/clearTestBoxes\(\);/g) || []).length >= 4, 'adding, deleting and moving zones and changing the score clear the test boxes');
  assert.match(zones, /ed\.boxes = revision === ed\.revision && Array\.isArray/, 'a test that ran on older zones draws no boxes');
  assert.match(zones, /zone\.name = event\.target\.value\.trim\(\);/, 'only edited names are trimmed (add-on 3)');
  assert.match(zones, /remove\.setAttribute\('aria-label', T\(ctx, 'zone_delete'\) \+ ': ' \+ zone\.name\)/, 'the delete button follows a rename (add-on 9)');
}

function testNetworkCamerasDetectionRuntime() {
  const runtime = read('ui/js/desktop/apps/network-cameras-detection.js');
  assert.match(runtime, /window\.NetworkCamerasDetection = \{ mount, unmount, cameraSettingsMarkup, bindCameraSettings, validateCameraSettings \}/);
  assert.match(runtime, /request\(inst, 'state\?since=0'\)/);
  assert.match(runtime, /'state\?since=' \+ encodeURIComponent\(String\(inst\.cursor\)\)/);
  assert.match(runtime, /inst\.ctx\.confirmDialog\(/, 'event deletion asks through the desktop dialog');
  assert.match(runtime, /role="status" aria-live="polite" data-ncd-live/, 'status changes are announced');
  assert.match(runtime, /function unmount\(windowId, options\)[\s\S]*stopActivity\(inst\)/, 'unmount stops polling and requests');
  assert.doesNotMatch(runtime, /\b(?:alert|confirm|prompt)\s*\(/);
  assert.doesNotMatch(runtime, /eval\(|new Function|document\.write|outerHTML|insertAdjacentHTML|localStorage/);
  assert.match(runtime, /const launch = launchTarget\(opts\.launch\);[\s\S]*inst\.selectedId = launch\.eventId;/, 'a launch context selects its event');
  assert.match(runtime, /if \(inst\.selectedId && !inst\.detail && !inst\.detailError\) loadDetail\(inst, inst\.selectedId, false\);/, 'the launched event is fetched even when it is not on the loaded page');
  assert.match(runtime, /error\.status === 404 \|\| \(error\.body && error\.body\.code === 'event_not_found'\)[\s\S]*inst\.events = inst\.events\.filter[\s\S]*notify\(inst, T\(inst\.ctx, 'event_gone'\)\)/, 'a 404 drops the deleted event and says so');
  assert.doesNotMatch(runtime, /ctx\.notify\(\s*(?!\{)/, 'ctx.notify takes {title, message, type}');
  for (const line of runtime.split('\n').filter(entry => entry.includes('.innerHTML ='))) {
    assert.match(line.trim(), /^(?:region\.innerHTML = html;|inst\.host\.innerHTML = '<div class="ncd-root"[^+]*';)/, `unexpected innerHTML assignment: ${line.trim()}`);
  }

  // Batch 4B review fixes.
  const ncd = loadNetworkCamerasDetectionViews();
  const ctx = { t: (key, params) => key + (params && Object.keys(params).length ? JSON.stringify(params) : ''), esc: value => String(value), iconMarkup: () => '<i></i>' };
  // 1: busy controls stay focusable; a reloading list keeps the workspace.
  const busyStrip = ncd.stripMarkup(ctx, { canManage: true, armBusy: true, busy: true, status: { enabled: true, arm: { mode: 'on', armed: true }, detector: { state: 'error', error: 'x' }, cameras: [] } });
  assert.match(busyStrip, /data-arm="on"[^>]*aria-disabled="true"/, 'busy arm buttons keep the focus');
  assert.match(busyStrip, /data-ncd-action="retry"[^>]*aria-disabled="true"/);
  assert.doesNotMatch(busyStrip, / disabled[ >]/, 'no disabled attribute on busy strip controls');
  assert.match(runtime, /target\.disabled \|\| target\.getAttribute\('aria-disabled'\) === 'true'\) return;/, 'clicks on busy controls are ignored');
  assert.match(runtime, /const restoring = !focusKey && !!lost && \(!active \|\| active === document\.body\);/, 'a vanished control gets the focus back when it reappears');
  const status = { enabled: true, detector: { state: 'ready' }, cameras: [{ id: 'a' }] };
  assert.equal(ncd.mainKind({ status, loaded: false, events: [], filter: { camera: 'a', day: '' } }), 'workspace', 'a filtered list reloads inside the workspace');
  assert.equal(ncd.mainKind({ status, loaded: false, events: [], filter: { camera: '', day: '' }, listShown: true }), 'workspace', 'a list shown before reloads inside the workspace');
  assert.equal(ncd.mainKind({ status, loaded: false, events: [], filter: { camera: '', day: '' } }), 'loading', 'the very first load shows the spinner');
  assert.match(ncd.timelineMarkup(ctx, { events: [], armLog: [], filter: { camera: 'a', day: '' }, streams: [], status, loaded: false, hasMore: false }), /class="ncd-empty-list" role="status"/, 'the loading state sits in the list');
  // 3a–3c: change feed.
  assert.match(runtime, /const fresh = relevant\.filter\(event => !known\.has\(idOf\(event && event\.id\)\) && !inst\.announced\.has\(idOf\(event && event\.id\)\)\);/, 'only matching events are announced, once');
  assert.match(runtime, /const snapshotFeed = inst\.cursor === 0;[\s\S]*applyChanges\(inst, changes, false, snapshotFeed\);[\s\S]*if \(snapshotFeed && inst\.cursor > 0\) loadEvents\(inst, true\);/, 'since=0 after cursor 0 is a snapshot');
  assert.match(runtime, /if \(cursor != null && \(inst\.cursor === null \|\| cursor > inst\.cursor\)\) inst\.cursor = cursor;/, 'the cursor never moves back');
  // 3d, 3g: fresh settings, focus back to the opener, Tab stays in the dialog.
  assert.match(runtime, /async function freshSettings\(inst\) \{\s*const state = await request\(inst, '\/api\/desktop\/integrations\/go2rtc\/app\/state'\);/, 'fresh settings come from app/state');
  assert.match(sourceBetween(runtime, 'async function refreshDialogSettings(inst, dialog)', 'function closeSettings'), /const fresh = await freshSettings\(inst\);[\s\S]*if \(fresh && !dialog\.dirty\) dialog\.values = globalDefaults\(fresh\);/, 'the dialog loads fresh settings');
  // Final review: Activate refetches before its PUT; a save outlives a closed dialog.
  assert.match(sourceBetween(runtime, 'async function activate(inst)', 'function openSettings'), /const settings = await freshSettings\(inst\);[\s\S]*globalDefaults\(settings\)[\s\S]*method: 'PUT'/, 'Activate never PUTs a stale copy');
  assert.match(sourceBetween(runtime, 'async function saveSettings(inst)', 'function openCameraSettings'), /if \(inst\.dialog === dialog\) \{\s*inst\.dialog = null;\s*renderDialog\(inst\);\s*\}\s*notify\([\s\S]*settingsSaved\(inst, result\);/, 'a save finishes its follow-up after the dialog was closed');
  assert.match(runtime, /busy: true, error: '', dirty: false \};/, 'Save waits for the fresh settings');
  assert.match(runtime, /inst\.root\.querySelector\('\[data-focus-key="' \+ cssEscape\(inst\.dialogOpener \|\| 'settings'\) \+ '"\]'\)/, 'closing returns the focus to the opener');
  assert.match(runtime, /if \(event\.key === 'Tab' && inst\.dialog && target\.closest\('\[data-ncd-dialog\]'\)\) \{\s*trapDialogFocus\(inst, event\);/, 'Tab stays inside the dialog');
  // 3e: deleting an event deleted elsewhere.
  assert.match(sourceBetween(runtime, 'async function deleteEvent(inst)', 'async function retryDetector'), /error\.status === 404[\s\S]*notify\(inst, T\(inst\.ctx, 'event_gone'\)\)/, 'a 404 on delete drops the event with event_gone');
  // 3i: at most 50 schedule windows.
  const windows = count => ncd.validateGlobalSettings(Object.assign(ncd.globalDefaults({}), { schedule: Array.from({ length: count }, () => ({ days: ['mon'], from: '22:00', to: '06:00' })) }));
  assert.equal(windows(50), null);
  assert.equal(windows(51).key, 'schedule_limit', 'the schedule is capped like on the server');
  assert.match(runtime, /if \(values\.schedule\.length >= MAX_WINDOWS\) \{\s*inst\.dialog\.error = T\(inst\.ctx, 'schedule_limit'\);/);
  // 3j: German wording.
  const de = JSON.parse(read('ui/lang/desktop/de.json'));
  assert.match(de['desktop.network_cameras.detection.cam_restart_hint'], /Ausschalten der Erkennung/);
  assert.doesNotMatch(de['desktop.network_cameras.detection.test_result'], /\{\{counted\}\} zählen/, 'the count reads right for 1 too');
  // The CPU runtime size depends on the platform (about 8 MB on Linux, 76 MB on Windows).
  const en = JSON.parse(read('ui/lang/desktop/en.json'));
  for (const key of ['off_download', 'runtime_sizes']) assert.match(en['desktop.network_cameras.detection.' + key], /10–80 MB for the CPU, depending on the platform/, key);
  assert.doesNotMatch(read('ui/js/desktop/apps/network-cameras-detection-views.js'), /RUNTIME_MB/, 'no single runtime size');
}

function go2rtcSourceFormContext() {
  const context = { window: {}, TextEncoder, btoa };
  vm.createContext(context);
  vm.runInContext(read('ui/js/go2rtc-source-form.js'), context);
  return context.window.AuraGoSourceForm;
}

function testGo2RTCSourceFormBuildsURLs() {
  const form = go2rtcSourceFormContext();
  const host = { name: 'host', kind: 'host', required: true, placement: 'host' };
  const types = [
    { id: 'rtsp', label: 'RTSP', schemes: ['rtsp', 'rtsps', 'rtspx'], mode: 'form', fields: [
      { name: 'scheme', kind: 'select', required: true, default: 'rtsp', options: ['rtsp', 'rtsps', 'rtspx'], placement: 'scheme' }, host,
      { name: 'port', kind: 'port', placement: 'port' }, { name: 'username', kind: 'text', placement: 'user' },
      { name: 'password', kind: 'secret', placement: 'password' }, { name: 'path', kind: 'text', placement: 'path' }] },
    { id: 'tapo', label: 'Tapo', schemes: ['tapo'], mode: 'form', password_only_userinfo: true, fields: [host,
      { name: 'password', kind: 'secret', required: true, placement: 'password' }, { name: 'username', kind: 'text', placement: 'user' },
      { name: 'subtype', kind: 'select', options: ['', '0', '1'], placement: 'query:subtype' }] },
    { id: 'kasa', label: 'Kasa', schemes: ['kasa'], mode: 'form', fields: [host, { name: 'port', kind: 'port', default: '19443', placement: 'port' },
      { name: 'username', kind: 'text', required: true, placement: 'user' }, { name: 'password', kind: 'secret', required: true, placement: 'password', encode: 'base64' },
      { name: 'path', kind: 'text', default: '/https/stream/mixed', required: true, placement: 'path' }] },
    { id: 'ring', label: 'Ring', schemes: ['ring'], mode: 'form', fields: [
      { name: 'device_id', kind: 'text', required: true, placement: 'query:device_id' }, { name: 'refresh_token', kind: 'secret', required: true, placement: 'query:refresh_token' }] },
    { id: 'homekit', label: 'HomeKit', schemes: ['homekit'], mode: 'url', template: 'homekit://…' },
    { id: 'tuya', label: 'Tuya', schemes: ['tuya'], mode: 'dialog' },
  ];
  const build = (type, values) => JSON.parse(JSON.stringify(form.buildURL(types, { type, values, error: '' })));

  assert.deepEqual(build('rtsp', { host: '192.168.1.20', port: '554', username: 'ad min', password: 'p@ss:w/rd#1', path: 'stream1' }),
    { url: 'rtsp://ad%20min:p%40ss%3Aw%2Frd%231@192.168.1.20:554/stream1' });
  assert.deepEqual(build('rtsp', { scheme: 'rtsps', host: 'fe80::1' }), { url: 'rtsps://[fe80::1]' });
  assert.deepEqual(build('rtsp', { host: 'cam.local:554' }), { error: 'invalid_host', field: 'host' }, 'a port typed into the host field is rejected');
  assert.deepEqual(build('rtsp', { host: 'cam.local', port: '70000' }), { error: 'invalid_port', field: 'port' });
  assert.deepEqual(build('rtsp', { host: 'cam.local', password: 'x' }), { error: 'required', field: 'username' }, 'a password needs a user unless the type allows password-only');
  assert.deepEqual(build('rtsp', { host: 'cam.local', path: '/a#raw=-i' }), { error: 'invalid_path', field: 'path' });
  assert.deepEqual(build('tapo', { host: '192.168.1.123', password: 'cloud pw', subtype: '1' }), { url: 'tapo://cloud%20pw@192.168.1.123?subtype=1' });
  assert.deepEqual(build('tapo', { host: '192.168.1.123', password: 'HASH', username: 'admin' }), { url: 'tapo://admin:HASH@192.168.1.123' });
  assert.deepEqual(build('kasa', { host: '192.168.1.123', username: 'alex@gmail.com', password: 'secret1' }),
    { url: 'kasa://alex%40gmail.com:c2VjcmV0MQ%3D%3D@192.168.1.123:19443/https/stream/mixed' });
  assert.deepEqual(build('ring', { device_id: '12', refresh_token: 'a&b' }), { url: 'ring:?device_id=12&refresh_token=a%26b' });
  assert.deepEqual(build('ring', { device_id: '12' }), { error: 'required', field: 'refresh_token' });
  assert.deepEqual(build('homekit', { url: '  homekit://x?y=1 ' }), { url: 'homekit://x?y=1' });
  assert.deepEqual(build('homekit', {}), { error: 'required', field: 'url' });
  assert.deepEqual(build('tuya', {}), { error: 'choose_type' });
  assert.deepEqual(build('', {}), { error: 'choose_type' });

  const t = key => key;
  const html = form.markup(types, { type: 'rtsp', values: { password: 'should-not-render' }, error: '' }, { t, emptyLabel: 'keep' });
  assert.doesNotMatch(html, /should-not-render/, 'secrets are never written back into markup');
  assert.doesNotMatch(html, /value="tuya"/, 'Tuya is not offered by the guided form');
  assert.match(html, /<option value="">keep<\/option>/);
  assert.match(html, /data-source-field="host"/);
  assert.match(html, /type="password"[^>]*data-source-field="password"|data-source-field="password"[^>]*type="password"/);
  const kept = { type: 'rtsp', values: { password: 'kept-secret' }, error: '' };
  form.markup(types, kept, { t });
  assert.equal(kept.values.password, 'kept-secret', 'markup does not delete typed values');
  const urlState = { type: 'homekit', values: { url: 'homekit://secret' }, error: '' };
  assert.doesNotMatch(form.markup(types, urlState, { t }), /homekit:\/\/secret/);
  assert.equal(urlState.values.url, 'homekit://secret');
  assert.doesNotMatch(form.markup([{ id: 'x', label: 'X', schemes: ['x'], mode: 'url', docs_url: 'javascript:alert(1)' }], { type: 'x', values: {}, error: '' }, { t }), /javascript:/, 'only https docs links render');
  // bind() restores typed values through the DOM property
  const listeners = {};
  const secretInput = { dataset: { sourceField: 'password' }, value: '', addEventListener: (name, fn) => { listeners[name] = fn; } };
  const root = { querySelector: () => null, querySelectorAll: () => [secretInput] };
  const restored = { type: 'rtsp', values: { password: 'kept-secret' }, error: '' };
  form.bind(root, restored, () => {});
  assert.equal(secretInput.value, 'kept-secret', 'bind restores the secret into the input');
  secretInput.value = 'changed';
  listeners.input();
  assert.equal(restored.values.password, 'changed');
  const escaped = form.markup([{ id: 'x', label: '<b>', schemes: ['x'], mode: 'url', template: '"><script>' }], { type: 'x', values: {}, error: '' }, { t });
  assert.doesNotMatch(escaped, /<b>|"><script>/, 'catalog strings are escaped');
}

function testNetworkCamerasDetectionAppContracts() {
  const app = read('ui/js/desktop/apps/network-cameras.js');
  const loader = read('ui/js/desktop/core/module-loader.js');

  const cameraLoader = sourceBetween(loader, "'network-cameras': {", "'meshcore': {");
  const cameraScripts = [...cameraLoader.matchAll(/'([^']+\.js)'/g)].map(match => match[1]);
  const expectedScripts = ['/js/go2rtc-tuya.js', '/js/go2rtc-source-form.js', '/js/desktop/apps/network-cameras-detection-views.js', '/js/desktop/apps/network-cameras-detection-zones.js', '/js/desktop/apps/network-cameras-detection.js', '/js/desktop/apps/network-cameras-media.js', '/js/desktop/apps/network-cameras.js'];
  let previousScript = -1;
  for (const script of expectedScripts) { const index = cameraScripts.indexOf(script); assert.ok(index > previousScript, 'camera dependencies must load before the app: ' + script); previousScript = index; }
  assert.ok(cameraLoader.includes('/css/go2rtc-tuya.css'), 'Tuya dialog styles must load with the camera app');
  assert.ok(cameraLoader.includes('/css/go2rtc-source-form.css'), 'source form styles must load with the camera app');
  const cams = read('ui/js/desktop/apps/network-cameras.js');
  assert.match(cams, /setupMethod\(ctx, 'type', /, 'setup offers the camera type method');
  assert.match(cams, /\/api\/desktop\/integrations\/go2rtc\/source-types/);
  assert.match(sourceBetween(cams, 'async function advanceSetup(state)', 'function slugify'), /modal\.method === 'type'[\s\S]*AuraGoSourceForm\.buildURL/);
  assert.match(sourceBetween(cams, 'async function createStream(state)', 'async function saveManagedStream'), /modal\.method === 'url' \|\| modal\.method === 'type'/);
  assert.match(sourceBetween(cams, 'async function saveManagedStream(state)', 'async function deleteManagedStream'), /AuraGoSourceForm\.buildURL[\s\S]*confirmDialog/, 'the replacement source is built before the confirmation');
  assert.match(cams, /stream\.source_type/, 'cards show the source type');

  const modeSource = sourceBetween(app, 'function coerceMode(value)', 'function readPreferences');
  const modeContext = {};
  vm.createContext(modeContext);
  vm.runInContext(`${modeSource}; globalThis.coerceModeForTest = coerceMode; globalThis.launchContextForTest = launchContext;`, modeContext);
  assert.equal(modeContext.coerceModeForTest('detections'), 'detections');
  assert.equal(modeContext.coerceModeForTest('live'), 'live');
  assert.equal(modeContext.coerceModeForTest('snapshots'), 'snapshots');
  assert.equal(modeContext.coerceModeForTest('admin'), 'snapshots');
  assert.equal(modeContext.coerceModeForTest(undefined), 'snapshots');
  const launch = value => JSON.parse(JSON.stringify(modeContext.launchContextForTest(value)));
  assert.deepEqual(launch({ event_id: 7, camera_id: 'front-door' }), { event_id: 7, camera_id: 'front-door' });
  assert.deepEqual(launch({ event_id: 7, camera_id: '../x' }), { event_id: 7 }, 'an invalid camera id is dropped, the event stays');
  assert.equal(modeContext.launchContextForTest({ event_id: '7' }), null, 'event ids from the notification center are numbers');
  assert.equal(modeContext.launchContextForTest({ event_id: 2 ** 60 }), null);
  assert.equal(modeContext.launchContextForTest({ event_id: -1 }), null);
  assert.equal(modeContext.launchContextForTest(undefined), null);
  assert.match(app, /mode: coerceMode\(value\.mode\)/, 'the stored preference must accept the detection mode');
  assert.match(app, /state\.mode = coerceMode\(button\.dataset\.mode\)/, 'the segmented control must accept the detection mode');
  assert.match(app, /mode: launchContext\(ctx\) \? \(launchContext\(ctx\).event_id \? 'detections' : 'snapshots'\) : preferences\.mode/, 'event launches open detection; camera launches open snapshots');
  assert.match(app, /data-mode="detections"/);
  assert.match(app, /if \(state\.mode === 'detections' && runtime && runtime\.enabled && allStreams\(state\)\.length > 0\) return '<div class="nc-detection-host" data-role="detection"><\/div>';\s*if \(!runtime \|\| !runtime\.enabled \|\| allStreams\(state\)\.length === 0/, 'camera management and detection remain available during a sidecar outage');
  assert.match(sourceBetween(app, 'async function saveManagedStream(state)', 'async function deleteManagedStream'), /views\.fieldErrorKey\(field\)[\s\S]*modal\.error = key \? text\(state\.ctx, 'detection\.' \+ key\) : error\.message;\s*if \(field\.startsWith\('detection\.'\) && detectionTabAvailable\(state\)\) modal\.tab = 'detection';/, 'a PATCH 400 on the detection block is localized and opens its tab (4B review 3f)');
  assert.match(app, /module\.unmount\(state\.windowId, \{ keepState: true \}\)/, 'hidden windows and other modes must stop detection polling');
  assert.match(sourceBetween(app, 'function syncDetection(state)', 'function bindMainEvents'), /const launch = state\.pendingLaunch;\s*state\.pendingLaunch = null;/, 'the launch context is consumed by exactly one mount');
  assert.match(sourceBetween(app, 'function stopActivity(state)', 'function installVisibilityLifecycle'), /detection\.unmount\(state\.windowId, \{ keepState: true \}\)/);
  assert.match(sourceBetween(app, 'function dispose(windowId)', 'function render(host'), /detection\.unmount\(windowId\)/);
  assert.match(sourceBetween(app, 'function open(windowId, context)', 'function render(host'), /state\.pendingLaunch = launch;[\s\S]*state\.mode = launch.event_id \? 'detections' : 'snapshots';[\s\S]*draw\(state\)/, 'an open window takes a new event or camera launch context');
  assert.match(app, /window\.NetworkCamerasApp = \{ render, dispose, open \}/);
  const hook = "window.NetworkCamerasApp?.open?.(existing.id, context);";
  assert.ok(read('ui/js/desktop/core/window-shell-runtime.js').includes(hook), 'openApp must hand a launch context to an open Network Cameras window');
  assert.ok(read('ui/js/desktop/bundles/main.bundle.js').includes(hook), 'rebuild the main bundle (npm run build:ui)');
  assert.match(app, /modal\.detectionDirty && modal\.detection \? \{ detection: modal\.detection \} : \{\}/, 'camera detection settings are saved through PATCH streams/<id>');
  assert.match(sourceBetween(app, 'async function saveManagedStream(state)', 'async function deleteManagedStream'), /detection\.validateCameraSettings\(modal\.detection\)[\s\S]*confirmDialog/, 'invalid zones are reported before the save confirmation');
  for (const file of ['ui/js/desktop/apps/network-cameras.js', 'ui/js/desktop/apps/network-cameras-detection-views.js', 'ui/js/desktop/apps/network-cameras-detection-zones.js', 'ui/js/desktop/apps/network-cameras-detection.js']) {
    assert.doesNotMatch(read(file), /ctx\.notify\(\s*(?!\{)/, `${file}: ctx.notify is showDesktopNotification and needs {title, message, type}, not a string`);
  }
  // 4A review add-on 1: Save never drops a zone that is still being drawn.
  const zonesSource = read('ui/js/desktop/apps/network-cameras-detection-zones.js');
  assert.match(zonesSource, /const commitDrawing = \(\) => \{\s*if \(ed\.disposed \|\| !ed\.drawing\) return true;\s*if \(ed\.drawing\.length >= MIN_POINTS\) \{\s*closeZone\(\);\s*return true;\s*\}\s*setStatus\(T\(ctx, 'zone_unfinished'\), true\);\s*return false;/, 'an unfinished zone is closed, or the save is blocked with a hint');
  assert.match(zonesSource, /value: \(\) => cameraPayload\(ed\.draft\),\s*commitDrawing,/, 'the camera tab binding exposes commitDrawing');
  assert.match(sourceBetween(app, 'async function saveManagedStream(state)', 'async function deleteManagedStream'), /state\.detectionSettings\.commitDrawing\(\)\) \{\s*selectManageTab\(state, 'detection'\);[\s\S]*return;\s*\}[\s\S]*validateCameraSettings\(modal\.detection\)[\s\S]*method: 'PATCH'/, 'the drawing is committed before validation and the PATCH');
}

async function testManusCatalogFailuresStayIsolatedAndActionsRequireReadyStatus() {
  const source = read('ui/cfg/manus.js');
  const catalogSource = sourceBetween(source, 'async function manusLoadCatalogs(showErrors)', 'async function manusLoadProjectSkills(projectIDs, showErrors)');
  const loadButton = { disabled: false };
  let renderCount = 0;
  let projectLoadCount = 0;
  const catalogState = {
    projects: [],
    connectors: [],
    skills: [],
    globalSkills: [],
    projectSkills: {},
    projectSkillErrors: {},
    errors: {},
    loading: false,
    actionsEnabled: true
  };
  const catalogResponses = {
    '/api/manus/projects': { ok: true, status: 200, payload: { items: [{ id: 'project-1' }] } },
    '/api/manus/connectors': { ok: true, status: 200, payload: { items: [{ id: 'connector-1' }] } },
    '/api/manus/skills': { ok: false, status: 502, payload: { message: 'timestamp mismatch' } }
  };
  const catalogContext = {
    Promise,
    Array,
    Object,
    Error,
    manusCatalogState: catalogState,
    document: { getElementById: id => id === 'manus-load-catalogs-btn' ? loadButton : null },
    fetch: async url => {
      const response = catalogResponses[url];
      return { ok: response.ok, status: response.status, json: async () => response.payload };
    },
    t: key => key,
    manusRefreshSkillCatalog() {},
    manusConfig: () => ({ allowed_project_ids: [] }),
    async manusLoadProjectSkills() { projectLoadCount += 1; },
    manusRenderCatalogs() { renderCount += 1; },
    showToast() {}
  };
  vm.createContext(catalogContext);
  vm.runInContext(`${catalogSource}; globalThis.loadCatalogsForTest = manusLoadCatalogs;`, catalogContext);
  await catalogContext.loadCatalogsForTest(false);

  assert.deepEqual(Array.from(catalogState.projects, item => item.id), ['project-1']);
  assert.deepEqual(Array.from(catalogState.connectors, item => item.id), ['connector-1']);
  assert.equal(catalogState.errors.skills, 'timestamp mismatch (HTTP 502)');
  assert.equal(projectLoadCount, 1);
  assert.equal(renderCount, 1);
  assert.equal(loadButton.disabled, false);

  const statusSource = sourceBetween(source, 'async function manusRefreshStatus()', 'async function manusTestConnection()');
  const banner = configTestElement();
  let ready = false;
  let actionsEnabled = null;
  const statusContext = {
    document: { getElementById: id => id === 'manus-status-banner' ? banner : null, createElement: configTestElement, querySelector: () => null },
    fetch: async () => ({
      ok: true, status: 200,
      text: async () => JSON.stringify(ready ? { status: 'ready', enabled: true, configured: true } : { status: 'missing_key', enabled: true, configured: false }),
      json: async () => ready
        ? { status: 'ready', enabled: true, configured: true }
        : { status: 'missing_key', enabled: true, configured: false }
    }),
    t: key => key,
    manusConfig: () => ({}),
    manusCatalogState: { lastProbeStatus: null },
    manusSetActionAvailability(value) { actionsEnabled = value; }
  };
  vm.createContext(statusContext);
  loadConfigRuntime(statusContext);
  vm.runInContext(`${statusSource}; globalThis.refreshStatusForTest = manusRefreshStatus;`, statusContext);
  await statusContext.refreshStatusForTest();
  assert.equal(actionsEnabled, false, 'enabled without a configured key must keep remote actions locked');
  ready = true;
  await statusContext.refreshStatusForTest();
  assert.equal(actionsEnabled, true, 'ready status must unlock remote actions');
}

function createSpeechLabRecorderHarness(options = {}) {
  const source = read('ui/js/chat/modules/speech-lab-recorder.js');
  const status = options.status || { enabled: true, chat_input_enabled: true, asr_ok: true };
  const counters = {
    contexts: 0,
    resumes: 0,
    closes: 0,
    getUserMedia: 0,
    trackStops: 0,
    statusRequests: 0,
    uploads: 0
  };
  const uploadedForms = [];
  let lastNode = null;

  class FakeAudioContext {
    constructor() {
      counters.contexts += 1;
      if (options.failContext) throw new Error('AudioContext unavailable');
      this.state = 'suspended';
      this.sampleRate = 48000;
      this.destination = {};
      this.audioWorklet = {
        addModule: async () => {
          if (options.failAddModule) throw new Error('worklet load failed');
          if (options.suspendAfterModule !== false) this.state = 'suspended';
        }
      };
    }

    async resume() {
      counters.resumes += 1;
      this.state = 'running';
    }

    async close() {
      counters.closes += 1;
      this.state = 'closed';
    }

    createMediaStreamSource() {
      return { connect() {}, disconnect() {} };
    }

    createGain() {
      return { gain: { value: 1 }, connect() {}, disconnect() {} };
    }
  }

  class FakeAudioWorkletNode {
    constructor() {
      this.port = { onmessage: null };
      lastNode = this;
    }

    connect() {}
    disconnect() {}
  }

  class FakeFormData {
    constructor() {
      this.entries = [];
    }

    append(...args) {
      this.entries.push(args);
    }
  }

  const stream = {
    getTracks: () => [{ stop: () => { counters.trackStops += 1; } }]
  };
  const navigator = {
    mediaDevices: {
      async getUserMedia() {
        counters.getUserMedia += 1;
        if (options.failGetUserMedia) {
          const error = new Error('microphone unavailable');
          error.name = options.mediaErrorName || 'NotReadableError';
          throw error;
        }
        return stream;
      }
    }
  };
  const fetch = async (url, request = {}) => {
    if (url === '/api/speech-lab/status') {
      counters.statusRequests += 1;
      if (options.statusError) throw new Error('status unavailable');
      return { ok: options.statusOK !== false, json: async () => status };
    }
    if (url === '/api/upload-voice') {
      counters.uploads += 1;
      uploadedForms.push(request.body);
      return {
        ok: true,
        headers: { get: () => 'application/json' },
        json: async () => ({ transcription: 'test transcript', speech_lab_turn_token: 'turn-token' })
      };
    }
    throw new Error(`unexpected fetch ${url}`);
  };
  const window = {
    AudioContext: FakeAudioContext,
    AudioWorkletNode: options.workletSupported === false ? null : FakeAudioWorkletNode,
    activeSessionId: () => 'session-1'
  };
  const context = {
    window,
    navigator,
    document: { body: { appendChild() {}, style: {} } },
    fetch,
    AudioContext: FakeAudioContext,
    AudioWorkletNode: FakeAudioWorkletNode,
    FormData: FakeFormData,
    Blob,
    ArrayBuffer,
    DataView,
    Float32Array,
    Math,
    Date,
    Error,
    setInterval: () => 1,
    clearInterval() {},
    setTimeout: () => 2,
    clearTimeout() {}
  };
  vm.runInNewContext(source, context);
  const recorder = window.SpeechLabRecorder;
  const errors = [];
  const transcriptions = [];
  recorder.onError = message => errors.push(message);
  recorder.onTranscription = (text, token) => transcriptions.push({ text, token });
  recorder._showUI = () => {};

  return {
    recorder,
    counters,
    errors,
    transcriptions,
    uploadedForms,
    lastNode: () => lastNode
  };
}

async function testSpeechLabRecorderLifecycleAndFallbacks() {
  const active = createSpeechLabRecorderHarness();
  const firstStart = active.recorder.start();
  assert.equal(await active.recorder.start(), 'busy', 'a concurrent start must be ignored');
  assert.equal(await firstStart, 'recording');
  assert.equal(active.recorder.state, 'recording');
  assert.equal(active.counters.contexts, 1);
  assert.equal(active.counters.getUserMedia, 1);
  assert.equal(active.counters.resumes, 2, 'the context must resume before and after worklet setup when suspended');

  active.lastNode().port.onmessage({ data: new Float32Array([0.25, -0.25, 0.5, -0.5]) });
  assert.equal(await active.recorder.send(), true);
  assert.equal(active.recorder.state, 'idle');
  assert.equal(active.counters.uploads, 1);
  assert.equal(active.counters.trackStops, 1);
  assert.equal(active.counters.closes, 1);
  assert.deepEqual(active.transcriptions, [{ text: 'test transcript', token: 'turn-token' }]);
  const upload = active.uploadedForms[0].entries[0];
  assert.equal(upload[0], 'audio');
  assert.equal(upload[1].type, 'audio/wav');
  assert.ok(upload[1].size > 44, 'the uploaded WAV must contain PCM samples');
  assert.equal(upload[2], 'speech-lab.wav');

  const empty = createSpeechLabRecorderHarness({ suspendAfterModule: false });
  assert.equal(await empty.recorder.start(), 'recording');
  assert.equal(await empty.recorder.send(), false);
  assert.equal(empty.counters.uploads, 0, 'zero samples must never be uploaded');
  assert.match(empty.errors.at(-1), /No speech audio was recorded/);

  const failed = createSpeechLabRecorderHarness({ failAddModule: true });
  assert.equal(await failed.recorder.start(), 'failed');
  assert.equal(failed.recorder.state, 'idle');
  assert.equal(failed.counters.trackStops, 1, 'a partial microphone stream must be stopped');
  assert.equal(failed.counters.closes, 1, 'a partial AudioContext must be closed');

  const unsupported = createSpeechLabRecorderHarness({ workletSupported: false });
  assert.equal(await unsupported.recorder.start(), 'browser');
  assert.equal(unsupported.counters.contexts, 0);
  assert.equal(unsupported.counters.getUserMedia, 0);

  const noContext = createSpeechLabRecorderHarness({ failContext: true });
  assert.equal(await noContext.recorder.start(), 'browser');
  assert.equal(noContext.counters.getUserMedia, 0);

  const disabled = createSpeechLabRecorderHarness({ status: { enabled: false, chat_input_enabled: false, asr_ok: false } });
  assert.equal(await disabled.recorder.start(), 'browser');

  const unavailable = createSpeechLabRecorderHarness({ statusError: true });
  unavailable.recorder.status = { enabled: true, chat_input_enabled: true, asr_ok: true };
  assert.equal(await unavailable.recorder.start(), 'failed', 'a known Speech Lab selection must fail closed');
  assert.equal(unavailable.errors.length, 1);
}

function testLocalLLMFamilySelection() {
  const saved = {};
  let renders = 0;
  const config = {
    localLLMSetDraftValue(key, value) { saved[key] = value; },
    renderLocalLLMSection() { renders++; }
  };
  vm.runInNewContext(sourceBetween(read('ui/cfg/local_llm.js'),
    'function localLLMChangeFamily(', 'function localLLMEnabledToggle('), config);
  config.localLLMChangeFamily('ling');
  assert.deepEqual(saved, {
    'local_llm.model_family': 'ling', 'local_llm.model_variant': 'q4_k_l',
    'local_llm.mtp': 'off', 'local_llm.context_size': 16384
  });
  config.localLLMChangeFamily('qwen');
  assert.equal(saved['local_llm.model_variant'], 'q4_k_m');
  assert.equal(saved['local_llm.mtp'], 'off');
  config.localLLMChangeFamily('spark');
  assert.equal(saved['local_llm.model_family'], 'spark');
  assert.equal(saved['local_llm.model_variant'], 'q4_k_m');
  assert.equal(saved['local_llm.context_size'], 65536);
  assert.equal(saved['local_llm.mtp'], 'off');
  config.localLLMChangeFamily('qwen');
  assert.equal(saved['local_llm.context_size'], 16384);
  config.localLLMChangeFamily('invalid');
  assert.equal(saved['local_llm.model_family'], 'qwen');
  assert.equal(renders, 4);

  const elements = {};
  let invalidations = 0;
  const setup = {
    Option: function(label, value) { this.text = label; this.value = value; },
    document: { getElementById(id) {
      return elements[id] ||= { value: '', disabled: false,
        classList: { toggle() {} }, replaceChildren(...options) { this.options = options; } };
    } },
    onSetupLocalLLMBackendChange() { invalidations++; }
  };
  vm.runInNewContext(sourceBetween(read('ui/js/setup/main.js'),
    'function onSetupLocalLLMFamilyChange(', "document.addEventListener('change'"), setup);
  setup.document.getElementById('setup-local-llm-family').value = 'ling';
  setup.onSetupLocalLLMFamilyChange();
  assert.equal(elements['setup-local-llm-model'].options.length, 1);
  assert.equal(elements['setup-local-llm-model'].options[0].value, 'q4_k_l');
  assert.equal(elements['setup-local-llm-mtp'].value, 'off');
  assert.equal(elements['setup-local-llm-mtp'].disabled, true);
  elements['setup-local-llm-family'].value = 'spark';
  setup.onSetupLocalLLMFamilyChange();
  assert.equal(elements['setup-local-llm-model'].options.length, 1);
  assert.equal(elements['setup-local-llm-model'].options[0].value, 'q4_k_m');
  assert.equal(elements['setup-local-llm-mtp'].disabled, true);
  elements['setup-local-llm-family'].value = 'qwen';
  setup.onSetupLocalLLMFamilyChange();
  assert.equal(elements['setup-local-llm-model'].options.length, 2);
  assert.equal(elements['setup-local-llm-mtp'].disabled, false);
  assert.equal(invalidations, 3);
}

function testSetupKeyboardSkipLinkAndLanguageText() {
  const ctx = {};
  vm.runInNewContext(sourceBetween(read('ui/js/setup/main.js'),
    'const SETUP_ENTER_INPUT_TYPES', 'function setupKeyboardNavBlocked('), ctx);
  const target = (tagName, props = {}, closestMap = {}) => ({
    tagName, nodeType: 1, ...props,
    closest(selector) { return Object.keys(closestMap).some(k => selector.includes(k)) ? {} : null; }
  });
  const inSection = { '.setup-section': true };
  assert.equal(ctx.setupEnterAdvances(target('INPUT', { type: 'text' }, inSection)), true);
  assert.equal(ctx.setupEnterAdvances(target('INPUT', { type: 'password' }, inSection)), true);
  assert.equal(ctx.setupEnterAdvances({ tagName: 'BODY', nodeType: 1 }), true);
  assert.equal(ctx.setupEnterAdvances(target('INPUT', { type: 'text' })), false);
  assert.equal(ctx.setupEnterAdvances(target('INPUT', { type: 'checkbox' }, inSection)), false);
  assert.equal(ctx.setupEnterAdvances(target('INPUT', { type: 'radio' }, inSection)), false);
  for (const tag of ['BUTTON', 'A', 'SELECT', 'TEXTAREA']) {
    assert.equal(ctx.setupEnterAdvances(target(tag, {}, inSection)), false, tag);
  }
  assert.equal(ctx.setupEnterAdvances(target('INPUT', { type: 'text' }, { '.setup-section': true, '[aria-modal="true"]': true })), false);
  assert.equal(ctx.setupEscapeGoesBack(target('INPUT', { type: 'text' }, inSection)), false);
  assert.equal(ctx.setupEscapeGoesBack({ tagName: 'BODY', nodeType: 1 }), true);

  const css = read('ui/css/precision-entry.css');
  const baseStart = css.indexOf('.pw-page.pw-entry-page .skip-link {');
  const base = css.slice(baseStart, css.indexOf('}', baseStart));
  assert.ok(baseStart >= 0 && base.includes('transform: translateY('), 'skip link must be parked off-screen by default');
  const focusStart = css.indexOf('.skip-link:focus');
  assert.ok(focusStart > baseStart && css.slice(focusStart, css.indexOf('}', focusStart)).includes('transform: none'), 'skip link must show on focus');

  const dir = path.join(root, 'ui/lang/setup');
  const files = readdirSync(dir).filter(name => name.endsWith('.json'));
  assert.equal(files.length, 16);
  for (const name of files) {
    const data = JSON.parse(read('ui/lang/setup/' + name));
    for (const key of ['setup.profile_recommended_badge', 'setup.language_custom_placeholder', 'setup.status_unreachable']) {
      assert.ok(data[key], name + ' missing ' + key);
    }
    assert.ok(data['setup.status_unreachable'].includes('{detail}'), name);
    assert.ok(!data['setup.step0_native_functions_desc'].includes('<strong>'), name);
  }
}

function testSetupSubsystemDefaultsSkipRuleAndTestKeys() {
  const ctx = {};
  vm.runInNewContext(sourceBetween(read('ui/js/setup/main.js'),
    'const SETUP_OPENROUTER_SUBSYSTEM_MODEL', 'let setupVisionTouched'), ctx);
  const or = ctx.setupSubsystemDefaults('openrouter', 'x/y');
  assert.deepEqual(JSON.parse(JSON.stringify(or)), {
    vision: { provider: 'openrouter', model: 'google/gemini-3.1-flash-lite' },
    whisper: { provider: 'openrouter', mode: 'multimodal', model: 'google/gemini-3.1-flash-lite' },
  });
  const oa = ctx.setupSubsystemDefaults('openai', 'gpt-5');
  assert.deepEqual(JSON.parse(JSON.stringify(oa)), {
    vision: { provider: 'openai', model: 'gpt-5' },
    whisper: { provider: 'openai', mode: 'whisper', model: 'whisper-1' },
  });
  const an = ctx.setupSubsystemDefaults('anthropic', 'claude-x');
  assert.equal(an.vision.provider, 'main');
  assert.equal(an.vision.model, 'claude-x');
  assert.equal(an.whisper.provider, '');
  const ol = ctx.setupSubsystemDefaults('ollama', 'llama3');
  assert.equal(ol.vision.provider, '');
  assert.equal(ol.whisper.provider, '');
  assert.equal(ctx.setupSubsystemDefaults('google', 'gem').whisper.provider, 'main');

  for (const id of ['step-1', 'step-2']) assert.equal(ctx.setupStepSkippable(id), true, id);
  for (const id of ['plan-select', 'plan-quick', 'step-0', 'step-3', 'step-local-llm']) assert.equal(ctx.setupStepSkippable(id), false, id);

  const keys = ['setup.test_key_ok', 'setup.test_model_ok', 'setup.test_credit_remaining', 'setup.test_free_tier',
    'setup.test_key_invalid', 'setup.test_model_not_found', 'setup.test_rate_limited', 'setup.test_provider_unreachable',
    'setup.test_provider_error', 'setup.test_url_not_allowed', 'setup.test_model_required', 'setup.test_busy',
    'setup.test_session_expired', 'setup.test_provider_incomplete', 'setup.step1_provider_same_as_main'];
  const dir = path.join(root, 'ui/lang/setup');
  const files = readdirSync(dir).filter(name => name.endsWith('.json'));
  assert.equal(files.length, 16);
  for (const name of files) {
    const data = JSON.parse(read('ui/lang/setup/' + name));
    for (const key of keys) assert.ok(data[key], name + ' missing ' + key);
    assert.ok(data['setup.test_model_not_found'].includes('{model}'), name);
    assert.ok(data['setup.test_provider_error'].includes('{status}'), name);
    assert.ok(data['setup.test_credit_remaining'].includes('{amount}'), name);
  }
}

function testChatOptionalAdvisoryWaitsForConversation() {
  const source = read('ui/js/chat/chat-history.js');
  const ctx = {};
  vm.runInNewContext(sourceBetween(source, 'const CHAT_ADVISORY_MIN_HISTORY', 'async function loadChatSystemNotifications(') + ';this.chatAdvisoryDeferred = chatAdvisoryDeferred;', ctx);
  const horizon = { type: 'security_advisory', data: { code: 'horizon_optional' } };
  assert.equal(ctx.chatAdvisoryDeferred(horizon, 0), true);
  assert.equal(ctx.chatAdvisoryDeferred(horizon, 5), true);
  assert.equal(ctx.chatAdvisoryDeferred(horizon, 6), false);
  assert.equal(ctx.chatAdvisoryDeferred({ type: 'morning_briefing' }, 0), false);
  assert.equal(ctx.chatAdvisoryDeferred(null, 0), false);
}

function testSetupWizardBatch4() {
  const main = read('ui/js/setup/main.js');
  const html = read('ui/setup.html');
  const langDir = path.join(root, 'ui/lang/setup');
  const locales = readdirSync(langDir).filter(name => name.endsWith('.json'));
  assert.equal(locales.length, 16);
  const langs = Object.fromEntries(locales.map(name => [name, JSON.parse(read('ui/lang/setup/' + name))]));

  // U14: the web config toggle is gone and the patch no longer carries it
  assert.ok(!html.includes('web-config-enabled'));
  assert.ok(!sourceBetween(main, 'function buildConfigPatch(', '// ── Save Config').includes('web_config'));

  // U4: only real features are badged, custom gets one neutral badge
  const badgeCtx = { t: key => key, escapeHtml: s => String(s) };
  vm.runInNewContext(sourceBetween(main, 'function setupQuickProfileFeatureKeys(', 'function tProfile('), badgeCtx);
  const custom = badgeCtx.getFeatureBadges({ id: 'custom', features: {} });
  assert.match(custom, /feature-badge-neutral/);
  assert.ok(custom.includes('setup.feature_custom_all'));
  const openrouter = badgeCtx.getFeatureBadges({ id: 'openrouter', features: { vision: true, whisper: true, tts: true }, models: { vision: {}, whisper: {} } });
  assert.ok(openrouter.includes('setup.feature_vision') && openrouter.includes('setup.feature_speech_input'));
  assert.ok(!openrouter.includes('inactive') && !openrouter.includes('setup.feature_tts'));
  assert.equal(badgeCtx.getFeatureBadges({ id: 'x', features: {}, models: {} }), '');
  assert.ok(!read('ui/css/setup.css').includes('.feature-badge.inactive'));

  // U11: custom step 0 puts connection first, the rest behind "Advanced"
  const step0 = sourceBetween(html, 'id="step-0"', 'id="step-1"');
  const advanced = sourceBetween(step0, '<details class="setup-advanced" id="step0-advanced">', '</details>');
  for (const id of ['llm-base-url', 'native-functions', 'system-language-custom', 'err-base-url']) assert.ok(advanced.includes('id="' + id + '"'), id);
  assert.ok(!/<select[^>]*id="system-language"/.test(html));
  assert.match(html, /<input type="hidden" id="system-language"/);
  assert.match(html, /<a id="provider-link"[^>]*rel="noopener noreferrer"/);
  assert.ok(step0.indexOf('id="llm-provider"') < step0.indexOf('id="admin-password"') && step0.indexOf('id="admin-password"') < step0.indexOf('id="step0-advanced"'));
  const langCtx = {};
  vm.runInNewContext(sourceBetween(main, 'const LANG_MAP', '// Derived helpers') + ';this.f = setupAgentLanguage;', langCtx);
  assert.equal(langCtx.f('de', ''), 'Deutsch');
  assert.equal(langCtx.f('de', '  Klingonisch '), 'Klingonisch');
  assert.equal(langCtx.f('xx', ''), 'xx');

  // U12: native function calling default per provider
  const nfCtx = { t: key => key, setupOllamaBaseURL: 'http://localhost:11434/v1' };
  vm.runInNewContext(sourceBetween(main, 'const providerConfig = {', '// ── Provider Profile Loading') + ';this.f = setupNativeFunctionsDefault;', nfCtx);
  for (const provider of ['openrouter', 'agnes', 'openai', 'anthropic', 'google', 'custom', 'unknown']) assert.equal(nfCtx.f(provider), true, provider);
  assert.equal(nfCtx.f('ollama'), false);
  assert.match(html, /<input type="checkbox" id="native-functions" class="toggle" checked>/);

  // U10 + B13: password helpers and wrapped fields
  const pwCtx = {};
  vm.runInNewContext(sourceBetween(main, 'function setupPasswordStrength(', 'function updateSetupPasswordIndicators(') +
    ';this.s = setupPasswordStrength; this.m = setupPasswordMatchState; this.twin = setupPasswordTwinId;', pwCtx);
  assert.deepEqual([0, 1, 7, 8, 11, 12, 15, 16, 40].map(n => pwCtx.s('x'.repeat(n))), ['', 'short', 'short', 'fair', 'fair', 'good', 'good', 'strong', 'strong']);
  assert.equal(pwCtx.m('abc', ''), '');
  assert.equal(pwCtx.m('abc', 'abc'), 'match');
  assert.equal(pwCtx.m('abc', 'abd'), 'mismatch');
  assert.equal(pwCtx.twin('admin-password'), 'quick-admin-password');
  assert.equal(pwCtx.twin('quick-admin-password-confirm'), 'admin-password-confirm');
  assert.equal(pwCtx.twin('llm-api-key'), '');
  for (const id of ['admin-password', 'admin-password-confirm', 'quick-admin-password', 'quick-admin-password-confirm']) {
    assert.match(html, new RegExp('<div class="setup-password-wrap">\\s*<input[^>]*id="' + id + '"[\\s\\S]*?data-password-toggle="' + id + '"'), id);
  }
  assert.ok(sourceBetween(main, '// Clear errors on input', '// Keep both flows').includes("closest('.field-group')"));

  // U15: every shipped personality has a description in every locale
  const personalities = readdirSync(path.join(root, 'prompts/personalities')).filter(n => n.endsWith('.md')).map(n => n.slice(0, -3));
  assert.ok(personalities.length >= 12);
  for (const [name, data] of Object.entries(langs)) {
    for (const key of [...personalities, 'custom']) assert.ok(data['setup.personality_desc_' + key], name + ' missing personality_desc_' + key);
  }
  assert.ok(html.includes('id="core-personality-desc"'));

  // D (U5): keyless Ollama plan
  const pureCtx = {};
  vm.runInNewContext(sourceBetween(main, 'function setupProfileNeedsKey(', '// Badges list only') +
    ';this.api = { setupProfileNeedsKey, setupOllamaModelFrom, setupShouldPreselectOllama, setupQuickEmbeddingsPatch, setupOllamaCardStatus };', pureCtx);
  const api = pureCtx.api;
  assert.equal(api.setupProfileNeedsKey({ id: 'openrouter' }), true);
  assert.equal(api.setupProfileNeedsKey({ id: 'ollama_local', no_api_key: true }), false);
  assert.equal(api.setupOllamaModelFrom('llama3.1:latest', 'typed'), 'llama3.1:latest');
  assert.equal(api.setupOllamaModelFrom('', '  typed '), 'typed');
  assert.equal(api.setupOllamaModelFrom(undefined, undefined), '');
  const running = { reachable: true, models: [{ name: 'llama3.1' }] };
  assert.equal(api.setupShouldPreselectOllama(running, false, 0), true);
  assert.equal(api.setupShouldPreselectOllama(running, true, 0), false, 'a plan the user clicked stays selected');
  assert.equal(api.setupShouldPreselectOllama(running, false, 1), false, 'only on the plan page');
  assert.equal(api.setupShouldPreselectOllama({ reachable: true, models: [] }, false, 0), false);
  assert.equal(api.setupShouldPreselectOllama({ reachable: false }, false, 0), false);
  assert.equal(api.setupShouldPreselectOllama(null, false, 0), false);
  assert.equal(api.setupShouldPreselectOllama({ reachable: true, models: 'garbage' }, false, 0), false);
  assert.equal(api.setupOllamaCardStatus(null).key, 'setup.ollama_status_checking');
  assert.equal(api.setupOllamaCardStatus(running).cls, 'is-ok');
  assert.equal(api.setupOllamaCardStatus({ reachable: false, models: [] }).cls, 'is-missing');
  assert.equal(api.setupQuickEmbeddingsPatch({ features: { embeddings: true } }, { embeddings: { model: 'm' } }).provider, 'embeddings');
  for (const plan of [{ features: { embeddings: false } }, { features: {} }, null]) {
    const patch = api.setupQuickEmbeddingsPatch(plan, {});
    assert.equal(patch.provider, 'local-granite');
    assert.deepEqual({ ...patch.local }, { backend: 'auto', context_size: 2048, batch_size: 2048 });
  }

  const dom = { 'quick-ollama-model': { value: 'qwen3:8b' }, 'quick-ollama-model-manual': { value: '' } };
  const runtimeCtx = { document: { getElementById: id => dom[id] || null }, setupOllamaBaseURL: 'http://host.docker.internal:11434/v1' };
  vm.runInNewContext(sourceBetween(main, 'function setupProfileNeedsKey(', 'function setupOllamaModelFrom(') + ';' +
    sourceBetween(main, 'function setupOllamaModelFrom(', 'function setupOllamaModels(') + ';' +
    sourceBetween(main, 'function isMiniMaxQuickProfile(', 'function resolveQuickProfileModel(') + ';' +
    sourceBetween(main, 'function setupQuickOllamaModel()', 'function setupQuickOllamaInputId()') +
    ';this.f = getQuickProfileRuntimeConfig;', runtimeCtx);
  const runtime = runtimeCtx.f({ id: 'ollama_local', no_api_key: true, provider_type: 'ollama', base_url: 'http://localhost:11434/v1', main_model: 'llama3.1' });
  assert.equal(runtime.baseUrl, 'http://host.docker.internal:11434/v1');
  assert.equal(runtime.mainModel, 'qwen3:8b');
  assert.equal(runtime.providerType, 'ollama');
  assert.ok(!html.includes('quick-embedding-warning'));
  for (const id of ['quick-api-key-card', 'quick-ollama-card', 'quick-ollama-status', 'quick-ollama-model', 'quick-ollama-model-manual', 'err-quick-ollama-model', 'quick-ollama-hint', 'btn-quick-ollama-recheck']) {
    assert.ok(html.includes('id="' + id + '"'), id);
  }

  const newKeys = ['feature_custom_all', 'agent_language_other_label', 'agent_language_other_hint', 'step0_advanced_summary', 'step0_base_url_error',
    'step0_native_functions_desc', 'password_strength_short', 'password_strength_fair', 'password_strength_good', 'password_strength_strong',
    'password_match', 'password_mismatch', 'profile_ollama_local_name', 'profile_ollama_local_description', 'profile_ollama_local_pricing',
    'ollama_status_checking', 'ollama_status_detected', 'ollama_status_missing', 'ollama_heading', 'ollama_found_at', 'ollama_model_label',
    'ollama_model_manual_placeholder', 'ollama_model_error', 'ollama_missing_hint', 'ollama_no_models_hint', 'ollama_docker_hint',
    'ollama_recheck', 'plan_quick_description_local'];
  for (const [name, data] of Object.entries(langs)) {
    for (const key of newKeys) assert.ok(data['setup.' + key], name + ' missing setup.' + key);
    assert.ok(data['setup.ollama_status_detected'].includes('{count}'), name);
    assert.ok(data['setup.ollama_found_at'].includes('{url}') && data['setup.ollama_missing_hint'].includes('{url}'), name);
    assert.ok(!data['setup.step0_native_functions_label'].includes('\u26a0') && !data['setup.step0_native_functions_desc'].includes('<'), name);
    assert.ok(!('setup.step2_web_config_label' in data), name);
  }
}

function testSetupFirstImpressionPackage() {
  const main = read('ui/js/setup/main.js');
  const flows = vm.runInNewContext(sourceBetween(main, 'const QUICK_FLOW_STEPS', 'let currentStepIndex') +
    ';({ QUICK_FLOW_STEPS, CUSTOM_FLOW_STEPS, QUICK_FLOW_LABELS, CUSTOM_FLOW_LABELS })');
  assert.deepEqual([...flows.QUICK_FLOW_STEPS], ['plan-select', 'plan-quick', 'step-3']);
  assert.deepEqual([...flows.CUSTOM_FLOW_STEPS], ['plan-select', 'step-0', 'step-1', 'step-2', 'step-3']);
  assert.equal(flows.QUICK_FLOW_LABELS.length, flows.QUICK_FLOW_STEPS.length);
  assert.equal(flows.CUSTOM_FLOW_LABELS.length, flows.CUSTOM_FLOW_STEPS.length);
  for (const list of [flows.QUICK_FLOW_STEPS, flows.CUSTOM_FLOW_STEPS]) assert.ok(!list.includes('step-local-llm'));

  const ctx = {};
  vm.runInNewContext(sourceBetween(main, 'function setupDefaultProfileId(', 'function getFeatureBadges('), ctx);
  assert.equal(ctx.setupDefaultProfileId([{ id: 'a' }, { id: 'custom', recommended: true }, { id: 'openrouter', recommended: true }]), 'openrouter');
  assert.equal(ctx.setupDefaultProfileId([{ id: 'a' }]), '');
  assert.equal(ctx.setupDefaultProfileId(null), '');
  assert.deepEqual([...ctx.setupQuickProfileFeatureKeys({ features: { vision: true, whisper: true, tts: true }, models: { vision: {}, tts: {} } })], ['setup.feature_vision']);

  const html = read('ui/setup.html');
  const checked = html.match(/<input type="radio" name="trust-level" value="[0-9]" checked>/g) || [];
  assert.deepEqual(checked, ['<input type="radio" name="trust-level" value="2" checked>']);
  const card2 = sourceBetween(html, 'id="trust-card-2"', 'id="trust-card-3"');
  assert.ok(card2.includes('trust-recommended-badge'), 'trust level 2 carries the recommended badge');
  assert.ok(!sourceBetween(main, 'async function nextStep(', 'function prevStep(').includes('default_trust_level'));
  const step3 = html.indexOf('id="step-3"');
  const localLLM = html.indexOf('id="step-local-llm"');
  assert.ok(step3 !== -1 && step3 < localLLM && localLLM < html.indexOf('id="success-screen"'), 'local model lives inside step-3');
  assert.match(html, /<details class="setup-advanced" id="step-local-llm">/);

  const dir = path.join(root, 'ui/lang/setup');
  const files = readdirSync(dir).filter(name => name.endsWith('.json'));
  assert.equal(files.length, 16);
  const keys = ['welcome_title', 'welcome_lead', 'secure_unavailable_short', 'https_more', 'plan_quick_summary_model',
    'plan_quick_summary_later', 'feature_speech_input', 'feature_memory', 'step3_change_later', 'local_llm_advanced_summary',
    'step_counter', 'success_signed_in', 'success_sign_in_hint', 'success_first_steps_title', 'success_prompt_capabilities',
    'success_prompt_summarize', 'success_prompt_reminder'];
  for (const name of files) {
    const data = JSON.parse(read('ui/lang/setup/' + name));
    for (const key of keys) assert.ok(data['setup.' + key], name + ' missing setup.' + key);
    assert.ok(data['setup.step_counter'].includes('{current}') && data['setup.step_counter'].includes('{total}'), name);
    assert.ok(data['setup.plan_quick_summary_model'].includes('{model}'), name);
  }
}

async function testDesktopChatSeparatesStreamedToolRounds() {
  const source = sourceBetween(read('ui/js/desktop/apps/agent-chat.js'),
    '    async function sendDesktopChatStream(', '    function appendChat(');
  for (const streamed of [true, false]) {
    const frames = new Map();
    let frameID = 0;
    const scrolls = [];
    const bubbles = [];
    const announced = [];
    const log = {
      children: [],
      get lastElementChild() { return this.children.at(-1); },
      appendChild(el) {
        this.children = this.children.filter(child => child !== el);
        this.children.push(el);
        el.parentNode = this;
      }
    };
    function element() {
      return {
        dataset: {}, className: '', textContent: '',
        set innerHTML(text) { this.textContent = text; },
        classList: {
          contains(name) { return this.owner.className.split(' ').includes(name); },
          remove(name) { this.owner.className = this.owner.className.replace(name, ''); }
        },
        scrollIntoView() { scrolls.push(this); },
        remove() { log.children = log.children.filter(child => child !== this); this.parentNode = null; }
      };
    }
    function createElement() {
      const el = element();
      el.classList.owner = el;
      return el;
    }
    function flushFrames() {
      while (frames.size) {
        const pending = [...frames.values()];
        frames.clear();
        pending.forEach(callback => callback());
      }
    }
    const renderer = {
      resetDedupSets() {}, createThinkingStatus: createElement,
      appendAvatar(_log, _role, bubble) { log.appendChild(bubble); bubbles.push(bubble); },
      appendTimestamp() {}, renderMarkdown: text => text,
      processImages() {}, enhanceCodeBlocks() {},
      extractToolCallNarration: text => text, updateStatus() {}, formatAgentActionStatus: () => 'Working',
      appendRichBubble(_log, _role, text) {
        const bubble = createElement();
        bubble.textContent = text;
        log.appendChild(bubble);
        bubbles.push(bubble);
      }
    };
    const context = {
      document: { createElement }, AbortController, lastRole: 'user',
      fetch: async () => ({ ok: true }),
      desktopText: key => key, forwardAgentStreamEventToPet() {},
      announceAgentResponseToPet: text => announced.push(text), dispatchDesktopVisibleMessage() {},
      window: {
        DesktopChatRenderer: renderer,
        requestAnimationFrame(callback) { frames.set(++frameID, callback); return frameID; },
        cancelAnimationFrame: id => frames.delete(id),
        AuraChatStreamParser: {
          async readFetchEventStream(_response, { onEvent, onDone }) {
            for (const narration of ['I will inspect the printer status.', 'I will check the active print.']) {
              if (streamed) onEvent({ event: 'llm_stream_delta', content: narration });
              // Leave a pending text frame at the round boundary.
              onEvent({ event: 'tool_call', detail: narration });
              onEvent({ event: 'tool_start' });
              flushFrames();
            }
            assert.equal(bubbles.length, 2, 'tool narration must appear once per round');
            if (streamed) onEvent({ event: 'llm_stream_delta', content: 'Partial final' });
            onEvent({ event: 'final_response', detail: 'The print is 42% complete.' });
            onEvent({ event: 'done' });
            onEvent({ event: 'llm_stream_delta', content: 'late ignored text' });
            onDone();
            flushFrames();
          }
        }
      }
    };
    const statusPolicy = sourceBetween(read('ui/js/shared/shared-core.js'),
      'window.shouldShowAgentToolStatus =', '// Both chat surfaces keep questions');
    vm.runInNewContext(statusPolicy + source, context);
    await context.sendDesktopChatStream({ querySelector: () => log }, 'Printer progress?', {});
    assert.deepEqual(bubbles.map(bubble => bubble.textContent), [
      'I will inspect the printer status.', 'I will check the active print.', 'The print is 42% complete.'
    ]);
    assert.deepEqual(announced, ['The print is 42% complete.']);
    assert.equal(scrolls.at(-1), log.lastElementChild, 'final scroll must target the latest message');
    assert.equal(frames.size, 0);
  }
}

async function testStoreOperationFailuresRemainVisible() {
  const source = read('ui/js/desktop/apps/software-store.js');
  const notifications = [];
  const operationErrors = new Map();
  const appID = 'gods-eye-view';
  const context = {
    operationErrors, busy: new Map(), pollingOperations: new Set(), instance: { disposed: false },
    t: key => key, renderCards() {}, scheduleLoad() {}, delay: async () => {},
    notify: message => notifications.push(message.message),
    loadBootstrap: async () => { throw new Error('bootstrap unavailable'); },
    api: async () => ({ operation: { status: 'failed', type: 'install', error: 'desktop registration failed' } })
  };
  vm.runInNewContext(sourceBetween(source, 'function showOperationError(', 'function delay('), context);
  await context.pollOperation(appID, 'install-1');
  assert.equal(operationErrors.get(appID), 'desktop registration failed');
  assert.deepEqual(notifications, ['desktop registration failed']);
  assert.equal(context.pollingOperations.size, 0);
  context.api = async () => { throw new Error('operation request unavailable'); };
  await context.pollOperation(appID, 'install-2');
  assert.equal(operationErrors.get(appID), 'operation request unavailable');
  context.api = async () => {
    assert.equal(operationErrors.has(appID), false, 'retry must clear the old error');
    return {};
  };
  await context.startOperation(appID, 'install', '/install', 'POST', {});
  assert.equal(operationErrors.has(appID), false);
  assert.match(source, /role="alert">\$\{esc\(operationError\)\}/, 'card errors must be escaped and accessible');
}

function loadSFTPNavigatorRuntime() {
  const source = read('ui/js/desktop/apps/quickconnect-sftp-navigator.js');
  const context = { AbortController };
  vm.createContext(context);
  vm.runInContext(`${source}\nglobalThis.createSFTPNavigator = createSFTPNavigator; globalThis.joinSFTPPath = joinSFTPPath; globalThis.parentSFTPPath = parentSFTPPath;`, context);
  return context;
}

function createDeferredListing() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

async function testQuickConnectSFTPNavigatorIgnoresStaleListings() {
  const runtime = loadSFTPNavigatorRuntime();
  const pending = new Map();
  const nav = runtime.createSFTPNavigator((dirPath, signal) => {
    const listing = createDeferredListing();
    pending.set(dirPath, { ...listing, signal });
    return listing.promise;
  });

  const slow = nav.load('/x');
  const fast = nav.load('/');
  assert.equal(pending.get('/x').signal.aborted, true, 'a newer listing must abort the older request');
  pending.get('/').resolve({ entries: [{ name: 'zeta', is_dir: false }, { name: 'alpha', is_dir: true }] });
  assert.equal((await fast).status, 'ok');
  pending.get('/x').resolve({ entries: [{ name: 'data.db', is_dir: false }] });
  assert.equal((await slow).status, 'stale', 'a late listing must not win');
  assert.equal(nav.path, '/');
  assert.deepEqual(Array.from(nav.entries, entry => entry.name), ['alpha', 'zeta'], 'directories sort first');
  assert.equal(runtime.joinSFTPPath(nav.path, 'zeta'), '/zeta');
  assert.equal(runtime.joinSFTPPath('/srv/', 'a.txt'), '/srv/a.txt');

  const denied = nav.load('/root');
  pending.get('/root').reject(new Error('permission denied'));
  const failure = await denied;
  assert.equal(failure.status, 'error');
  assert.equal(failure.error.message, 'permission denied');
  assert.equal(nav.path, '/', 'a failed listing keeps the committed path');

  const late = nav.load('/late');
  nav.dispose();
  assert.equal(pending.get('/late').signal.aborted, true, 'closing the panel aborts the pending listing');
  pending.get('/late').resolve({ entries: [{ name: 'ghost', is_dir: false }] });
  assert.equal((await late).status, 'stale');
  assert.equal((await nav.load('/again')).status, 'disposed');
  assert.equal(nav.path, '/');

  assert.equal(runtime.parentSFTPPath('/a/b/'), '/a');
  assert.equal(runtime.parentSFTPPath('/a'), '/');
  assert.equal(runtime.parentSFTPPath('/'), '/');

  const panel = read('ui/js/desktop/apps/quickconnect-files-panel.js');
  const launchpad = read('ui/js/desktop/apps/quickconnect-launchpad-chat.js');
  for (const source of [panel, launchpad]) assert.doesNotMatch(source, /sftpCurrentPath/, 'SFTP actions must not use a shared current path');
  assert.match(panel, /createSFTPNavigator\(\(dirPath, signal, root\) => api\(/);
  assert.match(panel, /data-path="\$\{esc\(entryPath\)\}"/);
  assert.match(panel, /current\.nav\.dispose\(\)/);
  assert.match(launchpad, /filesPanel\.dispose\(tabContent\)/);
}

function loadDashboardCardRuntime(file, blockStart, blockEnd, extra) {
  const gateSource = sourceBetween(read('ui/js/dashboard/main.js'), 'function createLatestRequestGate()', 'function cronjobManagedLabel()');
  const blockSource = sourceBetween(read(file), blockStart, blockEnd);
  const pending = [];
  const cardEvents = [];
  const context = {
    AbortController,
    URLSearchParams,
    console: { warn() {} },
    window: {},
    document: { getElementById: () => null },
    t: key => key,
    showToast: () => {},
    DashRouter: { current: () => 'audit' },
    CardState: {
      setLoading: id => cardEvents.push(`loading:${id}`),
      setLoaded: id => cardEvents.push(`loaded:${id}`),
      setError: id => cardEvents.push(`error:${id}`)
    },
    fetch: (url, options) => new Promise(resolve => {
      pending.push({ url: String(url), signal: options && options.signal, resolve });
    }),
    ...extra
  };
  vm.createContext(context);
  vm.runInContext(`${gateSource}\n${blockSource}`, context);
  return { context, pending, cardEvents };
}

const dashboardJSON = body => ({ ok: true, json: async () => body });

async function testDashboardAuditIgnoresLateResponses() {
  const { context, pending, cardEvents } = loadDashboardCardRuntime('ui/js/dashboard/sections/audit.js', '// ═══ Audit Log', 'DashSections.register(', {});
  const rendered = [];
  context.renderAuditEvents = page => rendered.push(page.tag);

  const nextPage = context.loadAuditPage(25);
  const refresh = context.loadAuditPage(0);
  assert.equal(pending.length, 2);
  assert.match(pending[0].url, /offset=25/);
  assert.equal(pending[0].signal.aborted, true, 'a newer audit request must abort the older one');
  pending[1].resolve(dashboardJSON({ tag: 'page-1', entries: [], total: 60 }));
  await refresh;
  pending[0].resolve(dashboardJSON({ tag: 'page-2', entries: [], total: 60 }));
  await nextPage;
  assert.deepEqual(rendered, ['page-1'], 'a late audit response must not replace the newer page');
  assert.equal(vm.runInContext('auditOffset', context), 0, 'the offset belongs to the rendered page');

  const failing = context.loadAuditPage(50);
  pending[2].resolve({ ok: false, json: async () => ({}) });
  await failing;
  assert.equal(vm.runInContext('auditOffset', context), 0, 'a failed page load keeps the committed offset');
  assert.equal(cardEvents.filter(event => event.startsWith('error:')).length, 1);
}

async function testDashboardCronjobsIgnoreLateResponses() {
  const rendered = [];
  const { context, pending, cardEvents } = loadDashboardCardRuntime('ui/js/dashboard/sections/automations.js', '// ═══ Cronjobs', 'function setupCronjobsControls()', {
    cronjobsQueryParams: () => new URLSearchParams(),
    renderCronjobs: data => rendered.push(data.tag)
  });

  const older = context.loadTabCronjobs();
  const newer = context.loadTabCronjobs();
  assert.equal(pending[0].signal.aborted, true, 'a newer cronjob search must abort the older one');
  pending[1].resolve(dashboardJSON({ tag: 'new' }));
  await newer;
  pending[0].resolve(dashboardJSON({ tag: 'old' }));
  await older;
  assert.deepEqual(rendered, ['new'], 'a late cronjob response must not replace the newer result');

  const staleFailure = context.loadTabCronjobs();
  const current = context.loadTabCronjobs();
  pending[3].resolve(dashboardJSON({ tag: 'current' }));
  await current;
  pending[2].resolve({ ok: false, json: async () => ({}) });
  await staleFailure;
  assert.deepEqual(rendered, ['new', 'current']);
  assert.equal(cardEvents.some(event => event.startsWith('error:')), false, 'a stale failure must not show an error over current data');
}

function createSQLConnectionsFormContext(source) {
  const elements = new Map();
  const element = id => {
    if (!elements.has(id)) {
      const classes = new Set();
      elements.set(id, {
        ...configTestElement(),
        id, value: '', checked: false, disabled: false, readOnly: false, placeholder: '', textContent: '', files: [],
        classList: {
          add: name => classes.add(name),
          remove: name => classes.delete(name),
          contains: name => classes.has(name),
          toggle: (name, force) => {
            const on = force === undefined ? !classes.has(name) : !!force;
            if (on) classes.add(name); else classes.delete(name);
            return on;
          }
        },
        closest: () => element(`${id}::group`)
      });
    }
    return elements.get(id);
  };
  const requests = [];
  const context = {
    window: { addEventListener() {} },
    document: { getElementById: element, createElement: configTestElement, querySelector: () => null },
    t: key => key,
    configData: {},
    openModal() {}, closeModal() {},
    fetch: async (url, opts = {}) => {
      requests.push({ url: String(url), method: opts.method || 'GET', body: typeof opts.body === 'string' ? JSON.parse(opts.body) : null });
      return new Response(JSON.stringify(opts.method ? { id: 'sql-new' } : []), { status: 200 });
    }
  };
  vm.createContext(context);
  loadConfigRuntime(context);
  vm.runInContext(`${source}\nglobalThis.setSQLConnCacheForTest = list => { sqlConnCache = list; };`, context);
  return { context, element, requests };
}

async function testSQLConnectionsRequireExplicitTLSMode() {
  const source = read('ui/cfg/sql_connections.js');
  const select = sourceBetween(source, '<select id="sqlconn-field-ssl"', '</select>');
  assert.deepEqual([...select.matchAll(/<option value="([^"]*)"/g)].map(match => match[1]),
    ['disable', 'require', 'verify-ca', 'verify-full'], 'the TLS select offers no implicit default');

  const { context, element, requests } = createSQLConnectionsFormContext(source);
  context.sqlConnShowModal();
  assert.equal(element('sqlconn-field-ssl').value, 'require', 'new connections pre-select TLS');
  element('sqlconn-field-name').value = 'Warehouse';
  element('sqlconn-field-database').value = 'warehouse';
  await context.sqlConnSave();
  const created = requests.find(request => request.method === 'POST');
  assert.equal(created?.body?.ssl_mode, 'require', 'the create request states the TLS mode');

  context.setSQLConnCacheForTest([
    { id: 'legacy', name: 'Legacy', driver: 'postgres', ssl_mode: '' },
    { id: 'pinned', name: 'Pinned', driver: 'mysql', ssl_mode: 'verify-full' }
  ]);
  context.sqlConnShowModal('legacy');
  assert.equal(element('sqlconn-field-ssl').value, 'disable', 'a stored connection without a mode shows what the server applied');
  context.sqlConnShowModal('pinned');
  assert.equal(element('sqlconn-field-ssl').value, 'verify-full');

  requests.length = 0;
  context.sqlConnShowModal();
  element('sqlconn-field-driver').value = 'sqlite';
  context.sqlConnDriverChanged();
  element('sqlconn-field-name').value = 'Local file';
  await context.sqlConnSave();
  assert.equal(requests.find(request => request.method === 'POST')?.body?.ssl_mode, '',
    'SQLite keeps the server-side default for the hidden TLS field');
}

function containerTemplate(makeNode) {
  return {
    content: { firstElementChild: null },
    set innerHTML(html) {
      const card = makeNode('card');
      card.cardHTML = String(html);
      card.querySelector = selector => selector === '.ct-card-name'
        ? { textContent: card.cardHTML.match(/class="ct-card-name"[^>]*>([^<]*)</)?.[1] } : null;
      card.querySelectorAll = () => [];
      this.content = { firstElementChild: card };
    }
  };
}

async function testContainersListFailureStateSurvivesFiltersUntilTheListLoads() {
  const source = read('ui/js/containers/main.js');
  const nodes = {};
  const hiddenAtStart = new Set(['ct-empty', 'ct-disabled', 'ct-list-error']);
  function makeNode(id) {
    const classes = new Set(hiddenAtStart.has(id) ? ['is-hidden'] : []);
    return {
      id, style: {}, value: '', parentNode: null, children: [], cardHTML: '', textSets: 0, htmlSets: 0, _text: '', _html: '',
      classList: {
        add: name => classes.add(name),
        remove: name => classes.delete(name),
        contains: name => classes.has(name),
        toggle(name, force) { if (force === undefined ? !classes.has(name) : force) classes.add(name); else classes.delete(name); }
      },
      addEventListener() {},
      setAttribute() {},
      get firstChild() { return this.children[0] || null; },
      get textContent() { return this._text; },
      set textContent(value) { this._text = String(value); this.textSets += 1; },
      get innerHTML() { return this._html; },
      set innerHTML(value) { this._html = String(value); this.htmlSets += 1; },
      replaceChildren() { for (const child of this.children) child.parentNode = null; this.children = []; },
      appendChild(child) { child.parentNode = this; this.children.push(child); },
      insertBefore(child, ref) { child.parentNode = this; this.children.splice(ref ? this.children.indexOf(ref) : this.children.length, 0, child); },
      remove() { const parent = this.parentNode; if (parent) parent.children.splice(parent.children.indexOf(this), 1); this.parentNode = null; },
      after(child) { const parent = this.parentNode; child.parentNode = parent; parent.children.splice(parent.children.indexOf(this) + 1, 0, child); },
      replaceWith(child) { const parent = this.parentNode; child.parentNode = parent; parent.children.splice(parent.children.indexOf(this), 1, child); this.parentNode = null; }
    };
  }
  const node = id => nodes[id] || (nodes[id] = makeNode(id));

  const sseHandlers = {};
  const requests = [];
  let domReady = null;
  let reply = null;
  const timers = new Map();
  let nextTimer = 1;
  const context = {
    document: {
      getElementById: node,
      addEventListener(name, handler) { if (name === 'DOMContentLoaded') domReady = handler; },
      querySelectorAll() { return []; },
      documentElement: { lang: 'de' },
      createElement() { return containerTemplate(makeNode); }
    },
    window: { AuraSSE: { on(name, handler) { sseHandlers[name] = handler; } }, location: { protocol: 'http:', host: 'aurago.test' } },
    console: { error() {}, log() {} },
    fetch: async url => {
      requests.push(String(url));
      if (reply instanceof Error) throw reply;
      return reply;
    },
    t: key => key,
    esc: value => String(value ?? ''),
    escAttr: value => String(value ?? '').replace(/'/g, '&#39;').replace(/"/g, '&quot;'),
    pwIcon: name => '<svg class="pw-ic pw-ic-' + name + '" aria-hidden="true"></svg>',
    applyI18n() {},
    showToast() {},
    setInterval,
    clearInterval,
    setTimeout(callback, ms) { const id = nextTimer++; timers.set(id, { callback, ms }); return id; },
    clearTimeout(id) { timers.delete(id); }
  };
  vm.createContext(context);
  vm.runInContext(source, context);
  const run = expression => vm.runInContext(expression, context);
  // fire runs the single pending retry timer the way the browser would.
  const fire = async () => {
    assert.equal(timers.size, 1, 'exactly one retry timer must be pending');
    const [id, timer] = [...timers.entries()][0];
    timers.delete(id);
    timer.callback();
    await flush();
  };
  const flush = () => new Promise(resolve => setTimeout(resolve, 0));
  const json = (status, body) => ({ status, ok: status >= 200 && status < 300, json: async () => body });
  const proxyPage = status => ({ status, ok: false, json: async () => { throw new SyntaxError('Unexpected token <'); } });
  const view = () => ({
    errorShown: !node('ct-list-error').classList.contains('is-hidden'),
    disabledShown: !node('ct-disabled').classList.contains('is-hidden'),
    message: node('ct-list-error-message').textContent,
    grid: node('ct-grid').style.display,
    statusBar: node('ct-status-bar').style.display,
    cards: node('ct-grid').children.length
  });
  const listed = [{ id: 'abc', names: ['/web'], image: 'web:1', state: 'running', status: 'Up 1 minute', protected_owner: 'go2rtc' }];
  const pushed = [{ id: 'abc', names: ['/web'], image: 'web:1', state: 'running', status: 'Up 1 minute' }];

  // Initial load: the card shows K12's protected badge.
  reply = json(200, { status: 'ok', containers: listed });
  domReady();
  await flush();
  assert.deepEqual(view(), { errorShown: false, disabledShown: false, message: '', grid: '', statusBar: '', cards: 1 });
  assert.match(node('ct-grid').children[0].cardHTML, /containers\.protected_badge/);

  // K12's SSE merge keeps the last list's flags and does not reload the list.
  const requestsBeforeMerge = requests.length;
  sseHandlers.container_update(pushed);
  await flush();
  assert.equal(requests.length, requestsBeforeMerge, 'a known container must merge without a reload');
  assert.match(node('ct-grid').children[0].cardHTML, /containers\.protected_badge/);

  // HTTP 502 with Docker's message: error state, text set as text, no stale cards.
  reply = json(502, { status: 'error', message: 'Docker error (HTTP 409): engine refused' });
  await run('loadContainers()');
  assert.deepEqual(view(), { errorShown: true, disabledShown: false, message: 'Docker error (HTTP 409): engine refused', grid: 'none', statusBar: 'none', cards: 0 });
  assert.equal(node('ct-list-error-message').htmlSets, 0, 'the message must be set as text');
  assert.equal(run('allContainers.length'), 0);
  assert.equal(timers.size, 1, 'a failed list arms exactly one retry');
  assert.equal([...timers.values()][0].ms, 10000);

  // Search and filter input keep the error state and bring no stale card back.
  node('ct-search').value = 'web';
  run('filterContainers()');
  run("setFilter('running')");
  assert.deepEqual(view(), { errorShown: true, disabledShown: false, message: 'Docker error (HTTP 409): engine refused', grid: 'none', statusBar: 'none', cards: 0 });

  assert.equal(timers.size, 1, 'filter input must not add or drop the retry');

  // A pushed update means Docker answers again: the page reloads the list.
  const requestsBeforePush = requests.length;
  reply = json(200, { status: 'ok', containers: listed });
  sseHandlers.container_update(pushed);
  await flush();
  assert.equal(requests.length, requestsBeforePush + 1, 'an update during the error state must reload the list');
  assert.deepEqual({ ...view(), message: '' }, { errorShown: false, disabledShown: false, message: '', grid: '', statusBar: '', cards: 1 });
  assert.match(node('ct-grid').children[0].cardHTML, /containers\.protected_badge/);

  assert.equal(timers.size, 0, 'a successful load clears the retry');

  // HTTP 503 keeps the Docker-disabled state, also against search input.
  reply = json(503, { status: 'error', message: 'Docker is not enabled' });
  await run('loadContainers()');
  run('filterContainers()');
  assert.deepEqual({ ...view(), message: '' }, { errorShown: false, disabledShown: true, message: '', grid: 'none', statusBar: 'none', cards: 0 });
  assert.equal(timers.size, 0, 'Docker disabled does not retry');

  // A successful load ends the unavailable state.
  node('ct-search').value = '';
  reply = json(200, { status: 'ok', containers: listed });
  await run('loadContainers()');
  assert.deepEqual({ ...view(), message: '' }, { errorShown: false, disabledShown: false, message: '', grid: '', statusBar: '', cards: 1 });

  // A proxy that replaced the 502 body with HTML still yields the error state.
  reply = proxyPage(502);
  await run('loadContainers()');
  assert.deepEqual(view(), { errorShown: true, disabledShown: false, message: 'common.error', grid: 'none', statusBar: 'none', cards: 0 });
  assert.equal(timers.size, 1, 'the unreadable-answer path retries too');

  // A JSON error without `message` (jsonError shape) shows its `error` text.
  reply = json(403, { error: 'invalid_bearer_scope' });
  await run('loadContainers()');
  assert.equal(view().message, 'invalid_bearer_scope');
  assert.equal(view().errorShown, true);
  assert.equal(timers.size, 1, 'a new failure re-arms the retry instead of adding a second timer');

  // The timer fires while Docker still fails: one new timer replaces it.
  reply = json(502, { status: 'error', message: 'still down' });
  await fire();
  assert.equal(view().message, 'still down');
  assert.equal(view().errorShown, true);
  assert.equal(timers.size, 1);

  // The retry cannot reach AuraGo at all: it keeps retrying.
  reply = new Error('offline');
  await fire();
  assert.equal(view().errorShown, true);
  assert.equal(timers.size, 1);

  // Docker is back: the retry loads the list, ends the error state and leaves no timer.
  reply = json(200, { status: 'ok', containers: listed });
  await fire();
  assert.deepEqual({ ...view(), message: '' }, { errorShown: false, disabledShown: false, message: '', grid: '', statusBar: '', cards: 1 });
  assert.equal(timers.size, 0);

  // Recovery with an empty list ends the error state and the retry too.
  reply = json(502, { status: 'error', message: 'down again' });
  await run('loadContainers()');
  assert.equal(timers.size, 1);
  reply = json(200, { status: 'ok', containers: [] });
  await fire();
  assert.equal(view().errorShown, false);
  assert.equal(view().statusBar, '');
  assert.equal(view().cards, 0);
  assert.equal(timers.size, 0);
}

// containersPage loads ui/js/containers/main.js into a fake DOM with fake
// fetch, WebSocket, xterm, timers and showModal. route({url, method}) answers
// every fetch with {status, body}.
function containersPage(route) {
  const source = read('ui/js/containers/main.js');
  const hiddenAtStart = new Set(['ct-empty', 'ct-disabled', 'ct-list-error', 'update-protected-warning', 'delete-protected-warning']);
  const nodes = {};
  function makeNode(id) {
    const classes = new Set(hiddenAtStart.has(id) ? ['is-hidden'] : []);
    return {
      id, style: {}, value: '', checked: false, disabled: false, parentNode: null, children: [], cardHTML: '', _text: '', _html: '',
      classList: {
        add: name => classes.add(name),
        remove: name => classes.delete(name),
        contains: name => classes.has(name),
        toggle(name, force) { if (force === undefined ? !classes.has(name) : force) classes.add(name); else classes.delete(name); }
      },
      addEventListener() {},
      setAttribute() {},
      get firstChild() { return this.children[0] || null; },
      get textContent() { return this._text; },
      set textContent(value) { this._text = String(value); },
      get innerHTML() { return this._html; },
      set innerHTML(value) { this._html = String(value); },
      replaceChildren() { for (const child of this.children) child.parentNode = null; this.children = []; },
      appendChild(child) { child.parentNode = this; this.children.push(child); },
      insertBefore(child, ref) { child.parentNode = this; this.children.splice(ref ? this.children.indexOf(ref) : this.children.length, 0, child); },
      remove() { const parent = this.parentNode; if (parent) parent.children.splice(parent.children.indexOf(this), 1); this.parentNode = null; },
      after(child) { const parent = this.parentNode; child.parentNode = parent; parent.children.splice(parent.children.indexOf(this) + 1, 0, child); },
      replaceWith(child) { const parent = this.parentNode; child.parentNode = parent; parent.children.splice(parent.children.indexOf(this), 1, child); this.parentNode = null; }
    };
  }
  const node = id => nodes[id] || (nodes[id] = makeNode(id));
  const requests = [];
  const sockets = [];
  const sse = {};
  const timers = [];
  const modals = [];
  const closeHooks = new Map();
  let modalAnswer = false;
  let domReady = null;
  class FakeWebSocket {
    constructor(url) { this.url = String(url); this.readyState = FakeWebSocket.CONNECTING; this.sent = []; sockets.push(this); }
    send(data) { this.sent.push(data); }
    close() { this.readyState = FakeWebSocket.CLOSED; }
    open() { this.readyState = FakeWebSocket.OPEN; if (this.onopen) this.onopen(); }
    // A refused handshake (HTTP 409 etc.): browsers fire error and close, never open.
    failHandshake() { this.readyState = FakeWebSocket.CLOSED; if (this.onerror) this.onerror(); if (this.onclose) this.onclose({ code: 1006 }); }
    closeFromServer() { this.readyState = FakeWebSocket.CLOSED; if (this.onclose) this.onclose({ code: 1000 }); }
  }
  FakeWebSocket.CONNECTING = 0;
  FakeWebSocket.OPEN = 1;
  FakeWebSocket.CLOSING = 2;
  FakeWebSocket.CLOSED = 3;
  class FakeTerminal {
    constructor() { this.lines = []; this.cols = 80; this.rows = 24; }
    loadAddon() {}
    open() {}
    focus() {}
    onData(handler) { this.dataHandler = handler; }
    write(text) { this.lines.push(String(text)); }
    writeln(text) { this.lines.push(String(text)); }
    dispose() { this.disposed = true; }
  }
  const context = {
    document: {
      getElementById: node,
      addEventListener(name, handler) { if (name === 'DOMContentLoaded') domReady = handler; },
      querySelectorAll() { return []; },
      documentElement: { lang: 'de' },
      createElement() { return containerTemplate(makeNode); }
    },
    window: {
      AuraSSE: { on(name, handler) { sse[name] = handler; } },
      location: { protocol: 'http:', host: 'aurago.test' },
      Terminal: FakeTerminal,
      addEventListener() {},
      removeEventListener() {}
    },
    WebSocket: FakeWebSocket,
    TextEncoder,
    TextDecoder,
    console: { error() {}, log() {} },
    fetch: async (url, options = {}) => {
      const request = { url: String(url), method: options.method || 'GET' };
      requests.push(request);
      const { status, body } = route(request);
      return { status, ok: status >= 200 && status < 300, json: async () => body };
    },
    t: key => key,
    esc: value => String(value ?? ''),
    escAttr: value => String(value ?? '').replace(/'/g, '&#39;').replace(/"/g, '&quot;'),
    pwIcon: name => '<svg class="pw-ic pw-ic-' + name + '" aria-hidden="true"></svg>',
    applyI18n() {},
    showToast() {},
    showModal: async (title, message, isConfirm, options) => { modals.push({ title, message, isConfirm, options }); return modalAnswer; },
    // Shared openModal/closeModal: toggle .active and run the onClose hook like shared-core.js.
    openModal(id, options) { node(id).classList.add('active'); closeHooks.set(id, options && options.onClose); },
    closeModal(id, reason = 'api') {
      node(id).classList.remove('active');
      const hook = closeHooks.get(id);
      closeHooks.delete(id);
      if (typeof hook === 'function') hook(reason);
    },
    setTimeout(callback, ms) { timers.push({ callback, ms, fired: false }); return timers.length; },
    clearTimeout(id) { if (timers[id - 1]) timers[id - 1].fired = true; },
    setInterval,
    clearInterval
  };
  vm.createContext(context);
  vm.runInContext(source, context);
  const flush = () => new Promise(resolve => setTimeout(resolve, 0));
  return {
    node, requests, sockets, sse, modals, flush,
    run: expression => vm.runInContext(expression, context),
    async start() { domReady(); await flush(); },
    active: id => node(id).classList.contains('active'),
    setModalAnswer(answer) { modalAnswer = answer; },
    fireTimer(ms) {
      const timer = timers.find(entry => entry.ms === ms && !entry.fired);
      assert.ok(timer, `no pending ${ms} ms timer`);
      timer.fired = true;
      timer.callback();
    }
  };
}

async function testContainersSSEMergeKeepsFlagsAndReloadsUnknownContainers() {
  const listed = [
    { id: 'cams1', names: ['/cams'], image: 'go2rtc:1', state: 'running', status: 'Up 1 minute', protected_owner: 'go2rtc' },
    { id: 'app1', names: ['/aurago'], image: 'aurago:1', state: 'running', status: 'Up 1 minute', protected_owner: 'aurago-app', self: true }
  ];
  let list = listed;
  const page = containersPage(request => request.url === '/api/containers'
    ? { status: 200, body: { status: 'ok', containers: list } }
    : { status: 200, body: { status: 'ok' } });
  await page.start();
  const listLoads = () => page.requests.filter(r => r.url === '/api/containers').length;
  assert.equal(listLoads(), 1);

  // A push of known containers carries no flags: the last list's flags stay
  // and the changed state is shown without a reload.
  page.sse.container_update([
    { id: 'cams1', names: ['/cams'], image: 'go2rtc:1', state: 'exited', status: 'Exited (0)' },
    { id: 'app1', names: ['/aurago'], image: 'aurago:1', state: 'running', status: 'Up 2 minutes' }
  ]);
  await page.flush();
  assert.equal(listLoads(), 1, 'known containers merge without a reload');
  assert.equal(page.run("findContainer('cams1').protected_owner"), 'go2rtc');
  assert.equal(page.run("findContainer('cams1').state"), 'exited');
  assert.equal(page.run("containerProtection(findContainer('app1'))"), 'self');

  // An unknown container reloads the list, so its flags are known before any action.
  list = [...listed, { id: 'proxy1', names: ['/docker-proxy'], image: 'proxy', state: 'running', status: 'Up', docker_endpoint: true }];
  page.sse.container_update([
    ...listed.map(c => ({ id: c.id, names: c.names, image: c.image, state: c.state, status: c.status })),
    { id: 'proxy1', names: ['/docker-proxy'], image: 'proxy', state: 'running', status: 'Up' }
  ]);
  await page.flush();
  assert.equal(listLoads(), 2, 'an unknown container reloads the list');
  assert.equal(page.run("containerProtection(findContainer('proxy1'))"), 'docker-endpoint');

  // The newly known protected container asks before its shell opens.
  page.run("showTerminal('proxy1', 'docker-proxy')");
  assert.equal(page.active('protected-terminal-modal'), true);
  assert.equal(page.sockets.length, 0);
}

async function testContainersSendConfirmProtectedOnlyAfterTheModal() {
  const listed = [
    { id: 'web1', names: ['/web'], image: 'nginx:1', state: 'running', status: 'Up 1 minute' },
    { id: 'cams1', names: ['/cams'], image: 'go2rtc:1', state: 'running', status: 'Up 1 minute', protected_owner: 'go2rtc' },
    { id: 'app1', names: ['/aurago'], image: 'aurago:1', state: 'running', status: 'Up 1 minute', protected_owner: 'aurago-app', self: true }
  ];
  let actionReply = { status: 200, body: { status: 'ok' } };
  const page = containersPage(request => request.url === '/api/containers'
    ? { status: 200, body: { status: 'ok', containers: listed } }
    : actionReply);
  await page.start();
  assert.equal(page.node('ct-grid').children.length, 3);

  // Shell: unprotected opens at once without the flag.
  page.run("showTerminal('web1', 'web')");
  assert.equal(page.sockets.length, 1);
  assert.equal(page.sockets[0].url, 'ws://aurago.test/api/containers/web1/terminal');
  page.run('closeTerminalModal()');

  // Protected: the modal comes first; cancelling opens nothing.
  page.run("showTerminal('cams1', 'cams')");
  assert.equal(page.active('protected-terminal-modal'), true);
  assert.equal(page.node('protected-terminal-warning').textContent, 'containers.protected_warning');
  assert.equal(page.sockets.length, 1, 'no WebSocket before the operator confirms');
  page.run('closeProtectedTerminalModal()');
  assert.equal(page.sockets.length, 1, 'cancelling opens no WebSocket');
  page.run("showTerminal('cams1', 'cams')");
  page.run('confirmProtectedTerminal()');
  assert.equal(page.sockets.length, 2);
  assert.equal(page.sockets[1].url, 'ws://aurago.test/api/containers/cams1/terminal?confirm=protected');
  page.run('closeTerminalModal()');

  // Update: the flag only from the protected modal; self is disabled.
  page.run("showUpdateModal('web1', 'web')");
  await page.run('confirmUpdate()');
  page.run("showUpdateModal('cams1', 'cams')");
  assert.equal(page.node('update-protected-warning').classList.contains('is-hidden'), false);
  await page.run('confirmUpdate()');
  page.run("showUpdateModal('app1', 'aurago')");
  assert.equal(page.node('update-confirm-btn').disabled, true);
  await page.run('confirmUpdate()');
  page.run('closeUpdateModal()');
  assert.deepEqual(page.requests.filter(r => r.method === 'POST' && r.url.includes('/update')).map(r => r.url),
    ['/api/containers/web1/update', '/api/containers/cams1/update?confirm=protected']);

  // A stale list: the server asks (409). The page shows the warning and waits;
  // only the operator's second confirm sends the flag.
  actionReply = { status: 409, body: { status: 'error', code: 'container_protected_confirmation_required', owner: 'unverified', message: 'x' } };
  page.run("showUpdateModal('web1', 'web')");
  await page.run('confirmUpdate()');
  assert.equal(page.node('update-protected-warning').textContent, 'containers.protected_unverified_warning');
  assert.equal(page.active('update-modal'), true);
  actionReply = { status: 200, body: { status: 'ok' } };
  await page.run('confirmUpdate()');
  assert.deepEqual(page.requests.filter(r => r.method === 'POST' && r.url.startsWith('/api/containers/web1/update')).map(r => r.url),
    ['/api/containers/web1/update', '/api/containers/web1/update', '/api/containers/web1/update?confirm=protected']);

  // Remove follows the same rule.
  page.run("showDeleteModal('web1', 'web')");
  await page.run('confirmDelete()');
  page.run("showDeleteModal('cams1', 'cams')");
  await page.run('confirmDelete()');
  actionReply = { status: 409, body: { status: 'error', code: 'container_protected_confirmation_required', owner: 'go2rtc', message: 'x' } };
  page.run("showDeleteModal('web1', 'web')");
  await page.run('confirmDelete()');
  assert.equal(page.active('delete-modal'), true);
  actionReply = { status: 200, body: { status: 'ok' } };
  await page.run('confirmDelete()');
  assert.deepEqual(page.requests.filter(r => r.method === 'DELETE').map(r => r.url), [
    '/api/containers/web1?force=false',
    '/api/containers/cams1?force=false&confirm=protected',
    '/api/containers/web1?force=false',
    '/api/containers/web1?force=false&confirm=protected'
  ]);
}

async function testContainersEmptyStateFollowsTheList() {
  let list = [];
  let status = 200;
  const page = containersPage(request => {
    if (request.url !== '/api/containers') return { status: 200, body: { status: 'ok' } };
    if (status === 200) return { status, body: { status: 'ok', containers: list } };
    return { status, body: { status: 'error', message: status === 503 ? 'Docker is not enabled' : 'down' } };
  });
  const emptyShown = () => !page.node('ct-empty').classList.contains('is-hidden');
  await page.start();
  assert.equal(emptyShown(), true, 'an empty list shows the empty state');

  list = [{ id: 'web1', names: ['/web'], image: 'nginx', state: 'running', status: 'Up' }];
  await page.run('loadContainers()');
  assert.equal(emptyShown(), false);

  page.node('ct-search').value = 'nomatch';
  page.run('filterContainers()');
  assert.equal(emptyShown(), true, 'a filter without matches shows the empty state');
  page.node('ct-search').value = '';
  page.run('filterContainers()');
  assert.equal(emptyShown(), false);

  list = [];
  await page.run('loadContainers()');
  assert.equal(emptyShown(), true);
  status = 502;
  await page.run('loadContainers()');
  assert.equal(emptyShown(), false, 'the list error replaces the empty state');
  status = 200;
  await page.run('loadContainers()');
  assert.equal(emptyShown(), true, 'an empty list after the error shows the empty state');
  status = 503;
  await page.run('loadContainers()');
  assert.equal(emptyShown(), false, 'Docker disabled replaces the empty state');
}

async function testContainersResumeUnpausesAPausedContainer() {
  const listed = [{ id: 'p1', names: ['/paused'], image: 'nginx', state: 'paused', status: 'Up 1 minute (Paused)' }];
  const page = containersPage(request => request.url === '/api/containers'
    ? { status: 200, body: { status: 'ok', containers: listed } }
    : { status: 200, body: { status: 'ok', action: 'unpause' } });
  await page.start();
  const card = page.node('ct-grid').children[0].cardHTML;
  assert.match(card, /containerAction\([^)]*'unpause'\)">[^]*?data-i18n="containers\.btn_unpause"/);
  assert.doesNotMatch(card, /'start'\)">[^]*?data-i18n="containers\.btn_unpause"/, 'Docker refuses start on a paused container');
  await page.run("containerAction('p1', 'unpause')");
  assert.deepEqual(page.requests.filter(r => r.method === 'POST').map(r => r.url), ['/api/containers/p1/unpause']);
}

async function testContainersTerminalOffersConfirmationAfterARefusedHandshake() {
  const listed = [{ id: 'web1', names: ['/web'], image: 'nginx:1', state: 'running', status: 'Up 1 minute' }];
  let report = { status: 'ok', container_id: 'web1', owner: 'unverified', protected: true, update_unsupported: false, read_only: false, message: 'Docker did not answer the ownership check for this container. Repeat the request with confirm=protected to continue.' };
  const page = containersPage(request => {
    if (request.url === '/api/containers') return { status: 200, body: { status: 'ok', containers: listed } };
    if (request.url === '/api/containers/web1/protection') return { status: 200, body: report };
    return { status: 200, body: { status: 'ok' } };
  });
  await page.start();
  const checks = () => page.requests.filter(r => r.url === '/api/containers/web1/protection').length;

  // The list shows no protection; the server refuses the handshake (409).
  page.run("showTerminal('web1', 'web')");
  page.sockets[0].failHandshake();
  await page.flush();
  assert.equal(checks(), 1);
  assert.equal(page.active('terminal-modal'), false);
  assert.equal(page.active('protected-terminal-modal'), true);
  assert.equal(page.node('protected-terminal-warning').textContent, 'containers.protected_unverified_warning');
  assert.equal(page.sockets.length, 1, 'the page never retries with the flag on its own');

  page.run('confirmProtectedTerminal()');
  assert.equal(page.sockets[1].url, 'ws://aurago.test/api/containers/web1/terminal?confirm=protected');

  // A confirmed attempt that still fails shows the error and asks no second time.
  page.sockets[1].failHandshake();
  await page.flush();
  assert.equal(page.active('protected-terminal-modal'), false);
  assert.equal(page.node('terminal-status').textContent, 'containers.terminal_error');

  // A failure that needs no confirmation shows the error.
  page.run('closeTerminalModal()');
  report = { status: 'ok', container_id: 'web1', owner: '', protected: false, update_unsupported: false, read_only: false };
  page.run("showTerminal('web1', 'web')");
  page.sockets[2].failHandshake();
  await page.flush();
  assert.equal(page.active('protected-terminal-modal'), false);
  assert.equal(page.node('terminal-status').textContent, 'containers.terminal_error');

  // Docker read-only: no pointless confirmation.
  page.run('closeTerminalModal()');
  report = { status: 'ok', container_id: 'web1', owner: 'go2rtc', protected: true, update_unsupported: false, read_only: true };
  page.run("showTerminal('web1', 'web')");
  page.sockets[3].failHandshake();
  await page.flush();
  assert.equal(page.active('protected-terminal-modal'), false);

  // A session that opened and closes later is a normal close, not a refusal.
  page.run('closeTerminalModal()');
  page.run("showTerminal('web1', 'web')");
  page.sockets[4].open();
  page.sockets[4].closeFromServer();
  await page.flush();
  assert.equal(checks(), 4);
  assert.equal(page.node('terminal-status').textContent, 'containers.terminal_closed');
}

async function testContainersEndSessionAsksTheServerAndCloseKeepsTheShell() {
  const listed = [{ id: 'web1', names: ['/web'], image: 'nginx:1', state: 'running', status: 'Up' }];
  const page = containersPage(request => request.url === '/api/containers'
    ? { status: 200, body: { status: 'ok', containers: listed } }
    : { status: 200, body: { status: 'ok' } });
  await page.start();
  const endMessages = socket => socket.sent.filter(m => m === JSON.stringify({ type: 'end' })).length;

  // Close sends nothing to the shell (tmux and screen survive).
  page.run("showTerminal('web1', 'web')");
  assert.equal(page.node('terminal-end-btn').disabled, true, 'End session waits for the connection');
  page.sockets[0].open();
  assert.equal(page.node('terminal-end-btn').disabled, false);
  page.run('closeTerminalModal()');
  assert.equal(endMessages(page.sockets[0]), 0);

  // End session sends one control message and closes the window once the shell exited.
  page.run("showTerminal('web1', 'web')");
  page.sockets[1].open();
  page.run('endTerminalSession()');
  page.run('endTerminalSession()');
  assert.equal(endMessages(page.sockets[1]), 1);
  assert.equal(page.node('terminal-status').textContent, 'containers.terminal_ending');
  page.sockets[1].closeFromServer();
  assert.equal(page.active('terminal-modal'), false);

  // A shell that does not end in time is reported; the session stays usable.
  page.run("showTerminal('web1', 'web')");
  page.sockets[2].open();
  page.run('endTerminalSession()');
  page.fireTimer(5000);
  assert.equal(page.node('terminal-status').textContent, 'containers.terminal_end_failed');
  assert.equal(page.node('terminal-end-btn').disabled, false);
  assert.equal(page.active('terminal-modal'), true);
}

async function testContainersProtectedBadgeIsNeutralWithTheReasonAsTooltip() {
  const listed = [
    { id: 'web1', names: ['/web'], image: 'nginx', state: 'running', status: 'Up' },
    { id: 'cams1', names: ['/cams'], image: 'go2rtc', state: 'running', status: 'Up', protected_owner: 'go2rtc' },
    { id: 'app1', names: ['/aurago'], image: 'aurago', state: 'running', status: 'Up', protected_owner: 'aurago-app', self: true },
    { id: 'proxy1', names: ['/docker-proxy'], image: 'proxy', state: 'running', status: 'Up', docker_endpoint: true },
    { id: 'ts1', names: ['/tailscale'], image: 'tailscale', state: 'running', status: 'Up', shared_network: true },
    { id: 'odd1', names: ['/odd'], image: 'odd', state: 'running', status: 'Up', protected_owner: 'x"y' }
  ];
  const page = containersPage(request => request.url === '/api/containers'
    ? { status: 200, body: { status: 'ok', containers: listed } }
    : { status: 200, body: { status: 'ok' } });
  await page.start();
  const badges = Object.fromEntries(page.node('ct-grid').children.map(card => {
    const id = /data-id="([^"]+)"/.exec(card.cardHTML)[1];
    const badge = /<span class="ct-card-protected"[^>]*>[^<]*<\/span>/.exec(card.cardHTML);
    return [id, badge ? badge[0] : ''];
  }));
  assert.equal(badges.web1, '');
  for (const [id, kind, reason] of [
    ['cams1', 'go2rtc', 'containers.protected_warning (go2rtc)'],
    ['app1', 'self', 'containers.protected_self_warning'],
    ['proxy1', 'docker-endpoint', 'containers.protected_endpoint_warning'],
    ['ts1', 'shared-network', 'containers.protected_network_warning']
  ]) {
    assert.ok(badges[id].includes(`data-protection="${kind}"`), `${id}: ${badges[id]}`);
    assert.ok(badges[id].includes(`title="${reason}"`), `${id} tooltip: ${badges[id]}`);
    assert.ok(badges[id].endsWith('>containers.protected_badge</span>'), `${id} badge text: ${badges[id]}`);
  }
  // A quote in an owner label cannot end the attributes (esc covers & < >).
  assert.ok(badges.odd1.includes('data-protection="x&quot;y"'), `odd1: ${badges.odd1}`);
  assert.ok(badges.odd1.includes('title="containers.protected_warning (x&quot;y)"'), `odd1 tooltip: ${badges.odd1}`);
}

async function testContainersStopAsksOnlyForSelfEndpointAndSharedNetwork() {
  const listed = [
    { id: 'web1', names: ['/web'], state: 'running', status: 'Up', image: 'nginx' },
    { id: 'cams1', names: ['/cams'], state: 'running', status: 'Up', image: 'go2rtc', protected_owner: 'go2rtc' },
    { id: 'app1', names: ['/aurago'], state: 'running', status: 'Up', image: 'aurago', protected_owner: 'aurago-app', self: true },
    { id: 'proxy1', names: ['/docker-proxy'], state: 'running', status: 'Up', image: 'proxy', docker_endpoint: true },
    { id: 'ts1', names: ['/tailscale'], state: 'running', status: 'Up', image: 'tailscale', shared_network: true }
  ];
  const page = containersPage(request => request.url === '/api/containers'
    ? { status: 200, body: { status: 'ok', containers: listed } }
    : { status: 200, body: { status: 'ok', action: 'stop' } });
  await page.start();
  const stops = () => page.requests.filter(r => r.method === 'POST' && r.url.endsWith('/stop')).map(r => r.url);

  page.setModalAnswer(false);
  await page.run("containerAction('web1', 'stop')");
  await page.run("containerAction('cams1', 'stop')");
  await page.run("containerAction('app1', 'restart')");
  assert.equal(page.modals.length, 0, 'unprotected, managed and restart do not ask');

  for (const id of ['app1', 'proxy1', 'ts1']) await page.run(`containerAction('${id}', 'stop')`);
  assert.deepEqual(page.modals.map(m => m.message), ['containers.stop_self_warning', 'containers.stop_endpoint_warning', 'containers.stop_network_warning']);
  assert.ok(page.modals.every(m => m.title === 'containers.stop_protected_title' && m.isConfirm && m.options.confirmText === 'containers.stop_protected_confirm_btn'));
  assert.deepEqual(stops(), ['/api/containers/web1/stop', '/api/containers/cams1/stop'], 'cancelling sends nothing');

  page.setModalAnswer(true);
  await page.run("containerAction('app1', 'stop')");
  assert.equal(stops().at(-1), '/api/containers/app1/stop', 'confirming stops it; the API call is unchanged');
}

function listDesktopMainBundleParts() {
  const script = read('scripts/build-ui-bundles.js');
  const start = script.indexOf('const desktopMainParts = [');
  assert.notEqual(start, -1, 'missing desktopMainParts in scripts/build-ui-bundles.js');
  const end = script.indexOf('];', start);
  return [...script.slice(start, end).matchAll(/'(ui\/[^']+\.js)'/g)].map(match => match[1]);
}

function testDesktopMainBundlePartsEndAtFunctionBoundaries() {
  const parts = listDesktopMainBundleParts();
  const opener = 'ui/js/desktop/core/desktop-foundation.js';
  const closer = 'ui/js/desktop/core/sdk-events-bootstrap.js';
  assert.equal(parts.includes(opener), true, 'desktop-foundation.js opens the shell IIFE');
  assert.equal(parts.includes(closer), true, 'sdk-events-bootstrap.js closes the shell IIFE');
  const failures = [];
  for (const part of parts) {
    const source = read(part).replace(/^﻿/, '');
    const wrapped = part === opener ? `${source}\n})();`
      : part === closer ? `(function () {\n${source}`
      : `(function () {\n${source}\n})`;
    try {
      new vm.Script(wrapped, { filename: part });
    } catch (error) {
      failures.push(`${part}: ${error.message}`);
    }
  }
  assert.deepEqual(failures, [], `desktop main bundle parts must start and end at function boundaries:\n${failures.join('\n')}`);
}

// A window menu item's shortcutHint is drawn in the key column like a shortcut, but the desktop
// does not dispatch it: the app handles that key itself. Clicking the item still runs it.
function testWindowMenuShortcutHintIsDrawnButNotDispatched() {
  const routing = read('ui/js/desktop/core/menus-and-routing.js');
  const source = [
    read('ui/js/desktop/core/shortcut-runtime.js'),
    sourceBetween(routing, 'function contextMenuShortcutMarkup(', 'function formatDesktopDate('),
    sourceBetween(routing, 'function normalizeWindowMenuItems(', 'function normalizeWindowMenus('),
    sourceBetween(routing, 'function renderWindowMenuItems(', 'function setWindowMenus('),
    sourceBetween(routing, 'function runWindowMenuAction(', 'function renderAppContent(')
  ].join('\n');
  const ran = [];
  const context = {
    esc: value => String(value).replace(/[&<>"']/g, ch => `&#${ch.charCodeAt(0)};`),
    menuLabel: item => item.label,
    iconMarkup: () => '',
    closeWindowMenu: () => {},
    state: { activeWindowId: 'w1', windowMenus: new Map() }
  };
  vm.createContext(context);
  vm.runInContext(`${source}; globalThis.menu = { contextMenuShortcutMarkup, normalizeWindowMenuItems, renderWindowMenuItems, handleWindowMenuShortcut, runWindowMenuAction };`, context);
  const { menu } = context;
  const actions = new Map();
  const items = menu.normalizeWindowMenuItems([
    { id: 'undo', label: 'Undo', shortcutHint: 'Ctrl+Z', action: () => ran.push('undo') },
    { id: 'save', label: 'Save', shortcut: 'Ctrl+S', action: () => ran.push('save') },
    { id: 'plain', label: 'Plain', action: () => ran.push('plain') },
    { id: 'find', label: 'Find', shortcut: 'Ctrl+K', shortcutHint: 'Strg+K', action: () => ran.push('find') }
  ], 'edit', actions, ['w1', 'edit']);
  context.state.windowMenus.set('w1', { renderedMenus: [{ id: 'edit', items }], actions });

  const html = menu.renderWindowMenuItems(items);
  assert.match(html, /<span>Undo<\/span><kbd>Ctrl\+Z<\/kbd>/, 'a shortcutHint is drawn in the key column');
  assert.match(html, /<span>Save<\/span><kbd>Ctrl\+S<\/kbd>/, 'a shortcut is drawn in the key column');
  assert.match(html, /<span>Plain<\/span><kbd><\/kbd>/, 'an item without keys keeps an empty key column');
  assert.match(html, /<span>Find<\/span><kbd>Strg\+K<\/kbd>/, 'with both, the hint is the drawn spelling');
  assert.equal(routing.includes("contextMenuShortcutMarkup(item.shortcutHint || item.shortcut || '')"), true, 'context menus draw a shortcutHint too');
  assert.equal(menu.contextMenuShortcutMarkup('Ctrl+Z'), '<kbd class="vd-context-shortcut">Ctrl+Z</kbd>');

  const keydown = (key, extra) => Object.assign({
    key, code: 'Key' + key.toUpperCase(), ctrlKey: false, metaKey: false, altKey: false, shiftKey: false,
    defaultPrevented: false, target: { closest: () => null },
    preventDefault() { this.defaultPrevented = true; }, stopPropagation() {}
  }, extra);
  const undo = keydown('z', { ctrlKey: true });
  assert.equal(menu.handleWindowMenuShortcut(undo), false, 'the hinted key is left to the app');
  assert.equal(undo.defaultPrevented, false, 'the hinted key is not prevented');
  assert.deepEqual(ran, [], 'the hinted item does not run on its key');
  const save = keydown('s', { ctrlKey: true });
  assert.equal(menu.handleWindowMenuShortcut(save), true, 'a real shortcut is still dispatched');
  menu.runWindowMenuAction('w1', items[0].actionKey);
  assert.deepEqual(ran, ['save', 'undo'], 'a real shortcut runs its item, and a click runs the hinted item');
  assert.equal(menu.handleWindowMenuShortcut(keydown('k', { ctrlKey: true })), true, 'the shortcut beside a hint is dispatched');
  assert.deepEqual(ran, ['save', 'undo', 'find'], 'and runs its item once');
}

// easyDragIds builds flow and run ids of the server's shape (flows.NewFlowID / NewRunID: a prefix
// and 10 or 12 characters of a-z2-7); offset walks every character through every position.
function easyDragIds(offset) {
  const alphabet = 'abcdefghijklmnopqrstuvwxyz234567';
  const suffix = n => Array.from({ length: n }, (_, i) => alphabet[(offset + i * 7) % alphabet.length]).join('');
  return { flow: 'flow_' + suffix(10), run: 'run_' + suffix(12) };
}

// A clicked EasyDrag notification opens its flow and run; the shell keeps only ids of the server's
// shape, and an invalid run id alone still opens the flow.
function testEasyDragNotificationContextKeepsOnlyServerIds() {
  const source = sourceBetween(read('ui/js/desktop/core/shell-chrome-runtime.js'), 'function notificationContext(', 'function pushNotificationRecord(');
  const context = {};
  vm.createContext(context);
  vm.runInContext(`${source}; globalThis.notificationContext = notificationContext;`, context);
  // JSON copies the vm realm's objects into this one (deepEqual compares prototypes).
  const keep = (appId, ctx) => JSON.parse(JSON.stringify(context.notificationContext({ appId, context: ctx }) ?? null));

  for (let offset = 0; offset < 32; offset++) {
    const { flow, run } = easyDragIds(offset);
    assert.deepEqual(keep('easydrag', { flow_id: flow, run_id: run }), { flow_id: flow, run_id: run }, `server ids ${flow} ${run}`);
  }
  const { flow, run } = easyDragIds(3);
  assert.deepEqual(keep('easydrag', { flow_id: flow }), { flow_id: flow }, 'a flow without a run');
  assert.deepEqual(keep('easydrag', { flow_id: flow, run_id: run, extra: 'x', path: '/etc' }), { flow_id: flow, run_id: run }, 'other keys are dropped');
  for (const badRun of ['run_short', run + 'a', run.toUpperCase(), 'run_' + 'a'.repeat(11) + '_', 42, { id: run }]) {
    assert.deepEqual(keep('easydrag', { flow_id: flow, run_id: badRun }), { flow_id: flow }, `an invalid run id ${JSON.stringify(badRun)} keeps the flow`);
  }
  for (const badFlow of ['flow_abc', flow + 'a', flow.toUpperCase(), 'flow_ABCDEFGHIJ', 'flw_' + 'a'.repeat(10), '../flow_aaaaaaaaaa', '', 7, null]) {
    assert.equal(keep('easydrag', { flow_id: badFlow, run_id: run }), null, `an invalid flow id ${JSON.stringify(badFlow)} opens nothing`);
  }
  assert.equal(keep('easydrag', { run_id: run }), null, 'a run without a flow opens nothing');
  assert.equal(keep('easydrag', undefined), null, 'no context');
  assert.equal(keep('mission-control', { flow_id: flow, run_id: run }), null, 'another app keeps no flow ids');
  const conversation = 'ab'.repeat(32);
  assert.deepEqual(keep('meshcore', { conversation_id: conversation, flow_id: flow }), { conversation_id: conversation }, 'MeshCore keeps its conversation only');
}

// A person detection toast keeps its event (and a well-formed camera id) as launch context,
// so a click on the notification can open the event in Network Cameras.
function testNetworkCamerasNotificationContextKeepsEventIds() {
  const source = sourceBetween(read('ui/js/desktop/core/shell-chrome-runtime.js'), 'function notificationContext(', 'function pushNotificationRecord(');
  const context = {};
  vm.createContext(context);
  vm.runInContext(`${source}; globalThis.notificationContext = notificationContext;`, context);
  const keep = (appId, ctx) => JSON.parse(JSON.stringify(context.notificationContext({ appId, context: ctx }) ?? null));
  assert.deepEqual(keep('network-cameras', { event_id: 42, camera_id: 'garden' }), { event_id: 42, camera_id: 'garden' });
  assert.deepEqual(keep('network-cameras', { event_id: 42, camera_id: '../x' }), { event_id: 42 }, 'an odd camera id is dropped');
  assert.deepEqual(keep('network-cameras', { event_id: 42, camera_id: 7 }), { event_id: 42 }, 'a camera id must be a string');
  assert.deepEqual(keep('network-cameras', { event_id: 42, path: '/etc' }), { event_id: 42 }, 'other keys are dropped');
  for (const bad of [0, -1, 1.5, '42', null, Number.MAX_SAFE_INTEGER + 1]) {
    assert.equal(keep('network-cameras', { event_id: bad, camera_id: 'garden' }), null, `event id ${String(bad)} opens nothing`);
  }
  assert.equal(keep('easydrag', { event_id: 42 }), null, 'another app keeps no event ids');
}

// The session keeps an EasyDrag window's flow: a valid flowId survives save and restore; any
// other value is neither saved nor restored, so the window opens the start page.
async function testEasyDragSessionKeepsOnlyValidFlowIds() {
  const source = read('ui/js/desktop/core/session-runtime.js');
  const helperSource = [
    read('ui/js/desktop/core/window-layouts-runtime.js'),
    sourceBetween(source, 'const SESSION_SKIP_APP_IDS', 'let sessionPersistTimer'),
    sourceBetween(source, 'function sanitizeSessionContext(', 'function scheduleSessionPersist('),
    sourceBetween(source, 'function parseSessionSnapshot(', 'function parseDefaultAppsMap(')
  ].join('\n');
  const { flow, run } = easyDragIds(5);
  const settings = {};
  const opened = [];
  const windowOf = (appId, z, ctx) => ({ appId, element: { style: { left: '10px', top: '20px', width: '900px', height: '600px', zIndex: String(z), display: '' } }, context: ctx });
  const context = {
    state: {
      activeSpaceId: 0,
      windows: new Map([
        ['w1', windowOf('easydrag', 1, { flowId: flow, flow_id: flow, run_id: run })],
        ['w2', windowOf('easydrag', 2, { flowId: '..' })],
        ['w3', windowOf('easydrag', 3, { flowId: flow.toUpperCase() })],
        ['w4', windowOf('easydrag', 4, { flowId: 42 })],
        ['w5', windowOf('easydrag', 5, { flowId: null })],
        ['w6', windowOf('files', 6, { path: 'Documents' })]
      ])
    },
    window: { setTimeout: fn => fn() },
    windowSpaceId: () => 0,
    windowWorkspaceSize: () => ({ width: 1280, height: 900 }),
    appWindowSize: () => ({ width: 900, height: 600 }),
    appWindowMinSize: () => ({ width: 320, height: 240 }),
    normalizeSpaceId: id => id,
    settingValue: key => settings[key],
    sessionRestoreEnabled: () => true,
    restoreActiveSpaceFromSnapshot() {},
    renderSpacePager() {},
    appById: id => ({ id }),
    openApp: (appId, ctx) => opened.push([appId, ctx.flowId === undefined ? '(none)' : ctx.flowId]),
    applySpaceVisibility() {},
    taskbarWindows: () => [],
    focusWindow() {},
    scheduleSessionPersist() {}
  };
  vm.createContext(context);
  vm.runInContext(`${helperSource}; globalThis.capture = captureSessionSnapshot; globalThis.restore = restoreDesktopSession;`, context);

  const snapshot = JSON.parse(JSON.stringify(context.capture()));
  assert.deepEqual(snapshot.windows.map(w => [w.appId, w.context]), [
    ['easydrag', { flowId: flow }], ['easydrag', {}], ['easydrag', {}], ['easydrag', {}], ['easydrag', {}], ['files', { path: 'Documents' }]
  ], 'only a valid flowId is saved, and a notification\'s flow_id/run_id are not');

  // A stored session written before the check (or by hand) is checked again on restore.
  snapshot.windows[1].context = { flowId: '..' };
  snapshot.windows[2].context = { flowId: 'flow_' + 'a'.repeat(11) };
  settings['session.windows'] = JSON.stringify(snapshot);
  await context.restore();
  assert.deepEqual(opened, [
    ['easydrag', flow], ['easydrag', '(none)'], ['easydrag', '(none)'], ['easydrag', '(none)'], ['easydrag', '(none)'], ['files', '(none)']
  ], 'only a valid flowId is restored');
}

// flows_changed from the desktop event stream reaches EasyDrag as the DOM event aurago:flows-changed.
async function testEasyDragFlowsChangedIsForwarded() {
  const source = sourceBetween(read('ui/js/desktop/core/sdk-events-bootstrap.js'), 'async function handleDesktopEvent(', 'function showDesktopNotification(');
  const dispatched = [];
  const context = {
    CustomEvent: class { constructor(type, init) { this.type = type; this.detail = init && init.detail; } },
    document: { dispatchEvent: event => { dispatched.push([event.type, JSON.parse(JSON.stringify(event.detail))]); return true; } }
  };
  vm.createContext(context);
  vm.runInContext(`${source}; globalThis.handle = handleDesktopEvent;`, context);
  await context.handle({ type: 'flows_changed', payload: { flow_id: 'flow_aaaaaaaaaa', reason: 'saved' } });
  await context.handle({ type: 'flows_changed' });
  assert.deepEqual(dispatched, [
    ['aurago:flows-changed', { flow_id: 'flow_aaaaaaaaaa', reason: 'saved' }],
    ['aurago:flows-changed', {}]
  ]);
}

// broadcastDesktopEvent delivers a server event over the desktop WebSocket and SSE with one id:
// the shell handles it once (one toast, one bell count), while events without an id still all run.
async function testDesktopEventDeliveredTwiceIsHandledOnce() {
  const source = sourceBetween(read('ui/js/desktop/core/sdk-events-bootstrap.js'), 'async function handleDesktopEvent(', 'function showDesktopNotification(');
  const shown = [];
  const context = { showDesktopNotification: payload => shown.push(payload.message) };
  vm.createContext(context);
  vm.runInContext(`${source}; globalThis.handle = handleDesktopEvent;`, context);
  const event = { id: 'evt-1', type: 'notification', payload: { title: 'Person', message: 'Front door' } };
  await context.handle(event); // WebSocket copy
  await context.handle(JSON.parse(JSON.stringify(event))); // SSE copy
  await context.handle({ id: 'evt-2', type: 'notification', payload: { message: 'Garage' } });
  await context.handle({ type: 'notification', payload: { message: 'agent tool' } });
  await context.handle({ type: 'notification', payload: { message: 'agent tool' } });
  assert.deepEqual(shown, ['Front door', 'Garage', 'agent tool', 'agent tool']);
}

// Loads cfg/flows.js with the real config helpers it uses: escaping (utils.js), the provider choice helpers
// and toggleBool (main.js), the validation rules (catalog.js) and the field metadata (lang/meta.json).
function configFlowsContext({ flows, tools = {}, providers = [], loaded = true, durableStatus }) {
  const strings = { ...JSON.parse(read('ui/lang/config/common/en.json')), ...JSON.parse(read('ui/lang/config/flows/en.json')) };
  const meta = JSON.parse(read('ui/lang/meta.json'));
  const main = read('ui/js/config/main.js');
  const context = {
    window: {},
    content: { innerHTML: '' },
    configData: { flows, tools, _flows_durable_status: durableStatus },
    providersCache: providers,
    providersLoaded: loaded,
    personalitiesCache: [],
    personalitiesLoaded: true,
    helpTexts: { 'flows.ai_provider': meta['help.flows.ai_provider'] },
    dirtyMarks: 0,
    markDirty() { context.dirtyMarks += 1; },
    t(key, params) {
      assert.ok(Object.prototype.hasOwnProperty.call(strings, key), `missing English string ${key}`);
      return strings[key].replace(/\{\{(\w+)\}\}/g, (_, name) => params[name]);
    },
    document: { getElementById: id => (id === 'content' ? context.content : null), querySelectorAll: () => [] },
    attachChangeListeners() {}
  };
  vm.createContext(context);
  loadConfigRuntime(context);
  vm.runInContext(read('ui/js/config/catalog.js'), context);
  vm.runInContext(sourceBetween(read('ui/js/config/utils.js'), 'function escapeAttr(', 'function formatKey('), context);
  vm.runInContext(sourceBetween(main, 'function cfgChoiceSource(', 'async function retryConfigChoiceLists('), context);
  vm.runInContext(sourceBetween(main, 'function syncToggleA11y(', 'function enhanceConfigControls('), context);
  vm.runInContext(sourceBetween(main, 'function toggleBool(', 'function togglePassword('), context);
  vm.runInContext(read('ui/cfg/flows.js'), context);
  return context;
}

const configFlowsSectionMeta = { label: 'EasyDrag flows', desc: 'Visual automations' };

function renderConfigFlowsSection(options) {
  const context = configFlowsContext(options);
  context.renderFlowsSection(configFlowsSectionMeta);
  return context.content.innerHTML;
}

function configStateForTest(rules) {
  const context = { window: {}, document: { dispatchEvent() {} }, CustomEvent: class { constructor(type, init) { this.type = type; this.detail = init && init.detail; } } };
  vm.createContext(context);
  vm.runInContext(read('ui/js/config/state.js'), context);
  const state = context.window.AuraConfigState;
  if (rules) state.setRules(rules);
  return state;
}

// A minimal element for a rendered .toggle, enough for toggleBool, syncToggleA11y and state.js.
function fakeConfigToggle(markup) {
  const attributes = Object.fromEntries([...markup.matchAll(/([\w-]+)="([^"]*)"/g)].map(match => [match[1], match[2]]));
  const classes = new Set(attributes.class.split(/\s+/));
  return {
    dataset: { path: attributes['data-path'] },
    nextElementSibling: null,
    classList: {
      contains: name => classes.has(name),
      toggle(name) { if (classes.has(name)) { classes.delete(name); return false; } classes.add(name); return true; }
    },
    getAttribute: name => (Object.prototype.hasOwnProperty.call(attributes, name) ? attributes[name] : null),
    setAttribute(name, value) { attributes[name] = String(value); },
    removeAttribute(name) { delete attributes[name]; }
  };
}

function decodeConfigAttr(value) {
  return value.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
}

// #content as data-path controls that keep typed values until the next render,
// like the browser DOM that AuraConfigState reads.
function fakeConfigContent() {
  const content = { controls: [] };
  let html = '';
  Object.defineProperty(content, 'innerHTML', {
    get: () => html,
    set(value) {
      html = value;
      content.controls = [...value.matchAll(/<(?:input|div)\b[^>]*\bdata-path="[^"]*"[^>]*>/g)].map(([tag]) => {
        const attributes = Object.fromEntries([...tag.matchAll(/([\w-]+)="([^"]*)"/g)].map(match => [match[1], decodeConfigAttr(match[2])]));
        const classes = new Set((attributes.class || '').split(/\s+/));
        return {
          type: attributes.type || '',
          step: attributes.step || '',
          checked: /\schecked(?:\s|>)/.test(tag),
          value: attributes.value || '',
          dataset: { path: attributes['data-path'], type: attributes['data-type'] },
          classList: { contains: name => classes.has(name) }
        };
      });
    }
  });
  content.control = dataPath => content.controls.find(control => control.dataset.path === dataPath);
  content.querySelectorAll = () => content.controls;
  return content;
}

// An element inside #content (such as a list container) whose innerHTML replaces only its own markup.
// Controls outside it keep their typed values, like the browser DOM.
function fakeConfigRegion(content, id) {
  const bounds = () => {
    const html = content.innerHTML;
    const open = html.indexOf(`<div id="${id}"`);
    if (open < 0) return null;
    const start = html.indexOf('>', open) + 1;
    const tags = /<div\b|<\/div>/g;
    tags.lastIndex = start;
    let depth = 1;
    for (let match = tags.exec(html); match; match = tags.exec(html)) {
      depth += match[0] === '</div>' ? -1 : 1;
      if (depth === 0) return { html, start, end: match.index };
    }
    throw new Error(`#${id} is not closed`);
  };
  return {
    get innerHTML() {
      const region = bounds();
      return region ? region.html.slice(region.start, region.end) : '';
    },
    set innerHTML(inner) {
      const region = bounds();
      assert.ok(region, `#${id} is not rendered`);
      const typed = new Map(content.controls.map(control => [control.dataset.path, control.value]));
      const replaced = new Set([...inner.matchAll(/data-path="([^"]*)"/g)].map(match => decodeConfigAttr(match[1])));
      content.innerHTML = region.html.slice(0, region.start) + inner + region.html.slice(region.end);
      content.controls.forEach(control => {
        const dataPath = control.dataset.path;
        if (!replaced.has(dataPath) && typed.has(dataPath)) control.value = typed.get(dataPath);
      });
    }
  };
}

// A Config page with one section module. Like main.js, every draft change and every setDirty(true) reads
// the rendered controls back into the draft, so stale controls must never outlive the list they show.
function configSectionContext(configData, modules, { regions = [], globals = {} } = {}) {
  const content = fakeConfigContent();
  const elements = new Map(regions.map(id => [id, fakeConfigRegion(content, id)]));
  const context = {
    window: {},
    content,
    configData: JSON.parse(JSON.stringify(configData)),
    providersCache: [],
    isDirty: false,
    t: key => key,
    document: { getElementById: id => (id === 'content' ? content : (elements.get(id) || null)), dispatchEvent() {} },
    CustomEvent: class { constructor(type, init) { this.type = type; this.detail = init && init.detail; } },
    attachChangeListeners() {},
    showConfirmDialog: async () => ({ confirmed: true }),
    setDirty(dirty) {
      if (dirty) context.window.AuraConfigState.syncFromDOM(content);
      context.isDirty = context.window.AuraConfigState.isDirty();
    },
    ...globals
  };
  vm.createContext(context);
  loadConfigRuntime(context);
  vm.runInContext(read('ui/js/config/state.js'), context);
  vm.runInContext(sourceBetween(read('ui/js/config/utils.js'), 'function escapeAttr(', 'function formatKey('), context);
  // Provider dropdown helpers that section modules (A2A) call while rendering.
  vm.runInContext(sourceBetween(read('ui/js/config/main.js'), 'function configProviderIsDecisionsOnly(', '/** Fixed and loaded options'), context);
  modules.forEach(module => vm.runInContext(read(module), context));
  const state = context.window.AuraConfigState;
  state.init(context.configData);
  state.subscribe(snapshot => context.setDirty(snapshot.dirty));
  return context;
}

function configGo2RTCContext(go2rtc) {
  // The catalog request never settles here, so the section keeps its first render.
  const context = configSectionContext({ go2rtc }, ['ui/js/go2rtc-source-form.js', 'ui/cfg/go2rtc.js'], { globals: { fetch: () => new Promise(() => {}), showToast() {}, TextEncoder, btoa } });
  context.document.querySelectorAll = () => [];
  context.document.querySelector = selector => { const match = /^\[data-path="([^"]+)"\]$/.exec(selector); return match ? context.content.control(match[1]) : null; };
  return context;
}

// Reads the complete lists a save would send; any other patched key fails the check.
function configListPatch(state, expectedPaths, message) {
  const plain = value => JSON.parse(JSON.stringify(value));
  const patch = plain(state.buildPatch());
  assert.deepEqual(plain(state.dirtyPaths()), [...expectedPaths].sort(), message + ': each list counts as one change ' + JSON.stringify(plain(state.dirtyPaths())));
  return expectedPaths.map(dataPath => dataPath.split('.').reduce((value, key) => value[key], patch));
}

function typeConfigControl(context, dataPath, value) {
  const control = context.content.control(dataPath);
  assert.ok(control, `missing control ${dataPath}`);
  control.value = value;
  context.window.AuraConfigState.syncFromDOM(context.content);
}

// Config section "A2A": skills and remote agents save as complete lists. Fields the rows do not show (skill
// tags, the masked agent credentials the server reports) survive, adding or removing an entry keeps typed
// edits and never shifts one entry's fields onto another, and other typed fields outside the lists stay.
async function testConfigA2AListsSaveAsCompleteLists() {
  const skill = (id, name) => ({ id, name, description: name + ' help', tags: [id, 'aurago'] });
  const agent = (id, name) => ({ id, name, card_url: `https://${id}.example/.well-known/agent-card.json`, enabled: true, api_key: '••••••••', bearer_token: '••••••••' });
  const context = configSectionContext({
    providers: [],
    a2a: {
      server: {
        enabled: true, agent_name: 'Aura', agent_description: '', agent_version: '1.0.0', agent_url: '', port: 8091, base_path: '/a2a',
        bindings: { rest: true, jsonrpc: false, grpc: false, grpc_port: 50051 }, streaming: false, push_notifications: false,
        skills: [skill('search', 'Search'), skill('notes', 'Notes'), skill('lights', 'Lights')]
      },
      client: { enabled: true, remote_agents: [agent('alpha', 'Alpha'), agent('beta', 'Beta'), agent('gamma', 'Gamma')] },
      auth: { api_key_enabled: false, bearer_enabled: false, api_key: '', bearer_secret: '' },
      llm: {}
    }
  }, ['ui/cfg/a2a.js'], {
    regions: ['a2a-skills-list', 'a2a-remote-agents'],
    globals: {
      cfgSecretPlaceholder: (value, fallback) => fallback,
      cfgSecretValue: () => '',
      EYE_OPEN_SVG: ''
    }
  });
  const state = context.window.AuraConfigState;
  const skills = 'a2a.server.skills';
  const agents = 'a2a.client.remote_agents';

  context.renderA2ASection({ label: 'A2A', desc: 'Agents' });
  assert.equal(state.isDirty(), false);

  typeConfigControl(context, 'a2a.server.skills.1.name', 'Notebook');
  const edited = [skill('search', 'Search'), { ...skill('notes', 'Notes'), name: 'Notebook' }, skill('lights', 'Lights')];
  assert.deepEqual(configListPatch(state, [skills], 'a skill edit'), [edited], 'a skill edit sends every skill with its tags');

  typeConfigControl(context, 'a2a.server.agent_name', 'Aura 2');
  context.a2aAddSkill();
  state.syncFromDOM(context.content); // saveConfig reads the controls again
  const addedSkill = { id: '', name: '', description: '', tags: [] };
  assert.equal(context.content.control('a2a.server.skills.1.name').value, 'Notebook', 'the re-rendered rows show the typed edit');
  assert.equal(context.content.control('a2a.server.agent_name').value, 'Aura 2', 'adding a skill keeps typed fields outside the list');
  assert.equal(state.get('a2a.server.agent_name'), 'Aura 2');
  assert.deepEqual(configListPatch(state, ['a2a.server.agent_name', skills], 'an added skill')[1], [...edited, addedSkill]);

  await context.a2aRemoveSkill(0);
  state.syncFromDOM(context.content);
  assert.deepEqual(configListPatch(state, ['a2a.server.agent_name', skills], 'a removed skill')[1], [edited[1], edited[2], addedSkill],
    'a removed skill does not shift fields onto its neighbour');
  for (const index of [2, 1, 0]) await context.a2aRemoveSkill(index);
  state.syncFromDOM(context.content);
  assert.deepEqual(configListPatch(state, ['a2a.server.agent_name', skills], 'no skills')[1], [], 'removing every skill sends an empty list');

  typeConfigControl(context, 'a2a.client.remote_agents.2.card_url', 'https://gamma.example/card.json');
  const gamma = { ...agent('gamma', 'Gamma'), card_url: 'https://gamma.example/card.json' };
  await context.a2aRemoveRemoteAgent(0);
  state.syncFromDOM(context.content);
  assert.deepEqual(configListPatch(state, ['a2a.server.agent_name', agents, skills], 'a removed agent')[1], [agent('beta', 'Beta'), gamma],
    'a removed agent keeps the others whole');
  context.a2aAddRemoteAgent();
  state.syncFromDOM(context.content);
  assert.equal(context.content.control('a2a.client.remote_agents.1.card_url').value, 'https://gamma.example/card.json');
  assert.deepEqual(configListPatch(state, ['a2a.server.agent_name', agents, skills], 'an added agent')[1],
    [agent('beta', 'Beta'), gamma, { id: '', name: '', card_url: '', enabled: true, api_key: '', bearer_token: '' }]);
}

// Config section "3D printers": both printer lists save as complete lists (with the masked Klipper key and
// fields like webcam_name), each list only when it changed, and adding or removing a printer re-renders
// before the controls are read back, so typed edits survive and nothing shifts between printers.
async function testConfigThreeDPrinterListsSaveAsCompleteLists() {
  const elegoo = (id, name) => ({ id, name, url: `ws://${id}.local/websocket`, mainboard_id: id + '-board', timeout_seconds: 10 });
  const klipper = (id, name) => ({ id, name, url: `http://${id}.local:7125`, api_key: '••••••••', timeout_seconds: 15, webcam_name: id + '-cam' });
  const context = configSectionContext({
    three_d_printers: {
      enabled: true, readonly: true, default_printer: 'voron',
      elegoo_centauri_carbon: { enabled: true, printers: [elegoo('lab', 'Lab'), elegoo('shop', 'Shop')] },
      klipper: { enabled: true, printers: [klipper('voron', 'Voron'), klipper('ender', 'Ender'), klipper('prusa', 'Prusa')] }
    }
  }, ['ui/cfg/three_d_printers.js'], {
    globals: { SECTIONS: [{ items: [{ key: 'three_d_printers', label: '3D printers', desc: 'Printers' }] }] }
  });
  const state = context.window.AuraConfigState;
  const elegooPath = 'three_d_printers.elegoo_centauri_carbon.printers';
  const klipperPath = 'three_d_printers.klipper.printers';

  context.renderThreeDPrintersSection(null);
  assert.equal(state.isDirty(), false);

  typeConfigControl(context, klipperPath + '.1.name', 'Ender 3');
  const ender = { ...klipper('ender', 'Ender'), name: 'Ender 3' };
  assert.deepEqual(configListPatch(state, [klipperPath], 'a printer edit'), [[klipper('voron', 'Voron'), ender, klipper('prusa', 'Prusa')]],
    'a printer edit sends every Klipper printer and leaves the Elegoo list alone');

  await context.threeDPrinterRemove('klipper', 0);
  state.syncFromDOM(context.content);
  assert.equal(context.content.control(klipperPath + '.0.name').value, 'Ender 3', 'the re-render shows the typed edit');
  assert.deepEqual(configListPatch(state, [klipperPath], 'a removed printer'), [[ender, klipper('prusa', 'Prusa')]],
    'a removed printer does not shift fields onto its neighbour');

  context.threeDPrinterAdd('elegoo');
  state.syncFromDOM(context.content);
  const added = { id: 'printer-3', name: 'Elegoo Centauri Carbon', url: 'ws://192.168.6.50/websocket', timeout_seconds: 10, mainboard_id: '' };
  assert.deepEqual(configListPatch(state, [elegooPath, klipperPath], 'an added printer'),
    [[elegoo('lab', 'Lab'), elegoo('shop', 'Shop'), added], [ender, klipper('prusa', 'Prusa')]]);

  await context.threeDPrinterRemove('klipper', 1);
  await context.threeDPrinterRemove('klipper', 0);
  state.syncFromDOM(context.content);
  assert.deepEqual(configListPatch(state, [elegooPath, klipperPath], 'no Klipper printers')[1], [], 'removing every printer sends an empty list');
}

// Config section "go2rtc": the server replaces go2rtc.streams wholesale, so a save sends the complete list,
// including fields the stream cards do not show (detection, source_configured). Adding or removing a camera
// keeps typed edits and never shifts one camera's fields onto another.
async function testConfigGo2RTCStreamsSaveAsCompleteList() {
  const plain = value => JSON.parse(JSON.stringify(value));
  const legacy = configGo2RTCContext({ enabled: false, auto_start: true, agent_access: true, store_media: true, web_ui_enabled: false,
    image: 'alexxit/go2rtc:test', container_name: 'aurago_go2rtc', api_host_port: 1984, webrtc: { enabled: false, port: 8555 },
    streams: [{ id: 'legacy', name: 'Legacy', enabled: true, source: '', source_configured: false }] });
  legacy.renderGo2RTCSection({ label: 'go2rtc', desc: 'Cameras' });
  legacy.window.AuraConfigState.syncFromDOM(legacy.content);
  assert.equal(legacy.window.AuraConfigState.isDirty(), false, 'neutral media defaults do not dirty an existing camera');
  const media = { sub_source: '', snapshot_source: '', clear_sub_source: false, clear_snapshot_source: false, preload: false, talk_enabled: false,
    preview_source: 'auto', detection_source: 'auto', snapshot_mode: 'auto', codec_profile: 'original', transport: 'inherit', playback_mode: 'auto' };
  const stream = (id, name) => ({
    id, name, enabled: true, source: '••••••••', source_configured: true,
    ...media,
    detection: { enabled: true, zones: [{ name: id + '-zone', points: [[0, 0], [1, 0], [1, 1]] }] }
  });
  const context = configGo2RTCContext({
    enabled: false, auto_start: true, agent_access: true, store_media: true, web_ui_enabled: false,
    image: 'alexxit/go2rtc:test', container_name: 'aurago_go2rtc', api_host_port: 1984, webrtc: { enabled: false, port: 8555 },
    streams: [stream('front-door', 'Front door'), stream('garage', 'Garage'), stream('backyard', 'Backyard')]
  });
  const state = context.window.AuraConfigState;
  const patchStreams = message => {
    const patch = plain(state.buildPatch());
    assert.deepEqual(Object.keys(patch), ['go2rtc'], message);
    assert.deepEqual(Object.keys(patch.go2rtc), ['streams'], message);
    return patch.go2rtc.streams;
  };
  const typeName = (index, value) => {
    context.content.control(`go2rtc.streams.${index}.name`).value = value;
    state.syncFromDOM(context.content);
  };

  context.renderGo2RTCSection({ label: 'go2rtc', desc: 'Cameras' });
  assert.equal(state.isDirty(), false);
  // The main source is the guided form; its hidden data-path input carries the built URL through the existing save path.
  const cfg = read('ui/cfg/go2rtc.js');
  const html = read('ui/config.html');
  assert.match(html, /<script src="\/js\/go2rtc-source-form\.js\?v=\{\{\.BuildVersion\}\}"><\/script>/);
  assert.match(html, /go2rtc-source-form\.css/);
  assert.match(cfg, /type="hidden" data-path="' \+ escapeAttr\(base \+ '\.source'\)/, 'the built URL travels through the existing source path');
  assert.match(cfg, /\/api\/go2rtc\/source-types/);
  assert.doesNotMatch(sourceBetween(cfg, 'function go2rtcSourceBlock', 'function go2rtcApplySource'), /go2rtcSecret\(base \+ '\.source'/, 'the main source no longer uses the raw secret field');
  const sourceInput = context.content.control('go2rtc.streams.0.source');
  assert.equal(sourceInput.type, 'hidden');
  assert.equal(sourceInput.value, '••••••••', 'the masked saved source is kept until the form builds a new URL');

  typeName(1, 'Garage side');
  const edited = [stream('front-door', 'Front door'), stream('garage', 'Garage side'), stream('backyard', 'Backyard')];
  assert.deepEqual(patchStreams('a field edit'), edited, 'a field edit sends the complete list');
  assert.deepEqual(plain(state.dirtyPaths()), ['go2rtc.streams'], 'the list counts as one change');
  typeName(1, 'Garage');
  assert.equal(state.isDirty(), false, 'typing the saved value back clears the change');
  typeName(1, 'Garage side');

  context.go2rtcAddStream();
  state.syncFromDOM(context.content); // saveConfig reads the controls again
  const added = { ...media, id: 'camera-4', name: 'config.go2rtc.stream_name_placeholder', enabled: true, source: '', source_configured: false };
  assert.equal(context.content.control('go2rtc.streams.1.name').value, 'Garage side', 'the re-render shows the typed edit');
  assert.deepEqual(patchStreams('an added camera'), [...edited, added], 'an added camera keeps the typed edit and the other cameras');

  context.go2rtcRemoveStream(0);
  await Promise.resolve();
  state.syncFromDOM(context.content);
  assert.deepEqual(patchStreams('a removed camera'), [edited[1], edited[2], added], 'a removed camera does not shift fields onto its neighbour');

  for (const index of [2, 1, 0]) { context.go2rtcRemoveStream(index); await Promise.resolve(); }
  state.syncFromDOM(context.content);
  assert.deepEqual(patchStreams('no cameras'), [], 'removing every camera sends an empty list');
}

// Config section "EasyDrag flows": the provider picker uses the shared choice helpers (unknown ids kept,
// hint and retry on a failed list), the limits are validated numbers, the link opens EasyDrag, and the
// agent options (not enforced yet) cannot be switched.
function testConfigFlowsSection() {
  const providers = [
    { id: 'main', name: 'Main', type: 'openai', model: 'gpt-x' },
    { id: 'p<2>', name: 'Odd "name"', type: '', model: '' }
  ];
  const flows = { enabled: true, max_parallel_runs: 12, max_parallel_nodes_per_run: 3, run_retention_days: 60, max_runs_per_flow: 500, ai_provider: 'gone', agent: { read_only: true, allow_publish: false } };
  const html = renderConfigFlowsSection({ flows, providers });
  assert.match(html, /<select class="field-select" data-path="flows\.ai_provider" data-config-choice="providers"[^>]*><option value="gone" selected data-config-choice-preserved>gone \(missing\)<\/option><option value="">Main model<\/option><option value="main">Main \[openai\] — gpt-x<\/option><option value="p&lt;2&gt;">Odd &quot;name&quot;<\/option><\/select><\/div>/);
  assert.match(renderConfigFlowsSection({ flows: { ...flows, ai_provider: 'main' }, providers }), /<option value="">Main model<\/option><option value="main" selected>/);
  assert.match(renderConfigFlowsSection({ flows: { ...flows, ai_provider: '' }, providers }), /<option value="" selected>Main model<\/option><option value="main">/);
  const shared = configFlowsContext({ flows, providers });
  assert.match(shared.cfgChoiceOptionsHTML('providers', { provider_ref: true }, ''), /^<option value="" selected>— no provider —<\/option><option value="main">/, 'other provider fields keep their empty label');

  const failed = configFlowsContext({ flows, providers: [], loaded: false });
  failed.renderFlowsSection(configFlowsSectionMeta);
  assert.match(failed.content.innerHTML, /<select class="field-select" data-path="flows\.ai_provider" data-config-choice="providers"[^>]*><option value="gone" selected data-config-choice-preserved>gone \(list unavailable\)<\/option><option value="">Main model<\/option><\/select><div class="field-help cfg-choice-unavailable" role="status" data-config-choice-hint="providers">[^<]+<button type="button" class="btn btn-secondary btn-sm" data-config-choice-retry="providers">[^<]+<\/button><\/div>/);
  const select = { value: 'gone', innerHTML: '', dataset: { path: 'flows.ai_provider' } };
  let hintsRemoved = 0;
  failed.document.querySelectorAll = selector => (selector === 'select[data-config-choice="providers"]' ? [select]
    : selector === '[data-config-choice-hint="providers"]' ? [{ remove() { hintsRemoved += 1; } }] : []);
  failed.providersCache = providers;
  failed.providersLoaded = true;
  failed.refreshConfigChoiceSelects('providers');
  assert.match(select.innerHTML, /^<option value="gone" selected data-config-choice-preserved>gone \(missing\)<\/option><option value="">Main model<\/option><option value="main">/, 'a retry rebuilds the select with the flows empty label');
  assert.equal(select.value, 'gone');
  assert.equal(hintsRemoved, 1);

  const numberInputs = [...html.matchAll(/<input\b[^>]*>/g)].map(([tag]) => {
    const attrs = Object.fromEntries([...tag.matchAll(/([\w-]+)="([^"]*)"/g)].map(match => [match[1], match[2]]));
    return attrs.type === 'number' ? [tag, attrs.min, attrs.max, attrs.value, attrs['data-path']] : null;
  }).filter(Boolean);
  assert.equal(JSON.stringify(numberInputs.map(match => [match[4], Number(match[1]), Number(match[2])])),
    JSON.stringify([['flows.max_parallel_runs', 1, 32], ['flows.max_parallel_nodes_per_run', 1, 16], ['flows.run_retention_days', 1, 365], ['flows.max_runs_per_flow', 10, 5000]]));
  const numberElements = values => numberInputs.map(([, , , value, dataPath]) => ({ type: 'number', step: '', value: values[dataPath] || value, dataset: { path: dataPath }, classList: { contains: () => false } }));
  const flowRules = Object.fromEntries(Object.entries(shared.window.AuraConfigCatalog.validationRules).filter(([path]) => path.startsWith('flows.')));
  let state = configStateForTest(flowRules);
  state.init({ flows });
  state.syncFromDOM({ querySelectorAll: () => numberElements({ 'flows.max_parallel_runs': '16', 'flows.run_retention_days': '90' }) });
  assert.equal(JSON.stringify(state.buildPatch()), JSON.stringify({ flows: { max_parallel_runs: 16, run_retention_days: 90 } }), 'number inputs reach the patch as numbers');
  assert.equal(state.validate().valid, true);
  state.syncFromDOM({ querySelectorAll: () => numberElements({ 'flows.max_parallel_runs': '40', 'flows.max_parallel_nodes_per_run': '0', 'flows.max_runs_per_flow': '9' }) });
  const validation = state.validate();
  assert.equal(validation.valid, false, 'an edit beyond the range blocks the save');
  assert.equal(JSON.stringify(Array.from(validation.errors, error => [error.path, error.code])),
    JSON.stringify([['flows.max_parallel_runs', 'max'], ['flows.max_parallel_nodes_per_run', 'min'], ['flows.max_runs_per_flow', 'min']]));
  for (const language of ['cs', 'da', 'de', 'el', 'en', 'es', 'fr', 'hi', 'it', 'ja', 'nl', 'no', 'pl', 'pt', 'sv', 'zh']) {
    const common = JSON.parse(read(`ui/lang/config/common/${language}.json`));
    for (const code of ['min', 'max']) assert.ok(common[`config.precision.validation_${code}`], `${language} translates validation_${code}`);
  }
  state = configStateForTest(flowRules);
  state.init({ flows: { ...flows, max_parallel_runs: 100, max_runs_per_flow: 5 } });
  assert.equal(state.validate().valid, true, 'a saved value beyond the range (the server clamps it) does not block other saves');
  state.syncFromDOM({ querySelectorAll: () => numberElements({ 'flows.max_parallel_runs': '100', 'flows.max_runs_per_flow': '5' }) });
  assert.equal(state.validate().valid, true, 'an unchanged saved value stays out of the patch and the check');

  assert.match(html, /<a class="btn-save dc-test-btn" href="\/desktop\?app=easydrag">Open EasyDrag<\/a>/);
  assert.doesNotMatch(renderConfigFlowsSection({ flows: { ...flows, enabled: false }, providers }), /href="\/desktop/, 'no link while flows are off');
  const missionsOff = renderConfigFlowsSection({ flows, providers, tools: { missions: { enabled: false } } });
  assert.match(missionsOff, /cfg-note-banner-warning">Missions are switched off\./);
  assert.doesNotMatch(missionsOff, /href="\/desktop/, 'no link while missions are off');

  const toggle = dataPath => (html.match(new RegExp(`<div class="toggle[^"]*" data-path="${dataPath.replace(/\./g, '\\.')}"[^>]*>`)) || [''])[0];
  assert.match(toggle('flows.enabled'), /onclick="toggleBool\(this\)"/);
  // flows.agent.read_only is enforced by the agent dispatch, so it is a normal switch.
  assert.match(toggle('flows.agent.read_only'), /onclick="toggleBool\(this\)"/, 'flows.agent.read_only is unlocked');
  assert.doesNotMatch(toggle('flows.agent.read_only'), /cfg-toggle-disabled|aria-disabled/, 'flows.agent.read_only is not shown as locked');
  // allow_publish has no effect (the agent cannot publish flows): locked, with its reason.
  for (const dataPath of ['flows.agent.allow_publish']) {
    const markup = toggle(dataPath);
    assert.match(markup, /cfg-toggle-disabled/, `${dataPath} looks disabled`);
    assert.match(markup, /aria-disabled="true"/, `${dataPath} is announced as disabled`);
    assert.match(markup, /aria-describedby="flows-agent-publish-reason"/, `${dataPath} names its reason`);
    assert.doesNotMatch(markup, /onclick/, `${dataPath} has no click handler`);
    const context = configFlowsContext({ flows, providers });
    const element = fakeConfigToggle(markup);
    const wasOn = element.classList.contains('on');
    context.toggleBool(element);
    assert.equal(element.classList.contains('on'), wasOn, `toggleBool leaves ${dataPath} unchanged`);
    assert.equal(context.dirtyMarks, 0, `toggleBool does not mark ${dataPath} dirty`);
    state = configStateForTest();
    state.init({ flows });
    state.syncFromDOM({ querySelectorAll: () => [element] });
    assert.equal(state.isDirty(), false, `${dataPath} leaves the draft clean`);
  }
  const control = configFlowsContext({ flows, providers });
  const enabled = fakeConfigToggle(toggle('flows.enabled'));
  control.toggleBool(enabled);
  assert.equal(enabled.classList.contains('on'), false, 'the unlocked switch does change');
  assert.equal(control.dirtyMarks, 1);
  state = configStateForTest();
  state.init({ flows });
  state.syncFromDOM({ querySelectorAll: () => [enabled] });
  assert.equal(JSON.stringify(state.dirtyPaths()), JSON.stringify(['flows.enabled']));
  assert.match(toggle('flows.agent.read_only'), /class="toggle on"/, 'the saved value stays visible');
  const readOnlyContext = configFlowsContext({ flows, providers });
  const readOnly = fakeConfigToggle(toggle('flows.agent.read_only'));
  readOnlyContext.toggleBool(readOnly);
  assert.equal(readOnly.classList.contains('on'), false, 'read_only switches off');
  assert.equal(readOnlyContext.dirtyMarks, 1, 'read_only marks the draft dirty');
  assert.match(html, /id="flows-agent-publish-reason">Not available: the agent cannot publish flows\. You can publish only in EasyDrag\.</);
  assert.match(html, /id="flows-agent-note">These options limit what Aura may do with EasyDrag flows\. You can always start and publish flows in EasyDrag yourself, and flows that your own triggers start keep running\.</);
  assert.doesNotMatch(toggle('flows.durable_enabled'), /toggle on/, 'missing durable setting stays off');
  const observed = { configured: false, effective: false, recovery_available: false, reason: 'disabled', waiting_count: null, claimed_count: null, blocked_count: null };
  const draftOn = renderConfigFlowsSection({ flows: { ...flows, durable_enabled: true }, durableStatus: observed });
  assert.match(draftOn, /class="toggle on" data-path="flows\.durable_enabled"/, 'explicit saved true renders as on');
  assert.match(draftOn, /Saved option: Inactive/, 'an unsaved checkbox never rewrites observed capability');
  assert.match(draftOn, /Waiting runs: Unknown · Active runs: Unknown · Blocked runs: Unknown/, 'unavailable counts are not zero');
  const beforeObserved = JSON.stringify(observed);
  const stateContext = configFlowsContext({ flows: { ...flows, durable_enabled: false }, durableStatus: observed });
  stateContext.renderFlowsSection(configFlowsSectionMeta);
  const durableMarkup = (stateContext.content.innerHTML.match(/<div class="toggle[^\"]*" data-path="flows\.durable_enabled"[^>]*>/) || [''])[0];
  const durableToggle = fakeConfigToggle(durableMarkup); stateContext.toggleBool(durableToggle);
  state = configStateForTest(); state.init({ flows: { ...flows, durable_enabled: false } }); state.syncFromDOM({ querySelectorAll: () => [durableToggle] });
  assert.equal(JSON.stringify(state.buildPatch()), JSON.stringify({ flows: { durable_enabled: true } }), 'native Config save carries an explicit Boolean only');
  assert.equal(JSON.stringify(observed), beforeObserved, 'status metadata remains untouched by local edits');
}

async function testQuickConnectSFTPMutationsBindDevice() {
  const panel = read('ui/js/desktop/apps/quickconnect-files-panel.js');
  // The request helper and the actions, out of the panel's create().
  const actions = sourceBetween(panel, '            const post = ', '            function close(container) {')
    + sourceBetween(panel, '            // rename, copy and move.', '            // Destination chooser')
    + sourceBetween(panel, '            // The dialog has already asked', '            // Visible means on screen');
  const requests = [], errors = [], refreshes = [];
  const api = async (url, options) => { requests.push({ url, body: JSON.parse(options.body) }); };
  const context = {
    encodeURIComponent, api,
    t: key => key,
    deps: { notify: message => errors.push(message), confirm: async () => true, isDisposed: () => false },
    QuickConnectFiles: { messageFor: error => error.message },
    errorCode: () => '',
    baseName: value => String(value).split('/').pop(),
    promptDialog: async () => 'renamed',
    joinSFTPPath: (dir, name) => `${dir}/${name}`,
    refresh: view => refreshes.push(view.deviceId),
    chooseDestination: async () => ({ path: 'home/copy', overwrite: false })
  };
  vm.runInNewContext(actions, context);
  const device = 'device & secondary/ä', view = { deviceId: device };
  await context.remove(view, 'home', 'home/file', 'file');
  await context.rename(view, 'home', 'home/file', false);
  await context.mkdir(view, 'home', 'home');
  await context.copy(view, 'home', 'home/file');
  await context.move(view, 'home', 'home/file', false);

  // Uploads go through the window's queue.
  class FakeXHR {
    constructor() { this.upload = { addEventListener() {} }; this.listeners = {}; }
    addEventListener(type, handler) { this.listeners[type] = handler; }
    open(method, url) { this.url = url; }
    abort() {}
    send(form) {
      requests.push({ url: this.url, body: { device_id: form.get('device_id'), path: form.get('remote_path') } });
      this.status = 200;
      queueMicrotask(() => this.listeners.load());
    }
  }
  const queueContext = {
    window: {}, FormData, AbortController, XMLHttpRequest: FakeXHR, encodeURIComponent,
    setTimeout: () => 0, clearTimeout() {},
    joinSFTPPath: context.joinSFTPPath,
    QuickConnectFiles: context.QuickConnectFiles
  };
  vm.runInNewContext(read('ui/js/desktop/apps/quickconnect-upload-queue.js'), queueContext);
  const uploads = queueContext.window.QuickConnectUploads.create({ t: key => key, root: {}, formatSize: String });
  uploads.subscribe(event => { if (event.type === 'folder') refreshes.push(event.deviceId); });
  const file = new Blob(['upload']);
  Object.defineProperty(file, 'name', { value: 'file.txt' });
  await uploads.add({ deviceId: device, deviceName: 'device', root: 'home', path: 'home', folderLabel: 'home', files: [file], entries: [] });
  await new Promise(resolve => setImmediate(resolve));

  assert.deepEqual(errors, []);
  assert.equal(requests.length, 6);
  for (const request of requests) {
    assert.equal(new URL(request.url, 'http://desktop.test').searchParams.get('device_id'), device);
    assert.equal(request.body.device_id, device);
  }
  assert.equal(refreshes.length, 6, 'successful actions refresh their SFTP listing');
}

async function testZipperPickerResults() {
  const source = read('ui/js/desktop/apps/zipper.js');
  const helpers = sourceBetween(source, '        function pickerSave()', '        async function createArchiveFromPaths(');
  const newArchive = sourceBetween(source, '        async function newArchive()', "        host.querySelector('[data-action=\"open\"]')");
  const packed = [];
  const run = async (picked) => {
    const calls = [];
    const context = {
      ctx: {}, window: {}, calls,
      t: key => key, normalizePath: p => String(p || '').replace(/^\/+|\/+$/g, ''),
      openFileDialog: async options => { calls.push(options); return picked(options); },
      packPaths: async paths => { packed.push(paths); }
    };
    vm.runInNewContext(helpers + newArchive + '\nthis.chooseExtractFolder = chooseExtractFolder; this.newArchive = newArchive;', context);
    return context;
  };
  let zip = await run(() => ({ canceled: false, path: 'A/B', folder: { path: 'A/B', name: 'B' } }));
  assert.equal(await zip.chooseExtractFolder('Documents'), 'A/B', 'folder result uses the path string');
  zip = await run(() => ({ canceled: false, path: '', folder: { path: '', name: '' } }));
  assert.equal(await zip.chooseExtractFolder('Documents'), '.', 'workspace root is a real choice');
  zip = await run(() => ({ canceled: true }));
  assert.equal(await zip.chooseExtractFolder('Documents'), '', 'cancel stays empty');
  zip = await run(() => ({ canceled: false, path: 'Documents/a.zip', paths: ['Documents/a.zip', 'Documents/b.txt'] }));
  await zip.newArchive();
  assert.equal(JSON.stringify(packed), JSON.stringify([['Documents/a.zip', 'Documents/b.txt']]), 'new archive packs every chosen file, even a single archive');
  zip = await run(() => ({ canceled: true }));
  await zip.newArchive();
  assert.equal(packed.length, 1, 'cancelled file choice does nothing');
}

async function testInvasionNestFormSendsExportNestSecret() {
  const source = read('ui/js/invasion/main.js');
  const saveSource = sourceBetween(source, 'async function saveNest()', 'async function saveEgg()');
  const elements = new Map();
  for (const id of ['nest-id', 'nest-deploy-method', 'nest-name', 'nest-notes', 'nest-access-type', 'nest-host', 'nest-port',
    'nest-username', 'nest-secret', 'nest-active', 'nest-egg-id', 'nest-target-arch', 'nest-route', 'nest-route-config',
    'nest-docker-tls', 'nest-docker-tls-ca', 'nest-docker-tls-cert', 'nest-docker-tls-key', 'nest-export-secret']) {
    elements.set(id, { value: '', checked: false, focus() {} });
  }
  elements.get('nest-id').value = 'n1';
  elements.get('nest-name').value = 'Nest';
  elements.get('nest-deploy-method').value = 'ssh';
  const calls = [];
  const context = {
    document: { getElementById: id => elements.get(id) || null },
    invasionUnavailable: '', invasionLoaded: new Set(['nests']),
    api: async (path, options) => { calls.push(JSON.parse(options.body)); return {}; },
    closeModal() {}, showToast() {}, loadNests: async () => {}, t: key => key
  };
  vm.createContext(context);
  vm.runInContext(`${saveSource}; globalThis.saveNestForTest = saveNest;`, context);
  elements.get('nest-export-secret').checked = true;
  await context.saveNestForTest();
  assert.equal(calls.length, 0, 'wait for both lists before writing');
  context.invasionLoaded.add('eggs');
  await context.saveNestForTest();
  elements.get('nest-export-secret').checked = false;
  await context.saveNestForTest();
  assert.deepEqual(calls.map(body => body.export_nest_secret), [true, false]);
  assert.match(source, /setChk\('nest-export-secret', isEdit && nest\?\.export_nest_secret === true\)/);
}

function testConfigSaveStatusTranslatesRestartReasons() {
  const shared = sourceBetween(read('ui/js/shared/shared-core.js'), 'function t(k, p)', '// ═══');
  const main = read('ui/js/config/main.js');
  const helper = sourceBetween(main, 'function configSaveStatusText(', 'async function saveConfig()');
  const run = (lang, dict, result) => {
    const context = { I18N: dict, document: { documentElement: { lang } } };
    vm.createContext(context);
    vm.runInContext(`${shared}\n${helper}\nglobalThis.out = configSaveStatusText(${JSON.stringify(result)});`, context);
    return context.out;
  };
  const de = JSON.parse(read('ui/lang/config/common/de.json'));
  const reason = id => de[`config.save_bar.restart_reason.${id}`];
  const sentence = reasons => de['config.save_bar.restart_needed_for'].replace('{{reasons}}', reasons);

  assert.equal(run('de', de, { status: 'saved', needs_restart: false, message: 'Configuration saved and applied.' }),
    de['config.save_bar.saved_applied']);
  assert.equal(run('de', de, {
    status: 'saved', needs_restart: true,
    restart_reasons: ['agent_concurrency', 'databases'],
    restart_reason: ['Agent concurrency', 'Databases'],
    message: 'Saved. Restart required for: Agent concurrency, Databases'
  }), sentence(`${reason('agent_concurrency')} und ${reason('databases')}`));
  // The corpus limit reason runs through the same mechanism as every other reason.
  assert.equal(run('de', de, {
    needs_restart: true, restart_reasons: ['embeddings_corpus_max_size_mb'], restart_reason: ['Embeddings corpus limit']
  }), sentence(reason('embeddings_corpus_max_size_mb')));
  // A reason this UI cannot translate shows the server's English label, never a raw key.
  assert.equal(run('de', de, {
    needs_restart: true, restart_reasons: ['flows', 'future_reason'], restart_reason: ['EasyDrag flows', 'Future thing']
  }), sentence(`${reason('flows')} und Future thing`));
  // Without reason IDs the UI still shows its own text instead of the server message.
  assert.equal(run('de', de, { needs_restart: true, message: 'Saved. Restart required for: X' }),
    de['config.save_bar.restart_needed']);

  const save = sourceBetween(main, 'async function saveConfig()', 'async function checkSecurityAfterSave()');
  assert.doesNotMatch(save, /result\.message \|\| t\('config\.save_bar\.(restart_needed|saved)'\)/);
  assert.doesNotMatch(save, /corpus_max_size_mb/);
  assert.equal((save.match(/configSaveStatusText\(result\)/g) || []).length, 2);
}

function testInvasionNestSecretFieldHidesOnlyWithoutEffect() {
  const source = read('ui/js/invasion/main.js');
  const helpers = sourceBetween(source, 'function setHiddenById(', 'function onDeployMethodChange()') +
    sourceBetween(source, 'function updateNestSecretField()', '// User changed the TLS mode');
  const makeEl = (props = {}) => {
    const classes = new Set();
    return { value: '', checked: false, dataset: {}, ...props,
      classList: { toggle(name, force) { if (force) classes.add(name); else classes.delete(name); }, contains: name => classes.has(name) } };
  };
  const elements = { 'nest-deploy-method': makeEl(), 'nest-secret': makeEl(), 'nest-export-secret': makeEl(), 'nest-secret-group': makeEl() };
  const context = { document: { getElementById: id => elements[id] || null } };
  vm.createContext(context);
  vm.runInContext(`${helpers}; globalThis.updateForTest = updateNestSecretField;`, context);
  const hidden = (method, { stored = false, exported = false, typed = '' } = {}) => {
    elements['nest-deploy-method'].value = method;
    elements['nest-secret'].dataset.stored = stored ? 'true' : '';
    elements['nest-secret'].value = typed;
    elements['nest-export-secret'].checked = exported;
    context.updateForTest();
    return elements['nest-secret-group'].classList.contains('is-hidden');
  };
  assert.equal(hidden('docker_remote'), true);
  assert.equal(hidden('docker_local'), true);
  assert.equal(hidden('docker_remote', { stored: true }), false, 'a stored secret stays editable');
  assert.equal(hidden('docker_remote', { exported: true }), false, 'the egg vault copy uses it');
  assert.equal(hidden('docker_local', { typed: 'pw' }), false, 'typed text never disappears');
  assert.equal(elements['nest-secret'].value, 'pw', 'switching methods must not clear the field');
  for (const method of ['ssh', 'docker_ssh']) assert.equal(hidden(method), false);
  assert.match(source, /function updateNestRemoteFields\(\) \{[\s\S]*?updateNestSecretField\(\);/);
  assert.match(source, /getElementById\('nest-export-secret'\)\?\.addEventListener\('change', updateNestSecretField\)/);
  assert.match(source, /secretInput\.dataset\.stored = isEdit && nest\?\.has_secret \? 'true' : ''/);
}

// The Green Slime simulation is DOM-free: geometry, bubbles, strands, pools and splats run in plain Node.
function testGreenSlimeSimulation() {
  const context = { window: {} };
  vm.createContext(context);
  // The simulation parts in bundle order (scripts/build-ui-bundles.js).
  for (const part of ['geometry', 'bubbles', 'touch', 'sim']) vm.runInContext(read('ui/js/desktop/theme-fx/green_slime_' + part + '.js'), context);
  const slime = context.window.AuraGreenSlimeSim;
  const { createSim, geometry, constants } = slime;
  assert.equal(constants.SURFACE_SAMPLES, 32);
  assert.equal(constants.TABLE_SAMPLES, 128);
  assert.equal(constants.MAX_DROPS, 72);
  assert.equal(constants.MAX_SPRAY, 24);
  assert.equal(constants.MIN_GEL_RADIUS, 10);
  assert.equal(constants.STRAND_SNAP, 170);

  // Sound cues: the pop is sized by the bubble's base radius, the snap by the strand's length, the strength
  // runs 0.35..1, and everything that is not a burst or a snap is silent.
  {
    const cue = (event) => slime.soundCue(event);
    for (const [base, variant] of [[0, 'small'], [3, 'small'], [5.99, 'small'], [6, 'medium'], [8.99, 'medium'], [9, 'large'], [12, 'large']]) {
      assert.equal(cue({ type: 'burst', base }).event, 'slime.pop');
      assert.equal(cue({ type: 'burst', base }).variant, variant, 'burst base ' + base);
    }
    for (const [length, variant] of [[0, 'small'], [18, 'small'], [59, 'small'], [60, 'medium'], [109, 'medium'], [110, 'large'], [170, 'large'], [400, 'large']]) {
      assert.equal(cue({ type: 'snap', length }).event, 'slime.snap');
      assert.equal(cue({ type: 'snap', length }).variant, variant, 'snap length ' + length);
    }
    for (const strength of [cue({ type: 'burst', base: 0 }).strength, cue({ type: 'burst', base: 3 }).strength, cue({ type: 'snap', length: 0 }).strength]) assert.equal(strength, .35);
    for (const strength of [cue({ type: 'burst', base: 12 }).strength, cue({ type: 'burst', base: 40 }).strength, cue({ type: 'snap', length: 170 }).strength, cue({ type: 'snap', length: 400 }).strength]) assert.ok(Math.abs(strength - 1) < 1e-9, 'strength ' + strength);
    assert.ok(cue({ type: 'burst', base: 6 }).strength > cue({ type: 'burst', base: 4 }).strength);
    assert.ok(cue({ type: 'snap', length: 120 }).strength > cue({ type: 'snap', length: 40 }).strength);
    assert.equal(cue({ type: 'drop', x: 1, y: 1 }), null);
    assert.equal(cue(null), null);
  }

  // Perimeter projection round trip, including square and uneven corners (sharp corners are ambiguous).
  const box = { x: 120, y: 80, width: 400, height: 300 };
  for (const radii of [[22, 22, 22, 22], [0, 0, 0, 0], [22, 10, 0, 30], [200, 200, 200, 200]]) {
    const lay = geometry.layout(box, radii);
    assert.ok(lay.length > 1000 && lay.length < 1500, 'perimeter ' + lay.length);
    const corners = [[box.x, box.y, radii[0]], [box.x + box.width, box.y, radii[1]], [box.x + box.width, box.y + box.height, radii[2]], [box.x, box.y + box.height, radii[3]]];
    let checked = 0;
    for (let i = 0; i < 300; i++) {
      const s = (i + .37) / 300 * lay.length;
      const p = geometry.pointAt(lay, s, {});
      if (corners.some(([cx, cy, r]) => r < 1 && Math.hypot(p.x - cx, p.y - cy) < 9)) continue;
      for (const d of [7, -5, 1.5]) {
        const q = geometry.project(lay, p.x + p.nx * d, p.y + p.ny * d, {});
        const ds = Math.abs(((q.s - s + lay.length * 1.5) % lay.length) - lay.length / 2);
        assert.ok(Math.abs(q.dist - d) < 1e-6 && ds < 1e-6, 'round trip radii=' + radii + ' s=' + s + ' d=' + d + ' got s=' + q.s + ' dist=' + q.dist);
        checked++;
      }
    }
    assert.ok(checked > 600);
  }
  assert.equal(geometry.perimeterLength(box, [0, 0, 0, 0]), 1400);

  const windowA = () => ({ id: 'a', rect: { x: 300, y: 200, width: 400, height: 300 }, radii: [22, 22, 22, 22], z: 5, active: true });
  const windowB = () => ({ id: 'b', rect: { x: 760, y: 220, width: 300, height: 260 }, radii: [22, 22, 22, 22], z: 6, active: false });
  const windowC = () => ({ id: 'c', rect: { x: 80, y: 120, width: 260, height: 200 }, radii: [22, 22, 22, 22], z: 4, active: false });
  const taskbar = { x: 0, y: 662, width: 1280, height: 58, desktop: false, taskbar: true };
  const frame = (sim, windows, dt = 1 / 60, extra = {}) => {
    sim.update({ dt, now: sim.clock, width: 1280, height: 720, dpr: 1, windows, masks: [taskbar], taskbar, ...extra });
  };
  const run = (sim, windows, seconds, each) => {
    for (let i = 0, n = Math.round(seconds * 60); i < n; i++) {
      frame(sim, windows);
      if (each) each(i);
    }
  };
  const radiusRange = (sim) => {
    let min = Infinity, max = 0;
    for (const win of sim.scene().windows) for (const r of win.radius) { min = Math.min(min, r); max = Math.max(max, r); }
    return [min, max];
  };

  // Bubble lifecycle: forced bubble, stage order and timing bounds, spray, crater ripple, healing.
  {
    // The ambient spawner shares the simulation's random stream, so the seed picks a run in which no
    // second bubble appears while the forced one is being followed.
    const sim = createSim({ motion: true, seed: 13 });
    const wins = [windowA()];
    run(sim, wins, .5);
    const id = sim.spawnBubble({ windowId: 'a', base: 8 });
    assert.ok(id > 0, 'forced bubble returns its id');
    const timings = [], views = {};
    let current = '', since = 0, time = 0, sprayBefore = sim.stats().sprayCount, peakEnergy = 0;
    for (let i = 0; i < 60 * 12; i++) {
      frame(sim, wins);
      time += 1 / 60;
      const bubble = sim.scene().windows[0].bubbles[0];
      const stage = bubble ? bubble.stage : 'gone';
      if (stage !== current) {
        if (current) timings.push([current, time - since]);
        current = stage; since = time;
      }
      if (bubble) (views[stage] = views[stage] || []).push(bubble);
      peakEnergy = Math.max(peakEnergy, sim.stats().rippleEnergy);
      if (stage === 'gone') break;
    }
    assert.deepEqual(timings.map(([stage]) => stage), ['nucleate', 'grow', 'hold', 'burst', 'crater']);
    const bounds = { nucleate: [.5, .9], grow: [1.4, 3.2], hold: [.2, .8], burst: [.11, .16], crater: [.675, 1.125] };
    for (const [stage, seconds] of timings) {
      assert.ok(seconds >= bounds[stage][0] - .04 && seconds <= bounds[stage][1] + .04, stage + ' lasted ' + seconds.toFixed(3) + ' s');
    }
    const grow = views.grow;
    assert.ok(grow[0].dome < .2 && grow[grow.length - 1].dome > .9, 'the dome rises while the bubble grows');
    assert.ok(grow[grow.length - 1].r > grow[0].r, 'the footprint swells');
    assert.ok(views.burst[views.burst.length - 1].holeR > views.burst[0].holeR, 'the rupture hole opens');
    assert.ok(views.crater[0].crater > .5, 'the crater starts deep');
    const sprayed = sim.stats().sprayCount - sprayBefore;
    assert.ok(sprayed >= 3 && sprayed <= 7, 'micro-droplets flung: ' + sprayed);
    assert.ok(peakEnergy > .05, 'the crater rings the frame');
    const stats = sim.stats();
    assert.equal(stats.bubbleBursts, 1);
    assert.equal(JSON.stringify(stats.bubbleStageEntries), JSON.stringify({ nucleate: 1, grow: 1, hold: 1, burst: 1, crater: 1 }));
    assert.equal(stats.activeBubbles, 0);
    // The burst is reported once, at the dome, sized by the bubble; spray and the crater make no event.
    const burstEvents = sim.takeEvents();
    assert.equal(burstEvents.length, 1);
    assert.equal(burstEvents[0].type, 'burst');
    assert.equal(burstEvents[0].base, views.burst[0].base);
    assert.ok(Math.abs(burstEvents[0].x - views.burst[0].x) < 1e-6 && burstEvents[0].y > 120 && burstEvents[0].y < 600);
    assert.equal(stats.eventCount, 1);
    const popBase = burstEvents[0].base;
    assert.equal(slime.soundCue(burstEvents[0]).variant, popBase < 6 ? 'small' : popBase < 9 ? 'medium' : 'large');
    assert.equal(sim.takeEvents().length, 0, 'events are handed over once');
    run(sim, wins, 5);
    assert.equal(sim.stats().rippleEnergy, 0, 'the ripple decays to rest');
  }

  // Ripple wave: an impulse rises, travels and decays; the radius table follows it.
  {
    const sim = createSim({ motion: true, seed: 3 });
    const wins = [windowA()];
    run(sim, wins, 1);
    const surface = sim.surfaces.get('a');
    assert.equal(sim.stats().rippleEnergy, 0);
    sim.rippleImpulse(surface, 600, 3, 20);
    const energy0 = (frame(sim, wins), sim.stats().rippleEnergy);
    assert.ok(energy0 > .5, 'impulse energy ' + energy0);
    run(sim, wins, .4);
    assert.ok(Math.max(...surface.ripple.map(Math.abs)) < 3, 'the bump spreads');
    run(sim, wins, 4);
    assert.ok(sim.stats().rippleEnergy < .05, 'energy decays: ' + sim.stats().rippleEnergy);
  }

  // Caps: per window and global, spray pool, free drop pool.
  {
    const sim = createSim({ motion: true, seed: 5 });
    const wins = [windowA(), windowB(), windowC()];
    run(sim, wins, 2);
    let maxSpray = 0, maxActive = 0, maxPerWindow = 0, spawned = 0;
    for (let i = 0; i < 60 * 14; i++) {
      frame(sim, wins);
      if (i % 12 === 0) for (const win of wins) if (sim.spawnBubble({ windowId: win.id, fast: true })) spawned++;
      const stats = sim.stats();
      maxSpray = Math.max(maxSpray, stats.activeSpray);
      maxActive = Math.max(maxActive, stats.activeBubbles);
      for (const win of sim.scene().windows) maxPerWindow = Math.max(maxPerWindow, win.bubbles.length);
    }
    assert.ok(spawned > 6, 'bubbles were spawned: ' + spawned);
    assert.ok(maxActive <= 5 && maxPerWindow <= 2 && maxSpray <= 24, 'caps ' + [maxActive, maxPerWindow, maxSpray]);
    // Nobody drained the events: the queue keeps the newest 12, and only bursts made events.
    const undrained = sim.takeEvents();
    assert.ok(undrained.length > 0 && undrained.length <= 12, 'bounded event queue: ' + undrained.length);
    assert.ok(undrained.every(event => event.type === 'burst'));
    assert.ok(sim.stats().eventCount > 12 && sim.stats().eventCount <= sim.stats().bubbleBursts, 'events ' + sim.stats().eventCount + ' for ' + sim.stats().bubbleBursts + ' bursts');
    for (let i = 0; i < 100; i++) sim.addDrop(20 + i, 10, 4, 0, 0, 5);
    assert.equal(sim.stats().activeDrops, 72);
    assert.ok(sim.stats().dropCount >= 100);
    const sceneDrops = sim.scene().drops.length;
    assert.ok(sceneDrops <= 96, 'scene drops ' + sceneDrops);
    const [min, max] = radiusRange(sim);
    assert.ok(min >= 10 - 1e-6 && max <= constants.MAX_GEL_RADIUS + 1e-6, 'gel radius stays bounded: ' + [min, max]);
  }

  // Strand: press on the gel, pull away, thin, bead, snap; release and timeout also snap.
  {
    const sim = createSim({ motion: true, seed: 9 });
    const wins = [windowA()];
    run(sim, wins, .5);
    const downAt = { x: 500, y: 514 };
    assert.equal(sim.pointerDown(downAt.x - 2000, downAt.y, sim.clock), null, 'a press outside any gel is ignored');
    const hit = sim.pointerDown(downAt.x, downAt.y, sim.clock);
    assert.ok(hit && hit.id === 'a', 'the press lands on the gel');
    assert.equal(sim.stats().pokeCount, 1);
    let pulledAt = -1, beadedAt = -1, lastMid = Infinity;
    const dropsBefore = sim.stats().dropCount;
    for (let i = 0; i < 90 && sim.stats().strandSnaps === 0; i++) {
      sim.pointerMove(downAt.x, downAt.y + 6 + i * 3.4, sim.clock, 1);
      frame(sim, wins);
      const strand = sim.scene().windows[0].strands[0];
      if (strand) {
        if (pulledAt < 0) pulledAt = i;
        assert.ok(strand.mid <= lastMid + 1e-9, 'the thread only thins');
        lastMid = strand.mid;
        if (strand.beads && beadedAt < 0) { beadedAt = i; assert.ok(strand.mid < 1.6 && strand.beads >= 2 && strand.beads <= 4); }
      }
    }
    const stats = sim.stats();
    assert.equal(stats.strandCount, 1);
    assert.equal(stats.strandSnaps, 1, 'snaps beyond 170 px');
    // The snap is reported once, from the middle of the thread, as a large and strong slime.snap.
    const snapEvents = sim.takeEvents().filter(event => event.type === 'snap');
    assert.equal(snapEvents.length, 1);
    assert.ok(snapEvents[0].length > 170 - 1e-6 && snapEvents[0].x > 300 && snapEvents[0].x < 700 && snapEvents[0].y > downAt.y, 'snap event ' + JSON.stringify(snapEvents[0]));
    const snapCue = slime.soundCue(snapEvents[0]);
    assert.equal(snapCue.event + ':' + snapCue.variant, 'slime.snap:large');
    assert.ok(snapCue.strength > .95);
    assert.ok(pulledAt >= 0 && beadedAt > pulledAt, 'pulled, then beaded: ' + [pulledAt, beadedAt]);
    assert.ok(stats.dropCount - dropsBefore >= 2, 'tip drop plus satellites');
    assert.ok(sim.strand && sim.strand.state === 'recoil', 'the base recoils');
    run(sim, wins, .4);
    assert.equal(sim.strand, null);
    assert.equal(sim.stats().activeStrands, 0);
    const [min] = radiusRange(sim);
    assert.ok(min >= 10 - 1e-6);

    // release snaps a pulled thread, a plain click leaves none behind
    sim.pointerDown(downAt.x, downAt.y, sim.clock);
    sim.pointerUp();
    assert.equal(sim.strand, null);
    sim.pointerDown(downAt.x, downAt.y, sim.clock);
    for (let i = 0; i < 20; i++) { sim.pointerMove(downAt.x, downAt.y + 60, sim.clock, 1); frame(sim, wins); }
    assert.equal(sim.stats().strandCount, 2);
    assert.ok(sim.strand.state === 'pulled' && sim.strand.length < 100);
    sim.pointerUp();
    assert.equal(sim.stats().strandSnaps, 2, 'release snaps');
    const releaseSnaps = sim.takeEvents().filter(event => event.type === 'snap');
    assert.equal(releaseSnaps.length, 1);
    assert.ok(releaseSnaps[0].length < 100 && slime.soundCue(releaseSnaps[0]).variant !== 'large', 'a short thread sounds smaller');
    run(sim, wins, .4);

    // a held thread gives way after 2.5 s
    sim.pointerDown(downAt.x, downAt.y, sim.clock);
    let held = 0;
    for (let i = 0; i < 60 * 4 && sim.stats().strandSnaps < 3; i++) { sim.pointerMove(downAt.x, downAt.y + 60, sim.clock, 1); frame(sim, wins); held += 1 / 60; }
    assert.equal(sim.stats().strandSnaps, 3);
    assert.ok(held > 2.3 && held < 3.1, 'held ' + held.toFixed(2));
    // a button that is no longer down ends the press
    run(sim, wins, .4);
    sim.pointerDown(downAt.x, downAt.y, sim.clock);
    sim.pointerMove(downAt.x, downAt.y + 50, sim.clock, 0);
    assert.equal(sim.strand, null);
  }

  // Drops: merge into another window's gel, splat on the taskbar edge, fade after 2-4 s.
  {
    const sim = createSim({ motion: true, seed: 2 });
    const wins = [windowA()];
    run(sim, wins, .3);
    const absorbedBefore = sim.stats().absorbedDrops;
    const falling = sim.addDrop(500, 120, 5, 0, 0, 6);
    run(sim, wins, 1.2);
    assert.equal(sim.stats().absorbedDrops, absorbedBefore + 1, 'the drop merged into the window gel');
    assert.ok(!sim.drops.includes(falling));
    // Without windows there are no periodic drips: the splat is the only thing on the taskbar edge.
    const quiet = createSim({ motion: true, seed: 2 });
    run(quiet, [], .2);
    const landing = quiet.addDrop(120, 560, 6, 0, 0, 6);
    run(quiet, [], 1.5);
    assert.ok(!quiet.drops.includes(landing));
    assert.equal(quiet.stats().splatCount, 1);
    assert.equal(quiet.stats().activeSplats, 1);
    const splat = quiet.scene().splats[0];
    assert.ok(splat.spread > 0 && splat.alpha === 1 && splat.y === 662);
    run(quiet, [], 4.2);
    assert.equal(quiet.stats().activeSplats, 0, 'the splat fades away');
  }

  // Window inertia: a quick drag stop flings droplets, nodes stay bounded, the radius never drops below the minimum.
  {
    const sim = createSim({ motion: true, seed: 4 });
    const wins = [windowA()];
    run(sim, wins, 1.2);
    const dropsBefore = sim.stats().dropCount;
    for (let i = 0; i < 20; i++) {
      wins[0].rect.x += 14;
      sim.windowEvent({ id: 'a', phase: 'drag', rect: { ...wins[0].rect }, velocity: { x: 840, y: 0 } }, sim.clock);
      frame(sim, wins);
      assert.ok(radiusRange(sim)[0] >= 10 - 1e-6);
    }
    sim.windowEvent({ id: 'a', phase: 'drag-end', rect: { ...wins[0].rect }, velocity: { x: 840, y: 0 } }, sim.clock);
    run(sim, wins, 1, () => assert.ok(sim.stats().currentMaxDisplacement <= 18));
    assert.ok(sim.stats().dropCount - dropsBefore >= 2, 'a hard stop flings droplets');
  }

  // Pointer: a slow pointer near the gel makes it lean toward it, a fast one dents it where it crosses.
  {
    const still = createSim({ motion: true, seed: 12 });
    const near = createSim({ motion: true, seed: 12 });
    const wins = [windowA()];
    run(still, wins, 1);
    run(near, wins, 1);
    near.pointerMove(500, 530, near.clock, 0);
    run(near, wins, 1.4);
    run(still, wins, 1.4);
    const a = still.scene().windows[0].radius, b = near.scene().windows[0].radius;
    let lean = 0;
    for (let k = 0; k < a.length; k++) lean = Math.max(lean, b[k] - a[k]);
    assert.ok(lean >= 3 && lean <= 16, 'the gel leans toward a slow pointer: ' + lean.toFixed(2));
    // Once the pointer is gone the gel settles back to where an undisturbed one is.
    near.pointerMove(1100, 90, near.clock, 0);
    run(near, wins, 3);
    run(still, wins, 3);
    const c = near.scene().windows[0].radius, d = still.scene().windows[0].radius;
    let rest = 0;
    for (let k = 0; k < c.length; k++) rest = Math.max(rest, Math.abs(c[k] - d[k]));
    assert.ok(rest < 1.5, 'the lean fades again: ' + rest.toFixed(2));

    const fast = createSim({ motion: true, seed: 12 });
    run(fast, wins, 1);
    assert.equal(fast.stats().rippleEnergy, 0);
    for (let y = 600; y >= 470; y -= 25) { fast.pointerMove(500, y, fast.clock, 0); frame(fast, wins); }
    assert.ok(fast.stats().rippleEnergy > .1, 'a fast pointer dents the gel: ' + fast.stats().rippleEnergy);
    assert.ok(radiusRange(fast)[0] >= 10 - 1e-6);
  }

  // Open ooze: the gel starts as a thin meniscus ring and swells to full size.
  {
    const sim = createSim({ motion: true, seed: 6 });
    const wins = [windowA()];
    sim.windowEvent({ id: 'a', phase: 'open', rect: { ...wins[0].rect }, silent: false }, 0);
    frame(sim, wins, 1 / 60);
    const first = sim.scene().windows[0];
    assert.ok(first.grow < .2 && Math.max(...first.radius) < 12, 'starts thin: ' + Math.max(...first.radius));
    assert.ok(Math.min(...first.radius) >= 10 - 1e-6);
    run(sim, wins, 1.5);
    const last = sim.scene().windows[0];
    assert.equal(last.grow, 1);
    assert.ok(Math.max(...last.radius) > 20, 'full size: ' + Math.max(...last.radius));
  }

  // Static mode: deterministic, quiet, no bubbles, strands or pointer reactions.
  {
    const sim = createSim({ motion: false, seed: 1 });
    const other = createSim({ motion: false, seed: 99 });
    const wins = [windowA()];
    for (let i = 0; i < 5; i++) { frame(sim, wins, 0); frame(other, wins, 0); }
    const a = sim.scene().windows[0], b = other.scene().windows[0];
    assert.deepEqual(Array.from(a.radius), Array.from(b.radius));
    assert.ok(a.bubbles.length <= 1 && a.strands.length === 0);
    assert.equal(sim.stats().activeBubbles, 0);
    assert.equal(sim.spawnBubble({ windowId: 'a' }), null);
    assert.equal(sim.pointerDown(500, 514, 0), null);
    assert.equal(sim.poke(500, 514), null);
    assert.equal(sim.stats().dropCount, 0);
    assert.equal(sim.stats().eventCount, 0);
    assert.equal(sim.takeEvents().length, 0, 'the still gel makes no sound');
    assert.equal(sim.stats().surfaceNodeCount, 32);
    const [min, max] = radiusRange(sim);
    assert.ok(min >= 10 - 1e-6 && max < 40);
  }
}

function testPaperTheatre() {
  const context = { window: {} };
  vm.createContext(context);
  // Pure parts in bundle order (scripts/build-ui-bundles.js).
  for (const part of ['plan', 'shaders', 'brush', 'cast', 'band', 'gags', 'scene']) vm.runInContext(read('ui/js/desktop/theme-fx/paper-theatre-' + part + '.js'), context);
  const { AuraPaperTheatrePlan: plans, AuraPaperTheatreBrush: brushes, AuraPaperTheatreCast: cast, AuraPaperTheatreBand: band, AuraPaperTheatreGags: gags, AuraPaperTheatre: theatre, AuraPaperTheatreShaders: shaders } = context.window;
  const atlas = JSON.parse(read('ui/img/themes/paper-theatre/atlas.json'));

  // Screens of every shape: wide desktops, small laptops, upright tablets and phones, with one to three icon columns.
  for (const [width, height, floor, left] of [[1920, 1080, 993, 100], [1920, 1080, 993, 230], [1600, 900, 813, 190], [1366, 768, 681, 280], [1280, 720, 633, 100], [1024, 768, 681, 100], [820, 1180, 1093, 100], [390, 844, 757, 190], [2560, 1440, 1353, 190], [3440, 1440, 1353, 190]]) {
    const plan = plans.create(width, height, floor, left), name = width + 'x' + height + '/' + left;
    for (const id of ['professor', 'sky', 'piano', 'octopus']) assert.ok(plan[id].x > 0 && plan[id].x < plan.W && plan[id].y > 0 && plan[id].y < plan.H, name + ': ' + id + ' stands beside the stage');
    assert.ok(plan.L * plan.u <= Math.max(left, width * .3) + 1 && plan.F * plan.u <= height, name + ': stage behind the icons');

    // Every incident, every state of the figures: only known pictures, no broken number and room left in the buffer.
    const brush = brushes.create(atlas), unknown = new Set(), draw = brush.sprite;
    const b = { ...brush, sprite(id, ...rest) { if (!atlas.sprites[id]) unknown.add(id); return draw(id, ...rest); } };
    const NEVER = -999, state = { at: { professor: NEVER, sky: NEVER, foot: NEVER, cow: NEVER, octopus: NEVER, moustache: NEVER, thump: NEVER, lent: NEVER }, count: { professor: 0 }, troupe: [], scared: {}, eyes: [], boxes: {}, walkers: [], look: [300, 200], pointer: null, unread: 0, online: true, windows: 0, sun: true, dt: .03, still: false, gag: null };
    const frame = (t, more = {}) => {
      Object.assign(state, more); b.begin();
      const gag = gags.draw(b, plan, state, t); if (gag) gag();
      cast.drawSky(b, plan, state, t); cast.ropeAct(b, plan, state, t); band.drawHills(b, plan); cast.drawFoot(b, plan, state, t); cast.drawProfessor(b, plan, state, t);
      band.drawBand(b, plan, state, t); cast.drawEyes(b, plan, state, t, .03, state.still); band.drawParade(b, plan, state, t); band.drawMoustache(b, plan, state, t);
      const used = b.quads();
      assert.ok(used > 40 && used < brushes.QUADS * .8, name + ': ' + used + ' cut-outs at ' + t);
      for (let i = 0; i < used * 4 * brushes.FLOATS; i++) if (!Number.isFinite(b.data[i])) assert.fail(name + ': broken number at ' + t);
    };
    const played = new Set();
    for (let t = 2; t < 240; t += 1.7) { frame(t, { sun: t % 60 < 30, unread: t % 50 < 10 ? 2 : 0, online: t % 40 > 5, windows: Math.floor(t) % 9 }); if (state.playing) played.add(state.playing); }
    assert.deepEqual([...played].sort(), [...gags.names].sort(), name + ': every incident has its turn');
    for (const id of Object.keys(state.at)) { state.at[id] = 500; for (const q of [.05, .4, 1.1, 2.6, 5]) frame(500 + q); state.at[id] = NEVER; }
    assert.deepEqual([...unknown], [], name + ': pictures that the sheet does not have');
    for (const id of ['professor', 'sky', 'octopus', 'moustache', 'cow', 'foot', 'eye0']) assert.ok(state.boxes[id] && state.boxes[id].every(Number.isFinite) && state.boxes[id][2] > 0 && state.boxes[id][3] > 0, name + ': ' + id + ' does not answer');
  }

  assert.ok(theatre.nightAt(0) === 1 && theatre.nightAt(12) === 0 && theatre.nightAt(24) === 1, 'midnight and noon');
  for (let hour = .05, prev = 1; hour <= 24.0001; hour += .05) { const next = theatre.nightAt(Math.min(24, hour)); assert.ok(Math.abs(next - prev) < .05, 'the night jumps at ' + hour.toFixed(2)); prev = next; }
  for (const source of [shaders.FULL, shaders.BACKDROP, shaders.SPRITE_VS, shaders.SPRITE]) assert.match(source, /^#version 300 es/, 'WebGL2 shader');
}

function testGigerDock() {
  const context = { window: {} };
  vm.createContext(context);
  for (const part of ['shaders', 'scene']) vm.runInContext(read('ui/js/desktop/theme-fx/giger-dock-' + part + '.js'), context);
  const { AuraGigerDock: dock, AuraGigerDockShaders: shaders } = context.window, folder = 'ui/img/themes/giger-dock/';
  for (const [name, source] of Object.entries(shaders)) assert.match(source, /^#version 300 es/, name + ': WebGL2 shader');

  // The light of the day flows through midnight and never jumps.
  const flat = mood => Object.values(mood).flat();
  assert.deepEqual(flat(dock.moodAt(0)), flat(dock.moodAt(24)), 'midnight joins');
  for (let hour = .05, before = flat(dock.moodAt(0)); hour <= 24.0001; hour += .05) {
    const now = flat(dock.moodAt(Math.min(24, hour)));
    now.forEach((v, i) => assert.ok(Number.isFinite(v) && v >= 0 && Math.abs(v - before[i]) < .12, 'the light jumps at ' + hour.toFixed(2)));
    before = now;
  }
  const sun = mood => [mood.l, mood.r].map(c => c[0] + c[1] + c[2]);
  assert.ok(sun(dock.moodAt(9))[0] > 2 && sun(dock.moodAt(9))[1] === 0 && sun(dock.moodAt(16))[1] > 2 && sun(dock.moodAt(16))[0] === 0, 'the sun wanders from the left to the right windows');
  assert.ok(dock.moodAt(23).amber > dock.moodAt(13).amber, 'the lamps burn brighter at night');

  // The hoses hang on the glider in every pose: whole curves, upright frames, no break between two points.
  const info = JSON.parse(read(folder + 'scene.json'));
  for (const [lift, spin] of [[[0, 0, 0], [0, 0, 0]], [[.3, .1, -.5], [.12, -.08, .15]], [[-.3, -.1, .5], [-.12, .08, -.15]]]) {
    const model = dock.pose(info.craft.rest, lift, spin), out = new Float32Array(dock.points * 12 * 4);
    dock.hoses.forEach((hose, row) => {
      const length = dock.hoseCurve(model, hose, [.4, -.4, .3], out, row), at = (k, i) => out.subarray(((row * 3 + k) * dock.points + i) * 4, ((row * 3 + k) * dock.points + i) * 4 + 3);
      const apart = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
      assert.ok(length > 4 && length < 20, 'hose ' + row + ' is ' + length + ' m long');
      assert.ok(apart(at(0, dock.points - 1), hose.base) < .01, 'hose ' + row + ' leaves its base');
      for (let i = 0; i < dock.points; i++) {
        const up = at(1, i), along = at(2, i);
        assert.ok(Math.abs(dot(up, up) - 1) < 1e-3 && Math.abs(dot(along, along) - 1) < 1e-3 && Math.abs(dot(up, along)) < 1e-3, 'hose ' + row + ' is twisted at ' + i);
        if (i) assert.ok(Math.abs(apart(at(0, i), at(0, i - 1)) - length / (dock.points - 1)) < length * .01, 'hose ' + row + ' breaks at ' + i);
      }
    });
  }

  // Mesh and pictures belong to one build.
  const mesh = readFileSync(path.join(root, folder, 'craft.bin')), c = info.craft, points = c.parts.reduce((n, p) => n + p.points, 0), corners = c.parts.reduce((n, p) => n + p.count, 0);
  assert.equal(c.vertexBytes, points * c.stride);
  assert.equal(mesh.length, c.vertexBytes + corners * 2);
  const index = new Uint16Array(mesh.buffer.slice(mesh.byteOffset + c.vertexBytes, mesh.byteOffset + mesh.length));
  for (const p of c.parts) assert.ok(index.subarray(p.first, p.first + p.count).every(i => i < p.points), p.name + ': a corner without a point');
  const have = new Set(readdirSync(path.join(root, folder)));
  for (const light of ['sunL', 'sunR', 'key', 'fill', 'amber']) for (const name of ['env-' + light, ...['wide', 'tall'].flatMap(k => [k + '-hall-' + light, k + '-mirror-' + light, k + '-data', k + '-normal'])]) assert.ok(have.has(name + '.webp'), 'missing picture ' + name);
  assert.ok(info.views.wide && info.views.tall && Object.keys(info.top).length === 5 && Object.keys(c.peak).length === 5);
}

function testNightSketchbook() {
  const context = { window: {} };
  vm.createContext(context);
  // Pure parts in bundle order (scripts/build-ui-bundles.js).
  for (const part of ['layout', 'shaders', 'creatures', 'machine', 'scene']) vm.runInContext(read('ui/js/desktop/theme-fx/night-sketchbook-' + part + '.js'), context);
  const { AuraNightSketchbookPlan: plans, AuraNightSketchbookMachine: machines, AuraNightSketchbookCreatures: creatures, AuraNightSketchbook: sketchbook, AuraNightSketchbookShaders: shaders } = context.window;
  const atlas = JSON.parse(read('ui/img/themes/night-sketchbook/atlas.json'));

  // Windows of every shape: wide desktops, small laptops, upright tablets and narrow panes, with one to three icon columns.
  for (const [width, height, floor, left] of [[1920, 1080, 1016, 100], [1920, 1080, 1016, 190], [1600, 900, 836, 100], [1366, 768, 704, 280], [1280, 720, 656, 100], [1024, 768, 704, 100], [820, 1180, 1116, 100], [700, 620, 556, 90], [540, 1080, 1016, 90], [2560, 1440, 1376, 100], [3440, 1440, 1376, 190]]) {
    const plan = plans.create(width, height, floor, left), name = width + 'x' + height + '/' + left, main = plan.main;
    const inside = (x, y, what) => assert.ok(Number.isFinite(x) && Number.isFinite(y) && x >= -60 && x <= plan.W + 20 && y >= -10 && y <= plan.H + 10, name + ': ' + what + ' lies outside of the sheet at ' + x + '/' + y);
    for (const line of plan.wires) line.points.forEach(([x, y]) => inside(x, y, line.style));
    for (const [id, part] of Object.entries(plan.parts)) if (part && Number.isFinite(part.x)) inside(part.x, part.y, id);
    for (const part of plan.symbols) inside(part.x, part.y, part.name);
    assert.ok(main.length > 900 && main.hidden.every(([a, b]) => b > a && a >= 0 && b <= main.length + .01), name + ': gaps of the wire');
    main.points.slice(1).forEach(([x, y], i) => assert.ok(Math.hypot(x - main.points[i][0], y - main.points[i][1]) < main.length / 2, name + ': jump in the wire'));
    if (!plan.slim) assert.ok(Math.hypot(main.points[0][0] - plan.parts.battery.x, main.points[0][1] - plan.parts.battery.y) < 100 && plan.L > left / plan.u, name + ': the circuit starts at the battery beside the desktop icons');
    // Components of one run keep their distance, and every fixed text of the machine is known to the languages.
    const row = [...plan.symbols.filter(part => !part.vertical), ...(plan.parts.row || [])].sort((a, b) => a.y - b.y || a.x - b.x);
    row.slice(1).forEach((part, i) => assert.ok(part.y !== row[i].y || part.x - part.w / 2 - row[i].x - row[i].w / 2 > 20, name + ': ' + part.name + ' touches ' + row[i].name));
    const words = JSON.parse(read('ui/lang/desktop/en.json'));
    for (const { key } of plan.texts) if (key) assert.ok(words['desktop.dreams_note_' + key], name + ': no text for the note ' + key);
    // The opening shows everything exactly once: moments stay within the drawing time.
    for (const [x, y] of [[plan.L, 60], [plan.R, plan.F - 60], [plan.W / 2, plan.F / 2]]) { const at = plan.moment(x, y); assert.ok(at >= 0 && at <= .84, name + ': moment ' + at); }

    // The machine draws only known pictures, answers a press and keeps its state when the window changes its size.
    const machine = machines.create(plan), seen = new Set();
    const brush = new Proxy({ born: 1 }, { get: (target, key) => (key === 'sprite' ? id => seen.add(id) : key in target ? target[key] : () => {}), set: (target, key, value) => { target[key] = value; return true; } });
    const moment = (t, more = {}) => ({ t, dt: .03, day: t % 86400, date: new Date(2026, 11, 31), night: 1, reveal: 1, unread: 0, online: true, frozen: false, ...more });
    for (const t of [0, 7, 66.4, 400, 3600, 86399]) for (const night of [0, 1]) machine.draw(brush, moment(t, { night, unread: 1 }));
    for (const id of seen) assert.ok(atlas.sprites[id], name + ': the sheet has no picture ' + id);
    const { spots } = machine.inspect();
    for (const spot of spots) assert.ok(machine.hit(spot.x, spot.y), name + ': ' + spot.id + ' does not answer');
    assert.equal(machine.hit(plan.W * .5, -200), '', 'the bare sheet has no part');
    const toggle = spots.find(spot => spot.id === 'bulb' || spot.id === 'switch');
    if (toggle) {
      machine.poke(toggle.id, 10);
      const next = machines.create(plan); next.adopt(machine);
      assert.ok(!machine.inspect().on && !next.inspect().on, name + ': the current stays off after a new layout');
    }
  }
  assert.ok(plans.create(1600, 900, 836, 100).parts.gopher && plans.create(540, 1080, 1016, 90).parts.flower, 'the gopher cranks on a desktop, an upright sheet keeps the flower');

  // The paper is dark all day, darkest at night, without a jump at any minute.
  assert.ok(sketchbook.moodAt(0).night === 1 && sketchbook.moodAt(12).night < .1, 'night and noon');
  let prev = sketchbook.moodAt(0);
  for (let hour = .05; hour <= 24.0001; hour += .05) {
    const next = sketchbook.moodAt(Math.min(24, hour));
    for (const key of Object.keys(next)) [].concat(next[key]).forEach((v, i) => assert.ok(Number.isFinite(v) && Math.abs(v - [].concat(prev[key])[i]) < .05, key + ' jumps at ' + hour.toFixed(2)));
    prev = next;
  }
  assert.equal(JSON.stringify(sketchbook.moodAt(24)), JSON.stringify(sketchbook.moodAt(0)), 'midnight is seamless');
  assert.ok(creatures.count(0) >= 0 && [0, 9, 4321, 86399].every(day => creatures.count(day) >= 0 && creatures.count(day) <= 101), 'the counter stays on its scale');
  for (const source of [shaders.FULL, shaders.PAPER, shaders.SPRITE_VS, shaders.SPRITE]) assert.match(source, /^#version 300 es/, 'WebGL2 shader');
}

function testVoxelHarbour() {
  const context = { window: {} };
  vm.createContext(context);
  // Pure parts in bundle order (scripts/build-ui-bundles.js).
  for (const part of ['voxel-harbour-shaders', 'voxel-harbour-scene', 'voxel-harbour-blocks']) vm.runInContext(read('ui/js/desktop/theme-fx/' + part + '.js'), context);
  const { AuraVoxelHarbour: harbour, AuraVoxelHarbourBlocks: blocks, AuraVoxelHarbourShaders: shaders } = context.window;

  assert.equal(harbour.moodAt(12).dusk, 0, 'no lanterns at noon');
  assert.equal(harbour.moodAt(23).dusk, 1, 'lanterns at night');
  assert.ok(harbour.moodAt(0).stars === 1 && harbour.moodAt(12).stars === 0, 'stars only at night');
  assert.ok(harbour.moodAt(18).c[0] > harbour.moodAt(18).c[2] * 3, 'the evening sun is golden');
  let prev = harbour.moodAt(0);
  for (let hour = .05; hour <= 24.0001; hour += .05) {
    const next = harbour.moodAt(Math.min(24, hour));
    for (const key of Object.keys(next)) {
      const a = [].concat(prev[key]), b = [].concat(next[key]);
      b.forEach((v, i) => assert.ok(Number.isFinite(v) && Math.abs(v - a[i]) < .32, key + ' jumps at ' + hour.toFixed(2)));
    }
    prev = next;
  }
  assert.equal(JSON.stringify(harbour.moodAt(24)), JSON.stringify(harbour.moodAt(0)), 'midnight is seamless');

  // A boat comes from beyond the edge of the picture; its other end lies beyond the edge or behind the city.
  for (const lane of harbour.lanes) {
    const outside = [lane.from, lane.to].filter(([x, y]) => harbour.project(x + lane.half, y, 0)[0] < .02 || harbour.project(x - lane.half, y, 0)[0] > .98);
    assert.ok(outside.length >= 1, lane.sheet + ' never leaves the picture');
  }
  assert.ok(blocks.max > 0 && blocks.max <= 500, 'bounded blocks');
  for (const [name, source] of Object.entries(shaders)) if (typeof source === 'string' && /void main/.test(source)) assert.match(source, /^#version 300 es/, name + ' is a WebGL2 shader');
}

// The Orbit stage is DOM-free: camera, hit test, rings, ring ice, sky and flight plan run in plain Node.
async function testOrbitStage() {
  const context = { window: {} };
  vm.createContext(context);
  vm.runInContext(read('ui/js/desktop/theme-fx/orbit-stage.js'), context);
  const S = context.window.AuraOrbitStage, plain = value => JSON.parse(JSON.stringify(value));
  assert.ok(S, 'the stage attaches its global');

  // The composition: on wide screens the planet stands at the right edge and the station left of it, clear of its limb.
  for (const [width, height] of [[1280, 720], [1920, 1080], [2560, 1080], [820, 1180], [390, 844]]) {
    const v = S.view(width, height), wide = width > height;
    assert.ok(v.cx >= width * .6 && v.cx - v.radius > (wide ? width * .3 : -v.radius), `planet at ${width}x${height}`);
    assert.ok(Math.hypot(v.station.x - v.cx, v.station.y - v.cy) > v.radius + v.station.size * .3, `the station clears the planet at ${width}x${height}`);
    assert.ok(v.station.x - v.station.size * .5 > -1 && v.station.y - v.station.size * .5 > -height * .06, `the station stays in the picture at ${width}x${height}`);
    // Hit test and projection agree.
    const hit = S.pick(v, v.cx - v.radius * .3, v.cy - v.radius * .3), back = S.project(v, plain(hit.point));
    assert.equal(hit.kind, 'planet');
    assert.ok(Math.hypot(back.x - (v.cx - v.radius * .3), back.y - (v.cy - v.radius * .3)) < 1, 'project undoes pick');
  }
  const v = S.view(1920, 1080);
  assert.equal(S.pick(v, 420, 640).kind, 'sky');
  assert.equal(S.pick(v, 300, 940).kind, 'rings');

  const rings = S.rings(1024);
  assert.equal(rings.length, 4096);
  const density = r => rings[Math.round((r - S.constants.RING_IN) / (S.constants.RING_OUT - S.constants.RING_IN) * 1024) * 4 + 3];
  assert.ok(density(1.9) > 150 && density(2.05) < 40, 'a wide gap divides the rings');
  assert.deepEqual(plain(Array.from(S.rings(64))), plain(Array.from(S.rings(64))), 'the rings are the same on every start');

  const grains = S.grains(3000);
  for (let i = 5; i < grains.length; i += 5) assert.ok(grains[i + 3] >= grains[i - 2], 'the ice is sorted by size, so a lower quality can drop the end');
  assert.ok(grains[grains.length - 2] <= .0085 + 1e-6, 'no piece of ice fills the picture');
  assert.ok(S.drift(1.4) > S.drift(2.1), 'inner ice overtakes outer ice');

  const cycle = S.constants.COURIER_CYCLE;
  assert.equal(S.courier(2).docked, true);
  assert.equal(S.courier(cycle * .4).docked, false);
  assert.deepEqual(plain(S.courier(cycle * .4)), plain(S.courier(cycle * 1.4)), 'the flight repeats');
  let previous = null;
  for (let t = 0; t < cycle; t += .1) {
    const at = plain(S.courier(t).at);
    if (previous) assert.ok(Math.hypot(...at.map((c, i) => c - previous[i])) < .12, `the courier jumps at ${t.toFixed(1)} s`);
    previous = at;
  }
}

// Detective: the selected revision belongs to the view, and a stale selection falls back to the
// newest known revision instead of leaving the export bar without a report (audit finding 4.2).
function testDetectiveRevisionSelectionSurvivesCaseSwitch() {
  const viewsSource = read('ui/js/desktop/apps/detective-views.js');
  const context = { Map, Set, String, Number, Date, JSON, URL, window: {} };
  vm.createContext(context);
  vm.runInContext(`${viewsSource}\nglobalThis.views = window.DetectiveViews;`, context);
  const views = context.views;
  assert.ok(views && typeof views.chosenReport === 'function', 'views expose the revision helpers');

  const fresh = { reports: [{ revision: 1, title: 'fresh' }] };
  assert.equal(views.chosenReport(fresh, 0, [], null).revision, 1, 'no selection picks the newest');
  assert.equal(views.chosenReport(fresh, 3, [], null).revision, 1, 'a stale revision falls back to the newest');
  assert.equal(views.chosenReport({ reports: [] }, 3, [], null), undefined, 'no reports yield no selection');

  const history = [{ revision: 1 }, { revision: 2 }];
  const current = { reports: [{ revision: 3 }] };
  assert.equal(views.chosenReport(current, 2, history, null).revision, 2, 'an archived revision is found');
  const selected = { revision: 2, title: 'pinned' };
  assert.equal(views.chosenReport(current, 2, history, selected).title, 'pinned', 'the pinned report wins');
  assert.deepEqual(Array.from(views.knownReports(current, history, null), report => report.revision), [1, 2, 3]);
  assert.deepEqual(Array.from(views.knownReports(current, history, selected), report => report.revision), [1, 2, 3]);

  const app = read('ui/js/desktop/apps/detective.js');
  assert.match(app, /state\.revision = 0;\s*viewGeneration\+\+/, 'resetArchive owns the revision reset');
  assert.match(app, /const chosenReport = \(\) => v\.chosenReport\(state\.current, state\.revision, history, selectedReport\)/);
  assert.match(app, /const knownReports = \(\) => v\.knownReports\(state\.current, history, selectedReport\)/);
  assert.match(app, /const revisions = knownReports\(\), chosen = chosenReport\(\) \|\| revisions\.at\(-1\)/);
  assert.match(app, /state\.tab = 'report';/, 'a created case opens on the report tab');
}

// Detective: Start/Continue needs an idempotency key on plain-HTTP LAN installs too, where
// crypto.randomUUID does not exist (audit finding 4.10).
function testDetectiveIdempotencyKeyWithoutSecureContext() {
  const source = read('ui/js/desktop/apps/detective.js');
  const helper = sourceBetween(source, 'const key = () =>', 'function render(');
  const build = cryptoObject => {
    const context = { window: { crypto: cryptoObject }, Uint8Array, Math, Array, String, Number };
    vm.createContext(context);
    vm.runInContext(`${helper}; globalThis.key = key;`, context);
    return context.key();
  };

  assert.equal(build({ randomUUID: () => 'uuid-1' }), 'uuid-1', 'a secure context keeps randomUUID');
  const supplied = build({ getRandomValues: bytes => { bytes.fill(0xab); return bytes; } });
  assert.equal(supplied, 'ab'.repeat(16), 'the fallback uses getRandomValues');
  const insecure = build(undefined);
  assert.match(insecure, /^[0-9a-f]{32}$/, 'a missing crypto object still yields a hex id');
  assert.ok(insecure.length <= 128, 'the key fits the server limit');
  assert.notEqual(build(undefined), build(undefined), 'fallback keys differ');
  assert.match(source, /typeof c\.randomUUID === 'function'/, 'randomUUID is no longer called unguarded');
}

// Detective: Stop is a server state write and must not wait for a research runner, while a
// disabled integration still hides it (audit finding 4.6).
function testDetectiveStopFollowsEnabledNotReady() {
  const viewsSource = read('ui/js/desktop/apps/detective-views.js');
  const context = { Map, Set, String, Number, Date, JSON, URL, window: {} };
  vm.createContext(context);
  vm.runInContext(`${viewsSource}\nglobalThis.views = window.DetectiveViews;`, context);
  const views = context.views;

  assert.equal(views.canStop({ enabled: true, ready: false }), true, 'ready is not required');
  assert.equal(views.canStop({ enabled: true, ready: true }), true);
  assert.equal(views.canStop({ enabled: false, ready: true }), false, 'a disabled integration hides Stop');
  assert.equal(views.canStop(undefined), false, 'missing capabilities stay closed');

  const app = read('ui/js/desktop/apps/detective.js');
  assert.match(app, /const canStop = v\.canStop\(caps\)/);
  assert.doesNotMatch(app, /const canStop = !!caps\.enabled && !!caps\.ready/);
  assert.match(app, /const blockText = \(\) => \{/, 'the block reason is derived at render time');
  assert.match(app, /caps\.initialization_error\) return/, 'a store failure wins over the generic block reason');
  assert.match(app, /tr\('block_' \+ reason\)/);
  assert.match(app, /role="status">\$\{e\(tr\('unavailable'\)\)\}/);
}

// Detective: the case payload carries source metadata only, so an opened disclosure
// fetches its text; an already-loaded excerpt renders inline (audit finding 4.3).
function testDetectiveSourceTextLoadsOnExpand() {
  const viewsSource = read('ui/js/desktop/apps/detective-views.js');
  const context = { Map, Set, String, Number, Date, JSON, URL, window: {} };
  vm.createContext(context);
  vm.runInContext(`${viewsSource}\nglobalThis.views = window.DetectiveViews;`, context);
  const views = context.views;
  const retrieved = new Date().toISOString();
  const pending = views.sources([{ id: 'src_1', title: 'T', url: 'https://example.org/1', status: 'read', retrieved_at: retrieved }], key => key);
  assert.match(pending, /<blockquote aria-busy="true">/, 'a pending excerpt is marked busy');
  const loaded = views.sources([{ id: 'src_1', title: 'T', url: 'https://example.org/1', status: 'read', excerpt: 'Recorded evidence', retrieved_at: retrieved }], key => key);
  assert.match(loaded, /<blockquote>Recorded evidence<\/blockquote>/);
  assert.doesNotMatch(loaded, /aria-busy/);

  const app = read('ui/js/desktop/apps/detective.js');
  assert.match(app, /host\.addEventListener\('toggle'/, 'opening a source triggers the fetch');
  assert.match(app, /excerpts\.clear\(\)/, 'a case switch drops the excerpt cache');
  assert.match(app, /'\/source\?id=' \+ encodeURIComponent\(id\)/);
}

// Detective: polling backs off when nothing is running, pauses while the window is
// hidden, and reads status plus events in one round trip (audit 4.1/4.18).
function testDetectivePollingBacksOffAndPauses() {
  const viewsSource = read('ui/js/desktop/apps/detective-views.js');
  const context = { Map, Set, String, Number, Date, JSON, URL, window: {} };
  vm.createContext(context);
  vm.runInContext(`${viewsSource}\nglobalThis.views = window.DetectiveViews;`, context);
  const views = context.views;
  for (const status of ['queued', 'running', 'waiting_for_user']) {
    assert.equal(views.pollDelay(status), 3000, `${status} polls every 3 s`);
  }
  for (const status of ['completed', 'partial', 'failed', 'draft', undefined]) {
    assert.equal(views.pollDelay(status), 10000, `${status} backs off to 10 s`);
  }

  const app = read('ui/js/desktop/apps/detective.js');
  assert.match(app, /'\/state\?after=' \+ after/, 'status and events share one request');
  assert.doesNotMatch(app, /\/live'/, 'the app no longer polls /live separately');
  assert.match(app, /if \(state\.disposed \|\| document\.hidden\) return;/, 'a hidden window does no work');
  assert.match(app, /addEventListener\('visibilitychange', onVisibility/, 'becoming visible polls at once');
  assert.match(app, /setTimeout\(poll, v\.pollDelay\(state\.current\?\.run\?\.status\)\)/);
}

// Detective: an API refusal shows a translated sentence for its code, and the export
// formats follow the PDF capability (audit 4.14).
function testDetectiveErrorsAndExportFormats() {
  const viewsSource = read('ui/js/desktop/apps/detective-views.js');
  const context = { Map, Set, String, Number, Date, JSON, URL, window: {} };
  vm.createContext(context);
  vm.runInContext(`${viewsSource}\nglobalThis.views = window.DetectiveViews;`, context);
  const views = context.views;
  const messages = {
    'desktop.detective_error': 'Something failed',
    'desktop.detective_error_budget_exhausted': 'Research budget is used up',
    'desktop.detective_error_pdf_unsupported_font': 'PDF cannot render this report',
  };
  // tr mirrors the app wrapper: a missing message returns the bare key.
  const tr = key => messages['desktop.detective_' + key] || key;
  assert.equal(views.errorText(tr, { body: { code: 'budget_exhausted', error: 'server text' } }), 'Research budget is used up');
  assert.equal(views.errorText(tr, { body: { code: 'pdf_unsupported_font', error: 'server text' } }), 'PDF cannot render this report');
  assert.equal(views.errorText(tr, { body: { code: 'brand_new_code', error: 'server text' } }), 'server text', 'unknown codes keep the server text');
  assert.equal(views.errorText(tr, { message: 'network down' }), 'network down');
  assert.equal(views.errorText(tr, {}), 'Something failed');

  assert.equal(views.formats().map(f => f.id).join(','), 'md,pdf,docx');
  assert.equal(views.formats({ pdf_scripts: true }).map(f => f.id).join(','), 'md,pdf,docx');
  const limited = views.formats({ pdf_scripts: false });
  assert.equal(limited.map(f => f.id).join(','), 'md,docx,pdf', 'Word comes first without full PDF script support');
  assert.equal(limited.find(f => f.id === 'pdf').hint, 'pdf_hint');
  assert.equal(limited.filter(f => f.hint).map(f => f.id).join(','), 'pdf', 'only the PDF link names the limit');

  const app = read('ui/js/desktop/apps/detective.js');
  assert.match(app, /state\.notice = v\.errorText\(tr, err\)/);
  assert.match(app, /const formats = v\.formats\(state\.caps\)/);
  assert.match(app, /aria-describedby="\$\{hintID\}"/);
}

// Detective: a provisional partial report never becomes the default revision, and an
// explicit selection still reaches it (audit 4.14).
function testDetectiveProvisionalRevisionStaysOutOfTheDefault() {
  const viewsSource = read('ui/js/desktop/apps/detective-views.js');
  const context = { Map, Set, String, Number, Date, JSON, URL, window: {} };
  vm.createContext(context);
  vm.runInContext(`${viewsSource}\nglobalThis.views = window.DetectiveViews;`, context);
  const views = context.views;
  const current = { latest_complete_revision: 3, reports: [{ revision: 3, partial: false }, { revision: 4, partial: true, provisional: true }] };
  assert.equal(views.chosenReport(current, 0, [], null).revision, 3, 'the last full report stays the default');
  assert.equal(views.chosenReport(current, 4, [], null).revision, 4, 'an explicit selection reaches the provisional revision');
  assert.equal(views.chosenReport({ reports: [{ revision: 2, partial: true, provisional: true }] }, 0, [], null).revision, 2, 'without a full report the provisional one is shown');

  const app = read('ui/js/desktop/apps/detective.js');
  assert.match(app, /function provisionalNotice\(\)/);
  assert.match(app, /tr\('provisional_notice'\)/);
  assert.match(app, /x\.provisional \? ' · ' \+ e\(tr\('provisional'\)\)/);
}

// Detective: token counts appear in the status line, the case list and the automatic
// panel; a zero usage renders nothing (audit 4.17).
function testDetectiveTokenCounts() {
  const viewsSource = read('ui/js/desktop/apps/detective-views.js');
  const context = { Map, Set, String, Number, Date, JSON, URL, window: {} };
  vm.createContext(context);
  vm.runInContext(`${viewsSource}\nglobalThis.views = window.DetectiveViews;`, context);
  const views = context.views;
  const labels = { tokens: 'Tokens', tokens_in: 'in', tokens_out: 'out', tokens_cached: 'cached' };
  const tr = key => labels[key] || key;
  assert.equal(views.tokenText({}, tr), '');
  assert.equal(views.tokenText({ prompt_tokens: 0, completion_tokens: 0 }, tr), '');
  const html = views.tokenText({ prompt_tokens: 1234, completion_tokens: 567 }, tr);
  assert.match(html, /Tokens:/);
  assert.match(html, /1[.,]?234/);
  assert.match(html, /567/);
  assert.doesNotMatch(html, /cached/);
  const cached = views.tokenText({ prompt_tokens: 10, completion_tokens: 5, cached_tokens: 89 }, tr);
  assert.match(cached, /cached/);
  assert.match(cached, /89/);

  const app = read('ui/js/desktop/apps/detective.js');
  assert.match(app, /v\.tokenText\(usage, tr\)/, 'the status line shows tokens');
  assert.match(app, /function caseTokens\(item\)/, 'the case list shows a token total');
  assert.match(app, /v\.autoStatus\(c\.auto_update, tr, c\.run\?\.usage\)/, 'the automatic panel shows the last run usage');
}

function testGameMakerWaitingPreviewKeepsJobAliveAndCatchesUpReload() {
  const listeners = new Map(), input = {}, button = {}, stop = {}, phaseLabel = {}, status = {};
  const nodes = new Map([
    ['[data-gm-change-form]', { querySelector: selector => selector === 'textarea' ? input : button }],
    ['[data-gm-job-banner]', { querySelector: () => phaseLabel }],
    ['[data-gm-phases]', {}], ['[data-gm-status]', status]
  ]);
  const context = {
    window: {}, EventSource: class { addEventListener(type, handler) { listeners.set(type, handler); } },
    refreshPreview(state) { state.reloads = (state.reloads || 0) + 1; },
    renderPlanCard() {}, rememberJobOutcome() {}, otherProjectBusy: () => false,
    renderProjectContext() {}, renderDrift() {}, syncBusyPoll() {}, startElapsed() {}, stopElapsed() {}
  };
  loadGameMakerModules(context);
  const state = { project: { id: 'p' }, job: { id: 'j', status: 'building' }, capabilities: { allow_edit: true },
    api: { eventURL: () => '/events' }, context: { t: String, esc: String },
    container: { querySelector: selector => nodes.get(selector), querySelectorAll: () => [stop] } };
  const emit = (type, payload, jobID = 'j') => listeners.get(type)({ data: JSON.stringify({ type, job_id: jobID, payload }) });
  context.connectEvents(state);
  emit('phase', { phase: 'waiting_preview' });
  emit('preview_reload', { build_id: 'missed-build' });
  assert.equal(state.reloads, undefined, 'history replay waits for stream_ready');
  emit('stream_ready', {});
  assert.equal(state.reloads, 1, 'the missed preview reload runs once after catch-up');
  assert.equal(state.buildID, 'missed-build');
  assert.equal(state.backlogPreviewReload, null);
  assert.equal(state.backlogControl, null);
  assert.equal(state.job.status, 'waiting_preview', 'legacy phase identity is preserved');
  assert.equal(state.jobActive, true);
  assert.equal(input.disabled, true);
  assert.equal(button.disabled, true);
  assert.equal(stop.disabled, false, 'the waiting job remains cancellable');
  assert.equal(status.textContent, 'game_maker.status_validating');
  assert.equal(phaseLabel.textContent, 'game_maker.phase_validating');
  emit('stream_ready', {});
  assert.equal(state.reloads, 1, 'duplicate stream_ready cannot repeat the reload');
  emit('preview_reload', { build_id: 'old-build' }, 'old-job');
  assert.equal(state.reloads, 1, 'a late previous job cannot replace the game');
  emit('phase', { phase: 'building' });
  emit('preview_reload', { build_id: 'live-build' });
  assert.equal(state.reloads, 2, 'live reloads do not wait for another stream_ready');
  assert.equal(state.buildID, 'live-build');
  assert.equal(state.job.status, 'building');
  assert.equal(state.jobActive, true);
}

function testKnowledgeTodoKeepsUnchangedDueTime() {
  const source = read('ui/js/knowledge/todos.js');
  const context = {};
  vm.createContext(context);
  vm.runInContext(`${sourceBetween(source, 'function toLocalDateInput(', 'function quoteJS(')}
globalThis.helpers = { toLocalDateInput, fromLocalDateInput, todoDueDateForSave };`, context);
  const { todoDueDateForSave } = context.helpers;
  const previousTZ = process.env.TZ;
  process.env.TZ = 'America/New_York';
  try {
    const timed = { due_date: '2026-10-05T16:00:00Z' };
    assert.equal(todoDueDateForSave('2026-10-05', timed), undefined, 'an unchanged day keeps the stored due time');
    assert.equal(todoDueDateForSave('2026-10-06', timed), '2026-10-06', 'a changed day is sent as a plain day');
    assert.equal(todoDueDateForSave('', timed), '', 'clearing the day clears the due date');
    assert.equal(todoDueDateForSave('2026-10-05', null), '2026-10-05', 'new todos send the plain day');
    assert.equal(todoDueDateForSave('2026-10-05', { due_date: '2026-10-05T00:00:00Z' }), undefined, 'a stored civil day is unchanged in any zone');
  } finally {
    if (previousTZ === undefined) delete process.env.TZ;
    else process.env.TZ = previousTZ;
  }
  assert.match(source, /const dueDate = todoDueDateForSave\(dueVal, existing\);/);
  assert.match(source, /if \(dueDate !== undefined\) data\.due_date = dueDate;/);
}

const tests = [
  ['Knowledge todo editor keeps an unchanged due time', testKnowledgeTodoKeepsUnchangedDueTime],
  ['Quick Connect SFTP mutations bind the authorized device', testQuickConnectSFTPMutationsBindDevice],
  ['Zipper handles picker folder results and new archive', testZipperPickerResults],
  ['Desktop recent files exclude directory contexts', testDesktopRecentFilesExcludeDirectoryContexts],
  ['Store operation failures survive rollback and bootstrap errors', testStoreOperationFailuresRemainVisible],
  ['Setup keyboard navigation, skip link and language text', testSetupKeyboardSkipLinkAndLanguageText],
  ['Setup subsystem defaults, skip rule and test-result keys', testSetupSubsystemDefaultsSkipRuleAndTestKeys],
  ['Setup first-impression flows, defaults and keys', testSetupFirstImpressionPackage],
  ['Desktop Chat separates streamed tool rounds and final text', testDesktopChatSeparatesStreamedToolRounds],
  ['Game Maker drops stale job, preview and project responses', testGameMakerAsyncIsolation],
  ['Game Maker bounds diagnostic JSON and preserves history scroll', testGameMakerDiagnosticBudgetAndHistory],
  ['Game Maker reconnect and terminal job state remain consistent', testGameMakerEventConnectionLifecycle],
  ['Game Maker isolates old job events during replay and live updates', testGameMakerJobEventOwnership],
  ['Game Maker agent captures preserve the interactive preview', testGameMakerAgentCapturesPreserveInteractivePreview],
  ['Voxel keeps held inputs isolated by source', testVoxelInputOwnership],
  ['Game Maker asset selection reaches create and edit', testGameMakerAssetSelectionReachesCreateAndEdit],
  ['Game Maker sprite browser owns selection and cleanup', testGameMakerSpriteBrowserOwnsSelectionAndCleanup],
  ['Game Maker diagnostics belong to the current build', testGameMakerDiagnosticsFollowBuildLifetime],
  ['Game Maker preview diagnostics stay local and bounded', testGameMakerPreviewDiagnosticsStayLocalAndBounded],
  ['Game Maker boot supports HTML and captures engine errors', testGameMakerBootSupportsHTMLAndCapturesEngineErrors],
  ['Desktop media keys are visible to bootstrap', testDesktopMediaKeysAreInBootstrapScope],
  ['Game Maker forwards local diagnostics only to the next explicit change', testGameMakerPreviewDiagnosticsReachNextRequest],
  ['local LLM family selection keeps model, context and draft settings valid', testLocalLLMFamilySelection],
  ['browser audio lease uses an exclusive Web Lock', testBrowserAudioLeaseUsesExclusiveWebLock],
  ['versioned service-worker registration', testVersionedServiceWorkerRegistration],
  ['AuraSSE resumes after a frozen PWA becomes visible', testAuraSSEResumesWhenVisibleAfterFrozenConnection],
  ['Game Maker preview loading ignores stale frame settlement', testGameMakerPreviewLoadingIgnoresStaleFrameSettlement],
  ['service worker precaches only versioned builds', testServiceWorkerPrecachesOnlyVersionedBuilds],
  ['service worker preserves media range responses', testServiceWorkerPreservesMediaRangeResponses],
  ['skill rejection reasons', testSkillRejectionReasons],
  ['skill draft cancellation and timeout', testSkillDraftCancellation],
  ['real skill snapshot differences', testSkillSnapshotDifferences],
  ['Python skill card ordering matches snapshots', testSkillCardOrderingMatchesSnapshots],
  ['Agent skill card ordering matches snapshots', testAgentSkillCardOrderingMatchesSnapshot],
  ['chat keeps JSON results and filters tool calls', testChatKeepsJSONResults],
  ['redacted marker preserves following content', testRedactedMarkerDoesNotConsumeFollowingContent],
  ['chat media allows person detection frames', testChatMediaAllowsDetectionFrames],
  ['Virtual Computers VNC preferences survive reconnect', testVirtualComputersVNCPreferencesSurviveReconnect],
  ['Virtual Computers VNC expansion stays inside app content', testVirtualComputersVNCExpansionUsesAppContentOnly],
  ['Virtual Computers terminal uses binary I/O and cleans up', testVirtualComputersTerminalBinaryLifecycle],
  ['Virtual Computers terminal survives refresh and reconciles safely', testVirtualComputersTerminalSessionReconciliation],
  ['Virtual Computers gates terminal and display actions by machine type', testVirtualComputersTerminalActionGating],
  ['Virtual Computers formats live expiry countdowns', testVirtualComputersExpiryCountdownFormatting],
  ['Virtual Computers ignores stale screenshot settlement', testVirtualComputersScreenshotSettlementIgnoresStaleRequests],
  ['Virtual Computers isolates resource failures', testVirtualComputersResourceFailuresStayIsolated],
  ['Virtual Computers preserves machine selection on refresh', testVirtualComputersSelectionSurvivesRefresh],
  ['Virtual Computers hides unavailable capability sections', testVirtualComputersHidesUnavailableCapabilitySections],
  ['Virtual Computers locks duplicate mutations', testVirtualComputersMutationLocksAreIdempotent],
  ['Virtual Computers allows independent windows', testVirtualComputersCanOpenIndependentWindows],
  ['Virtual Computers mobile layout uses available height', testVirtualComputersMobileLayoutUsesAvailableWindowHeight],
  ['Virtual Computers polls machines only when visible and changed', testVirtualComputersMachinePollingLifecycle],
  ['Virtual Computers clears machine polling on dispose', testVirtualComputersMachinePollingDisposeClearsTimer],
  ['Virtual Computers polls active agent workspaces', testVirtualComputersWorkspacePolling],
  ['local Granite multimodal observer remains idempotent', testLocalGraniteMultimodalObserverIsIdempotent],
  ['remote embedding status never renders Granite CPU state', testRemoteEmbeddingStatusNeverRendersGraniteCPUState],
  ['Network Cameras desktop contracts', testNetworkCamerasDesktopContracts],
  ['Network Cameras person detection views', testNetworkCamerasDetectionViews],
  ['Network Cameras person detection zone editor', testNetworkCamerasDetectionZones],
  ['Network Cameras person detection mode', testNetworkCamerasDetectionRuntime],
  ['go2rtc source form builds URLs', testGo2RTCSourceFormBuildsURLs],
  ['Network Cameras person detection app wiring', testNetworkCamerasDetectionAppContracts],
  ['Manus catalog failures stay isolated and actions require ready status', testManusCatalogFailuresStayIsolatedAndActionsRequireReadyStatus],
  ['Speech Lab recorder resumes audio and routes fallbacks safely', testSpeechLabRecorderLifecycleAndFallbacks],
  ['Quick Connect SFTP navigator ignores stale listings', testQuickConnectSFTPNavigatorIgnoresStaleListings],
  ['Dashboard audit search ignores late responses', testDashboardAuditIgnoresLateResponses],
  ['Dashboard cronjob search ignores late responses', testDashboardCronjobsIgnoreLateResponses],
  ['SQL connections require an explicit TLS mode', testSQLConnectionsRequireExplicitTLSMode],
  ['Containers list failure stays visible until the list loads again', testContainersListFailureStateSurvivesFiltersUntilTheListLoads],
  ['Containers SSE merge keeps flags and reloads unknown containers', testContainersSSEMergeKeepsFlagsAndReloadsUnknownContainers],
  ['Containers send confirm=protected only after the modal', testContainersSendConfirmProtectedOnlyAfterTheModal],
  ['Containers empty state follows the list', testContainersEmptyStateFollowsTheList],
  ['Containers Resume unpauses a paused container', testContainersResumeUnpausesAPausedContainer],
  ['Containers terminal offers the confirmation after a refused handshake', testContainersTerminalOffersConfirmationAfterARefusedHandshake],
  ['Containers End session asks the server; Close keeps the shell', testContainersEndSessionAsksTheServerAndCloseKeepsTheShell],
  ['Containers badge is neutral with the reason as tooltip', testContainersProtectedBadgeIsNeutralWithTheReasonAsTooltip],
  ['Containers Stop asks only for self, endpoint and shared network', testContainersStopAsksOnlyForSelfEndpointAndSharedNetwork],
  ['Desktop main bundle parts end at function boundaries', testDesktopMainBundlePartsEndAtFunctionBoundaries],
  ['Window menu shortcut hints are drawn but not dispatched', testWindowMenuShortcutHintIsDrawnButNotDispatched],
  ['EasyDrag notifications keep only server-shaped flow and run ids', testEasyDragNotificationContextKeepsOnlyServerIds],
  ['Network Cameras notifications keep the detection event id', testNetworkCamerasNotificationContextKeepsEventIds],
  ['Detective revision selection survives a case switch', testDetectiveRevisionSelectionSurvivesCaseSwitch],
  ['Detective idempotency keys work without a secure context', testDetectiveIdempotencyKeyWithoutSecureContext],
  ['Detective Stop follows enabled, not ready', testDetectiveStopFollowsEnabledNotReady],
  ['Detective source text loads on expand', testDetectiveSourceTextLoadsOnExpand],
  ['Detective polling backs off and pauses when hidden', testDetectivePollingBacksOffAndPauses],
  ['Detective errors and export formats follow the API codes', testDetectiveErrorsAndExportFormats],
  ['Detective provisional reports stay out of the default', testDetectiveProvisionalRevisionStaysOutOfTheDefault],
  ['Detective token counts are visible', testDetectiveTokenCounts],
  ['EasyDrag session keeps only valid flow ids', testEasyDragSessionKeepsOnlyValidFlowIds],
  ['EasyDrag flows_changed is forwarded as aurago:flows-changed', testEasyDragFlowsChangedIsForwarded],
  ['Desktop event delivered over WebSocket and SSE is handled once', testDesktopEventDeliveredTwiceIsHandledOnce],
  ['Config EasyDrag flows section keeps providers, numbers and locked agent options', testConfigFlowsSection],
  ['Config go2rtc streams save as the complete list', testConfigGo2RTCStreamsSaveAsCompleteList],
  ['Config A2A skills and remote agents save as complete lists', testConfigA2AListsSaveAsCompleteLists],
  ['Config 3D printer lists save as complete lists', testConfigThreeDPrinterListsSaveAsCompleteLists],
  ['byte-exact read-only bundle check', testBundleCheckRejectsNonCanonicalBytesWithoutWriting],
  ['Invasion nest form sends export_nest_secret', testInvasionNestFormSendsExportNestSecret],
  ['Invasion nest secret field hides only without effect', testInvasionNestSecretFieldHidesOnlyWithoutEffect],
  ['Green Slime simulation: geometry, bubbles, strands, pools and splats', testGreenSlimeSimulation],
  ['Voxel World: light of the day, boat lanes and blocks of the harbour', testVoxelHarbour],
  ['Crazy: stage, figures, incidents and night of the paper theatre', testPaperTheatre],
  ['Giger: light of the day, hoses and mesh of the dock', testGigerDock],
  ['Electronic Dreams: circuit, machine and light of the night sketchbook', testNightSketchbook],
  ['Orbit: camera, rings, ring ice and courier flight', testOrbitStage],
  ['Chat defers the optional PromptSec advisory until the conversation is under way', testChatOptionalAdvisoryWaitsForConversation],
  ['Setup wizard batch 4: badges, advanced step 0, passwords, personalities, local Ollama plan', testSetupWizardBatch4],
  ['Game Maker waiting_preview keeps the job active and replays a missed preview reload', testGameMakerWaitingPreviewKeepsJobAliveAndCatchesUpReload],
  ['Config save status translates restart reasons', testConfigSaveStatusTranslatesRestartReasons]
];

for (const name of [
  'window-layouts', 'window-previews', 'search', 'start-search', 'settings-runtime',
  'file-association-writes', 'notifications', 'accessibility', 'file-history',
  'file-producers', 'quick-settings', 'clock-calendar', 'media-session',
  'custom-wallpaper', 'workspace-settings', 'workspaces', 'session-actions', 'session-adapters',
  'window-overview-runtime'
]) {
  tests.push([`Desktop ${name} contracts`, () => {
    const result = spawnSync(process.execPath, [`scripts/test-desktop-${name}.mjs`], {
      cwd: root, encoding: 'utf8', timeout: 60000
    });
    assert.equal(result.status, 0, `${result.error?.message || ''}\n${result.stdout}${result.stderr}`);
  }]);
}

let failures = 0;
for (const [name, test] of tests) {
  try {
    await test();
    console.log(`PASS ${name}`);
  } catch (error) {
    failures += 1;
    console.error(`FAIL ${name}: ${error.message}`);
  }
}
if (failures > 0) process.exitCode = 1;
