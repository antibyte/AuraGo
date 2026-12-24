    // With "word wrap" on, the rest of a long line goes on under the first letter of the line instead of at the left edge. Only
    // the lines on screen are looked at, and only their first characters, so the length of a file or of a line does not matter.

    const WRAP_INDENT_MAX_COLUMNS = 32;
    const wrapIndentExtensions = new WeakMap();

    // Columns of the white space in front. Tab stops count from the edge of the text, which moves with the indentation: with a
    // tab in front only whole tab stops keep the first row in place.
    function wrapIndentColumns(text, tabSize) {
        let columns = 0;
        let tab = false;
        for (let index = 0; index < text.length && columns < WRAP_INDENT_MAX_COLUMNS; index++) {
            if (text[index] === '\t') {
                tab = true;
                columns += tabSize - columns % tabSize;
            } else if (text[index] === ' ') columns += 1;
            else break;
        }
        const most = Math.min(columns, WRAP_INDENT_MAX_COLUMNS);
        return tab ? most - most % tabSize : most;
    }

    function wrapIndentExtension(cm) {
        if (!cm.ViewPlugin || !cm.RangeSetBuilder) return null;
        if (!wrapIndentExtensions.has(cm)) {
            const marks = new Map();
            const mark = columns => {
                if (!marks.has(columns)) marks.set(columns, cm.Decoration.line({ attributes: { style: `padding-left:${columns}ch;text-indent:-${columns}ch` } }));
                return marks.get(columns);
            };
            wrapIndentExtensions.set(cm, cm.ViewPlugin.fromClass(class {
                constructor(view) { this.read(view); }

                update(update) {
                    if (update.docChanged || update.viewportChanged || this.wrap !== editorSettings().wordWrap || this.tabSize !== update.state.tabSize) this.read(update.view);
                }

                read(view) {
                    this.wrap = editorSettings().wordWrap;
                    this.tabSize = view.state.tabSize;
                    const builder = new cm.RangeSetBuilder();
                    if (this.wrap) {
                        const doc = view.state.doc;
                        let next = 0;
                        for (const { from, to } of view.visibleRanges) {
                            for (let pos = Math.max(from, next); pos <= to;) {
                                const line = doc.lineAt(pos);
                                const columns = wrapIndentColumns(doc.sliceString(line.from, Math.min(line.to, line.from + WRAP_INDENT_MAX_COLUMNS)), this.tabSize);
                                if (columns) builder.add(line.from, line.from, mark(columns));
                                next = pos = line.to + 1;
                            }
                        }
                    }
                    this.decorations = builder.finish();
                }
            }, { decorations: plugin => plugin.decorations }));
        }
        return wrapIndentExtensions.get(cm);
    }
