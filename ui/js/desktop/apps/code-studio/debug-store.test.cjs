const test = require('node:test');
const assert = require('node:assert/strict');
const { pureModel } = require('./commands.fixture.cjs');
const { createShell } = require('./debug-shell.fixture.cjs');

const STORE = pureModel('debug-store-model.js');
const plain = value => JSON.parse(JSON.stringify(value));
const point = (id, line, more) => ({ id, line, text: '', enabled: true, condition: '', hit: '', log: '', once: false, ...more });
const write = (raw, id, data, now = 1) => STORE.writeStore(raw, id, data, now);
const read = (raw, id = 'local') => plain(STORE.readStore(raw, id));

test('what is written is read again, by workspace', () => {
    const data = {
        files: { '/workspace/a/main.go': [point('b', 9, { condition: 'x > 1', hit: '5', log: 'n {n}', once: true }), point('a', 3, { enabled: false, text: 'x := 1' })], '/usr/lib/go/print.go': [point('c', 7)] },
        functions: [{ id: 'f', name: 'main.run', enabled: true, condition: '', hit: '' }], exceptions: { python: ['raised'], node: [] }, watch: [{ id: 'w', text: 'len(x)' }], muted: true, libraries: true, last: 'api:server'
    };
    const { text, problem } = write('', 'local', data);
    assert.equal(problem, '');
    const expected = { ...data, files: { ...data.files, '/workspace/a/main.go': [...data.files['/workspace/a/main.go']].reverse() } };
    assert.deepEqual(read(text), expected);
    assert.deepEqual(read(text, 'ws-1'), plain(STORE.emptyStore()));
    // "never chosen" is something else than "nothing".
    assert.ok(!('go' in read(text).exceptions));
});

test('what somebody else has put there does no harm', () => {
    const empty = plain(STORE.emptyStore());
    ['', 'null', '[]', '{"workspaces":[]}', '{"workspaces":{"local":7}}', 'no json', undefined].forEach(raw => assert.deepEqual(read(raw), empty, String(raw)));
    const raw = JSON.stringify({ workspaces: { local: {
        files: { 'main.go': [point('r', 1)], '/workspace/a': [point('a', 0), point('b', 1.5), point('', 2), { line: 3 }, null, point('c', 4, { condition: 7, evil: 1 }), point('c', 5)], '/workspace/b': 'x' },
        functions: [{ id: 'f' }, 'x'], exceptions: { ruby: ['x'], go: 'x', node: ['all', 7] }, watch: [{ id: 'w', text: '' }, { id: 'v', text: 'x', more: 1 }], muted: 'yes', last: 5
    } } });
    assert.deepEqual(read(raw), { ...empty, files: { '/workspace/a': [point('c', 4)] }, exceptions: { node: ['all'] }, watch: [{ id: 'v', text: 'x' }] });
});

test('too much is refused as a whole, and nothing is cut in silence', () => {
    const many = count => ({ files: { '/workspace/a': Array.from({ length: count }, (_, i) => point(`p${i}`, i + 1)) } });
    const { text } = write('', 'local', many(500));
    assert.equal(read(text).files['/workspace/a'].length, 500);
    assert.deepEqual([write(text, 'local', many(501)).problem, write(text, 'local', many(501)).text], ['breakpoints', text]);
    assert.equal(write(text, 'local', { ...many(500), functions: [{ id: 'f', name: 'g' }] }).problem, 'breakpoints');
    const watch = count => ({ watch: Array.from({ length: count }, (_, i) => ({ id: `w${i}`, text: 'x' })) });
    assert.deepEqual([write('', 'local', watch(50)).problem, write('', 'local', watch(51)).problem], ['', 'watch']);
    const long = 'x'.repeat(2049);
    [{ files: { '/workspace/a': [point('a', 1, { condition: long })] } }, { watch: [{ id: 'w', text: long }] }, { functions: [{ id: 'f', name: long }] }, { last: long }, { exceptions: { node: [long] } }]
        .forEach(data => assert.equal(write('', 'local', data).problem, 'text'));
    assert.equal(write('', 'local', { watch: [{ id: 'w', text: long.slice(1) }] }).problem, '');
    // The line of the breakpoint only helps to find it again.
    assert.equal(read(write('', 'local', { files: { '/workspace/a': [point('a', 1, { text: long })] } }).text).files['/workspace/a'][0].text.length, 120);
});

test('more than allowed from outside: the rest stays', () => {
    const raw = JSON.stringify({ workspaces: { local: { files: { '/workspace/a': Array.from({ length: 700 }, (_, i) => point(`p${i}`, i + 1)) }, watch: [{ id: 'l', text: 'x'.repeat(5000) }, { id: 's', text: 'x' }] } } });
    assert.deepEqual([read(raw).files['/workspace/a'].length, read(raw).watch], [500, [{ id: 's', text: 'x' }]]);
    assert.equal(write(raw, 'local', read(raw)).problem, '');
});

test('the 25th workspace takes the place of the one changed longest ago', () => {
    let raw = '';
    for (let i = 1; i <= 24; i++) raw = write(raw, `ws-${i}`, { muted: true }, i).text;
    raw = write(raw, 'ws-1', { muted: true }, 30).text;
    raw = write(raw, 'new', { muted: true }, 31).text;
    const kept = Object.keys(JSON.parse(raw).workspaces);
    assert.deepEqual([kept.length, kept.includes('ws-1'), kept.includes('ws-2'), kept.includes('new')], [24, true, false, true]);
    raw = STORE.forgetStore(raw, 'ws-1');
    assert.equal(read(raw, 'ws-1').muted, false);
});

test('all windows with this workspace hear of a change, the others do not', () => {
    const shell = createShell();
    const [one, two, other] = [shell.window('one'), shell.window('two'), shell.window('three', 'ws-1')];
    assert.equal(one.changeDebugStore(store => { store.watch.push({ id: 'w', text: 'secret == 1' }); }), '');
    assert.deepEqual([plain(one.events), plain(two.events), plain(other.events)], [['store'], ['store'], []]);
    assert.deepEqual(plain(two.debugStore().watch), [{ id: 'w', text: 'secret == 1' }]);
    assert.equal(one.changeDebugStore(() => {}), '');
    assert.equal(one.events.length, 1);
    // What somebody gets is a copy.
    one.debugStore().watch.push({ id: 'x', text: 'y' });
    assert.equal(one.debugStore().watch.length, 1);
    assert.equal(one.changeDebugStore(store => ({ ...store, watch: Array.from({ length: 51 }, (_, i) => ({ id: String(i), text: 'x' })) })), 'watch');
    assert.deepEqual([one.debugStore().watch.length, one.events.length], [1, 1]);
});

test('another tab writes: its change is seen, and mine does not undo it', () => {
    const shell = createShell();
    const window = shell.window();
    window.changeDebugStore(store => { store.muted = true; });
    const raw = shell.local.getItem(STORE.STORE_KEY);
    shell.local.setItem(STORE.STORE_KEY, write(raw, 'local', { ...read(raw), last: 'from the other tab' }).text);
    shell.storage.forEach(listener => listener({ key: STORE.STORE_KEY }));
    shell.storage.forEach(listener => listener({ key: 'something else' }));
    assert.deepEqual([window.events.length, window.debugStore().last], [2, 'from the other tab']);
    window.changeDebugStore(store => { store.libraries = true; });
    const { muted, libraries, last } = window.debugStore();
    assert.deepEqual([muted, libraries, last], [true, true, 'from the other tab']);
});

test('a browser that keeps nothing: it holds for this page, and that is said', () => {
    const shell = createShell();
    const window = shell.window();
    shell.local.full = true;
    assert.equal(window.changeDebugStore(store => { store.muted = true; }), 'storage');
    assert.equal(window.debugStore().muted, true);
    shell.local.full = false;
    assert.equal(window.changeDebugStore(store => { store.libraries = true; }), '');
    assert.deepEqual([read(shell.local.getItem(STORE.STORE_KEY)).muted, read(shell.local.getItem(STORE.STORE_KEY)).libraries], [true, true]);
});

test('it goes with the workspace', () => {
    const shell = createShell();
    const window = shell.window('one', 'ws-1');
    window.changeDebugStore(store => { store.watch = [{ id: 'w', text: 'token' }]; });
    window.forgetDebugStore('ws-1');
    assert.equal(window.debugStore().watch.length, 0);
    assert.ok(!shell.local.getItem(STORE.STORE_KEY).includes('token'));
});
