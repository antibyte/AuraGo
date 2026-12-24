// The rows between the lines, without a browser: what the providers answer becomes one row per line, in the order of the
// providers. A row without items only keeps its place, so that the code does not jump when its text is known later.
(function (root, factory) {
    const model = factory();
    if (typeof module === 'object' && module.exports) module.exports = model;
    else root.CodeStudioLensModel = model;
})(typeof self !== 'undefined' ? self : this, function () {
    const MOST_ROWS = 2000;

    // answers: [{ id, rows: [{ line, items: [{ text, title, tone, icon, run }] }] }], first provider first.
    function mergeLenses(answers, lines) {
        const byLine = new Map();
        for (const { id, rows } of answers) {
            for (const row of Array.isArray(rows) ? rows : []) {
                const line = Math.floor(Number(row && row.line));
                if (!(line >= 1 && line <= lines)) continue;
                if (!byLine.has(line)) byLine.set(line, { line, toLine: line, items: [] });
                for (const item of Array.isArray(row.items) ? row.items : []) {
                    if (item && item.text) byLine.get(line).items.push({ ...item, text: String(item.text), provider: id });
                }
            }
        }
        return Array.from(byLine.values()).sort((a, b) => a.line - b.line).slice(0, MOST_ROWS);
    }

    // What a row looks like. Two rows with the same face need no new drawing, whatever their functions are.
    function lensFace(items, indent) {
        return JSON.stringify([indent, items.map(({ text, title, tone, icon, run }) => [text, title || '', tone || '', icon || '', typeof run === 'function'])]);
    }

    // The columns in front of the first letter: the row begins above it.
    function indentColumns(text, tabSize) {
        let columns = 0;
        for (const sign of text) {
            if (sign === '\t') columns += tabSize - columns % tabSize;
            else if (sign === ' ') columns += 1;
            else return columns;
        }
        return 0;
    }

    return { mergeLenses, lensFace, indentColumns };
});
