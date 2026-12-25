// The rows of the call stack, with what the real debuggers have sent (ui/testdata/code-studio-debug).
// Run: node --test ui/js/desktop/apps/code-studio/debug-stack-model.test.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { pureModel } = require('./commands.fixture.cjs');

const own = { exports: {} };
new Function('module', 'window', fs.readFileSync(path.join(__dirname, 'debug-stack-model.js'), 'utf8'))(own);
const MODEL = own.exports;
const ADAPTERS = pureModel('dap-adapters.js');
const ITEMS = pureModel('dap-items.js', 'dap-adapters.js');
const FOLDER = path.join(__dirname, '../../../../testdata/code-studio-debug');

// The first answer of a kind in a recording, as items.
function answer(recording, command) {
    const lines = fs.readFileSync(path.join(FOLDER, recording + '.jsonl'), 'utf8').split('\n').filter(Boolean).map(line => JSON.parse(line));
    const { message } = lines.find(line => line.message && line.message.type === 'response' && line.message.command === command);
    const session = { id: 's', socket: 1, adapter: recording.split('-')[0], wire: { marks: {} } };
    return Array.from(ITEMS.itemsOf(command, { startFrame: 0 }, message.body, session).frames || ITEMS.itemsOf(command, {}, message.body, session));
}

const isOwn = frame => ADAPTERS.ownFrame([{ source: frame.source || {}, presentationHint: frame.hint }]) === 0;
const frame = (index, name, mine = true) => ({ index, name, path: '', hint: mine ? '' : 'subtle', source: { path: mine ? '/workspace/a.go' : '/usr/a.go' }, line: 1 });
const facts = more => ({
    adapter: 'go', processes: [{ id: 's', name: '', stops: [{ thread: 1 }], threads: [{ id: 1, name: '* [Go 1] main.main (Thread 1001)' }] }], stopped: { session: 's', thread: 1 },
    stacks: new Map(), open: new Set(), shut: new Set(), focus: { session: 's', thread: 1, frame: null }, isOwn, ...more
});
const words = rows => rows.map(row => ' '.repeat(row.level - 1) + ({
    frame: () => row.frame.name + (row.chosen ? '*' : ''), fold: () => `+${row.count}`, others: () => `(${row.count})`, thread: () => `${row.name} #${row.mark}`, process: () => `${row.name}/${row.mark}`,
    more: () => `more from ${row.start}`, note: () => `note ${row.note}`, filter: () => 'filter'
})[row.kind]());

test('one goroutine: its callers, and libraries only with the first one', () => {
    const frames = [frame(0, 'Put'), frame(1, 'http.a', false), frame(2, 'http.b', false), frame(3, 'http.c', false), frame(4, 'main'), frame(5, 'runtime.main', false), frame(6, 'runtime.goexit', false)];
    const stacks = new Map([['s 1', { frames, total: 7 }]]);
    assert.deepEqual(words(MODEL.stackRows(facts({ stacks, focus: { session: 's', thread: 1, frame: frames[0] } }))), ['Put*', 'http.a', '+2', 'main', 'runtime.main', 'runtime.goexit']);
    assert.deepEqual(words(MODEL.stackRows(facts({ stacks, open: new Set(['s 1 fold http.b']) }))).slice(1, 5), ['http.a', '+2', 'http.b', 'http.c']);
    assert.deepEqual(words(MODEL.stackRows(facts({ stacks, focus: { session: 's', thread: 1, frame: frames[3] } }))).slice(1, 4), ['http.a', 'http.b', 'http.c*'], 'the chosen one is never hidden');
    const rows = MODEL.stackRows(facts({ stacks }));
    assert.deepEqual([rows.at(-1).place, rows.at(-1).size, new Set(rows.map(({ key }) => key)).size], [6, 6, 6]);
});

test('twenty callers at first, then more', () => {
    const frames = Array.from({ length: 20 }, (_, i) => frame(i, 'again'));
    const last = stack => words(MODEL.stackRows(facts({ stacks: new Map([['s 1', stack]]) }))).at(-1);
    assert.equal(last({ frames, total: 80 }), 'more from 20');
    assert.equal(last({ frames, total: 0 }), 'more from 20', 'an adapter that does not say how many there are');
    assert.equal(last({ frames, total: 20 }), 'again');
    assert.equal(last({ frames: frames.slice(0, 7), total: 0 }), 'again');
    assert.equal(last({ frames, total: 80, note: 'silent' }), 'note silent');
    assert.deepEqual(words(MODEL.stackRows(facts())), ['note null'], 'nothing has come yet');
});

test('1,018 further goroutines of Delve are one row until somebody opens them', () => {
    const threads = answer('go-values', 'threads');
    const stacks = new Map([['s 1', { frames: answer('go-values', 'stackTrace'), total: 0 }]]);
    const given = more => facts({ processes: [{ id: 's', name: '', stops: [{ thread: 1 }], threads }], stacks, ...more });
    assert.ok(threads.length > 1000);
    assert.deepEqual(words(MODEL.stackRows(given())), ['main.main', 'runtime.main', 'runtime.goexit', `(${threads.length - 1})`]);
    const open = new Set(['s others']);
    const rows = MODEL.stackRows(given({ open }));
    assert.deepEqual([rows.length, words(rows)[4], words(rows)[5]], [threads.length + 4, ' filter', ' main.main.func1 #2']);
    assert.deepEqual(words(MODEL.stackRows(given({ open, filter: ' 77 ' }))).slice(4), [' filter', ' main.main.func1 #77']);
    assert.deepEqual(words(MODEL.stackRows(given({ open, filter: 'nobody' }))).slice(4), [' filter', ' note ']);
    const began = performance.now();
    for (let i = 0; i < 20; i++) MODEL.stackRows(given({ open }));
    assert.ok(performance.now() - began < 1000);
});

test('a thread that is opened shows its callers, also the one with the number 0', () => {
    const processes = [{ id: 's', name: '', stops: [{ thread: 0 }], threads: [{ id: 0, name: 'main.js [1001]' }, { id: 2, name: 'worker [1]' }] }];
    const stacks = new Map([['s 0', { frames: [frame(0, 'a')], total: 1 }], ['s 2', { frames: [frame(0, 'b')], total: 1 }]]);
    const rows = MODEL.stackRows(facts({ adapter: 'node', processes, stopped: { session: 's', thread: 0 }, stacks, open: new Set(['s others', 's 2 thread']), focus: { session: 's', thread: 2, frame: frame(0, 'b') } }));
    assert.deepEqual(words(rows), ['a', '(1)', ' worker #1', '  b*'], 'the chosen thread does not change the order');
});

test('several processes have headings, and the one that has stopped is the first', () => {
    const processes = [{ id: 'p', name: 'parent.js [1001]', stops: [], threads: [{ id: 0, name: 'parent.js [1001]' }] }, { id: 'c', name: 'child.js [1002]', stops: [{ thread: 1 }], threads: [{ id: 1, name: 'child.js [1002]' }] }];
    const stacks = new Map([['c 1', { frames: [frame(0, 'x')], total: 1 }]]);
    const given = more => facts({ adapter: 'node', processes, stopped: { session: 'c', thread: 1 }, stacks, ...more });
    assert.deepEqual(words(MODEL.stackRows(given())), ['child.js/1002', ' x', 'parent.js/1001']);
    assert.deepEqual(words(MODEL.stackRows(given({ shut: new Set(['c process']), open: new Set(['p process']) }))), ['child.js/1002', 'parent.js/1001', ' note running']);
});

test('names of threads, and the text for the clipboard', () => {
    assert.deepEqual(MODEL.threadName('go', { id: 18, name: '[Go 18] net/http.(*conn).serve' }), { name: 'net/http.(*conn).serve', mark: '18' });
    assert.deepEqual(MODEL.threadName('python', { id: 3, name: 'Thread-1 (worker)' }), { name: 'Thread-1 (worker)', mark: '' });
    assert.deepEqual(MODEL.threadName('go', { id: 3, name: '' }), { name: '3', mark: '' });
    assert.equal(MODEL.stackText([frame(0, 'a'), frame(1, 'b')], ({ index }) => (index ? '' : 'a.go:1')), 'a  a.go:1\nb');
});
