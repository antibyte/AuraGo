// The parts of the debugger that need a window, without a browser: the real files behind the real instance functions of
// core.js and the real event bus, a clock that is moved by hand, and WebSockets that the recordings answer. Not a part of
// the bundle.
//   createShell({ replay, points, answers, refuse }) -> shell
//     replay     what connects a socket, see dap-replay.fixture.cjs. Without it a socket stays silent, see shell.sockets
//     points     what adapterBreakpoints() says; shell.points can be changed. shell.asked: for a start or for a program
//     ready      a promise that breakpointsAreReady() gives back; shell.ready can be changed
//     answers    what a request answers: (path, options) => value, or throws
//     refuse     an error of workspaceSocketURL()
//     lock       another debugLock for debug-store.js: { ready, again, open, lock }. At first it locks nothing
//     sealed     what GET /drafts/key answers, or a function that throws: the real lock of sealing.js. It takes real time
//     fresh      true: nobody has read the store of the breakpoints yet. Without it a window knows it before a test begins
//     storage    { local, session } of another shell: the next page of the same tab
//   shell.window(id, workspaceId) -> calls into this window: { startDebugProgram, …, events: ['state', …] }
//   shell.run(ms)     time passes
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const read = name => fs.readFileSync(path.join(__dirname, name), 'utf8');
const MODELS = ['dap-wire.js', 'dap-adapters.js', 'dap-breakpoints.js', 'dap-items.js', 'dap-stops.js', 'debug-ends.js', 'dap-state.js', 'debug-store-model.js', 'run-codes.js', 'workspace-model.js'];
const SEALING = ['seal-model.js', 'sealing.js'];
const PARTS = ['debug-store.js', 'dap-session.js', 'debug-program.js'];
const NAMES = ['startDebugProgram', 'debugPrograms', 'debugProgram', 'chooseDebugProgram', 'debugStore', 'changeDebugStore', 'debugStoreIsRead', 'keepDebugStores', 'forgetDebugStore', 'debugEndText', 'debugNoticeText', 'debugActionText', 'openDapSocket'];

function part(source, from, to) {
    const start = source.indexOf(from), end = source.indexOf(to, start);
    if (start < 0 || end < 0) throw new Error(`"${from}" or "${to}" is not there any more`);
    return source.slice(start, end);
}

function memory() {
    const map = new Map();
    return { map, full: false, getItem: key => (map.has(key) ? map.get(key) : null), setItem(key, value) { if (this.full) throw new Error('full'); map.set(key, String(value)); }, removeItem: key => map.delete(key) };
}

function createShell(options = {}) {
    const shell = { now: 1000, points: options.points || { files: [], functions: [], exceptions: null }, asked: [], ready: options.ready || null, sockets: [], requests: [], errors: [], shown: [], timers: new Map(), local: options.storage ? options.storage.local : memory(), session: options.storage ? options.storage.session : memory(), storage: [], readOnly: false };
    let order = 0;
    const later = (ms, fn) => { shell.timers.set(++order, { at: shell.now + Math.max(0, ms || 0), fn }); return order; };

    class FakeSocket {
        constructor(url) {
            Object.assign(this, { url, readyState: 0, sent: [] });
            shell.sockets.push(this);
            const query = new URL(url).searchParams;
            this.place = { adapter: query.get('adapter'), session: query.get('session'), cwd: query.get('cwd'), parent: query.get('parent') || '' };
            if (options.replay) later(1, () => this.opens());
        }
        opens() {
            if (this.readyState) return;
            this.readyState = 1;
            this.onopen();
            if (options.replay) this.line = options.replay.connect(this.place, { send: text => this.says(text), close: (code, reason) => this.closes(code, reason) });
        }
        says(message) { if (this.readyState === 1) this.onmessage({ data: typeof message === 'string' ? message : JSON.stringify(message) }); }
        send(text) {
            this.sent.push(JSON.parse(text));
            if (options.replay) later(1, () => { if (this.readyState === 1) this.line.receive(text); });
        }
        closes(code, reason = '') {
            if (this.readyState === 3) return;
            this.readyState = 3;
            this.onclose({ code, reason });
        }
        close() {
            if (this.readyState >= 2) return;
            this.readyState = 2;
            if (this.line) this.line.left();
            later(1, () => this.closes(1005));
        }
    }
    FakeSocket.OPEN = 1;

    const sandbox = {
        shell, console: { error: (...args) => shell.errors.push(args.map(item => String(item && item.stack || item)).join(' ')), warn() {} },
        window: { crypto: globalThis.crypto, addEventListener: (name, fn) => { if (name === 'storage') shell.storage.push(fn); } }, localStorage: shell.local, WebSocket: FakeSocket, URLSearchParams, AbortController,
        setTimeout: (fn, ms) => later(ms, fn), clearTimeout: id => shell.timers.delete(id), performance: { timeOrigin: 0, now: () => shell.now }, crypto: globalThis.crypto,
        Date: class extends Date { static now() { return shell.now; } }, Uint8Array, location: { protocol: 'https:', host: 'home:8443' },
        request: async (address, sent) => { shell.requests.push(address); return options.answers ? options.answers(address, sent) : undefined; },
        refuse: () => options.refuse, btoa, atob, TextEncoder, TextDecoder, Event, document: { addEventListener() {} },
        lockOf: own => (options.sealed ? own : Object.assign(own, { ready: async () => '', again() {}, open: async raw => raw, lock: text => text }, options.lock)),
        sealKey: async () => (typeof options.sealed === 'function' ? options.sealed() : options.sealed)
    };
    vm.createContext(sandbox);
    [...MODELS, SEALING[0]].forEach(name => vm.runInContext(read(name), sandbox));
    const core = read('core.js'), extensions = read('extensions.js');
    vm.runInContext(`shell.api = (function () {
        const instances = new Map();
        let state = null, latestWindowId = '';
        const WS_MODEL = window.CodeStudioWorkspaceModel;
        const studioListeners = new Map();
        const STUDIO_EVENTS = new Set(['debug-state', 'workspace']);
        ${part(core, '    function currentInstance()', '    function sessionRevision(')}
        ${part(core, '    function runWithInstance(', '    async function runAsyncStep(')}
        ${part(core, '    function registerDisposer(', '    function clampEditorFontSize(')}
        ${part(core, '    function tr(', '    function esc(')}
        ${part(extensions, '    const reportedExtensionErrors', '    // Every register function returns')}
        ${part(extensions, '    function on(event, listener)', '    // For changes that concern every window')}
        const canWrite = (instance = state) => isLiveInstance(instance) && !shell.readOnly;
        const pageStorage = () => shell.session;
        const adapterBreakpoints = (_adapter, program) => { shell.asked.push(program ? program.state : 'start'); return shell.points; };
        const breakpointsAreReady = () => shell.ready;
        const api = request, sendRequest = (address, ...rest) => (address === '/api/code-studio/drafts/key' ? sealKey() : request(address, ...rest));
        const emitToAll = () => {};
        const requestsOf = () => ask => ask();
        const formatNumber = String;
        const errorText = err => 'errorText ' + err.code;
        const workspaceErrorKind = err => err.code, workspaceErrorText = kind => 'workspace ' + kind;
        const showOperationError = err => shell.shown.push(err.message);
        function workspaceSocketURL(path, instance) {
            if (refuse()) throw refuse();
            return WS_MODEL.socketURL(location, path, instance.workspaceId);
        }
        ${part(read('run-words.js'), '    const RUNS', '    // A command that is grey without saying why')}
        ${[SEALING[1], ...PARTS].map(read).join('\n')}
        lockOf(debugLock);
        return {
            open(id, workspaceId) { const instance = { windowId: id, workspaceId, disposers: [] }; instances.set(id, instance); return instance; },
            known(value) { debugShelf.known = value; },
            close(instance) { instance.disposers.slice().forEach(fn => fn()); instances.delete(instance.windowId); },
            on, emit, runWithInstance, ${NAMES.join(', ')}
        };
    })()`, sandbox);

    shell.window = (id = 'one', workspaceId = 'local') => {
        const { api } = shell;
        const instance = api.open(id, workspaceId);
        const inside = fn => (...args) => api.runWithInstance(instance, () => fn(...args));
        const window = { instance, events: [], close: () => api.close(instance), switchTo(other) { instance.workspaceId = other; api.runWithInstance(instance, () => api.emit('workspace', { id: other })); } };
        NAMES.forEach(name => { window[name] = inside(api[name]); });
        window.on = inside(fn => api.on('debug-state', fn));
        window.on(({ program, change }) => { window.events.push(program ? change : 'store'); });
        return window;
    };
    if (!options.fresh) shell.api.known(true);
    // Promises first: what waits for an answer goes on before the clock does.
    shell.rest = async () => { for (let i = 0; i < 12; i++) await Promise.resolve(); await new Promise(resolve => setImmediate(resolve)); };
    shell.run = async (ms = 0) => {
        const until = shell.now + ms;
        await shell.rest();
        for (let i = 0; i < 100000; i++) {
            const [next] = [...shell.timers].filter(([, timer]) => timer.at <= until).sort((a, b) => a[1].at - b[1].at || a[0] - b[0]);
            if (!next) break;
            shell.timers.delete(next[0]);
            shell.now = Math.max(shell.now, next[1].at);
            next[1].fn();
            await shell.rest();
        }
        shell.now = until;
    };
    shell.later = later;
    return shell;
}

module.exports = { createShell };
