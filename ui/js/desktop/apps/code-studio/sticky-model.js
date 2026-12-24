// Which lines stay at the upper edge of the editor while their block goes on below, without a browser. A scope is a block
// with the line that says what it is: { line, end }, end is its last line. Lists of scopes go from the outer to the inner one.
//
//   stickyRows({ most, rowHeight, top, lineAt, topOf, bottomOf, scopesOf })   [{ line, end, shift }], shift <= 0 while the
//                                                                              end of the block pushes its row out
//   indentScopes({ text, lines, tabSize })      line => scopes, by the indentation alone
//   headingScopes([{ line, level }], lines)     line => scopes, for the chapters of a text
(function (root, factory) {
    const model = factory();
    if (typeof module === 'object' && module.exports) module.exports = model;
    else root.CodeStudioStickyModel = model;
})(typeof self !== 'undefined' ? self : this, function () {
    const SCAN_LINES = 4000; // so far up a block is looked for
    // Lines that stand under the head of a block and belong to it: end, next, fi, a bracket.
    const CLOSER = /^\s*(?:[)\]}]|(?:end|next|wend|loop|until|fi|done|esac)\b)/i;

    // A row has a slot. It is taken when the line of the slot lies in one block more than there are rows above, and the head
    // of that block is out of sight.
    function stickyRows({ most, rowHeight, top, lineAt, topOf, bottomOf, scopesOf }) {
        const rows = [];
        while (rows.length < most) {
            const place = rows.length;
            const y = top + place * rowHeight;
            const scopes = scopesOf(lineAt(y));
            const scope = scopes[place];
            if (!scope || (place && scopes[place - 1].line !== rows[place - 1].line) || topOf(scope.line) >= y) break;
            const shift = Math.min(0, bottomOf(scope.end) - y - rowHeight);
            if (shift <= -rowHeight) break;
            rows.push({ line: scope.line, end: scope.end, shift });
        }
        return rows;
    }

    function widthOfIndent(text, tabSize) {
        let columns = 0;
        for (const sign of text) {
            if (sign === '\t') columns += tabSize - columns % tabSize;
            else if (sign === ' ') columns += 1;
            else return sign === '\r' ? -1 : columns;
        }
        return -1;
    }

    function indentScopes({ text, lines, tabSize }) {
        const widths = new Map();
        const parents = new Map();
        const widthOf = line => {
            if (!widths.has(line)) widths.set(line, widthOfIndent(text(line), tabSize));
            return widths.get(line);
        };
        // The next line above that lies further out, 0 for none. Every answer is a shortcut for the lines below it.
        const parentOf = line => {
            if (parents.has(line)) return parents.get(line);
            const width = widthOf(line);
            let above = width > 0 ? line - 1 : 0;
            for (let steps = 0; above > 0 && (widthOf(above) < 0 || widthOf(above) >= width); steps += 1) {
                if (steps >= SCAN_LINES) above = 0;
                else above = widthOf(above) === width && parents.has(above) ? parents.get(above) : above - 1;
            }
            parents.set(line, above);
            return above;
        };
        // An empty line and a line that closes a block lie in the block above them.
        const startOf = line => {
            let at = line;
            for (let steps = 0; at > 1 && widthOf(at) < 0 && steps < SCAN_LINES; steps += 1) at -= 1;
            return at;
        };
        // Only the next lines matter: the row goes when the end comes near.
        const endOf = (head, line) => {
            for (let next = line + 1; next <= Math.min(lines, line + 12); next += 1) {
                if (widthOf(next) < 0 || widthOf(next) > widthOf(head)) continue;
                return widthOf(next) === widthOf(head) && CLOSER.test(text(next)) ? next : next - 1;
            }
            return Math.min(lines, line + 12);
        };
        return line => {
            const scopes = [];
            let at = startOf(line);
            const width = widthOf(at);
            if (at === line && line < lines && widthOf(line + 1) > width && width >= 0) scopes.push({ line, end: endOf(line, line) });
            else if (at < line || CLOSER.test(text(at))) {
                // The head of the block that ends here has the same indentation.
                let head = at - 1;
                for (let steps = 0; at === line && head > 0 && steps < SCAN_LINES && (widthOf(head) < 0 || widthOf(head) > width); steps += 1) head -= 1;
                if (at === line && head > 0 && head < line - 1 && widthOf(head) === width) scopes.push({ line: head, end: line });
            }
            for (at = parentOf(at); at > 0; at = parentOf(at)) scopes.push({ line: at, end: endOf(at, line) });
            return scopes.reverse();
        };
    }

    function headingScopes(headings, lines) {
        return line => {
            let low = 0;
            for (let high = headings.length; low < high;) {
                const middle = (low + high) >> 1;
                if (headings[middle].line <= line) low = middle + 1;
                else high = middle;
            }
            const scopes = [];
            for (let index = low - 1, level = Infinity; index >= 0 && level > 1; index -= 1) {
                if (headings[index].level >= level) continue;
                level = headings[index].level;
                let next = low;
                while (next < headings.length && headings[next].level > level) next += 1;
                scopes.push({ line: headings[index].line, end: next < headings.length ? headings[next].line - 1 : lines });
            }
            return scopes.reverse();
        };
    }

    return { stickyRows, indentScopes, headingScopes };
});
