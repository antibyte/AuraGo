// The symbols of a file: the recorded answers of the real language servers (ui/testdata/code-studio-lsp, see README.md there)
// against what the scan of the outline finds in the same text.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');
const { pureModel } = require('./commands.fixture.cjs');
const { recorded } = require('./lsp-answers.fixture.cjs');

const MODEL = pureModel('symbols-model.js');
const plain = value => JSON.parse(JSON.stringify(value));
const state = import('@codemirror/state');
const MARKS = (() => {
    const mod = { exports: {} };
    vm.runInThisContext(`(function (module) {${fs.readFileSync(path.join(__dirname, 'marks-model.js'), 'utf8')}\n})`)(mod);
    return mod.exports;
})();

const source = fs.readFileSync(path.join(__dirname, 'outline.js'), 'utf8').replaceAll('\r\n', '\n');
const sandbox = { editorValue: tab => tab.text, languageForPath: () => '', stripCodeNoise: text => text.replace(/"[^"]*"|`[^`]*`|\/\/.*$/g, '') };
vm.createContext(sandbox);
vm.runInContext(source.slice(source.indexOf('    const JAVASCRIPT_RULES = ['), source.indexOf('\n    /* ---- The list ---- */')) + '\n;globalThis.scan = scanDocumentSymbols; globalThis.rows = outlineRows;', sandbox);

// The editor's own names of the languages, see EDITOR_LANGUAGES.
const EDITOR = { go: 'go', typescript: 'typescript', python: 'python', cpp: 'c', wasbas: 'wasbas' };
const fromServer = answers => plain(MODEL.symbolsFromAnswer(answers.documentSymbol, { language: answers.language, lineText: line => answers.text.split('\n')[line - 1] }));
const fromScan = answers => plain(MODEL.completeScan(sandbox.scan({ language: EDITOR[answers.language], text: answers.text }), { language: answers.language, lineText: line => answers.text.split('\n')[line - 1] }));
const short = symbols => symbols.map(symbol => '.'.repeat(symbol.level) + (symbol.sign || { function: 'f', class: 'C', type: 'T', variable: 'v', module: 'M' }[symbol.kind]) + ' ' + (symbol.container ? symbol.container + '/' : '') + symbol.name + ' ' + symbol.line + '-' + symbol.endLine);

test('gopls: a method belongs to its type, wherever it stands', () => {
    assert.deepEqual(short(fromServer(recorded('go'))), [
        'I Finder 7-10', '.f Finder/Get 8-8', '.f Finder/List 9-9', 'S Mirror 13-15', '.v Mirror/first 14-14', '.v Mirror/second 14-14',
        'f Mirror/Get 18-24', 'f Mirror/List 27-29', 'f Highest 32-44'
    ]);
});

test('TypeScript: in the order of the text, a constant with a function is a function, no nameless callbacks', () => {
    const symbols = fromServer(recorded('typescript'));
    assert.deepEqual(short(symbols).filter(row => !/radius|Kind\//.test(row)), [
        'I Shape 3-5', '.f Shape/area 4-4', 'C Ring 7-12', '.f Ring/constructor 8-8', '.f Ring/area 9-11', 'E Kind 14-14', 'f kindOf 16-16', 'f ringsFor 18-21', 'v total 23-23'
    ]);
});

test('Pyright: what a function declares for itself is no symbol of the file', () => {
    assert.deepEqual(short(fromServer(recorded('python'))), ['v SATELLITES 5-5', 'f seed 11-16']);
});

test('wasbas-lsp only knows where a function begins, so the end of a function is open', () => {
    const burn = fromServer(recorded('wasbas')).find(symbol => symbol.name === 'Burn');
    assert.equal(burn.line, 10);
    assert.equal(burn.endLine, 0);
});

for (const language of Object.keys(EDITOR)) {
    test(`${language}: the rows above the functions stand in the same lines before and after the server answers`, () => {
        const answers = recorded(language);
        const counted = symbols => symbols.filter(symbol => symbol.counted).map(symbol => `${symbol.line}:${symbol.column} ${symbol.container}/${symbol.name}`);
        assert.deepEqual(counted(fromScan(answers)), counted(fromServer(answers)));
    });

    test(`${language}: the server only adds rows to the outline, so folding and choice stay`, () => {
        const answers = recorded(language);
        const keys = symbols => Array.from(sandbox.rows(symbols, EDITOR[language]), row => row.key);
        const server = keys(fromServer(answers));
        assert.deepEqual(keys(fromScan(answers)).filter(key => !server.includes(key)), []);
    });
}

test('callbacks: a test keeps what it is called, others only give their content', () => {
    const range = (from, to) => ({ start: { line: from, character: 0 }, end: { line: to, character: 30 } });
    const item = (name, kind, from, to, children = []) => ({ name, kind, range: range(from, to), selectionRange: range(from, from), children });
    const lines = ['describe("Store", () => {', '  it("puts", () => {', '    const a = 1;', '  });', '});', 'list.map(x => {', '  function inner() {}', '});'];
    const symbols = MODEL.symbolsFromAnswer([
        item('list.map() callback', 12, 5, 7, [item('inner', 12, 6, 6)]),
        item('describe("Store") callback', 12, 0, 4, [item('it("puts") callback', 12, 1, 3, [item('a', 14, 2, 2)])])
    ], { language: 'typescript', lineText: line => lines[line - 1] });
    assert.deepEqual(short(plain(symbols)), ['f describe("Store") 1-5', '.f it("puts") 2-4', 'f inner 7-7']);
    assert.deepEqual(plain(symbols.map(symbol => symbol.counted)), [false, false, false]);
});

test('a flat list becomes a tree, and nonsense becomes nothing', () => {
    const at = (from, to) => ({ uri: 'file:///workspace/a.go', range: { start: { line: from, character: 0 }, end: { line: to, character: 1 } } });
    const flat = [{ name: 'put', kind: 6, containerName: 'Store', location: at(2, 3) }, { name: 'Store', kind: 5, location: at(0, 5) }];
    assert.deepEqual(short(plain(MODEL.symbolsFromAnswer(flat, { language: 'python', lineText: () => '' }))), ['C Store 1-6', '.f Store/put 3-4']);
    for (const answer of [null, undefined, {}, [null], [{ name: 'x' }], [{ name: 'x', kind: 12, range: {} }]]) assert.equal(MODEL.symbolsFromAnswer(answer, { language: 'go', lineText: () => '' }).length, 0);
});

test('the letter of a type in the workspace: gopls calls a named number a class', () => {
    assert.deepEqual(plain(MODEL.signOfKind(5, 'go')), ['type', '']);
    assert.deepEqual(plain(MODEL.signOfKind(5, 'cpp')), ['class', '']);
    assert.deepEqual(plain(MODEL.signOfKind(11, 'typescript')), ['type', 'I']);
    assert.deepEqual(plain(MODEL.signOfKind(99, 'go')), ['variable', '']);
});

test('a name is found as a whole word, the nearest place first', () => {
    assert.equal(MODEL.placeOfName('func Put(PutAll Put)', 'Put', 5), 5);
    assert.equal(MODEL.placeOfName('func Put(PutAll Put)', 'Put', 15), 16);
    assert.equal(MODEL.placeOfName('func PutAll()', 'Put', 5), -1);
    assert.equal(MODEL.placeOfName('it("puts", go)', 'it("puts")', 0), -1);
});

// Edits the text of the Go file and moves its symbols along, as symbols.js does.
async function edited(changes) {
    const { EditorState } = await state;
    const answers = recorded('go');
    const editor = EditorState.create({ doc: answers.text });
    const transaction = editor.update({ changes: changes(answers.text) });
    const before = fromServer(answers).map(symbol => Object.assign(symbol, { toLine: Math.max(symbol.line, symbol.endLine) }));
    const moved = MARKS.moveMarks(before, MARKS.lineSteps(transaction.changes, editor.doc)).marks;
    const kept = MODEL.afterEdit(before, moved, line => transaction.newDoc.line(line).text);
    return kept && short(plain(kept)).filter(row => !row.startsWith('.'));
}

test('an edit moves the symbols with their lines', async () => {
    assert.deepEqual(await edited(text => ({ from: 0, insert: '// one\n// two\n' })), ['I Finder 9-12', 'S Mirror 15-17', 'f Mirror/Get 20-26', 'f Mirror/List 29-31', 'f Highest 34-46']);
    assert.deepEqual(await edited(text => ({ from: text.indexOf('{', text.indexOf('func (m *Mirror) Get')) + 1, insert: '\n\tcheck()' })), ['I Finder 7-10', 'S Mirror 13-15', 'f Mirror/Get 18-25', 'f Mirror/List 28-30', 'f Highest 33-45']);
});

test('a symbol goes when its name goes, and all of them when it is another text', async () => {
    const renamed = await edited(text => ({ from: text.indexOf('Highest('), to: text.indexOf('Highest(') + 7, insert: 'Farthest' }));
    assert.deepEqual(renamed, ['I Finder 7-10', 'S Mirror 13-15', 'f Mirror/Get 18-24', 'f Mirror/List 27-29']);
    assert.equal(await edited(text => ({ from: 0, to: text.length, insert: 'package other\n' })), null);
});
