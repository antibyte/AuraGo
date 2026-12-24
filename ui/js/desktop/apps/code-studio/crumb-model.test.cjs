const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const vm = require('node:vm');
const test = require('node:test');

// package.json has "type": "module": run the UMD source in a vm with a fake module, like document-model.test.cjs.
const mod = { exports: {} };
vm.runInNewContext(fs.readFileSync(path.join(__dirname, 'crumb-model.js'), 'utf8'), { module: mod });
const { symbolsAt } = mod.exports;

// The real grammars of the editor. The caret is at the mark |.
const bundle = import(pathToFileURL(path.join(__dirname, '../../../vendor/codemirror-bundle.esm.js')).href);

async function crumbs(language, marked, options) {
    const cm = await bundle;
    const at = marked.indexOf('|');
    const doc = marked.replace('|', '');
    const state = cm.EditorState.create({ doc, extensions: [cm[language](options)] });
    const tree = cm.ensureSyntaxTree(state, doc.length, 5000);
    return Array.from(symbolsAt(tree.resolveInner(at, -1), (from, to) => state.sliceDoc(from, to)));
}

const names = async (...args) => (await crumbs(...args)).map(symbol => symbol.name).join(' > ');

test('a Go method shows its type first', async () => {
    const code = 'package a\n\nfunc (s *Store) Put(x int) {\n\tcall(|x)\n}\n';
    assert.deepEqual((await crumbs('go', code)).map(({ name, kind }) => [name, kind]), [['Store', 'type'], ['Put', 'function']]);
    assert.equal(await names('go', 'package a\nfunc (m Map[K, V]) Len() int { return |0 }\n'), 'Map > Len');
    assert.equal(await names('go', 'package a\ntype Store struct {\n\tmu| int\n}\n'), 'Store');
    assert.equal(await names('go', 'package a\nfunc Open() *Store { return &Store{sa|ts: nil} }\n'), 'Open');
    assert.equal(await names('go', 'package a\nfunc Open() {}\n\n|\n'), '', 'between two functions there is no symbol');
});

test('classes, functions and stored functions of the other languages', async () => {
    assert.equal(await names('javascript', 'export class A extends B { run(x) { return |1 } }', { typescript: true }), 'A > run');
    assert.equal(await names('javascript', 'export const load = async (a) => { const b = |a; }'), 'load', 'a local variable is no place');
    assert.equal(await names('javascript', 'const api = { get() { |x() }, put: function () {} }'), 'get');
    assert.equal(await names('javascript', 'function a() { open({ title: "x|" }); }'), 'a');
    assert.equal(await names('python', 'class A:\n  def run(self):\n    pas|s\n'), 'A > run');
    assert.equal(await names('rust', 'impl Shape for Circle { fn area(&self) { a(|); } }'), 'Circle > area');
    assert.equal(await names('cpp', 'namespace n { class A { int run(int a) { return |1; } }; }'), 'n > A > run');
    assert.equal(await names('cpp', 'int *find(int a) { return |0; }'), 'find');
    assert.equal(await names('java', 'class A { void run() { go(|); } }'), 'A > run');
    assert.equal(await names('php', '<?php class A { function run() { go(|); } }'), 'A > run');
});

test('data and markup show the way to the caret', async () => {
    assert.equal(await names('json', '{"scripts":{"build":"go bu|ild"}}'), 'scripts > build');
    assert.equal(await names('yaml', 'jobs:\n  test:\n    runs-on: ubu|ntu\n'), 'jobs > test > runs-on');
    assert.equal(await names('css', '@media (width < 9px) {\n  .a, .b { color: r|ed }\n}'), '@media (width < 9px) > .a, .b');
    assert.equal(await names('html', '<main id="x"><p class="a">te|xt</p></main>'), 'main > p');
});
