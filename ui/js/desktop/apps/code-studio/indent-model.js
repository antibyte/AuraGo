// The guides of the indentation, without a browser: how deep every line lies, which block the caret is in, and the straight
// lines that show both. Lines count from 1, a level is one step of the indentation, 0 is the edge of the text.
//
//   const levelOf = indentLevels({ text: line => '...', lines, unit: 4, tabSize: 4, offSide: false })
//   caretBlock(levelOf, 12, lines, first, last)      { level, from, to } or null, looked for between two lines
//   guideRuns([1, 2, 2, 1], active)                  [{ column, from, to, active }] by the place in the list
//   guideShape([{ x, y, height }], thick)            all of them as one shape: { left, top, width, height, path }
(function (root, factory) {
    const model = factory();
    if (typeof module === 'object' && module.exports) module.exports = model;
    else root.CodeStudioIndentModel = model;
})(typeof self !== 'undefined' ? self : this, function () {
    const EMPTY_REACH = 200; // how far an empty line looks for its neighbours

    // Columns of white space in front of the text, -1 for a line without text.
    function indentWidth(text, tabSize) {
        let columns = 0;
        for (let index = 0; index < text.length; index += 1) {
            const sign = text[index];
            if (sign === '\t') columns += tabSize - columns % tabSize;
            else if (sign === ' ') columns += 1;
            else return sign === '\r' ? -1 : columns;
        }
        return -1;
    }

    // An empty line goes on with the block around it. Where the blocks above and below differ it belongs to the inner one if
    // that has brackets, because its end is still to come. In Python and YAML (offSide) the outer one goes on.
    function indentLevels({ text, lines, unit, tabSize, offSide }) {
        const widths = new Map();
        const widthOf = line => {
            if (!widths.has(line)) widths.set(line, indentWidth(text(line), tabSize));
            return widths.get(line);
        };
        const beside = (line, step) => {
            for (let away = 1; away <= EMPTY_REACH; away += 1) {
                const other = line + step * away;
                if (other < 1 || other > lines) return -1;
                if (widthOf(other) >= 0) return widthOf(other);
            }
            return -1;
        };
        return line => {
            if (line < 1 || line > lines) return 0;
            const width = widthOf(line);
            if (width >= 0) return Math.ceil(width / unit);
            const above = beside(line, -1);
            const below = beside(line, 1);
            if (above < 0 || below < 0) return 0;
            if (above === below || (above > below && offSide)) return Math.ceil(below / unit);
            return 1 + Math.floor(Math.min(above, below) / unit);
        };
    }

    // The block the caret is in. On the line that opens or closes a block it is that block. from and to end at first and last:
    // what lies outside of them is not looked at.
    function caretBlock(levelOf, caret, first, last) {
        let level = levelOf(caret);
        let start = caret;
        if (caret < last && levelOf(caret + 1) > level) {
            level += 1;
            start = caret + 1;
        } else if (caret > first && levelOf(caret - 1) > level) {
            level += 1;
            start = caret - 1;
        }
        if (!level) return null;
        let from = start;
        let to = start;
        while (from > first && levelOf(from - 1) >= level) from -= 1;
        while (to < last && levelOf(to + 1) >= level) to += 1;
        return { level, from, to };
    }

    // One upright line for as long as the rows are at least that deep. active: { level, from, to } in places of the list.
    function guideRuns(levels, active) {
        const runs = [];
        const open = [];
        for (let place = 0; place <= levels.length; place += 1) {
            const level = place < levels.length ? levels[place] : 0;
            while (open.length > level) {
                const column = open.length - 1;
                const from = open.pop();
                runs.push({ column, from, to: place - 1, active: !!active && active.level === column + 1 && from <= active.to && place - 1 >= active.from });
            }
            while (open.length < level) open.push(place);
        }
        return runs.sort((a, b) => a.from - b.from || a.column - b.column);
    }

    // The path is that of an SVG, counted from left and top.
    function guideShape(bars, thick) {
        if (!bars.length) return { left: 0, top: 0, width: 0, height: 0, path: '' };
        const left = Math.min(...bars.map(bar => bar.x));
        const top = Math.min(...bars.map(bar => bar.y));
        const short = value => +value.toFixed(3);
        return {
            left, top,
            width: Math.max(...bars.map(bar => bar.x)) + thick - left,
            height: Math.max(...bars.map(bar => bar.y + bar.height)) - top,
            path: bars.map(bar => `M${short(bar.x - left)} ${short(bar.y - top)}h${short(thick)}v${short(bar.height)}h${short(-thick)}z`).join('')
        };
    }

    return { indentWidth, indentLevels, caretBlock, guideRuns, guideShape };
});
