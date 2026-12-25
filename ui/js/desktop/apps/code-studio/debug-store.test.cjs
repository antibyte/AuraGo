const test = require('node:test');
const assert = require('node:assert/strict');
const { pureModel } = require('./commands.fixture.cjs');
const { createShell } = require('./debug-shell.fixture.cjs');

const STORE = pureModel('debug-store-model.js');
const plain = value => JSON.parse(JSON.stringify(value));
const point = (id, line, more) => ({ id, line, text: '', enabled: true, condition: '', hit: '', log: '', once: false, ...more });
// What the page does with a change: look at it, then put it to the others.
function write(raw, id, data, now = 1) {
    const { store, problem } = STORE.checkStore(data);
    return { text: problem ? raw : STORE.writeStore(raw, id, store, now), problem };
}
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
    raw = write(raw, 'ws-1', STORE.emptyStore(), 40).text;
    assert.ok(!('ws-1' in JSON.parse(raw).workspaces));
});

test('two on one line would be an error for the debugger: the first one counts', () => {
    const { store } = STORE.checkStore({ files: { '/workspace/a': [point('a', 4), point('b', 4), point('c', 3)], '/workspace/b': [point('d', 4)] } });
    assert.deepEqual(plain(Object.values(store.files).map(items => items.map(item => item.id))), [['c', 'a'], ['d']]);
});

test('two pages have changed the same store: what only one has touched counts', () => {
    const of = data => STORE.checkStore(data).store;
    const joined = (base, mine, theirs) => plain(STORE.joinStore(of(base), of(mine), of(theirs)));
    const file = (...items) => ({ files: { '/workspace/a': items } });
    const ids = store => Object.values(store.files).flat().map(item => item.id).join('');
    const base = file(point('a', 1), point('b', 5));
    // One adds, the other one takes away.
    assert.equal(ids(joined(base, file(point('a', 1), point('b', 5), point('c', 9)), file(point('b', 5)))), 'bc');
    assert.equal(ids(joined(base, { files: {} }, file(point('a', 1), point('b', 5), point('d', 7)))), 'd');
    // The same one in both: what the user sees here. Changed there and untouched here: what stands there.
    const changed = joined(base, file(point('a', 1, { condition: 'mine' }), point('b', 5)), file(point('a', 1, { condition: 'theirs' }), point('b', 5, { log: 'theirs' })));
    assert.deepEqual(changed.files['/workspace/a'].map(({ condition, log }) => condition + log), ['mine', 'theirs']);
    // Both have put one on the same line: the other one was there first.
    assert.equal(ids(joined({}, file(point('m', 3)), file(point('t', 3)))), 't');
    // A file that has moved here, and has one more there.
    const moved = joined(base, { files: { '/workspace/new': [point('a', 1), point('b', 5)] } }, file(point('a', 1), point('b', 5), point('c', 9)));
    assert.deepEqual(Object.entries(moved.files).map(([path, items]) => path + items.map(item => item.id).join('')).sort(), ['/workspace/ac', '/workspace/newab']);
    const rest = joined({ muted: true, exceptions: { go: ['x'], node: ['all'] } }, { muted: true, last: 'api:server', exceptions: { go: [], node: ['all'] }, watch: [{ id: 'm', text: 'mine' }] }, { libraries: true, exceptions: { node: ['uncaught'], python: ['raised'] }, watch: [{ id: 't', text: 'theirs' }] });
    assert.deepEqual([rest.muted, rest.libraries, rest.last, rest.exceptions, rest.watch.map(item => item.text)], [false, true, 'api:server', { go: [], node: ['uncaught'], python: ['raised'] }, ['theirs', 'mine']]);
    const watch = (...names) => ({ watch: names.map(id => ({ id, text: id })) });
    assert.equal(joined(watch('a', 'b', 'c'), watch('c', 'a', 'b'), watch('a', 'b', 'c', 't')).watch.map(item => item.id).join(''), 'cabt');
});

test('joining changes nothing when nobody or only one has changed something', () => {
    const file = lines => ({ files: Object.fromEntries(['/workspace/b', '/workspace/a'].map(path => [path, lines.map(line => point(path + line, line))])), exceptions: { node: ['all'], go: [] }, watch: [{ id: 'w', text: 'x' }] });
    const [was, now] = [file([3, 1]), { ...file([1, 7, 9]), watch: [{ id: 'v', text: 'y' }, { id: 'w', text: 'x' }], muted: true }].map(data => STORE.checkStore(data).store);
    [[was, was, now], [was, now, was], [was, now, now], [now, now, was]].forEach(([base, mine, theirs]) => {
        const expected = mine === base ? theirs : mine;
        assert.equal(JSON.stringify(STORE.joinStore(base, mine, theirs)), JSON.stringify(expected));
    });
});

test('too much after joining: the rest stays', () => {
    const many = (name, from, count) => STORE.checkStore({ files: { ['/workspace/' + name]: Array.from({ length: count }, (_, i) => point(name + i, from + i)) } }).store;
    const joined = STORE.joinStore(STORE.emptyStore(), many('a', 1, 300), many('b', 1, 300));
    assert.equal(Object.values(joined.files).flat().length, 500);
});

test('all windows with this workspace hear of a change, the others do not', async () => {
    const shell = createShell();
    const [one, two, other] = [shell.window('one'), shell.window('two'), shell.window('three', 'ws-1')];
    assert.equal(one.changeDebugStore(store => { store.watch.push({ id: 'w', text: 'secret == 1' }); }), '');
    assert.deepEqual([plain(one.events), plain(two.events), plain(other.events)], [['store'], ['store'], []]);
    assert.deepEqual(plain(two.debugStore().watch), [{ id: 'w', text: 'secret == 1' }]);
    assert.equal(one.changeDebugStore(() => {}), '');
    assert.equal(one.events.length, 1);
    // Nobody changes it by accident, and whoever compares sees at once that nothing is different.
    assert.throws(() => { 'use strict'; one.debugStore().watch.push({ id: 'x', text: 'y' }); });
    assert.equal(one.debugStore(), two.debugStore());
    assert.equal(one.changeDebugStore(store => ({ ...store, watch: Array.from({ length: 51 }, (_, i) => ({ id: String(i), text: 'x' })) })), 'watch');
    assert.deepEqual([one.debugStore().watch.length, one.events.length], [1, 1]);
    await shell.rest();
    assert.deepEqual([one.events.length, other.events.length], [1, 0]);
    // A file operation may end when its window shows another workspace.
    assert.equal(other.changeDebugStore(store => { store.muted = true; }, 'local'), '');
    assert.deepEqual([one.debugStore().muted, other.debugStore().muted, one.events.length, other.events.length], [true, false, 2, 0]);
});

test('the first reading takes its time: what is changed meanwhile stays, and everybody hears of it', async () => {
    const before = createShell();
    before.local.setItem(STORE.STORE_KEY, write(write('', 'local', { watch: [{ id: 'w', text: 'stored' }], muted: true }).text, 'ws-1', { last: 'x' }).text);
    let known;
    const shell = createShell({ fresh: true, storage: before, lock: { ready: () => new Promise(resolve => { known = () => resolve(''); }) } });
    const [window, other, gone] = [shell.window(), shell.window('two', 'ws-1'), shell.window('three', 'ws-2')];
    assert.deepEqual([window.debugStore().known, window.debugStore().watch.length], [false, 0]);
    assert.equal(window.changeDebugStore(store => { store.watch.push({ id: 'm', text: 'mine' }); }), '');
    gone.forgetDebugStore('ws-1');
    await shell.run(1000);
    // Nothing is written over what nobody has read.
    assert.ok(!shell.local.getItem(STORE.STORE_KEY).includes('mine'));
    known();
    await shell.rest();
    assert.deepEqual([window.debugStore().known, window.debugStore().muted, plain(window.debugStore().watch).map(item => item.text)], [true, true, ['stored', 'mine']]);
    assert.deepEqual(read(shell.local.getItem(STORE.STORE_KEY)).watch.map(item => item.text), ['stored', 'mine']);
    assert.deepEqual([window.events, gone.events].map(plain), [['store', 'store'], ['store']]);
    // Forgotten before it was read is forgotten all the same.
    assert.deepEqual([other.debugStore().last, read(shell.local.getItem(STORE.STORE_KEY), 'ws-1').last], ['', '']);
});

test('where nothing can be locked nothing is written, and what is there stays as it is', async () => {
    const before = createShell();
    before.local.setItem(STORE.STORE_KEY, 'locked');
    const shell = createShell({ fresh: true, storage: before, lock: { ready: async () => 'no-key', open: async () => { throw new Error('nobody asks'); } } });
    const window = shell.window();
    window.debugStore();
    await shell.rest();
    assert.equal(window.changeDebugStore(store => { store.muted = true; }), 'storage');
    assert.deepEqual([window.debugStore().muted, window.debugStore().kept, shell.local.getItem(STORE.STORE_KEY)], [true, false, 'locked']);
});

test('a lock that is not ready yet: written as soon as it is', async () => {
    let key = '';
    const lock = { open: async raw => raw.slice(4), lock: text => key && key + text };
    const shell = createShell({ fresh: true, lock });
    const window = shell.window();
    await window.debugStoreIsRead();
    assert.equal(window.changeDebugStore(store => { store.last = 'api:server'; }), '');
    assert.equal(shell.local.getItem(STORE.STORE_KEY), null);
    key = 'key:';
    assert.equal(window.keepDebugStores(), '');
    assert.ok(shell.local.getItem(STORE.STORE_KEY).startsWith('key:'));
    const next = createShell({ fresh: true, storage: shell, lock });
    const again = next.window();
    await again.debugStoreIsRead();
    assert.equal(again.debugStore().last, 'api:server');
});

// The browser works on its own threads at the key, so this waits for the real clock.
async function until(what) {
    for (let i = 0; i < 400; i++) {
        if (what()) return;
        await new Promise(resolve => setTimeout(resolve, 5));
    }
    assert.fail(`never: ${what}`);
}
const KEY = { key: Buffer.alloc(32, 7).toString('base64'), id: 'a1a1a1a1' };

test('what the user and the project have written lies locked in the browser', async () => {
    const shell = createShell({ fresh: true, sealed: KEY });
    const window = shell.window();
    window.debugStore();
    await until(() => window.debugStore().known);
    const secret = 'password == "hunter2"';
    const fill = store => { store.files['/workspace/lilac.go'] = [{ id: 'a', line: 3, text: 'if peony {', enabled: true, condition: secret, hit: '', log: '', once: false }]; store.watch.push({ id: 'w', text: 'marigold.Token' }); };
    assert.equal(window.changeDebugStore(fill), '');
    await until(() => shell.local.getItem(STORE.STORE_KEY));
    const raw = shell.local.getItem(STORE.STORE_KEY);
    ['hunter2', 'lilac', 'peony', 'marigold', 'local'].forEach(word => assert.ok(!raw.includes(word) && !Buffer.from(JSON.parse(raw).data, 'base64').toString('latin1').includes(word), word));
    assert.equal(window.debugStore().kept, true);
    // The next page has the same key and reads it, another key does not, and its first change takes the place.
    const next = createShell({ fresh: true, sealed: KEY, storage: shell }).window();
    next.debugStore();
    await until(() => next.debugStore().known);
    assert.deepEqual([next.debugStore().files['/workspace/lilac.go'][0].condition, next.debugStore().watch[0].text], [secret, 'marigold.Token']);
    const stranger = createShell({ fresh: true, sealed: { ...KEY, id: 'b2b2b2b2' }, storage: shell }).window();
    stranger.debugStore();
    await until(() => stranger.debugStore().known);
    assert.deepEqual([stranger.debugStore().watch.length, shell.local.getItem(STORE.STORE_KEY)], [0, raw]);
});

test('without a key it holds for this page only, and is kept as soon as the key comes', async () => {
    let signedIn = false;
    const shell = createShell({ fresh: true, sealed() { if (signedIn) return KEY; throw Object.assign(new Error('no'), { code: 'drafts_key_unavailable', status: 503 }); } });
    const window = shell.window();
    window.debugStore();
    await until(() => window.debugStore().known);
    assert.equal(window.changeDebugStore(store => { store.muted = true; }), 'storage');
    assert.deepEqual([window.debugStore().muted, window.debugStore().kept, shell.local.getItem(STORE.STORE_KEY)], [true, false, null]);
    const heard = window.events.length;
    signedIn = true;
    await shell.run(1000);
    await until(() => shell.local.getItem(STORE.STORE_KEY));
    assert.deepEqual([window.debugStore().muted, window.debugStore().kept, window.events.length], [true, true, heard + 1]);
});

test('a text longer than what is ready for it is locked a moment later', async () => {
    const shell = createShell({ fresh: true, sealed: KEY });
    const window = shell.window();
    window.debugStore();
    await until(() => window.debugStore().known);
    const long = count => store => { store.files['/workspace/a.go'] = Array.from({ length: count }, (_, i) => ({ id: 'b' + i, line: i + 1, text: '', enabled: true, condition: 'x'.repeat(1000), hit: '', log: '', once: false })); };
    for (const count of [150, 160, 170, 300]) {
        assert.equal(window.changeDebugStore(long(count)), '');
        await new Promise(resolve => setTimeout(resolve, 1));
    }
    const page = () => createShell({ fresh: true, sealed: KEY, storage: shell }).window();
    const size = async () => { const next = page(); next.debugStore(); await until(() => next.debugStore().known); return (next.debugStore().files['/workspace/a.go'] || []).length; };
    for (let i = 0; i < 100 && await size() !== 300; i++) await new Promise(resolve => setTimeout(resolve, 10));
    assert.equal(await size(), 300);
    // More than the browser can lock at once is said, not lost.
    const big = createShell({ fresh: true, sealed: KEY });
    const two = big.window();
    two.debugStore();
    await until(() => two.debugStore().known);
    assert.equal(two.changeDebugStore(store => { store.files['/workspace/a.go'] = Array.from({ length: 500 }, (_, i) => ({ id: 'b' + i, line: i + 1, text: '', enabled: true, condition: 'x'.repeat(2000), hit: '', log: 'y'.repeat(600), once: false })); }), 'storage');
    assert.deepEqual([two.debugStore().files['/workspace/a.go'].length, two.debugStore().kept], [500, false]);
});

test('another tab writes: its change is seen, and mine does not undo it', async () => {
    const shell = createShell();
    const window = shell.window();
    window.changeDebugStore(store => { store.muted = true; });
    const raw = shell.local.getItem(STORE.STORE_KEY);
    shell.local.setItem(STORE.STORE_KEY, write(raw, 'local', { ...read(raw), last: 'from the other tab' }).text);
    shell.storage.forEach(listener => listener({ key: STORE.STORE_KEY }));
    shell.storage.forEach(listener => listener({ key: 'something else' }));
    await shell.rest();
    assert.deepEqual([window.events.length, window.debugStore().last], [2, 'from the other tab']);
    window.changeDebugStore(store => { store.libraries = true; });
    const { muted, libraries, last } = window.debugStore();
    assert.deepEqual([muted, libraries, last], [true, true, 'from the other tab']);
    // Faster than its message: both have to be there at the end.
    shell.local.setItem(STORE.STORE_KEY, write(shell.local.getItem(STORE.STORE_KEY), 'local', { ...read(shell.local.getItem(STORE.STORE_KEY)), watch: [{ id: 't', text: 'theirs' }] }).text);
    window.changeDebugStore(store => { store.watch.push({ id: 'm', text: 'mine' }); });
    await shell.rest();
    assert.deepEqual([plain(window.debugStore().watch), read(shell.local.getItem(STORE.STORE_KEY)).watch].map(items => items.map(item => item.text).sort()), [['mine', 'theirs'], ['mine', 'theirs']]);
});

test('two tabs that write to each other come to rest', async () => {
    const one = createShell({ fresh: true }), two = createShell({ fresh: true, storage: one });
    const [here, there] = [one.window(), two.window()];
    await Promise.all([here.debugStoreIsRead(), there.debugStoreIsRead()]);
    let writes = 0;
    const set = one.local.setItem;
    one.local.setItem = function (key, value) { writes++; set.call(this, key, value); };
    const deliver = async () => { for (const shell of [one, two]) { shell.storage.forEach(listener => listener({ key: STORE.STORE_KEY })); await shell.rest(); } };
    here.changeDebugStore(store => { store.files['/workspace/b'] = [point('h', 2)]; });
    there.changeDebugStore(store => { store.files['/workspace/a'] = [point('t', 2)]; });
    for (let i = 0; i < 5; i++) await deliver();
    assert.equal(writes, 2);
    assert.deepEqual([here, there].map(window => plain(window.debugStore().files)).map(files => Object.keys(files).sort()), [['/workspace/a', '/workspace/b'], ['/workspace/a', '/workspace/b']]);
});

test('a browser that keeps nothing: it holds for this page, and that is said', () => {
    const shell = createShell();
    const window = shell.window();
    shell.local.full = true;
    assert.equal(window.changeDebugStore(store => { store.muted = true; }), 'storage');
    assert.deepEqual([window.debugStore().muted, window.debugStore().kept], [true, false]);
    shell.local.full = false;
    assert.equal(window.changeDebugStore(store => { store.libraries = true; }), '');
    assert.equal(window.debugStore().kept, true);
    assert.deepEqual([read(shell.local.getItem(STORE.STORE_KEY)).muted, read(shell.local.getItem(STORE.STORE_KEY)).libraries], [true, true]);
});

test('it goes with the workspace', async () => {
    const shell = createShell();
    const window = shell.window('one', 'ws-1');
    window.changeDebugStore(store => { store.watch = [{ id: 'w', text: 'token' }]; });
    window.forgetDebugStore('ws-1');
    await shell.rest();
    assert.equal(window.debugStore().watch.length, 0);
    assert.ok(!shell.local.getItem(STORE.STORE_KEY).includes('token'));
});
