// Tests for a change of a language server over several files: it is written into all of them, or into none when one is another
// version by then.
// Run: node --test ui/js/desktop/apps/code-studio/lsp-versions.test.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');

const read = name => fs.readFileSync(path.join(__dirname, name), 'utf8').replace(/\r\n/g, '\n');

const window = {};
vm.runInNewContext(read('lost-answer.js'), { window });
vm.runInNewContext(read('place-model.js'), { window });
const shared = { exports: {} };
vm.runInNewContext(read('document-model.js'), { module: shared });
window.CodeStudioDocumentModel = shared.exports;

// disk: path -> text. tabs: { path, text, modified, live }, live while its editor is on screen.
function load(disk, tabs = []) {
    const target = { windowId: 'a', workspaceId: 'local', openTabs: tabs };
    const asked = [];
    const context = vm.createContext({
        window, target, asked,
        apiClient: {
            async file(name) {
                asked.push(name);
                if (!(name in disk)) throw Object.assign(new Error('gone'), { status: 404 });
                return { content: disk[name], sha: 'sha of ' + disk[name], binary: disk[name].includes('\0') };
            }
        }
    });
    const parts = vm.runInContext(`(() => {
        let state = target;
        const DOC = window.CodeStudioDocumentModel;
        const isLiveInstance = () => true, runWithInstance = (instance, fn) => fn(), runAsyncStep = async (instance, fn) => fn();
        const tr = (key, text, vars) => key.replace('codeStudio.', '') + ' ' + (vars && vars.path || '');
        const searchResultLabel = name => name, lspActFailure = (label, err) => label + ': ' + err.message, lspActMovedText = label => label + ': moved';
        const LSP_ACT_INVALID_TEXT = String.fromCharCode(0xfffd);
        const lspActOpenTab = name => target.openTabs.find(tab => tab.path === name) || null, lspActLiveView = tab => tab.live ? {} : null, lspActDocKey = tab => tab.text;
        ${read('place.js')}
        ${read('lsp-versions.js')}
        return { lspActKeepVersions, lspActCompareVersions, sameWorkspace };
    })()`, context);
    const here = parts.sameWorkspace(target);
    return {
        target, asked, disk, tabs,
        keep: (files, settings = {}) => parts.lspActKeepVersions(target, files, settings, here),
        compare: files => parts.lspActCompareVersions(target, files, here)
    };
}

const files = (...names) => names.map(name => ({ path: name, count: 1, batches: [] }));
const said = ({ moved }) => Array.from(moved, ({ file, why }) => `${file.path} ${why}`); // An array of this realm.

test('files that are as they were may be written, with the sha they have', async () => {
    const list = files('one', 'two');
    const studio = load({ one: 'a', two: 'b\r\nc\r\n' });
    assert.deepEqual(said(await studio.keep(list)), []);
    const { moved, now } = await studio.compare(list);
    assert.equal(moved.length, 0);
    assert.deepEqual({ ...now.get('two') }, { text: 'b\nc\n', eol: '\r\n', sha: 'sha of b\r\nc\r\n' });
});

test('one file with two more lines on top stops all of them', async () => {
    const list = files('one', 'two', 'three');
    const studio = load({ one: 'a', two: 'b', three: 'c' });
    await studio.keep(list);
    studio.disk.two = '\n\nb';
    assert.deepEqual(said(await studio.compare(list)), ['two changed']);
    delete studio.disk.three;
    assert.deepEqual(said(await studio.compare(list)), ['two changed', 'three changed']);
});

test('what was typed while the server was thinking counts as well', async () => {
    const tab = { path: 'one', text: 'a', live: true };
    const list = files('one');
    const studio = load({ one: 'a' }, [tab]);
    const docsBefore = new Map([[tab, 'a']]);
    tab.text = 'ab';
    assert.deepEqual(said(await studio.keep(list, { docsBefore })), ['one changed']);
    assert.equal(studio.asked.length, 0); // The text of an open file is not read from the disk.
});

test('unsaved text of a tab that is not in front is unknown to the server', async () => {
    const tab = { path: 'one', text: 'mine', modified: true, live: false };
    const list = files('one');
    assert.deepEqual(said(await load({ one: 'a' }, [tab]).keep(list)), ['one unsaved']);
});

test('a file may be opened or closed meanwhile as long as the text is the same', async () => {
    const tab = { path: 'one', text: 'a', live: true };
    const list = files('one', 'two');
    const studio = load({ one: 'a', two: 'b' }, [tab]);
    await studio.keep(list);
    studio.target.openTabs = [{ path: 'two', text: 'b', live: true }];
    assert.deepEqual(said(await studio.compare(list)), []);
    studio.target.openTabs[0].text = 'bb';
    assert.deepEqual(said(await studio.compare(list)), ['two changed']);
});

test('what cannot be changed at all has a sentence before the user is asked', async () => {
    const list = files('picture', 'nowhere', 'broken');
    const studio = load({ picture: 'a\0b', broken: 'a' + String.fromCharCode(0xfffd) });
    await studio.keep(list);
    assert.deepEqual(list.map(({ base }) => base.problem), ['replaceSkippedEncoding picture', 'nowhere: gone', 'replaceSkippedEncoding broken']);
});

test('in another workspace the same names are other files', async () => {
    const list = files('one');
    const studio = load({ one: 'a' });
    await studio.keep(list);
    studio.target.workspaceId = 'ws-1';
    await assert.rejects(studio.compare(list), { code: 'workspace_changed' });
});
