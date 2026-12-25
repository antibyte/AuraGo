const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');

const mod = { exports: {} };
vm.runInNewContext(fs.readFileSync(path.join(__dirname, 'drafts-model.js'), 'utf8'), { module: mod, window: {} });
const D = mod.exports;
const json = value => JSON.parse(JSON.stringify(value));

const DAY = 24 * 60 * 60 * 1000;
const now = 1000 * DAY;
const draft = (key, at, size = 10) => ({ key, at, size });

test('a draft belongs to its kind, its workspace, its page and its path', () => {
    const keys = [['file', 'local', 'p1', '/workspace/a'], ['file', 'ws-1', 'p1', '/workspace/a'], ['file', 'local', 'p1', '/workspace/b'], ['commit', 'local', 'p1', '/workspace/a'], ['file', 'local', 'p2', '/workspace/a']];
    assert.equal(new Set(keys.map(parts => D.keyOf(...parts))).size, 5);
});

test('a pause writes, and somebody who never pauses is written all the same', () => {
    assert.equal(D.delay(0, 0), D.REST_MS);
    assert.equal(D.delay(0, 3000), D.REST_MS);
    assert.equal(D.delay(0, 4600), 400);
    assert.equal(D.delay(0, 9000), 0);
});

test('drafts older than 30 days go, whatever their size', () => {
    assert.deepEqual(json(D.leaving([draft('new', now - 29 * DAY), draft('old', now - 31 * DAY), draft('damaged', undefined)], now)), ['old', 'damaged']);
});

test('above the limit the oldest go first, and only as many as needed', () => {
    const drafts = [draft('a', now - 3, 40), draft('b', now - 2, 40), draft('c', now - 1, 40)];
    assert.deepEqual(json(D.leaving(drafts, now, 0, 120)), []);
    assert.deepEqual(json(D.leaving(drafts, now, 0, 100)), ['a']);
    assert.deepEqual(json(D.leaving(drafts, now, 30, 100)), ['b', 'a']);
    assert.equal(D.MAX_TOTAL, 50 * 1024 * 1024);
});

test('what a page left in a hurry is taken only when it is a draft', () => {
    const own = { key: D.keyOf('file', 'local', 'p1', '/workspace/a|b'), kind: 'file', workspace: 'local', page: 'p1', path: '/workspace/a|b', id: 'x', at: 5, size: 2 };
    const read = items => json(D.parseLeft(JSON.stringify(items))).map(({ text }) => text);
    assert.deepEqual(read([{ draft: own, text: 'hi' }]), ['hi']);
    assert.deepEqual(read([null, { draft: own }, { text: 'no draft' }, { draft: { ...own, key: 'file|other|p1|/workspace/a' }, text: 'wrong key' }, { draft: { ...own, at: 'now' }, text: 'no time' }]), []);
    for (const value of [null, '', '{', '{}', 'null', '7']) assert.deepEqual(json(D.parseLeft(value)), []);
});

test('the text typed last wins, but a page that was loaded again gets its own one back', () => {
    const file = (key, path, page, at) => ({ key, path, page, at });
    const drafts = [file('mine', 'a', 'p1', 1), file('theirs', 'a', 'p2', 5), file('old', 'b', 'p2', 2), file('new', 'b', 'p3', 3)];
    const keys = page => { const { chosen, older } = D.choose(drafts, page); return json([chosen.map(item => item.key).sort(), older.map(item => item.key).sort()]); };
    assert.deepEqual(keys('p1'), [['mine', 'new'], ['old']]);
    assert.deepEqual(keys('p9'), [['new', 'theirs'], ['mine', 'old']]);
    assert.deepEqual(json(D.choose([], 'p1')), { chosen: [], older: [] });
});
