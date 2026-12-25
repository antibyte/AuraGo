const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');
const { pureModel } = require('./commands.fixture.cjs');

const mod = { exports: {} };
vm.runInThisContext(`(function (module) {${fs.readFileSync(path.join(__dirname, 'fix-model.js'), 'utf8')}\n})`)(mod);
const M = mod.exports;
const docOf = text => {
    const lines = text.split('\n');
    return { lineText: line => lines[line - 1], lines: lines.length };
};

test('a long output keeps how it began and how it ended, in whole lines', () => {
    const line = index => `line ${index} ${'x'.repeat(40)}`;
    const text = Array.from({ length: 2000 }, (_, index) => line(index + 1)).join('\n');
    let told = 0;
    const lines = M.excerpt(text, count => { told = count; return `[${count} lines]`; }).split('\n');
    const gap = lines.indexOf(`[${told} lines]`);
    assert.equal(lines[0], line(1));
    assert.equal(lines.at(-1), line(2000));
    assert.equal(gap + told + (lines.length - gap - 1), 2000, 'nothing is counted twice or not at all');
    assert.equal(lines[gap - 1], line(gap));
    assert.ok(lines.slice(0, gap).join('\n').length <= 2000 && lines.slice(gap + 1).join('\n').length <= 10000);
    assert.equal(M.excerpt('short\n', () => assert.fail()), 'short\n');
});

test('a line that is too long is cut in itself, and never through a character', () => {
    const cut = M.excerpt('a' + '\u{1F680}'.repeat(9000), count => `[${count}]`);
    assert.ok(!/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/.test(cut));
    assert.ok(cut.length < 12100 && cut.includes('\n[1]\n'));
    const words = M.excerpt('x '.repeat(3000) + 'TOKEN=' + 'half '.repeat(3000), () => '');
    assert.match(words.split('\n')[2], /^half half/, 'the end begins with a whole word');
    // The reason stands at the end, whatever is before it.
    assert.ok(M.excerpt('y'.repeat(50000) + '\nFAIL', () => '').endsWith('\nFAIL'));
});

const GO = `package store

type Store struct {
\tsats map[string]Satellite
}

func (s *Store) Put(sat Satellite) {
\tif sat.ID == "" {
\t\treturn
\t} else {
\t\ts.sats[sat.ID] = sta
\t}
}

func other() {}`;

test('a block ends where its indentation says so', () => {
    const { lineText, lines } = docOf(GO);
    assert.equal(M.blockEnd(lineText, 7, lines), 13);
    assert.equal(M.blockEnd(lineText, 8, lines), 12, 'the else belongs to it');
    assert.equal(M.blockEnd(lineText, 15, lines), 15);
    const python = docOf('def one():\n    a = 1\n\n    return a\n\ndef two():\n    pass');
    assert.equal(M.blockEnd(python.lineText, 1, python.lines), 4);
    const allman = docOf('void f()\n{\n    g();\n}\nvoid h()\n{\n}');
    assert.equal(M.blockEnd(allman.lineText, 1, allman.lines), 4);
    const wrapped = docOf('func f(\n\ta int,\n) error {\n\treturn nil\n}\nfunc g() {}');
    assert.equal(M.blockEnd(wrapped.lineText, 1, wrapped.lines), 5);
});

test('a problem is solved in the function around it when that is short, else in its own lines', () => {
    const doc = docOf(GO);
    const symbols = [{ kind: 'type', line: 3, endLine: 5 }, { kind: 'function', line: 7, endLine: 0 }, { kind: 'variable', line: 11, endLine: 0 }, { kind: 'function', line: 15, endLine: 15 }];
    assert.deepEqual(M.fixRange([{ line: 11 }], symbols, doc), { from: 7, to: 13 });
    assert.deepEqual(M.fixRange([{ line: 4 }], symbols, doc), { from: 3, to: 5 });
    assert.deepEqual(M.fixRange([{ line: 6 }], symbols, doc), { from: 6, to: 6 });
    assert.deepEqual(M.fixRange([{ line: 2, endLine: 4, endColumn: 1 }], symbols, doc), { from: 2, to: 3 }, 'the end of the range is not a line of it');
    assert.deepEqual(M.fixRange([{ line: 900 }], [], doc), { from: 15, to: 15 }, 'a check that is older than the text');
    // A class of 80 lines is too much, its method is not.
    const long = { lineText: () => '    x', lines: 100 };
    assert.deepEqual(M.fixRange([{ line: 50 }], [{ kind: 'class', line: 10, endLine: 90 }, { kind: 'function', line: 45, endLine: 60 }, { kind: 'function', line: 48, endLine: 52 }], long), { from: 45, to: 60 });
});

test('the worst problems go along, each once, in the order of the file', () => {
    const problem = (line, severity, message = 'm' + line) => ({ file: '/workspace/a.go', line, severity, message });
    const list = [problem(9, 'warning'), problem(3, 'error'), problem(3, 'error'), problem(1, 'info')];
    assert.deepEqual(M.chooseProblems(list), { problems: [list[1], list[0]], left: 0 });
    assert.deepEqual(M.chooseProblems([problem(1, 'info')]).problems.length, 1, 'hints only when there is nothing else');
    const many = M.chooseProblems([...Array.from({ length: 30 }, (_, index) => problem(index + 1, 'warning')), problem(99, 'error')]);
    assert.equal(many.problems.length, 20);
    assert.equal(many.problems.at(-1).line, 99);
    assert.equal(many.left, 11);
});

test('an attachment names its place, and 20 of them fit into what the server takes', () => {
    assert.deepEqual(M.problemAttachment({ file: '/workspace/a/b.go', line: 4, message: 'undefined: x', source: 'gopls' }, '/workspace'),
        { kind: 'problem', path: '/workspace/a/b.go', from: 4, to: 4, label: 'b.go:4', text: 'undefined: x (gopls)' });
    assert.deepEqual(M.problemAttachment({ file: '/workspace', line: 1, message: 'no module', source: 'go build' }, '/workspace'), { kind: 'problem', label: 'go build', text: 'no module (go build)' });
    const long = M.problemAttachment({ file: '/workspace/a.ts', line: 1, message: '\u20ac'.repeat(5000), source: 'tsc' }, '/workspace').text;
    assert.ok(Buffer.byteLength(long) * 20 < 64 * 1024);
});

test('a report goes along in pieces that the server takes whole', () => {
    const report = (message, line = 1) => ({ line, message, source: 'tsc' });
    assert.deepEqual(M.reportsOf([report('undefined: x\n\tsee  y')]), [report('undefined: x see y')], 'one line of each');
    assert.deepEqual(M.reportsOf([report(''), report('  \n')]), []);
    const words = Array.from({ length: 130 }, (_, index) => 'word' + index).join(' ');
    const pieces = M.reportsOf([report(words, 7)]);
    assert.ok(pieces.length > 1 && pieces.length <= 5 && pieces.every(({ line, message }) => line === 7 && Array.from(message).length <= 300));
    assert.equal(pieces.map(({ message }) => message).join(' '), words, 'nothing is lost and no word is cut');
    // Twenty of them at most, and every problem has its say before one of them has more.
    const many = M.reportsOf(Array.from({ length: 19 }, (_, index) => report('x'.repeat(2000), index + 1)));
    assert.equal(many.length, 20);
    assert.equal(new Set(many.map(({ line }) => line)).size, 19);
});

test('a password that a program has printed does not go along', () => {
    const read = name => fs.readFileSync(path.join(__dirname, name), 'utf8').replace(/\r\n/g, '\n');
    const DEBUG_VALUES = pureModel('debug-variables-model.js');
    const sent = [];
    const inside = vm.createContext({
        window: { CodeStudioFixModel: M, CodeStudioProblemsModel: pureModel('problems-model.js'), CodeStudioTaskPath: {} }, DEBUG_VALUES, WORKSPACE_ROOT: '/workspace',
        tr: (_, text) => text, searchResultLabel: name => name, registerEditorExtension() {}, on() {}, aiState: () => ({ available: true }), askAura: task => { sent.push(JSON.stringify(task)); }
    });
    const secretsOfEntry = /^    function secretsOfEntry.*?^    }/ms.exec(read('run-control.js'))[0];
    vm.runInContext(`${read('fix-actions.js')}\n${secretsOfEntry}\nObject.assign(globalThis, { fixRun, fixTest, problemForAura });`, inside);
    const printed = "it can't connect\nDB_PASSWORD=sunflower-field\nuser violet-7 is unknown";
    const env = { DB_PASS: 'violet-7', API_TOKEN: 'violet-7-meadow', PORT: '8080', MODE: 'production', PIN: '' };
    assert.deepEqual([...inside.secretsOfEntry({ env })], ['violet-7-meadow', 'violet-7'], 'the longer one first: it contains the other');
    assert.equal(inside.secretsOfEntry(null).length, 0);
    inside.fixRun({ command: 'TOKEN=sunflower-field ./connect --as violet-7', cwd: '/workspace', exitCode: 1, output: printed, secrets: ['violet-7'] });
    inside.fixTest({ name: 'TestLogin', path: '/workspace/a_test.go', line: 3, message: printed, output: printed });
    inside.askAura(inside.problemForAura({ file: '/workspace/a.go', line: 1, message: printed, source: 'go vet' }));
    assert.equal(sent.length, 3);
    sent.forEach(task => assert.ok(task.includes("it can't connect") && task.includes(`DB_PASSWORD=${DEBUG_VALUES.COVER}`) && !task.includes('sunflower'), task));
    assert.ok(!sent[0].includes('violet') && sent[0].includes('./connect'), sent[0]);
});
