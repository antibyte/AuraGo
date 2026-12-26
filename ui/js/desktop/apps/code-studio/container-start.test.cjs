// Tests for the start of the workspace container: the rules, and that it is started once for everybody who waits.
// Run: node --test ui/js/desktop/apps/code-studio/container-start.test.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const read = name => fs.readFileSync(path.join(__dirname, name), 'utf8').replace(/\r\n/g, '\n');
const loaded = { exports: {} };
vm.runInNewContext(read('container-start-model.js'), { module: loaded });
const M = loaded.exports;
const refusal = (code, reason, status = 409, more) => Object.assign(new Error(code), { status, code, body: { code, reason, ...more } });

test('what a refused request needs', () => {
    assert.equal(M.needOfError(refusal('container_not_running', 'missing')), 'missing');
    assert.equal(M.needOfError(refusal('container_not_running', 'stopped')), 'stopped');
    assert.equal(M.needOfError(refusal('container_not_running', 'busy')), 'busy');
    assert.equal(M.needOfError(refusal('container_not_running')), 'missing', 'an answer without a reason');
    assert.equal(M.needOfError(refusal('container_replace_needed', 'network')), 'network');
    assert.equal(M.needOfError(refusal('container_replace_needed', 'something new')), 'settings');
    assert.equal(M.needOfError(refusal('file_exists', 'busy')), '');
    assert.equal(M.needOfError(new TypeError('Failed to fetch')), '');
    assert.equal(M.needOfError(null), '');
});

test('the status says what is missing, also that of an older server', () => {
    assert.equal(M.readStatus({ code_studio: { enabled: true, running: true, start_needed: '' } }).need, '');
    assert.equal(M.readStatus({ code_studio: { enabled: true, running: true, start_needed: 'network' } }).need, 'network', 'it runs, but with the wrong settings');
    assert.equal(M.readStatus({ code_studio: { enabled: true, running: false } }).need, 'stopped');
    assert.equal(M.readStatus({ code_studio: { enabled: true, running: true } }).need, '');
    assert.equal(M.readStatus({}).enabled, false);
    assert.equal(M.readStatus(null).need, '');
});

test('the next step while a job runs, and when it has ended', () => {
    const at = '2026-12-24T10:00:00Z';
    const status = (need, start, update) => M.readStatus({ code_studio: { enabled: true, start_needed: need }, start, update });
    assert.deepEqual([M.nextStep(status('busy', { state: 'loading', started_at: at }), at)].map(step => [step.act, step.phase]), [['wait', 'loading']]);
    assert.equal(M.nextStep(status('busy', { state: 'something new', started_at: at }), at).phase, 'starting');
    assert.equal(M.nextStep(status('', { state: 'done', started_at: at, ended_at: at }), at).act, 'ready');
    assert.equal(M.nextStep(status('missing', { state: 'failed', code: 'image_pull_failed', started_at: at, ended_at: at }), at).job.code, 'image_pull_failed');
    assert.equal(M.nextStep(status('missing', { state: 'failed', code: 'image_pull_failed', started_at: 'yesterday', ended_at: at }), at).act, 'start', 'an older failure is not ours');
    assert.equal(M.nextStep(status('', { state: 'failed', started_at: 'yesterday', ended_at: at }), '').act, 'ready');
    assert.equal(M.nextStep(status('busy', null, { state: 'ending', started_at: at }), '').phase, 'ending', 'a renewal is shown like a start');
    assert.equal(M.nextStep(status('busy', null), '').phase, 'busy');
    assert.equal(M.nextStep(status('missing', null), at).act, 'start', 'AuraGo has forgotten the job');
});

test('who has to act after a failed attempt', () => {
    const kind = err => M.troubleOf(err).kind;
    assert.equal(kind(refusal('container_replace_needed', 'network')), 'replace');
    assert.equal(kind(refusal('desktop_scope_required', '', 403)), 'denied');
    assert.equal(kind(refusal('docker_disabled', '', 503)), 'denied');
    assert.equal(kind(Object.assign(new Error('x'), { status: 401 })), 'denied');
    assert.equal(kind(refusal('image_pull_failed', '', 503)), 'failed');
    assert.equal(kind(new TypeError('Failed to fetch')), 'failed');
    assert.equal(M.troubleOf(refusal('container_start_failed', '', 503, { message_code: 'workspace_restored' })).left, 'workspace_restored');
    assert.ok(M.readingStarts(refusal('desktop_scope_required', '', 403), 'stopped'), 'reading starts a container that only stands still');
    assert.ok(!M.readingStarts(refusal('desktop_scope_required', '', 403), 'missing'));
});

/* ---- The studio around it: two windows and a server ---- */

const windowOf = (windowId, workspaceId = 'local') => ({ windowId, workspaceId, policyRevision: 0, readOnly: false, booted: true, terminalSessions: [], disposers: [] });

// server(path, options) answers like fetch() would, with { status, body }. answers: what the user says to each question.
function studio(server, { windows = [windowOf('a')], answers = [] } = {}) {
    const window = Object.assign(new EventTarget(), { opened: [] });
    vm.runInNewContext(read('workspace-model.js'), { window });
    vm.runInNewContext(read('container-start-model.js'), { window });
    vm.runInNewContext(read('ai-model.js'), { window });
    vm.runInNewContext(read('lost-answer.js'), { window });
    vm.runInNewContext(read('place-model.js'), { window });
    const sent = [];
    const asked = [];
    const source = read('api.js');
    const api = source.slice(source.indexOf('    const api = '), source.indexOf('    // Every Git request goes through here.'));
    const context = {
        window, console, document: Object.assign(new EventTarget(), { hidden: false }), FormData, DOMException, Headers, Map, Set, Promise, Date,
        // Only the long ones are let go: without the short ones Node 22 ends while a test still waits.
        setTimeout: (fn, ms) => { const long = ms > 10000, timer = setTimeout(fn, long ? ms : 0); if (long) timer.unref?.(); return timer; }, clearTimeout,
        instances: new Map(windows.map(item => [item.windowId, item])), sent, asked, answers: [...answers],
        fetch: async (path, options = {}) => {
            const workspace = options.headers && options.headers[window.CodeStudioWorkspaceModel.HEADER] || 'local';
            const request = { path, method: options.method || 'GET', body: options.body ? JSON.parse(options.body) : null, workspace };
            sent.push(request);
            const { status = 200, body = {}, headers = {} } = await server(request) || {};
            return { ok: status < 400, status, statusText: '', headers: new Headers(headers), text: async () => JSON.stringify(body), json: async () => body };
        }
    };
    return vm.runInNewContext(`(() => {
        let state = null;
        const WS_MODEL = window.CodeStudioWorkspaceModel;
        const GIT_MODEL = { errorCode: err => err && err.code || '' };
        const currentInstance = () => state || Array.from(instances.values()).at(-1) || null;
        const isLiveInstance = instance => !!instance && instances.get(instance.windowId) === instance;
        const runWithInstance = (instance, fn) => { const previous = state; state = instance; try { return fn(); } finally { state = previous; } };
        const workspaceIsRemote = (instance = state) => WS_MODEL.isRemote(instance.workspaceId);
        const tr = (key, text) => text;
        const errorText = err => 'text of ' + (err.code || err.message);
        const askChoice = async question => { asked.push(question.message); return answers.shift() || 'cancel'; };
        const addDisposer = (instance, fn) => instance.disposers.push(fn);
        const studioRoot = () => null, shellPart = () => null, applyStudioPolicy = () => {}, workspaceNoteRequestError = () => {}, noteServerTime = () => {}, noteRenewal = () => {}, canRenewWorkspace = () => false, workspaceRenewal = () => null;
        const renderWindowMenus = () => {}, renderStatus = () => {}, openConfigPage = (...at) => window.opened.push(at.join()), showNotice = notice => asked.push(notice.detail);
        const flashStatus = () => {}, startTerminal = () => {}, canWrite = () => true, workspaceCatchUp = () => { state.caughtUp = (state.caughtUp || 0) + 1; };
        const emit = name => { (state.told = state.told || []).push(name); };
        ${read('place.js')}
        ${api}
        ${read('container-start.js')}
        const bindInstance = (instance, fn) => () => runWithInstance(instance, fn), registerDisposer = fn => state.disposers.push(fn);
        ${read('container-network.js')}
        instances.forEach(instance => runWithInstance(instance, watchNetwork));
        return { window, way: (instance, goOn) => runWithInstance(instance, () => { const { id, run } = networkWay(goOn); return { id, run: () => runWithInstance(instance, run) }; }), requestsOf, api: (instance, path, options) => runWithInstance(instance, () => api(path, options)), note: containerNote, box: containerStart, startContainer, openContainer, askContainer, readContainerStatus, instances, sent, asked };
    })()`, context);
}

const FILE = '/api/code-studio/file?path=x';
const starts = list => list.filter(request => request.path.endsWith('/start'));
const soon = () => new Promise(resolve => setTimeout(resolve, 5));

// A container that is missing. loads: this many status answers say that the image is loading; end: how the job ends.
function missingContainer({ loads = 2, end = { state: 'done', message_code: 'workspace_started' }, reason = 'missing', code = 'container_not_running' } = {}) {
    const box = { running: false, job: null, left: 0 };
    const server = request => {
        const route = request.path.replace('/api/code-studio/', '').split('?')[0];
        if (route === 'status') {
            if (box.job && !box.job.ended_at && box.left-- <= 0) {
                Object.assign(box.job, end, { ended_at: 'now' });
                box.running = end.state === 'done';
            }
            return { body: { code_studio: { enabled: true, running: box.running, start_needed: box.running ? '' : box.job && !box.job.ended_at ? 'busy' : reason }, start: box.job && { ...box.job } } };
        }
        if (route === 'start') {
            if (box.running) return { body: { running: true, start: null } };
            if (code === 'container_replace_needed' && !(request.body && request.body.replace)) return { status: 409, body: { code, reason } };
            box.job = box.job && !box.job.ended_at ? box.job : { state: 'loading', started_at: 'job ' + (box.count = (box.count || 0) + 1) };
            box.left = loads;
            return { status: 202, body: { running: false, start: { ...box.job } } };
        }
        return box.running ? { body: { path: request.path } } : { status: 409, body: { code, reason } };
    };
    return Object.assign(server, { box });
}

test('a refusal says after how many seconds another request makes sense', async () => {
    const a = windowOf('a');
    const refused = headers => studio(() => ({ status: 429, body: { code: 'ai_rate_limited' }, headers }), { windows: [a] }).api(a, '/api/code-studio/ai/edit', { method: 'POST', body: '{}' }).catch(err => err);
    assert.equal((await refused({ 'Retry-After': '20' })).retryAfter, 20);
    assert.equal((await refused({})).retryAfter, 0);
});

test('ten requests at once start the container once, and each of them is sent again', async () => {
    const [a, b] = [windowOf('a'), windowOf('b')];
    const server = missingContainer();
    const s = studio(server, { windows: [a, b] });
    const answers = await Promise.all(Array.from({ length: 10 }, (_, index) => s.api(index % 2 ? a : b, FILE + index)));
    assert.equal(answers.length, 10);
    assert.equal(starts(s.sent).length, 1);
    assert.equal(s.sent.filter(request => request.path.startsWith(FILE)).length, 20);
    assert.equal(s.note(), null);
    assert.deepEqual([a.caughtUp, b.caughtUp], [1, 1], 'both windows read again what they could not read');
    assert.deepEqual([a.told, b.told].map(String), ['container', 'container'], 'the other parts hear that it is back');
});

test('a start that fails names the reason once, and only the user starts it again', async () => {
    const server = missingContainer({ end: { state: 'failed', code: 'image_pull_failed', message_code: 'workspace_unchanged' } });
    const s = studio(server);
    const [a] = s.instances.values();
    const results = await Promise.allSettled([s.api(a, FILE), s.api(a, FILE)]);
    assert.deepEqual(results.map(result => [result.status, result.reason.code]), [['rejected', 'image_pull_failed'], ['rejected', 'image_pull_failed']]);
    assert.equal(starts(s.sent).length, 1);
    await assert.rejects(s.api(a, FILE), error => error.code === 'image_pull_failed');
    assert.equal(starts(s.sent).length, 1, 'the next request does not try again by itself');
    const note = s.note();
    assert.equal(note.tone, 'danger');
    assert.match(note.text, /text of image_pull_failed Nothing was ended/);
    assert.deepEqual(Array.from(note.actions, action => action.id), ['again']);
    s.sent.length = 0;
    server.box.running = true;
    await note.actions[0].run();
    assert.equal(starts(s.sent).length, 1);
    assert.equal(s.note(), null);
});

test('a window that has left its workspace repeats nothing, not even when the other one has the same path', async () => {
    const [a, b] = [windowOf('a'), windowOf('b')];
    const server = missingContainer({ loads: Infinity }); // It is ready when the test says so, not after some time.
    const s = studio(server, { windows: [a, b] });
    const moved = s.api(a, FILE, { method: 'DELETE' });
    const stays = s.api(b, FILE);
    while (!server.box.job) await soon();
    a.workspaceId = 'ssh-1';
    server.box.left = 0;
    await assert.rejects(moved, error => error.code === 'workspace_changed' && error.sent === false);
    await stays;
    assert.equal(s.sent.filter(request => request.method === 'DELETE').length, 1);
    assert.equal(s.sent.filter(request => request.workspace !== 'local').length, 0);

    // It has left before the server refused the request.
    const early = studio(missingContainer(), { windows: [windowOf('e')] });
    const [e] = early.instances.values();
    const gone = early.api(e, FILE, { method: 'DELETE' });
    e.workspaceId = 'ssh-1';
    await assert.rejects(gone, error => error.code === 'workspace_changed');
    assert.deepEqual(Array.from(early.sent, request => request.method), ['DELETE'], 'nobody needs the container');

    const closed = studio(missingContainer(), { windows: [windowOf('c')] });
    const [c] = closed.instances.values();
    const late = closed.api(c, FILE, { method: 'DELETE' });
    closed.instances.delete('c');
    await assert.rejects(late, error => error.code === 'workspace_changed');
    assert.equal(closed.sent.filter(request => request.method === 'DELETE').length, 1);
});

test('a request that is no longer wanted does not wait', async () => {
    const s = studio(missingContainer({ loads: 1000 }));
    const [a] = s.instances.values();
    const controller = new AbortController();
    const wanted = s.api(a, FILE, { signal: controller.signal });
    await soon();
    controller.abort();
    await assert.rejects(wanted, error => error.name === 'AbortError');
});

test('a container that does not fit is replaced after one question, and "not now" is not asked again', async () => {
    const replace = { code: 'container_replace_needed', reason: 'network' };
    const yes = studio(missingContainer(replace), { answers: ['replace'] });
    const [a] = yes.instances.values();
    await Promise.all([yes.api(a, FILE), yes.api(a, FILE)]);
    assert.deepEqual(Array.from(yes.asked), ['The network access of the container does not match the settings of AuraGo.']);
    assert.deepEqual(Array.from(starts(yes.sent), request => request.body && request.body.replace), [null, true]);

    const no = studio(missingContainer(replace), { answers: ['cancel', 'replace'] });
    const [b] = no.instances.values();
    await assert.rejects(no.api(b, FILE), error => error.code === 'container_replace_needed');
    await assert.rejects(no.api(b, FILE), error => error.code === 'container_replace_needed');
    await assert.rejects(no.startContainer({ again: true }), error => error.code === 'container_replace_needed');
    assert.equal(no.asked.length, 1);
    assert.deepEqual(Array.from(no.note().actions, action => action.id), ['replace']);
    await no.note().actions[0].run();
    assert.equal(no.asked.length, 2, 'the button asks again');
    assert.equal(no.note(), null);
});

test('whoever may not replace it reads who can', async () => {
    const readOnly = studio(missingContainer({ code: 'container_replace_needed', reason: 'network' }), { windows: [{ ...windowOf('a'), readOnly: true }] });
    await assert.rejects(readOnly.api(readOnly.instances.get('a'), FILE));
    assert.equal(readOnly.asked.length, 0, 'there is nothing to decide');
    assert.match(readOnly.note().text, /read-only\. An administrator/);

    const denied = studio(request => (request.path.endsWith('/start') && request.body ? { status: 403, body: { code: 'desktop_scope_required' } }
        : request.path.endsWith('/status') ? { body: { code_studio: { enabled: true, start_needed: 'network' } } } : { status: 409, body: { code: 'container_replace_needed', reason: 'network' } }), { answers: ['replace'] });
    await assert.rejects(denied.api(denied.instances.get('a'), FILE), error => error.code === 'desktop_scope_required');
    assert.match(denied.note().text, /network access.*Only an administrator/);
});

test('a container in other hands is waited for', async () => {
    let looks = 0;
    const s = studio(request => {
        const ready = looks > 2;
        if (request.path.endsWith('/status')) return { body: { code_studio: { enabled: true, start_needed: (looks += 1) > 2 ? '' : 'busy' }, update: looks > 2 ? null : { state: 'loading', started_at: 'x' } } };
        if (request.path.endsWith('/start')) return ready ? { body: { running: true, start: null } } : { status: 409, body: { code: 'container_busy' } };
        return ready ? { body: {} } : { status: 409, body: { code: 'container_not_running', reason: 'busy' } };
    });
    await s.api(s.instances.get('a'), FILE);
    assert.equal(starts(s.sent).length, 1);
});

test('a window waits for the container until it has it or leaves', async () => {
    const server = missingContainer({ end: { state: 'failed', code: 'container_start_failed' } });
    const s = studio(server);
    const [a] = s.instances.values();
    a.booted = false;
    let opened = null;
    s.openContainer(a, () => s.instances.has('a'), { need: 'missing' }).then(value => { opened = value; });
    for (let turn = 0; turn < 20 && !s.box.trouble; turn += 1) await soon();
    assert.equal(opened, null, 'after a failure it goes on waiting');
    assert.equal(a.containerWait, true);
    server.box.running = true;
    await s.note().actions[0].run();
    await soon();
    assert.equal(opened, true);
    assert.equal(a.containerWait, false);
    assert.equal(a.caughtUp, undefined, 'it opens now, so there is nothing to catch up with');

    const other = studio(missingContainer({ loads: 1000 }));
    const [b] = other.instances.values();
    const waits = other.openContainer(b, () => other.instances.has('a'), { need: 'missing' });
    await soon();
    other.instances.delete('a');
    b.disposers.forEach(dispose => dispose());
    assert.equal(await waits, false);
});

test('an answer for a window that has left says whether the server did it', async () => {
    const s = studio(request => (request.body.replace ? { body: { kept: [{ id: 'v1' }] } } : { status: 409, body: { code: 'file_exists' } }));
    const [a] = s.instances.values();
    const leave = async body => {
        a.workspaceId = 'local';
        const ask = s.requestsOf(a);
        const answer = ask(() => s.api(a, FILE, { method: 'PATCH', body: JSON.stringify(body) })).then(() => null, error => error);
        a.workspaceId = 'ssh-1';
        return answer;
    };
    const refused = await leave({});
    assert.deepEqual([refused.code, refused.sent], ['workspace_changed', false]);
    const done = await leave({ replace: true });
    assert.deepEqual([done.code, done.sent, done.answer.kept[0].id], ['workspace_changed', true, 'v1'], 'what was replaced can still be brought back');
});

// A language server asks why its connection broke, while somebody renews the container. Nobody here starts it then.
test('a container that comes back by itself can be used again', async () => {
    let need = 'busy';
    const s = studio(request => ({ body: request.path.endsWith('/status') ? { code_studio: { enabled: true, running: !need, start_needed: need } } : {} }));
    const [a] = s.instances.values();
    assert.equal((await s.askContainer()).need, 'busy');
    assert.equal(s.box.away, true);
    assert.equal(s.note(), null, 'nothing is wrong yet');
    await s.readContainerStatus();
    assert.equal(s.box.away, true);
    need = '';
    await s.readContainerStatus();
    assert.equal(s.box.away, false, 'connections are opened again');
    assert.equal(a.caughtUp, 1);
    await s.readContainerStatus();
    assert.equal(a.caughtUp, 1, 'only once');
    assert.equal(starts(s.sent).length, 0);
});

// The container runs without a network. box.allowed: the settings allow it by now.
function offlineContainer() {
    const server = missingContainer({ code: 'container_replace_needed', reason: 'network', loads: 1 });
    const { box } = server;
    const offline = request => {
        const route = request.path.replace('/api/code-studio/', '').split('?')[0];
        if (box.running || box.job) {
            const answer = server(request);
            if (answer.body.code_studio) answer.body.code_studio.network = 'bridge';
            return answer;
        }
        if (route === 'status') return { body: { code_studio: { enabled: true, running: true, network: 'none', start_needed: box.allowed ? 'network' : '' } } };
        if (route === 'start') return box.refuse ? { status: 403, body: { code: 'desktop_scope_required' } } : server(request);
        return { body: { path: request.path } }; // Whoever works in it goes on.
    };
    return Object.assign(offline, { box });
}

test('the network: allowed in the settings, taken after a yes, and then what the user wanted it for', async () => {
    const server = offlineContainer();
    const s = studio(server, { answers: ['cancel', 'replace', 'replace'] });
    const [a] = s.instances.values();
    let went = 0;
    const back = async () => { s.window.dispatchEvent(new Event('focus')); await soon(); await soon(); };
    await s.readContainerStatus();
    const way = s.way(a, () => { went += 1; });
    assert.equal(way.id, 'settings');
    way.run();
    assert.deepEqual(Array.from(s.window.opened), ['virtual_desktop,virtual_desktop.code_studio.allow_network']);
    await back();
    assert.equal(s.asked.length, 0, 'nothing has changed there');

    server.box.allowed = true;
    await back();
    assert.deepEqual([s.asked.length, starts(s.sent).length, s.box.away, went], [1, 0, false, 0], 'not now changes nothing');
    await back();
    assert.equal(s.asked.length, 1, 'and is not asked again');
    await s.api(a, FILE);

    server.box.refuse = true;
    s.way(a, () => { went += 1; }).run();
    while (s.asked.length < 3) await soon();
    assert.deepEqual([s.asked[2], s.box.away, went], ['Only an administrator of AuraGo may do that.', false, 0]);
    server.box.refuse = false;
    s.sent.length = 0;
    const again = s.way(a, () => { went += 1; });
    assert.equal(again.id, 'replace');
    again.run();
    again.run();
    while (!went) await soon();
    assert.deepEqual(starts(s.sent).map(request => request.body.replace), [true], 'two clicks replace it once');
    assert.deepEqual([server.box.running, s.box.away, went, s.asked.length], [true, false, 1, 4]);
});

test('whoever goes to the settings by another way finds the step that fits, and is asked nothing', async () => {
    const server = offlineContainer();
    const s = studio(server, { windows: [windowOf('a'), windowOf('b')] });
    const [a, b] = s.instances.values();
    const back = async () => { s.sent.length = 0; s.window.dispatchEvent(new Event('focus')); await soon(); return s.sent.length; };
    await s.readContainerStatus();
    assert.equal(s.way(a).id, 'settings');
    server.box.allowed = true;
    assert.equal(await back(), 1, 'two windows look once');
    assert.deepEqual([s.way(a).id, s.way(b).id, s.asked.length], ['replace', 'replace', 0]);
    s.instances.forEach(instance => instance.disposers.forEach(stop => stop()));
    assert.equal(await back(), 0, 'a window that is closed looks no more');
});
