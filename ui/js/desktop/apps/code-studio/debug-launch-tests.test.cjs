// What a single test is started with in the debugger: from a project and a test of the list to the launch, word for word. The
// names of the tests are as hostile as they can be. The real tools were asked with these patterns in test-runners.test.cjs.
// Run: node --test ui/js/desktop/apps/code-studio/debug-launch-tests.test.cjs
const assert = require('node:assert/strict');
const test = require('node:test');
const { spawnSync } = require('node:child_process');
const { pureModel } = require('./commands.fixture.cjs');
const { R } = require('./test-samples.fixture.cjs');

const PARTS = ['debug-launch-words.js', 'debug-shell-line.js', 'command-needs.js', 'run-codes.js', 'hidden-signs.js', 'fingerprint.js', 'run-model.js', 'debug-launch-go.js', 'debug-launch-python.js', 'debug-launch-node.js', 'debug-launch.js'];
const TESTS = pureModel('debug-launch-tests.js', ...PARTS);
const plain = value => JSON.parse(JSON.stringify(value));

// project: what project-model.js knows of it. scope as for testCommand().
function launch(project, files, scope, { id = '', settings } = {}) {
    const all = { dir: 'p', module: '', environment: '', scripts: [], dependencies: [], python: null, ...project };
    const runners = R.testRunnersOf(all, { files });
    const runner = id ? runners.find(one => one.id === id) : runners[0];
    const found = R.testParts(runner, all, scope);
    return plain(TESTS.launchOfTests(found, { label: 'x', dir: '/workspace/p', folder: '/workspace/p', project: all, environment: all.environment, settings }));
}
const one = (file, name, path = [], more = {}) => ({ tests: [{ file, name, path, place: file, ...more }] });

const GO_ALL = { request: 'launch', name: 'x', mode: 'test', outputMode: 'remote', hideSystemGoroutines: true };
const PY_ALL = { request: 'launch', name: 'x', cwd: '/workspace/p', python: ['python3'], console: 'internalConsole', redirectOutput: true, subProcess: false };
const NODE_ALL = {
    request: 'launch', name: 'x', cwd: '/workspace/p', args: [], console: 'internalConsole', outputCapture: 'std', sourceMaps: true, skipFiles: ['<node_internals>/**', '**/node_modules/**'],
    resolveSourceMapLocations: ['/workspace/**', '!**/node_modules/**'], __workspaceFolder: '/workspace/p'
};
const SPEC = '--test-reporter=spec';
const node = script => ({ kinds: ['node'], scripts: script ? [{ name: 'test', command: script }] : [] });

test('Go: a package, a test, a subtest', () => {
    const go = { kinds: ['go'], module: 'example.com/p' };
    const files = ['store/store_test.go', 'main_test.go'];
    const inStore = { ...GO_ALL, program: '/workspace/p/store', cwd: '/workspace/p/store' };
    assert.deepEqual(launch(go, files, { files: ['store/store_test.go'] }).launch, { ...inStore, args: ['-test.v'] });
    assert.deepEqual(launch(go, files, one('store/store_test.go', 'TestPut', [], { place: 'store' })).launch, { ...inStore, args: ['-test.v', '-test.run', '^TestPut$'] });
    assert.deepEqual(launch(go, files, one('store/store_test.go', 'empty_(a|b)/größe', ['TestOpen'], { place: 'store' })).launch.args, ['-test.v', '-test.run', '^TestOpen$/^empty_\\(a\\|b\\)$/^größe$']);
    assert.deepEqual(launch(go, files, one('main_test.go', 'TestMain2', [], { place: '' })).launch, { ...GO_ALL, program: '/workspace/p', cwd: '/workspace/p', args: ['-test.v', '-test.run', '^TestMain2$'] });
    const both = launch(go, files, { files });
    assert.deepEqual([both.reason.key, both.packages], ['codeStudio.debugWhichPackage', ['/workspace/p/store', '/workspace/p']]);
    assert.equal(launch(go, files, null).packages, null);
});

test('pytest: a file, a test, a class, one case', () => {
    const py = { kinds: ['python'], dependencies: ['pytest'] };
    const files = ['tests/test_main.py'];
    const args = (scope, settings) => launch(py, files, scope, { settings }).launch.args;
    assert.deepEqual(launch(py, files, one(files[0], 'test_far')).launch, { ...PY_ALL, module: 'pytest', args: ['tests/test_main.py::test_far'] });
    assert.deepEqual(args({ files }), ['tests/test_main.py']);
    assert.deepEqual(args(one(files[0], '[535-True x]', ['TestA', 'test_far'])), ['tests/test_main.py::TestA::test_far[535-True x]']);
    assert.deepEqual(args(one(files[0], 'test_größe')), ['tests/test_main.py::test_größe']);
    assert.deepEqual(args(one(files[0], 'test_a'), { coverage: true, workers: false }), ['tests/test_main.py::test_a', '--no-cov']);
    assert.deepEqual(args(one(files[0], 'test_a'), { coverage: false, workers: true }), ['tests/test_main.py::test_a', '-n0']);
    assert.deepEqual(launch({ ...py, environment: '.venv' }, files, one(files[0], 'test_a')).launch.python, ['/workspace/p/.venv/bin/python']);
});

test('a file whose name looks like an option, or like a list of arguments', () => {
    const args = (project, file) => launch(project, [file], one(file, 'test_a')).launch;
    const py = { kinds: ['python'], dependencies: ['pytest'] };
    assert.deepEqual(args(py, '@more/test_a.py').args, ['./@more/test_a.py::test_a'], 'pytest reads its arguments from a file after @');
    assert.deepEqual(args(py, '-k/test_a.py').args, ['./-k/test_a.py::test_a']);
    const js = { kinds: ['node'], scripts: [{ name: 'test', command: 'vitest' }], dependencies: ['vitest'] };
    assert.equal(args(js, '@more/a.test.ts').runtimeArgs.at(-1), './@more/a.test.ts');
    assert.equal(args(js, '-t/a.test.ts').runtimeArgs.at(-1), './-t/a.test.ts');
});

test('unittest: a file, a class, a test', () => {
    const py = { kinds: ['python'] };
    const files = ['tests/test_main.py', 'v1.2/test_b.py'];
    assert.deepEqual(launch(py, files, one(files[0], 'test_a', ['ReadTest'])).launch, { ...PY_ALL, module: 'unittest', args: ['tests.test_main.ReadTest.test_a'] });
    assert.deepEqual(launch(py, files, { files: [files[0]] }).launch.args, ['tests.test_main']);
    assert.deepEqual(launch(py, files, one(files[1], 'test_a', ['ReadTest'])).reason, { key: 'codeStudio.debugTestName', text: 'unittest cannot start a single test from “{{file}}”, because its path has a dot.', vars: { file: 'v1.2/test_b.py' } });
});

test('all tests of a Node project, as its script names them', () => {
    const all = script => launch(node(script), ['test/a.test.js'], null).launch;
    assert.deepEqual(all('node --test test/a.test.js "b c.js"'), { ...NODE_ALL, runtimeExecutable: 'node', runtimeArgs: ['--test', SPEC, 'test/a.test.js', 'b c.js'] });
    assert.deepEqual(all('node --test test/*.js').runtimeArgs, ['-c', `node --test ${SPEC} test/*.js`], 'the shell knows which files that are');
    assert.deepEqual(all('vitest').runtimeArgs, ['run', '--no-file-parallelism', '--testTimeout=0', '--hookTimeout=0']);
    assert.deepEqual(all('jest src').runtimeArgs, ['--runInBand', '--testTimeout=3600000', 'src']);
});

test('node --test: by its name, also in TypeScript', () => {
    const files = ['test/a.test.js', 'test/b.test.ts'];
    assert.deepEqual(launch(node('node --test'), files, one(files[0], 'adds')).launch, { ...NODE_ALL, program: '/workspace/p/test/a.test.js', runtimeArgs: ['--test', SPEC, '--test-name-pattern=^(?:adds)$'] });
    assert.deepEqual(launch(node('tsx --test'), files, one(files[1], 'a (b) / c')).launch, { ...NODE_ALL, program: '/workspace/p/test/b.test.ts', runtimeExecutable: 'tsx', runtimeArgs: ['--test', SPEC, '--test-name-pattern=^(?:a \\(b\\) \\/ c)$'] });
    assert.deepEqual(launch(node('NODE_ENV=test node --import tsx --test --test-timeout=50 --test-concurrency 1'), files, one(files[1], 'x', ['y'])).launch, {
        ...NODE_ALL, program: '/workspace/p/test/b.test.ts', runtimeArgs: ['--import', 'tsx', '--test', SPEC, '--test-concurrency', '1', '--test-name-pattern=^(?:y x)$'], env: { NODE_ENV: 'test' }
    });
    assert.deepEqual(launch(node('node --test'), files, { files: [files[0]] }).launch.runtimeArgs, ['--test', SPEC]);
    assert.deepEqual(launch(node('node --test --test-reporter dot'), files, { files: [files[0]] }).launch.runtimeArgs, ['--test', '--test-reporter', 'dot'], 'the project has its own');
});

test('vitest and jest: no time limit, one process, the options of the project', () => {
    const files = ['src/a.test.ts'];
    const VITEST = ['run', '--no-file-parallelism', '--testTimeout=0', '--hookTimeout=0'];
    const JEST = ['--runInBand', '--testTimeout=3600000'];
    const nested = one(files[0], 'returns the satellite', ['find']);
    assert.deepEqual(launch(node('vitest'), files, nested).launch, { ...NODE_ALL, runtimeExecutable: 'vitest', runtimeArgs: [...VITEST, '-t', '^(?:find(?: > | )returns the satellite)$', 'src/a.test.ts'] });
    assert.deepEqual(launch(node('npx vitest run --config "my config.ts" --coverage --testTimeout 5 --watch'), files, nested).launch.runtimeArgs, [...VITEST, '--config', 'my config.ts', '-t', '^(?:find(?: > | )returns the satellite)$', 'src/a.test.ts']);
    assert.deepEqual(launch(node('jest'), files, nested).launch, { ...NODE_ALL, runtimeExecutable: 'jest', runtimeArgs: [...JEST, '-t', '^(?:find returns the satellite)$', '--runTestsByPath', 'src/a.test.ts'] });
    assert.deepEqual(launch(node('cross-env NODE_OPTIONS=--no-warnings A="b c" node --experimental-vm-modules node_modules/jest/bin/jest.js -w 4 --verbose'), files, nested).launch, {
        ...NODE_ALL, runtimeExecutable: 'node', runtimeArgs: ['--experimental-vm-modules', 'node_modules/jest/bin/jest.js', ...JEST, '--verbose', '-t', '^(?:find returns the satellite)$', '--runTestsByPath', 'src/a.test.ts'],
        env: { NODE_OPTIONS: '--no-warnings', A: 'b c' }
    });
    assert.deepEqual(launch(node('c8 vitest'), files, nested).launch.runtimeExecutable, 'vitest', 'counting lines is left out');
    assert.equal(launch(node('jest'), [...files, 'src/b.test.ts'], { files: [...files, 'src/b.test.ts'] }).launch.runtimeArgs.at(-1), 'src/b.test.ts', 'one start for both');
});

test('what has to run before the tests stays with the shell, and so do variables only it knows', t => {
    const files = ['lib/a.test.js'];
    const line = (script, more) => {
        const found = launch({ ...node(script), ...more }, files, one(files[0], "it's $HOME")).launch;
        assert.equal(found.runtimeExecutable, '/bin/sh');
        return found.runtimeArgs[1];
    };
    const begins = (text, wanted) => assert.equal(text.slice(0, wanted.length), wanted);
    begins(line('tsc -p . && node --test "lib/*.js"'), 'tsc -p . && node --test ');
    begins(line('jest --config "$CFG"'), 'jest --runInBand --testTimeout=3600000 --config "$CFG" -t ');
    begins(line('dotenv -e .env.test -- vitest'), 'dotenv -e .env.test -- vitest run ');
    begins(line('', { scripts: [{ name: 'test', command: 'node --test lib/*.js' }, { name: 'pretest', command: 'tsc' }] }), "npm run 'pretest' && node --test ");
    // The words that a real shell hands to Node.
    const sh = spawnSync('sh', ['-c', line('true && node --test lib/*.js').replace(/^.*?node --test /, "printf '%s\\n' ")], { encoding: 'utf8' });
    if (sh.error) return t.diagnostic('NOT CHECKED: there is no sh on this computer');
    assert.deepEqual(sh.stdout.trim().split('\n'), [SPEC, "--test-name-pattern=^(?:it's \\$HOME)$", 'lib/a.test.js']);
    return undefined;
});

test('tools without single tests are started by their command, and no language gets a debugger it has not', () => {
    const django = launch({ kinds: ['python'], dependencies: ['django'], environment: '.venv' }, ['manage.py', 'shop/tests.py'], null);
    assert.deepEqual(django.launch, { ...PY_ALL, program: '/workspace/p/manage.py', python: ['/workspace/p/.venv/bin/python'], args: ['test'] });
    assert.deepEqual(launch(node('mocha a.js'), ['a.js'], null).launch.runtimeArgs, ['run', 'test']);
    assert.equal(launch({ kinds: ['rust'], cargo: { name: 'a', programs: [] } }, ['src/lib.rs'], { files: ['src/lib.rs'] }).reason.key, 'codeStudio.debugNoLanguage');
    assert.equal(launch({ kinds: ['wasbas'] }, [], null).reason.key, 'codeStudio.debugNoWasBas');
});

test('the beginning of a test', () => {
    const at = (id, item) => plain(TESTS.testsStopAt(id, { file: 'a.x', line: 7, ...item }, '/workspace/p'));
    assert.deepEqual(at('go', { name: 'TestA' }), { path: '/workspace/p/a.x', line: 7 });
    assert.deepEqual(at('pytest', { name: 'test_größe' }), { name: 'test_größe' });
    assert.deepEqual(at('pytest', { name: '[1-2]', path: ['TestA', 'test_a'] }), { name: 'test_a' });
    assert.deepEqual(at('pytest', { name: 'TestA', group: true }), { path: '/workspace/p/a.x', line: 7 });
    ['node', 'vitest', 'jest'].forEach(id => assert.deepEqual(at(id, { name: 'a' }), { path: '/workspace/p/a.x', line: 8 }));
});
