// When a window opens the files that come from the desktop, tested with the functions of desktop-files.js.
// Run: node --test ui/js/desktop/apps/code-studio/desktop-files.test.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');

const source = fs.readFileSync(path.join(__dirname, 'desktop-files.js'), 'utf8').replace(/\r\n/g, '\n');

// One window. Its functions run with it, opened are the files in their order, finish() lets the oldest one arrive.
function openWindow(values) {
    const state = Object.assign({ windowId: '1', context: {}, launchPaths: [], booted: false, tabsKnown: false }, values);
    const opened = [], waiting = [];
    const open = file => { opened.push(file); return new Promise(resolve => waiting.push(resolve)); };
    const api = vm.runInNewContext(`(() => {
        const isLiveInstance = () => true, workspaceIsRemote = () => false, runAsyncStep = (_, step) => step();
        ${source}
        return { openWhenReady, openLaunchPaths };
    })()`, { state, openPath: open });
    return { state, opened, drop: file => api.openWhenReady(file, true, open), ready: () => { state.booted = true; return api.openLaunchPaths(); },
        finish: () => { waiting.shift()(); return new Promise(resolve => setImmediate(resolve)); } };
}

test('a file waits until the tabs of last time are known, not until all of them are read', () => {
    const window = openWindow();
    window.drop('a');
    assert.deepEqual(window.opened, [], 'the workspace is not there yet');
    const second = openWindow({ tabsKnown: true });
    second.drop('b');
    assert.deepEqual(second.opened, ['b'], 'a slow tab holds nobody up');
});

test('files keep their order, so that the last wish is in front', async () => {
    const window = openWindow({ launchPaths: ['a'], context: { path: 'a' } });
    window.drop('b');
    window.state.tabsKnown = true;
    window.drop('c');
    const all = window.ready();
    await window.finish();
    window.drop('d');
    assert.deepEqual(window.opened, ['a', 'b']);
    for (let i = 0; i < 3; i++) await window.finish();
    await all;
    assert.deepEqual(window.opened, ['a', 'b', 'c', 'd']);
    assert.equal(window.state.context.path, '', 'a reload does not open it again');
});
