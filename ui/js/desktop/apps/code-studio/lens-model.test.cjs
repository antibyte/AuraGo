// Run: node --test ui/js/desktop/apps/code-studio/lens-model.test.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');

const mod = { exports: {} };
vm.runInThisContext(`(function (module) {${fs.readFileSync(path.join(__dirname, 'lens-model.js'), 'utf8')}\n})`)(mod);
const { mergeLenses, lensFace, indentColumns } = mod.exports;

test('rows of several providers become one per line, in their order', () => {
    const rows = mergeLenses([
        { id: 'refs', rows: [{ line: 9, items: [{ text: '2 references' }] }, { line: 3, items: [] }] },
        { id: 'test', rows: [{ line: 9, items: [{ text: 'Run' }, { text: '' }, null] }, { line: 0, items: [{ text: 'x' }] }, { line: 12, items: [{ text: 'x' }] }, null] },
        { id: 'broken', rows: 'nothing' }
    ], 10);
    assert.deepEqual(rows.map(({ line, toLine, items }) => [line, toLine, items.map(item => `${item.provider}:${item.text}`)]), [[3, 3, []], [9, 9, ['refs:2 references', 'test:Run']]]);
});

test('a row is drawn again only when it looks different', () => {
    const face = (item, indent = 0) => lensFace([{ text: 'Run', ...item }], indent);
    assert.equal(face({ run: () => 1, provider: 'a' }), face({ run: () => 2, provider: 'b' }));
    for (const other of [face({}), face({ run() {}, tone: 'danger' }), face({ run() {}, title: 'x' }), face({ run() {} }, 4)]) assert.notEqual(face({ run() {} }), other);
});

test('a row begins above the first letter of its line', () => {
    assert.deepEqual([['\t\tx', 4], ['  \tx', 4], ['   x', 4], ['x', 4], ['   ', 4], ['\tx', 8]].map(([text, size]) => indentColumns(text, size)), [8, 4, 3, 0, 0, 8]);
});
