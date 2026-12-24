// Tests for expand-model.js. Run: node --test ui/js/desktop/apps/code-studio/expand-model.test.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');

const mod = { exports: {} };
vm.runInThisContext(`(function (module) {${fs.readFileSync(path.join(__dirname, 'expand-model.js'), 'utf8')}\n})`)(mod);
const { nextRange, insideOf, lineRange, textRanges } = mod.exports;

test('the smallest range that holds the selection and is larger', () => {
    const ranges = [[0, 100], [10, 20], [12, 15], [10, 20], [14, 30], [12, 12]];
    assert.deepEqual(nextRange([13, 13], ranges), [12, 15]);
    assert.deepEqual(nextRange([12, 15], ranges), [10, 20]);
    assert.deepEqual(nextRange([10, 20], ranges), [0, 100], 'a range that only touches the selection does not count');
    assert.equal(nextRange([0, 100], ranges), null);
});

test('what stands inside of brackets and quotes', () => {
    const inside = text => { const range = insideOf(text, 0, text.length); return range && text.slice(...range); };
    assert.equal(inside('(a, b)'), 'a, b');
    assert.equal(inside('{\n    x();\n}'), 'x();');
    assert.equal(inside('"a b"'), 'a b');
    assert.equal(inside('""'), '');
    assert.equal(inside('"""doc"""'), 'doc');
    assert.equal(inside('r"raw"'), 'raw');
    assert.equal(inside('"open'), null);
    assert.equal(inside('()'), null);
    assert.equal(inside('(a]'), null);
    assert.equal(inside('word'), null);
});

test('the text of the lines without their indentation', () => {
    const text = 'one\n    two three\nfour';
    const line = (from, to) => text.slice(...lineRange({ text, from, to }));
    assert.equal(line(10, 12), 'two three');
    assert.equal(line(1, 10), 'one\n    two three');
    assert.equal(line(20, 20), 'four');
    assert.deepEqual(lineRange({ text, offset: 100, from: 110, to: 112 }), [108, 117], 'places count from the start of the file');
    assert.equal(lineRange({ text: 'a\n  \nb', from: 3, to: 3 }), null, 'an empty line has no text');
});

test('a text without a syntax tree grows by strings, brackets and paragraphs', () => {
    const text = 'before\n\nPRINT f(a, "x (y", [1, 2])\nNEXT\n\nafter';
    let range = [text.indexOf('2'), text.indexOf('2') + 1];
    const seen = [];
    for (let steps = 0; range && steps < 9; steps += 1) {
        range = nextRange(range, [...textRanges({ text, from: range[0], to: range[1] }), lineRange({ text, from: range[0], to: range[1] }), [0, text.length]]);
        if (range) seen.push(text.slice(...range));
    }
    assert.deepEqual(seen.slice(0, 2), ['1, 2', '[1, 2]']);
    assert.ok(seen.includes('PRINT f(a, "x (y", [1, 2])'));
    assert.ok(seen.includes('PRINT f(a, "x (y", [1, 2])\nNEXT'), 'the paragraph');
    assert.equal(seen[seen.length - 1], text);
    const at = text.indexOf('(y');
    assert.deepEqual(text.slice(...nextRange([at, at], textRanges({ text, from: at, to: at }))), 'x (y');
});

test('a long text without brackets is read in a moment', () => {
    const text = 'x '.repeat(20000);
    const start = performance.now();
    textRanges({ text, from: 20000, to: 20000 });
    assert.ok(performance.now() - start < 200);
});
