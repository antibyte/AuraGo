    // One quiet row above a line: "4 references", "Run test". Whoever has something to say there registers a provider:
    //
    //   registerLensProvider('test', { order: 20, provide(tab, symbols) { return [{ line: 12, items: [
    //       { text: 'Run test', icon: 'play', tone: 'success', title: 'TestPutGet', run: ({ tab, view, line }) => ... }] }]; } });
    //   refreshLenses(tab)         asks all providers again, when an answer of a server has arrived. Without a tab: all tabs.
    //
    // provide() answers at once. What is not known yet is a row with items: [], which keeps the place. symbols is tab.symbols of
    // the language server, without it the list of the outline: { name, kind, line, column, level, ... }. All providers are
    // asked when an editor opens and when nobody has typed for LENS_PAUSE_MS; in between the rows move with their lines. A
    // huge text has none.

    const LENS_MODEL = window.CodeStudioLensModel;
    const LENS_PAUSE_MS = 300;
    const LENS_HEIGHT = 18; // as in code-studio-marks.css
    const lensProviderTable = new Map();

    const lensParts = onceForEditor(cm => {
        const { Decoration, StateEffect, StateField, WidgetType } = cm;
        const set = StateEffect.define();
        const open = cm.Facet.define(); // (view, line, index) => runs an item inside the window of its tab
        class LensRow extends WidgetType {
            constructor(items, indent) {
                super();
                this.items = items;
                this.indent = indent;
                this.face = LENS_MODEL.lensFace(items, indent);
            }

            eq(other) {
                return other.face === this.face;
            }

            get estimatedHeight() {
                return LENS_HEIGHT;
            }

            toDOM(view) {
                const row = document.createElement('div');
                row.className = 'cs-lens';
                row.addEventListener('mousedown', event => event.preventDefault()); // The caret stays where it is.
                row.addEventListener('click', event => {
                    const item = event.target.closest('[data-lens-item]');
                    const [run] = view.state.facet(open);
                    if (item && run) run(view, view.state.doc.lineAt(view.posAtDOM(row)).number, Number(item.dataset.lensItem));
                });
                return this.fill(row);
            }

            updateDOM(row) {
                this.fill(row);
                return true;
            }

            fill(row) {
                row.style.setProperty('--cs-lens-indent', this.indent + 'ch');
                row.replaceChildren(...this.items.map((item, index) => {
                    const runs = typeof item.run === 'function';
                    const element = document.createElement(runs ? 'button' : 'span');
                    element.className = 'cs-lens-item';
                    if (runs) Object.assign(element, { type: 'button', tabIndex: -1 }).dataset.lensItem = index;
                    if (item.tone) element.dataset.csTone = item.tone;
                    if (item.title) element.title = item.title;
                    if (item.icon) element.innerHTML = csIcon(item.icon, 12);
                    element.append(item.text);
                    return element;
                }));
                return row;
            }

            ignoreEvent() {
                return true;
            }
        }
        const draw = (rows, doc, tabSize) => rows.map(row => {
            const line = doc.line(row.line);
            return Decoration.widget({ widget: new LensRow(row.items, LENS_MODEL.indentColumns(line.text, tabSize)), block: true, side: -1 }).range(line.from);
        });
        // The rows move with the text, only those at the lines of the change are drawn again.
        const move = ({ rows, drawn }, transaction) => {
            const { newDoc, startState } = transaction;
            const steps = MARKS.lineSteps(transaction.changes, startState.doc);
            const next = MARKS.moveMarks(rows, steps).marks;
            const moved = drawn.map(transaction.changes);
            if (!steps.some(step => step.added || step.last > step.first)) return { rows: next, drawn: moved };
            const first = steps[0].first;
            const last = steps.reduce((line, step) => line + step.added - (step.last - step.first), steps[steps.length - 1].last);
            const add = draw(next.filter(row => row.line >= first && row.line <= last), newDoc, startState.tabSize);
            return { rows: next, drawn: moved.update({ filterFrom: newDoc.line(first).from, filterTo: newDoc.line(last).to, filter: () => false, add }) };
        };
        const field = StateField.define({
            create: () => ({ rows: [], drawn: Decoration.none }),
            update(value, transaction) {
                for (const effect of transaction.effects) {
                    if (effect.is(set)) return { rows: effect.value, drawn: Decoration.set(draw(effect.value, transaction.newDoc, transaction.startState.tabSize)) };
                }
                return transaction.docChanged && value.rows.length ? move(value, transaction) : value;
            },
            provide: own => cm.EditorView.decorations.from(own, value => value.drawn)
        });
        return { set, open, field };
    });

    registerEditorExtension('lens', { create: (tab, cm) => [lensParts(cm).field, lensParts(cm).open.of(bind((view, line, index) => runLens(tab, view, line, index)))] });

    function registerLensProvider(id, provider) {
        return registerExtensionPoint(lensProviderTable, 'lens provider', id, { order: 100, ...provider, id }, ['provide']);
    }

    function refreshLenses(tab) {
        const parts = lensParts();
        if (!parts) return;
        (tab ? [tab] : state.openTabs).forEach(item => {
            const [first] = editorViewsOf(item);
            if (!first) return;
            clearTimeout(item.lensTimer);
            const { doc } = first.state;
            const providers = isHugeText(doc) ? [] : byExtensionOrder(lensProviderTable);
            const symbols = !providers.length ? [] : Array.isArray(item.symbols) ? item.symbols : shownSymbols(item);
            if (!symbols) return; // The rows stay as they are until "symbols" says that the file has been read.
            const rows = LENS_MODEL.mergeLenses(providers.map(({ id, provide }) => ({ id, rows: callExtension(`provide() of lens provider "${id}"`, provide, [], item, symbols) })), doc.lines);
            updateEditorStates(item, editorState => {
                const value = editorState.field(parts.field, false);
                return value && (rows.length || value.rows.length) ? { effects: parts.set.of(rows) } : null;
            });
        });
    }

    // A failure is shown to the user, like one of a command.
    async function runLens(tab, view, line, index) {
        const instance = state;
        const { rows } = view.state.field(lensParts().field);
        const row = rows.find(entry => entry.line === line && entry.items[index]);
        if (!row || typeof row.items[index].run !== 'function') return;
        closeSuggestions();
        try {
            await row.items[index].run({ tab, view, line });
        } catch (err) {
            if (!(err && err.name === 'AbortError') && isLiveInstance(instance)) runWithInstance(instance, () => showOperationError(err));
        }
    }

    on('editor-mount', ({ tab }) => refreshLenses(tab));
    on('file-change', ({ tab }) => {
        clearTimeout(tab.lensTimer);
        if (lensProviderTable.size && editorViewsOf(tab).length) tab.lensTimer = setTimeout(bind(() => refreshLenses(tab)), LENS_PAUSE_MS);
    });
