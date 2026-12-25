'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');

const window = {};
vm.runInNewContext(fs.readFileSync(path.join(__dirname, 'session-names-model.js'), 'utf8'), { window });
const M = window.CodeStudioSessionNames;
const plain = value => JSON.parse(JSON.stringify(value));

const session = { openTabs: ['/workspace/a.go'], pinnedTabs: [], activeTabIndex: 0, recentFiles: ['/workspace/b.go'], folders: ['/workspace/src'], conversation: 'c1', layout: { bottom: 3 }, updatedAt: 7 };

test('no name of a file stays in the readable part', () => {
    const { open, names } = plain(M.split({ local: session, damaged: 'x' }));
    assert.deepEqual(open, { local: { conversation: 'c1', layout: { bottom: 3 }, updatedAt: 7 } });
    assert.equal(JSON.stringify(open).includes('/workspace'), false);
    assert.deepEqual(plain(M.join(open, names)), { local: session });
});

test('without the names there are no tabs, and a record of an older build has its own', () => {
    assert.deepEqual(plain(M.join({ local: { updatedAt: 1 } }, null)), { local: { updatedAt: 1 } });
    const old = { local: { openTabs: ['/workspace/old.go'] } };
    assert.deepEqual(plain(M.join(old, { local: { openTabs: ['/workspace/new.go'] } })), old);
});

test('names that are known late do not replace what a window has opened meanwhile', () => {
    const stored = { local: { openTabs: ['/workspace/a.go'], recentFiles: ['/workspace/a.go'] }, other: { openTabs: ['/workspace/o.go'] } };
    assert.deepEqual(plain(M.late({ local: { openTabs: [], recentFiles: [] } }, stored)), stored);
    assert.deepEqual(plain(M.late({ local: { openTabs: ['/workspace/n.go'], recentFiles: ['/workspace/n.go'] } }, stored)),
        { local: { openTabs: ['/workspace/n.go'], recentFiles: ['/workspace/n.go', '/workspace/a.go'] }, other: stored.other });
    assert.deepEqual(plain(M.late({ local: { openTabs: [] } }, null)), { local: { openTabs: [] } });
});

test('two pages that write at the same time keep what both have changed', () => {
    const before = { local: { openTabs: ['a'], recentFiles: ['a'] }, 'local#2': { openTabs: ['b'] } };
    const own = { local: { openTabs: ['a', 'c'], recentFiles: ['a'] } };
    const theirs = { local: { openTabs: ['a'], recentFiles: ['d', 'a'] }, 'local#2': { openTabs: ['b'] }, 'ws-1': { openTabs: ['e'] } };
    assert.deepEqual(plain(M.rebase(before, own, theirs)), { local: { openTabs: ['a', 'c'], recentFiles: ['d', 'a'] }, 'ws-1': { openTabs: ['e'] } });
    assert.deepEqual(plain(M.rebase(null, { a: 1 }, null)), { a: 1 });
});
