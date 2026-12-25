/* CSV and TSV as rows and cells. Reading only notes where every row begins, in slices, so that a file with a million rows
   blocks nothing; the cells of a row are cut out when somebody looks at them. Nothing here computes: a cell with a formula
   is its text. Pure functions without DOM access and without texts. Runs in the code-studio bundle
   (window.CodeStudioCsvModel) and under node (csv-model.test.cjs). */
(function (root, factory) {
    'use strict';
    const api = factory();
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    if (root) root.CodeStudioCsvModel = api;
})(typeof window !== 'undefined' ? window : null, () => {
    'use strict';

    const SEPARATORS = [',', ';', '\t', '|'];
    const QUOTE = 34, LF = 10, CR = 13;
    const SAMPLE_ROWS = 60;
    const SLICE = 400000; // characters between two looks at the clock

    /* ---- Rows ---- */

    // Finds the rows of a text: starts[i] is where row i begins, lines[i] its line in the file, counted from zero. A row can
    // have several lines, because a cell in quotes can. brokenLine: the line of a quote that never ends; from there on
    // quotes are ordinary letters, or the rest of the file would be one cell.
    function createReader(text, separator) {
        const cut = separator.charCodeAt(0);
        let starts = new Uint32Array(1024), lines = new Uint32Array(1024);
        let count = 0, at = 0, line = 0, columns = 0;
        let plain = false, brokenLine = -1;

        function add(offset) {
            if (count === starts.length) {
                const more = new Uint32Array(count * 2), moreLines = new Uint32Array(count * 2);
                more.set(starts);
                moreLines.set(lines);
                starts = more;
                lines = moreLines;
            }
            starts[count] = offset;
            lines[count] = line;
            count += 1;
        }

        // Reads one row and stands behind its line break. False when a quote in it never ends.
        function readRow() {
            const begin = at, firstLine = line;
            let cells = 1, fresh = true;
            for (;;) {
                const code = at < text.length ? text.charCodeAt(at) : -1;
                if (code === QUOTE && fresh && !plain) {
                    let end = at + 1;
                    for (;;) {
                        end = text.indexOf('"', end);
                        if (end < 0) break;
                        if (text.charCodeAt(end + 1) !== QUOTE) break;
                        end += 2;
                    }
                    if (end < 0) {
                        at = begin;
                        line = firstLine;
                        brokenLine = firstLine;
                        plain = true;
                        return false;
                    }
                    for (let next = text.indexOf('\n', at); next >= 0 && next < end; next = text.indexOf('\n', next + 1)) line += 1;
                    at = end + 1;
                    fresh = false;
                    continue;
                }
                fresh = false;
                if (code === cut) {
                    cells += 1;
                    fresh = true;
                } else if (code === LF || code < 0) {
                    if (cells > columns) columns = cells;
                    if (code === LF) {
                        at += 1;
                        line += 1;
                    }
                    return true;
                }
                at += 1;
            }
        }

        return {
            // Reads on until time is up, and answers whether it has read everything. now() is a clock in milliseconds.
            read(now = () => 0, until = Infinity) {
                let look = at + SLICE;
                while (at < text.length) {
                    const begin = at, first = line;
                    if (!readRow()) continue;
                    const row = line;
                    line = first;
                    add(begin);
                    line = row;
                    if (at >= look) {
                        if (now() >= until) return false;
                        look = at + SLICE;
                    }
                }
                return true;
            },
            get done() { return at >= text.length; },
            table() { return { text, separator, starts, lines, count, columns, plainFrom: brokenLine < 0 ? Infinity : brokenLine, brokenLine }; }
        };
    }

    function sourceOf(table, row) {
        let end = row + 1 < table.count ? table.starts[row + 1] : table.text.length;
        if (table.text.charCodeAt(end - 1) === LF) end -= 1;
        if (end > table.starts[row] && table.text.charCodeAt(end - 1) === CR) end -= 1;
        return table.text.slice(table.starts[row], end);
    }

    // The cells of a row as they are meant: without their quotes. A row with fewer cells than the others is just shorter.
    function cellsOf(table, row) {
        if (row < 0 || row >= table.count) return [];
        return splitRow(sourceOf(table, row), table.separator, table.lines[row] >= table.plainFrom);
    }

    function splitRow(source, separator, plain) {
        if (plain || !source.includes('"')) return source.split(separator);
        const cells = [];
        let at = 0;
        for (;;) {
            if (source.charCodeAt(at) === QUOTE) {
                let value = '', from = at + 1;
                for (;;) {
                    const quote = source.indexOf('"', from);
                    if (quote < 0) {
                        value += source.slice(from);
                        from = source.length;
                        break;
                    }
                    value += source.slice(from, quote);
                    from = quote + 1;
                    if (source.charCodeAt(from) !== QUOTE) break;
                    value += '"';
                    from += 1;
                }
                // What stands between the closing quote and the next separator belongs to the cell too.
                const next = source.indexOf(separator, from);
                cells.push(value + source.slice(from, next < 0 ? source.length : next));
                if (next < 0) return cells;
                at = next + separator.length;
            } else {
                const next = source.indexOf(separator, at);
                cells.push(source.slice(at, next < 0 ? source.length : next));
                if (next < 0) return cells;
                at = next + separator.length;
            }
        }
    }

    // One cell. Sorting asks for one of every row, and most rows have no quotes.
    function cellOf(table, row, column) {
        const source = sourceOf(table, row);
        if (source.includes('"') && table.lines[row] < table.plainFrom) return splitRow(source, table.separator, false)[column] || '';
        let at = 0;
        for (let skip = column; skip > 0; skip -= 1) {
            at = source.indexOf(table.separator, at) + 1;
            if (!at) return '';
        }
        const next = source.indexOf(table.separator, at);
        return next < 0 ? source.slice(at) : source.slice(at, next);
    }

    /* ---- What kind of table it is ---- */

    // The separator is the one that cuts the first rows into the same number of cells, and into more than one.
    function detectSeparator(text, path) {
        if (/\.(tsv|tab)$/i.test(String(path || ''))) return '\t';
        const named = /^sep=(.)\r?\n/i.exec(text);
        if (named) return named[1];
        const sample = text.slice(0, 200000);
        let best = ',', most = 0;
        for (const separator of SEPARATORS) {
            const reader = createReader(sample, separator);
            reader.read();
            const table = reader.table();
            const sizes = new Map();
            const rows = Math.min(SAMPLE_ROWS, table.count > 1 && sample.length < text.length ? table.count - 1 : table.count);
            for (let row = 0; row < rows; row += 1) {
                const { length } = cellsOf(table, row);
                sizes.set(length, (sizes.get(length) || 0) + 1);
            }
            // How many rows agree counts most, the number of cells decides between two that are equally even.
            for (const [length, count] of sizes) {
                if (length < 2) continue;
                const score = count / Math.max(1, rows) * 1000 + Math.min(length, 200) / 200;
                if (score > most) [best, most] = [separator, score];
            }
        }
        return best;
    }

    // "sep=;" in the first line is a note for a spreadsheet and no row.
    function firstRow(table) { return table.count > 1 && table.starts[0] === 0 && /^sep=.\r?$/i.test(table.text.slice(0, table.starts[1] - 1)) ? 1 : 0; }

    // "." or "," for the sign before the decimals, '' for a text that is no number.
    function decimalSign(text) {
        const value = text.trim().replace(/^[+-]?[\s\u00a0]*(?:[$\u20ac\u00a3%][\s\u00a0]*)?/, '').replace(/[\s\u00a0]*[%$\u20ac\u00a3]$/, '');
        if (!/^\d/.test(value) && !/^[.,]\d/.test(value)) return '';
        if (/^\d+$/.test(value) || /^\d+(?:[.]\d+)?(?:e[+-]?\d+)?$/i.test(value) || /^\d{1,3}(?:[,'\u2019 \u00a0\u202f]\d{3})+(?:\.\d+)?$/.test(value) || /^\.\d+$/.test(value)) return '.';
        if (/^\d+,\d+$/.test(value) || /^\d{1,3}(?:[. \u00a0\u202f]\d{3})+(?:,\d+)?$/.test(value) || /^,\d+$/.test(value)) return ',';
        return '';
    }

    function numberOf(text, sign) {
        if (/^-?\d+(?:[.,]\d*)?$/.test(text) && !(sign === ',' ? text.includes('.') : text.includes(','))) return Number(text.replace(',', '.'));
        const found = decimalSign(text);
        if (!found) return NaN;
        let value = text.replace(/[^\d.,eE+-]/g, '');
        // "1.234" is a thousand and more where a comma stands before the decimals.
        value = sign === ',' ? value.replace(/\./g, '').replace(',', '.') : value.replace(/,/g, '');
        return Number(value);
    }

    // What a column holds, from a look at some of its cells: { number, sign }. Empty cells say nothing.
    function columnKind(values) {
        let numbers = 0, commas = 0, filled = 0;
        for (const value of values) {
            if (!value.trim()) continue;
            filled += 1;
            const sign = decimalSign(value);
            if (sign) numbers += 1;
            if (sign === ',') commas += 1;
        }
        const number = filled > 0 && numbers / filled >= 0.8;
        return { number, sign: number && commas ? ',' : '.' };
    }

    // The rows a look at the table is taken from: some at the start and some spread over the rest.
    function sampleRows(table, from, most = 200) {
        const rows = [];
        const count = table.count - from;
        for (let i = 0; i < Math.min(count, most / 2); i += 1) rows.push(from + i);
        const step = Math.max(1, Math.floor((count - rows.length) / (most / 2)));
        for (let row = from + rows.length; row < table.count && rows.length < most; row += step) rows.push(row);
        return rows;
    }

    // Kinds and widths of the columns: [{ number, sign, letters }]. letters is the length most cells stay
    // below; in a short table it is that of the longest one.
    function lookAtColumns(table, from) {
        const rows = sampleRows(table, from).map(row => cellsOf(table, row));
        return Array.from({ length: table.columns }, (_, column) => {
            const values = rows.map(cells => cells[column] || '');
            const lengths = values.map(value => (value.includes('\n') ? Math.max(...value.split('\n').map(line => line.length)) : value.length)).sort((a, b) => a - b);
            return { ...columnKind(values), letters: lengths[Math.ceil((lengths.length - 1) * 0.95)] || 0 };
        });
    }

    // Is the first row the names of the columns? They are there, none is a number, and no two are the same.
    function hasHeader(table, from = 0) {
        if (table.count - from < 2) return false;
        const cells = cellsOf(table, from).map(cell => cell.trim());
        if (cells.some(cell => !cell || decimalSign(cell)) || new Set(cells).size < cells.length) return false;
        // A list of words has no names either. Numbers below, or cells of another length, tell a head from a row.
        const below = sampleRows(table, from + 1, 40).map(row => cellsOf(table, row));
        return cells.some((cell, column) => {
            const values = below.map(row => (row[column] || '').trim()).filter(Boolean);
            return values.length > 0 && (columnKind(values).number || !values.includes(cell));
        });
    }

    /* ---- Sorting ---- */

    const RUN = 4096; // rows that are sorted in one go; longer ones are merged from these

    // Sorts the rows from..count by a column, in slices like the reader: read(now, until) answers true when it is done, and
    // order() is the numbers of the rows. Empty cells stand last in both directions, and rows with the same value keep their
    // order. direction: 1 or -1.
    function createSorter(table, from, column, direction, locale) {
        const count = Math.max(0, table.count - from);
        const values = new Array(count);
        let order = new Uint32Array(count), other = new Uint32Array(count);
        let compare = null;
        let at = 0, stage = 'cells';
        let run = RUN, left = 0, a = 0, b = 0;

        function takeOrder() {
            const { number, sign } = columnKind(sampleRows(table, from, 400).map(row => values[row - from]));
            if (number) {
                // Words among the numbers come after them, and what is empty after both.
                const keys = new Float64Array(count);
                for (let i = 0; i < count; i += 1) {
                    const value = values[i] ? numberOf(values[i], sign) * direction : Infinity;
                    keys[i] = Number.isNaN(value) ? Number.MAX_VALUE : value;
                }
                return (x, y) => (keys[x] < keys[y] ? -1 : keys[x] > keys[y] ? 1 : x - y);
            }
            const { compare: words } = new Intl.Collator(locale, { numeric: true });
            return (x, y) => (!values[x] || !values[y] ? (values[x] ? 0 : 1) - (values[y] ? 0 : 1) : words(values[x], values[y]) * direction) || x - y;
        }

        // Puts two sorted runs together, a part at a time.
        function merge() {
            const middle = Math.min(count, left + run), end = Math.min(count, left + 2 * run);
            for (let steps = 0; steps < RUN && a + b < end - left; steps += 1) {
                const first = left + a < middle && (middle + b >= end || compare(order[left + a], order[middle + b]) <= 0);
                other[left + a + b] = first ? order[left + a] : order[middle + b];
                if (first) a += 1;
                else b += 1;
            }
            if (a + b < end - left) return;
            a = b = 0;
            left = end;
            if (left < count) return;
            [order, other] = [other, order];
            left = 0;
            run *= 2;
        }

        function step() {
            if (stage === 'cells') {
                for (const end = Math.min(count, at + RUN); at < end; at += 1) values[at] = cellOf(table, from + at, column).trim();
                if (at < count) return;
                compare = takeOrder();
                for (let i = 0; i < count; i += 1) order[i] = i;
                [at, stage] = [0, 'runs'];
            } else if (stage === 'runs') {
                order.subarray(at, at + RUN).sort(compare);
                at += RUN;
                if (at >= count) stage = 'merge';
            } else if (run < count) merge();
            else stage = 'done';
        }

        return {
            read(now = () => 0, until = 1) {
                while (stage !== 'done' && now() < until) step();
                return stage === 'done';
            },
            order: () => order.map(row => row + from)
        };
    }

    function sortRows(table, from, column, direction, locale) {
        const sorter = createSorter(table, from, column, direction, locale);
        sorter.read();
        return sorter.order();
    }

    // A, B ... Z, AA for columns without a name.
    function columnName(index) {
        let name = '';
        for (let rest = index + 1; rest > 0; rest = Math.floor((rest - 1) / 26)) name = String.fromCharCode(65 + (rest - 1) % 26) + name;
        return name;
    }

    // The row that a line of the file belongs to.
    function rowOfLine(table, line) {
        let low = 0, high = table.count - 1;
        while (low < high) {
            const middle = (low + high + 1) >> 1;
            if (table.lines[middle] <= line) low = middle;
            else high = middle - 1;
        }
        return Math.max(0, low);
    }

    return { SEPARATORS, createReader, cellsOf, cellOf, detectSeparator, firstRow, columnKind, lookAtColumns, hasHeader, createSorter, sortRows, columnName, rowOfLine, numberOf, decimalSign };
});
