// The numbers of references above the functions, with the recorded answers of the real servers (ui/testdata/code-studio-lsp).
const assert = require('node:assert/strict');
const test = require('node:test');
const { pureModel } = require('./commands.fixture.cjs');
const { recorded } = require('./lsp-answers.fixture.cjs');

const MODEL = pureModel('lsp-counts-model.js');
const SYMBOLS = pureModel('symbols-model.js');
const plain = value => JSON.parse(JSON.stringify(value));
const inWorkspace = uri => uri.startsWith('file:///workspace/');
const symbolsOf = answers => SYMBOLS.symbolsFromAnswer(answers.documentSymbol, { language: answers.language, lineText: line => answers.text.split('\n')[line - 1] });

test('a number belongs to the name, not to the line', () => {
    const symbols = symbolsOf(recorded('go'));
    const keys = MODEL.countedSymbols(symbols).map(({ key }) => key);
    assert.deepEqual(plain(keys), ['/type/Finder/1', '/type/Mirror/1', 'Mirror/function/Get/1', 'Mirror/function/List/1', '/function/Highest/1']);
    const lower = symbols.map(symbol => Object.assign({}, symbol, { line: symbol.line + 40 }));
    assert.deepEqual(plain(MODEL.countedSymbols(lower).map(({ key }) => key)), plain(keys));
    const twice = [{ name: 'a', kind: 'function', counted: true }, { name: 'a', kind: 'function', counted: true }, { name: 'b', kind: 'function', counted: false }];
    assert.deepEqual(plain(MODEL.countedSymbols(twice).map(({ key }) => key)), ['/function/a/1', '/function/a/2']);
});

test('what others call has no number: main, tests, constructors, special methods', () => {
    const names = (language, list) => plain(SYMBOLS.symbolsFromAnswer(list.map((name, line) => ({
        name, kind: 12, range: { start: { line, character: 0 }, end: { line, character: 80 } }, selectionRange: { start: { line, character: 5 }, end: { line, character: 9 } }
    })), { language, lineText: () => '' }).filter(symbol => symbol.counted).map(symbol => symbol.name));
    assert.deepEqual(names('go', ['main', 'init', 'TestPutGet', 'Test', 'ExampleStore', 'Testify', 'mainLoop']), ['Testify', 'mainLoop']);
    assert.deepEqual(names('python', ['main', 'test_put', '__str__', '__init__', 'tests']), ['tests']);
    assert.deepEqual(names('typescript', ['main', 'constructor']), ['main']);
});

test('only what is on screen is asked, in both editors of a file', () => {
    const entries = Array.from({ length: 100 }, (_, i) => ({ key: String(i), symbol: { line: i * 10 + 1 } }));
    const lines = screens => plain(MODEL.onScreen(entries, screens).map(({ symbol }) => symbol.line));
    assert.deepEqual(lines([[11, 40]]), [11, 21, 31]);
    assert.deepEqual(lines([[11, 20], [901, 920]]), [11, 901, 911]);
    assert.deepEqual(lines([]), []);
    assert.equal(lines([[1, 1000]]).length, 40);
});

test('each place counts once, and those outside of the workspace not at all', () => {
    for (const [language, count] of [['go', 2], ['typescript', 1], ['python', 1], ['cpp', 2], ['wasbas', 2]]) assert.equal(MODEL.countPlaces(recorded(language).references, inWorkspace), count, language);
    const at = (uri, line) => ({ uri, range: { start: { line, character: 1 }, end: { line, character: 4 } } });
    assert.equal(MODEL.countPlaces([at('file:///workspace/a.go', 1), at('file:///workspace/a.go', 1), at('file:///usr/x.go', 1), null, {}], inWorkspace), 1);
    assert.equal(MODEL.countPlaces(null, inWorkspace), 0);
});

test('two timeouts in a row are enough, one answer between them starts again', () => {
    assert.ok(!MODEL.isPaused(MODEL.afterAnswer(0, true)));
    assert.ok(MODEL.isPaused(MODEL.afterAnswer(1, true)));
    assert.ok(!MODEL.isPaused(MODEL.afterAnswer(MODEL.afterAnswer(1, false), true)));
});
