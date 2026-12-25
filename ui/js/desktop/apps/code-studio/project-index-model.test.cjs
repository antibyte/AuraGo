const assert = require('node:assert/strict');
const cp = require('node:child_process');
const test = require('node:test');
const { pureModel } = require('./commands.fixture.cjs');

const MODEL = pureModel('project-index-model.js');
const SYMBOLS = pureModel('symbols-model.js');
const SIGNS = { containerOf: SYMBOLS.receiverOf, signOf: line => (/\bstruct\b/.test(line) ? 'S' : '') };
const plain = value => JSON.parse(JSON.stringify(value));

const shell = () => (cp.spawnSync('sh', ['-c', 'command -v grep'], { encoding: 'utf8' }).stdout || '').trim() !== '';

const LINES = {
    'a.go': ['func (s *Store) Put(sat Satellite) {', 'func PutAll(', 'type Output struct {', '\ts.Put(x)', '\treturn put(x)', '// func to put things'],
    'a.ts': ['export async function putItem(', 'const input = 3', 'class InputField {', 'item.put(3)'],
    'a.py': ['    def put(self):', 'async def put_all():'],
    'a.c': ['static int put_char(int c)', '    put_char(c);']
};

test('the pattern finds definitions and no calls, with and without all letters in a row', { skip: shell() ? false : 'no grep here' }, () => {
    const grep = pattern => Object.fromEntries(Object.entries(LINES).map(([name, lines]) => [name,
        cp.spawnSync('grep', ['-n', '-i', '-E', '-e', pattern], { input: lines.join('\n') + '\n', encoding: 'utf8' }).stdout.trim().split('\n').filter(Boolean).map(line => Number(line.split(':')[0]))]));
    assert.deepEqual(grep(MODEL.symbolPattern('put')), { 'a.go': [1, 2, 3], 'a.ts': [1, 2, 3], 'a.py': [1, 2], 'a.c': [1] });
    assert.deepEqual(grep(MODEL.symbolPattern('Store.Put'))['a.go'], [1, 2, 3]);
    assert.deepEqual(grep(MODEL.symbolPattern('pta', true)), { 'a.go': [2], 'a.ts': [], 'a.py': [2], 'a.c': [1] });
    for (const text of ['', 'p', '..', '((', '*']) assert.equal(MODEL.symbolPattern(text), '');
    assert.ok(!/[(]{2}|\$(?!\])/.test(MODEL.symbolPattern('$el').replaceAll('_$]', '').replaceAll('[$]', '')));
});

test('a hit becomes a symbol only by the rules of its language', () => {
    const rules = [{ kind: 'function', regex: /^\s*func\s+(?:\([^)]*\)\s*)?([A-Za-z_][\w]*)/ }, { kind: 'type', regex: /^\s*type\s+([A-Za-z_][\w]*)/ }];
    const hits = LINES['a.go'].map((preview, line) => ({ path: '/workspace/a.go', line: line + 1, preview }));
    assert.deepEqual(plain(MODEL.symbolsFromHits(hits, () => rules, SIGNS)).map(symbol => [symbol.container, symbol.name, symbol.kind, symbol.line, symbol.column]), [
        ['Store', 'Put', 'function', 1, 17], ['', 'PutAll', 'function', 2, 6], ['', 'Output', 'type', 3, 6]
    ]);
    assert.deepEqual(plain(MODEL.symbolsFromHits(hits, () => null, SIGNS)), []);
    assert.deepEqual(plain(MODEL.symbolsFromHits(undefined, () => rules, SIGNS)), []);
});

test('the answer of a language server', () => {
    const at = (line, character) => ({ start: { line, character }, end: { line, character } });
    const list = [
        { name: 'Store.Put', kind: 6, containerName: 'example.com/orbit/internal/store', location: { uri: 'file:///workspace/a.go', range: at(41, 16) } },
        { name: 'putItem(id)', kind: 12, location: { uri: 'file:///workspace/a.ts', range: at(0, 0) } },
        { name: 'outside', kind: 12, location: { uri: 'file:///usr/lib/x.go', range: at(0, 0) } }
    ];
    const symbols = MODEL.symbolsFromServer(list, uri => (uri.startsWith('file:///workspace/') ? uri.slice(7) : ''), kind => SYMBOLS.signOfKind(kind, 'go'));
    assert.deepEqual(plain(symbols), [
        { name: 'Put', kind: 'function', sign: '', container: 'Store', path: '/workspace/a.go', line: 42, column: 17 },
        { name: 'putItem', kind: 'function', sign: '', container: '', path: '/workspace/a.ts', line: 1, column: 1 }
    ]);
    assert.deepEqual(plain(MODEL.symbolsFromServer(null, () => '', () => ['', ''])), []);
    assert.equal(MODEL.mergeSymbols(symbols, symbols).length, 2);
});
