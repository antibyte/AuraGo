// What the parser makes of go test -json. The recordings are described in ui/testdata/code-studio-tests/README.md.
// Run: node --test ui/js/desktop/apps/code-studio/test-parse-go.test.cjs
const assert = require('node:assert/strict');
const test = require('node:test');
const { E, textOf, readRun, readSample, count, named } = require('./test-samples.fixture.cjs');

const all = readSample('go-all');
const file = 'internal/compare/compare_test.go';
const compared = name => {
    const { failure } = named(all, name);
    return [failure.line, failure.expected, failure.actual];
};

test('every result of Go is there, and no other', () => {
    // Counted without the parser: the last word about each test.
    const said = new Map();
    for (const line of textOf('go-all').split('\n')) {
        let event = null;
        try { event = JSON.parse(line); } catch (_) { continue; }
        if (event.Test && ['pass', 'fail', 'skip'].includes(event.Action)) said.set(event.Package + ' ' + event.Test, event.Action);
    }
    const states = [...said.values()];
    const number = action => states.filter(state => state === action).length;
    assert.deepEqual(count(all.tests), { passed: number('pass'), failed: number('fail'), skipped: number('skip') });
    assert.ok(all.tests.every(({ ms }) => ms !== null), 'Go says how long each test took');
});

test('sub-tests keep the names Go gives them, also with a slash in it', () => {
    const inside = all.tests.filter(({ path }) => path[0] === 'TestSub').map(({ path, name }) => [...path.slice(1), name].join(' > '));
    assert.deepEqual(inside.sort(), ['#00', '-dash', 'deep', 'deep > deeper', 'line_break', 'no_notes', 'one/two', 'same', 'same#01', "ä_\"quoted\"_$HOME_[x]_(y)_'z'"].sort());
    const deeper = named(all, 'deeper');
    assert.deepEqual([deeper.id, deeper.place, deeper.groups], ['["internal/api","TestSub","deep","deeper"]', 'internal/api', 0], 'tests run by tests, none of them a group');
    assert.equal(named(all, 'TestSub').failure, null, 'only a test below it failed');
    assert.equal(named(all, 'TestSkipped').reason, 'not today');
});

test('what was expected: testify, cmp.Diff and the usual sentences', () => {
    assert.deepEqual(compared('TestAssertEqual'), [18, '3', '2']);
    assert.equal(named(all, 'TestAssertEqual').failure.message, 'the number of notes: Not equal');
    assert.deepEqual(named(all, 'TestAssertEqual').failure.also, [{ message: 'Not equal', file, line: 19 }], 'assert goes on after a failure');
    assert.deepEqual(compared('TestRequireStruct'), [23, 'compare.note{ID:1, Text:"Water", Tags:[]string{"home"}}', 'compare.note{ID:1, Text:"Walk", Tags:[]string(nil)}']);
    assert.equal(named(all, 'TestAssertInHelper').failure.line, 30, 'where the test called the helper');
    const diff = named(all, 'TestDiff').failure;
    assert.match(diff.expected, /Text: "Water"/);
    assert.match(diff.actual, /Text: "Walk"[^]*"garden"/);
    assert.ok(!/Walk|garden/.test(diff.expected));
    assert.deepEqual(compared('TestDiffTurned'), [47, 'string(\n\t"want it\\n",\n)', 'string(\n\t"got it\\n",\n)'], '(-got +want)');
    assert.deepEqual(compared('got_want'), [52, '"c"', '"a, b"']);
    assert.deepEqual(compared('want_got'), [53, '3', '2']);
    assert.deepEqual(compared('equals'), [54, '3', '2']);
    assert.deepEqual(compared('expected'), [55, '3', '2']);
    assert.deepEqual(compared('two_lines'), [56, 'two', 'one']);
    assert.deepEqual(compared('ExampleCount_wrong'), [0, '1', '0']);
    for (const name of ['only_a_sentence', 'TestAssertTrue', 'TestAssertError']) assert.ok(!('expected' in named(all, name).failure), `${name} has nothing to compare`);
    assert.ok(all.tests.filter(({ failure }) => failure).every(({ failure }) => failure.from === 'text'), 'Go has no values, they are read from a text');
});

test('a panic, a test that ends the process and packages that do not compile', () => {
    const panic = named(all, 'TestPanics').failure;
    assert.deepEqual([panic.message, E.workspaceFile(panic.file, { dir: '' }), panic.line], ['panic: runtime error: index out of range [5] with length 3', 'internal/panics/panics_test.go', 7]);
    assert.match(panic.stack, /goroutine/);
    assert.deepEqual(all.open, ['["internal/exit","TestExits"]', '["internal/exit","TestExits","in_a_subtest"]'], 'they have no result');
    assert.deepEqual(all.notices.map(({ code, file: where, line }) => [code, where, line]), [
        ['build_failed', 'internal/broken/broken_test.go', 6], ['build_failed', 'internal/broken/broken_test.go', 7], ['build_failed', 'internal/vet/vet_test.go', 8], ['run_error', '', 0]
    ]);
    const missing = readSample('go-missing');
    assert.deepEqual([missing.tests.length, missing.notices.map(({ code }) => code)], [0, ['build_failed']]);
    assert.match(missing.notices[0].text, /none/);
});

test('a hanging test: stopped by Go itself and from outside', () => {
    const { tests, open, notices } = readSample('go-timeout');
    assert.deepEqual([count(tests), open, notices], [{ passed: 1, failed: 1, skipped: 0 }, [], []]);
    assert.match(tests.find(({ state }) => state === 'failed').failure.message, /timed out after 1s/);
    const killed = readSample('go-killed');
    assert.deepEqual([killed.open, killed.notices.map(({ code }) => code)], [['["internal/hang","TestHangs"]'], ['incomplete']]);
});

test('results from the cache say so', () => {
    const { tests } = readSample('go-cached');
    assert.ok(tests.length && tests.every(({ cached }) => cached));
    assert.ok(all.tests.every(({ cached }) => !cached));
});

test('one test alone brings the ones around it, and nothing else', () => {
    assert.deepEqual(readSample('go-one').tests.map(({ path, name }) => [...path, name].join(' > ')).sort(), ['TestCount', 'TestSub', 'TestSub > one/two', "TestSub > ä_\"quoted\"_$HOME_[x]_(y)_'z'"].sort());
});

test('the output reads like that of go test, and foreign lines stay in it', () => {
    // One test prints what looks like an event of another one.
    const events = all.text.split('\n').filter(line => line.includes('"Action"'));
    assert.deepEqual([events.length, named(all, 'TestCountFails').state], [1, 'failed']);
    assert.match(all.text, /--- FAIL: TestCountFails/);
    assert.match(all.text, /undefined: missing/);
    const foreign = '{"Action":"pass"}\n{"level":"info","msg":"no event"}\nnot { JSON\n{"Action":"fail","Test":7,"Package":"a"}\n';
    const { tests, text } = readRun('go-json', { module: 'example.com/orbit' }, [foreign], { state: 'exited', exit_code: 0 });
    assert.deepEqual([tests.length, /no event/.test(text), /not \{ JSON/.test(text)], [0, true, true]);
});

test('an older Go does not say what kind of output a line is. The values are the same', () => {
    const old = readSample('go-all', { change: text => text.replace(/,"OutputType":"[^"]*"/g, '') });
    assert.match(textOf('go-all'), /"OutputType"/);
    const short = ({ tests }) => tests.map(({ id, state, failure }) => [id, state, failure && [failure.line, failure.expected, failure.actual]]);
    assert.deepEqual(short(old), short(all));
});

test('packages outside of the module keep their whole name', () => {
    const lines = ['run', 'pass'].map(Action => JSON.stringify({ Action, Package: 'example.com/other/a', Test: 'TestA' }) + '\n');
    assert.equal(readRun('go-json', { module: 'example.com/orbit' }, lines, { state: 'exited', exit_code: 0 }).tests[0].place, 'example.com/other/a');
    assert.equal(readRun('go-json', { module: 'example.com/other' }, lines, { state: 'exited', exit_code: 0 }).tests[0].place, 'a');
    assert.equal(readRun('go-json', { module: 'example.com/other/a' }, lines, { state: 'exited', exit_code: 0 }).tests[0].place, '');
});

test('sentences with two values', () => {
    const read = text => {
        const lines = [{ Action: 'run' }, { Action: 'output', Output: `    a_test.go:3: ${text}\n`, OutputType: 'error' }, { Action: 'fail' }].map(event => JSON.stringify({ ...event, Package: 'a', Test: 'TestA' }) + '\n');
        const { actual, expected } = readRun('go-json', {}, lines, { state: 'exited', exit_code: 1 }).tests[0].failure;
        return [actual, expected];
    };
    for (const [text, actual, expected] of [
        ['got 2, want 3', '2', '3'], ['Get(1): got "a, want b", want "c"', '"a, want b"', '"c"'], ['want 3; got 2', '2', '3'], ['Count() = 2, want 3', '2', '3'], ['expected 3 but got 2', '2', '3'], ['POST /api: got status 201, want 200 ({"id": 2}\n)', '201', '200'], ['got 3 (three), want 4', '3 (three)', '4'],
        ['got: 2\nwant: 3', '2', '3'], ['got `a b`, want `c`', '`a b`', '`c`'], ['received 2 , expected 3', '2 ', '3'].map(part => part.trim()), ['have 1.5. want 2', '1.5', '2'], ['got "a" + "b", want "ab"', '"a" + "b"', '"ab"']
    ]) assert.deepEqual(read(text), [actual, expected], text);
    for (const text of ['got 2', 'we want 3', 'x = 2', 'got  want 3', 'nothing']) assert.deepEqual(read(text), [undefined, undefined], text);
});
