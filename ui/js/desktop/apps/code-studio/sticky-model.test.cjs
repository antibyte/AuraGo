// Tests for sticky-model.js. Run: node --test ui/js/desktop/apps/code-studio/sticky-model.test.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');

const mod = { exports: {} };
vm.runInThisContext(`(function (module) {${fs.readFileSync(path.join(__dirname, 'sticky-model.js'), 'utf8')}\n})`)(mod);
const { stickyRows, indentScopes, headingScopes } = mod.exports;

// func (1) { for (2) { if (3) { 4..7 } (8) 9 } (10) 11 } (12), 13 empty, func (14) { 15..17 } (18)
const BLOCKS = [{ line: 1, end: 12 }, { line: 2, end: 10 }, { line: 3, end: 8 }, { line: 14, end: 18 }];
const view = (scroll, more = {}) => stickyRows({
    most: 4, rowHeight: 20, top: scroll, lineAt: y => Math.max(1, Math.min(40, Math.floor(y / 20) + 1)), topOf: line => (line - 1) * 20, bottomOf: line => line * 20,
    scopesOf: line => BLOCKS.filter(block => block.line <= line && block.end >= line), ...more
});
const lines = rows => rows.map(row => row.line).join();

test('nothing stays while the heads are in view', () => {
    assert.deepEqual(view(0), []);
});

test('a head stays as soon as it is out of sight, one row for each block', () => {
    assert.equal(lines(view(1)), '1,2,3', 'the slots of the inner blocks begin below the first row');
    assert.equal(lines(view(80)), '1,2,3');
    assert.equal(lines(view(80, { most: 2 })), '1,2', 'the outer ones when there are too many');
});

test('the end of a block pushes its row out', () => {
    const shifts = scroll => view(scroll).map(row => [row.line, row.shift]);
    assert.deepEqual(shifts(100), [[1, 0], [2, 0], [3, 0]], 'line 8 stands in the slot of the third row');
    assert.deepEqual(shifts(110), [[1, 0], [2, 0], [3, -10]]);
    assert.deepEqual(shifts(120), [[1, 0], [2, 0]]);
    assert.deepEqual(shifts(230), [[1, -10]]);
    assert.deepEqual(shifts(240), []);
    assert.deepEqual(shifts(265), [[14, 0]], 'the next function');
});

test('no line that is not in the blocks of the rows lies under a row', () => {
    // Every line of the text, scrolled so that it stands right below as many rows as it has blocks around it.
    const scopesOf = line => BLOCKS.filter(block => block.line <= line && block.end >= line);
    for (let line = 1; line <= 20; line += 1) {
        const above = scopesOf(line).filter(block => block.line < line).length;
        for (const gap of [0, 5]) {
            const scroll = (line - 1) * 20 - above * 20 - gap;
            if (scroll < 0) continue;
            const rows = view(scroll);
            const height = rows.length ? rows.length * 20 + rows[rows.length - 1].shift : 0;
            assert.ok(height <= above * 20 + gap, `line ${line} is under the rows: ${height} > ${above * 20 + gap}`);
        }
    }
});

const scopesIn = (source, tabSize = 4) => {
    const list = source.split('\n');
    const scopesOf = indentScopes({ text: line => list[line - 1], lines: list.length, tabSize });
    return line => scopesOf(line).map(scope => `${scope.line}-${scope.end}`).join(' ');
};

test('blocks by their indentation', () => {
    const basic = 'SUB Draw(x)\n  FOR i = 1 TO 9\n    PRINT i\n\n    PRINT x\n  NEXT\n  PRINT "done"\nEND SUB\n\nDraw 1';
    const at = scopesIn(basic, 2);
    assert.equal(at(3), '1-8 2-6');
    assert.equal(at(4), '1-8 2-6', 'an empty line lies in the block above it');
    assert.equal(at(2), '1-8 2-6', 'the head belongs to its block');
    assert.equal(at(6), '1-8 2-6', 'and so does the line that closes it');
    assert.equal(at(7), '1-8');
    assert.equal(at(8), '1-8');
    assert.equal(at(10), '');
    const shell = scopesIn('if true; then\n\techo a\nfi\necho b');
    assert.equal(shell(2), '1-3');
    assert.equal(shell(4), '');
});

test('a long block costs one walk, and a very long one ends', () => {
    const list = Array.from({ length: 3000 }, (_, index) => (index ? '  x' : 'head'));
    let read = 0;
    const scopesOf = indentScopes({ text: line => { read += 1; return list[line - 1]; }, lines: 3000, tabSize: 2 });
    for (let line = 2900; line < 2960; line += 1) assert.equal(scopesOf(line)[0].line, 1);
    assert.ok(read < 3600, `${read} lines read`);
});

test('the chapters of a text', () => {
    const scopesOf = headingScopes([{ line: 3, level: 1 }, { line: 10, level: 2 }, { line: 20, level: 3 }, { line: 30, level: 2 }, { line: 50, level: 1 }], 60);
    const at = line => scopesOf(line).map(scope => `${scope.line}-${scope.end}`).join(' ');
    assert.equal(at(1), '');
    assert.equal(at(5), '3-49');
    assert.equal(at(25), '3-49 10-29 20-29');
    assert.equal(at(30), '3-49 30-49');
    assert.equal(at(60), '50-60');
});
