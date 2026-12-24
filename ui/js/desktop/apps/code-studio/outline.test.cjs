// The outline without its list: which symbols of a file become rows, and the headings of a Markdown text. outline.js is a part
// of the bundle and not a module, so the functions are read from the source, like the rules in outline-wasbas.test.cjs.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');

const source = fs.readFileSync(path.join(__dirname, 'outline.js'), 'utf8').replaceAll('\r\n', '\n');
const start = source.indexOf('    const JAVASCRIPT_RULES = [');
const end = source.indexOf('\n    /* ---- The list ---- */', start);
assert.ok(start >= 0 && end > start, 'outline.js must hold its rules and scanners in front of the list');
const sandbox = {
    editorValue: tab => tab.text,
    languageForPath: () => '',
    stripCodeNoise: text => text.replace(/"[^"]*"|`[^`]*`|\/\/.*$/g, '')
};
vm.createContext(sandbox);
vm.runInContext(source.slice(start, end) + '\n;globalThis.scan = scanDocumentSymbols; globalThis.rows = outlineRows;', sandbox, { filename: 'outline.js' });
const outline = (language, lines) => JSON.parse(JSON.stringify(sandbox.rows(sandbox.scan({ language, text: lines.join('\n') }), language)))
    .map(row => '.'.repeat(row.depth) + (row.symbol.sign || { function: 'f', class: 'C', type: 'T', variable: 'v', heading: '#' }[row.symbol.kind]) + ' ' + row.symbol.name + ' ' + row.symbol.line);

test('a Go file shows its types and functions, not what is declared inside of them', () => {
    assert.deepEqual(outline('go', ['package store', 'var ErrNotFound = errors.New("x")', 'type Satellite struct {', '\tID string', '}', 'type Finder interface {', '}', 'func (s *Store) Put(x Satellite) {', '\tvar seen = 1', '}', 'func Open() {}']),
        ['v ErrNotFound 2', 'S Satellite 3', 'I Finder 6', 'f Put 8', 'f Open 11']);
});

test('the methods of a class stand below it', () => {
    assert.deepEqual(outline('python', ['class Store:', '    def put(self):', '        pass', '', 'def main():', '    pass']), ['C Store 1', '.f put 2', 'f main 5']);
});

test('two rows of the same name keep different keys, and a line above changes none', () => {
    const keys = lines => sandbox.rows(sandbox.scan({ language: 'go', text: lines.join('\n') }), 'go').map(row => row.key);
    const before = keys(['func a() {}', 'func a() {}']);
    assert.equal(new Set(before).size, 2);
    assert.deepEqual(Array.from(keys(['', 'func a() {}', 'func a() {}'])), Array.from(before));
});

test('the headings of a Markdown text are its outline, code blocks are not', () => {
    assert.deepEqual(outline('markdown', ['# Orbit', 'Text', '## Run `orbit` ##', '```sh', '# a comment', '```', '~~~', '```', '# no heading', '~~~', '### [Deep](x.md)', '#hashtag', '## ', '# End']),
        ['# Orbit 1', '.# Run orbit 3', '..# Deep 11', '# End 14']);
});
