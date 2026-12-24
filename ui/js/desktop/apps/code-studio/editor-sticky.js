    // The first lines of the blocks that go on below stay at the upper edge of the editor: the function, the loop in it, the
    // condition in that. At most four, the outer ones. A click goes to the line. Which rows are there and how the end of a
    // block pushes its row out is worked out in sticky-model.js; here it is found out which blocks a line lies in: from the
    // syntax tree, from the headings of a Markdown text, or from the indentation where there is no tree with blocks.
    //
    // The caret never goes below the rows. Whatever scrolls to it leaves room for the heads of the blocks it is in
    // (EditorView.scrollMargins), so arrow keys, "find next" and "go to line" need nothing of their own.

    const STICKY_MODEL = window.CodeStudioStickyModel;
    const STICKY_ROWS = 4;
    const STICKY_COLUMNS = 400; // so much of a head is shown
    const STICKY_SOON_MS = 250; // after the last change of the text that moves no line
    const STICKY_INDENTED = new Set(['shell', 'dockerfile', 'toml', 'wasbas']);
    const STICKY_PROSE = /\.(txt|log|csv|tsv|lock|out|diff|patch|adoc|rst)$/i;
    const STICKY_ELEMENTS = new Set(['Element', 'JSXElement']);

    const stickyParts = onceForEditor(cm => {
        const tabOf = cm.Facet.define(); // { path, language } of the file in the editor

        /* ---- The blocks around a line ---- */

        const inTree = new WeakMap(); // by syntax tree: line => scopes, and the headings

        function scopesOf(editorState, line) {
            const [tab] = editorState.facet(tabOf);
            if (STICKY_INDENTED.has(tab.language) || !tab.language) return STICKY_PROSE.test(tab.path) ? [] : indented(editorState)(line);
            const tree = cm.syntaxTree(editorState);
            if (!inTree.has(tree)) inTree.set(tree, { lines: new Map(), headings: tab.language === 'markdown' ? headingsOf(editorState, tree) : null });
            const known = inTree.get(tree);
            if (known.headings) return known.headings(line);
            if (!known.lines.has(line)) known.lines.set(line, treeScopes(editorState, tree, line));
            return known.lines.get(line);
        }

        const byDocument = new WeakMap();

        function indented({ doc, tabSize }) {
            if (!byDocument.has(doc)) {
                const text = line => {
                    const { from, to } = doc.line(line);
                    return doc.sliceString(from, Math.min(to, from + STICKY_COLUMNS));
                };
                byDocument.set(doc, STICKY_MODEL.indentScopes({ text, lines: doc.lines, tabSize }));
            }
            return byDocument.get(doc);
        }

        function headingsOf({ doc }, tree) {
            const headings = [];
            for (let node = tree.topNode.firstChild; node; node = node.nextSibling) {
                const heading = /^(?:ATX|Setext)Heading(\d)$/.exec(node.name);
                if (heading) headings.push({ line: doc.lineAt(node.from).number, level: Number(heading[1]) });
            }
            return STICKY_MODEL.headingScopes(headings, doc.lines);
        }

        // Every node around the line that can be folded is a block. The page and its body say nothing about the place.
        function treeScopes(editorState, tree, number) {
            const { doc } = editorState;
            const line = doc.line(number);
            const scopes = new Map();
            const at = Math.min(line.to, line.from + STICKY_COLUMNS);
            for (let node = tree.resolveInner(at, -1); node && !node.type.isTop; node = node.parent) {
                if (/Comment|String/.test(node.name)) continue;
                const first = doc.lineAt(node.from);
                let end = 0;
                if (STICKY_ELEMENTS.has(node.name)) end = /^\s*<(?:html|body)\b/i.test(doc.sliceString(first.from, first.from + 60)) ? 0 : doc.lineAt(node.to).number;
                else if (first.length <= STICKY_COLUMNS) {
                    const fold = cm.foldable(editorState, first.from, first.to);
                    end = fold ? doc.lineAt(Math.min(fold.to, doc.length)).number : 0;
                }
                if (end <= first.number || end < number) continue;
                const head = headOf(doc, node, first);
                if (head && !scopes.has(head)) scopes.set(head, { line: head, end });
            }
            return [...scopes.values()].sort((a, b) => a.line - b.line);
        }

        // Where a block begins with a bracket alone, or behind the parameters in the lines above, the part in front of it
        // says what it is: "func Put(" and not ") error {" or ": size(0) {". 0 for a block without a head, such as an object
        // in a list.
        function headOf(doc, block, first) {
            const says = line => {
                const text = doc.sliceString(line.from, Math.min(line.to, line.from + STICKY_COLUMNS));
                const begins = line === first && block.from === line.from + text.length - text.trimStart().length;
                return /^\s*[^\s)\]}{[(]/.test(text) && (begins || !/^\s*[:,]/.test(text));
            };
            let node = block;
            for (let steps = 0, line = first; steps < 8; steps += 1) {
                if (says(line)) return line.number;
                const before = node.prevSibling;
                if (!before || /Statement$/.test(before.name) || doc.sliceString(before.to, Math.min(node.from, before.to + 200)).trim()) return 0;
                node = before;
                line = doc.lineAt(node.from);
            }
            return 0;
        }

        /* ---- The rows ---- */

        // The heads change with nearly every step of the wheel. The elements stay and get other text, because a new one costs
        // much more here: every rule of the desktop is tried on it.
        function showLine(code, next) {
            const line = code.firstChild;
            if (!line) {
                code.append(next);
                return;
            }
            const nodes = [...next.childNodes];
            nodes.forEach((node, index) => {
                const old = line.childNodes[index];
                if (!old) line.append(node);
                else if (old.nodeName !== node.nodeName) old.replaceWith(node);
                else {
                    if (old.className !== node.className) old.className = node.className;
                    if (old.textContent !== node.textContent) (old.firstChild || old).data = node.textContent;
                }
            });
            while (line.childNodes.length > nodes.length) line.lastChild.remove();
        }

        const plugin = cm.ViewPlugin.fromClass(class {
            constructor(view) {
                this.view = view;
                this.rows = [];
                this.height = 0;
                this.late = 0;
                this.faces = { of: null, lines: new Map() };
                this.box = document.createElement('div');
                this.box.className = 'cs-sticky';
                this.box.setAttribute('aria-hidden', 'true'); // Every line in it stands in the text as well.
                this.list = document.createElement('div');
                this.list.className = 'cs-sticky-rows';
                this.list.hidden = true;
                this.box.append(this.list);
                this.list.addEventListener('mousedown', event => event.preventDefault());
                this.list.addEventListener('click', event => this.open(event));
                view.scrollDOM.prepend(this.box);
                this.measure = { key: this, read: () => this.read(), write: seen => this.write(seen) };
                this.onScroll = () => view.requestMeasure(this.measure);
                view.scrollDOM.addEventListener('scroll', this.onScroll, { passive: true });
                view.requestMeasure(this.measure);
            }

            update(update) {
                const other = update.transactions.some(transaction => transaction.reconfigured); // Such as the colours of brackets.
                if (other) this.faces.of = null;
                if (other || editorMoved(update)) this.view.requestMeasure(this.measure);
                else if (cm.syntaxTree(update.startState) !== cm.syntaxTree(update.state)) {
                    this.changedAt = performance.now();
                    if (!this.late) this.late = setTimeout(() => this.settle(), STICKY_SOON_MS);
                }
            }

            // Other heads, or other colours in them, when nobody has typed for a moment.
            settle() {
                const rest = STICKY_SOON_MS - (performance.now() - this.changedAt);
                this.late = rest > 5 ? setTimeout(() => this.settle(), rest) : 0;
                if (!this.late) this.view.requestMeasure(this.measure);
            }

            // The text of a head in the colours of the editor.
            face(line) {
                const { state: editorState } = this.view;
                const tree = cm.syntaxTree(editorState);
                if (this.faces.of !== tree) this.faces = { of: tree, lines: new Map() };
                const { lines } = this.faces;
                if (!lines.has(line)) {
                    const { from, to } = editorState.doc.line(line);
                    const text = editorState.doc.sliceString(from, Math.min(to, from + STICKY_COLUMNS));
                    const spans = withBracketColors(cm, editorState, highlightLines(cm, editorState, from, from + text.length), from, from + text.length);
                    lines.set(line, { text, from, spans, name: JSON.stringify([text, spans.map(span => [span.from - from, span.to - from, span.role])]) });
                }
                return lines.get(line);
            }

            read() {
                const { view } = this;
                const { doc, tabSize } = view.state;
                const { scrollDOM } = view;
                if (this.gone || !scrollDOM.clientWidth) return null;
                const rowHeight = view.defaultLineHeight;
                const { scaleX, scaleY } = view; // of the window; the heights of CodeMirror are in pixels of the screen
                const top = scrollDOM.scrollTop * scaleY - view.documentPadding.top;
                // Not more than a third of a low editor.
                const most = isHugeText(doc) || top <= 0 ? 0 : Math.min(STICKY_ROWS, Math.floor(scrollDOM.clientHeight * scaleY / 3 / rowHeight));
                const rows = STICKY_MODEL.stickyRows({
                    most, rowHeight, top,
                    lineAt: y => doc.lineAt(view.lineBlockAtHeight(y + 0.5).from).number, topOf: number => textBlock(view.lineBlockAt(doc.line(number).from)).top,
                    bottomOf: number => view.lineBlockAt(doc.line(number).from).bottom, scopesOf: number => scopesOf(view.state, number)
                });
                if (!rows.length) return { rows };
                rows.forEach(row => { row.shift /= scaleY; });
                const gutters = scrollDOM.querySelector('.cm-gutters');
                const numbers = gutters && gutters.querySelector('.cm-lineNumbers');
                const edge = gutters ? gutters.getBoundingClientRect() : null;
                return {
                    rows, rowHeight: rowHeight / scaleY, tabSize, scrollLeft: scrollDOM.scrollLeft, width: scrollDOM.clientWidth - minimapWidth(view),
                    gutter: gutters ? gutters.offsetWidth : 0, number: numbers ? (numbers.getBoundingClientRect().right - edge.left) / scaleX : 0
                };
            }

            write(seen) {
                const { list } = this;
                this.rows = seen ? seen.rows : [];
                list.hidden = !this.rows.length;
                this.height = 0;
                if (!this.rows.length) return;
                const { rows, rowHeight, tabSize, scrollLeft, width, gutter, number } = seen;
                this.height = rows.length * rowHeight + rows[rows.length - 1].shift;
                const style = (element, name, value) => { if (element.style[name] !== value) element.style[name] = value; };
                style(list, 'width', width + 'px');
                style(list, 'height', this.height + 'px');
                style(list, 'tabSize', String(tabSize));
                while (list.children.length > rows.length) list.lastChild.remove();
                rows.forEach(({ line, shift }, index) => {
                    let row = list.children[index];
                    if (!row) {
                        row = document.createElement('div');
                        row.className = 'cs-sticky-row';
                        row.append(document.createElement('span'), document.createElement('div'));
                        row.firstChild.className = 'cs-sticky-number';
                        row.lastChild.className = 'cs-sticky-code';
                        list.append(row);
                    }
                    const [label, code] = row.children;
                    const { name, text, spans, from } = this.face(line);
                    if (row.csFace !== name) {
                        row.csFace = name;
                        showLine(code, renderStaticLine(text, spans.filter(span => span.role !== 'plain'), from)); // The line itself is plain.
                    }
                    setText(label, String(line));
                    row.dataset.line = line;
                    style(row, 'top', index * rowHeight + shift + 'px');
                    style(row, 'height', rowHeight + 'px');
                    style(row, 'zIndex', String(rows.length - index)); // A row that is pushed out goes below the one above.
                    style(label, 'width', number + 'px');
                    style(code, 'left', gutter + 'px');
                    style(code.firstChild, 'transform', scrollLeft ? `translateX(${-scrollLeft}px)` : '');
                });
            }

            // Room for the heads of the blocks around the caret, see above.
            margin() {
                const { state: editorState, defaultLineHeight, scaleY, scrollDOM } = this.view;
                if (isHugeText(editorState.doc)) return 0;
                const { number } = editorState.doc.lineAt(editorState.selection.main.head);
                const above = scopesOf(editorState, number).filter(scope => scope.line < number).length;
                return Math.min(above, STICKY_ROWS, Math.floor(scrollDOM.clientHeight * scaleY / 3 / defaultLineHeight)) * defaultLineHeight / scaleY;
            }

            open(event) {
                const row = event.target.closest('.cs-sticky-row');
                if (!row) return;
                const { view } = this;
                const { from, text } = view.state.doc.line(Number(row.dataset.line));
                view.dispatch({ selection: { anchor: from + text.length - text.trimStart().length }, scrollIntoView: true, userEvent: 'select.pointer' });
                view.focus();
            }

            destroy() {
                this.gone = true; // A measurement may still be on its way.
                clearTimeout(this.late);
                this.view.scrollDOM.removeEventListener('scroll', this.onScroll);
                this.box.remove();
            }
        }, {
            provide: own => cm.EditorView.scrollMargins.of(view => {
                const sticky = view.plugin(own);
                return sticky ? { top: sticky.margin() } : null;
            })
        });
        return { tabOf, plugin };
    });

    registerSwitchedExtension('sticky-scroll', 'stickyScroll', {
        create(tab, cm) {
            const { tabOf, plugin } = stickyParts(cm);
            return [tabOf.of(tab), plugin];
        }
    });

    // How much of the upper edge the rows cover right now.
    function stickyHeight(view) {
        const plugin = view && view.plugin && stickyParts() ? view.plugin(stickyParts().plugin) : null;
        return plugin ? plugin.height : 0;
    }
