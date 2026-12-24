// Tests that a rename of a symbol over several files and the rename or removal of a file stay in their window and workspace.
// Run: node --test ui/js/desktop/apps/code-studio/editor-requests.test.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');

const read = name => fs.readFileSync(path.join(__dirname, name), 'utf8').replace(/\r\n/g, '\n');
const part = (name, from, to) => {
    const source = read(name);
    const start = source.indexOf(from);
    const end = source.indexOf(to, start);
    assert.ok(start >= 0 && end > start, name + ': ' + from);
    return source.slice(start, end);
};

// Two windows: the work runs in "a", "b" was used last. Every request notes the window it is sent for.
function load(answer) {
    const a = { windowId: 'a', workspaceId: 'local', openTabs: [] };
    const b = { windowId: 'b', workspaceId: 'ws-1' };
    const context = { a, b, answer, sent: [], instances: new Map([['a', a], ['b', b]]) };
    const work = vm.runInNewContext(`(() => {
        let state = null;
        const isLiveInstance = instance => !!instance && instances.get(instance.windowId) === instance;
        const runWithInstance = (instance, fn) => { const previous = state; state = instance; try { return fn(); } finally { state = previous; } };
        const runAsyncStep = async (instance, fn) => (isLiveInstance(instance) ? runWithInstance(instance, () => fn(instance)) : undefined);
        const send = (kind, path) => {
            sent.push([kind, path, state ? state.windowId + ':' + state.workspaceId : 'nobody'].join(' '));
            return Promise.resolve(answer(kind, path, { a, b, instances }));
        };
        const apiClient = { file: path => send('read', path) };
        const putFile = path => send('write', path);
        const workspaceChangedError = sent => Object.assign(new Error('codeStudio.workspaceChanged'), { code: 'workspace_changed', sent });
        const DOC = { splitDiskText: text => ({ text, eol: '\\n' }), joinDiskText: text => text, saveErrorKind: () => 'other' };
        const CodeStudioLSPEdits = { planTextEdits: text => ({ text: text + '!' }) };
        const LSP_ACT_INVALID_TEXT = '\\uFFFD';
        const lspActOpenTab = () => null, lspActApplyToTab = () => ({ ok: true, buffer: true });
        const lspActFailure = (label, err) => label + ': ' + err.message, lspActReadOnlyText = () => 'read-only';
        const searchResultLabel = path => path, canWrite = () => true, tr = key => key, reloadCleanTabFromDisk = async () => {};
        ${part('document-files.js', '    // Paths are the same in every workspace.', '    /* ---- Reading ---- */')}
        ${part('lsp-actions.js', '    async function lspActApplyFiles(', '    // Open files change in their buffer and stay unsaved.')}
        const isVirtualTab = () => false, scheduleGitRefresh = () => sent.push('git ' + state.windowId);
        ${part('documents.js', '    async function mutatePath(', '    async function openFileFromDialog(')}
        return {
            run: files => lspActApplyFiles(a, files.map(path => ({ path, count: 1, batches: [] })), {}, sameWorkspace(a)),
            mutate: path => mutatePath(a, { path }, () => send('delete', path))
        };
    })()`, context);
    return { ...work, a, sent: context.sent };
}

const file = { content: 'text', sha: '1' };

test('every file is read and written for the window of the rename', async () => {
    const { run, sent } = load(() => file);
    const report = await run(['one', 'two']);
    assert.deepEqual(sent, ['read one a:local', 'write one a:local', 'read two a:local', 'write two a:local']);
    assert.deepEqual([report.files, report.failures.length], [2, 0]);
});

test('nothing is written after the window has changed its workspace', async () => {
    const { run, sent } = load((kind, path, { a }) => {
        if (path === 'two') a.workspaceId = 'ws-2';
        return file;
    });
    const report = await run(['one', 'two', 'three']);
    assert.deepEqual(sent, ['read one a:local', 'write one a:local', 'read two a:local']);
    assert.deepEqual([...report.written], ['one']);
    assert.deepEqual([...report.failures], ['two: codeStudio.workspaceChanged', 'three: codeStudio.workspaceChanged']);
});

test('nothing is written after the window has closed', async () => {
    const { run, sent } = load((kind, path, { instances }) => {
        instances.delete('a');
        return file;
    });
    await run(['one', 'two']);
    assert.deepEqual(sent, ['read one a:local']);
});

test('a file is removed for the window that asked for it', async () => {
    const { mutate, sent } = load(() => null);
    assert.equal(await mutate('one'), true);
    assert.deepEqual(sent, ['delete one a:local', 'git a']);
});

test('no file is removed when the workspace changes while a save is on its way', async () => {
    const { mutate, a, sent } = load(() => null);
    a.openTabs.push({ path: 'one', pendingSave: Promise.resolve().then(() => { a.workspaceId = 'ws-2'; }) });
    await assert.rejects(mutate('one'), { code: 'workspace_changed', sent: false }); // The user is told that it was not done.
    assert.deepEqual(sent, []);
});
