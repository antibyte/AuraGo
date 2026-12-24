const assert = require('node:assert/strict');
const cp = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { pureModel } = require('./commands.fixture.cjs');

const MODEL = pureModel('project-index-model.js');
const SYMBOLS = pureModel('symbols-model.js');
const SIGNS = { containerOf: SYMBOLS.receiverOf, signOf: line => (/\bstruct\b/.test(line) ? 'S' : '') };
const plain = value => JSON.parse(JSON.stringify(value));

test('the answer: folders, deleted files, submodules and quoted names', () => {
    const output = ['Welcome to the server', '//index 1', '//in .', './notes/todo.md', './top level.txt', '//in ./shop', 'src/app.ts', 'src/old.ts', 'third', 'inner/', '"src/say \\"hi\\" \\\\ now.ts"', '"src/new\\nline.ts"', 'src/ümlaut.ts',
        '//gone', 'src/old.ts', 'third', '//in ./shop/inner', 'deep.go', '//gone', '//in ./broken', './file.txt', '//end', 'not a name'].join('\n') + '\n';
    assert.deepEqual(plain(MODEL.readIndex(output)), {
        paths: ['notes/todo.md', 'top level.txt', 'shop/src/app.ts', 'shop/src/say "hi" \\ now.ts', 'shop/src/ümlaut.ts', 'shop/inner/deep.go', 'broken/file.txt'],
        repositories: ['shop', 'shop/inner'], partial: false
    });
    assert.equal(MODEL.readIndex(output.replaceAll('\n', '\r\n')).paths.length, 7);
});

test('an answer that is cut off keeps its whole names, a foreign one is refused', () => {
    assert.deepEqual(plain(MODEL.readIndex('//index 1\n//in .\n./a.go\n./b.g')), { paths: ['a.go'], repositories: [], partial: true });
    assert.deepEqual(plain(MODEL.readIndex('//index 1\n//end\n')), { paths: [], repositories: [], partial: false });
    for (const text of ['', 'hello from code studio\n', 'sh: syntax error\n', null]) assert.equal(MODEL.readIndex(text), null);
});

test('reading in steps gives the same list', () => {
    const output = '//index 1\n//in .\n' + Array.from({ length: 1000 }, (_, i) => `./dir${i % 7}/file${i}.ts`).join('\n') + '\n//end\n';
    const reader = MODEL.indexReader(output);
    let steps = 0;
    while (!reader.read(64)) steps += 1;
    assert.ok(steps > 10);
    assert.deepEqual(plain(reader.result()), plain(MODEL.readIndex(output)));
    assert.equal(reader.result().paths.length, 1000);
});

const shell = () => (cp.spawnSync('sh', ['-c', 'command -v git && command -v find'], { encoding: 'utf8' }).stdout || '').trim().split('\n').length === 2;

test('the script lists a real workspace with two repositories', { skip: shell() ? false : 'no sh with git and find here' }, () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cs-index-'));
    const write = (name, text = 'x') => { fs.mkdirSync(path.dirname(path.join(root, name)), { recursive: true }); fs.writeFileSync(path.join(root, name), text); };
    const git = (folder, ...args) => cp.execFileSync('git', ['-c', 'user.name=test', '-c', 'user.email=test@example.invalid', '-c', 'commit.gpgsign=false', ...args], { cwd: path.join(root, folder), stdio: 'ignore' });
    try {
        ['notes/todo.md', 'notes/build/kept.txt', 'tools/node_modules/x/index.js', 'shop/src/app.ts', 'shop/src/old.ts', 'shop/dist/app.js', 'shop/inner/deep.go'].forEach(name => write(name));
        write('shop/.gitignore', 'dist/\n');
        git('shop', 'init', '-q');
        git('shop', 'add', '.gitignore', 'src');
        git('shop', 'commit', '-qm', 'first');
        fs.rmSync(path.join(root, 'shop/src/old.ts'));
        write('shop/src/new.ts');
        git('shop/inner', 'init', '-q');
        const run = script => cp.spawnSync('sh', ['-c', script], { cwd: root, encoding: 'utf8' }).stdout;
        const index = MODEL.readIndex(run(MODEL.indexScript()));
        assert.deepEqual(plain(index.paths).sort(), ['notes/build/kept.txt', 'notes/todo.md', 'shop/.gitignore', 'shop/inner/deep.go', 'shop/src/app.ts', 'shop/src/new.ts']);
        assert.deepEqual(plain(index.repositories), ['shop', 'shop/inner']);
        assert.equal(index.partial, false);
        assert.equal(MODEL.readIndex(run(MODEL.indexScript(4))).partial, true);
    } finally {
        fs.rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    }
});

/* ---- Symbols ---- */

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
