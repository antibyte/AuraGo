// What the parser makes of cargo test. Recorded on Windows: the image of Code Studio has no Rust.
// Run: node --test ui/js/desktop/apps/code-studio/test-parse-rust.test.cjs
const assert = require('node:assert/strict');
const test = require('node:test');
const { E, textOf, readRun, readSample, count, named } = require('./test-samples.fixture.cjs');

const all = readSample('rust-all');
const failure = name => named(all, name).failure;

test('as many as the programs count themselves', () => {
    const sum = { passed: 0, failed: 0, skipped: 0 };
    for (const [, passed, failed, ignored] of textOf('rust-all').matchAll(/^test result: \S+ (\d+) passed; (\d+) failed; (\d+) ignored;/gm)) {
        sum.passed += Number(passed);
        sum.failed += Number(failed);
        sum.skipped += Number(ignored);
    }
    assert.deepEqual(count(all.tests), sum);
    assert.ok(all.tests.every(({ ms }) => ms === null), 'stable Rust does not say how long a test took');
    assert.deepEqual([all.open, all.notices], [[], []]);
});

test('modules, programs, tests of their own and tests in comments have their places', () => {
    const places = all.tests.map(({ place, path, name }) => [place, ...path, name].join(' > '));
    for (const one of ['src/lib.rs > tests > deep > grüße', 'src/lib.rs > find > stands_alone', 'src/main.rs > of_the_program', 'src/bin/tool.rs > of_the_tool', 'tests/adding.rs > adds', 'src/lib.rs > add (line 9)']) assert.ok(places.includes(one), one);
    assert.equal(named(all, 'needs_network').reason, 'no network');
});

test('left and right, with the line of the panic', () => {
    const sides = name => { const { file, line, expected, actual, labels, from } = failure(name); return [E.workspaceFile(file, { dir: '' }), line, expected, actual, labels, from]; };
    assert.deepEqual(sides('compares_long_texts'), ['src/lib.rs', 42, 'a\nB\nc', 'a\nb\nc', ['left', 'right'], 'text']);
    assert.deepEqual([failure('adds_with_a_reason').message, ...sides('adds_with_a_reason').slice(1, 4)], ['adding 1 and 2', 37, '4', '3']);
    assert.deepEqual(sides('of_the_tool').slice(0, 4), ['src/bin/tool.rs', 4, '2', '1']);
    assert.ok(!('expected' in failure('differs')), 'two equal values are nothing to compare');
    assert.match(failure('panics_with_another_text').message, /panic message: "something else"/);
    assert.equal(failure('should_panic_but_does_not').message, 'test did not panic as expected');
    assert.equal(failure('gives_an_error').message, 'Error: "no satellite"');
});

test('a failure is known at once, its reason comes with the end of the program', () => {
    const ends = all.events.filter(({ type, name }) => type === 'end' && name === 'compares_long_texts');
    assert.deepEqual(ends.map(({ state, failure: found }) => [state, found.message]), [['failed', ''], ['failed', 'assertion `left == right` failed']]);
    // What a test prints comes only with its failure, and is no result.
    assert.equal(named(all, 'prints_what_looks_like_a_result').state, 'passed');
});

test('a program that does not compile, one that dies and one of a workspace', () => {
    const broken = readSample('rust-broken');
    assert.deepEqual([broken.tests.length, broken.notices.map(({ code, file, line }) => [code, file, line])], [0, [['build_failed', 'src/lib.rs', 2]]]);
    assert.match(broken.notices[0].text, /mismatched types/);
    const died = readSample('rust-died');
    assert.deepEqual([died.tests.map(({ name }) => name), died.open, died.notices.map(({ code }) => code)], [['a_before'], ['["src/lib.rs","b_ends"]'], ['incomplete']]);
    const member = readSample('rust-member');
    assert.deepEqual(member.tests.map(({ place, name, state }) => [place, name, state]).sort(), [['src/lib.rs', 'adds', 'passed'], ['src/lib.rs', 'wrong', 'failed']]);
    assert.equal(E.workspaceFile(named(member, 'wrong').failure.file, { dir: 'util' }), 'util/src/lib.rs', 'cargo names files from the folder of the workspace');
});

test('output that is not held back: the list at the end says which tests failed', () => {
    // One test prints "test c_is_quiet ... FAILED", others half a line before or behind an answer.
    for (const name of ['rust-printing', 'rust-mixed']) {
        const { tests, open, notices } = readSample(name);
        assert.deepEqual(tests.map(({ name: one, state }) => `${one} ${state}`).sort(), ['a_prints_a_line passed', 'b_prints_half_a_line passed', 'c_is_quiet passed', 'd_fails failed', 'e_after passed'], name);
        assert.deepEqual([open, notices], [[], []], name);
        const { message, file, line, expected, actual } = named({ tests }, 'd_fails').failure;
        assert.deepEqual([message, file, line, expected, actual], ['assertion `left == right` failed', 'src/lib.rs', 17, '2', '1'], name);
    }
    // Without the end of the list nothing is made up.
    const cut = readSample('rust-printing', { change: text => text.slice(0, text.indexOf('failures:')) });
    assert.deepEqual([cut.tests.map(({ name }) => name), cut.notices.map(({ code }) => code)], [['c_is_quiet'], ['incomplete']]);
});

test('a test in a comment above a whole file has no name but its line', () => {
    const text = '   Doc-tests orbit\n\nrunning 1 test\ntest src/lib.rs - (line 3) ... ok\n\ntest result: ok. 1 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.00s\n';
    assert.deepEqual(readRun('rust-text', {}, [text], { state: 'exited', exit_code: 0 }).tests.map(({ id, line }) => [id, line]), [['["src/lib.rs","(line 3)"]', 3]]);
});

test('the forms of a panic', () => {
    const run = said => named(readRun('rust-text', {}, [`     Running unittests src/lib.rs (target/debug/deps/a-1)\n\nrunning 1 test\ntest a ... FAILED\n\nfailures:\n\n---- a stdout ----\n${said}\n\nfailures:\n    a\n\ntest result: FAILED. 0 passed; 1 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.00s\n`], { state: 'exited', exit_code: 101 }), 'a').failure;
    const short = said => { const { message, file, line, actual, expected } = run(said); return [message, file, line, actual, expected]; };
    const note = '\nnote: run with `RUST_BACKTRACE=1` environment variable to display a backtrace';
    assert.deepEqual(short(`printed before\n\nthread 'a' panicked at src/a.rs:7:5:\nno: 'x', y${note}`), ["no: 'x', y", 'src/a.rs', 7, undefined, undefined]);
    assert.deepEqual(short(`thread 'a' (123) panicked at src/a.rs:7:5:\nfirst\n\nsecond\nstack backtrace:\n   0: x`), ['first\n\nsecond', 'src/a.rs', 7, undefined, undefined], 'a message can have an empty line');
    assert.deepEqual(short(`thread 'a' panicked at 'it's gone', src/a.rs:7:5${note}`), ["it's gone", 'src/a.rs', 7, undefined, undefined], 'before Rust 1.73');
    assert.deepEqual(short("thread 'a' panicked at 'assertion failed: `(left == right)`\n  left: `1`,\n right: `2`', src/a.rs:7:5" + note), ['assertion failed: `(left == right)`', 'src/a.rs', 7, '`1`', '`2`']);
    assert.deepEqual(short("thread 'a' panicked at src/a.rs:7:5:\nassertion `left == right` failed: a reason\nof two lines\n  left: \"a\\nb\"\n right: \"a\\nc\"" + note), ['a reason\nof two lines', 'src/a.rs', 7, 'a\nb', 'a\nc']);
    assert.deepEqual(short("thread 'a' panicked at src/a.rs:7:5:" + note), ['', 'src/a.rs', 7, undefined, undefined]);
    assert.deepEqual(short("thread 'a' panicked at nowhere"), ["thread 'a' panicked at nowhere", '', 0, undefined, undefined]);
});
