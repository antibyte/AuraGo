'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { pureModel } = require('./commands.fixture.cjs');

const MODEL = pureModel('run-crash-model.js');
const crashesIn = output => JSON.parse(JSON.stringify(MODEL.crashesIn(output))); // plain objects of this realm

test('a Python crash names its message, and the call that failed comes first', () => {
    const { crashes, rest } = crashesIn(['starting', 'Traceback (most recent call last):', '  File "/workspace/api/main.py", line 12, in <module>', '    run()', '  File "/workspace/api/jobs.py", line 4, in run',
        '    return 1 / 0', '           ~~^~~', 'ZeroDivisionError: division by zero', 'after'].join('\n'));
    assert.deepEqual(crashes, [{ message: 'ZeroDivisionError: division by zero', places: [{ path: '/workspace/api/jobs.py', line: 4, column: 1 }, { path: '/workspace/api/main.py', line: 12, column: 1 }] }]);
    assert.equal(rest, 'starting\nafter');
});

test('a Python file that cannot be read has no list of calls', () => {
    const { crashes } = crashesIn('  File "/workspace/a.py", line 3\n    x = = 1\n        ^\nSyntaxError: invalid syntax');
    assert.deepEqual(crashes, [{ message: 'SyntaxError: invalid syntax', places: [{ path: '/workspace/a.py', line: 3, column: 1 }] }]);
});

test('a Go panic names the places of the goroutine that failed, not those of the others', () => {
    const { crashes, rest } = crashesIn(['listening', 'panic: runtime error: index out of range [3] with length 2', '', 'goroutine 1 [running]:', 'main.pick(...)', '\t/workspace/api/pick.go:9', 'main.main()', '\t/workspace/api/main.go:21 +0x1d', '',
        'goroutine 7 [chan receive]:', 'main.wait()', '\t/workspace/api/wait.go:5 +0x44', 'created by main.main in goroutine 1', '\t/workspace/api/main.go:18 +0x90', 'exit status 2'].join('\n'));
    assert.deepEqual(crashes, [{ message: 'panic: runtime error: index out of range [3] with length 2', places: [{ path: '/workspace/api/pick.go', line: 9, column: 1 }, { path: '/workspace/api/main.go', line: 21, column: 1 }] }]);
    assert.equal(rest, 'listening\nexit status 2');
});

test('a JavaScript error names its calls, also those of a module', () => {
    const { crashes, rest } = crashesIn(['/workspace/web/server.js:3', "    throw new TypeError('no port');", '    ^', '', 'TypeError: no port', '    at start (/workspace/web/server.js:3:11)', '    at file:///workspace/web/index.mjs:7:1',
        '    at async Promise.all (index 0)', '    at node:internal/main/run_main_module:28:49', '', 'Node.js v22.1.0'].join('\n'));
    assert.equal(crashes.length, 1);
    assert.equal(crashes[0].message, 'TypeError: no port');
    assert.deepEqual(crashes[0].places.slice(0, 2), [{ path: '/workspace/web/server.js', line: 3, column: 11 }, { path: '/workspace/web/index.mjs', line: 7, column: 1 }]);
    assert.ok(rest.endsWith('Node.js v22.1.0'));
});

test('a JavaScript file that cannot be read is named above the message', () => {
    const { crashes } = crashesIn(['/workspace/web/server.js:9', 'const = 1;', '      ^', '', "SyntaxError: Unexpected token '='", '    at wrapSafe (node:internal/modules/cjs/loader:1662:18)'].join('\n'));
    assert.deepEqual(crashes[0].places.at(-1), { path: '/workspace/web/server.js', line: 9, column: 1 });
});

test('a Rust panic is read in its old and its new form', () => {
    assert.deepEqual(crashesIn("thread 'main' panicked at src/main.rs:4:5:\nboom\nnote: run with `RUST_BACKTRACE=1`").crashes, [{ message: 'boom', places: [{ path: 'src/main.rs', line: 4, column: 5 }] }]);
    assert.deepEqual(crashesIn("thread 'main' panicked at 'boom', src/main.rs:4:5").crashes, [{ message: 'boom', places: [{ path: 'src/main.rs', line: 4, column: 5 }] }]);
});

test('the message of a Rust panic may have quotes, and its thread a number', () => {
    const one = line => crashesIn(line).crashes;
    assert.deepEqual(one("thread 'worker 2' (4711) panicked at src/a b.rs:4:5:\nboom"), [{ message: 'boom', places: [{ path: 'src/a b.rs', line: 4, column: 5 }] }]);
    assert.deepEqual(one("thread '<unnamed>' panicked at 'expected 'a', got 'b', here', src/main.rs:12:34"), [{ message: "expected 'a', got 'b', here", places: [{ path: 'src/main.rs', line: 12, column: 34 }] }]);
    assert.deepEqual(one("thread 'main' panicked at 'it panicked at 'x', y:1:2', src/main.rs:4:5"), [{ message: "it panicked at 'x', y:1:2", places: [{ path: 'src/main.rs', line: 4, column: 5 }] }]);
    assert.deepEqual(one("thread 'main' panicked at '', src/main.rs:4:5"), [{ message: 'panic', places: [{ path: 'src/main.rs', line: 4, column: 5 }] }]);
    for (const line of ["thread 'main' panicked at src/main.rs", "thread 'main' panicked at :4:5", "thread 'main panicked at src/main.rs:4:5", "thread 'main' (x) panicked at src/main.rs:4:5"]) assert.deepEqual(crashesIn(line), { crashes: [], rest: line, last: '' });
});

test('what only looks like a crash stays in the text for the compilers', () => {
    const text = 'Error: something\nno calls here\npanic: said a user\nmain.go:3:4: undefined: x\n  File "a.py", line 1\nTraceback (most recent call last):\n';
    assert.deepEqual(crashesIn(text), { crashes: [], rest: text, last: '' });
    assert.deepEqual(crashesIn(''), { crashes: [], rest: '', last: '' });
});

test('a line of megabytes is cut, and takes no longer than its length', () => {
    const size = 2 << 20;
    const hostile = [
        "thread '" + "' panicked at '".repeat(size / 15) + 'x',
        "thread 'a' panicked at '" + "', ".repeat(size / 3) + 'x',
        "thread '" + "' panicked at '', a:1:1".repeat(size / 23) + 'x'
    ];
    for (const line of hostile) {
        const started = performance.now();
        const { crashes, rest } = crashesIn(`before\n${line}\nafter`);
        assert.ok(performance.now() - started < 2000, `${line.slice(0, 40)}: ${performance.now() - started}`);
        assert.deepEqual(crashes, []);
        assert.ok(rest.startsWith('before\nthread ') && rest.endsWith('…\nafter') && rest.length < 5000);
    }
    // Cut in the middle of a place it names none.
    assert.deepEqual(crashesIn("thread 'a' panicked at " + 'x'.repeat(3973) + ':1:12345').crashes, []);
});

test('a line just short enough to be read whole takes no time either', () => {
    const line = make => make.repeat(Math.floor(3980 / make.length)) + 'x';
    const started = performance.now();
    for (let i = 0; i < 300; i += 1) for (const make of ["' panicked at '", "', ", "' panicked at '', a:1:1"]) crashesIn("thread '" + line(make));
    assert.ok(performance.now() - started < 2000, String(performance.now() - started));
});

test('ten thousand lines are read at once', () => {
    const text = Array.from({ length: 10000 }, (_, index) => `    at call${index} of nothing: ${'x'.repeat(100)}`).join('\n');
    const started = performance.now();
    crashesIn(text);
    crashesIn('Error: x\n'.repeat(10000));
    crashesIn('panic: x\n'.repeat(10000));
    crashesIn('  File "a.py", line 1\n'.repeat(10000));
    assert.ok(performance.now() - started < 1500, String(performance.now() - started));
});

test('the message a program ended with is that of its last crash, not of one it has caught', () => {
    const missing = ['Error [ERR_MODULE_NOT_FOUND]: Cannot find package \'left-pad\' imported from /workspace/web/index.js', '    at packageResolve (node:internal/modules/esm/resolve:772:81)',
        '    at ModuleJob._link (node:internal/modules/esm/module_job:182:49) {', "  code: 'ERR_MODULE_NOT_FOUND'", '}', '', 'Node.js v22.23.5', ''].join('\n');
    assert.equal(crashesIn(missing).last, "Error [ERR_MODULE_NOT_FOUND]: Cannot find package 'left-pad' imported from /workspace/web/index.js");
    const python = 'Traceback (most recent call last):\n  File "/workspace/a.py", line 3, in <module>\nValueError: too late\n';
    assert.equal(crashesIn('begins\n' + python).last, 'ValueError: too late');
    assert.equal(crashesIn(python + 'goes on\n').last, '');
    assert.equal(crashesIn('all is well\n').last, '');
});
