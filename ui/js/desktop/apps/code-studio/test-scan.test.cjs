// The tests of a project from its source lines, against what the real tools have run (see ui/testdata/code-studio-tests).
// Run: node --test ui/js/desktop/apps/code-studio/test-scan.test.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { spawnSync } = require('node:child_process');
const { T, plain, readSample, SOURCES } = require('./test-samples.fixture.cjs');

const linesOf = (file, text) => (Array.isArray(text) ? text : text.split('\n')).map((line, at) => ({ file, line: at + 1, text: line }));
const scan = (id, file, text, files = [file]) => plain(T.testsInLines({ id, files }, linesOf(file, text)));
const names = tests => tests.map(({ path: groups, name, group, template }) => [...groups, name].join(' > ') + (group ? ' (group)' : '') + (template ? ' (template)' : ''));

// Names that only a run knows, because the program makes them.
const COMPUTED = {
    'go-all': ['no_notes', 'job_0', 'job_1', 'seed#0'], 'node-all': ['fast', 'slow'], 'vitest-all': [], 'jest-all': [], 'pytest-all': [],
    'unittest-all': ['[part] (i=0)', '[part] (i=1)', '[part] (i=2)', "(name='iss')", "(name='it\\'s \"quoted\" $HOME [x]')", "(name='ä')"], 'rust-all': ['add (line 5)', 'add (line 9)']
};

// Tests of files that are broken, that end the process, whose class cannot be set up or that the tool does not look at.
const NEVER_RUN = {
    'go-all': [
        'internal/broken/broken_test.go TestBroken', 'internal/broken/broken_test.go TestNeverRuns', 'internal/exit/exit_test.go TestAfter', 'internal/panics/panics_test.go TestAfter', 'internal/vet/vet_test.go TestVet'
    ],
    'node-all': ['test/broken.test.js never known', 'test/exits.test.js after the end', 'test/exits.test.js before the end', 'test/exits.test.js ends the process'],
    'vitest-all': ['src/broken.test.ts never known', 'src/import.test.ts never known'],
    'jest-all': ['broken.test.cjs never known', 'exits.test.cjs after the end', 'exits.test.cjs before the end', 'exits.test.cjs ends the process', 'import.test.cjs never known'],
    'pytest-all': [],
    // The first one lies in a folder without __init__.py.
    'unittest-all': ['tests/deep/test_alone.py test_alone', 'tests/test_find.py test_never_runs'],
    'rust-all': []
};

for (const [sample, { runner: id, files }] of Object.entries(SOURCES)) {
    const runner = { id, files: Object.keys(files) };
    const all = Object.entries(files).flatMap(([file, lines]) => linesOf(file, lines));
    const found = plain(T.testsInLines(runner, all));
    const { tests, open } = readSample(sample);

    test(`${id}: what the scan finds is what the tool runs, with the same id and line`, () => {
        const byId = new Map(found.map(one => [one.id, one]));
        assert.equal(byId.size, found.length, 'no id twice');
        const missing = tests.filter(event => !byId.has(event.id));
        const computed = missing.filter(event => !T.caseOf(runner, found, event)).map(({ name }) => name);
        assert.deepEqual(computed.sort(), [...COMPUTED[sample]].sort());
        for (const event of tests) {
            const one = byId.get(event.id);
            if (!one) continue;
            assert.deepEqual([one.name, one.path, one.place, one.n, one.groups], [event.name, event.path, event.place, event.n, event.groups], event.id);
            if (event.line && id !== 'go' && id !== 'rust') assert.equal(one.line, event.line, event.id);
            assert.ok(!one.group, event.id);
        }
        const ran = new Set([...tests.map(event => event.id), ...open]);
        const others = found.filter(one => !one.group && !one.template && !ran.has(one.id));
        assert.deepEqual(others.map(({ file, name }) => `${file} ${name}`).sort(), NEVER_RUN[sample]);
    });

    test(`${id}: the hits of the search are enough`, t => {
        const search = T.testSearch(runner, {});
        if (search.read) return t.skip('its hits only name the files');
        const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'csd-r2-'));
        t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
        for (const [file, lines] of Object.entries(files)) {
            fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
            fs.writeFileSync(path.join(dir, file), lines.join('\n'));
        }
        // The server searches with grep -E.
        const { stdout, error } = spawnSync('grep', ['-rnE', '--include=' + search.include, '-e', search.query, '.'], { cwd: dir, encoding: 'utf8' });
        if (error) return t.skip('no grep here');
        const hits = stdout.split('\n').map(line => /^\.\/(.+?):(\d+):([^]*)$/.exec(line)).filter(Boolean).map(([, file, line, text]) => ({ file, line: Number(line), text }));
        assert.ok(hits.length && hits.length < all.length);
        const byPlace = list => plain(list).sort((a, b) => (a.file + a.id < b.file + b.id ? -1 : 1));
        return assert.deepEqual(byPlace(T.testsInLines(runner, hits)), byPlace(found));
    });
}

test('what a run reports and no line names belongs to its template', () => {
    const runner = { id: 'vitest', files: ['a.test.ts'] };
    const tests = T.testsInLines(runner, linesOf('a.test.ts', "describe.each(['a'])('group %s', () => {\n    test('inside', () => {});\n});\ntest.each([1])('adds $name to %i%%', () => {});\ntest('adds', () => {});\ntest(`about ${name}`, () => {});"));
    const event = (name, groups = []) => ({ id: JSON.stringify(['a.test.ts', ...groups, name]), place: 'a.test.ts', path: groups, name });
    const of = (...given) => { const one = T.caseOf(runner, tests, event(...given)); return one && one.name; };
    assert.deepEqual([of('adds x to 1%'), of('inside', ['group a']), of('about notes'), of('adds'), of('adds x'), of('inside', ['other'])], ['adds $name to %i%%', 'inside', 'about ${name}', null, null, null]);
});

test('Go: comments, texts and helpers are no tests', () => {
    const found = scan('go', 'a_test.go', [
        'package a', '/*', 'func TestInComment(t *testing.T) {}', '*/', '// func TestInLine(t *testing.T) {}', 'var text = `', 'func TestInText(t *testing.T) {}', '`',
        'func TestMain(m *testing.M) {}', 'func Testable(t *testing.T) {}', 'func TestHelper(t *testing.T, name string) {}', 'func (s suite) TestMethod(t *testing.T) {}', 'func TestA(t *testing.T) {',
        '\tname := "variable"', '\tt.Run(name, func(t *testing.T) {', '\t\tt.Run("below it", func(t *testing.T) {})', '\t})', '\t// t.Run("in a comment", nil)', '\tt.Run("a b\\t\\"c\\"", func(t *testing.T) {', '\t\tt.Run(`raw`, func(t *testing.T) {', '\t\t})', '\t})',
        '\tt.Run("twice", check)', '\tt.Run("twice", check)', '\tserver.Run("no test", 1)', '}', 'func FuzzB(f *testing.F) {}', 'func ExampleC() {', '\t// Output: 1', '}', 'func ExampleD() {', '}', 'func Testä(t *testing.T) {}', 'func Test_e(t *testing.T) {}', 'func Test(t *testing.T) {}'
    ]);
    assert.deepEqual(names(found), ['TestA', 'TestA > a_b_"c"', 'TestA > a_b_"c" > raw', 'TestA > twice', 'TestA > twice#01', 'FuzzB', 'ExampleC', 'Test_e', 'Test']);
});

test('Node, vitest and jest: comments, texts and variables are no tests', () => {
    const source = [
        "import test from 'node:test';", "// test('in a comment', () => {});", '/*', "test('in a long comment', () => {});", '*/', 'const text = `', "test('in a text', () => {});", '`;', "test(name, () => {});", "test('a' + b, () => {});", "regex.test('text');",
        "describe('group', () => {", "    describe('empty', () => {});", "    it.only('it\\'s \\u00e4', () => {});", "    test(", "        'in the next line',", '        () => {}', '    );', '    test.each([', "        ['x', 1],", "    ])('table %s', () => {});", '});',
        "test.skip('later');", "test.todo('planned');", "test('twice', () => {});", "test('twice', () => {});", 'test("double", async () => {});'
    ];
    const wanted = ['group (group)', "group > it's ä", 'group > in the next line', 'group > table %s (template)', 'later', 'planned', 'twice', 'twice', 'double'];
    for (const id of ['node', 'vitest', 'jest']) assert.deepEqual(names(scan(id, 'a.test.js', source)), wanted, id);
    assert.deepEqual(scan('vitest', 'a.test.js', source).filter(({ name }) => name === 'twice').map(({ n = 1 }) => n), [1, 2]);
    const inside = ["test('outer', async t => {", "    await t.test('inner', () => {});", '});'];
    assert.deepEqual(scan('node', 'a.test.js', inside).map(({ name, groups }) => [name, groups]), [['outer', undefined], ['inner', 0]]);
    assert.deepEqual(names(scan('vitest', 'a.test.js', inside)), ['outer'], 'only Node has tests in tests');
});

test('pytest and unittest: comments, texts, nested functions and classes that are not collected', () => {
    const source = [
        'import unittest', '"""', 'def test_in_text(): pass', '"""', '# def test_in_comment(): pass', 'def helper():', '    def test_inside(): pass', 'def test_a(): pass', 'async def test_b(): pass', "@pytest.mark.parametrize('n', [1])", '@other', 'def test_c(n): pass',
        'class TestD:', '    x = """', '    def test_no(self): pass', '    """', '    def test_e(self): pass', '    class TestF:', '        def test_g(self): pass', 'class TestWithInit:', '    def __init__(self): pass', '    def test_h(self): pass',
        'class Other:', '    def test_i(self): pass', 'class J(unittest.TestCase):', '    def test_k(self): pass', '    def test_k(self): pass', '    def helper(self): pass', 'class L(J):', '    def test_m(self): pass'
    ];
    assert.deepEqual(names(scan('pytest', 'test_a.py', source)), ['test_a', 'test_b', 'test_c (template)', 'TestD (group)', 'TestD > test_e', 'TestD > TestF (group)', 'TestD > TestF > test_g', 'J (group)', 'J > test_k', 'L (group)', 'L > test_m']);
    const own = scan('unittest', 'test_a.py', source);
    assert.deepEqual(names(own), ['J (group)', 'J > test_k', 'L (group)', 'L > test_m']);
    assert.equal(own[1].line, 27, 'the second one of a name is the one Python keeps');
});

test('Rust: modules, attributes and the program a file belongs to', () => {
    const files = ['src/lib.rs', 'src/main.rs', 'src/find.rs', 'src/deep/mod.rs', 'src/bin/tool.rs', 'src/bin/big/main.rs', 'src/bin/big/part.rs', 'tests/adding.rs', 'tests/common/mod.rs'];
    const source = [
        '//! #[test]', '/* #[test]', 'fn in_comment() {} */', 'const TEXT: &str = "', '#[test]', 'fn in_text() {}', '";', 'const RAW: &str = r#"', '#[test] fn in_raw() {} "', '"#;', 'fn helper() {}', '#[test]', 'fn first() {}',
        '#[cfg(test)]', 'mod tests {', '    use super::*;', '    #[test]', '    #[ignore = "slow"]', '    fn second() {}', '    #[tokio::test]', '    async fn third() {}', '    #[test] fn r#match() {}', '    mod empty {}', '}', '#[rstest]', '#[case(1)]', 'fn table(#[case] n: u8) {}'
    ];
    assert.deepEqual(names(scan('rust', 'src/lib.rs', source, files)), ['first', 'tests (group)', 'tests > second', 'tests > third', 'tests > match', 'table (template)']);
    const place = file => { const [found] = scan('rust', file, '#[test]\nfn a() {}', files); return found ? [found.place, ...found.path].join(' ') : null; };
    assert.deepEqual(['src/lib.rs', 'src/main.rs', 'src/find.rs', 'src/deep/mod.rs', 'src/bin/tool.rs', 'src/bin/big/main.rs', 'src/bin/big/part.rs', 'tests/adding.rs', 'tests/common/mod.rs'].map(place), [
        'src/lib.rs', 'src/main.rs', 'src/lib.rs find', 'src/lib.rs deep', 'src/bin/tool.rs', 'src/bin/big/main.rs', 'src/bin/big/main.rs part', 'tests/adding.rs', null
    ]);
});

test('line ends of Windows, foreign files and lines in any order change nothing', () => {
    const text = "describe('a', () => {\r\n    test('b', () => {});\r\n});";
    assert.deepEqual(names(scan('jest', 'a.test.js', text)), ['a (group)', 'a > b']);
    const lines = linesOf('a.test.js', text);
    assert.deepEqual(names(plain(T.testsInLines({ id: 'jest', files: ['a.test.js'] }, [...lines].reverse()))), ['a (group)', 'a > b']);
    assert.deepEqual(plain(T.testsInLines({ id: 'jest', files: ['b.test.js'] }, lines)), []);
});

test('the search: one pattern for names that has all files, and none without tests', () => {
    const include = files => T.testSearch({ id: 'vitest', files }, {}).include;
    assert.deepEqual([include(['a.test.ts', 'b/c.test.js']), include(['a.spec.ts']), include(['a.test.ts', 'b.spec.ts'])], ['*.test.*', '*.spec.*', '*.*s']);
    for (const id of ['script', 'django', 'wasbas']) assert.equal(T.testSearch({ id, files: ['a'] }, {}), null);
    assert.equal(T.testSearch({ id: 'go', files: [] }, {}), null);
    for (const id of ['go', 'node', 'pytest', 'unittest', 'rust']) assert.ok(T.testSearch({ id, files: ['a.test.js'] }, {}).query.length < 1000 && T.testSearch({ id, files: ['a.test.js'] }, {}).limit <= 2000);
});

test('a search with too many hits is asked for again in parts that have every file once', () => {
    const go = ['a_test.go', 'a_two_test.go', 'b/a_test.go', 'server/code_studio_runs_test.go', 'server/code_studio_ai_test.go', 'server/zip_test.go', 'x-y_test.go', 'Mail_test.go'];
    const parts = plain(T.splitSearch('*_test.go', go));
    assert.deepEqual(parts.flatMap(part => part.files).sort(), [...go].sort());
    assert.ok(parts.length > 2 && parts.every(part => part.files.length < go.length));
    const [closer] = plain(T.splitSearch('*_test.go', go.filter(file => /code_studio/.test(file))));
    assert.deepEqual(closer, { include: 'code_studio_[a]*_test.go', files: ['server/code_studio_ai_test.go'] });
    assert.deepEqual(plain(T.splitSearch('*_test.go', ['a_test.go', 'a_two_test.go'])).pop(), { include: '', files: ['a_test.go'] });
    assert.equal(T.splitSearch('*.test.*', ['a/index.test.ts', 'b/index.test.ts']), null);
    assert.equal(T.splitSearch('*.test.*', ['a-b.test.ts', 'a.b.test.ts']), null, 'signs that mean something in a pattern');
    // It comes to an end for any names.
    (function split(include, files) {
        (T.splitSearch(include, files) || []).filter(part => part.include).forEach(part => {
            assert.ok(part.files.length < files.length);
            split('*_test.go', part.files);
        });
    })('*_test.go', Array.from({ length: 3000 }, (_, at) => `p${at % 7}/n${at.toString(36)}_x${at % 3}_test.go`));
});

test('the test around a line', () => {
    const at = (id, file, text) => {
        const lines = text.split('\n');
        const tests = scan(id, file, text);
        return lines.map((_, index) => { const found = T.testAtLine(tests, lines, index + 1); return found ? found.name : '-'; });
    };
    assert.deepEqual(at('go', 'a_test.go', 'package a\n\nfunc TestA(t *testing.T) {\n\tt.Run("sub", func(t *testing.T) {\n\n\t\tcheck(t)\n\t})\n\n\tdone()\n}\n\nfunc helper() {\n\tx()\n}\n\nfunc TestB(t *testing.T) {}'),
        ['-', '-', 'TestA', 'sub', 'sub', 'sub', 'sub', 'TestA', 'TestA', 'TestA', '-', '-', '-', '-', '-', 'TestB']);
    assert.deepEqual(at('vitest', 'a.test.ts', "describe('g', () => {\n  it('one', () => {\n    a();\n  }, 50);\n\n  it('two', () => {\n    b();\n  });\n});\nafter();"),
        ['g', 'one', 'one', 'one', 'g', 'two', 'two', 'two', 'g', '-']);
    assert.deepEqual(at('pytest', 'test_a.py', 'import x\n\n@mark.slow\ndef test_a(\n    fix,\n):\n    assert x\n\n    y()\n\n\nclass TestB:\n    def test_c(self):\n        pass\n'),
        ['-', '-', 'test_a', 'test_a', 'test_a', 'test_a', 'test_a', 'test_a', 'test_a', '-', '-', 'TestB', 'test_c', 'test_c', '-']);
});
