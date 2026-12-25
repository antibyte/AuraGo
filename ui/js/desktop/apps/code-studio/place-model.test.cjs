// Tests that a question and an undo belong to the place they were asked about.
// Run: node --test ui/js/desktop/apps/code-studio/place-model.test.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');

const mod = { exports: {} };
vm.runInNewContext(fs.readFileSync(path.join(__dirname, 'place-model.js'), 'utf8'), { module: mod });
const P = mod.exports;
const json = value => JSON.parse(JSON.stringify(value));

const [window1, window2, review1, review2] = [{}, {}, {}, {}];
const now = { window: window1, workspace: 'local', repository: review1, branch: 'main', commit: 'c1' };

test('the first part that is another one is named, from the outside in', () => {
    assert.equal(P.movedOn(now, { ...now }), '');
    assert.equal(P.movedOn(now, { ...now, window: null }), 'window');
    assert.equal(P.movedOn(now, { ...now, window: window2 }), 'window');
    assert.equal(P.movedOn(now, { ...now, workspace: 'ws-1', repository: review2, branch: 'other' }), 'workspace');
    assert.equal(P.movedOn(now, { ...now, repository: review2, branch: 'other', commit: 'c9' }), 'repository');
    assert.equal(P.movedOn(now, { ...now, branch: 'other', commit: 'c9' }), 'branch');
    assert.equal(P.movedOn(now, { ...now, commit: 'c2' }), 'commit');
});

test('only the parts that were asked about count', () => {
    assert.equal(P.movedOn({ window: window1, workspace: 'local' }, { ...now, repository: review2, branch: 'other', commit: 'c9' }), '');
    assert.equal(P.movedOn({ repository: review1 }, { ...now, window: window2, commit: 'c9' }), '');
    assert.equal(P.movedOn({ branch: '' }, now), 'branch', 'no branch was checked out, and now there is one');
    assert.equal(P.movedOn({}, now), '');
});

test('a list of files is compared with what is there now', () => {
    assert.deepEqual(json(P.listSince(['a', 'b', 'c'], ['b', 'c', 'd', 'e'])), { still: ['b', 'c'], gone: ['a'], fresh: ['d', 'e'] });
    assert.deepEqual(json(P.listSince(['a', 'a'], ['a'])), { still: ['a'], gone: [], fresh: [] });
    assert.deepEqual(json(P.listSince([], [])), { still: [], gone: [], fresh: [] });
});

test('an answer is lost when nobody knows what became of the request', () => {
    const lost = [
        { code: 'timeout', status: 504 }, { code: 'git_timeout', status: 504 }, { code: 'interrupted', status: 503, body: { may_have_changed: true } }, { code: 'workspace_unavailable', status: 502 },
        { code: 'ssh_connection_lost', status: 502 }, { code: 'answer_unreadable', status: 200 }, { status: 502 }, { status: 504 }, Object.assign(new TypeError('Failed to fetch'), {}),
        { code: 'permission_denied', status: 403, body: { may_have_changed: true } }
    ];
    lost.forEach(err => assert.equal(P.answerIsLost(err), true, JSON.stringify(err)));
    const answered = [
        null, undefined, {}, { code: 'git_branch_changed', status: 409 }, { code: 'git_failed', status: 500 }, { code: 'file_not_found', status: 404 }, { code: 'workspace_changed' }, { status: 500 }, { status: 403 },
        { code: 'git_locked', status: 503 }, { name: 'AbortError' }, Object.assign(new TypeError('x is not a function'), { status: 200 })
    ];
    answered.forEach(err => assert.equal(P.answerIsLost(err), false, JSON.stringify(err)));
});
