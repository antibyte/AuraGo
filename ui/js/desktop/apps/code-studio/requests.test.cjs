// Tests that every request names its window.
// Run: node --test ui/js/desktop/apps/code-studio/requests.test.cjs
//
// `state` is the window only until the first await of a function. A request after that belongs to nobody: with two windows on
// two workspaces it once deleted files on the wrong computer. Such requests go through requestsOf(), see place.js.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');

const read = name => fs.readFileSync(path.join(__dirname, name), 'utf8').replace(/\r\n/g, '\n');
const window = {};
vm.runInNewContext(read('workspace-model.js'), { window });
vm.runInNewContext(read('lost-answer.js'), { window });
vm.runInNewContext(read('place-model.js'), { window });
const WS_MODEL = window.CodeStudioWorkspaceModel;

// The names in apiClient whose requests belong to no workspace: the list of workspaces, SSH hosts.
function globalRequests() {
    const list = read('api.js').split('const apiClient = {')[1];
    return new Set(Array.from(list.matchAll(/^ {8}(\w+): [\s\S]*?'(\/api\/[^'?]*)/gm)).filter(match => !WS_MODEL.isScopedPath(match[2])).map(match => match[1]));
}

const REQUEST = /\b(?:apiClient\.(\w+)|gitApi|apiLines|api)\(/;
const NAMED = /\b(?:ask|askSurely|requestsOf\([^)]*\)|runWithInstance|runAsyncStep|bind|bindInstance)\(/;
const HEAD = /^(\s*)(?:async function\b|(?:const|let) \w+ = async\b|\w+: async\b|.*\basync (?:\([^)]*\)|\w+) => \{$|.*\basync function\s*\()/;

// A function that is handed its window as first parameter may be called when `state` no longer names it.
const HANDED = /^\s*(?:async )?function \w+\(\s*(?:target|instance)\b/;
// A head line with one of these binds its callback to a window.
const BINDS = /\b(?:bind|bindInstance|runWithInstance|ask)\(|\brequestsOf\([^)]*\)\(/;

// Whether the loop that starts at lines[index] has an await in it.
function loopAwaits(lines, index, indent) {
    for (let next = index + 1; next < lines.length; next += 1) {
        const line = lines[next];
        if (!line.trim()) continue;
        if (line.match(/^\s*/)[0].length <= indent && /^\s*[}\])]/.test(line)) return false;
        if (!/^\s*\/\//.test(line) && /\bawait\b/.test(line)) return true;
    }
    return false;
}

// Requests a function starts after an await, those in a loop with an await (from the second turn on they come after it),
// those in a then(), which always runs later, those in a function that is handed its window, and those in an unbound async
// callback of a late function or of a loop with an await.
function findUnnamed(source, global) {
    const found = [];
    const blocks = []; // open functions and loops, the inner one last
    source.split('\n').forEach((line, index, lines) => {
        if (/^\s*(\/\/|$)/.test(line)) return;
        const indent = line.match(/^\s*/)[0].length;
        while (blocks.length && indent <= blocks.at(-1).indent && /^\s*[}\])]/.test(line)) blocks.pop();
        const owner = blocks.findLast(block => block.type === 'function');
        const loop = blocks.findLast(block => block.type === 'loop');
        const request = REQUEST.exec(line);
        if (request && owner && !global.has(request[1])) {
            const late = owner.awaited || /\.then\(/.test(line.slice(0, request.index)) || (loop && blocks.indexOf(loop) > blocks.indexOf(owner) && /\bawait\b/.test(line));
            // The binding can stand in one of the three lines above, as in ask(() => or in ask(() => (a ? b, with ": c" here.
            const continued = /^\s*[?:.&|]/.test(line);
            const near = lines.slice(Math.max(0, index - 3), index).filter(text => continued || /(?:=>|\()\s*\{?$/.test(text)).join('\n');
            if (late && !NAMED.test(line.slice(0, request.index)) && !NAMED.test(near)) found.push(`${index + 1}: ${line.trim().slice(0, 120)}`);
        }
        // An await on a head line belongs to the function around it, not to the one that starts there.
        const around = blocks.findLast(block => block.type === 'function');
        if (around && /\bawait\b/.test(line)) around.awaited = true;
        if (HEAD.test(line) || HANDED.test(line)) {
            const lateCallback = !!around && !BINDS.test(line) && (around.awaited || blocks.some(block => block.type === 'loop' && block.awaits && blocks.indexOf(block) > blocks.indexOf(around)));
            blocks.push({ type: 'function', indent, awaited: HANDED.test(line) || lateCallback || /\.(?:then|finally|catch)\(/.test(line) });
        } else if (/^\s*(?:for|while) \(.*\{$/.test(line)) blocks.push({ type: 'loop', indent, awaits: loopAwaits(lines, index, indent) });
    });
    return found;
}

test('the search finds what it is made for', () => {
    const bad = `
    async function one(path) {
        const target = state;
        await something();
        const result = await apiClient.file(path);
    }
    async function two(files) {
        for (const file of files) {
            await apiClient.uploadFile('/', file);
        }
    }
    function three(tab) {
        return tab.pendingSave.then(async () => {
            await apiClient.writeFile(tab.path, '');
        });
    }
    function four(target) {
        return apiClient.file(target.path);
    }
    async function five(list) {
        await something();
        list.forEach(async item => {
            await apiClient.file(item);
        });
    }
    async function six(list) {
        for (const part of list) {
            part.forEach(async item => {
                const result = apiClient.file(item);
            });
            await something();
        }
    }`;
    const good = `
    async function one(path) {
        const ask = requestsOf(state);
        const first = await apiClient.file(path);
        await ask(() => apiClient.file(path));
        await runAsyncStep(target, () => apiClient.file(path));
        await apiClient.workspaces();
    }
    async function two(path) {
        const result = await apiClient.file(path);
    }
    function three(target) {
        return runWithInstance(target, () => apiClient.file(target.path));
    }
    async function four(button) {
        await something();
        button.onclick = bind(async () => {
            const result = await apiClient.file('a');
        });
    }`;
    assert.deepEqual(findUnnamed(bad, new Set()).map(line => line.split(':')[0]), ['5', '9', '14', '18', '23', '29']);
    assert.deepEqual(findUnnamed(good, new Set(['workspaces'])), []);
});

test('no request after an await without its window', () => {
    const global = globalRequests();
    ['workspaces', 'createWorkspace', 'remoteBrowse'].forEach(name => assert.ok(global.has(name), name));
    ['file', 'writeFile', 'deletePath', 'exec', 'search'].forEach(name => assert.ok(!global.has(name), name));
    const parts = fs.readdirSync(__dirname).filter(name => name.endsWith('.js') && name !== 'api.js');
    const found = parts.flatMap(part => findUnnamed(read(part), global).map(line => `${part}:${line}`));
    assert.deepEqual(found, [], 'take const ask = requestsOf(target) at the start of the function and send the request with ask(() => ...)');
});

// requestWindow() of api.js and place.js, with windows made for the test.
function load(windows) {
    const source = read('api.js');
    const from = source.indexOf('    // `state` names the window only');
    const to = source.indexOf('    // Every Git request goes through here.');
    const context = {
        WS_MODEL, window, instances: new Map(windows.map(item => [item.windowId, item])), errors: [], console: { error: text => context.errors.push(text) }, tr: (key, text) => text
    };
    return vm.runInNewContext(`(() => {
        let state = null;
        const currentInstance = () => state || Array.from(instances.values()).at(-1) || null;
        const isLiveInstance = instance => !!instance && instances.get(instance.windowId) === instance;
        const runWithInstance = (instance, fn) => { const previous = state; state = instance; try { return fn(); } finally { state = previous; } };
        ${read('place.js')}
        ${source.slice(from, to)}
        return { requestsOf, gitSteps, sameWorkspace, gitOwnerLive, requestWindow, runWithInstance, instances, errors, now: () => state };
    })()`, context);
}

// apiLines() with an answer that comes in these pieces.
function linesOf(pieces, { ok = true, body = '' } = {}) {
    const source = read('api.js');
    const context = {
        WS_MODEL, TextDecoder, FormData, instances: new Map(), console, tr: (key, text) => text, window: { CodeStudioAIModel: { retryAfterSeconds: () => 0 } }, workspaceNoteRequestError() {}, noteServerTime() {}, CONTAINER_MODEL: { needOfError: () => '' },
        fetch: async () => ({
            ok, status: ok ? 200 : 403, statusText: '', text: async () => body, headers: new Headers(),
            body: new ReadableStream({ start(to) { pieces.forEach(piece => to.enqueue(piece)); to.close(); } })
        })
    };
    return vm.runInNewContext(`(() => {
        let state = { windowId: 'a', workspaceId: 'local' };
        const currentInstance = () => state;
        const isLiveInstance = () => true;
        const runWithInstance = (instance, fn) => fn();
        ${source.slice(0, source.indexOf('    // Every Git request goes through here.'))}
        return apiLines;
    })()`, context);
}

test('an answer in lines is read piece by piece, each line when the one before is done', async () => {
    const bytes = new TextEncoder().encode('{"paths":["größe.txt","a\\nb"]}\n\n{"paths":["c"]}\n{"status":"ok"}');
    for (const size of [1, 7, 21, 1000]) {
        const pieces = [];
        for (let at = 0; at < bytes.length; at += size) pieces.push(bytes.slice(at, at + size));
        const seen = [];
        let busy = false;
        await linesOf(pieces)('/api/code-studio/files/list', async answer => {
            assert.equal(busy, false);
            busy = true;
            await new Promise(done => { setTimeout(done); });
            busy = false;
            seen.push(JSON.stringify(answer));
        });
        assert.deepEqual(seen, ['{"paths":["größe.txt","a\\nb"]}', '{"paths":["c"]}', '{"status":"ok"}'], String(size));
    }
});

test('an answer in lines that is refused or breaks off is an error', async () => {
    const refused = linesOf([], { ok: false, body: '{"error":"no","code":"permission_denied"}' });
    await assert.rejects(refused('/api/code-studio/files/list', () => assert.fail()), error => error.code === 'permission_denied' && error.status === 403);
    const seen = [];
    await assert.rejects(linesOf([new TextEncoder().encode('{"paths":["a"]}\n{"paths":["b')])('/api/code-studio/files/list', answer => { seen.push(answer); }), { name: 'SyntaxError' });
    assert.equal(seen.length, 1);
});

const FILE = '/api/code-studio/file?path=x';
const changed = sent => error => error.code === 'workspace_changed' && error.sent === sent;

test('requestsOf keeps the window and the workspace', async () => {
    const a = { windowId: 'a', workspaceId: 'local' };
    const b = { windowId: 'b', workspaceId: 'ws-1' };
    const studio = load([a, b]);
    const ask = studio.requestsOf(a);
    await null;
    assert.equal(await ask(() => studio.requestWindow(FILE)), a);
    assert.equal(studio.now(), null);
    await assert.rejects(ask(() => { throw new Error('refused'); }), /refused/);
    await assert.rejects(ask(() => Promise.reject(new Error('later'))), /later/);

    let sent = 0;
    await assert.rejects(ask(async () => { sent += 1; a.workspaceId = 'ws-2'; }), changed(true));
    await assert.rejects(ask(async () => { sent += 1; }), changed(false));
    assert.equal(sent, 1);

    const other = studio.requestsOf(b);
    studio.instances.delete('b');
    await assert.rejects(other(async () => { sent += 1; }), changed(false));
    assert.equal(sent, 1);
});

test('the steps of a Git action stay in their repository, and what was done counts', async () => {
    const a = { windowId: 'a', workspaceId: 'local', gitReview: { of: 'orbit' } };
    const studio = load([a]);
    const review = a.gitReview;
    const ask = studio.runWithInstance(a, () => studio.gitSteps());
    assert.ok(studio.gitOwnerLive(a, review));
    // The files are at the server by the time the window shows another repository: that is reported, and nothing more is sent.
    assert.equal(await ask(async () => { a.gitReview = { of: 'other' }; return 'staged'; }), 'staged');
    assert.equal(ask.here(), false);
    let sent = 0;
    await assert.rejects(ask(async () => { sent += 1; }), changed(false));
    assert.equal(sent, 0);
    assert.equal(studio.gitOwnerLive(a, review), false);
    a.gitReview = review;
    assert.ok(ask.here());
    studio.instances.delete('a');
    assert.equal(studio.gitOwnerLive(a, review), false);
});

test('a request without a window is reported, and with two windows it is not sent', () => {
    const a = { windowId: 'a', workspaceId: 'local' };
    const alone = load([a]);
    assert.equal(alone.requestWindow(FILE), a);
    assert.equal(alone.errors.length, 1);
    assert.equal(alone.requestWindow('/api/code-studio/workspaces'), a);
    assert.equal(alone.errors.length, 1);

    const two = load([a, { windowId: 'b', workspaceId: 'ws-1' }]);
    assert.throws(() => two.requestWindow(FILE), changed(false));
    assert.equal(two.runWithInstance(a, () => two.requestWindow(FILE)), a);
});
