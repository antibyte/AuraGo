'use strict';

// The rules of what a browser remembers of each workspace, also with several windows of one workspace.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const mod = { exports: {} };
vm.runInNewContext(fs.readFileSync(path.join(__dirname, 'session-model.js'), 'utf8'), { module: mod, window: {} });
const S = mod.exports;

const json = value => JSON.parse(JSON.stringify(value));
const same = (actual, expected, message) => assert.deepEqual(json(actual), expected, message);
const files = (count, name = 'f') => Array.from({ length: count }, (_, index) => `/workspace/${name}${index}.go`);

function memoryStorage() {
    const values = new Map();
    return {
        getItem: key => (values.has(key) ? values.get(key) : null),
        setItem: (key, value) => { values.set(key, String(value)); },
        stored: () => JSON.parse(values.get(S.SESSIONS_KEY) || '{}')
    };
}

test('a session is cleaned: only paths of the workspace, pins only of open tabs, an index that exists', () => {
    const storage = memoryStorage();
    assert.equal(S.SESSIONS_KEY, 'aurago.codeStudio.workspaceSessions.v1');
    const own = '/workspace/a.go';
    assert.ok(S.write(storage, 'ws-1', 1, { openTabs: [own, '/etc/passwd', '/workspace/../x', '/workspace/', 7], pinnedTabs: [own, own, '/workspace/missing', 7], activeTabIndex: 5 }, 1000));
    const session = S.read(storage, 'ws-1');
    same([session.openTabs, session.pinnedTabs, session.activeTabIndex], [[own], [own], 0]);
    assert.equal(S.read(storage, 'local'), null, 'a workspace without a record was never used');
    storage.setItem(S.SESSIONS_KEY, '{broken');
    assert.equal(S.read(storage, 'ws-1'), null);
    storage.setItem(S.SESSIONS_KEY, '[]');
    assert.equal(S.read(storage, 'ws-1'), null);
    assert.equal(S.write(storage, 'not an id', 1, {}), false);
});

test('all tabs are kept up to the limit, and the active one in any case', () => {
    const storage = memoryStorage();
    S.write(storage, 'local', 1, { openTabs: files(60), activeTabIndex: 41 });
    const session = S.read(storage, 'local');
    assert.equal(session.openTabs.length, 60);
    assert.equal(session.openTabs[session.activeTabIndex], '/workspace/f41.go');
    S.write(storage, 'local', 1, { openTabs: files(260), activeTabIndex: 250 });
    const cut = S.read(storage, 'local');
    assert.equal(cut.openTabs.length, S.MAX_TABS);
    assert.equal(cut.openTabs[cut.activeTabIndex], '/workspace/f250.go');
});

test('the workspaces used last stay, the container always', () => {
    const storage = memoryStorage();
    S.write(storage, 'local', 1, { openTabs: files(1) }, 1);
    S.write(storage, 'w1', 1, {}, 10);
    S.write(storage, 'w1', 2, {}, 5000);
    for (let index = 0; index < 40; index += 1) S.write(storage, 'x' + index, 1, {}, 100 + index);
    const keys = Object.keys(storage.stored());
    assert.equal(new Set(keys.map(key => key.split('#')[0])).size, S.MAX_WORKSPACES);
    ['local', 'w1', 'w1#2', 'x39'].forEach(key => assert.ok(keys.includes(key), key));
    assert.ok(!keys.includes('x0'));
    assert.ok(S.forget(storage, 'w1'));
    assert.ok(!Object.keys(storage.stored()).some(key => key.startsWith('w1')), 'every place is forgotten');
});

test('two windows of a workspace do not write over each other', () => {
    const storage = memoryStorage();
    assert.equal(S.freePlace([]), 1);
    assert.equal(S.freePlace([1, 3]), 2);
    assert.equal(S.freePlace([1, 2, 3, 4]), 0, 'a fifth window stores nothing');
    S.write(storage, 'local', 1, { openTabs: ['/workspace/a.go'] });
    S.write(storage, 'local', 2, { openTabs: ['/workspace/b.go'] });
    same([S.read(storage, 'local', 1).openTabs, S.read(storage, 'local', 2).openTabs], [['/workspace/a.go'], ['/workspace/b.go']]);
    S.changeRecent(storage, 'local', () => [{ path: '/workspace/r.go', at: 5 }]);
    // The first window closes, the second one becomes the first.
    S.swapPlaces(storage, 'local', 1, 2);
    same([S.read(storage, 'local', 1).openTabs, S.read(storage, 'local', 2).openTabs], [['/workspace/b.go'], ['/workspace/a.go']]);
    same(S.readRecent(storage, 'local'), [{ path: '/workspace/r.go', at: 5 }], 'the recent files stay with the workspace');
});

test('a window that stored nothing yet can take the first place', () => {
    const storage = memoryStorage();
    S.write(storage, 'local', 1, { openTabs: ['/workspace/a.go'] });
    S.changeRecent(storage, 'local', () => ['/workspace/a.go']);
    S.swapPlaces(storage, 'local', 1, 2);
    same(S.read(storage, 'local', 1).openTabs, []);
    same(S.readRecent(storage, 'local'), [{ path: '/workspace/a.go', at: 0 }]);
    same(S.read(storage, 'local', 2).openTabs, ['/workspace/a.go']);
});

test('recent files: one list for the workspace, newest first, never written with a session', () => {
    const storage = memoryStorage();
    S.changeRecent(storage, 'ws-1', list => S.withRecent(list, '/workspace/a.go', 1));
    S.changeRecent(storage, 'ws-1', list => S.withRecent(list, '/workspace/src/b.go', 2));
    S.changeRecent(storage, 'ws-1', list => S.withRecent(list, '/workspace/a.go', 3));
    S.write(storage, 'ws-1', 1, { openTabs: [], recentFiles: ['/workspace/old.go'] });
    S.write(storage, 'ws-1', 2, { openTabs: [] });
    const expected = [{ path: '/workspace/a.go', at: 3 }, { path: '/workspace/src/b.go', at: 2 }];
    same(S.readRecent(storage, 'ws-1'), expected);
    same(S.read(storage, 'ws-1', 2).recentFiles, expected);
    S.changeRecent(storage, 'ws-1', () => files(30));
    assert.equal(S.readRecent(storage, 'ws-1').length, S.MAX_RECENT);
});

test('a renamed or deleted folder takes its recent files along', () => {
    const list = [{ path: '/workspace/src/a.go', at: 1 }, { path: '/workspace/srcs.go', at: 2 }];
    same(S.renameRecent(list, '/workspace/src', '/workspace/lib'), [{ path: '/workspace/lib/a.go', at: 1 }, list[1]]);
    same(S.renameRecent(list, '/workspace/src', ''), [list[1]]);
});

test('what an older build stored is read, and what it did not store is not made up', () => {
    const session = S.sanitize({ openTabs: ['/workspace/a.go'], recentFiles: ['/workspace/a.go'], activeTabIndex: 0, updatedAt: 7 });
    same(session.recentFiles, [{ path: '/workspace/a.go', at: 0 }]);
    assert.equal('folders' in session, false);
    assert.equal('layout' in session, false);
});

test('the start page comes back alone only in a window without tabs', () => {
    const { sanitize } = mod.exports;
    assert.equal(sanitize({ openTabs: [], start: true }).start, true);
    assert.equal('start' in sanitize({ openTabs: ['/workspace/a.go'], start: true }), false);
    assert.equal('start' in sanitize({ openTabs: [] }), false);
});

test('comparisons are kept beside the files, and one column or two for the window', () => {
    const diff = { key: 'k', left: { type: 'git', ref: ':0', path: '/workspace/a.go' }, right: { type: 'file', path: '/workspace/a.go' } };
    const clean = S.sanitize({ openTabs: ['/workspace/a.go'], diffs: [diff, 'no', null], diffMode: 'unified' });
    same(clean.diffs, [diff]);
    assert.equal(clean.diffMode, 'unified');
    const none = S.sanitize({ openTabs: ['/workspace/a.go'], diffs: 'x', diffMode: 'both' });
    assert.deepEqual(['diffs' in none, 'diffMode' in none], [false, false]);
    assert.equal(S.sanitize({ openTabs: [], diffs: Array(100).fill(diff) }).diffs.length, 40);
});

test('only folders whose parents are open are read again, parents first', () => {
    const top = '/workspace';
    same(S.visibleFolders(['/workspace/a/b', '/workspace/a', '/workspace/x/y', '/elsewhere', '/workspace/a/b/c'], top), ['/workspace/a', '/workspace/a/b', '/workspace/a/b/c']);
    same(S.visibleFolders([], top), []);
});

test('the pages beside a text and the files open as text come back, each at its place', () => {
    const storage = memoryStorage();
    const [a, b] = ['/workspace/a.md', '/workspace/logo.svg'];
    const beside = [{ path: a, at: 9, active: true }, { path: '/etc/passwd', at: 0 }, { path: b, at: 1, active: 'yes' }, { path: b, at: 0 }, { path: a, at: -1 }, null, 'x'];
    assert.ok(S.write(storage, 'ws-1', 1, { openTabs: [a, b], activeTabIndex: 0, beside, asText: [b, '/workspace/closed.svg', 3] }, 1000));
    const session = S.read(storage, 'ws-1');
    same(session.beside, [{ path: b, at: 1, active: false }, { path: a, at: 3, active: true }]);
    same(session.asText, [b]);
    assert.ok(S.write(storage, 'ws-1', 1, { openTabs: [a], activeTabIndex: 0 }, 2000));
    const older = S.read(storage, 'ws-1');
    same([older.beside, older.asText], [[], []]);
});
