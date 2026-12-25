// What the helpers for node --test, pytest and unittest report, read from recordings of the real tools.
// Run: node --test ui/js/desktop/apps/code-studio/test-parse-lines.test.cjs
const assert = require('node:assert/strict');
const test = require('node:test');
const { E, textOf, readSample, count, named } = require('./test-samples.fixture.cjs');

const node = readSample('node-all');
const pytest = readSample('pytest-all');
const unittest = readSample('unittest-all');
const values = (read, name) => {
    const { failure } = named(read, name);
    return [E.workspaceFile(failure.file, { dir: '' }), failure.line, failure.expected, failure.actual];
};
const numberIn = (sample, pattern) => Number((pattern.exec(textOf(sample)) || [0, 0])[1]);
const codes = ({ notices }) => notices.map(({ code }) => code);

test('as many as Node counts itself', () => {
    const { passed, failed, skipped } = count(node.tests);
    const said = word => numberIn('node-all', new RegExp(`^\\S+ ${word} (\\d+)$`, 'm'));
    // Node also counts a file without a test as passed, and a file that cannot be read or that ends the process as failed.
    assert.deepEqual([passed + 1, failed + node.notices.length, skipped], [said('pass'), said('fail') + said('cancelled'), said('skipped') + said('todo')]);
});

test('as many as pytest and unittest count themselves', () => {
    const { passed, failed, skipped } = count(pytest.tests);
    const said = word => numberIn('pytest-all', new RegExp(`^=+ .*?(\\d+) ${word}`, 'm'));
    // A test that passes and then cannot close what it needed is counted twice there.
    assert.deepEqual([passed + 1, failed, skipped], [said('passed'), said('failed') + said('error'), said('skipped') + said('xfailed')]);
    const own = count(unittest.tests);
    const sum = word => numberIn('unittest-all', new RegExp(`^FAILED .*?\\b${word}=(\\d+)`, 'm'));
    // There a module that cannot be loaded is an error, and a test that failed only in its parts is not counted.
    assert.equal(own.failed + unittest.notices.length, sum('failures') + sum('errors') + sum('unexpected successes') + 1);
    assert.equal(own.skipped, numberIn('unittest-all', /[( ]skipped=(\d+)/) + sum('expected failures'));
});

test('Node: groups, tests in tests, names of every kind', () => {
    for (const name of ["it's \"quoted\" $HOME `date` [x] (y) 100%s ä /slash/", '-dash', 'line\nbreak', '<anonymous>']) assert.equal(named(node, name).state, 'passed', name);
    assert.deepEqual([named(node, 'compares long texts').path, named(node, 'compares long texts').groups], [['notes', 'inner'], undefined]);
    assert.deepEqual([named(node, 'second').path, named(node, 'second').groups, named(node, 'with subtests').state], [['with subtests'], 0, 'failed']);
    assert.equal(named(node, 'with subtests').failure, null);
    assert.deepEqual(node.tests.filter(({ name }) => name === 'adds').map(({ n = 1, state }) => [n, state]), [[1, 'failed'], [2, 'passed']]);
    assert.deepEqual(node.groups.map(({ name, failure }) => [name, failure.message, failure.line]), [['with a hook', 'no database', 3]]);
    assert.deepEqual([named(node, 'todo that fails').state, named(node, 'todo that fails').reason], ['skipped', 'not finished']);
    assert.ok(node.tests.every(({ file, line }) => /^test\/.+\.js$/.test(file) && line > 0));
});

test('Node: what was expected, and where', () => {
    assert.deepEqual(values(node, 'fails with numbers'), ['test/notes.test.js', 10, '3', '2']);
    assert.deepEqual(values(node, 'compares long texts'), ['test/notes.test.js', 19, 'a\nB\nc\nd', 'a\nb\nc\nd']);
    assert.deepEqual(values(node, 'says it itself'), ['test/notes.test.js', 29, undefined, undefined]);
    assert.equal(named(node, 'throws a text').failure.message, 'only a text');
    assert.equal(named(node, 'second').failure.message, 'TypeError: no number');
});

test('pytest: classes, cases, fixtures, xfail', () => {
    assert.deepEqual(values(pytest, 'test_wrong_number'), ['tests/test_find.py', 36, '3', '2']);
    assert.deepEqual(named(pytest, 'test_wrong_number').failure.labels, ['left', 'right']);
    assert.deepEqual(values(pytest, 'test_wrong_text').slice(1), [44, 'a\nB\nc', 'a\nb\nc']);
    assert.match(named(pytest, 'test_wrong_number').failure.message, /where 2 = find\(/, 'the explanation of pytest');
    assert.equal(named(pytest, 'test_in_a_helper').failure.line, 13, 'where it failed, not where it was called');
    assert.deepEqual([named(pytest, 'test_needs_database').failure.message, named(pytest, 'test_closes_badly').failure.message], ['RuntimeError: no database', 'RuntimeError: cannot close']);
    assert.deepEqual([named(pytest, 'test_known_to_fail').state, named(pytest, 'test_known_to_fail').reason, named(pytest, 'test_no_longer_fails').state], ['skipped', 'known', 'failed']);
    const cases = pytest.tests.filter(({ path }) => path[path.length - 1] === 'test_names');
    assert.deepEqual(cases.map(({ name }) => name), ['[iss]', '[a::b]', '[x/y]', '[it\'s "quoted" $HOME [x]]', '[\\xe4]', '[line\\nbreak]', '[-dash]', '[]']);
    assert.deepEqual(named(pytest, 'test_deeper').path, ['TestFind', 'TestDeep']);
});

test('unittest: classes, subTest, hooks, expected failures', () => {
    assert.deepEqual(values(unittest, 'test_wrong_number'), ['tests/test_find.py', 22, '3', '2']);
    assert.deepEqual(values(unittest, 'test_in_a_helper'), ['tests/test_find.py', 10, '2', '1']);
    assert.deepEqual(unittest.tests.filter(({ path }) => path[1] === 'test_parts').map(({ name, state, groups }) => [name, state, groups]), [
        ["(name='iss')", 'passed', 1], ["(name='it\\'s \"quoted\" $HOME [x]')", 'failed', 1], ["(name='ä')", 'failed', 1]
    ]);
    assert.deepEqual([named(unittest, 'test_known_to_fail').state, named(unittest, 'test_no_longer_fails').failure.message], ['skipped', 'unexpected success']);
    assert.equal(named(unittest, 'test_needs_it').failure.message, 'RuntimeError: no database');
});

test('files that cannot be read are named with their line', () => {
    const places = ({ notices }) => notices.filter(({ code }) => code === 'collection_error').map(({ file, line }) => `${file}:${line}`).sort();
    assert.deepEqual(places(node), ['test/broken.test.js:3', 'test/exits.test.js:0', 'test/import.test.js:0']);
    assert.deepEqual(places(readSample('pytest-broken')), ['tests/test_import.py:1', 'tests/test_syntax.py:1']);
    assert.deepEqual(places(unittest), ['tests/test_find.py:89', 'tests/test_import.py:1', 'tests/test_syntax.py:1'], 'and setUpClass, which leaves its tests without a result');
});

test('nothing to run, something that is gone, and a run that did not come to its end', () => {
    for (const name of ['node-none', 'pytest-empty', 'unittest-empty']) assert.deepEqual([codes(readSample(name)), readSample(name).tests], [['no_tests'], []], name);
    assert.deepEqual(codes(readSample('pytest-gone')), ['run_error']);
    for (const [name, open] of [['pytest-died', '["test_exits.py","test_ends"]'], ['pytest-killed', '["test_hangs.py","test_hangs"]'], ['unittest-died', '["test_exits.py","Ends","test_b"]']]) {
        const read = readSample(name);
        assert.deepEqual([read.open, codes(read), count(read.tests)], [[open], ['incomplete'], { passed: 1, failed: 0, skipped: 0 }], name);
    }
    // Node tells about a file only when it is through with it.
    assert.deepEqual([codes(readSample('node-killed')), readSample('node-killed').tests], [['incomplete'], []]);
});

test('TypeScript through tsx: the lines are those of the source', () => {
    const { tests } = readSample('node-typescript');
    assert.deepEqual(tests.map(({ name, file, line, state }) => [name, file, line, state]), [['knows the id', 'test/types.test.ts', 12, 'passed'], ['fails', 'test/types.test.ts', 13, 'failed']]);
});
