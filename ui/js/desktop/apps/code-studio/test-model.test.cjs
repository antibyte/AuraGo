const { test } = require('node:test');
const assert = require('node:assert/strict');
const { M, T, plain, readSample, readRun, SOURCES, index } = require('./test-samples.fixture.cjs');

const { createTestModel } = M;
// The model has its own Array and Object here.
const same = (one, other, message) => assert.deepEqual(plain(one), other, message);

const KEY = 'orbit|go';

// A test as the scan finds it.
function found(name, { path = [], file = 'a.test.js', line = 0, ...more } = {}) {
    return { id: JSON.stringify([file, ...path, name]) + (more.n ? '#' + more.n : ''), name, path, file, line, place: file, ...more };
}
const source = (...names) => names.map((name, at) => found(name, { line: at + 1 }));
const event = (type, one, more = {}) => ({ type, id: one.id, name: one.name, path: one.path, file: one.file, line: one.line, place: one.place, ...(type === 'end' ? { state: 'passed', ms: 1, cached: false, failure: null } : {}), ...more });
const failure = (more = {}) => ({ message: 'no', file: 'a.test.js', line: 3, from: 'runner', stack: '', ...more });

function modelOf(tests, more = {}) {
    const model = createTestModel();
    model.owners([{ key: KEY, dir: 'orbit', ...more }]);
    model.discover(KEY, tests);
    return model;
}
function modelOfSample(sample) {
    const { files } = SOURCES[sample];
    const runner = { id: sample.split('-')[0], files: Object.keys(files) };
    const lines = Object.entries(files).flatMap(([file, texts]) => texts.map((text, at) => ({ file, line: at + 1, text })));
    return modelOf(plain(T.testsInLines(runner, lines)), { dir: '', caseOf: (tests, one) => T.caseOf(runner, tests, one) });
}
function runAll(model, events, scope = null, { order = 1, ...end } = {}) {
    const run = model.begin(KEY, scope);
    run.order = order;
    events.forEach(one => model.apply(run, one));
    model.finish(run, { isComplete: true, ...end });
    return run;
}
const stateOf = (model, one) => model.stateOf(model.test(KEY, one.id));
const names = rows => rows.map(row => '  '.repeat(row.depth) + (row.notice ? '! ' + row.notice.code : row.node.name));

// What the numbers in the tree have to be, counted once more from the tests alone.
function countAgain(model) {
    model.roots().forEach(function check(node) {
        const own = { passed: 0, failed: 0, skipped: 0, running: 0, waiting: 0, none: 0, unknown: 0, bad: 0, errors: 0 };
        const put = one => Object.keys(own).forEach(name => { own[name] += one[name]; });
        node.children.forEach(child => put(check(child)));
        const { counted } = node;
        if (counted) put({ ...Object.fromEntries(Object.keys(own).map(name => [name, 0])), bad: counted.bad, errors: counted.errors, ...(counted.state ? { [counted.state]: 1 } : {}) });
        same(node.sums, own, node.name);
        node.children.forEach(child => assert.equal(child.parent, node));
        return own;
    });
}

test('every recording: green is only what has said so, and the sums agree with the tests', () => {
    for (const sample of Object.keys(SOURCES)) {
        const model = modelOfSample(sample);
        countAgain(model);
        const read = readSample(sample);
        const run = model.begin(KEY);
        assert.equal(model.counts().waiting, model.counts().total, sample);
        read.events.forEach(one => model.apply(run, one));
        countAgain(model);
        model.finish(run, { isComplete: true });
        countAgain(model);

        const counts = model.counts();
        assert.equal(counts.running + counts.waiting, 0, sample);
        const last = new Map(read.tests.map(one => [one.id, one]));
        (function check(node) {
            const state = model.stateOf(node);
            if (node.kind === 'test' && !node.children.length) assert.equal(state, last.has(node.test.id) ? last.get(node.test.id).state : 'none', `${sample}: ${node.test.id}`);
            if (state === 'passed') {
                assert.equal(node.sums.failed + node.sums.none + node.sums.unknown + node.sums.errors, 0, node.name);
                assert.ok(!last.has(node.test && node.test.id) || last.get(node.test.id).state === 'passed');
            }
            node.children.forEach(check);
        })(model.roots()[0]);
        // Every failure is there, and each has its place in the tree.
        const failed = read.tests.filter(one => one.state === 'failed' && (one.failure || !read.tests.some(other => other.state === 'failed' && other.path.length > one.path.length && other.path[one.path.length] === one.name)));
        const shown = new Set(model.failed().map(node => node.test.id));
        failed.forEach(one => assert.ok(shown.has(one.id), `${sample}: ${one.id}`));
        assert.equal(model.rows({ failed: true }).filter(row => shown.has(row.node.test && row.node.test.id)).length, shown.size, sample);
        assert.equal(run.notices.length, new Set(read.notices.map(one => JSON.stringify([one.code, one.text, one.file, one.line]))).size, sample);
    }
});

test('a case stands below the test with the table', () => {
    const model = modelOfSample('vitest-all');
    const template = plain(model.known(KEY)).find(one => one.name === 'knows %s');
    runAll(model, readSample('vitest-all').events);
    const node = model.test(KEY, template.id);
    same(node.children.map(child => child.name), ['knows hubble', 'knows iss']);
    assert.equal(model.stateOf(node), 'passed');

    // The next run of everything no longer has one of them.
    const [first] = node.children;
    runAll(model, readSample('vitest-all').events.filter(one => one.id !== first.test.id), null, { order: 2 });
    same(node.children.map(child => child.name), ['knows iss']);
    countAgain(model);
});

test('the cases of pytest are called by their values', () => {
    const model = modelOfSample('pytest-all');
    runAll(model, readSample('pytest-all').events);
    const node = model.rows().find(row => row.node.name === 'test_pairs').node;
    same([node.children.map(child => child.name), model.stateOf(node)], [['[1-2]', '[3-4]'], 'failed']);
});

test('a describe with a table shows its cases by what differs', () => {
    const table = found('adds %i', { line: 1, group: true, template: true });
    const inside = found('works', { path: ['adds %i'], line: 2, template: true });
    const model = modelOf([table, inside], { caseOf: (tests, one) => T.caseOf({ id: 'vitest' }, tests, one) });
    runAll(model, [1, 2].map(n => event('end', found('works', { path: ['adds ' + n] }))));
    same(names(model.rows()), ['a.test.js', '  adds %i', '    works', '      adds 1', '      adds 2']);
    assert.equal(model.counts().total, 2);
});

test('only what was asked for changes', () => {
    const [one, two, three] = source('one', 'two', 'three');
    const other = found('far', { file: 'b.test.js', line: 1 });
    const model = modelOf([one, two, three, other]);
    runAll(model, [one, two, three, other].map(each => event('end', each)));
    const run = model.begin(KEY, { tests: [two] });
    same([one, two, three, other].map(each => stateOf(model, each)), ['passed', 'waiting', 'passed', 'passed']);
    model.apply(run, event('start', two));
    assert.equal(stateOf(model, two), 'running');
    model.apply(run, event('end', two, { state: 'failed', failure: failure() }));
    model.finish(run, { isComplete: true });
    same([one, two, three, other].map(each => stateOf(model, each)), ['passed', 'failed', 'passed', 'passed']);

    const files = model.begin(KEY, { files: ['b.test.js'] });
    same([one, two, three, other].map(each => stateOf(model, each)), ['passed', 'failed', 'passed', 'waiting']);
    model.cancel(files);
    assert.equal(stateOf(model, other), 'passed');
    countAgain(model);
});

test('stopped, broken off or with a gap: no result, and the sum says it', () => {
    const [one, two, three] = source('one', 'two', 'three');
    const model = modelOf([one, two, three]);
    runAll(model, [one, two, three].map(each => event('end', each)));
    assert.equal(model.counts().isIncomplete, false);
    const run = model.begin(KEY);
    run.order = 2;
    model.apply(run, event('end', one));
    model.apply(run, event('start', two));
    model.apply(run, { type: 'notice', code: 'incomplete', text: '', file: '', line: 0 });
    model.finish(run, { isComplete: true });
    assert.equal(run.isComplete, false);
    same([one, two, three].map(each => stateOf(model, each)), ['passed', 'none', 'none']);
    assert.equal(model.stateOf(model.rows()[0].node), 'none', 'the file is not green');
    same([model.counts().none, model.counts().isIncomplete], [2, true]);
    same(model.tally(run), { done: 3, total: 3, passed: 1, failed: 0, skipped: 0, none: 2 });
});

test('a test that starts again and never ends is not green', () => {
    const [one] = source('one');
    const model = modelOf([one]);
    runAll(model, [event('start', one), event('end', one), event('start', one)], null, { isComplete: false });
    assert.equal(stateOf(model, one), 'none');
});

test('a test with others in it', () => {
    const sub = (name, more) => ({ type: 'end', id: JSON.stringify(['api', 'TestSub', name]), name, path: ['TestSub'], file: '', line: 0, place: 'api', groups: 0, state: 'passed', ms: 1, cached: false, failure: null, ...more });
    const around = { id: JSON.stringify(['api', 'TestSub']), name: 'TestSub', path: [], file: 'api/api_test.go', line: 5, place: 'api' };
    const model = modelOf([around]);
    assert.equal(model.counts().total, 1);
    runAll(model, [event('start', around), sub('a'), sub('b', { state: 'failed', failure: failure() }), event('end', around, { state: 'failed' })]);
    same([model.counts().total, model.counts().failed, model.counts().passed], [2, 1, 1], 'it is not counted beside them');
    same(model.failed().map(node => node.name), ['b']);
    assert.equal(stateOf(model, around), 'failed');

    runAll(model, [event('start', around), sub('a'), sub('b'), event('end', around, { state: 'failed', failure: failure() })], null, { order: 2 });
    same(model.failed().map(node => node.name), ['TestSub'], 'it failed by itself');
    assert.equal(model.counts().failed, 1);

    // The process died in it, behind the two.
    runAll(model, [event('start', around), sub('a'), sub('b')], null, { order: 3, isComplete: false });
    assert.equal(stateOf(model, around), 'none');
    assert.equal(model.counts().none, 1);

    runAll(model, [event('start', around), event('end', around, { state: 'failed' })], null, { order: 4, isComplete: false });
    assert.equal(stateOf(model, around), 'failed', 'nobody else shows the failure');
    countAgain(model);
});

test('a group that fails by itself is no test', () => {
    const group = found('with a hook', { line: 1, group: true });
    const inside = found('needs it', { path: ['with a hook'], line: 2 });
    const model = modelOf([group, inside]);
    runAll(model, [event('end', group, { group: true, state: 'failed', failure: failure() })]);
    same([model.counts().failed, model.counts().errors, model.counts().none], [0, 1, 1]);
    assert.equal(stateOf(model, group), 'failed');
    assert.equal(model.test(KEY, group.id).result.failure.path, 'orbit/a.test.js');
    runAll(model, [event('end', inside)], null, { order: 2 });
    same([model.counts().errors, stateOf(model, group)], [0, 'passed'], 'the next run says nothing about it any more');
});

test('a build failure belongs to the last run', () => {
    const [one] = source('one');
    const model = modelOf([one]);
    const run = runAll(model, [{ type: 'notice', code: 'build_failed', text: 'missing', file: 'a.test.js', line: 4 }]);
    same(names(model.rows()), ['! build_failed', 'a.test.js', '  one']);
    assert.equal(run.notices[0].path, 'orbit/a.test.js');
    same([model.counts().errors, stateOf(model, one)], [1, 'none']);
    const next = model.begin(KEY);
    same([model.counts().errors, names(model.rows())], [0, ['a.test.js', '  one']]);
    model.cancel(next);
    assert.equal(model.counts().errors, 1, 'the next one was never started');
    assert.equal(stateOf(model, one), 'none');
});

test('an older run never takes the place of a newer one, in whatever order they are read', () => {
    const [one, two] = source('one', 'two');
    const model = modelOf([one, two]);
    const newer = model.begin(KEY, { tests: [one] }, { isQuiet: true, order: 20 });
    model.apply(newer, event('end', one));
    model.finish(newer, { isComplete: true });
    const older = model.begin(KEY, null, { isQuiet: true, order: 10 });
    same([stateOf(model, one), stateOf(model, two)], ['passed', 'unknown'], 'nothing waits while an old run is read');
    model.apply(older, event('end', one, { state: 'failed', failure: failure() }));
    model.apply(older, event('end', two));
    model.finish(older, { isComplete: true });
    same([stateOf(model, one), stateOf(model, two)], ['passed', 'passed']);
    assert.equal(model.root(KEY).run, newer);

    const click = model.begin(KEY);
    model.apply(older, event('start', one));
    assert.equal(stateOf(model, one), 'waiting');
    click.order = 30;
    model.finish(click, { isComplete: false });
    assert.equal(stateOf(model, one), 'none');
    countAgain(model);
});

test('the source changes: tests come, go and move, and keep their results', () => {
    const [one, two, three] = source('one', 'two', 'three');
    const model = modelOf([one, two, three]);
    runAll(model, [one, two, three].map(each => event('end', each)));
    const kept = model.test(KEY, three.id);
    model.discover(KEY, [found('new', { line: 1 }), { ...three, line: 2 }, { ...one, line: 9 }], ['a.test.js']);
    same(names(model.rows()), ['a.test.js', '  new', '  three', '  one']);
    assert.equal(model.test(KEY, three.id), kept);
    same([model.counts().passed, model.counts().unknown], [2, 1]);
    assert.equal(model.stateOf(model.rows()[0].node), 'unknown', 'one of them has never run');
    model.discover(KEY, [], ['a.test.js']);
    same([model.rows(), model.counts().total], [[], 0]);
    countAgain(model);
});

test('a test that the source does not show, and later does', () => {
    const go = { id: JSON.stringify(['api', 'TestA']), name: 'TestA', path: [], file: '', line: 0, place: 'api' };
    const sub = { ...go, id: JSON.stringify(['api', 'TestA', 'x']), name: 'x', path: ['TestA'], groups: 0 };
    const model = modelOf([]);
    runAll(model, [event('start', go), event('end', sub), event('end', go)]);
    same(names(model.rows()), ['api', '  TestA', '    x']);
    model.discover(KEY, [{ ...go, file: 'api/a_test.go', line: 7 }]);
    same(names(model.rows()), ['api/a_test.go', '  TestA', '    x']);
    assert.equal(model.counts().passed, 1);
    countAgain(model);
});

test('the names around an unknown test are made when they are missing', () => {
    const deep = found('deep', { path: ['outer', 'inner'] });
    const model = modelOf([]);
    runAll(model, [event('end', deep)]);
    same(model.rows().map(row => [row.kind, row.node.name]), [['file', 'a.test.js'], ['group', 'outer'], ['group', 'inner'], ['test', 'deep']]);
    runAll(model, [], null, { order: 2 });
    same(model.rows(), [], 'a whole run no longer has it');
});

test('two tests of the same name', () => {
    const tests = [found('same', { line: 1 }), found('same', { line: 2, n: 2 })];
    const model = modelOf(tests);
    runAll(model, [event('end', tests[0]), event('end', tests[1], { n: 2, state: 'failed', failure: failure() })]);
    same(tests.map(one => stateOf(model, one)), ['passed', 'failed']);
});

test('the second end counts', () => {
    const [one] = source('one');
    const model = modelOf([one]);
    runAll(model, [event('end', one, { state: 'failed', failure: failure({ message: '' }) }), event('end', one, { state: 'failed', failure: failure({ message: 'why' }) })]);
    same([model.counts().failed, model.test(KEY, one.id).result.failure.message], [1, 'why']);
    runAll(model, [event('end', one, { state: 'failed', failure: failure() }), event('end', one, { cached: true })], null, { order: 2 });
    same([model.counts().passed, model.counts().failed, model.failed().length], [1, 0, 0]);
});

test('the filter keeps the way to what it finds', () => {
    const tests = [...source('reads a note', 'writes'), found('notes', { file: 'b.test.js', line: 1, group: true }), found('adds', { file: 'b.test.js', path: ['notes'], line: 2 })];
    const model = modelOf(tests);
    same(names(model.rows({ filter: 'NOTE' })), ['a.test.js', '  reads a note', 'b.test.js', '  notes', '    adds']);
    same(names(model.rows({ filter: 'b.test adds' })), ['b.test.js', '  notes', '    adds'], 'words can fit at different places of the way');
    same(names(model.rows({ filter: 'adds', isOpen: node => node.kind !== 'file' })), ['b.test.js'], 'a closed file says that something is in it');
    same(model.rows({ filter: 'nothing' }), []);
    same(names(model.rows({ isOpen: node => node.name === 'b.test.js' })), ['a.test.js', 'b.test.js', '  notes']);
});

test('only the failed ones, and they stay while they run again', () => {
    const tests = source('one', 'two', 'three');
    const model = modelOf(tests);
    runAll(model, tests.map((one, at) => event('end', one, at === 1 ? { state: 'failed', failure: failure() } : {})));
    same(names(model.rows({ failed: true })), ['a.test.js', '  two']);
    const run = model.begin(KEY, { tests: model.failed().map(model.testOf) });
    same([names(model.rows({ failed: true })), model.counts().failed, model.counts().waiting], [['a.test.js', '  two'], 0, 1]);
    model.apply(run, event('end', tests[1]));
    same(model.rows({ failed: true }), []);
});

test('several projects, and a tool that names no tests', () => {
    const model = createTestModel();
    const whole = { key: '|script', dir: '', whole: true };
    model.owners([{ key: KEY, dir: 'orbit' }, whole]);
    model.discover(KEY, source('one'));
    same(model.rows().map(row => [row.kind, row.depth, row.open]), [['project', 0, true], ['file', 1, true], ['test', 2, null], ['project', 0, null]]);
    const run = model.begin('|script');
    assert.equal(model.stateOf(model.root('|script')), 'running');
    model.apply(run, { type: 'notice', code: 'run_error', text: '' });
    model.finish(run, { isComplete: true, hasPassed: false });
    same([model.stateOf(model.root('|script')), model.counts().errors, model.counts().failed], ['failed', 1, 0], 'its code is its result and no trouble besides');
    same(model.rows({ failed: true }).map(row => row.key), ['|script']);
    model.owners([whole]);
    same([model.rows().length, model.counts().total, model.test(KEY, source('one')[0].id)], [1, 0, null]);
    countAgain(model);
});

test('the output of a test: its beginning and its end', () => {
    const [one] = source('one');
    const model = modelOf([one]);
    const run = model.begin(KEY);
    model.apply(run, event('start', one));
    for (let at = 0; at < 300; at += 1) model.apply(run, { type: 'output', id: one.id, text: String(at).padStart(4) + 'x'.repeat(1020) });
    const { text, isCut } = model.outputOf(model.test(KEY, one.id));
    assert.ok(isCut && text.length < 130 * 1024 && text.startsWith('   0x') && text.includes('\n…\n') && text.includes(' 299x'));
    const next = model.begin(KEY);
    model.apply(next, event('start', one));
    assert.equal(model.outputOf(model.test(KEY, one.id)).text, '');
});

test('5,000 tests with 500 failures are read and shown quickly', () => {
    const tests = Array.from({ length: 5000 }, (_, at) => found('test ' + at, { file: `f${Math.floor(at / 50)}.test.js`, line: at % 50 + 1 }));
    const model = modelOf(tests);
    const begun = performance.now();
    const run = model.begin(KEY);
    tests.forEach((one, at) => {
        model.apply(run, event('start', one));
        model.apply(run, event('end', one, at % 10 ? {} : { state: 'failed', failure: failure() }));
        if (at % 100 === 0) {
            model.rows();
            model.failed();
        }
    });
    model.finish(run, { isComplete: true });
    same([model.counts().passed, model.counts().failed, model.rows().length], [4500, 500, 5100]);
    // 100 pictures of the tree are drawn meanwhile. A generous limit: here it takes about 200 ms.
    assert.ok(performance.now() - begun < 5000);
    countAgain(model);
});

test('a run that was cut off by its server', () => {
    const { format, context } = index['go-killed'];
    const read = readRun(format, { ...context }, [''], { state: 'lost', exit_code: null });
    const [one] = source('one');
    const model = modelOf([one]);
    const run = runAll(model, read.events, null, { isComplete: true });
    same([run.isComplete, stateOf(model, one)], [false, 'none']);
});
