// Which tool runs the tests of a project, and that a command runs just the tests that were asked for: with names and paths
// that a shell or a pattern could take for something else, passed through a real sh.
// Run: node --test ui/js/desktop/apps/code-studio/test-runners.test.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { spawnSync } = require('node:child_process');
const { P, E, R, H, plain, readRun } = require('./test-samples.fixture.cjs');

const sh = spawnSync('sh', ['-c', 'exit 7']).status === 7 ? 'sh' : null;
const needsShell = { skip: !sh && 'no sh here' };

// The projects of a workspace, found and read by the real model.
function workspace(files) {
    const paths = Object.keys(files);
    const text = name => (typeof files[name] === 'string' ? files[name] : JSON.stringify(files[name]));
    const projects = P.findProjects(paths).map(found => P.describeProject(found, Object.fromEntries(P.manifestsToRead(found).map(name => {
        const full = found.dir ? `${found.dir}/${name}` : name;
        return [name, full in files ? text(full) : ''];
    }))));
    const found = R.testProjects(projects, paths);
    assert.deepEqual(plain(R.testProjects(projects, paths.filter(R.mattersForTests))), plain(found), 'nothing that matters is left out');
    return found;
}
const runnersIn = (files, options) => {
    const [first] = workspace(files, options);
    return first ? first.runners : [];
};
const ids = files => plain(runnersIn(files).map(({ id }) => id)).sort();
const script = command => ({ 'package.json': { scripts: { test: command } }, 'a.test.js': '', 'src/b.test.ts': '' });

test('one runner for each project and language', () => {
    assert.deepEqual(ids({ 'go.mod': 'module example.com/orbit\n', 'a.go': '', 'a_test.go': '' }), ['go']);
    assert.deepEqual(ids(script('node --test')), ['node']);
    assert.deepEqual(ids(script('tsx --test src/*.test.ts')), ['node']);
    assert.deepEqual(ids(script('vitest')), ['vitest']);
    assert.deepEqual(ids(script('tsc && cross-env CI=1 vitest run --coverage')), ['vitest']);
    assert.deepEqual(ids(script('node --experimental-vm-modules node_modules/jest/bin/jest.js')), ['jest']);
    assert.deepEqual(ids({ 'package.json': { devDependencies: { vitest: '5' } }, 'a.test.js': '' }), ['vitest'], 'no script, but the package');
    assert.deepEqual(ids({ 'package.json': { scripts: { test: 'node --test' }, devDependencies: { jest: '30' } }, 'a.test.js': '' }), ['node'], 'the script comes first');
    assert.deepEqual(ids(script('mocha')), ['script']);
    assert.deepEqual(ids(script('vitest && playwright test')), ['script'], 'two tools');
    assert.deepEqual(ids({ 'requirements.txt': 'pytest\n', 'tests/test_a.py': '' }), ['pytest']);
    assert.deepEqual(ids({ 'pyproject.toml': '[project]\nname = "a"\n', 'tests/test_a.py': '' }), ['unittest']);
    assert.deepEqual(ids({ 'pyproject.toml': '[tool.pytest.ini_options]\n', 'tests/test_a.py': '' }), ['pytest']);
    assert.deepEqual(ids({ 'Cargo.toml': '[package]\nname = "orbit"\n', 'src/lib.rs': '' }), ['rust']);
    assert.deepEqual(ids({ 'go.mod': 'module a\n', 'a_test.go': '', 'package.json': { scripts: { test: 'vitest' } }, 'web/a.test.ts': '' }), ['go', 'vitest'], 'two languages in one folder');
});

test('without tests there is no runner', () => {
    for (const files of [
        { 'go.mod': 'module a\n', 'a.go': '' }, script('echo "Error: no test specified" && exit 1'), { 'package.json': {}, 'a.js': '' }, { 'pyproject.toml': '', 'a.py': '' },
        { 'Cargo.toml': '[workspace]\nmembers = ["a"]\n' }, { 'go.mod': 'module a\n', 'vendor/b/b_test.go': '', 'testdata/c_test.go': '' }
    ]) assert.deepEqual(ids(files), [], JSON.stringify(files));
});

test('a file belongs to the project it lies in, and only to that', () => {
    const found = workspace({
        'package.json': { scripts: { test: 'vitest' } }, 'a.test.ts': '', 'packages/web/package.json': { scripts: { test: 'jest' } }, 'packages/web/b.test.ts': '',
        'packages/docs/package.json': {}, 'packages/docs/c.test.ts': '', 'node_modules/x/d.test.js': ''
    });
    assert.deepEqual(plain(found.map(({ project, runners }) => [project.dir, runners[0].id, runners[0].files])), [['', 'vitest', ['a.test.ts', 'packages/docs/c.test.ts']], ['packages/web', 'jest', ['b.test.ts']]]);
});

test('the lines of the search tell pytest from unittest', () => {
    const [{ project }] = workspace({ 'pyproject.toml': '', 'test_a.py': '' });
    const pick = text => R.testRunnersOf(project, { files: ['test_a.py'], lines: [{ file: 'test_a.py', line: 1, text }] })[0].id;
    assert.deepEqual(['import pytest', 'def test_a():', 'async def test_a():', 'import unittest', '    def test_a(self):'].map(pick), ['pytest', 'pytest', 'pytest', 'unittest', 'unittest']);
});

test('can says what the tool can, and nothing is promised for the others', () => {
    const can = files => { const [runner] = runnersIn(files); return Object.keys(runner.can).filter(name => !runner.can[name]); };
    assert.deepEqual(can({ 'go.mod': 'module a\n', 'a_test.go': '' }), []);
    assert.deepEqual(can(script('node --test')), ['output'], 'Node says from which file a text is, not from which test');
    assert.deepEqual(can(script('vitest')), []);
    assert.deepEqual(can(script('jest')), ['output']);
    assert.deepEqual(can({ 'requirements.txt': 'pytest', 'test_a.py': '' }), []);
    assert.deepEqual(can({ 'pyproject.toml': '', 'test_a.py': '' }), []);
    assert.deepEqual(can({ 'Cargo.toml': '[package]\nname = "a"\n', 'src/lib.rs': '' }), ['times']);
    const [{ project, runners: [other] }] = workspace(script('mocha'));
    assert.deepEqual([other.label, Object.values(other.can).some(Boolean)], ['npm test', false]);
    assert.equal(R.testCommand(other, project, null).command, 'npm run test');
    assert.equal(R.testCommand(other, project, { files: ['a.test.js'] }), null);
    assert.equal(R.testCommand(other, project, { tests: [{ name: 'a', path: [], place: 'a.test.js', file: 'a.test.js' }] }), null);
});

/* ---- Commands ---- */

const GO = { 'go.mod': 'module example.com/orbit\n', 'a_test.go': '', 'api/b_test.go': '' };
const PYTEST = { 'requirements.txt': 'pytest', 'tests/test_a.py': '' };
const RUST = { 'Cargo.toml': '[package]\nname = "orbit"\n', 'src/lib.rs': '', 'src/main.rs': '', 'src/find.rs': '', 'tests/adding.rs': '' };
const one = (file, name, groups = [], more = {}) => ({ name, path: groups, file, place: file, ...more });

function command(files, scope) {
    const [{ project, runners: [runner] }] = workspace(files);
    const made = R.testCommand(runner, project, scope);
    return made && { ...plain(made), text: made.command, asked: made.context.asked };
}
const said = (files, scope) => { const made = command(files, scope); return made && [made.text, made.asked]; };
const NODE = 'node --test --test-reporter="$CS_TEST_HELPER" --test-reporter-destination=stdout --test-reporter=spec --test-reporter-destination=stdout';

test('everything, a file, a test', () => {
    assert.deepEqual(said(GO), ['go test -json ./...', 'exact']);
    assert.deepEqual(said(GO, { files: ['api/b_test.go'] }), ["go test -json './api'", 'package'], 'Go has no way to run one file');
    const test1 = { name: 'TestA', path: [], place: 'api', file: 'api/b_test.go' };
    assert.deepEqual(said(GO, { files: ['api/b_test.go'], known: [test1] }), ["go test -json -count=1 -run '^TestA$' './api'", 'exact'], 'unless its tests are known');
    assert.deepEqual(said(script('node --test')), [NODE, 'exact']);
    assert.deepEqual(said(script('node --test'), { files: ['a.test.js'] }), [`${NODE} 'a.test.js'`, 'exact']);
    assert.deepEqual(said(script('node --test'), { tests: [one('a.test.js', 'adds', ['notes'])] }), [`${NODE} --test-name-pattern='^(?:notes adds)$' 'a.test.js'`, 'exact']);
    assert.deepEqual(said(script('vitest'), { files: ['a.test.js'] }), ['node -e "$CS_TEST_HELPER" vitest run \'a.test.js\'', 'exact']);
    assert.deepEqual(said(script('jest'), { tests: [one('a.test.js', 'adds')] }), ["node -e \"$CS_TEST_HELPER\" jest --testNamePattern='^(?:adds)$' --runTestsByPath 'a.test.js'", 'exact']);
    assert.deepEqual(said(PYTEST, { tests: [one('tests/test_a.py', '[1-2]', ['TestA', 'test_b'])] }), ["python3 -c \"$CS_TEST_HELPER\" 'tests/test_a.py::TestA::test_b[1-2]'", 'exact']);
    assert.deepEqual(said(RUST, { tests: [one('src/lib.rs', 'adds', ['tests'])] }), ["cargo test --no-fail-fast --lib -- --exact 'tests::adds' 2>&1", 'exact']);
    assert.deepEqual(said(RUST, { files: ['tests/adding.rs'] }), ["cargo test --no-fail-fast --test 'adding' 2>&1", 'exact']);
    assert.deepEqual(said(RUST, { files: ['src/find.rs'] }), ['cargo test --no-fail-fast 2>&1', 'all'], 'a module is no program of its own');
});

test('more than was asked for is always said', () => {
    const files = script('node --test');
    const known = [one('a.test.js', 'adds'), one('a.test.js', 'adds', ['notes']), one('a.test.js', 'other')];
    assert.equal(command(files, { tests: [known[0]], known }).asked, 'name', 'Node takes a name wherever it stands');
    assert.equal(command(files, { tests: [known[2]], known }).asked, 'exact');
    assert.equal(command(files, { tests: [one('a.test.js', 'second', ['adds'], { groups: 0 })], known }).asked, 'name');
    assert.equal(command(files, { tests: [one('a.test.js', 'second', ['other'], { groups: 0 })], known }).asked, 'around');
    assert.equal(command(script('jest'), { tests: [known[0]], known }).asked, 'exact', 'jest takes the whole name');
    assert.equal(command(script('jest'), { tests: [known[0]], known: [...known, one('a.test.js', 'ADDS')] }).asked, 'name', 'but not its case');
    assert.equal(command({ ...script('vitest'), 'x/a.test.js': '' }, { files: ['a.test.js'] }).asked, 'files', 'vitest takes a part of a path');
    // Too many names for one command: whole files, then everything.
    const many = Array.from({ length: 4000 }, (_, at) => one('a.test.js', `a rather long name of a test with the number ${at}`));
    assert.deepEqual([command(files, { tests: many, known: many }).asked, command(files, { tests: many, known: many }).text], ['file', `${NODE} 'a.test.js'`]);
    // The server counts bytes, and a character of another script has three of them.
    const abroad = Array.from({ length: 900 }, (_, at) => one('a.test.js', String.fromCodePoint(0x5024, 0x6bb5, 0x304c, 0x6b63, 0x3057, 0x304f, 0x8a08, 0x7b97, 0x3055, 0x308c, 0x308b).repeat(4) + at));
    const named = command(files, { tests: abroad.slice(0, 500), known: abroad });
    assert.ok(named.asked !== 'file' && named.text.length > 10000 && Buffer.byteLength(named.text) < 100 << 10);
    const all900 = `${named.text} ${command(files, { tests: abroad.slice(500), known: abroad }).text}`;
    assert.ok(all900.length < 100 << 10 && Buffer.byteLength(all900) > 100 << 10, 'short in characters only');
    assert.deepEqual([command(files, { tests: abroad, known: abroad }).asked, command(files, { tests: abroad, known: abroad }).text], ['file', `${NODE} 'a.test.js'`]);
    const wide = Array.from({ length: 5000 }, (_, at) => `tests/a_rather_long_name_of_a_file_${at}.test.js`);
    const all = command({ 'package.json': { scripts: { test: 'node --test' } }, ...Object.fromEntries(wide.map(file => [file, ''])) }, { tests: wide.map(file => one(file, 'adds')) });
    assert.deepEqual([all.asked, all.text], ['all', NODE]);
});

test('nothing is better than something else', () => {
    assert.equal(command(GO, { files: [] }), null);
    assert.equal(command(GO, { tests: [] }), null);
    assert.equal(command(GO, { failed: true, tests: [] }), null, 'nothing has failed');
    assert.equal(command(script('node --test'), { files: ['gone.test.js'] }), null);
    assert.equal(command(PYTEST, { files: ['README.md'] }), null);
    assert.equal(command(RUST, { files: ['build.rs'] }), null);
});

test('the failed ones: a test that only failed because of one below it is not run as well', () => {
    const go = (name, groups = []) => ({ name, path: groups, place: 'api', file: 'api/b_test.go', ...(groups.length ? { groups: 0 } : {}) });
    const failed = [go('TestA'), go('one', ['TestA']), go('TestB'), { ...go('TestC'), place: '', file: 'a_test.go' }];
    const made = command(GO, { tests: failed, failed: true });
    assert.equal(made.text, "s=0; go test -json -count=1 -run '^TestA$/^one$|^TestB$' './api' || s=$?; go test -json -count=1 -run '^TestC$' . || s=$?; exit $s");
    assert.equal(made.context.runs, 2);
    assert.match(command(GO, { tests: failed }).text, /-run '\^TestA\$\|\^TestB\$'/, 'chosen by hand the whole of it runs');
});

test('what the script "test" says is kept, what would change the choice is not', () => {
    const [text] = said({ 'package.json': { scripts: { test: 'tsc -p . && NODE_ENV=test node --import tsx --test --test-concurrency 2 --test-name-pattern=x "src/**/*.test.ts"', pretest: 'gen' } }, 'src/b.test.ts': '' });
    assert.equal(text, 'PATH="$PWD/node_modules/.bin:$PATH"; export PATH && npm run \'pretest\' && tsc -p . && NODE_ENV=test node --import tsx --test --test-reporter="$CS_TEST_HELPER" --test-reporter-destination=stdout --test-concurrency 2 --test-name-pattern=x --test-reporter=spec --test-reporter-destination=stdout "src/**/*.test.ts"');
    const [file] = said({ 'package.json': { scripts: { test: 'node --test --test-timeout=5000 --test-name-pattern=x --experimental-test-coverage test/' } }, 'test/b.test.js': '' }, { files: ['test/b.test.js'] });
    assert.equal(file, "node --test --test-reporter=\"$CS_TEST_HELPER\" --test-reporter-destination=stdout --test-timeout=5000 --test-reporter=spec --test-reporter-destination=stdout 'test/b.test.js'");
    const [vitest] = said(script('npx vitest --config "my config.ts" --coverage --watch src'), { files: ['a.test.js'] });
    assert.equal(vitest, 'node -e "$CS_TEST_HELPER" vitest run --config "my config.ts" \'a.test.js\'');
    const [own] = said(script('node --test --test-reporter=dot'));
    assert.ok(own.includes('--test-reporter=dot --test-reporter-destination=stdout') && !own.includes('=spec'), own);
});

test('a project with an environment of its own uses its Python', () => {
    const [{ project, runners: [runner] }] = workspace(PYTEST);
    assert.match(R.testCommand(runner, { ...plain(project), environment: '.venv' }, null).command, /^'?\.venv\/bin\/python'? -c "\$CS_TEST_HELPER"$/);
});

test('each run has a key of its own, and is found again by its entry', () => {
    const [{ project, runners: [runner] }] = workspace({ 'web/package.json': { scripts: { test: 'vitest' } }, 'web/a.test.ts': '' });
    const made = Array.from({ length: 50 }, () => R.testCommand(runner, project, null));
    assert.equal(new Set(made.map(({ context }) => context.key)).size, 50);
    for (const { env, entry, context } of made) {
        assert.match(context.key, /^[0-9a-f]{24}$/);
        assert.ok(env.CS_TEST_HELPER.includes(context.key) && entry.length <= 200);
        assert.deepEqual(plain(R.testContextOf({ entry }, project)), plain(context));
        assert.equal(R.testEntryKey(entry), 'test:vitest');
    }
    assert.deepEqual([made[0].context.dir, made[0].context.format], ['web', 'jest-json']);
    for (const entry of ['', 'npm:dev', 'test:', 'test:mocha:exact:1:ab', 'test:go:wide:1:ab', 'test:go:exact:1:ab; x']) assert.equal(R.testContextOf({ entry }, project), null, entry);
    assert.equal(R.testEntryKey('npm:dev'), '');
    assert.deepEqual(plain(command(GO).env), {}, 'Go needs no helper');
});

/* ---- Hostile names in a real shell ---- */

// The most that any of them could do is to make an empty file with the name "made" in an empty folder.
const HOSTILE = [
    "it's", '"quoted"', '$(touch made)', '`touch made`', '; touch made', "'; touch made; '", '"; touch made; "', '&& touch made', '| tee made', '> made', '$HOME', '${PATH}', '\\', 'a\\b', "\\'", '[x]', '(y)', 'a.b*c+?',
    '-dash', '--help', '--', '@options', 'grüße', '\u{1f6f0}', 'a/b', '/', '100%s', '!!', '*', '~', '{a,b}', '^start$', 'a|b', '#', 'a #b', 'line\nbreak', 'line\n; touch made', 'tab\there', 'cr\rhere', ' a ', '$', '$1', '$&'
];

// The command comes in a file: on the way to the sh of Git for Windows an argument loses signs. env: more variables.
function shell(text, cwd, env) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'csd-r2-sh-'));
    try {
        const file = path.join(dir, 'command.sh');
        fs.writeFileSync(file, text);
        const all = { ...process.env, MSYS_NO_PATHCONV: '1', MSYS2_ARG_CONV_EXCL: '*', ...env };
        delete all.NODE_TEST_CONTEXT;
        return spawnSync(sh, [file.replaceAll('\\', '/')], { cwd, encoding: 'utf8', env: all });
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
}

// Runs commands in an empty folder, where the tools are functions that say what they were given: a list of words for each.
function wordsOf(commands) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'csd-r2-'));
    try {
        const tools = ['go', 'node', 'python3', 'cargo'].map(name => `${name}() { printf '%s\\0' ${name} "$@"; printf '\\1'; }\n`).join('');
        const { stdout, status, stderr } = shell(tools + commands.join('\n'), dir, { CS_TEST_HELPER: 'helper' });
        assert.deepEqual([status, stderr, fs.readdirSync(dir)], [0, '', []]);
        return stdout.split('\x01').filter(Boolean).map(call => call.split('\0').slice(0, -1));
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
}

test('a shell passes every name on as it is and runs nothing else', needsShell, () => {
    const checks = [];
    const check = (made, look) => checks.push({ text: made.text, look });
    for (const name of HOSTILE) {
        const file = name.replace(/[\n/\r]/g, '_') + '.test.js';
        const known = [...HOSTILE.map(other => one(file, other)), one(file, name, ['group']), one(file, 'x' + name)];
        for (const [tool, option] of [['node', '--test-name-pattern='], ['vitest', '--testNamePattern='], ['jest', '--testNamePattern=']]) {
            const files = { 'package.json': { scripts: { test: tool === 'node' ? 'node --test' : tool } }, [file]: '', 'other.test.js': '' };
            check(command(files, { tests: [one(file, name)], known }), words => {
                assert.equal(words.at(-1), /^[-@]/.test(file) ? './' + file : file, `${tool}: the path`);
                const pattern = new RegExp(words.find(word => word.startsWith(option)).slice(option.length));
                assert.deepEqual(HOSTILE.filter(other => pattern.test(other)), [name], `${tool}: ${name}`);
                assert.ok(!pattern.test('x' + name) && !pattern.test(name + 'x'), `${tool}: ${name}`);
            });
        }
        // The others write such a sign as "_" or as two signs, so it is in none of their names.
        if (name.includes('\r')) continue;
        check(command(GO, { tests: [{ name, path: ['TestA'], groups: 0, place: 'api', file: 'api/b_test.go' }] }), words => {
            assert.deepEqual([words.slice(0, 4), words.at(-1)], [['go', 'test', '-json', '-count=1'], './api']);
            // Go takes the parts between "/" one by one, as expressions of their own.
            const parts = words[5].split('/').slice(1).map(part => new RegExp(part));
            assert.ok(name.split('/').every((part, at) => parts[at].test(part) && !parts[at].test(part + 'x')), `go: ${name}`);
        });
        const python = `tests/test_${file}.py`;
        check(command({ 'requirements.txt': 'pytest', [python]: '' }, { tests: [one(python, `[${name}]`, ['test_a'])] }), words => assert.deepEqual(words, ['python3', '-c', 'helper', `${python}::test_a[${name}]`]));
        check(command(RUST, { tests: [one('src/lib.rs', name, ['tests'])] }), words => assert.deepEqual(words, ['cargo', 'test', '--no-fail-fast', '--lib', '--', '--exact', `tests::${name}`]));
    }
    const calls = wordsOf(checks.map(({ text }) => text));
    assert.equal(calls.length, checks.length, 'one call for each command');
    checks.forEach(({ look }, at) => look(calls[at]));
});

test('the real Node runs just the test with that name', needsShell, t => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'csd-r2-'));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 }));
    fs.mkdirSync(path.join(dir, '$(touch made)'));
    const file = "$(touch made)/it's; touch made.test.js";
    fs.writeFileSync(path.join(dir, file), `const test = require('node:test');\nfor (const name of ${JSON.stringify(HOSTILE)}) test(name, () => {});\n`);
    const files = { 'package.json': { scripts: { test: 'node --test' } }, [file]: '' };
    const known = HOSTILE.map(name => one(file, name));
    const runs = ["'; touch made; '", '$(touch made)', '`touch made`', 'line\n; touch made', '-dash', 'a/b', '\\', '$&', '[x]'].map(name => [name]);
    for (const names of [...runs, HOSTILE.slice(0, 20), HOSTILE]) {
        const made = command(files, { tests: names.map(name => one(file, name)), known });
        const { stdout, status } = shell(made.text, dir, made.env);
        const { tests } = readRun(made.context.format, made.context, [stdout], { state: 'exited', exit_code: status });
        assert.deepEqual([made.asked, tests.map(({ name }) => name).sort(), status], ['exact', [...names].sort(), 0], names[0]);
    }
    assert.deepEqual(fs.readdirSync(dir), ['$(touch made)'], 'nothing was made');
});

test('the parts of a start are the tests that its command runs', () => {
    const parts = (files, scope, at = 0) => {
        const { runners, project } = workspace(files)[0];
        const found = plain(R.testParts(runners[at], project, scope));
        const line = R.testCommand(runners[at], project, scope).command;
        return { ...found, normal: line };
    };
    const GO = { 'go.mod': 'module a\n', 'a_test.go': '', 'b/b_test.go': '' };
    const TESTS = [one('b/b_test.go', 'x (1)', ['TestB'], { place: 'b' }), one('a_test.go', 'TestA', [], { place: '' })];
    const go = parts(GO, { tests: TESTS });
    assert.deepEqual([go.runner, go.asked, go.line, go.parts], ['go', 'exact', '', [{ place: 'b', pattern: '^TestB$/^x \\(1\\)$' }, { place: '', pattern: '^TestA$' }]]);
    go.parts.forEach(({ pattern }) => assert.ok(go.normal.includes(pattern), pattern));
    assert.deepEqual(parts(GO, { files: ['b/b_test.go'] }).parts, [{ place: 'b', pattern: '' }]);
    const PY = { 'pyproject.toml': '[tool.pytest.ini_options]\n', 'tests/test_a.py': '' };
    assert.deepEqual(parts(PY, { tests: [one('tests/test_a.py', '[1-2]', ['TestA', 'test_a'])] }).parts, [{ tests: [{ file: 'tests/test_a.py', names: ['TestA', 'test_a[1-2]'] }] }]);
    const [first] = parts({ ...script('CI=1 node --import tsx --test --test-timeout 5 --test-only'), 'src/b.test.ts': '' }, { tests: [one('src/b.test.ts', 'a.b')] }).parts;
    const words = list => list.map(option => option.words.map(({ text }) => text));
    assert.deepEqual([first.files, first.pattern, first.prefix, first.before, first.start.map(({ text }) => text), words(first.early), words(first.options)],
        [['src/b.test.ts'], '^(?:a\\.b)$', 'CI=1', [], ['node'], [['--import', 'tsx']], [['--test-timeout', '5']]]);
    const [jest] = parts(script('tsc && jest --config "a b.js" src'), { files: ['a.test.js'] }).parts;
    assert.deepEqual([jest.files, jest.before, jest.start.map(({ text }) => text), words(jest.options), jest.places], [['a.test.js'], ['tsc'], ['jest'], [['--config', 'a b.js']], ['src']]);
    assert.deepEqual([parts(script('mocha'), null).line, parts(script('mocha'), null).parts], ['npm run test', []], 'a tool without single tests has only its command');
});

test('the ids of the engine are those of the events', () => {
    assert.equal(E.testId('a.js', ['b'], 'c'), '["a.js","b","c"]');
    assert.equal(E.testId('a.js', [], 'c', 2), '["a.js","c"]#2');
    assert.ok(Object.keys(H.TEST_HELPERS).length === 4);
});
