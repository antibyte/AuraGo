    // The numbers beside a comparison or a patch (patch-view.js), the signs of the changed lines and the buttons of a change: one
    // cell for every line and for every row between the lines that has something to say here.
    //
    // CodeMirror's own gutter gives its cells away by their place on the screen and leaves the page while it does so. With three
    // of them on two sides every step of scrolling worked out the look of some hundred cells again. Here a cell belongs to its
    // line: it stays while the line is there, and only new lines get new ones. The place of a cell and the width of the gutter
    // are known without measuring anything.
    //
    //   cell = { tone, old, own, change, finding }    look, the two numbers, the change whose buttons stand here, and the mark of a review
    //
    // Rows between the lines are widgets with a method cell(value, side), see diff-rows.js.

    function diffGutter(cm, { field, sideOf }) {
        const digitsOf = doc => Math.max(2, String(doc.lines).length);

        // The cell of a line of the editor.
        function lineCell(value, side, line, marks) {
            const { shown } = value;
            const own = side === 'a' ? 'a' : 'b';
            const change = shown.list[DIFF.firstFrom(shown.list, line, own)];
            const changed = !!change && change[own + '0'] <= line && line < change[own + '1'];
            const first = changed && side !== 'a' && line === change.b0 && (side === 'b' || change.a0 === change.a1);
            return {
                tone: !changed ? '' : own === 'a' || shown.gone ? 'is-del' : 'is-add',
                old: side === 'ab' && !changed ? DIFF.lineAcross(shown.list, line, 'b') + 1 : '', own: line + 1, change: first ? change : null,
                finding: MARKS.marksAt(marks, line + 1)[0] || null
            };
        }

        return cellGutter(cm, {
            changed: update => update.startState.field(field) !== update.state.field(field) || editorMarks(update.startState, 'review') !== editorMarks(update.state, 'review'),
            read({ state: editorState }) {
                const value = editorState.field(field);
                if (!value.shown) return null;
                const side = editorState.facet(sideOf);
                const marks = editorMarks(editorState, 'review');
                return {
                    digits: Math.max(digitsOf(value.shown.a), digitsOf(value.shown.b)), both: side === 'ab', acts: value.shown.acts || null, here: value.here,
                    ofLine: line => lineCell(value, side, line, marks), ofRow: widget => widget.cell(value, side)
                };
            }
        });
    }

    // source: { changed(update): something else than the place of the lines is different now, read(view): { digits, both: two
    // numbers, acts, here: the key of the change of the caret, ofLine(line) and ofRow(widget): their cells } or null }
    function cellGutter(cm, source) {
        const { EditorView, ViewPlugin } = cm;
        return ViewPlugin.fromClass(class {
            constructor(view) {
                this.cells = new Map();
                this.dom = document.createElement('div');
                this.dom.className = 'cm-gutters cm-gutters-before cs-diff-gutter';
                this.dom.setAttribute('aria-hidden', 'true'); // The lines say it themselves, and every action is a command.
                view.scrollDOM.insertBefore(this.dom, view.contentDOM);
                this.draw(view);
            }

            update(update) {
                if (update.selectionSet || update.geometryChanged || editorMoved(update) || source.changed(update)) this.draw(update.view);
            }

            draw(view) {
                const { doc, selection } = view.state;
                const now = source.read(view);
                if (!now) return;
                const active = new Set(selection.ranges.map(range => doc.lineAt(range.head).number - 1));
                const { scaleY } = view;
                const top = view.documentPadding.top;
                this.size(now.digits, view.contentHeight / scaleY);
                const before = this.cells;
                this.cells = new Map();
                const put = (key, block, cell, isActive) => {
                    const item = before.get(key) || this.add();
                    before.delete(key);
                    this.cells.set(key, item);
                    this.fill(item, cell, (block.top + top) / scaleY, block.height / scaleY, now, isActive);
                };
                view.viewportLineBlocks.forEach(block => {
                    const line = doc.lineAt(block.from).number - 1;
                    let text = false;
                    (Array.isArray(block.type) ? block.type : [block]).forEach((part, index) => {
                        if (part.widget) {
                            const cell = part.widget.cell && now.ofRow(part.widget);
                            if (cell) put(line + '/' + index, part, cell, false);
                        } else if (!text) {
                            text = true;
                            const cell = now.ofLine(line);
                            if (cell) put(line, part, cell, active.has(line));
                        }
                    });
                });
                before.forEach(item => item.dom.remove());
            }

            size(digits, height) {
                if (this.digits !== digits) this.dom.style.setProperty('--cs-diff-digits', this.digits = digits);
                if (this.height !== height) this.dom.style.minHeight = (this.height = height) + 'px';
            }

            add() {
                const dom = document.createElement('div');
                const text = document.createTextNode('');
                dom.append(text);
                this.dom.append(dom);
                return { dom, text, top: -1, height: -1, look: '', acts: null, key: null, room: null, sign: null, finding: '' };
            }

            // Only what is different is written: most cells of a step stay as they are. The second number begins at a tab stop.
            fill(item, { tone = '', old = '', own = '', change = null, finding = null }, top, height, { digits, both, acts, here }, isActive) {
                const { dom } = item;
                const wanted = change && acts;
                const look = 'cs-diff-cell' + (tone && ' ' + tone) + (isActive ? ' is-active' : '') + (wanted && here === change.key ? ' is-here' : '') + (finding ? ' has-finding' : '');
                const number = !old && !own ? '' : (both ? String(old).padStart(digits) + '\t' : '') + String(own).padStart(digits);
                if (item.look !== look) dom.className = item.look = look;
                if (item.top !== top) dom.style.top = (item.top = top) + 'px';
                if (item.height !== height) dom.style.height = (item.height = height) + 'px';
                if (item.text.data !== number) item.text.data = number;
                const found = finding ? `${finding.id} ${finding.edited}` : '';
                if (item.finding !== found) {
                    if (item.sign) item.sign.remove();
                    item.finding = found;
                    item.sign = finding && drawDiffFinding(finding);
                    if (item.sign) dom.append(item.sign);
                }
                if (item.acts === wanted && (!wanted || item.key === change.key)) return;
                if (item.room) item.room.remove();
                Object.assign(item, { acts: wanted, key: wanted && change.key, room: wanted && drawDiffActs(wanted, change.key) });
                if (item.room) dom.prepend(item.room);
            }

            destroy() {
                this.dom.remove();
            }
        }, {
            provide: plugin => EditorView.coveredMargins.of(view => {
                const own = view.plugin(plugin);
                return own ? { left: own.dom.getBoundingClientRect().right, elt: own.dom } : null;
            })
        });
    }
