// The rules for a connection to the output of a run.
// Run: node --test ui/js/desktop/apps/code-studio/run-stream-model.test.cjs
const assert = require('node:assert/strict');
const test = require('node:test');
const { pureModel } = require('./commands.fixture.cjs');

const M = pureModel('run-stream-model.js');
const plain = value => JSON.parse(JSON.stringify(value));
const live = (offset = 0, from = 0, now = 0) => {
    const stream = M.newStream(from);
    M.onFrame(stream, { type: 'hello', run: { id: 'r' }, offset, skipped: Math.max(0, offset - from) }, now);
    return stream;
};

test('after a break it goes on at the exact byte, and what is lost is counted once', () => {
    const stream = live();
    M.onFrame(stream, 1200);
    M.onFrame(stream, 34);
    assert.equal(stream.offset, 1234);
    assert.deepEqual(plain(M.onClose(stream, 1006, '', 100)), { retryIn: 1000 });
    assert.equal(stream.offset, 1234);
    assert.deepEqual(plain(M.onFrame(stream, { type: 'hello', run: { id: 'r' }, offset: 1234, skipped: 0 })), { run: { id: 'r' } });
    assert.deepEqual(plain(M.onFrame(stream, { type: 'gap', offset: 5000, skipped: 3766 })), { gap: 3766 });
    M.onFrame(stream, 10);
    assert.deepEqual([stream.offset, stream.skipped], [5010, 3766]);
});

test('a replay whose beginning is no longer there says so', () => {
    const stream = M.newStream(0);
    assert.deepEqual(plain(M.onFrame(stream, { type: 'hello', run: { id: 'r' }, offset: 900, skipped: 900 })), { gap: 900, run: { id: 'r' } });
    assert.equal(stream.offset, 900);
});

test('the pauses grow, and a connection that lasted starts them anew', () => {
    const stream = live();
    const waits = [];
    for (let i = 0; i < 6; i += 1) {
        waits.push(M.onClose(stream, 1006, '', 100).retryIn);
        stream.phase = 'connecting';
        M.onFrame(stream, { type: 'hello', offset: 0, skipped: 0 }, 0);
    }
    assert.deepEqual(waits, [1000, 2000, 4000, 8000, 15000, 15000]);
    assert.equal(M.onClose(stream, 1001, '', 6000).retryIn, 1000);
});

test('no login and no permission: never again by itself', () => {
    const signedOut = live();
    assert.deepEqual(plain(M.onClose(signedOut, 4401, 'signed out')), { login: true });
    const refused = live();
    assert.deepEqual(plain(M.onClose(refused, 4403, 'the desktop is read-only')), { refused: 'the desktop is read-only' });
    assert.deepEqual([M.waitsForUser(signedOut), M.waitsForUser(refused), M.isOver(refused)], [true, true, false]);
    M.again(refused);
    assert.deepEqual([refused.phase, refused.reason], ['connecting', '']);
});

test('changed settings: once at once, then the list has to say what is true', () => {
    const stream = live();
    assert.deepEqual(plain(M.onClose(stream, 1012, '', 10)), { retryIn: 0 });
    stream.phase = 'connecting';
    assert.deepEqual(plain(M.onClose(stream, 1012, '', 20)), { reconcile: true });
});

test('a refused upgrade asks for the list, and three refusals are enough', () => {
    const stream = M.newStream();
    assert.deepEqual(plain(M.onClose(stream, 1006, '')), { reconcile: true });
    assert.deepEqual(plain(M.onAnswer(stream, 'offline')), { retryIn: 1000 });
    assert.deepEqual(plain(M.onAnswer(stream, 'active')), { retryIn: 2000 });
    assert.deepEqual(plain(M.onAnswer(stream, 'active')), { retryIn: 4000 });
    assert.deepEqual(plain(M.onAnswer(stream, 'active')), { refused: '' });
    const gone = M.newStream();
    M.onClose(gone, 1006, '');
    M.onAnswer(gone, 'gone');
    assert.equal(M.isOver(gone), true);
});

test('the end of the run ends it, whatever the socket says afterwards', () => {
    const stream = live();
    const { exit } = M.onFrame(stream, { type: 'exit', state: 'stopped', exit_code: null, ended_at: '2026-12-25T08:00:00Z' });
    assert.deepEqual(plain(exit), { state: 'stopped', exit_code: null, reason: '', reason_code: '', left: null, ended_at: '2026-12-25T08:00:00Z', stopping: false });
    assert.deepEqual(plain(M.onClose(stream, 1006, '')), { done: true });
    assert.equal(M.isOver(stream), true);
    assert.deepEqual(plain(M.onClose(live(), 1011, 'container stopped')), { reconcile: true }, 'the end of the container is no end anybody told');
    for (const strange of [null, {}, { type: 'new' }, { type: 'run' }]) assert.deepEqual(plain(M.onFrame(live(), strange)), {});
});
