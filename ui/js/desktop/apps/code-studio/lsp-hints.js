    // The hints of the language servers between the letters: the name of a parameter in front of a value, the type behind a name.
    // Only the lines on screen and some around them are asked about, HINT_PAUSE_MS after the last key or the last scrolling. An
    // edit moves the hints, and what stood at the place of the edit goes at once. A server that cannot answer costs nobody
    // anything: hints that may be wrong go, and no message comes. Settings: parameterHints and typeHints.

    const HINT_MODEL = window.CodeStudioHintsModel;
    const HINT_PAUSE_MS = 250;
    const HINT_TIMEOUT_MS = 5000;
    const HINT_WATCH = Symbol('hints'); // The HintWatch of an editor.

    const hintParts = onceForEditor(cm => {
        const { Decoration, StateEffect, StateField, WidgetType } = cm;
        const put = StateEffect.define(); // { from, to, hints: [{ at, kind, text, title }] }, instead of what is there
        class HintText extends WidgetType {
            constructor(hint) {
                super();
                this.hint = hint;
            }

            eq({ hint }) {
                return hint.text === this.hint.text && hint.kind === this.hint.kind && hint.title === this.hint.title;
            }

            // The text of the file is what a screen reader reads, so it does not hear the hints.
            toDOM() {
                const element = document.createElement('span');
                element.className = 'cs-hint';
                element.dataset.hintKind = this.hint.kind;
                element.setAttribute('aria-hidden', 'true');
                if (this.hint.title) element.title = this.hint.title;
                element.textContent = this.hint.text;
                return element;
            }
        }
        // A type stands behind its name and moves on while the name is typed, a parameter name stays in front of its value.
        const draw = hint => Decoration.widget({ widget: new HintText(hint), side: hint.kind === 'type' ? 1 : -1 }).range(hint.at);
        const move = (drawn, { changes, startState, state: next }) => {
            const edits = [];
            changes.iterChanges((from, to, fromB, toB) => edits.push({ from, to, removed: to - from > 200 ? '\n' : startState.sliceDoc(from, to), inserted: toB - fromB > 200 ? '\n' : next.sliceDoc(fromB, toB) }));
            return drawn.update({
                filter: (at, _, { spec }) => edits.every(({ from, to, removed, inserted }) => at < from || at > to
                    || ((at === from || at === to) && HINT_MODEL.keepsHint(spec.widget.hint.kind, { removed, inserted, end: spec.widget.hint.kind === 'type' ? at === to : at === to && from < to })))
            }).map(changes);
        };
        const field = StateField.define({
            create: () => Decoration.none,
            update(drawn, transaction) {
                let next = transaction.docChanged && drawn.size ? move(drawn, transaction) : drawn;
                for (const effect of transaction.effects) {
                    if (!effect.is(put)) continue;
                    const { from, to, hints } = effect.value;
                    next = next.update({ filterFrom: from, filterTo: to, filter: at => at < from || at > to, add: hints.map(draw), sort: true });
                }
                return next;
            },
            provide: own => cm.EditorView.decorations.from(own)
        });
        return { put, field };
    });

    // One for every editor, also for the second view of a file, which shows other lines.
    class HintWatch {
        constructor(view, tab, instance) {
            Object.assign(this, { view, tab, instance, known: [], stale: true, timer: 0, ask: null }); // stale: an edit, or something before this editor, has made the hints doubtful.
            this.plan();
        }

        update(update) {
            if (update.docChanged) {
                this.forget();
                this.stale = true;
            }
            if (update.docChanged || update.viewportChanged) this.plan();
        }

        destroy() {
            this.forget();
        }

        // What was known is not true any more, or somebody wants other hints.
        forget() {
            clearTimeout(this.timer);
            if (this.ask) this.ask.abort();
            Object.assign(this, { known: [], timer: 0, ask: null });
        }

        plan(delay = HINT_PAUSE_MS) {
            clearTimeout(this.timer);
            this.timer = setTimeout(bindInstance(this.instance, () => this.look()), delay);
        }

        clear() {
            const { put, field } = hintParts();
            const { state: now } = this.view;
            if (now.field(field, false) && now.field(field).size) this.view.dispatch({ effects: put.of({ from: 0, to: now.doc.length, hints: [] }) });
            this.stale = false;
        }

        look() {
            const { tab, view } = this;
            const { doc } = view.state;
            const settings = editorSettings();
            const language = !isSourceTab(tab) || tab.problem || isHugeText(doc) || !LSP_PROTOCOL ? '' : LSP_PROTOCOL.languageForPath(tab.path);
            const wanted = !!language && (settings.typeHints || settings.parameterHints !== 'off');
            const method = wanted && hintMethodOf(language);
            if (!method) {
                // Away for a moment or idle: hints that no edit has made doubtful are still right.
                const { client, state: now } = lspConnectionOf(this.instance, language) || {};
                if (!wanted || this.stale || !client || now === 'ready') this.clear();
                return;
            }
            if (!tabIsShown(tab) || !view.dom.isConnected) return;
            const { visibleRanges, viewport } = view;
            const shown = visibleRanges.length ? visibleRanges : [viewport];
            const range = HINT_MODEL.rangeToAsk(doc.lineAt(shown[0].from).number, doc.lineAt(shown[shown.length - 1].to).number, doc.lines, this.known);
            if (range) this.request(language, method, range, settings);
        }

        async request(language, method, [first, last], settings) {
            const { tab, view, instance } = this;
            const { doc } = view.state;
            const { path } = tab;
            const from = doc.line(first).from;
            const end = doc.line(last);
            if (this.ask) this.ask.abort();
            const ask = this.ask = new AbortController();
            let answer = null;
            try {
                answer = await lspRequest(language, method, {
                    textDocument: { uri: LSP_PROTOCOL.uriForPath(path) },
                    range: { start: { line: first - 1, character: 0 }, end: { line: last - 1, character: end.length } }
                }, { timeoutMs: HINT_TIMEOUT_MS, signal: ask.signal });
            } catch (err) {
                // Nobody asked for hints. Those that an edit has made doubtful go.
                if (this.ask === ask && err.name !== 'AbortError' && isLiveInstance(instance)) {
                    this.ask = null;
                    if (this.stale) this.clear();
                }
                return;
            }
            if (this.ask !== ask || !isLiveInstance(instance)) return;
            this.ask = null;
            if (view.state.doc !== doc || tab.path !== path) return;
            const lineText = line => doc.line(line).text;
            const hints = HINT_MODEL.wantedHints(HINT_MODEL.hintsFromAnswer(answer, { lines: doc.lines, lineText }), settings, lineText)
                .filter(hint => hint.line >= first && hint.line <= last).map(hint => Object.assign(hint, { at: doc.line(hint.line).from + hint.character }));
            // The first answer after an edit replaces all of them: a hint far away can be wrong as well.
            const all = this.stale || !this.known.length;
            this.known = HINT_MODEL.addRange(this.known, [first, last]);
            this.stale = false;
            view.dispatch({ effects: hintParts().put.of({ from: all ? 0 : from, to: all ? doc.length : end.to, hints }) });
            // The reader may have moved on meanwhile.
            runWithInstance(instance, () => this.look());
        }
    }

    registerEditorExtension('hints', {
        create(tab, cm) {
            const instance = state;
            const plugin = cm.ViewPlugin.define(view => (view[HINT_WATCH] = new HintWatch(view, tab, instance)));
            return [hintParts(cm).field, plugin];
        }
    });

    function hintMethodOf(language) {
        const conn = lspConnectionOf(state, language);
        return conn && conn.state === 'ready' && conn.client ? LSP_CONFIG.hintMethod(conn.client.serverCapabilities) : '';
    }

    // Looks again whether something is to be asked. forget: also what is known already; it stays on screen until the answer comes.
    function reloadHints({ language, forget }) {
        state.openTabs.forEach(tab => editorViewsOf(tab).forEach(view => {
            const watch = view[HINT_WATCH];
            if (!watch || (language && LSP_PROTOCOL.languageForPath(tab.path) !== language)) return;
            if (forget) watch.forget();
            watch.plan(0);
        }));
    }

    on('lsp', () => reloadHints({}));
    on('settings', ({ source }) => { if (source === 'editor') reloadHints({ forget: true }); });
    // The server has read more of the project and knows better now.
    lspOnServerRequest('workspace/inlayHint/refresh', language => {
        reloadHints({ language, forget: true });
        return null;
    });
