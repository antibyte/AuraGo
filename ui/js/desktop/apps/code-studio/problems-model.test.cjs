// Tests of the rows of the problem list and the lines of the output.
// Run: node --test ui/js/desktop/apps/code-studio/problems-model.test.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');

// package.json has "type": "module": run the UMD source in a vm with a fake module, like the other model tests.
const mod = { exports: {} };
vm.runInNewContext(fs.readFileSync(path.join(__dirname, 'problems-model.js'), 'utf8'), { module: mod, window: {} });
const model = mod.exports;
const json = value => JSON.parse(JSON.stringify(value));
const same = (a, b) => assert.deepEqual(json(a), json(b));

const ROOT = '/workspace';
const label = file => (file.startsWith(ROOT + '/') ? file.slice(ROOT.length + 1) : file === ROOT ? '' : file);
const problem = (file, line, message, more) => ({ file: file && `${ROOT}/${file}`, line, column: 1, severity: 'error', source: 'go', message, ...more });
const problems = [
    problem('web/orbit.ts', 3, 'Cannot find name', { severity: 'warning', source: 'typescript' }),
    problem('internal/store.go', 46, 'undefined: errrs'),
    problem('internal/store.go', 12, 'unused parameter', { severity: 'warning' }),
    problem('', 1, 'module is broken'),
    { ...problem('', 1, 'no toolchain'), file: ROOT, severity: 'info' }
];
const build = options => model.problemRows({ problems, label, ...options });
const shape = rows => rows.map(row => (row.kind === 'file' ? `[${row.name}:${row.count}]` : `${row.problem.line} ${row.problem.message}`));

test('one head for each file, the workspace first, problems in the order of the lines', () => {
    const { rows, shown } = build();
    same(shape(rows), ['[:2]', '1 module is broken', '1 no toolchain', '[internal/store.go:2]', '12 unused parameter', '46 undefined: errrs', '[web/orbit.ts:1]', '3 Cannot find name']);
    assert.equal(shown, 5);
    same(rows[3].counts, { error: 1, warning: 1, info: 0 });
    assert.equal(rows[3].path, '/workspace/internal/store.go');
    assert.equal(rows[0].path, '');
});

test('kinds, words and folded files', () => {
    same(shape(build({ hidden: new Set(['warning', 'info']) }).rows), ['[:1]', '1 module is broken', '[internal/store.go:1]', '46 undefined: errrs']);
    same(shape(build({ query: 'STORE undef' }).rows), ['[internal/store.go:1]', '46 undefined: errrs']);
    same(shape(build({ query: 'typescript' }).rows), ['[web/orbit.ts:1]', '3 Cannot find name']);
    const folded = build({ folded: new Set(['internal/store.go']) });
    same(shape(folded.rows), ['[:2]', '1 module is broken', '1 no toolchain', '[internal/store.go:2]', '[web/orbit.ts:1]', '3 Cannot find name']);
    assert.equal(folded.shown, 5);
    same(build({ query: 'nothing like it' }), { rows: [], shown: 0 });
});

test('the key of a problem survives new lines above it, and equal problems stay apart', () => {
    const keys = list => model.problemRows({ problems: list, label }).rows.map(row => row.key);
    const list = [problem('a.go', 5, 'x'), problem('a.go', 9, 'x'), problem('a.go', 7, 'y')];
    const moved = list.map(item => ({ ...item, line: item.line + 3 }));
    same(keys(list), keys(moved));
    assert.equal(new Set(keys(list)).size, 4);
});

test('five thousand problems are quick', () => {
    const many = Array.from({ length: 5000 }, (_, i) => problem(`dir${i % 90}/file${i % 700}.go`, i, `message ${i % 40}`));
    const from = performance.now();
    const { shown, rows } = model.problemRows({ problems: many, label, query: 'message' });
    assert.equal(shown, 5000);
    assert.equal(new Set(rows.map(row => row.key)).size, rows.length);
    assert.ok(performance.now() - from < 3000);
});

test('a mark covers code: the whole line without a column, one sign with one, never the indentation', () => {
    const line = '    return a / b  ';
    const marked = (problem, text = line) => { const at = model.markInLine(problem, text); return at && text.slice(...at); };
    assert.equal(marked({ column: 1, wholeLine: true }), 'return a / b');
    assert.equal(marked({ column: 1 }), 'return a / b');
    assert.equal(marked({ column: 12 }), 'a');
    assert.equal(marked({ column: 99 }), 'b');
    assert.equal(marked({ column: 1 }, 'x := 1'), 'x');
    assert.equal(marked({ column: 7 }, 'x := 1'), '1');
    assert.equal(marked({ column: 1 }, '   '), null);
});

test('counts by kind', () => same(model.countKinds(problems), { error: 2, warning: 2, info: 1 }));

test('output is plain text', () => {
    const esc = String.fromCharCode(27), bell = String.fromCharCode(7);
    same(model.outputLines(`${esc}[1;31merror${esc}[0m: x\r\n${esc}]0;title${bell}next\n\n`), ['error: x', 'next']);
    same(model.outputLines(`${esc}]8;;https://example.com${esc}\\words${esc}]8;;${esc}\\`), ['words']);
    same(model.outputLines('10%\r50%\r100%\ndone'), ['100%', 'done']);
    same(model.outputLines('a\n\n\tb\0'), ['a', '', '\tb']);
    same([model.outputLines(''), model.outputLines(null), model.outputLines('\n\n')], [[], [], []]);
});
