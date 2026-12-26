// Values behind the code: which stand where, and how much of them, with values that the real debuggers have sent.
// Run: node --test ui/js/desktop/apps/code-studio/debug-inline-model.test.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { Text } = require('@codemirror/state');
const { goLanguage } = require('@codemirror/lang-go');
const { pythonLanguage } = require('@codemirror/lang-python');
const { javascriptLanguage } = require('@codemirror/lang-javascript');
const { pureModel } = require('./commands.fixture.cjs');

// In the realm of the test, so that lists of the model are equal to those of the test.
function load(name) {
    const own = { exports: {} };
    new Function('module', 'window', fs.readFileSync(path.join(__dirname, name), 'utf8'))(own);
    return own.exports;
}
const INLINE = load('debug-inline-model.js');
const NAMES = load('debug-names-model.js');
const VALUES = load('debug-variables-model.js');
const ITEMS = pureModel('dap-items.js', 'dap-adapters.js');
const FOLDER = path.join(__dirname, '../../../../testdata/code-studio-debug');
const PARSERS = { go: goLanguage.parser, python: pythonLanguage.parser, js: javascriptLanguage.parser };

// The tree of the Debug view at a stop: the scopes at the top open, and the values with one of these names.
function treeAt(recording, stop, open = []) {
    const lines = fs.readFileSync(path.join(FOLDER, recording + '.jsonl'), 'utf8').split('\n').filter(Boolean).map(line => JSON.parse(line));
    const session = { id: 's', socket: 1, adapter: lines.find(line => line.open).open.adapter, wire: { marks: {} } };
    const asked = new Map();
    const answers = new Map();
    let scopes = null;
    let stops = 0;
    lines.forEach(({ socket, message }) => {
        if (!message) return;
        if (message.event === 'stopped') stops++;
        if (stops !== stop || !['scopes', 'variables'].includes(message.command)) return;
        if (message.type === 'request') { asked.set(`${socket} ${message.seq}`, message.arguments); return; }
        const request = asked.get(`${socket} ${message.request_seq}`);
        const items = Array.from(ITEMS.itemsOf(message.command, request || {}, message.body, session));
        if (message.command === 'scopes') scopes = items;
        else answers.set(request.variablesReference, items);
    });
    const tree = VALUES.newTree();
    VALUES.beginStop(tree, 'f', 1);
    VALUES.useRoots(tree, scopes.map(item => ({ name: item.name, scope: true, item, closed: /^globals?$/i.test(item.name) })));
    const use = node => { if (answers.has(node.item.ref)) VALUES.useParts(tree, node, answers.get(node.item.ref)); };
    tree.roots.map(at => tree.nodes.get(at)).filter(node => !node.closed).forEach(use);
    [...tree.nodes.values()].filter(node => open.includes(node.name)).forEach(use);
    return tree;
}

const find = tree => parts => {
    const node = INLINE.knownValue(tree, parts);
    return node && { text: VALUES.coverValue(node.name, node.item.shown.value), type: node.item.shown.type, changed: node.changed };
};

function placed(language, text, stop, from, more = {}) {
    const doc = Text.of(text.split('\n'));
    const tree = PARSERS[language].parse(text);
    const place = NAMES.placeOf({ tree, doc, language, line: stop, ...more.frame });
    const uses = NAMES.usesUpTo({ tree, doc, language, place, line: stop });
    return INLINE.placeValues({ uses, stop, find: typeof from === 'function' ? from : find(from), watches: more.watches || [] })
        .map(({ line, values }) => `${line}: ${values.map(({ label, text: value }) => `${label} = ${value}`).join(' | ')}`);
}

const sample = name => fs.readFileSync(path.join(FOLDER, 'workspace', name), 'utf8').replaceAll('\r\n', '\n');

test('the values of the recordings stand where the picture has them', () => {
    const store = sample('orbit/internal/store/store.go');
    const watches = [{ name: 'len(s.sats)', text: '1' }, { name: 'nobody', text: '2' }];
    assert.deepEqual(placed('go', store, 44, treeAt('go-steps', 1, ['sat']), { watches }), [
        '40: sat = {ID: "hubble", Name: "Hubble", Altitude: 535, …}', '43: Seen = 2026-12-24T18:42:11Z', '44: len(s.sats) = 1'
    ]);
    // What nobody has opened is not asked for.
    assert.deepEqual(placed('go', store, 44, treeAt('go-steps', 1)), ['40: sat = {ID: "hubble", Name: "Hubble", Altitude: 535, …}']);
    assert.deepEqual(placed('js', sample('web/src/main.js'), 7, treeAt('node-steps', 1)), [
        "4: id = 'hubble'", '5: altitudes = Map(2) {size: 2, hubble: 535, iss: 418}', "7: satellite = {id: 'hubble', altitude: 535, passes: Array(3), …}"
    ]);
    // "<__main__.Satellite object at 0x…>" says nothing, but the fields of an open one do.
    assert.deepEqual(placed('python', sample('py/main.py'), 19, treeAt('python-steps', 1)), ["17: satellites = {'hubble': <…>}"]);
    assert.deepEqual(placed('python', sample('py/main.py'), 19, treeAt('python-steps', 1, ['satellite'])), ["17: satellites = {'hubble': <…>}", "18: ident = 'hubble'"]);
});

test('how much of a value is shown', () => {
    const short = INLINE.shortValue;
    assert.equal(short('{ID: "hubble", Name: "Hubble", Altitude: 535, Seen: time.Time(2026-12-24T18:42:11Z){wall: 0, ext: 6, loc: *time.Location nil}}'), '{ID: "hubble", Name: "Hubble", Altitude: 535, …}');
    assert.equal(short('{At: time.Time(2026-12-24T18:42:11Z){wall: 0, ext: 6}, Next: *main.satellite nil}'), '{At: 2026-12-24T18:42:11Z, Next: nil}');
    assert.equal(short('*{s: "no signal"}'), '{s: "no signal"}');
    assert.equal(short('{arg: interface {}(string) "assignment", link: *runtime._panic nil}'), '{arg: "assignment", link: nil}');
    assert.equal(short('len: 10000, cap: 10000, [0,1,4,9,16,25,36,49,64,81,100,121,144,169,196,225,256]'), '(10000) [0, 1, 4, 9, 16, 25, 36, 49, 64, 81, 100, 121, …]');
    assert.equal(short('{Passes: []int len: 3, cap: 3, [1,2,3], N: 1}'), '{Passes: […], N: 1}');
    assert.equal(short('len: 0, cap: 0, nil'), '[]');
    assert.equal(short('["hubble": 535, "iss": 418, ]'), '["hubble": 535, "iss": 418]');
    assert.equal(short('Map(2) {size: 2, hubble => 535, iss => 418}'), 'Map(2) {size: 2, hubble: 535, iss: 418}');
    assert.equal(short('(3) [1, 2, 3]'), '(3) [1, 2, 3]');
    assert.equal(short('{}'), '{}');
    assert.equal(short("{'hubble': <__main__.Satellite object at 0x00c000000000>}"), "{'hubble': <…>}");
    assert.equal(short('{noCopy: sync.noCopy {}, sema: 0}', 'sync.WaitGroup'), '');
    assert.equal(short('0/0', 'chan struct {}'), '');
    assert.equal(short("{'a': [1, 2], 'b': 2}"), "{'a': […], 'b': 2}");
    assert.equal(short('2026-12-24T18:42:11Z'), '2026-12-24T18:42:11Z');
    assert.equal(short('waitReasonSleep (14) = 0xe'), 'waitReasonSleep (14) = 0xe');
    assert.equal(short('-3'), '-3');
    assert.equal(short('••••••'), '••••••');
    const long = short(`"${'orbit '.repeat(40)}"`);
    assert.ok(long.length <= 60 && long.startsWith('"orbit') && long.endsWith('…'), long);
    assert.ok(!/[\ud800-\udbff]…/.test(short(`"${String.fromCodePoint(0x1f6f0).repeat(80)}"`)));
    ['{mu: sync.RWMutex {w: 0}, sats: map[string]store.Satellite ["a": 1]}', 'ƒ describe(id) {', '<module \'os\' from \'/usr/lib/os.py\'>', '<__main__.Satellite object at 0x00c000000000>', '(*sync.Mutex)(0x00c000000000)',
        '(unreadable could not find loclist entry at 0x28750)', 'Object', ''].forEach(text => assert.equal(short(text), '', text));
    assert.equal(short('runtime.resetForSleep', 'func(*runtime.g, unsafe.Pointer) bool'), '');
    // Every value the debuggers have sent, for the length and for the time.
    const start = performance.now();
    let count = 0;
    fs.readdirSync(FOLDER).filter(name => name.endsWith('.jsonl')).forEach(name => {
        fs.readFileSync(path.join(FOLDER, name), 'utf8').matchAll(/"value":("(?:[^"\\]|\\.)*")/g).forEach(([, value]) => { count++; assert.ok(short(JSON.parse(value)).length <= 60, value.slice(0, 200)); });
    });
    assert.ok(count > 500 && performance.now() - start < 3000, `${count} values`);
    ['{'.repeat(2000), '['.repeat(2000) + '"', '{a: '.repeat(500), '"\\', "{'a", '((((', 'len: 3, cap: 3, ['].forEach(text => assert.ok(short(text).length <= 60, text.slice(0, 20)));
});

test('no line gets more than it can hold', () => {
    const many = `func f() {\n${Array.from({ length: 100 }, (_, i) => `\ta${i} = 1`).join('\n')}\n\tuse(a1, a2, a3, a4, a5)\n}`;
    const text = 'package a\n' + many;
    const lines = placed('go', text, 103, () => ({ text: '1' }));
    assert.equal(lines.at(-1).split(' | ').length, 3);
    assert.ok(lines.length <= 60, String(lines.length));
    assert.equal(lines[0].startsWith('2'), false, 'those near the stop stay');
    const wide = placed('go', 'package a\nfunc f() {\n\tuse(a.x.one, a.x.two, a.x.three)\n}', 3, ({ length }) => (length > 2 ? { text: `"${'x'.repeat(90)}"` } : null));
    assert.ok(wide[0].length <= 203 && wide[0].split(' | ').length === 2, wide[0]);
    // Four structures and not a fifth.
    const fields = placed('go', 'package a\nfunc f() {\n\tuse(a.x)\n\tuse(b.x)\n\tuse(c.x)\n\tuse(d.x)\n\tuse(e.x)\n}', 7, parts => (parts.length > 1 ? { text: '1' } : null));
    assert.deepEqual(fields, ['4: x = 1', '5: x = 1', '6: x = 1', '7: x = 1']);
});

test('what is put first, and what is not said twice', () => {
    const go = body => `package a\nfunc f(sat Satellite, n int) {\n${body}\n}`;
    const values = changed => parts => ({ sat: { text: '{ID: "x", N: 1}' }, 'sat.ID': { text: '"x"', changed }, 'sat.N': { text: '2' }, n: { text: '7' }, 'other.ID': { text: '"y"' }, big: { text: '{a: 1}' } }[parts.map(({ name }) => name).join('.')] || null);
    assert.deepEqual(placed('go', go('\tuse(sat.ID, n)'), 3, values(false)), ['2: n = 7 | sat = {ID: "x", N: 1}']);
    assert.deepEqual(placed('go', go('\tuse(sat.ID, n)'), 3, values(true)), ['2: n = 7 | sat = {ID: "x", N: 1}', '3: ID = "x"'], 'a changed one is said once more');
    assert.deepEqual(placed('go', go('\tuse(sat.N, n)'), 3, values(false)), ['2: n = 7 | sat = {ID: "x", N: 1}', '3: N = 2'], 'and one that is not what stands above');
    assert.deepEqual(placed('go', go('\tuse(sat.ID, other.ID)'), 3, values(true)), ['2: n = 7 | sat = {ID: "x", N: 1}', '3: sat.ID = "x" | other.ID = "y"'], 'two of one name have their whole one');
    // Far below its head a parameter stands once more.
    assert.deepEqual(placed('go', go(`${'\n'.repeat(30)}\tuse(n)`), 33, values(false)), ['2: n = 7 | sat = {ID: "x", N: 1}', '33: n = 7']);
    // The line of the stop has not run yet.
    const js = 'function f() {\n  const a = 1;\n  const b = a;\n}';
    assert.deepEqual(placed('js', js, 3, ({ 0: { name } }) => ({ text: name === 'a' ? '1' : 'undefined' })), ['3: a = 1']);
    const loop = 'function f(list) {\n  for (const n of list) {\n    use(n);\n  }\n}';
    assert.deepEqual(placed('js', loop, 2, ({ 0: { name } }) => (name === 'n' ? { text: '4' } : null)), ['2: n = 4']);
});

test('watch expressions stand where all their variables are', () => {
    const paths = text => INLINE.watchedPaths(text).map(parts => parts.map(({ name }) => name).join('.'));
    assert.deepEqual(paths('len(s.sats)'), ['s.sats']);
    assert.deepEqual(paths('a.b?.c > "x.y" && !d'), ['a.b.c', 'd']);
    assert.deepEqual(paths('sat.String() + f(n)[0].x'), ['sat', 'n']);
    assert.deepEqual(paths('1 + 2.5e3'), []);
    assert.deepEqual(paths("x['key'] if not y else None"), ['x', 'y']);
    const text = 'package a\nfunc f() {\n\ta = 1\n\tuse(a, b)\n\tuse(b)\n}';
    const at = (name, value = '5') => placed('go', text, 5, () => null, { watches: [{ name, text: value }] });
    assert.deepEqual(at('a + b'), ['4: a + b = 5']);
    assert.deepEqual(at('b * 2'), ['5: b * 2 = 5']);
    assert.deepEqual(at('a + c'), []);
    assert.deepEqual(at('1 + 1'), []);
    assert.deepEqual(placed('go', text, 5, () => ({ text: '1' }), { watches: [{ name: 'b', text: '1' }] }), ['4: a = 1', '5: b = 1'], 'a watched name is no second value');
});

test('only what is known of this stop', () => {
    const tree = treeAt('go-steps', 1, ['sat']);
    const node = INLINE.knownValue(tree, [{ name: 'sat' }, { name: 'ID' }]);
    assert.equal(node.item.shown.value, '"hubble"');
    assert.equal(INLINE.knownValue(tree, [{ name: 'sat' }, { name: 'Nothing' }]), null);
    assert.equal(INLINE.knownValue(tree, [{ name: 's' }, { name: 'sats' }]), null, 'not opened');
    VALUES.beginStop(tree, 'f', 2);
    assert.equal(INLINE.knownValue(tree, [{ name: 'sat' }]), null, 'values of the stop before');
    const node2 = treeAt('node-steps', 1, ['satellite']);
    assert.equal(INLINE.knownValue(node2, [{ name: 'satellite' }, { index: '"altitude"' }]).item.shown.value, '535');
});
