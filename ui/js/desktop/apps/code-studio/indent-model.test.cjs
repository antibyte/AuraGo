// Tests for indent-model.js. Run: node --test ui/js/desktop/apps/code-studio/indent-model.test.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');

const mod = { exports: {} };
vm.runInThisContext(`(function (module) {${fs.readFileSync(path.join(__dirname, 'indent-model.js'), 'utf8')}\n})`)(mod);
const { indentWidth, indentLevels, caretBlock, guideRuns, guideShape } = mod.exports;

const levelsOf = (source, options = {}) => {
    const lines = source.split('\n');
    return indentLevels({ text: line => lines[line - 1], lines: lines.length, unit: 4, tabSize: 4, offSide: false, ...options });
};
const all = (source, options) => source.split('\n').map((_, index) => levelsOf(source, options)(index + 1));

test('columns of white space, with tab stops', () => {
    assert.deepEqual(['', '   ', 'x', '  x', '\tx', '  \tx', '\t x', '\r'].map(text => indentWidth(text, 4)), [-1, -1, 0, 2, 4, 4, 5, -1]);
    assert.equal(indentWidth('\t\tx', 8), 16);
});

const GO = 'func a() {\n\tif x {\n\n\t\ty()\n\n\t}\n\n\treturn\n}\n\nfunc b() {}';

test('a level is a step of the indentation, and an empty line goes on with its block', () => {
    assert.deepEqual(all(GO), [0, 1, 2, 2, 2, 1, 1, 1, 0, 0, 0]);
    assert.deepEqual(all('a\n  b\n    c\n   d', { unit: 2 }), [0, 1, 2, 2], 'an odd column belongs to the next step');
});

test('without brackets an empty line after a block belongs to the outer one', () => {
    const python = 'def a():\n    if x:\n        y()\n\n    return\n\ndef b():\n    pass';
    assert.deepEqual(all(python, { offSide: true }), [0, 1, 2, 1, 1, 0, 0, 1]);
    assert.deepEqual(all(python), [0, 1, 2, 2, 1, 1, 0, 1]);
});

test('empty lines at the edges of the text have no level, and far away ones do not cost', () => {
    assert.deepEqual(all('\n\n\tx\n\n'), [0, 0, 1, 0, 0]);
    let asked = 0;
    const levelOf = indentLevels({ text: line => { asked += 1; return line === 1 ? '\tx' : ''; }, lines: 100000, unit: 4, tabSize: 4 });
    assert.equal(levelOf(50000), 0);
    assert.ok(asked < 500, `${asked} lines read`);
});

test('the block of the caret', () => {
    const levelOf = levelsOf(GO);
    const at = caret => caretBlock(levelOf, caret, 1, 11);
    assert.deepEqual(at(4), { level: 2, from: 3, to: 5 });
    assert.deepEqual(at(8), { level: 1, from: 2, to: 8 });
    assert.deepEqual(at(1), { level: 1, from: 2, to: 8 }, 'on the line that opens it');
    assert.deepEqual(at(9), { level: 1, from: 2, to: 8 }, 'on the line that closes it');
    assert.deepEqual(at(2), { level: 2, from: 3, to: 5 });
    assert.deepEqual(at(6), { level: 2, from: 3, to: 5 });
    assert.equal(at(11), null);
    assert.deepEqual(caretBlock(levelOf, 8, 5, 8), { level: 1, from: 5, to: 8 }, 'only as far as asked');
});

test('the guides are as long as the rows are deep', () => {
    const levels = all(GO);
    assert.deepEqual(guideRuns(levels, { level: 2, from: 2, to: 4 }), [
        { column: 0, from: 1, to: 7, active: false }, { column: 1, from: 2, to: 4, active: true }
    ]);
    assert.deepEqual(guideRuns([2, 2], null), [{ column: 0, from: 0, to: 1, active: false }, { column: 1, from: 0, to: 1, active: false }]);
    assert.deepEqual(guideRuns([1, 0, 1], { level: 1, from: 2, to: 2 }), [{ column: 0, from: 0, to: 0, active: false }, { column: 0, from: 2, to: 2, active: true }]);
    assert.deepEqual(guideRuns([], null), []);
});

test('all guides are one shape, counted from its corner', () => {
    assert.deepEqual(guideShape([{ x: 50, y: 20, height: 100 }, { x: 81.5, y: 40, height: 20 }], 1), {
        left: 50, top: 20, width: 32.5, height: 100, path: 'M0 0h1v100h-1zM31.5 20h1v20h-1z'
    });
    assert.deepEqual(guideShape([], 1), { left: 0, top: 0, width: 0, height: 0, path: '' });
});
