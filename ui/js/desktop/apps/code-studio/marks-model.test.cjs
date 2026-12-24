// Tests for marks-model.js with the real documents and changes of CodeMirror.
// Run: node --test ui/js/desktop/apps/code-studio/marks-model.test.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');

// package.json has "type": "module": the UMD source runs with a module of its own, in the realm of the tests.
const mod = { exports: {} };
vm.runInThisContext(`(function (module) {${fs.readFileSync(path.join(__dirname, 'marks-model.js'), 'utf8')}\n})`)(mod);
const MODEL = mod.exports;

const state = import('@codemirror/state');
const TEXT = 'one\ntwo\nthree\n\nfive\nsix';

// Applies the changes to the text and moves marks through them: [new text, new marks as [line, toLine, edited], lost lines].
async function run(changes, marks, text = TEXT) {
    const { EditorState } = await state;
    const editor = EditorState.create({ doc: text });
    const transaction = editor.update({ changes });
    const list = marks.map(mark => (Array.isArray(mark) ? { line: mark[0], toLine: mark[1] } : { line: mark, toLine: mark }));
    const result = MODEL.moveMarks(list, MODEL.lineSteps(transaction.changes, editor.doc));
    return { list, result, text: transaction.newDoc.toString(), marks: result.marks.map(mark => [mark.line, mark.toLine, !!mark.edited]), lost: result.lost.map(mark => mark.line) };
}

const at = needle => TEXT.indexOf(needle);

test('typing inside other lines leaves the very same marks', async () => {
    const { list, result } = await run({ from: at('five') + 2, insert: 'x' }, [1, 2, [2, 4]]);
    assert.equal(result.marks, list);
    assert.deepEqual(result.lost, []);
});

test('typing in the line of a mark says edited once', async () => {
    const { marks, result } = await run({ from: at('two') + 1, insert: 'x' }, [2, 3]);
    assert.deepEqual(marks, [[2, 2, true], [3, 3, false]]);
    const { EditorState } = await state;
    const editor = EditorState.create({ doc: TEXT });
    const again = MODEL.moveMarks(result.marks, MODEL.lineSteps(editor.update({ changes: { from: at('two'), insert: 'y' } }).changes, editor.doc));
    assert.equal(again.marks, result.marks, 'a line that is edited already causes no work');
});

test('Enter takes the text and its mark down, or leaves both', async () => {
    assert.deepEqual((await run({ from: at('two'), insert: '\n' }, [2])).marks, [[3, 3, false]], 'in front of the text');
    assert.deepEqual((await run({ from: at('two') + 3, insert: '\n    ' }, [2])).marks, [[2, 2, false]], 'behind it');
    assert.deepEqual((await run({ from: at('two') + 1, insert: '\n' }, [2])).marks, [[2, 2, true]], 'in the middle');
    assert.deepEqual((await run({ from: at('two') + 3, insert: '\n' }, [[1, 2]])).marks, [[1, 2, false]], 'at the end of a block');
    assert.deepEqual((await run({ from: at('two') + 1, insert: '\n' }, [[1, 3]])).marks, [[1, 4, true]], 'inside a block');
    assert.deepEqual((await run({ from: 0, insert: 'a\nb\n' }, [1, 6])).marks, [[3, 3, false], [8, 8, false]], 'lines above');
});

test('a mark goes with its line, wherever the line break was taken from', async () => {
    const cut = await run({ from: at('two'), to: at('three') }, [1, 2, 3]);
    assert.deepEqual([cut.marks, cut.lost], [[[1, 1, false], [2, 2, false]], [2]]);
    const last = await run({ from: at('five') + 4, to: TEXT.length }, [5, 6]);
    assert.deepEqual([last.marks, last.lost], [[[5, 5, false]], [6]]);
    const empty = await run({ from: at('three') + 6, to: at('five') }, [3, 4, 5]);
    assert.deepEqual([empty.marks, empty.lost], [[[3, 3, false], [4, 4, false]], [4]]);
    const content = await run({ from: at('two'), to: at('two') + 3 }, [2]);
    assert.deepEqual(content.marks, [[2, 2, true]], 'an emptied line is still there');
});

test('joining lines keeps the first of them', async () => {
    const joined = await run({ from: at('two') + 3, to: at('three') }, [2, 3]);
    assert.equal(joined.text.split('\n')[1], 'twothree');
    assert.deepEqual(joined.marks, [[2, 2, true], [2, 2, true]]);
});

test('replaced lines keep their place, the rest of them goes', async () => {
    const shorter = await run({ from: at('two'), to: at('five') + 4, insert: 'TWO\nTHREE' }, [1, 2, 3, 4, 5, 6]);
    assert.deepEqual([shorter.marks, shorter.lost], [[[1, 1, false], [2, 2, true], [3, 3, true], [4, 4, false]], [4, 5]]);
    const whole = await run({ from: at('two'), to: at('five'), insert: 'TWO\n' }, [2, 3, 5]);
    assert.deepEqual([whole.marks, whole.lost], [[[2, 2, true], [3, 3, false]], [3]]);
    assert.deepEqual((await run({ from: at('two'), to: at('two') + 3, insert: 'a\nb' }, [2, 3])).marks, [[2, 2, true], [4, 4, false]]);
});

test('a block loses its first or last lines and goes when nothing is left', async () => {
    assert.deepEqual((await run({ from: at('two'), to: at('three') }, [[2, 5]])).marks, [[2, 4, true]]);
    assert.deepEqual((await run({ from: at('five'), to: at('six') }, [[2, 5]])).marks, [[2, 4, true]]);
    assert.deepEqual((await run({ from: at('three') + 5, to: TEXT.length }, [[2, 6]])).marks, [[2, 3, true]]);
    const gone = await run({ from: at('two'), to: at('five') }, [[2, 4]]);
    assert.deepEqual([gone.marks, gone.lost], [[], [2]]);
    assert.deepEqual((await run({ from: at('two'), to: TEXT.length, insert: 'a\nb\nc' }, [[2, 6]])).marks, [[2, 4, true]]);
});

test('several changes at once', async () => {
    const sorted = [{ from: 0, insert: '// a\n' }, { from: at('three'), insert: '// b\n' }, { from: at('six') + 1, insert: 'i' }];
    assert.deepEqual((await run(sorted, [1, 2, 3, 6])).marks, [[2, 2, false], [3, 3, false], [5, 5, false], [8, 8, true]]);
    const swapped = await run([{ from: at('two'), to: at('three') }, { from: at('three') + 6, insert: 'two\n' }], [3]);
    assert.deepEqual([swapped.text, swapped.marks], ['one\nthree\ntwo\n\nfive\nsix', [[2, 2, false]]], 'moving a line up keeps the mark of the other one');
});

// Every line of the text is there once, so its new place can be read from the new text.
test('random edits: a line that is still there keeps its mark, a line that was cut out loses it', async () => {
    const { EditorState } = await state;
    let seed = 20261224;
    const random = limit => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % limit; };
    for (let round = 0; round < 4000; round += 1) {
        const lines = Array.from({ length: 2 + random(9) }, (_, index) => String.fromCharCode(97 + index).repeat(4)); // no two halves make a third line
        const editor = EditorState.create({ doc: lines.join('\n') });
        const a = random(editor.doc.length + 1);
        const b = random(3) ? a : random(editor.doc.length + 1);
        const insert = ['', 'x', '\n', 'x\ny', 'x\n', '\ny', 'x\ny\nz\n'][random(7)];
        const { changes, newDoc } = editor.update({ changes: { from: Math.min(a, b), to: Math.max(a, b), insert } });
        const steps = MODEL.lineSteps(changes, editor.doc);
        const after = newDoc.toString().split('\n');
        const hint = JSON.stringify({ round, a, b, insert, before: lines, after });
        lines.forEach((text, index) => {
            const mark = { line: index + 1, toLine: index + 1 };
            const { marks: [moved] } = MODEL.moveMarks([mark], steps);
            const place = after.indexOf(text);
            if (place >= 0) assert.deepEqual([moved && moved.line, !!(moved && moved.edited)], [place + 1, false], `${text} ${hint}`);
            else if (moved) assert.ok(moved.edited && moved.line >= 1 && moved.line <= after.length, `${text} ${JSON.stringify(moved)} ${hint}`);
            else assert.ok(Math.min(a, b) <= editor.doc.line(index + 1).from && Math.max(a, b) >= editor.doc.line(index + 1).to, `${text} lost ${hint}`);
        });
        const from = random(lines.length), to = from + random(lines.length - from);
        const { marks: [block] } = MODEL.moveMarks([{ line: from + 1, toLine: to + 1 }], steps);
        const left = lines.slice(from, to + 1).map(text => after.indexOf(text) + 1).filter(Boolean);
        if (left.length) assert.ok(block && block.line <= left[0] && block.toLine >= left.at(-1), `block ${from}-${to} ${JSON.stringify(block)} ${hint}`);
        lines.forEach((text, index) => {
            const place = after.indexOf(text) + 1;
            if (block && place && (index < from || index > to)) assert.ok(place < block.line || place > block.toLine, `block ${from}-${to} took ${text} ${JSON.stringify(block)} ${hint}`);
        });
    }
});

test('random pairs of edits in one step, as several carets or a formatter make them', async () => {
    const { EditorState } = await state;
    let seed = 7;
    const random = limit => { seed = (seed * 1103515245 + 12345) % 2147483648; return (seed >> 8) % limit; };
    for (let round = 0; round < 4000; round += 1) {
        const lines = Array.from({ length: 4 + random(8) }, (_, index) => String.fromCharCode(97 + index).repeat(3));
        const editor = EditorState.create({ doc: lines.join('\n') });
        const places = Array.from({ length: 4 }, () => random(editor.doc.length + 1)).sort((a, b) => a - b);
        const texts = ['', '\n', '-\n-', '-\n', '\n-', '--'];
        const pair = [[0, random(2)], [2, 2 + random(2)]].map(([from, to]) => ({ from: places[from], to: places[to], insert: texts[random(6)] }));
        const { changes, newDoc } = editor.update({ changes: pair });
        const after = newDoc.toString().split('\n');
        const { marks } = MODEL.moveMarks(lines.map((text, index) => ({ line: index + 1, toLine: index + 1, text })), MODEL.lineSteps(changes, editor.doc));
        const hint = JSON.stringify({ round, pair, before: lines, after, marks });
        lines.forEach(text => {
            const place = after.indexOf(text) + 1;
            const mark = marks.find(item => item.text === text);
            if (place) assert.deepEqual([mark && mark.line, !!(mark && mark.edited)], [place, false], `${text} ${hint}`);
            else if (mark) assert.ok(mark.edited && mark.line >= 1 && mark.line <= after.length, `${text} ${hint}`);
        });
    }
});

// Only the marks beside a change are looked at one by one; the rest is moved together.
test('a long list moves like every one of its marks alone', async () => {
    const { EditorState } = await state;
    let seed = 11;
    const random = limit => { seed = (seed * 1103515245 + 12345) % 2147483648; return (seed >> 8) % limit; };
    for (let round = 0; round < 3000; round += 1) {
        const editor = EditorState.create({ doc: Array.from({ length: 30 }, (_, index) => 'line ' + index).join('\n') });
        const places = Array.from({ length: 4 }, () => random(editor.doc.length + 1)).sort((a, b) => a - b);
        const texts = ['', '\n', 'x', 'x\ny\nz', '\nx'];
        const { changes, newDoc } = editor.update({ changes: [0, 2].map(at => ({ from: places[at], to: places[at + random(2)], insert: texts[random(5)] })) });
        const steps = MODEL.lineSteps(changes, editor.doc);
        const list = MODEL.cleanMarks(Array.from({ length: 1 + random(20) }, (_, id) => { const line = 1 + random(30); return { line, toLine: line + (random(3) ? 0 : random(6)), id }; }), 30, 100);
        const { marks, lost } = MODEL.moveMarks(list, steps);
        const plain = items => items.map(({ id, line, toLine, edited }) => [id, line, toLine, !!edited]).sort((a, b) => a[0] - b[0]);
        const alone = list.map(mark => MODEL.moveMarks([mark], steps));
        const hint = JSON.stringify({ round, list, steps });
        assert.deepEqual(plain(marks), plain(alone.flatMap(result => result.marks)), hint);
        assert.deepEqual(plain(lost), plain(alone.flatMap(result => result.lost)), hint);
        assert.ok(marks.every((mark, index) => mark.toLine >= mark.line && mark.toLine <= newDoc.lines && (!index || marks[index - 1].line <= mark.line)), 'sorted and inside the text ' + hint);
        // Whatever is not beside the change comes back by itself when the change is taken back.
        const beside = new Set(MODEL.marksBeside(list, steps).map(mark => mark.id));
        const back = MODEL.moveMarks(marks, MODEL.lineSteps(changes.invert(editor.doc), newDoc)).marks;
        assert.deepEqual(plain(back.filter(mark => !beside.has(mark.id))), plain(list.filter(mark => !beside.has(mark.id))), hint);
    }
});

test('marks are cleaned, limited and found by line', () => {
    const list = MODEL.cleanMarks([{ line: 9, tone: 'a' }, { line: 0 }, { line: '3', toLine: 99, id: 7 }, null, { line: 2.7, toLine: 1 }, { line: NaN }, { line: 11 }], 10, 5);
    assert.deepEqual(list, [{ line: 2, toLine: 2 }, { line: 3, toLine: 10, id: 7 }, { line: 9, toLine: 9, tone: 'a' }]);
    assert.equal(MODEL.cleanMarks(Array.from({ length: 50 }, (_, index) => ({ line: index + 1 })), 100, 20).length, 20);
    assert.deepEqual(MODEL.marksAt(list, 9).map(mark => mark.line), [3, 9]);
    assert.deepEqual(MODEL.marksAt(list, 1), []);
    assert.deepEqual(MODEL.marksAt(undefined, 1), []);
});
