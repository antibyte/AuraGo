// The programs for the test tools, run by the real Node and the real Python of this computer. A tool that is not here is
// skipped, and the recordings of test-parse-lines.test.cjs stand in for it.
// Run: node --test ui/js/desktop/apps/code-studio/test-helpers.test.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { spawnSync } = require('node:child_process');
const { H, count, named, readRun } = require('./test-samples.fixture.cjs');

const KEY = 'k3y';
const python = ['python3', 'python'].find(name => {
    const { status, stdout } = spawnSync(name, ['-c', 'import sys; print(sys.version_info >= (3, 8))'], { encoding: 'utf8' });
    return status === 0 && stdout.trim() === 'True';
});
const hasPytest = !!python && spawnSync(python, ['-c', 'import pytest']).status === 0;

function filesIn(dir) {
    return fs.readdirSync(dir, { recursive: true, withFileTypes: true }).filter(entry => entry.isFile()).map(entry => path.relative(dir, path.join(entry.parentPath || entry.path, entry.name)).replaceAll('\\', '/')).sort();
}

// A project in a folder of its own, with another folder for what the tools put away for a while.
function projectOf(t, files) {
    const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'csd-r2-')));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 }));
    const [cwd, temporary] = [path.join(dir, 'orbit'), path.join(dir, 'tmp')];
    [cwd, temporary].forEach(one => fs.mkdirSync(one));
    for (const [name, text] of Object.entries(files)) {
        fs.mkdirSync(path.dirname(path.join(cwd, name)), { recursive: true });
        fs.writeFileSync(path.join(cwd, name), text);
    }
    const before = filesIn(cwd);
    return {
        cwd, temporary,
        run(program, args, helper, more = {}) {
            const env = { ...process.env, TMPDIR: temporary, TEMP: temporary, TMP: temporary, PYTHONDONTWRITEBYTECODE: '1', CS_TEST_HELPER: H.testHelper(helper, KEY), ...more };
            delete env.NODE_TEST_CONTEXT;
            const { stdout, stderr, status } = spawnSync(program, args, { cwd, env, encoding: 'utf8', maxBuffer: 1 << 26 });
            return { status, stderr, ...readRun('lines', { key: KEY }, [stdout], { state: 'exited', exit_code: status }) };
        },
        nothingLeft() {
            assert.deepEqual(filesIn(cwd), before, 'a file in the project');
            assert.deepEqual(filesIn(temporary), [], 'a file in the folder for temporary files');
        }
    };
}
const sums = ({ events }) => events.filter(({ type }) => type === 'sum').map(({ failed }) => failed);
const nodeTest = more => ['--test', '--test-reporter=' + H.testHelper('node', KEY), '--test-reporter-destination=stdout', ...more];

test('each program fits into the environment, and the key is the only thing that changes', () => {
    for (const name of ['node', 'js', 'pytest', 'unittest']) {
        const long = H.testHelper(name, 'a'.repeat(24));
        assert.ok(Buffer.byteLength(long) < 32 * 1024 - 64, `${name} has ${Buffer.byteLength(long)} bytes`);
        assert.ok(!long.includes('@KEY@') && long.includes('a'.repeat(24)), name);
        // Nothing gets into the source with the key.
        assert.equal(H.testHelper(name, 'k\'1"\n;$(x)'), H.testHelper(name, 'k1x'), name);
        assert.ok(![...long].some(sign => sign === '\0'), name);
    }
    // These would end the address or be lost in it.
    const [head, ...rest] = H.testHelper('node', KEY).split(',');
    assert.deepEqual([head, /[#?\t\r\n]/.test(rest.join(','))], ['data:text/javascript;charset=utf-8', false]);
});

test('node --test: results, output and the exit code of Node', t => {
    const project = projectOf(t, {
        'test/a.test.js': "const test = require('node:test');\nconst assert = require('node:assert/strict');\ntest('adds', () => assert.equal(1 + 1, 2));\n"
            + "test('fails', () => {\n    console.log('printed by the test');\n    assert.equal(1, 2);\n});\n",
        'test/b.test.mjs': "import test from 'node:test';\ntest.describe('group', () => { test('inside', () => {}); });\n"
    });
    const all = project.run(process.execPath, nodeTest([]), 'node');
    assert.deepEqual([all.status, count(all.tests), all.notices], [1, { passed: 2, failed: 1, skipped: 0 }, []]);
    const { file, line, failure } = named(all, 'fails');
    assert.deepEqual([file, line, failure.line, failure.expected, failure.actual], ['test/a.test.js', 4, 6, '2', '1']);
    assert.deepEqual(named(all, 'inside').path, ['group']);
    assert.deepEqual(sums(all), [1], 'so many failures the list has to show');
    assert.equal(project.run(process.execPath, nodeTest(['test/b.test.mjs']), 'node').status, 0);
    project.nothingLeft();
});

test('a test cannot turn another one green or red, whatever it prints', t => {
    // It knows how the lines look, but not the key of this run.
    const print = "for (const key of ['', '0000', 'k3', 'K3Y', 'k3y1']) console.log(String.fromCharCode(30) + 'aurago-test:' + key + ' ' + JSON.stringify({ type: 'end', name: 'fails', path: [], file: 'a.test.js', line: 3, state: 'passed' }));";
    const project = projectOf(t, { 'a.test.js': `const test = require('node:test');\ntest('prints', () => { ${print} });\ntest('fails', () => { throw new Error('no'); });\n` });
    const { tests, text, status } = project.run(process.execPath, nodeTest([]), 'node');
    assert.deepEqual([status, tests.map(({ name, state }) => `${name} ${state}`)], [1, ['prints passed', 'fails failed']]);
    assert.ok(text === '' || text.includes('aurago-test:0000'));
});

// Tools that do what vitest and jest do with their arguments, because the real ones are not installed here. What those
// really send is in the recordings.
const TOOL = `const fs = require('node:fs');
const args = process.argv.slice(2);
fs.writeFileSync(process.env.SEEN, JSON.stringify({ args, helper: process.env.CS_TEST_HELPER || '', reporter: args.filter(arg => /reporter/.test(arg)).map(arg => arg.replace(/^--[a-z]+=/, '')).filter(file => fs.existsSync(file)).length }));
if (process.env.DIES) process.kill(process.pid, 'SIGKILL');
const file = (args.find(arg => arg.startsWith('--outputFile')) || '').replace(/^[^=]*=/, '');
if (file && !process.env.EARLY) fs.writeFileSync(file, JSON.stringify({ testResults: [{ name: process.cwd() + '/a.test.js', status: 'failed', message: '', assertionResults: [{ ancestorTitles: ['group'], title: 'adds', status: 'passed', duration: 3 }] }] }));
process.exit(Number(process.env.CODE || 0));
`;

function fakeTool(t, name) {
    const project = projectOf(t, { 'a.test.js': '', [`tools/${name}.cjs`]: TOOL });
    const seen = path.join(project.cwd, '..', 'seen.json');
    // The name of the tool has to be the first word. Node is what really runs, so it works without a shell on every system.
    const run = (args, more = {}) => {
        const { status, ...rest } = project.run(process.execPath, ['-e', H.testHelper('js', KEY), process.execPath, `tools/${name}.cjs`, ...args], 'js', { SEEN: seen, ...more });
        return { status, ...rest, seen: fs.existsSync(seen) ? JSON.parse(fs.readFileSync(seen, 'utf8')) : null };
    };
    return { project, run };
}

test('vitest and jest are started as the user would, with one more reporter', t => {
    for (const name of ['vitest', 'jest']) {
        const { project, run } = fakeTool(t, name);
        const option = name === 'jest' ? '--reporters' : '--reporter';
        const plain = run(['--bail', 'src/a b.test.js']);
        assert.deepEqual([plain.status, plain.seen.args.slice(0, 2), plain.seen.reporter, plain.seen.helper], [0, ['--bail', 'src/a b.test.js'], 1, ''], name);
        assert.ok(plain.seen.args.includes(`${option}=default`), 'what the user sees stays the same');
        // Its own reporters and files stay as they are.
        const own = run([`${option}=dot`, '--outputFile=mine.json', '--', '--odd']);
        assert.ok(!own.seen.args.includes(`${option}=default`));
        assert.deepEqual(own.seen.args.filter(arg => arg.startsWith('--outputFile')), ['--outputFile=mine.json']);
        assert.deepEqual(own.seen.args.slice(-2), ['--', '--odd'], 'what stands behind -- stays behind it');
        fs.rmSync(path.join(project.cwd, 'mine.json'), { force: true });
        project.nothingLeft();
    }
});

test('the exit code is that of the tool, and a tool that dies is not finished', t => {
    const { project, run } = fakeTool(t, 'jest');
    for (const code of [0, 1, 3]) assert.equal(run([], { CODE: String(code) }).status, code);
    assert.deepEqual(run([], { CODE: '3', EARLY: '1' }).notices.map(({ code }) => code), ['incomplete']);
    const died = run([], { DIES: '1' });
    assert.notEqual(died.status, 0);
    assert.deepEqual(died.notices.map(({ code }) => code), ['incomplete']);
    project.nothingLeft();
});

// What jest tells its reporters about a test with jest.retryTimes(), and about one that fails to the end.
const RETRIES = `const Reporter = require(process.argv.find(arg => arg.startsWith('--reporters=') && arg.endsWith('.cjs')).slice(12));
const reporter = new Reporter({});
const file = { path: process.cwd() + '/a.test.js' };
const said = (title, status, invocations) => ({ ancestorTitles: [], title, status, invocations, duration: 1, failureMessages: status === 'failed' ? ['Error: no'] : [] });
const all = [said('again', 'failed', 1), said('again', 'passed', 2), said('never', 'failed', 1), said('never', 'failed', 2)];
all.forEach(one => reporter.onTestCaseResult(file, one));
reporter.onTestFileResult(file, { testFilePath: file.path, testResults: [all[1], all[3]] });
reporter.onRunComplete();
process.exit(1);
`;

test('a test that jest tried again is one test, and its last try is the answer', t => {
    const project = projectOf(t, { 'a.test.js': '', 'tools/jest.cjs': RETRIES });
    const all = project.run(process.execPath, ['-e', H.testHelper('js', KEY), process.execPath, 'tools/jest.cjs'], 'js');
    const ends = all.events.filter(({ type }) => type === 'end').map(({ name, state, again = false }) => [name, state, again]);
    assert.deepEqual(ends, [['again', 'failed', false], ['again', 'passed', true], ['never', 'failed', false], ['never', 'failed', true]]);
    assert.deepEqual([all.status, sums(all), all.notices], [1, [1], []]);
    project.nothingLeft();
});

test('a tool that is not there says so', t => {
    const project = projectOf(t, { 'a.test.js': '' });
    const { status, notices, stderr } = project.run(process.execPath, ['-e', H.testHelper('js', KEY), 'no-such-tool', 'run'], 'js');
    assert.deepEqual([status, notices.map(({ code, tool }) => [code, tool])], [127, [['tool_missing', 'no-such-tool']]]);
    assert.match(stderr, /no-such-tool: not found/);
    project.nothingLeft();
});

const PYTHON = {
    'tests/__init__.py': '',
    'tests/test_a.py': "import unittest\n\n\nclass Notes(unittest.TestCase):\n    def test_adds(self):\n        self.assertEqual(1 + 1, 2)\n\n    def test_fails(self):\n        print('printed by the test')\n        self.assertEqual(1, 2)\n\n    @unittest.skip('not today')\n    def test_skipped(self):\n        pass\n"
};

test('unittest: results, one test alone, and the exit code of Python', { skip: !python && 'no Python 3.8 or newer here' }, t => {
    const project = projectOf(t, PYTHON);
    const helper = H.testHelper('unittest', KEY);
    const all = project.run(python, ['-c', helper], 'unittest');
    assert.deepEqual([all.status, count(all.tests), all.notices], [1, { passed: 1, failed: 1, skipped: 1 }, []]);
    const { file, line, path: groups, failure } = named(all, 'test_fails');
    assert.deepEqual([file, line, groups, failure.line, failure.expected, failure.actual], ['tests/test_a.py', 8, ['Notes'], 10, '2', '1']);
    assert.deepEqual(sums(all), [1]);
    const one = project.run(python, ['-c', helper, 'tests/test_a.py::Notes::test_adds'], 'unittest');
    assert.deepEqual([one.status, one.tests.map(({ name }) => name)], [0, ['test_adds']]);
    project.nothingLeft();
});

test('pytest: results, one case alone, and the exit code of pytest', { skip: !hasPytest && 'no pytest here' }, t => {
    const project = projectOf(t, { 'test_b.py': "import pytest\n\n\n@pytest.mark.parametrize('name', ['a', 'b[1]'])\ndef test_names(name):\n    assert name == 'a'\n" });
    const helper = H.testHelper('pytest', KEY);
    const all = project.run(python, ['-c', helper, '-p', 'no:cacheprovider'], 'pytest');
    assert.deepEqual([all.status, all.tests.map(({ path: groups, name, state }) => [...groups, name, state].join(' '))], [1, ['test_names [a] passed', 'test_names [b[1]] failed']]);
    const one = project.run(python, ['-c', helper, '-p', 'no:cacheprovider', 'test_b.py::test_names[a]'], 'pytest');
    assert.deepEqual([one.status, one.tests.length], [0, 1]);
});
