// Run: node --test ui/js/desktop/apps/code-studio/seen-model.test.cjs
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const page = {};
['hidden-signs.js', 'seen-model.js'].forEach(name => vm.runInThisContext(`(function (module, window) {${fs.readFileSync(path.join(__dirname, name), 'utf8')}\n})`)({ exports: {} }, page));
const { openRows, addRows, firstUnseen, unseenRows, hiddenIn, withoutHidden } = page.CodeStudioSeenModel;
const rowsOf = (count, height = 20, top = 0) => Array.from({ length: count }, (_, row) => [top + row * height, top + (row + 1) * height]);
const sign = (...codes) => String.fromCodePoint(...codes);

test('the rows in the open part, with the part of a row at its edges', () => {
    assert.deepEqual(openRows(rowsOf(10), 0, 200), [0, 10]);
    assert.deepEqual(openRows(rowsOf(10), 54, 90), [2.5, 4.7]);
    assert.deepEqual(openRows(rowsOf(10), 2, 198), [0, 10], 'a few pixels at an edge hide nothing');
    assert.equal(openRows(rowsOf(10), 300, 400), null);
    assert.equal(openRows(rowsOf(10, 20, 500), 300, 400), null);
    assert.equal(openRows([], 0, 100), null);
});

test('a row that is higher than the pane is seen in parts', () => {
    const edges = [[0, 1000]];
    let seen = addRows([], openRows(edges, 0, 300));
    assert.equal(unseenRows(seen, 1), 1);
    assert.ok(Math.abs(firstUnseen(seen, 1) - 0.304) < 0.001);
    seen = addRows(seen, openRows(edges, 700, 1000));
    assert.ok(firstUnseen(seen, 1) < 0.31, 'the middle is missing');
    seen = addRows(seen, openRows(edges, 290, 710));
    assert.equal(firstUnseen(seen, 1), -1);
    assert.equal(unseenRows(seen, 1), 0);
});

test('what was seen comes together, in whatever order', () => {
    let seen = addRows(addRows([], [6, 8]), [0, 3]);
    assert.deepEqual(seen, [[0, 3], [6, 8]]);
    assert.equal(firstUnseen(seen, 10), 3);
    assert.equal(unseenRows(seen, 10), 5);
    seen = addRows(seen, [2.5, 6]);
    assert.deepEqual(seen, [[0, 8]]);
    assert.equal(addRows(seen, null), seen);
    assert.equal(firstUnseen(addRows(seen, [7.9, 10]), 10), -1);
    assert.equal(firstUnseen([], 4), 0);
    assert.equal(firstUnseen([[1, 4]], 4), 0);
    assert.equal(firstUnseen([], 0), -1);
    assert.equal(unseenRows([], 4), 4);
});

test('signs that the new lines bring are counted, those that were there are not', () => {
    const hunks = [{ a0: 1, a1: 2, b0: 1, b1: 3 }];
    const before = ['a' + sign(0x200b), 'b' + sign(0x200c), 'c'];
    const after = ['a' + sign(0x200b), 'b' + sign(0x200c) + '!', 'x' + sign(0x202e, 0xe0100, 0xe0101) + 'y\r', 'c'];
    assert.equal(hiddenIn(hunks, before, after), 3);
    assert.equal(withoutHidden(hunks, before, after), ['a' + sign(0x200b), 'b' + sign(0x200c) + '!', 'xy\r', 'c'].join('\n'), 'everything else stays, also the return');
    assert.equal(hiddenIn(hunks, before, before), 0);
    assert.equal(hiddenIn(hunks, ['a', 'b\r', 'c'], ['a', 'B\r', 'd\r', 'c']), 0, 'mixed line ends are no secret');
    const twice = ['b' + sign(0x200c, 0x200c)];
    assert.equal(hiddenIn([{ a0: 0, a1: 1, b0: 0, b1: 1 }], ['b' + sign(0x200c)], twice), 1);
    assert.equal(withoutHidden([{ a0: 0, a1: 1, b0: 0, b1: 1 }], ['b' + sign(0x200c)], twice), 'b');
});
