// The calculations of the minimap and of the marks on the scroll bar, without a browser. A row is a line of the text that can
// be seen: lines inside a folded block have none. Rows count from 0, lines from 1.
//
//   const folds = foldRows([[5, 9]], 100);                       lines 5 to 9 are folded away
//   folds.rows; folds.rowOf(12); folds.lineOf(6)                 95 rows, and the way there and back
//   mapLayout({ rows, head, tail, height, rowHeight, top, bottom, scroll })   where the slider lies and which rows are drawn
//   scrollForDrag(start, dy, layout, range)                      where a drag of the slider brings the text
//   lineStrokes(text, spans, start, tabSize, columns)            [column, width, role] for every word
//   markLayers(editorMarks(state))                               the marks of all sources by place and tone, in painting order
//   markRuns(layer, folds, first, last)                          the rows of one layer that are in view, joined
//   markPixels(layer, pixelOf, lineAt)                           the pixels of one layer on the scroll bar
(function (root, factory) {
    const model = factory();
    if (typeof module === 'object' && module.exports) module.exports = model;
    else root.CodeStudioMinimapModel = model;
})(typeof self !== 'undefined' ? self : this, function () {
    const LEAST_SLIDER = 12;

    function lastBefore(list, fits) {
        let low = 0;
        for (let high = list.length; low < high;) {
            const middle = (low + high) >> 1;
            if (fits(list[middle])) low = middle + 1;
            else high = middle;
        }
        return low - 1;
    }

    // hidden: [first, last] of the lines that are folded away, in any order and also inside each other.
    function foldRows(hidden, lines) {
        const blocks = [];
        for (const [first, last] of [...hidden].filter(([first, last]) => last >= first).sort((a, b) => a[0] - b[0])) {
            const before = blocks[blocks.length - 1];
            if (before && first <= before.last + 1) before.last = Math.max(before.last, last);
            else blocks.push({ first, last, before: 0 });
        }
        let sum = 0;
        for (const block of blocks) {
            block.before = sum;
            sum += block.last - block.first + 1;
        }
        const through = block => block.before + block.last - block.first + 1;
        return {
            rows: lines - sum,
            // A line that is folded away lies in the row of the line above its block.
            rowOf(line) {
                const block = blocks[lastBefore(blocks, item => item.first <= line)];
                if (!block) return line - 1;
                return line <= block.last ? Math.max(0, block.first - 2 - block.before) : line - 1 - through(block);
            },
            lineOf(row) {
                const block = blocks[lastBefore(blocks, item => item.first - 1 - item.before <= row)];
                return row + 1 + (block ? through(block) : 0);
            }
        };
    }

    // head: pixels above the first row. tail: empty rows behind the text. top and bottom: the rows at the edges of the view,
    // with fractions, from -1 to 0 for the space above the text. scroll: 0 at the beginning of the text, 1 at its end. A text
    // that is longer than the map moves behind it while the slider goes down. offset: the pixel of the text at the upper edge.
    function mapLayout({ rows, head = 0, tail = 0, height, rowHeight, top, bottom, scroll }) {
        const whole = head + (rows + tail) * rowHeight;
        const placeOf = row => head + (row < 0 ? row * head : row * rowHeight);
        const from = placeOf(top);
        const sliderHeight = Math.min(height, Math.max(LEAST_SLIDER, placeOf(bottom) - from));
        let offset = 0;
        if (whole > height) {
            offset = Math.max(0, Math.min(1, scroll)) * (whole - height);
            // Lines of different height: the slider stays on the map.
            offset = Math.max(0, Math.min(from, Math.max(from + sliderHeight - height, offset)));
        }
        return {
            offset, sliderTop: Math.max(0, Math.min(height - sliderHeight, from - offset)), sliderHeight, whole: Math.min(height, whole),
            first: Math.max(0, Math.min(rows, Math.floor((offset - head) / rowHeight))), last: Math.max(0, Math.min(rows, Math.ceil((offset + height - head) / rowHeight)))
        };
    }

    // range: how far the text can be scrolled at all. The slider needs a way of its own, or there is nothing to drag.
    function scrollForDrag(start, dy, { whole, sliderHeight }, range) {
        const way = whole - sliderHeight;
        if (way < 4) return start;
        return Math.max(0, Math.min(range, start + dy * range / way));
    }

    // The words of a line as strokes. spans are those of highlightLines(), start is where the line begins in them.
    function lineStrokes(text, spans, start, tabSize, columns) {
        const strokes = [];
        let column = 0;
        let span = 0;
        let stroke = null;
        for (let index = 0; index < text.length && column < columns; index += 1) {
            const sign = text[index];
            if (sign === '\t' || sign === ' ' || sign === '\u00a0') {
                column += sign === '\t' ? tabSize - column % tabSize : 1;
                stroke = null;
                continue;
            }
            const at = start + index;
            while (span < spans.length && spans[span].to <= at) span += 1;
            const role = span < spans.length && spans[span].from <= at ? spans[span].role : 'plain';
            if (stroke && stroke[2] === role) stroke[1] += 1;
            else strokes.push(stroke = [column, 1, role]);
            column += 1;
        }
        return strokes;
    }

    // Where the marks of a source lie. edge: the bar of the changes. row: over the whole line. side: beside the bar, for
    // everything else that has a tone.
    const PLACES = { change: 'edge', search: 'row', 'search-current': 'row', conflict: 'row' };
    // Later ones cover earlier ones.
    const TONES = ['find', 'add', 'mod', 'del', 'accent', 'ai', 'success', 'info', 'warning', 'danger', 'current'];
    const PLACE_ORDER = ['row', 'edge', 'side'];
    const layersOf = new WeakMap();

    function sourceLayers(source, marks) {
        if (layersOf.has(marks)) return layersOf.get(marks);
        const place = PLACES[source] || 'side';
        const byTone = new Map();
        for (const mark of marks) {
            if (!TONES.includes(mark.tone)) continue;
            if (!byTone.has(mark.tone)) byTone.set(mark.tone, { source, place, tone: mark.tone, marks: [], reach: 0 });
            const layer = byTone.get(mark.tone);
            layer.marks.push(mark);
            layer.reach = Math.max(layer.reach, mark.toLine - mark.line);
        }
        const layers = [...byTone.values()];
        layersOf.set(marks, layers);
        return layers;
    }

    function markLayers(bySource) {
        return Object.keys(bySource).flatMap(source => sourceLayers(source, bySource[source]))
            .sort((a, b) => PLACE_ORDER.indexOf(a.place) - PLACE_ORDER.indexOf(b.place) || TONES.indexOf(a.tone) - TONES.indexOf(b.tone));
    }

    // [row, row behind the last one] of the marks between two rows. Marks side by side become one.
    function markRuns({ marks, reach }, folds, first, last) {
        const runs = [];
        if (last <= first) return runs;
        const earliest = folds.lineOf(first) - reach;
        for (let index = lastBefore(marks, mark => mark.line < earliest) + 1; index < marks.length; index += 1) {
            const from = folds.rowOf(marks[index].line);
            if (from >= last) break;
            const to = folds.rowOf(marks[index].toLine) + 1;
            if (to <= first) continue;
            const run = runs[runs.length - 1];
            if (run && from <= run[1]) run[1] = Math.max(run[1], to);
            else runs.push([from, to]);
        }
        return runs;
    }

    // The same for the scroll bar: [first, last] row of pixels. pixelOf(line) and lineAt(pixel) ask the editor, which costs
    // much more than the rest: it goes from pixel to pixel, not from mark to mark, so a letter that is there fifty thousand
    // times costs as much as the height of the editor.
    function markPixels({ marks, reach }, pixelOf, lineAt) {
        const runs = [];
        let index = 0;
        while (index < marks.length) {
            const from = pixelOf(marks[index].line);
            let { toLine } = marks[index];
            let to = toLine > marks[index].line ? Math.max(from, pixelOf(toLine)) : from;
            index += 1;
            for (let end = toLine; ; end = toLine) {
                const line = lineAt(to + 1);
                const next = Math.max(index, lastBefore(marks, mark => mark.line < line) + 1);
                if (reach) for (let place = index; place < next; place += 1) toLine = Math.max(toLine, marks[place].toLine);
                index = next;
                if (toLine <= end) break;
                to = Math.max(to, pixelOf(toLine));
            }
            runs.push([from, to]);
        }
        return runs;
    }

    // One mark for lines that follow each other: a letter that is in every line needs one mark, not thousands.
    function lineMarks(lines, tone) {
        const marks = [];
        for (const line of lines) {
            const last = marks[marks.length - 1];
            if (last && line <= last.toLine + 1) last.toLine = Math.max(last.toLine, line);
            else marks.push({ line, toLine: line, tone });
        }
        return marks;
    }

    return { foldRows, mapLayout, scrollForDrag, lineStrokes, markLayers, markRuns, markPixels, lineMarks };
});
