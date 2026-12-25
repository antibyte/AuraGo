const test = require('node:test');
const assert = require('node:assert/strict');
const { pureModel } = require('./commands.fixture.cjs');

const WIRE = pureModel('dap-wire.js');
const plain = value => JSON.parse(JSON.stringify(value));

// A wire that keeps what it has sent and what is done.
function open() {
    const line = { wire: WIRE.newWire(), sent: [], done: [] };
    const step = ({ wire, send, done }) => {
        line.wire = wire;
        line.sent.push(...send.map(text => JSON.parse(text)));
        line.done.push(...done.map(({ owner, outcome, body }) => plain([owner, outcome, body])));
        return line;
    };
    line.ask = (owner, command, asked, more = {}, now = 0) => step(WIRE.ask(line.wire, { owner, command, arguments: asked, ...more }, now));
    line.take = (seq, body = {}, more = {}) => step(WIRE.take(line.wire, { type: 'response', request_seq: seq, success: true, body, ...more }, 0));
    line.raise = level => step(WIRE.raise(line.wire, level, 0));
    line.tick = now => step(WIRE.tick(line.wire, now));
    line.shut = () => step(WIRE.shut(line.wire));
    line.say = message => step(WIRE.say(line.wire, message));
    line.numbers = () => line.sent.map(({ seq }) => seq);
    return line;
}

test('requests are numbered, and an answer finds its question', () => {
    const line = open().ask('a', 'evaluate', { expression: 'x' }).ask('b', 'evaluate', { expression: 'y' });
    assert.deepEqual(line.sent, [{ seq: 1, type: 'request', command: 'evaluate', arguments: { expression: 'x' } }, { seq: 2, type: 'request', command: 'evaluate', arguments: { expression: 'y' } }]);
    line.take(2, { result: '2' }).take(1, { result: '1' });
    assert.deepEqual(line.done, [['b', 'ok', { result: '2' }], ['a', 'ok', { result: '1' }]]);
    line.say({ request_seq: 5, command: 'startDebugging', success: true });
    assert.deepEqual(line.sent[2], { seq: 3, type: 'response', request_seq: 5, command: 'startDebugging', success: true });
});

test('a second answer, one that nobody wants and one with another name do nothing', () => {
    const line = open().ask('a', 'threads').take(1).take(1).take(99).take(0);
    assert.equal(line.done.length, 1);
    line.ask('b', 'scopes', { frameId: 1 }).take(2, {}, { command: 'variables' });
    assert.equal(line.done.length, 1);
    line.take(2, {}, { command: 'scopes', success: false });
    assert.deepEqual(line.done[1], ['b', 'refused', {}]);
});

test('only the requests of the list go out', () => {
    ['attach', 'runInTerminal', 'restart', 'terminate', 'writeMemory', 'setExpression', 'toString', ''].forEach(command => {
        const line = open().ask('a', command, {});
        assert.deepEqual([line.sent.length, line.done], [0, [['a', 'forbidden', null]]], command);
    });
    assert.ok(!WIRE.REQUESTS.includes('attach') && !WIRE.REQUESTS.includes('runInTerminal'));
});

test('a request of more than 1 MiB is not sent', () => {
    const fits = 'x'.repeat(WIRE.MAX_REQUEST - 17); // {"expression":""}
    assert.equal(open().ask('a', 'evaluate', { expression: fits }).sent.length, 1);
    assert.deepEqual(open().ask('a', 'evaluate', { expression: fits + 'x' }).done, [['a', 'large', null]]);
    // Its length in bytes counts: this letter has three of them.
    const wide = String.fromCodePoint(0x20ac).repeat(Math.ceil(WIRE.MAX_REQUEST / 3));
    assert.deepEqual(open().ask('a', 'evaluate', { expression: wide }).done, [['a', 'large', null]]);
    const face = String.fromCodePoint(0x1f600).repeat(WIRE.MAX_REQUEST / 4 - 5);
    assert.equal(open().ask('a', 'evaluate', { expression: face }).sent.length, 1);
    assert.equal(open().ask('a', 'evaluate', { expression: face + face.slice(0, 10) }).sent.length, 0);
});

test('at most four looks are under way, the urgent ones first', () => {
    const line = open();
    for (let i = 1; i <= 6; i++) line.ask(i, 'variables', { variablesReference: i }, { level: 'values', urgency: 2 });
    assert.deepEqual(line.numbers(), [1, 2, 3, 4]);
    line.ask('stack', 'stackTrace', { threadId: 1 }, { level: 'stack', urgency: 0 });
    // What the user does never waits.
    line.ask('step', 'next', { threadId: 1 });
    assert.equal(line.sent.at(-1).command, 'next');
    line.take(1);
    assert.equal(line.sent.at(-1).command, 'stackTrace');
    line.take(2).take(3).take(4);
    assert.deepEqual(line.sent.slice(-2).map(({ arguments: asked }) => asked.variablesReference), [5, 6]);
});

test('two that want the same get one answer, until something has changed', () => {
    const line = open().ask('a', 'scopes', { frameId: 1 }, { level: 'values' }).ask('b', 'scopes', { frameId: 1 }, { level: 'values' });
    assert.equal(line.sent.length, 1);
    line.take(1, { scopes: [] }).ask('c', 'scopes', { frameId: 1 }, { level: 'values' });
    assert.deepEqual([line.sent.length, line.done.map(([owner]) => owner)], [1, ['a', 'b', 'c']]);
    line.raise('values').ask('d', 'scopes', { frameId: 1 }, { level: 'values' });
    assert.equal(line.sent.length, 2);
    // Two evaluations are two: the first one may have changed something.
    line.ask('e', 'evaluate', { expression: 'i++' }).ask('f', 'evaluate', { expression: 'i++' });
    assert.equal(line.sent.length, 4);
});

test('a refused look is asked again', () => {
    const line = open().ask('a', 'scopes', { frameId: 1 }, { level: 'values' }).take(1, {}, { success: false }).ask('b', 'scopes', { frameId: 1 }, { level: 'values' });
    assert.equal(line.sent.length, 2);
});

test('what becomes old, by level', () => {
    const all = () => open().ask('always', 'evaluate', {}).ask('run', 'evaluate', {}, { level: 'run' }).ask('stack', 'stackTrace', {}, { level: 'stack' }).ask('values', 'variables', {}, { level: 'values' });
    const old = level => all().raise(level).done.map(([owner, outcome]) => `${owner} ${outcome}`);
    assert.deepEqual(old('run'), ['run old', 'stack old', 'values old']);
    assert.deepEqual(old('stack'), ['stack old', 'values old']);
    assert.deepEqual(old('values'), ['values old']);
    // The adapter still answers. Nobody listens.
    const line = all().raise('run');
    line.take(2).take(3).take(4).take(1);
    assert.deepEqual(line.done.slice(3).map(([owner]) => owner), ['always']);
});

test('what waited in line is old as well, and its place is free', () => {
    const line = open();
    for (let i = 1; i <= 6; i++) line.ask(i, 'variables', { variablesReference: i }, { level: 'values' });
    line.raise('values');
    assert.equal(line.done.length, 6);
    line.ask('new', 'variables', { variablesReference: 1 }, { level: 'values' });
    assert.equal(line.sent.length, 5);
});

test('time runs out for what has a limit', () => {
    const line = open().ask('a', 'scopes', { frameId: 1 }, { wait: 100 }, 1000).ask('b', 'launch', {}, {}, 1000);
    assert.equal(WIRE.due(line.wire), 1100);
    line.tick(1099);
    assert.equal(line.done.length, 0);
    line.tick(1100);
    assert.deepEqual([line.done, WIRE.due(line.wire)], [[['a', 'silent', null]], Infinity]);
    line.take(1);
    assert.equal(line.done.length, 1);
});

test('a closed wire answers everybody and sends nothing more', () => {
    const line = open();
    for (let i = 1; i <= 5; i++) line.ask(i, 'variables', { variablesReference: i });
    line.shut();
    assert.deepEqual(line.done.map(([, outcome]) => outcome), Array(5).fill('closed'));
    line.ask('late', 'threads').say({ request_seq: 1, success: true }).take(1);
    assert.deepEqual([line.sent.length, line.done.at(-1)], [4, ['late', 'closed', null]]);
});
