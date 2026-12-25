const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { EditorState, Text } = require('@codemirror/state');

const page = {};
vm.runInThisContext(`(function (module, window) {${fs.readFileSync(path.join(__dirname, 'line-scan-model.js'), 'utf8')}\n})`)(undefined, page);
const { newScan, readOn, changedLines, followEdit, MOST_AT_ONCE } = page.CodeStudioLineScanModel;

let looked = 0;
const reader = text => { looked += 1; return /^\s*def/.test(text) ? { same: text.trim(), name: text.trim() } : null; };
const names = scan => scan.found.map(entry => (entry ? entry.name : ''));
const read = doc => { const scan = newScan(reader); readOn(scan, doc); return scan; };
const edit = (scan, doc, changes) => {
    const { changes: set, newDoc } = EditorState.create({ doc }).update({ changes });
    scan.changed = false;
    looked = 0;
    followEdit(scan, doc, newDoc, set);
    return newDoc;
};

test('a key reads one line, and says whether it says something else', () => {
    let doc = Text.of(['def a', 'x', 'def b', 'y']);
    const scan = read(doc);
    assert.deepEqual([names(scan), looked], [['def a', '', 'def b', ''], 4]);
    doc = edit(scan, doc, { from: 7, insert: 'x' });
    assert.deepEqual([doc.line(2).text, scan.changed, looked], ['xx', false, 1]);
    doc = edit(scan, doc, { from: 5, insert: 'z' });
    assert.deepEqual([names(scan), scan.changed, looked], [['def az', '', 'def b', ''], true, 1]);
    doc = edit(scan, doc, { from: doc.line(4).from, insert: 'def c\n' });
    assert.deepEqual([names(scan), scan.changed, looked], [['def az', '', 'def b', 'def c', ''], true, 2]);
    doc = edit(scan, doc, { from: 0, to: doc.line(4).from });
    assert.deepEqual([names(scan), doc.lines], [['def c', ''], 2]);
});

test('several places at once, two of them in one line', () => {
    const doc = Text.of(['a b c', 'x', 'def b', 'y', 'z']);
    const { changes, newDoc } = EditorState.create({ doc }).update({ changes: [{ from: 0, insert: 'def ' }, { from: 4, to: 5, insert: 'd\ne' }, { from: 8, to: 14 }, { from: doc.length, insert: '\ndef q' }] });
    assert.deepEqual(changedLines(doc, newDoc, changes).map(({ a0, a1, b0, b1 }) => [a0, a1, b0, b1]), [[0, 1, 0, 2], [2, 4, 3, 4], [4, 5, 4, 6]]);
    const scan = read(doc);
    followEdit(scan, doc, newDoc, changes);
    assert.deepEqual(names(scan), names(read(newDoc)));
});

test('a long text is read in pieces, also while somebody writes in it', () => {
    const doc = Text.of(Array.from({ length: 1000 }, (_, index) => (index % 10 ? 'x' : 'def ' + index)));
    const scan = newScan(reader);
    let clock = 0;
    const step = () => (clock += 1);
    assert.equal(readOn(scan, doc, 2, step), false);
    const first = scan.found.length;
    assert.ok(first >= 100 && first < 1000, String(first));
    // Behind what has been read, across its edge and before it.
    let now = edit(scan, doc, { from: doc.line(900).from, insert: 'def late\n' });
    assert.deepEqual([scan.found.length, scan.changed, looked], [first, false, 0]);
    now = edit(scan, now, { from: now.line(first - 1).from, to: now.line(first + 2).from });
    assert.equal(scan.found.length, first - 2);
    now = edit(scan, now, { from: 0, insert: 'def early\n' });
    while (!readOn(scan, now, 2, step));
    assert.deepEqual(names(scan), names(read(now)));
});

test('a long paste is read later', () => {
    const doc = Text.of(['def a', 'x', 'def b']);
    const scan = read(doc);
    const now = edit(scan, doc, { from: 6, insert: 'def p\n'.repeat(MOST_AT_ONCE + 5) });
    assert.deepEqual([names(scan), looked, scan.changed], [['def a'], 0, true]);
    readOn(scan, now);
    assert.deepEqual(names(scan), names(read(now)));
});

test('after any edits it is what a new reading finds', () => {
    let seed = 7;
    const random = most => (seed = (seed * 1103515245 + 12345) % 2147483648) % most;
    const parts = ['def f', '\n', 'x', '  def g\n', '\n\n', 'y\nz', ''];
    let doc = Text.of(['def a', '', 'x', 'def b', 'y']);
    const scan = read(doc);
    for (let round = 0; round < 600; round += 1) {
        const places = Array.from({ length: 1 + random(3) }, () => random(doc.length + 1)).sort((a, b) => a - b);
        const changes = places.map((from, index) => ({ from, to: Math.min(from + random(9), places[index + 1] ?? doc.length), insert: parts[random(parts.length)] }));
        doc = edit(scan, doc, changes);
        assert.deepEqual(names(scan), names(read(doc)), 'round ' + round);
    }
});
