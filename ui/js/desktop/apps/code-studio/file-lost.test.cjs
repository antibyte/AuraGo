// Tests for changes of files whose answer got lost: what is said afterwards is what the folder shows.
// Run: node --test ui/js/desktop/apps/code-studio/file-lost.test.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');

const read = name => fs.readFileSync(path.join(__dirname, name), 'utf8').replace(/\r\n/g, '\n');

const window = { CodeStudioUndoModel: { MAX_FILES: 200 } };
vm.runInNewContext(read('lost-answer.js'), { window });
vm.runInNewContext(read('place-model.js'), { window });
const shared = { exports: {} };
vm.runInNewContext(read('document-model.js'), { module: shared });
window.CodeStudioDocumentModel = shared.exports;

const NOW = Date.parse('2026-12-24T12:00:00Z');
const lost = () => Object.assign(new Error('502'), { status: 502 });
const gone = () => Object.assign(new Error('404'), { status: 404, code: 'file_not_found' });

// disk: path -> text. does: what the server still does with a request whose answer gets lost, 'late' after two looks, false for
// nothing. dead: nobody answers after it.
function load(disk, { does = true, dead = false } = {}) {
    const target = { windowId: 'a', workspaceId: 'local', openTabs: [], treeCache: {} };
    const versions = [];
    let looks = 0;
    let work = null;
    const keep = name => versions.unshift({ id: 'v' + versions.length, path: name, sha: 'sha of ' + disk[name], size: disk[name].length, created_at: new Date(NOW + 1000).toISOString() });
    const change = run => async () => {
        if (does === 'late') work = run;
        else if (does) run();
        throw lost();
    };
    const alive = () => { if (dead) throw lost(); };
    const folder = name => name.slice(0, name.lastIndexOf('/'));
    const context = vm.createContext({
        window, target, NOW, setTimeout: run => { run(); },
        apiClient: {
            deletePath: name => change(() => Object.keys(disk).filter(one => one === name || one.startsWith(name + '/')).forEach(one => { keep(one); delete disk[one]; }))(),
            renamePath: (from, to) => change(() => { if (to in disk) keep(to); disk[to] = disk[from]; delete disk[from]; })(),
            copyPath: (from, to) => change(() => { if (to in disk) keep(to); disk[to] = disk[from]; })(),
            writeFile: (name, content) => change(() => { disk[name] = content; })(),
            restoreVersion: ({ path: name }) => change(() => { disk[name] = 'old'; })(),
            async files(at) {
                alive();
                looks += 1;
                if (looks === 3 && work) work();
                return { files: Object.keys(disk).filter(name => folder(name) === at).map(name => ({ path: name, type: 'file', size: disk[name].length })) };
            },
            async file(name) {
                alive();
                if (!(name in disk)) throw gone();
                return { content: disk[name], sha: 'sha of ' + disk[name] };
            },
            async fileHistory(name) {
                alive();
                return { versions: versions.filter(version => version.path === name) };
            }
        }
    });
    const parts = vm.runInContext(`(() => {
        let state = null; // Nobody may read it outside of its window.
        const DOC = window.CodeStudioDocumentModel;
        const FILE_MOVES = { isWithin: (name, folder) => name === folder || name.startsWith(folder + '/') }, TREE_MODEL = { isInside: (name, folder) => name.startsWith(folder + '/') };
        const isLiveInstance = () => true, isVirtualTab = () => false, isSourceTab = () => true;
        const runWithInstance = (instance, fn) => { const before = state; state = instance; try { return fn(); } finally { state = before; } };
        const parentPath = name => name.slice(0, name.lastIndexOf('/')), runsNow = () => NOW, tr = (key, _text, vars) => (vars ? key + ' ' + vars.names : key);
        const fileNames = list => list.map(item => item.path).join(), errorText = err => err.message;
        ${read('place.js')}
        ${read('file-lost.js')}
        return { SURELY, requestsOf, failedFilesText, nothingDoneText };
    })()`, context);
    return { ...parts, surely: parts.SURELY, ask: parts.requestsOf(target), target, disk, versions };
}

const plain = value => JSON.parse(JSON.stringify(value)); // Arrays of another realm are not strictly equal.
const kept = answer => plain(answer.kept.map(({ path: name, sha }) => [name, sha]));

test('a file that is gone was deleted, and the undo knows its version', async () => {
    const studio = load({ '/w/a': 'one', '/w/b': 'two' });
    const answer = await studio.surely.remove(studio.ask, { path: '/w/a', type: 'file' });
    assert.deepEqual(kept(answer), [['/w/a', '']]);
    assert.equal(answer.partly, false);
});

test('a file that is still there was not deleted', async () => {
    const studio = load({ '/w/a': 'one' }, { does: false });
    await assert.rejects(studio.surely.remove(studio.ask, { path: '/w/a', type: 'file' }), { code: 'answer_lost', looked: true, message: 'codeStudio.lostNothing' });
});

test('the server may still be at it', async () => {
    const studio = load({ '/w/a': 'one' }, { does: 'late' });
    assert.deepEqual(kept(await studio.surely.remove(studio.ask, { path: '/w/a', type: 'file' })), [['/w/a', '']]);
});

test('without another answer nobody claims to know', async () => {
    const studio = load({ '/w/a': 'one' }, { dead: true });
    await assert.rejects(studio.surely.remove(studio.ask, { path: '/w/a', type: 'file' }), { code: 'answer_lost', looked: false, message: 'codeStudio.lostUnknown' });
});

test('of a folder the undo knows what the tree has shown, and says when that is not all', async () => {
    const studio = load({ '/w/d/a': 'one', '/w/d/e/b': 'two' });
    studio.target.treeCache = { '/w': [{ path: '/w/d', type: 'directory' }], '/w/d': [{ path: '/w/d/a', type: 'file', size: 3 }, { path: '/w/d/e', type: 'directory' }] };
    const answer = await studio.surely.remove(studio.ask, { path: '/w/d', type: 'directory' });
    assert.deepEqual(kept(answer), [['/w/d/a', '']]);
    assert.equal(answer.partly, true);
});

test('a move is done when the old place is empty and the new one is not', async () => {
    const studio = load({ '/w/a': 'one', '/w/b': 'two' });
    assert.deepEqual(plain(await studio.surely.move(studio.ask, '/w/a', '/w/c')), {});
    assert.deepEqual(kept(await studio.surely.move(studio.ask, '/w/c', '/w/b', true)), [['/w/b', 'sha of one']]); // Undo brings back what was replaced.
    const idle = load({ '/w/a': 'one' }, { does: false });
    await assert.rejects(idle.surely.move(idle.ask, '/w/a', '/w/c'), { code: 'answer_lost' });
});

test('a copy that replaces is only one when the text is the same', async () => {
    const studio = load({ '/w/a': 'one', '/w/b': 'two' });
    assert.deepEqual(kept(await studio.surely.copy(studio.ask, '/w/a', '/w/b', true)), [['/w/b', 'sha of one']]);
    const idle = load({ '/w/a': 'one', '/w/b': 'two' }, { does: false });
    await assert.rejects(idle.surely.copy(idle.ask, '/w/a', '/w/b', true), { code: 'answer_lost' });
});

test('a text has arrived when the disk has it', async () => {
    const studio = load({ '/w/a': 'one' });
    assert.deepEqual(plain(await studio.surely.write(studio.ask, '/w/a', 'new', { sha: 'x' })), { sha: 'sha of new' });
    const idle = load({ '/w/a': 'one' }, { does: false });
    await assert.rejects(idle.surely.write(idle.ask, '/w/a', 'new', { sha: 'x' }), { code: 'answer_lost' });
});

test('a refusal is a refusal, and nothing is read', async () => {
    const studio = load({ '/w/a': 'one' });
    await assert.rejects(studio.surely.upload(studio.ask, '/w/a', 3, false, async () => { throw Object.assign(new Error('taken'), { status: 409, code: 'file_exists' }); }), { code: 'file_exists' });
});

test('in another workspace nobody looks for the file', async () => {
    const studio = load({ '/w/a': 'one' });
    await assert.rejects(studio.surely.upload(studio.ask, '/w/a', 3, false, async () => {
        studio.target.workspaceId = 'ws-1';
        throw lost();
    }), { code: 'workspace_changed' });
});

test('of a file that nobody can look at now it is not said that nothing happened', async () => {
    const failure = async (options, name) => {
        const studio = load({ [name]: 'one' }, { does: false, ...options });
        return { path: name, error: await studio.surely.remove(studio.ask, { path: name, type: 'file' }).catch(err => err) };
    };
    const { failedFilesText, nothingDoneText } = load({});
    const seen = await failure({}, '/w/seen');
    const unsure = await failure({ dead: true }, '/w/unsure');
    assert.equal(nothingDoneText('Nothing was deleted', [seen]), 'Nothing was deleted');
    assert.equal(failedFilesText([seen]), 'codeStudio.undoFailed /w/seen');
    assert.equal(nothingDoneText('Nothing was deleted', [seen, unsure]), 'codeStudio.filesNobodyKnows');
    assert.equal(failedFilesText([seen, unsure]), 'codeStudio.undoFailed /w/seen codeStudio.filesUnsure /w/unsure');
});
