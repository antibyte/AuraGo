    // Suggestions while typing: the grey text behind the caret, when it is asked for, and the keys that take it. What a suggestion is
    // and when it stays quiet is in ghost-model.js, what the status bar says about it in ghost-status.js.
    //
    // state.ghost is what a window knows: the answers so far, the pace, the question that is on its way, and what went wrong. The
    // suggestion itself is in the editor. It is drawn there and nothing else: it is no part of the file until somebody takes it.

    const GHOST_MODEL = window.CodeStudioGhostModel;
    const GHOST_BUSY_MS = 1500;
    const GHOST_IGNORED_MS = 300000;   // Git may be told something else in the meantime.
    const GHOST_UNCHECKED_MS = 60000;
    const GHOST_LONGEST_WAIT_MS = 2500;
    let ghostUses = 0;

    const ghostParts = onceForEditor(cm => {
        const { Decoration, EditorView, StateEffect, StateField, WidgetType } = cm;
        const set = StateEffect.define(); // { pos, text, closed } or null
        const tabKey = () => Object.assign(document.createElement('kbd'), { className: 'cs-kbd cs-ghost-key', textContent: 'Tab' });
        // lines: one, or everything below the first one. last: the key stands at its end.
        class GhostText extends WidgetType {
            constructor(lines, block, last) {
                super();
                Object.assign(this, { lines, block, last });
            }

            eq(other) {
                return other.block === this.block && other.last === this.last && other.lines.join('\n') === this.lines.join('\n');
            }

            get estimatedHeight() {
                return this.block ? this.lines.length * 20 : -1;
            }

            get lineBreaks() {
                return 0;
            }

            // A screen reader reads the file. The command ai-suggestion-read is its way to this text.
            toDOM(view) {
                const element = document.createElement(this.block ? 'div' : 'span');
                element.className = this.block ? 'cs-ghost cs-ghost-lines' : 'cs-ghost';
                element.setAttribute('aria-hidden', 'true');
                this.updateDOM(element, view);
                return element;
            }

            updateDOM(element, view) {
                if ((element.localName === 'div') !== this.block) return false;
                const rows = this.lines.map(text => {
                    const row = document.createElement(this.block ? 'div' : 'span');
                    row.textContent = text;
                    // As the editor wraps its own lines, so nothing jumps when it is taken.
                    const columns = this.block ? wrapIndentColumns(text, view.state.tabSize) : 0;
                    if (columns) row.style.cssText = `padding-left:${columns}ch;text-indent:-${columns}ch`;
                    return row;
                });
                if (this.last) rows[rows.length - 1].append(tabKey());
                element.replaceChildren(...rows);
                return true;
            }

            // A click on it means the place behind it.
            ignoreEvent() {
                return false;
            }
        }
        const draw = (ghost, doc) => {
            const places = GHOST_MODEL.placesOf(ghost);
            return Decoration.set(places.flatMap(({ at, text }, index) => {
                const [first, ...below] = text.split('\n');
                const last = index === places.length - 1;
                const row = rowBelow(doc.lineAt(at), doc);
                return [
                    (first || (last && !below.length)) && Decoration.widget({ widget: new GhostText([first], false, last && !below.length), side: 2 }).range(at),
                    below.length && Decoration.widget({ widget: new GhostText(below, true, last), side: row.side, block: true }).range(row.at)
                ].filter(Boolean);
            }), true);
        };
        const none = { ghost: null, drawn: Decoration.none };
        const field = StateField.define({
            create: () => none,
            update(value, transaction) {
                for (const effect of transaction.effects) {
                    if (effect.is(set)) return effect.value ? { ghost: effect.value, drawn: draw(effect.value, transaction.newDoc) } : none;
                }
                if (!value.ghost) return value;
                const ghost = nextGhost(value.ghost, transaction);
                return ghost === value.ghost ? value : ghost ? { ghost, drawn: draw(ghost, transaction.newDoc) } : none;
            },
            provide: own => EditorView.decorations.from(own, value => value.drawn)
        });
        return { set, field };
    });

    // The suggestion after a transaction: the rest of it when somebody types it or takes a part of it, null after anything else.
    function nextGhost(ghost, transaction) {
        const { main, ranges } = transaction.newSelection;
        if (!main.empty || ranges.length > 1) return null;
        if (!transaction.docChanged) return main.head === ghost.pos ? ghost : null;
        if (transaction.isUserEvent('undo') || transaction.isUserEvent('redo')) return null;
        const { closed = '' } = ghost;
        let here = main.head >= ghost.pos;
        transaction.changes.iterChangedRanges((from, to) => { here = here && from >= ghost.pos && to <= ghost.pos + closed.length; });
        const { newDoc, startState } = transaction;
        const behind = newDoc.length - main.head - (startState.doc.length - ghost.pos - closed.length);
        if (!here || behind < 0) return null;
        return GHOST_MODEL.follow(ghost, { pos: main.head, before: newDoc.sliceString(ghost.pos, main.head), after: newDoc.sliceString(main.head, main.head + behind) });
    }

    function ghostOf(view) {
        const parts = ghostParts();
        const value = parts && view && view.state && view.state.field ? view.state.field(parts.field, false) : null;
        return value ? value.ghost : null;
    }

    function clearGhost(view) {
        if (ghostOf(view)) view.dispatch({ effects: ghostParts().set.of(null) });
    }

    /* ---- When ---- */

    // What a window knows about its suggestions.
    function ghostMemory() {
        return state.ghost || (state.ghost = {
            pacer: GHOST_MODEL.createPacer(), cache: GHOST_MODEL.createCache(50), refused: new Map(), // path -> { code, until }
            timer: 0, control: null, typed: null, rejected: null, error: null, skipped: '', bar: null, model: editorSettings().aiSuggestModel
        });
    }

    // Typing and deleting, and the accepted entry of a list. Not what a command, undo, the clipboard or Aura has written.
    function isTyped(cm, transaction) {
        const event = transaction.annotation(cm.Transaction.userEvent) || '';
        if (event !== 'input') return /^input\.(?:type|complete)\b|^delete(?!\.cut)/.test(event);
        let line = false; // The Enter key says no more than "input".
        transaction.changes.iterChanges((_fromA, _toA, _fromB, _toB, inserted) => { line = line || (inserted.lines > 1 && !inserted.line(inserted.lines).text.trim()); });
        return line;
    }

    // For every transaction, so it has to cost nothing while there is nothing to do.
    function watchGhost(tab, cm, update) {
        const { view, startState } = update;
        const status = cm.completionStatus(update.state);
        const before = cm.completionStatus(startState);
        const blurred = update.focusChanged && !view.hasFocus;
        if (!update.docChanged && !update.selectionSet && !blurred && status === before) return;
        // Another view of the same file only follows.
        if (!view.hasFocus && !blurred) return;
        const memory = ghostMemory();
        const ghost = ghostOf(view);
        if (ghost || memory.bar) syncGhostBar(view, ghost);
        if (update.docChanged) {
            const typed = update.transactions.filter(transaction => transaction.docChanged).every(transaction => isTyped(cm, transaction));
            stopGhost(memory);
            memory.typed = typed ? update.state.doc : null;
            if (memory.typed && !ghost) planGhost(tab, view);
        } else if (update.selectionSet || blurred) stopGhost(memory);
        // The editor is still in the middle of this update.
        if (ghost && (blurred || (status === 'active' && before !== 'active'))) queueMicrotask(bind(() => clearGhost(view)));
        // Who types a suggestion through has decided. The list would only take it away with the next letter; Ctrl+Space opens it.
        else if (ghost && update.docChanged && status) queueMicrotask(() => cm.closeCompletion(view));
        else if (!ghost && !status && before && !update.docChanged && !blurred && memory.typed === update.state.doc) planGhost(tab, view);
    }

    function stopGhost(memory) {
        clearTimeout(memory.timer);
        memory.timer = 0;
        const { control } = memory;
        memory.control = null;
        if (control) control.abort();
    }

    function planGhost(tab, view, wait = ghostMemory().pacer.delay()) {
        if (!editorSettings().aiSuggestions) return;
        const memory = ghostMemory();
        clearTimeout(memory.timer);
        memory.timer = setTimeout(bind(() => askGhost(tab, view)), wait);
    }

    // Why nothing can be suggested for this file, as a code of the server, or ''. forText: also when it is only about the text
    // around the caret, which is looked at again with every question.
    function ghostRefusal(tab, forText = true) {
        if (holdsCredentials(tab.path, '')) return 'ai_secret_file';
        const known = ghostMemory().refused.get(tab.path);
        if (known && known.until > Date.now()) return known.text && !forText ? '' : known.code;
        if (known) ghostMemory().refused.delete(tab.path);
        return '';
    }

    function ghostFacts(tab, view, asked) {
        const cm = state.cmModule;
        const memory = ghostMemory();
        const { doc, selection } = view.state;
        const { head, empty } = selection.main;
        const refusal = ghostRefusal(tab, false);
        const list = cm.completionStatus(view.state); // "pending": it may open in a moment
        const line = doc.lineAt(head);
        let folded = false;
        cm.foldedRanges(view.state).between(line.from, line.to, () => { folded = true; });
        return {
            on: editorSettings().aiSuggestions, asked, writable: canWrite() && !view.state.readOnly, editor: isSourceTab(tab) && !tab.problem && view.dom.isConnected,
            secret: refusal === 'ai_secret_file', ignored: !!refusal && refusal !== 'ai_secret_file', focus: view.hasFocus, composing: view.composing,
            completion: asked ? list === 'active' : !!list, snippet: cm.hasNextSnippetField(view.state) || cm.hasPrevSnippetField(view.state),
            carets: selection.ranges.length, empty, folded, typed: memory.typed === doc, rejected: memory.rejected === doc,
            before: doc.sliceString(Math.max(0, head - 1), head), after: doc.sliceString(head, Math.min(doc.length, head + 1))
        };
    }

    /* ---- The question ---- */

    // asked: somebody wants one now. Then the answer "there is none" is said, too. again: the server was busy, and this is the second try.
    async function askGhost(tab, view, { asked = false, again = false } = {}) {
        const instance = state;
        const memory = ghostMemory();
        const { pacer, cache } = memory;
        const reason = GHOST_MODEL.quiet(ghostFacts(tab, view, asked));
        if (reason) {
            if (asked) tellGhost(ghostReasonText(tab) || tr('codeStudio.ghostNotHere', 'Not possible at this place'));
            return;
        }
        const { doc } = view.state;
        const { head } = view.state.selection.main;
        const line = doc.lineAt(head);
        const rest = doc.sliceString(head, line.to);
        const place = [tab.path, doc.sliceString(Math.max(0, head - 1500), head), doc.sliceString(head, Math.min(doc.length, head + 500))];
        const known = cache.find(...place);
        if (known || (known === '' && !asked)) {
            if (memory.refused.delete(tab.path)) drawGhostStatus();
            showGhost(view, GHOST_MODEL.fitsLine(known, rest));
            return;
        }
        const wait = aiState('complete').available ? pacer.wait(Date.now(), asked) : Infinity;
        if (wait) {
            if (asked) tellGhost(ghostReasonText(tab) || tr('codeStudio.ghostTooMany', 'Too many questions in a minute. Try again in a moment.'));
            else if (wait < GHOST_LONGEST_WAIT_MS) planGhost(tab, view, wait);
            return;
        }
        const body = GHOST_MODEL.buildRequest({ path: tab.path, language: tab.language, doc, pos: head, tabs: ghostNeighbours(tab), ai: AI_MODEL });
        stopGhost(memory);
        if (holdsCredentials(tab.path, body.prefix + body.suffix)) {
            memory.refused.set(tab.path, { code: 'ai_secret_file', until: Infinity, text: true });
            if (asked) tellGhost(ghostReasonText(tab));
            drawGhostStatus();
            return;
        }
        const control = memory.control = new AbortController();
        const work = beginAIWork({ kind: 'complete', quiet: true, label: tr('codeStudio.ghostWork', 'Suggestion for {{name}}', { name: baseName(tab.path) }), stop: () => control.abort() });
        let answer = null;
        let error = null;
        pacer.sent(Date.now());
        try {
            answer = await aiRequest('complete', body, { signal: control.signal });
        } catch (err) {
            error = err;
        }
        work.done();
        if (!isLiveInstance(instance) || memory.control !== control) return;
        memory.control = null;
        runWithInstance(instance, () => {
            const here = view.dom.isConnected && view.state.doc === doc && view.state.selection.main.head === head;
            if (error) {
                noteGhostError(tab, error);
                if (error.code === 'ai_busy' && !again && here) memory.timer = setTimeout(bind(() => askGhost(tab, view, { asked, again: true })), GHOST_BUSY_MS);
                else if (asked && error.name !== 'AbortError') tellGhost(errorText(error));
            } else {
                pacer.result(answer.slow ? 'slow' : 'ok', Date.now());
                memory.error = null;
                memory.refused.delete(tab.path);
                memory.skipped = aiSkippedText(answer.skipped);
                const text = GHOST_MODEL.readAnswer(answer.text, window.CodeStudioHiddenSigns.has);
                cache.put(...place, text);
                const shown = here && !GHOST_MODEL.quiet(ghostFacts(tab, view, asked)) ? GHOST_MODEL.fitsLine(text, rest) : '';
                showGhost(view, shown);
                if (asked && here && !shown) tellGhost(tr('codeStudio.ghostNone', 'No suggestion here'));
            }
            drawGhostStatus();
        });
    }

    // Other open files of the workspace, as far as a model may see them.
    function ghostNeighbours(tab) {
        return state.openTabs.filter(other => other !== tab && isSourceTab(other) && !other.problem && !holdsCredentials(other.path, '')).map(other => ({
            path: other.path, language: other.language, doc: tabDoc(other), usedAt: other.usedAt, pos: other.view && other.view.state ? other.view.state.selection.main.head : 0
        }));
    }

    on('editor-focus', ({ tab }) => { tab.usedAt = ++ghostUses; });

    // A person who asked by hand hears why there is nothing. Nobody else is told anything outside of the status item.
    function tellGhost(text) {
        flashStatus(text);
        sayInStudio(text);
    }

    function noteGhostError(tab, error) {
        const { pacer, refused } = ghostMemory();
        const { code, silent, hard, retryAt } = aiErrorInfo(error, '');
        if (error.name === 'AbortError' || code === 'workspace_changed' || code === 'ai_busy' || (code === 'ai_file_unchecked' && silent)) return;
        ghostMemory().error = error;
        if (code === 'ai_ignored_file' || code === 'ai_secret_file') refused.set(tab.path, { code, until: Date.now() + GHOST_IGNORED_MS });
        else if (code === 'ai_file_unchecked') refused.set(tab.path, { code, until: Date.now() + GHOST_UNCHECKED_MS });
        else pacer.result(code === 'ai_rate_limited' ? 'limited' : hard || code === 'unauthorized' ? 'hard' : 'failed', Date.now(), retryAt);
    }

    function showGhost(view, text) {
        if (!text) return;
        view.dispatch({ effects: ghostParts().set.of({ pos: view.state.selection.main.head, text, closed: '' }) });
        syncGhostBar(view, ghostOf(view));
        revealGhost(view);
    }

    // Nobody can take what cannot be seen: near the lower edge the code moves up as far as it takes, but never the line of the caret out of sight.
    function revealGhost(view) {
        view.requestMeasure({
            key: revealGhost,
            read: bind(() => {
                const ghost = ghostOf(view);
                const caret = ghost && view.coordsAtPos(ghost.pos, -1);
                if (!caret) return 0;
                const pane = visibleCode(view);
                const { bar } = ghostMemory();
                const room = bar ? bar.element.getBoundingClientRect().height + 12 : 4;
                return Math.min(ghostBottom(view, caret) + room - pane.bottom, caret.top - pane.top - (caret.bottom - caret.top)) / view.scaleY;
            }),
            write: bind(by => {
                if (!(by > 0)) return;
                view.scrollDOM.scrollTop += Math.ceil(by);
                const { bar } = ghostMemory();
                if (bar) bar.update();
            })
        });
    }

    // Where everything that is suggested ends, on the screen.
    function ghostBottom(view, caret) {
        return Math.max(caret.bottom, ...Array.from(view.contentDOM.querySelectorAll('.cs-ghost'), element => element.getBoundingClientRect().bottom));
    }

    /* ---- Taking it ---- */

    // What is taken has been seen: while lines of it are below the edge, the key goes there first.
    function showGhostRest(view, ghost) {
        const caret = view.coordsAtPos(ghost.pos, -1);
        if (!caret && !view.contentDOM.querySelector('.cs-ghost')) {
            view.dispatch({ effects: state.cmModule.EditorView.scrollIntoView(ghost.pos) });
            return true;
        }
        const { top, bottom } = visibleCode(view);
        const left = ghostBottom(view, caret || { bottom: -Infinity }) - bottom;
        if (left <= 4) return false;
        const { scrollDOM } = view;
        const before = scrollDOM.scrollTop;
        const line = view.defaultLineHeight * view.scaleY;
        scrollDOM.scrollTop += Math.ceil(Math.min(left + 6, Math.max(line, bottom - top - 2 * line)) / view.scaleY);
        if (ghostMemory().bar) ghostMemory().bar.update();
        return scrollDOM.scrollTop !== before;
    }

    // All of it, or one word. false when there is none, so that the key does what it does without suggestions.
    function takeGhost(view, word = false) {
        const ghost = ghostOf(view);
        if (!ghost || view.state.readOnly) return false;
        if (!word && showGhostRest(view, ghost)) return true;
        const cm = state.cmModule;
        const { changes, caret } = GHOST_MODEL.changesFor(ghost, word ? GHOST_MODEL.nextWord(ghost.text) : undefined);
        view.dispatch({
            changes, selection: { anchor: caret }, userEvent: 'input.complete', scrollIntoView: true, annotations: cm.isolateHistory.of('full')
        });
        return true;
    }

    // It does not come back at this place.
    function rejectGhost(view) {
        const ghost = ghostOf(view);
        if (!ghost) return false;
        const { doc } = view.state;
        const memory = ghostMemory();
        const { path } = tabOfEditor(view) || {};
        memory.rejected = doc;
        memory.cache.put(path, doc.sliceString(Math.max(0, ghost.pos - 1500), ghost.pos), doc.sliceString(ghost.pos, Math.min(doc.length, ghost.pos + 500)), '');
        clearGhost(view);
        syncGhostBar(view, null);
        return true;
    }

    // Before every other use of these keys, but only while there is a suggestion: a list, a snippet and the indentation keep them.
    function ghostKeys(cm) {
        const own = run => bind(view => cm.completionStatus(view.state) !== 'active' && run(view));
        return cm.Prec.highest(cm.keymap.of([
            { key: 'Tab', run: own(view => takeGhost(view)) },
            { key: 'Ctrl-ArrowRight', mac: 'Cmd-ArrowRight', run: own(view => takeGhost(view, true)) },
            { key: 'Escape', run: own(rejectGhost) }
        ]));
    }

    registerEditorExtension('suggestions', {
        order: 3,
        create: (tab, cm) => [
            ghostParts(cm).field, ghostKeys(cm),
            cm.EditorView.updateListener.of(bind(update => watchGhost(tab, cm, update))),
            // A widget beside the caret breaks the input of Japanese, Chinese and of accents.
            cm.EditorView.domEventHandlers({
                compositionstart: bind((_event, view) => {
                    stopGhost(ghostMemory());
                    clearGhost(view);
                }),
                compositionend: bind((_event, view) => {
                    ghostMemory().typed = view.state.doc;
                    setTimeout(bind(() => {
                        if (view.composing || ghostMemory().control) return;
                        ghostMemory().typed = view.state.doc;
                        planGhost(tab, view);
                    }));
                })
            })
        ]
    });

    /* ---- A finger has no Tab key ---- */

    function syncGhostBar(view, ghost) {
        const memory = ghostMemory();
        const { bar } = memory;
        if (bar && (!ghost || bar.view !== view)) {
            bar.close();
            memory.bar = null;
        }
        if (!ghost || !matchMedia('(pointer: coarse)').matches) return;
        if (memory.bar) {
            memory.bar.update();
            return;
        }
        memory.bar = Object.assign(openFloatingBar(view, {
            className: 'cs-ghost-bar', label: tr('codeStudio.ghostBar', 'Suggestion'),
            items: [
                { id: 'take', label: tr('codeStudio.ghostTake', 'Take over'), run: () => takeGhost(view) },
                { id: 'word', label: tr('codeStudio.ghostWord', 'Word'), title: tr('codeStudio.ghostWordHint', 'Take over the next word'), run: () => takeGhost(view, true) },
                { id: 'reject', label: tr('codeStudio.ghostReject', 'Reject'), icon: 'close', run: () => rejectGhost(view) }
            ],
            place: ({ pane, bar: size }) => {
                const now = ghostOf(view);
                const caret = now && view.coordsAtPos(now.pos, -1);
                if (!caret || caret.bottom < pane.top || caret.top > pane.bottom) return null;
                const below = ghostBottom(view, caret) + 6;
                // Under everything that is suggested, or else above the line.
                const top = below + size.height <= pane.bottom ? below : caret.top - 6 - size.height;
                return { left: Math.max(pane.left, Math.min(caret.left, pane.right - size.width)), top: Math.max(pane.top, top) };
            }
        }), { view });
    }

    /* ---- Around it ---- */

    // Off, another model, another workspace: what was known does not count any more.
    on('settings', () => {
        const { ghost } = state;
        if (!ghost) return;
        const { aiSuggestions, aiSuggestModel } = editorSettings();
        if (ghost.model !== aiSuggestModel) {
            ghost.model = aiSuggestModel;
            ghost.error = null;
            ghost.pacer.changed();
            ghost.cache = GHOST_MODEL.createCache(50);
        }
        if (!aiSuggestions) forgetGhosts(ghost);
        drawGhostStatus();
    });

    on('workspace', () => {
        const { ghost } = state;
        if (!ghost) return;
        forgetGhosts(ghost);
        ghost.refused.clear();
        ghost.cache = GHOST_MODEL.createCache(50);
        ghost.error = null;
    });

    function forgetGhosts(memory) {
        stopGhost(memory);
        state.openTabs.forEach(tab => editorViewsOf(tab).forEach(clearGhost));
        if (memory.bar) memory.bar.close();
        memory.bar = null;
    }

    function ghostView() {
        const view = focusedEditorView(activeTab());
        return view && view.state && ghostParts() && view.state.field(ghostParts().field, false) ? view : null;
    }

    function ghostPlaceReason() {
        const tab = activeTab();
        if (tab && tab.diff) return tr('codeStudio.inlineNotInDiff', 'Not in a comparison. Open the file for it.');
        if (!isSourceTab(tab) || tab.problem || !ghostView()) return tr('codeStudio.inlineNoFile', 'No file is open that can be changed');
        return canWrite() ? '' : tr('codeStudio.readOnlyReason', 'The desktop is read-only.');
    }

    registerStudioCommands('ai', [
        ['ai-suggestions-toggle', () => tr('codeStudio.settingsAISuggest', 'Suggestions while you type'), {
            icon: 'spark', checked: () => editorSettings().aiSuggestions, words: ['ghost text', 'autocomplete', 'copilot', 'inline suggestions', 'vorschläge', 'vervollständigung'],
            run: () => {
                const { aiSuggestions } = updateEditorSettings({ aiSuggestions: !editorSettings().aiSuggestions });
                flashStatus(aiSuggestions ? tr('codeStudio.ghostIsOn', 'Suggestions on') : tr('codeStudio.ghostIsOff', 'Suggestions off'));
            }
        }],
        ['ai-suggest-now', () => tr('codeStudio.ghostNow', 'Suggest something here'), {
            icon: 'spark', scope: 'editor', writes: true, words: ['ghost text', 'autocomplete', 'complete', 'trigger suggestion', 'vorschlag', 'weiterschreiben'],
            why: () => ghostPlaceReason() || aiState('complete').reason, when: () => !ghostPlaceReason() && aiState('complete').available,
            run: () => {
                const view = ghostView();
                view.focus();
                state.cmModule.closeCompletion(view);
                if (!ghostOf(view)) askGhost(activeTab(), view, { asked: true });
            }
        }],
        ['ai-suggestion-read', () => tr('codeStudio.ghostRead', 'Read the suggestion out'), {
            icon: 'info', scope: 'editor', words: ['screen reader', 'accessibility', 'ghost text', 'vorlesen', 'bildschirmleser'],
            why: () => tr('codeStudio.ghostNone', 'No suggestion here'), when: () => !!ghostOf(ghostView()), run: () => sayInStudio(ghostOf(ghostView()).text)
        }]
    ]);
