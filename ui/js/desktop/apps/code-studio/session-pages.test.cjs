// Two tabs of the browser with the same workspace, and the windows after a reload, tested with the functions of session.js.
// Run: node --test ui/js/desktop/apps/code-studio/session-pages.test.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');

const read = name => fs.readFileSync(path.join(__dirname, name), 'utf8').replace(/\r\n/g, '\n');
const session = read('session.js');
const section = session.slice(session.indexOf('/* ---- This tab of the browser ---- */'), session.indexOf('/* ---- Windows and their places ---- */'));
assert.ok(section.length > 500);

function storage(values = new Map()) {
    return { values, getItem: key => (values.has(key) ? values.get(key) : null), setItem: (key, value) => { values.set(key, String(value)); } };
}

// One page: its own storage, and the one all pages of the browser share.
function openPage(shared, own = storage()) {
    const window = { sessionStorage: own };
    vm.runInNewContext(read('session-model.js'), { window });
    vm.runInNewContext(read('workspace-model.js'), { window });
    const instances = new Map();
    const page = vm.runInNewContext(`(() => {
        let state = null;
        const on = (name, handler) => { listeners.push(handler); };
        const SESSION_MODEL = window.CodeStudioSessionModel, WS_MODEL = window.CodeStudioWorkspaceModel;
        // Not locked here: sealed-values.js has the same functions, see session-names-model.test.cjs.
        const sessionsOf = { browser: localStorage, page: window.sessionStorage };
        ${section}
        return { readSession, writeSession, lastWorkspace, rememberWorkspace, rememberWindows, start: paths => { state = { launchPaths: paths || [] }; return workspaceToStartWith(); } };
    })()`, { window, localStorage: shared, instances, listeners: [], setTimeout, console });
    return Object.assign(page, {
        own, instances,
        save: (id, tabs) => page.writeSession(id, 1, { openTabs: tabs }),
        tabs: id => { const found = page.readSession(id, 1); return found && Array.from(found.openTabs); },
        window: (id, workspace, depth) => instances.set(id, { sessionWorkspace: workspace, root: { closest: () => ({ style: { zIndex: String(depth) } }) } })
    });
}

test('each page keeps its own tabs, a new one starts with what was there last', () => {
    const shared = storage();
    const first = openPage(shared);
    const second = openPage(shared);
    first.save('local', ['/workspace/a.go']);
    assert.deepEqual(second.tabs('local'), ['/workspace/a.go']);
    second.save('local', ['/workspace/b.go']);
    first.rememberWorkspace('local');
    second.rememberWorkspace('ws-1');
    // Both are loaded again.
    assert.deepEqual([openPage(shared, first.own).tabs('local'), openPage(shared, second.own).tabs('local')], [['/workspace/a.go'], ['/workspace/b.go']]);
    assert.deepEqual([openPage(shared, first.own).start(), openPage(shared, second.own).start(), openPage(shared).start()], ['local', 'ws-1', 'ws-1']);
    assert.deepEqual(openPage(shared).tabs('local'), ['/workspace/b.go']);
});

test('after a reload every window has its workspace again, the one in front last', () => {
    const page = openPage(storage());
    page.window('1', 'ws-1', 12);
    page.window('2', 'local', 7);
    page.rememberWindows();
    const next = openPage(storage(), page.own);
    assert.deepEqual([next.start(), next.start(), next.start()], ['local', 'ws-1', 'local']);
    const launched = openPage(storage(), page.own);
    assert.deepEqual([launched.start(['/workspace/a.go']), launched.start()], ['local', 'ws-1'], 'a file of the desktop is on this computer');
});

test('an own copy that cannot be written any more does not hide the newer one', () => {
    const shared = storage(), own = storage();
    const page = openPage(shared, own);
    assert.equal(page.save('local', ['/workspace/old.go']), true);
    const room = own.values.get('aurago.codeStudio.workspaceSessions.v1').length, write = own.setItem;
    own.setItem = (key, value) => { if (String(value).length > room) throw new Error('QuotaExceededError'); write(key, value); };
    assert.equal(page.save('local', ['/workspace/old.go', '/workspace/new.go']), true, 'the shared one has room');
    assert.deepEqual(openPage(shared, own).tabs('local'), ['/workspace/old.go', '/workspace/new.go']);
    shared.setItem = () => { throw new Error('QuotaExceededError'); };
    assert.equal(page.save('local', ['/workspace/a.go', '/workspace/b.go', '/workspace/c.go']), false);
});

test('without a storage of its own a page still starts', () => {
    const shared = storage();
    const page = openPage(shared, null);
    page.rememberWorkspace('ws-1');
    page.rememberWindows();
    assert.equal(page.start(), 'ws-1');
    assert.equal(page.tabs('local'), null);
});
