    // Patches of more than one file, and of a file that is too large for a comparison: one editor to read with all of it, drawn
    // like a comparison in one column. Only the lines on the screen exist, however long the patch is.
    //
    //   const view = mountPatchView(body, tab, { patch, label, above, names, acts, act, kept });
    //     patch   from patch-model.js
    //     above   an element that stands over the text and goes away with it when it is scrolled
    //     names   false where the tab says already which file this is
    //     acts    [{ id, icon, title }] at the head of every file, act(id, file, { line }) does one of them. 'skip' is asked for when
    //             the lines that are left out are to be shown
    //     kept    what keep() answered before the tab went into the background
    //     onFold  after a file was folded or unfolded, or all of them
    //   view.changes, view.showFile(index), view.step(1), view.stepFile(1), view.foldAll(true), view.focus(), view.keep(), view.dispose()

    const PATCH_FILE_HEIGHT = 36; // the same in code-studio-diff.css

    const activePatch = () => { const tab = activeTab(); return tab && tab.patchView || null; };

    function mountPatchView(body, tab, { patch, label, above = null, names = true, acts = [], act = null, kept = null, onFold = () => {} }) {
        const target = state;
        const cm = target.cmModule;
        const { rows, files } = patch;
        const colours = createPatchColours(cm, patch);
        const shut = new Set(kept ? kept.shut : []);
        const { Decoration, EditorView, StateEffect, StateField, ViewPlugin, WidgetType } = cm;
        const fold = StateEffect.define();
        const paintCode = StateEffect.define();

        /* ---- The building, the one of a comparison ---- */

        const scroll = diffElement('cs-diff-scroll');
        const pane = diffElement('cs-diff-side');
        const now = diffElement('cs-patch-now');
        const bars = diffElement('cs-diff-bars is-one', diffElement('cs-diff-bar', diffElement('')));
        pane.dataset.side = 'ab';
        bars.hidden = true;
        bars.setAttribute('aria-hidden', 'true');
        scroll.append(...[above, now, diffElement('cs-diff-panes', pane)].filter(Boolean));
        body.dataset.diffMode = 'patch';
        body.replaceChildren(scroll, bars);

        /* ---- Rows between the lines ---- */

        class FileRow extends WidgetType {
            constructor(index, open) { super(); Object.assign(this, { index, open }); }

            eq(other) { return other.index === this.index && other.open === this.open; }

            get estimatedHeight() { return PATCH_FILE_HEIGHT; }

            toDOM() { return runWithInstance(target, () => drawPatchFile(files[this.index], this.index, this.open, acts)); }

            // The button that was pressed keeps the focus.
            updateDOM(element) { return Number(element.dataset.patchFile) === this.index && !!foldPatchFile(element, this.open); }

            cell() { return null; }

            ignoreEvent() { return true; }
        }

        class SkipRow extends WidgetType {
            constructor(row) { super(); this.row = row; }

            eq(other) { return other.row === this.row; }

            get estimatedHeight() { return DIFF_FOLD_HEIGHT; }

            toDOM() {
                const element = runWithInstance(target, () => drawPatchSkip(rows[this.row], !!act));
                element.csRow = this.row;
                return element;
            }

            cell() { return { tone: 'is-fold' }; }

            ignoreEvent() { return true; }
        }

        function drawBlocks(doc) {
            const blocks = [];
            const put = (from, to, widget) => blocks.push(Decoration.replace({ widget, block: true }).range(doc.line(from + 1).from, doc.line(to).to));
            files.forEach(({ row, end }, index) => {
                put(row, row + 1, names ? new FileRow(index, !shut.has(index)) : undefined);
                if (!shut.has(index)) rows.slice(row, end).forEach(({ kind }, at) => { if (kind === 'skip') put(row + at, row + at + 1, new SkipRow(row + at)); });
                else if (end > row + 1) put(row + 1, end);
            });
            return Decoration.set(blocks);
        }

        const field = StateField.define({
            create: ({ doc }) => drawBlocks(doc),
            update: (value, transaction) => (transaction.effects.some(effect => effect.is(fold)) ? drawBlocks(transaction.newDoc) : value),
            provide: own => [EditorView.decorations.from(own), EditorView.atomicRanges.of(({ state: editorState }) => editorState.field(own))]
        });

        /* ---- The lines ---- */

        const looks = { add: Decoration.line({ class: 'cs-diff-add' }), del: Decoration.line({ class: 'cs-diff-del' }), note: Decoration.line({ class: 'cs-patch-note' }) };
        const part = Decoration.mark({ class: 'cs-diff-part' });
        const roles = new Map();
        const roleMark = role => {
            if (!roles.has(role)) roles.set(role, Decoration.mark({ class: 'cs-syn-' + role }));
            return roles.get(role);
        };
        let inColour = false;
        const isMarked = ({ transactions }) => transactions.some(({ effects }) => effects.some(effect => effect.is(fold) || effect.is(paintCode)));
        const paint = ViewPlugin.fromClass(class {
            constructor(view) { this.read(view); }

            update(update) { if (update.viewportChanged || editorMoved(update) || isMarked(update)) this.read(update.view); }

            read({ state: { doc }, visibleRanges }) {
                const ranges = [];
                let next = 0;
                runWithInstance(target, () => visibleRanges.forEach(({ from, to }) => {
                    for (let index = Math.max(next, doc.lineAt(from).number - 1), last = doc.lineAt(to).number; index < last; index += 1) {
                        next = index + 1;
                        const { kind, tone, file } = rows[index];
                        if (shut.has(file) || kind === 'file' || kind === 'skip') continue;
                        const start = doc.line(index + 1).from;
                        const look = looks[kind === 'note' ? 'note' : tone];
                        if (look) ranges.push(look.range(start));
                        if (inColour) colours.spans(index).forEach(span => { if (span.to > span.from) ranges.push(roleMark(span.role).range(start + span.from, start + span.to)); });
                        colours.parts(index).forEach(([left, right]) => ranges.push(part.range(start + left, start + right)));
                    }
                }));
                this.decorations = Decoration.set(ranges, true);
            }
        }, { decorations: plugin => plugin.decorations });

        const digits = Math.max(2, String(patch.most).length);
        const numbers = cellGutter(cm, {
            changed: isMarked,
            read: () => ({
                digits, both: true, acts: null, here: null,
                ofLine(index) {
                    const { kind, tone, a, b, file } = rows[index];
                    return (kind === 'line' || kind === 'note') && !shut.has(file) ? { tone: tone ? 'is-' + tone : '', old: a || '', own: b || '' } : null;
                },
                ofRow: widget => widget.cell()
            })
        });

        /* ---- The editor ---- */

        const [settings, scheme] = [new cm.Compartment(), new cm.Compartment()];
        const texts = rows.map(row => (row.kind === 'note' ? patchNoteText(row, files[row.file]) : row.kind === 'skip' ? '' : row.text));
        const view = new EditorView({
            parent: pane, doc: cm.Text.of(texts.length ? texts : ['']), extensions: [
                field, paint, numbers, cm.EditorState.readOnly.of(true), EditorView.editable.of(false),
                EditorView.contentAttributes.of({ tabindex: '0', role: 'document', 'aria-label': label }),
                mountEditorExtensions(cm, tab, ['find-marks']).extensions, editorMarkExtensions(cm), specialCharMarks(cm), edgeMarks(cm, ({ contentDOM }) => contentDOM.querySelectorAll('.cs-diff-add, .cs-diff-del')),
                cm.drawSelection(), wrapIndentExtension(cm), EditorView.scrollMargins.of(() => ({ top: names ? PATCH_FILE_HEIGHT : 0 })),
                settings.of(editorSettingsExtensions(cm)), scheme.of(codeMirrorSchemeExtensions(cm)),
                // The other keys scroll the page: there is no caret to move.
                cm.keymap.of([{ key: 'Mod-a', preventDefault: true, run: () => { view.dispatch({ selection: { anchor: 0, head: view.state.doc.length }, userEvent: 'select' }); return true; } }]),
                EditorView.theme({ '.cm-selectionBackground': { background: 'var(--cs-selection) !important' }, '&.cm-focused .cm-selectionBackground': { background: 'var(--cs-selection-strong) !important' } }),
                EditorView.updateListener.of(bind(update => {
                    if (wraps !== view.lineWrapping) {
                        wraps = view.lineWrapping;
                        align.forgetWidth();
                    }
                    if (!update.geometryChanged && !update.heightChanged && !editorMoved(update)) return;
                    align.schedule();
                    overview.draw();
                    view.requestMeasure(look);
                }))
            ]
        });
        Object.assign(view, { csSettings: settings, csScheme: scheme, csLight: usesLightEditorTheme(), csScroller: scroll });
        let wraps = view.lineWrapping;
        const marks = PATCH.marksOf(patch);
        const align = createDiffAlign({ b: view, room: body.parentElement, bars, shown: () => ({ rowHeight: view.defaultLineHeight }), change() {} });
        const overview = mountDiffOverview(body, { view, scroller: scroll, shown: () => ({ list: marks, rowHeight: view.defaultLineHeight }), go: mark => showRow(mark.b0), above: () => pane.offsetTop });
        Object.assign(tab, { views: [view], textView: view });

        /* ---- Places ---- */

        // Where a row begins, from the top of everything in the scroller.
        const topOf = row => pane.offsetTop + view.documentPadding.top + view.lineBlockAt(view.state.doc.line(row + 1).from).top;
        const rowAt = height => view.state.doc.lineAt(view.lineBlockAtHeight(height - pane.offsetTop - view.documentPadding.top).from).number - 1;

        // Twice, because the heights of what was never on the screen are only estimated when long lines are wrapped.
        function scrollToRow(row, off) {
            const go = () => { scroll.scrollTop = topOf(row) - off; };
            go();
            requestAnimationFrame(() => { if (view.dom.isConnected) go(); });
        }

        function showRow(row) {
            const { file } = rows[row];
            if (shut.has(file)) setFold(file, false);
            scrollToRow(row, scroll.clientHeight / 3);
        }

        function showFile(index) {
            if (shut.has(index)) setFold(index, false);
            scrollToRow(files[index].row, 0);
        }

        // To the next change or file from the first one in sight. The place that was asked for last counts while it is there.
        let asked = null;
        function stepTo(places, step, off) {
            const from = asked && asked.top === Math.round(scroll.scrollTop) ? asked.row : rowAt(scroll.scrollTop + off + 2) - (step > 0 ? 1 : 0);
            const next = step > 0 ? places.find(row => row > from) : places.findLast(row => row < from);
            if (next === undefined) return false;
            if (off) showRow(next);
            else showFile(rows[next].file);
            requestAnimationFrame(() => { asked = { row: next, top: Math.round(scroll.scrollTop) }; });
            return true;
        }
        const starts = [...new Set(rows.map(({ change }) => change).filter(Boolean))].map(({ from }) => from);

        /* ---- The file whose lines are in sight ---- */

        // Measured with the editor, so that nothing is laid out twice.
        let shownFile = '';
        const look = {
            read() {
                const top = scroll.scrollTop;
                if (!names || !files.length || top <= pane.offsetTop) return null;
                const { file } = rows[rowAt(top)];
                const next = files[file + 1] ? topOf(files[file + 1].row) - top : Infinity;
                return topOf(files[file].row) < top - 1 && next > 0 ? { file, next } : null;
            },
            write: bind(found => {
                const name = found ? `${found.file}/${shut.has(found.file)}` : '';
                if (name !== shownFile) {
                    shownFile = name;
                    if (found) now.replaceChildren(drawPatchFile(files[found.file], found.file, !shut.has(found.file), acts));
                    now.hidden = !found;
                }
                if (found) now.style.translate = `0 ${Math.min(0, Math.round(found.next - PATCH_FILE_HEIGHT))}px`; // The next head moves it out.
            })
        };
        now.hidden = true;
        const follow = () => look.write(look.read());
        scroll.addEventListener('scroll', follow, { passive: true });

        function setFold(index, closed) {
            if (closed) shut.add(index);
            else shut.delete(index);
            view.dispatch({ effects: fold.of(null) });
        }

        function foldAll(closed) {
            files.forEach((_file, index) => { if (closed) shut.add(index); else shut.delete(index); });
            view.dispatch({ effects: fold.of(null) });
            onFold();
        }

        scroll.addEventListener('mousedown', event => { if (event.target.closest('.cs-patch-file, .cs-diff-fold')) event.preventDefault(); });
        scroll.addEventListener('click', bind(event => {
            const head = event.target.closest('.cs-patch-file');
            const button = event.target.closest('button');
            if (head) {
                const index = Number(head.dataset.patchFile);
                if (button && button.dataset.patchAct) act(button.dataset.patchAct, files[index], {});
                else if (event.target.closest('[data-patch-fold]') || !button) {
                    const sticks = now.contains(head);
                    setFold(index, !shut.has(index));
                    if (sticks) scrollToRow(files[index].row, 0);
                    onFold();
                }
            } else if (button && button.hasAttribute('data-patch-skip')) {
                const { csRow: row } = button.closest('.cs-diff-fold');
                const next = rows[row + 1];
                act('skip', files[rows[row].file], { line: Math.max(0, next.b - 2) });
            }
        }));

        if (kept) scrollToRow(kept.row, kept.off);
        view.requestMeasure(look);
        // The colours of the code come right after the first picture, as in the editors.
        const colouring = setTimeout(() => {
            inColour = true;
            view.dispatch({ effects: paintCode.of(null) });
        });

        const handle = {
            view, scroller: scroll, showFile, foldAll,
            changes: starts.length,
            get folded() { return shut.size === files.length; },
            step: way => stepTo(starts, way, scroll.clientHeight / 3),
            stepFile: way => stepTo(files.map(({ row }) => row), way, 0),
            focus: () => view.contentDOM.focus({ preventScroll: true }),
            keep() {
                const row = scroll.scrollTop > pane.offsetTop ? rowAt(scroll.scrollTop) : 0;
                return { shut: [...shut], row, off: topOf(row) - scroll.scrollTop };
            },
            dispose() {
                clearTimeout(colouring);
                scroll.removeEventListener('scroll', follow);
                align.dispose();
                overview.dispose();
                view.destroy();
                Object.assign(tab, { views: [], textView: null, patchView: null });
                body.replaceChildren();
            }
        };
        tab.patchView = handle;
        return handle;
    }
