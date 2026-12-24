// Tests for minimap-model.js. Run: node --test ui/js/desktop/apps/code-studio/minimap-model.test.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');

const mod = { exports: {} };
vm.runInThisContext(`(function (module) {${fs.readFileSync(path.join(__dirname, 'minimap-model.js'), 'utf8')}\n})`)(mod);
const { foldRows, mapLayout, scrollForDrag, lineStrokes, markLayers, markRuns, markPixels, lineMarks } = mod.exports;

test('without folded blocks a row is a line', () => {
    const folds = foldRows([], 10);
    assert.equal(folds.rows, 10);
    for (let line = 1; line <= 10; line += 1) {
        assert.equal(folds.rowOf(line), line - 1);
        assert.equal(folds.lineOf(line - 1), line);
    }
});

test('folded lines have no row, in any order and inside each other', () => {
    const folds = foldRows([[20, 22], [5, 9], [6, 7], [10, 10]], 30); // 5 to 10 and 20 to 22
    assert.equal(folds.rows, 21);
    const seen = [1, 2, 3, 4, 11, 12, 13, 14, 15, 16, 17, 18, 19, 23, 24, 25, 26, 27, 28, 29, 30];
    seen.forEach((line, row) => {
        assert.equal(folds.rowOf(line), row, `row of line ${line}`);
        assert.equal(folds.lineOf(row), line, `line of row ${row}`);
    });
    for (const line of [5, 7, 9, 10]) assert.equal(folds.rowOf(line), 3, `line ${line} lies in the row of line 4`);
    assert.equal(folds.rowOf(21), folds.rowOf(19));
});

test('everything is folded but the first line', () => {
    const folds = foldRows([[2, 500]], 500);
    assert.equal(folds.rows, 1);
    assert.equal(folds.rowOf(500), 0);
    assert.equal(folds.lineOf(0), 1);
});

test('a short text stands still behind the slider', () => {
    const layout = mapLayout({ rows: 60, tail: 16, height: 700, rowHeight: 3, top: 10, bottom: 50, scroll: 0.3 });
    assert.deepEqual([layout.offset, layout.first, layout.last], [0, 0, 60]);
    assert.deepEqual([layout.sliderTop, layout.sliderHeight], [30, 120]);
    assert.equal(layout.whole, 76 * 3);
});

test('the space above the text belongs to the map as well', () => {
    const at = (top, scroll) => mapLayout({ rows: 60, head: 8, height: 700, rowHeight: 3, top, bottom: top + 40, scroll });
    assert.equal(at(-1, 0).sliderTop, 0);
    assert.equal(at(-0.5, 0).sliderTop, 4);
    assert.equal(at(0, 0.1).sliderTop, 8);
    assert.equal(at(5, 0.1).sliderTop, 23);
    assert.deepEqual([at(0, 0).first, at(0, 0).last], [0, 60]);
});

test('a long text moves behind the map, its slider goes from the upper to the lower edge', () => {
    const at = scroll => mapLayout({ rows: 20000, tail: 20, height: 900, rowHeight: 3, top: scroll * (20020 - 45), bottom: scroll * (20020 - 45) + 45, scroll });
    assert.deepEqual([at(0).sliderTop, at(0).first, at(0).last], [0, 0, 300]);
    assert.equal(Math.round(at(1).sliderTop + at(1).sliderHeight), 900);
    assert.equal(at(1).last, 20000);
    let before = -1;
    for (let step = 0; step <= 100; step += 1) {
        const { sliderTop, sliderHeight, offset, first, last } = at(step / 100);
        assert.ok(sliderTop >= before && sliderTop + sliderHeight <= 900.001, `slider at ${step} %`);
        assert.ok(offset >= first * 3 && offset + 900 <= last * 3 + 61, `rows at ${step} %`);
        before = sliderTop;
    }
});

test('lines of different height never push the slider off the map', () => {
    // Half of the way is one wrapped line.
    const layout = mapLayout({ rows: 1000, height: 600, rowHeight: 3, top: 20, bottom: 21, scroll: 0.5 });
    assert.ok(layout.sliderTop >= 0 && layout.sliderTop + layout.sliderHeight <= 600);
    assert.equal(layout.sliderHeight, 12, 'it can always be seen');
    assert.equal(layout.offset, 60, 'and lies at its row');
});

test('a drag over the whole way of the slider scrolls the whole text', () => {
    const layout = { whole: 900, sliderHeight: 100 };
    assert.equal(scrollForDrag(0, 800, layout, 400000), 400000);
    assert.equal(scrollForDrag(0, 400, layout, 400000), 200000);
    assert.equal(scrollForDrag(200000, -900, layout, 400000), 0);
    assert.equal(scrollForDrag(500, 40, { whole: 12, sliderHeight: 12 }, 9000), 500, 'one row alone: nothing to drag');
});

test('a line becomes a stroke for each word in the colour of its role', () => {
    const text = '\tif x == "a b" {';
    const spans = [{ from: 101, to: 103, role: 'keyword' }, { from: 109, to: 114, role: 'string' }, { from: 115, to: 116, role: 'punct' }];
    assert.deepEqual(lineStrokes(text, spans, 100, 4, 120), [[4, 2, 'keyword'], [7, 1, 'plain'], [9, 2, 'plain'], [12, 2, 'string'], [15, 2, 'string'], [18, 1, 'punct']]);
    assert.deepEqual(lineStrokes('ab\tc', [], 0, 4, 120), [[0, 2, 'plain'], [4, 1, 'plain']], 'a tab goes to the next stop');
    assert.deepEqual(lineStrokes('', [], 0, 4, 120), []);
});

test('only the first columns of a long line are read', () => {
    assert.deepEqual(lineStrokes('x'.repeat(100000), [], 0, 4, 120), [[0, 120, 'plain']]);
});

test('marks of all sources with a known tone, what matters most on top', () => {
    const marks = {
        change: [{ line: 3, toLine: 4, tone: 'add' }, { line: 9, toLine: 9, tone: 'mod' }], breakpoint: [{ line: 5, toLine: 5, tone: 'danger' }],
        problem: [{ line: 2, toLine: 2, tone: 'warning' }], search: [{ line: 1, toLine: 9, tone: 'find' }], 'search-current': [{ line: 4, toLine: 4, tone: 'current' }],
        note: [{ line: 7, toLine: 7 }, { line: 8, toLine: 8, tone: 'constructor' }]
    };
    const layers = markLayers(marks);
    assert.deepEqual(layers.map(layer => [layer.source, layer.place, layer.tone]), [['search', 'row', 'find'], ['search-current', 'row', 'current'],
        ['change', 'edge', 'add'], ['change', 'edge', 'mod'], ['problem', 'side', 'warning'], ['breakpoint', 'side', 'danger']]);
    assert.equal(markLayers(marks)[0], layers[0], 'the same marks are not sorted again');
});

test('the rows of the marks in view, joined where they touch', () => {
    const folds = foldRows([[10, 19]], 100);
    const [layer] = markLayers({ problem: [[1, 1], [2, 2], [4, 30], [40, 40], [60, 60]].map(([line, toLine]) => ({ line, toLine, tone: 'warning' })) });
    assert.deepEqual(markRuns(layer, folds, 0, 90), [[0, 2], [3, 20], [29, 30], [49, 50]]);
    assert.deepEqual(markRuns(layer, folds, 10, 30), [[3, 20], [29, 30]], 'a long mark that began above the view');
    assert.deepEqual(markRuns(layer, folds, 21, 29), []);
    assert.deepEqual(markRuns(layer, folds, 5, 5), []);
});

test('marks on the scroll bar join when they fall on the same pixels', () => {
    const layer = (source, marks) => markLayers({ [source]: marks.map(([line, toLine = line]) => ({ line, toLine, tone: 'warning' })) })[0];
    const pixelOf = line => Math.floor((line - 1) / 10); // ten lines for a pixel
    const lineAt = pixel => pixel * 10 + 1; // the first line of a pixel
    assert.deepEqual(markPixels(layer('problem', [[1], [2], [9], [35], [38], [100]]), pixelOf, lineAt), [[0, 0], [3, 3], [9, 9]]);
    assert.deepEqual(markPixels(layer('problem', [[1, 25], [8], [21, 44], [90]]), pixelOf, lineAt), [[0, 4], [8, 8]], 'long marks that reach into each other');
    let asked = 0;
    const many = layer('problem', Array.from({ length: 20000 }, (_, index) => [index + 1]));
    markPixels(many, line => { asked += 1; return pixelOf(line); }, lineAt);
    assert.ok(asked < 2100, `every pixel is asked once and not every mark (${asked})`);
});

test('lines that follow each other need one mark', () => {
    assert.deepEqual(lineMarks([1, 1, 2, 3, 5, 6, 9], 'find'), [{ line: 1, toLine: 3, tone: 'find' }, { line: 5, toLine: 6, tone: 'find' }, { line: 9, toLine: 9, tone: 'find' }]);
});
