const assert = require('node:assert/strict');
const { test } = require('node:test');
const { pureModel } = require('./commands.fixture.cjs');

const { isLost, requestId, ownStart } = pureModel('lost-answer.js');

test('only an end without a word of AuraGo leaves open what has happened', () => {
    [new TypeError('Failed to fetch'), { status: 504 }, { status: 502 }, { status: 408 }, { status: 504, code: 'workspace_timeout' }, { status: 200, code: 'answer_unreadable' }].forEach(err => assert.equal(isLost(err), true, JSON.stringify(err)));
    [null, Object.assign(new Error('x'), { name: 'AbortError' }), { status: 400, code: 'invalid_entry' }, { status: 429, code: 'run_limit' }, { status: 500 }, { status: 401 }, { status: 503, code: 'shutting_down' }, { code: 'workspace_changed' }]
        .forEach(err => assert.equal(isLost(err), false, JSON.stringify(err)));
});

test('a start is found again in the list of the server', () => {
    const at = seconds => new Date(Date.UTC(2026, 11, 25, 12, 0, seconds)).toISOString();
    const run = (id, seconds, more) => ({ id, kind: 'run', entry: 'own:a', command: 'node a.js', cwd: '/workspace', state: 'running', started_at: at(seconds), ...more });
    const sent = { request: 'r1', known: new Set(['old']), kind: 'run', entry: 'own:a', command: 'node a.js', cwd: '/workspace', sentAt: Date.parse(at(30)) };
    const found = (...runs) => { const own = ownStart(runs, sent); return own && JSON.parse(JSON.stringify([own.run.id, own.twins.map(({ id }) => id)])); };
    assert.equal(found(), null);
    assert.equal(found(run('old', 31)), null, 'it was there before');
    assert.equal(found(run('x', 5)), null, 'it started before the click');
    assert.equal(found(run('x', 31, { entry: 'own:b' })), null);
    assert.equal(found(run('x', 31, { cwd: '/workspace/other' })), null);
    assert.equal(found(run('x', 31, { kind: 'test' })), null);
    assert.deepEqual(found(run('x', 29)), ['x', []], 'the clocks differ a little');
    assert.deepEqual(found(run('b', 32), run('a', 31)), ['a', ['b']], 'the browser has sent it twice');
    assert.deepEqual(found(run('a', 31, { state: 'exited' }), run('b', 32)), ['b', ['a']], 'the one that lives');
    // A server that knows the request leaves no doubt.
    assert.deepEqual(found(run('theirs', 31, { request: 'r2' }), run('mine', 32, { request: 'r1' })), ['mine', []]);
    assert.equal(found(run('theirs', 31, { request: 'r2' })), null, 'the same entry in another window');
    assert.equal(requestId(new Uint8Array([0, 10, 255])), '000aff');
});
