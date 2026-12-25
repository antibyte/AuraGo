// What the parser makes of vitest and jest, reported by the helper and by the tools alone.
// Run: node --test ui/js/desktop/apps/code-studio/test-parse-jest.test.cjs
const assert = require('node:assert/strict');
const test = require('node:test');
const { E, textOf, readSample, count, named } = require('./test-samples.fixture.cjs');

const vitest = readSample('vitest-all');
const jest = readSample('jest-all');
const values = (read, name) => {
    const { failure } = named(read, name);
    return [E.workspaceFile(failure.file, { dir: '' }), failure.line, failure.expected, failure.actual];
};
// The sum at the end that the tool prints for people.
const sumOf = name => {
    const line = /^.*\bTests\b.*(?:passed|failed).*$/m.exec(textOf(name).replace(/\x1b\[[0-9;]*m/g, '').replace(/^.*Failed Tests.*$/gm, ''))[0];
    const number = word => Number((new RegExp(`(\\d+) ${word}`).exec(line) || [0, 0])[1]);
    return { passed: number('passed'), failed: number('failed'), skipped: number('skipped') + number('todo') };
};

test('as many as the tools count themselves', () => {
    for (const name of ['vitest-all', 'jest-all', 'vitest-report', 'jest-report']) assert.deepEqual(count(readSample(name).tests), sumOf(name), name);
});

test('what was expected comes from the tool, not from a text', () => {
    assert.deepEqual(values(vitest, 'fails on purpose'), ['src/find.test.ts', 25, '4', '5']);
    assert.deepEqual(values(vitest, 'fails with a long text'), ['src/find.test.ts', 27, 'a\nB\nc', 'a\nb\nc']);
    assert.deepEqual(values(jest, 'fails on purpose'), ['find.test.cjs', 25, '4', '5']);
    assert.deepEqual(values(jest, 'fails with a long text'), ['find.test.cjs', 27, 'a\nB\nc', 'a\nb\nc']);
    assert.deepEqual(values(jest, 'fails deep down'), ['find.test.cjs', 18, "{ id: 1, tags: [ 'a', 'c' ] }", "{ id: 1, tags: [ 'a', 'b' ] }"]);
    const deep = named(vitest, 'fails deep down');
    assert.deepEqual([deep.path, deep.failure.line], [['find', 'deep'], 18]);
    assert.match(deep.failure.expected, /"c"/);
    assert.match(deep.failure.actual, /"b"/);
    for (const read of [vitest, jest]) {
        assert.ok(read.tests.every(({ failure }) => !failure || failure.from === 'runner'));
        assert.deepEqual([named(read, 'throws in the program').failure.message, 'expected' in named(read, 'throws in the program').failure], ['unknown satellite: mir', false]);
    }
});

test('names are what the program says, also the difficult ones and the same one twice', () => {
    for (const read of [vitest, jest]) {
        for (const name of ['names it (with "quotes" & $signs) [x] ä /slash/ 100%', 'knows hubble', 'knows iss', '-dash', 'line\nbreak']) assert.equal(named(read, name).state, 'passed', name);
        assert.deepEqual(read.tests.filter(({ name }) => name === 'same').map(({ n = 1, state }) => [n, state]), [[1, 'passed'], [2, 'failed']]);
    }
});

test('files that cannot be read, a hook that fails and a test that ends the process', () => {
    assert.deepEqual(vitest.notices.map(({ code, file, line }) => [code, file, line]).sort(), [['collection_error', 'src/broken.test.ts', 2], ['collection_error', 'src/empty.test.ts', 0], ['collection_error', 'src/import.test.ts', 1]]);
    assert.deepEqual(jest.notices.map(({ code, file, line }) => [code, file, line]).sort(), [['collection_error', 'broken.test.cjs', 2], ['collection_error', 'empty.test.cjs', 0], ['collection_error', 'import.test.cjs', 1]]);
    assert.ok([...vitest.notices, ...jest.notices].every(({ text }) => text && !/\n\s*at /.test(text)));
    assert.deepEqual(vitest.groups.map(({ name, state, failure }) => [name, state, failure.message, failure.line]), [['with a hook', 'failed', 'no database', 3]]);
    assert.deepEqual([named(jest, 'needs the hook').state, named(jest, 'needs the hook').failure.message], ['failed', 'no database']);
    const died = readSample('jest-died');
    assert.deepEqual([count(died.tests), died.open, died.notices.map(({ code }) => code)], [{ passed: 1, failed: 0, skipped: 0 }, ['["exits.test.cjs","ends the process"]'], ['incomplete']]);
    assert.deepEqual(readSample('vitest-missing').notices.map(({ code, tool }) => [code, tool]), [['tool_missing', 'mocha']]);
});

test('results come while the others still run', () => {
    const { events } = readSample('vitest-slow');
    const order = events.filter(({ type }) => type === 'start' || type === 'end').map(({ type, name }) => `${type} ${name}`);
    const firstEnd = order.findIndex(one => one.startsWith('end'));
    assert.ok(firstEnd >= 0 && order.slice(firstEnd).some(one => one.startsWith('start')), order.join(', '));
});

test('one test alone: the ones left out are not told as skipped', () => {
    assert.deepEqual(readSample('vitest-one').tests.map(({ name, state }) => [name, state]), [['fails deep down', 'failed'], ['line\nbreak', 'passed']]);
});

test('the report of the tool alone, as with a version that does not know the helper', () => {
    for (const [name, live] of [['vitest-report', vitest], ['jest-report', jest]]) {
        assert.match(textOf(name), /"type":"report"/);
        const report = readSample(name);
        const states = ({ tests }) => tests.map(({ id, state }) => `${id} ${state}`).sort();
        assert.deepEqual(states(report), states(live), name);
        assert.deepEqual(report.notices.map(({ code }) => code), ['collection_error', 'collection_error', 'collection_error'], name);
        const { failure } = named(report, 'fails on purpose');
        assert.deepEqual([failure.from, failure.expected, failure.actual, failure.line], ['text', '4', '5', 25], name);
        assert.equal(report.text.split('assertionResults').length, 2, 'only what a test has printed itself');
    }
});

test('values are read from a sentence only when it is clear what they are', () => {
    const { jestCompared } = require('./commands.fixture.cjs').pureModel('test-parse-jest.js', 'test-events.js');
    const pair = message => { const found = jestCompared(message); return found && [found.expected, found.actual]; };
    assert.deepEqual(pair("expected 'it\\'s' to equal 'b'"), ["'b'", "'it\\'s'"]);
    assert.deepEqual(pair('expect(received).toContain(expected)\n\nExpected substring: "x"\nReceived string:    "a: b"'), ['"x"', '"a: b"']);
    for (const none of ['expected 5 not to be 5', "expected { a: 1 } to be { b: ' to be ' }", 'expect(received).not.toBe(expected)\n\nExpected: not 4', 'unknown satellite: mir', '']) assert.equal(pair(none), null, none);
});
