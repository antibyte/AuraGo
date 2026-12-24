// Targets and calls, with the recorded answers of the real servers (ui/testdata/code-studio-lsp).
const assert = require('node:assert/strict');
const test = require('node:test');
const { pureModel } = require('./commands.fixture.cjs');
const { recorded } = require('./lsp-answers.fixture.cjs');

const { targetsFromAnswer, nodeFromItem, childrenFromCalls, treeRows } = pureModel('lsp-places-model.js');

const same = (value, expected, message) => assert.deepEqual(JSON.parse(JSON.stringify(value)), expected, message); // The model lives in its own realm.
const pathForUri = uri => (uri.startsWith('file:///workspace/') ? decodeURIComponent(uri.slice('file://'.length)) : '');
const range = (line, character = 0) => ({ start: { line, character }, end: { line, character: character + 1 } });
const item = (name, line, uri = 'file:///workspace/a.go') => ({ name, kind: 12, uri, range: range(line), selectionRange: range(line, 5) });
const text = node => `${node.name} ${node.path ? node.path.replace('/workspace/', '') : node.library}:${node.line + 1}`;

test('one location, a list of locations and a list of links all give places', () => {
    const uri = 'file:///workspace/a%20b.go';
    const place = { path: '/workspace/a b.go', line: 3, character: 2 };
    same(targetsFromAnswer({ uri, range: range(3, 2) }, pathForUri), { targets: [place], outside: 0 });
    same(targetsFromAnswer([{ uri, range: range(3, 2) }, { uri, range: range(3, 2) }], pathForUri), { targets: [place], outside: 0 });
    same(targetsFromAnswer([{ targetUri: uri, targetRange: range(1), targetSelectionRange: range(3, 2) }], pathForUri), { targets: [place], outside: 0 });
    for (const nothing of [null, undefined, [], [null], [{ uri }], {}]) same(targetsFromAnswer(nothing, pathForUri), { targets: [], outside: 0 });
});

test('the targets of the real servers', () => {
    same(targetsFromAnswer(recorded('go').implementation, pathForUri).targets.map(({ path, line }) => `${path}:${line + 1}`),
        ['/workspace/internal/fleet/fleet.go:18', '/workspace/internal/store/store.go:48']);
    const rings = targetsFromAnswer(recorded('typescript').typeDefinition, pathForUri);
    same(rings.targets, [{ path: '/workspace/web/src/shapes.ts', line: 6, character: 13 }]);
    assert.ok(rings.outside > 3, 'the files of the library are counted and not offered');
    same(targetsFromAnswer(recorded('python').typeDefinition, pathForUri), { targets: [], outside: 2 });
});

test('a tree grows from the answers of every server that knows calls', () => {
    const expected = {
        go: ['Highest internal/fleet/fleet.go:32', ['init internal/fleet/fleet.go:46'], ['List internal/fleet/fleet.go:9']],
        typescript: ['ringsFor web/src/shapes.ts:18', ['shapes.ts web/src/shapes.ts:1'], ['map lib/lib.es5.d.ts:1470', 'Ring web/src/shapes.ts:7', 'filter lib/lib.es5.d.ts:1476', 'area web/src/shapes.ts:9']],
        python: ['seed scripts/seed.py:11', ['seed.py scripts/seed.py:1'], null],
        cpp: ['period native/orbit.cpp:13', ['main native/orbit.cpp:18'], []]
    };
    for (const [language, [root, callers, callees]] of Object.entries(expected)) {
        const answers = recorded(language);
        const node = nodeFromItem(answers.prepareCallHierarchy[0], pathForUri);
        assert.equal(text(node), root);
        const incoming = childrenFromCalls(answers.incomingCalls, 'incoming', node, pathForUri);
        same(incoming.map(text), callers, language);
        assert.ok(incoming.every(child => child.places.length), language);
        if (callees) same(childrenFromCalls(answers.outgoingCalls, 'outgoing', node, pathForUri).map(text), callees, language);
    }
    const names = childrenFromCalls(recorded('python').outgoingCalls, 'outgoing', nodeFromItem(recorded('python').prepareCallHierarchy[0], pathForUri), pathForUri).map(node => node.name);
    same(names, [...new Set(names)], 'overloads of one library function are one row');
    same(names.slice(0, 3), ['dumps', 'encode', 'Request'], 'in the order of the text');
});

test('what a server says about nothing', () => {
    assert.equal(nodeFromItem(null, pathForUri), null);
    assert.equal(nodeFromItem({ name: 'x', uri: 'file:///workspace/a.go' }, pathForUri), null);
    same(childrenFromCalls(null, 'incoming', null, pathForUri), []);
    same(childrenFromCalls([{ from: null, fromRanges: null }], 'incoming', null, pathForUri), []);
    same(treeRows(null), []);
});

test('two receivers with the same name stay apart, their type stands beside the name', () => {
    const node = nodeFromItem(item('(*Mirror).Get', 4), pathForUri);
    same([node.name, node.container], ['Get', 'Mirror']);
    same([nodeFromItem(item('Store.Get', 4), pathForUri).container, nodeFromItem(item('init.func1.2', 4), pathForUri).name], ['Store', 'init.func1.2']);
});

test('several calls of one function are one row with its places', () => {
    const root = nodeFromItem(item('Get', 1), pathForUri);
    const children = childrenFromCalls([
        { from: item('Late', 30), fromRanges: [range(31)] },
        { from: item('Early', 10), fromRanges: [range(14, 3), range(12, 3), range(14, 3)] },
        { from: item('Early', 10), fromRanges: [range(13)] }
    ], 'incoming', root, pathForUri);
    same(children.map(child => [child.name, child.places.map(place => place.line)]), [['Early', [12, 13, 14]], ['Late', [31]]]);
});

test('a function that calls itself is shown once more and does not open', () => {
    const root = nodeFromItem(item('walk', 1), pathForUri);
    const [again] = childrenFromCalls([{ from: item('walk', 1), fromRanges: [range(3)] }], 'incoming', root, pathForUri);
    assert.equal(again.loops, true);
    assert.notEqual(again.key, root.key);
    const [other] = childrenFromCalls([{ from: item('run', 8), fromRanges: [range(9)] }], 'incoming', root, pathForUri);
    assert.equal(other.loops, false);
    assert.equal(childrenFromCalls([{ from: item('walk', 1), fromRanges: [range(3)] }], 'incoming', other, pathForUri)[0].loops, true, 'also over another function');
});

test('the rows of the tree', () => {
    const root = nodeFromItem(item('Get', 1), pathForUri);
    const row = ({ depth, node, note }) => '  '.repeat(depth) + (note || node.name);
    same(treeRows(root).map(row), ['Get']);
    root.children = childrenFromCalls([{ from: item('A', 5), fromRanges: [] }, { from: item('B', 9), fromRanges: [] }], 'incoming', root, pathForUri);
    root.state = 'open';
    root.children[0].state = 'none';
    root.children[1].state = 'error';
    same(treeRows(root).map(row), ['Get', '  A', '    none', '  B', '    error']);
    root.state = 'closed';
    same(treeRows(root).map(row), ['Get']);
    assert.equal(new Set(treeRows(root).map(entry => entry.key)).size, 1);
});

test('a function with thousands of callers shows the first ones and how many are left', () => {
    const root = nodeFromItem(item('log', 1), pathForUri);
    root.children = childrenFromCalls(Array.from({ length: 1234 }, (_, i) => ({ from: item('f' + i, 10 + i), fromRanges: [range(11 + i)] })), 'incoming', root, pathForUri);
    root.state = 'open';
    const rows = treeRows(root);
    assert.equal(rows.length, 202);
    same([rows.at(-1).note, rows.at(-1).node.more], ['more', 1034]);
});
