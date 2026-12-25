const test = require('node:test');
const assert = require('node:assert/strict');
const { pureModel } = require('./commands.fixture.cjs');

const ITEMS = pureModel('dap-items.js', 'dap-adapters.js');
const plain = value => JSON.parse(JSON.stringify(value));
const session = (adapter = 'go', marks = {}) => ({ id: 's', socket: 4, adapter, wire: { marks: { run: 1, stack: 2, values: 3, ...marks } } });
const read = (command, asked, body, more, adapter) => plain(ITEMS.itemsOf(command, asked, body, session(adapter), more));

test('an item is good for as long as its stop', () => {
    const [scope] = ITEMS.itemsOf('scopes', { frameId: 1 }, { scopes: [{ name: 'Locals', variablesReference: 1000 }] }, session());
    assert.ok(ITEMS.isCurrent(scope.at, session()));
    assert.ok(!ITEMS.isCurrent(scope.at, session('go', { values: 4 })));
    assert.ok(!ITEMS.isCurrent(scope.at, { ...session(), socket: 5 }));
    assert.ok(!ITEMS.isCurrent(scope.at, null) && !ITEMS.isCurrent(null, session()));
    const { frames: [frame] } = ITEMS.itemsOf('stackTrace', { threadId: 1 }, { stackFrames: [{ id: 0, name: 'f', line: 1, column: 1 }] }, session());
    assert.ok(ITEMS.isCurrent(frame.at, session('go', { values: 9 })), 'a changed value leaves the frames');
    // js-debug keeps what console.log has shown.
    const { at } = ITEMS.outputOf({ output: 'x', variablesReference: 5 }, session('node'));
    assert.ok(ITEMS.isCurrent(at, session('node', { run: 9, stack: 9, values: 9 })));
    assert.ok(!ITEMS.isCurrent(ITEMS.outputOf({ output: 'x', variablesReference: 5 }, session()).at, session('go', { values: 9 })));
});

test('frames know their place in the whole list and whether their file is one of the workspace', () => {
    const body = { totalFrames: 90, stackFrames: [{ id: 0, name: 'a', line: 3, column: 2, source: { path: '/workspace/app/a.go' } }, { id: 1, name: 'await' }, { id: 2, name: 'b', source: { path: '/workspace/../etc/passwd' }, presentationHint: 'subtle' }] };
    const { total, frames } = read('stackTrace', { threadId: 0, startFrame: 20 }, body);
    assert.equal(total, 90);
    assert.deepEqual(frames.map(({ id, index, path, line, hint, thread }) => [id, index, path, line, hint, thread]), [[0, 20, '/workspace/app/a.go', 3, '', 0], [1, 21, '', 0, '', 0], [2, 22, '', 0, 'subtle', 0]]);
});

test('values have what is shown beside what was sent', () => {
    const [variable] = read('variables', { variablesReference: 9 }, { variables: [{ name: 's', value: 'store.S {A: 1}', type: 'example.com/x/store.S', evaluateName: 's', variablesReference: 12, namedVariables: 1 }] });
    assert.deepEqual([variable.value, variable.shown.value, variable.type, variable.shown.type], ['store.S {A: 1}', '{A: 1}', 'example.com/x/store.S', 'store.S']);
    assert.deepEqual([variable.path, variable.inside, variable.ref, variable.named], ['s', 9, 12, 1]);
    const [strange] = read('variables', { variablesReference: 9 }, { variables: [{ name: null, value: 5, variablesReference: -3 }] });
    assert.deepEqual([strange.name, strange.value, strange.ref, strange.path], ['', '5', 0, '']);
});

test('a part of a list, when the adapter cannot page', () => {
    const variables = Array.from({ length: 10 }, (_, i) => ({ name: String(i), value: '' }));
    assert.deepEqual(read('variables', {}, { variables }, { cut: { start: 3, count: 2 } }).map(({ name }) => name), ['3', '4']);
    assert.equal(read('variables', {}, { variables }).length, 10);
});

test('an answer without a body is an empty one', () => {
    assert.deepEqual(read('stackTrace', { threadId: 1 }, undefined), { total: 0, frames: [] });
    ['scopes', 'variables', 'threads', 'completions', 'gotoTargets'].forEach(command => assert.deepEqual(read(command, {}, null), [], command));
    assert.equal(read('exceptionInfo', {}, null).id, '');
    assert.equal(read('continue', {}, null), null);
    assert.deepEqual(read('scopes', {}, { scopes: 'many' }), []);
});

test('the code of the bridge is found in an output, and only a text counts', () => {
    const code = data => ITEMS.outputOf({ output: 'x', category: 'important', data }, session()).code;
    assert.deepEqual([code({ code: 'debugger_missing', tool: 'dlv' }), code({ code: 7 }), code('debugger_missing'), code(undefined)], ['debugger_missing', '', '', '']);
    assert.equal(ITEMS.outputOf({ output: 'x' }, session()).category, 'console');
});

test('the words of a refusal, with what stands in for the blanks', () => {
    const refusal = message => plain(ITEMS.refusalOf(message));
    assert.deepEqual(refusal({ message: 'Failed', body: { error: { format: 'Unable to {what}: {why}', variables: { what: 'open' } } } }), { text: 'Unable to open: {why}', code: '' });
    assert.deepEqual(refusal({ message: 'debugger_launch_invalid', body: { error: { format: 'args is no list' } } }), { text: 'args is no list', code: 'debugger_launch_invalid' });
    assert.deepEqual(refusal({ message: 'notStopped' }), { text: 'notStopped', code: '' });
    assert.deepEqual(refusal(null), { text: '', code: '' });
});
