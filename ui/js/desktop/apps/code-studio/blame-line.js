    // Who wrote the line of the caret, as pale text behind it: "Andi, yesterday: Secure the store". It appears when the caret has
    // rested, goes with the next key and is not a part of the text. Resting on it, or a click, opens the card of the commit.

    const BLAME_REST_MS = 400;
    const BLAME_LINE_LENGTH = 200;  // behind longer lines it would be far away from where somebody looks
    const BLAME_LEAST_ROOM = 140;   // pixels
    const BLAME_CARD_MS = 350;

    const blameLineParts = onceForEditor(cm => {
        const set = cm.StateEffect.define();
        const open = cm.Facet.define(); // (view, element, byHand) => the card of the shown commit
        class BlameText extends cm.WidgetType {
            constructor({ text, fresh, room }) {
                super();
                Object.assign(this, { text, fresh, room });
            }

            eq(other) {
                return other.text === this.text && other.fresh === this.fresh && other.room === this.room;
            }

            // An element without a size holds the text, so that it never moves or breaks the line it stands behind.
            toDOM(view) {
                const place = document.createElement('span');
                place.className = 'cs-blame-line';
                place.setAttribute('aria-hidden', 'true'); // The command git-line-commit is the way without a pointer.
                const text = document.createElement('span');
                text.textContent = this.text;
                text.style.maxWidth = this.room + 'px';
                place.append(text);
                if (this.fresh) return place;
                text.className = 'has-card';
                let timer = 0;
                const show = byHand => view.state.facet(open).forEach(run => run(view, text, byHand));
                text.addEventListener('mousedown', event => event.preventDefault());
                text.addEventListener('click', () => { clearTimeout(timer); show(true); });
                text.addEventListener('pointerenter', event => { if (event.pointerType === 'mouse' && !event.buttons) timer = setTimeout(show, BLAME_CARD_MS, false); });
                text.addEventListener('pointerleave', () => clearTimeout(timer));
                return place;
            }

            ignoreEvent() {
                return true;
            }
        }
        const field = cm.StateField.define({
            create: () => ({ shown: null, drawn: cm.Decoration.none }),
            update(value, transaction) {
                for (const effect of transaction.effects) {
                    if (!effect.is(set)) continue;
                    if (!effect.value) return { shown: null, drawn: cm.Decoration.none };
                    const { to } = transaction.newDoc.line(effect.value.line);
                    return { shown: effect.value, drawn: cm.Decoration.set(cm.Decoration.widget({ widget: new BlameText(effect.value), side: 1 }).range(to)) };
                }
                if (!value.shown) return value;
                const { main, ranges } = transaction.newSelection;
                const stays = !transaction.docChanged && (!transaction.selection || (main.empty && ranges.length === 1 && transaction.newDoc.lineAt(main.head).number === value.shown.line));
                return stays ? value : { shown: null, drawn: cm.Decoration.none };
            },
            provide: own => cm.EditorView.decorations.from(own, value => value.drawn)
        });
        return { set, open, field };
    });

    function blameLineOn() {
        return editorSettings().blameLine;
    }

    registerEditorExtension('blame-line', {
        order: 90,
        enabled: blameLineOn,
        create: (tab, cm) => [
            blameLineParts(cm).field,
            blameLineParts(cm).open.of(bind((view, element, byHand) => {
                const found = blameOfLine(tab, view.state.doc.lineAt(view.state.selection.main.head).number);
                if (found && found.entry) openBlameCard(tab, found.entry, element, !byHand);
            })),
            cm.EditorView.updateListener.of(bind(update => {
                if (update.docChanged || update.selectionSet || update.geometryChanged || update.focusChanged) restBlameLine(tab, update.view);
            }))
        ]
    });

    function restBlameLine(tab, view) {
        clearTimeout(view.csBlameTimer);
        view.csBlameTimer = setTimeout(bind(() => showBlameLine(tab, view)), BLAME_REST_MS);
    }

    // The base or the changes are others now: what is shown may be wrong.
    function blameLineMoved(tab) {
        if (!blameLineOn()) return;
        const view = focusedEditorView(tab);
        if (view && view.state && view.state.doc) restBlameLine(tab, view);
    }

    async function showBlameLine(tab, view) {
        const target = state;
        const parts = blameLineParts();
        const here = () => isLiveInstance(target) && target.openTabs.includes(tab) && editorViewsOf(tab).includes(view) && !!view.state.field(parts.field, false);
        if (!parts || !here() || !blameLineOn()) return;
        const wanted = () => {
            const { doc, selection: { main, ranges } } = view.state;
            const line = doc.lineAt(main.head);
            return main.empty && ranges.length === 1 && line.length <= BLAME_LINE_LENGTH && view === focusedEditorView(tab) && !editorIsBusyAt(tab, view, line) && !testTextAt(view, line.number) ? line.number : 0;
        };
        const line = wanted();
        let found = line ? blameOfLine(tab, line) : null;
        if (line && !found && tab.gitBase && tab.gitBase.state === 'ready' && blameMayBeAsked(tab)) {
            try {
                await loadTabBlame(tab);
            } catch (_) {
                return;
            }
            if (!here() || runWithInstance(target, wanted) !== line) return;
            found = runWithInstance(target, () => blameOfLine(tab, line));
        }
        runWithInstance(target, () => drawBlameLine(view, line, found));
    }

    // The old lines of a change stand beside the line: they say more.
    function editorIsBusyAt(tab, view, line) {
        if (!state.changePeek || state.changePeek.view !== view) return false;
        const change = shownChange();
        return !!change && change.b0 < line.number && line.number <= change.b1;
    }

    function drawBlameLine(view, line, found) {
        const { set, field } = blameLineParts();
        const { shown } = view.state.field(field);
        const text = !found ? '' : found.fresh ? tr('codeStudio.gitNotCommitted', 'Not committed yet')
            : [[found.entry.author, gitRelativeDate(found.entry.date)].filter(Boolean).join(', '), found.entry.summary].filter(Boolean).join(': ');
        if (!text) {
            if (shown) view.dispatch({ effects: set.of(null) });
            return;
        }
        view.requestMeasure({
            key: 'blame-line',
            read: () => {
                const end = view.coordsAtPos(view.state.doc.line(line).to, -1);
                const { left } = view.scrollDOM.getBoundingClientRect();
                const gap = view.defaultCharacterWidth * 4 + 16;
                return end ? Math.floor(left + view.scrollDOM.clientWidth - minimapWidth(view) - end.right - gap) : 0;
            },
            write: bind(room => {
                const next = room >= BLAME_LEAST_ROOM ? { line, text, fresh: !!found.fresh, room } : null;
                const now = view.state.field(field, false);
                if (!now || (!next && !now.shown) || (next && now.shown && ['line', 'text', 'fresh', 'room'].every(name => now.shown[name] === next[name]))) return;
                // Not while CodeMirror measures.
                setTimeout(() => {
                    const value = view.dom.isConnected && view.state.field(field, false);
                    if (!value || (next && (next.line > view.state.doc.lines || view.state.doc.lineAt(view.state.selection.main.head).number !== next.line))) return;
                    view.dispatch({ effects: set.of(next) });
                }, 0);
            })
        });
    }

    // Only the editor somebody works in has the text.
    on('editor-focus', ({ tab, view }) => {
        const parts = blameLineParts();
        if (!parts) return;
        state.openTabs.forEach(item => editorViewsOf(item).forEach(other => {
            const value = other !== view && other.state.field(parts.field, false);
            if (value && value.shown) other.dispatch({ effects: parts.set.of(null) });
        }));
        if (view.state && view.state.doc && blameLineOn()) restBlameLine(tab, view);
    });
    on('editor-mount', ({ tab }) => blameLineMoved(tab));
    on('settings', ({ source }) => { if (source === 'editor') reconfigureBlameLines(); });

    // reconfigureEditorExtension() reaches all windows, and each of them hears of the settings.
    function reconfigureBlameLines() {
        const parts = blameLineParts();
        const cm = state.cmModule;
        if (!parts || !cm) return;
        state.openTabs.forEach(tab => {
            const wrong = editorViewsOf(tab).some(view => !!view.state.field(parts.field, false) !== blameLineOn());
            if (wrong) reconfigureEditorExtension('blame-line', tab);
        });
    }

    /* ---- The card of a commit ---- */

    // passing: opened by resting on something, so it goes when the pointer leaves and never takes the focus.
    function openBlameCard(tab, entry, anchor, passing = false) {
        const { repository, file } = tab.blame || {};
        const card = document.createElement('div');
        card.className = 'cs-blame-card';
        card.innerHTML = `<div class="cs-blame-card-title">${signHTML(entry.summary || entry.short)}</div>
            <div class="cs-blame-card-by"><b>${signHTML(entry.author)}</b><span title="${esc(gitAbsoluteDate(entry.date))}">${esc(gitRelativeDate(entry.date))}, ${esc(gitAbsoluteDate(entry.date))}</span></div>
            <div class="cs-blame-card-actions"></div>`;
        let handle = null;
        const action = (icon, label, run, className = 'cs-btn is-small is-ghost') => {
            const button = studioButton(className, () => {
                if (handle) handle.close();
                run();
            });
            button.innerHTML = `${csIcon(icon, 14)}<span>${esc(label)}</span>`;
            card.lastChild.append(button);
            return button;
        };
        action('commit', tr('codeStudio.gitOpenCommit', 'Open commit'), () => openGitCommit(entry.hash, { path: file, repository }), 'cs-btn is-small');
        action('hash', entry.short || entry.hash.slice(0, 7), () => copyTextToClipboard(entry.hash)).title = tr('codeStudio.gitCopyHash', 'Copy hash');
        handle = openPopover(anchor, card, {
            placement: 'bottom-start', label: tr('codeStudio.blameCard', 'Commit of this line'), className: 'cs-blame-popover', toggle: !passing, focus: passing ? false : undefined
        });
        if (handle && passing) leaveWithPointer(handle, anchor);
        return handle;
    }

    // Closes a card when the pointer is neither on it nor on what it belongs to. The way between both takes a moment.
    function leaveWithPointer(handle, anchor) {
        let timer = 0;
        const stay = () => clearTimeout(timer);
        const leave = () => {
            clearTimeout(timer);
            timer = setTimeout(() => { if (handle.open && !handle.element.contains(document.activeElement)) handle.close(); }, 220);
        };
        [anchor, handle.element].forEach(element => {
            element.addEventListener('pointerenter', stay);
            element.addEventListener('pointerleave', leave);
        });
    }

    // Without a pointer: the card at the caret.
    async function showLineCommit() {
        const target = state;
        const tab = activeTab();
        const view = isSourceTab(tab) ? focusedEditorView(tab) : null;
        if (!view || !view.state || !view.state.doc) return false;
        try {
            await loadTabBlame(tab, true);
        } catch (err) {
            if (isLiveInstance(target) && err.code !== 'workspace_changed') runWithInstance(target, () => showGitError(err));
            return false;
        }
        if (!isLiveInstance(target) || !editorViewsOf(tab).includes(view)) return false;
        return runWithInstance(target, () => {
            const { head } = view.state.selection.main;
            const found = blameOfLine(tab, view.state.doc.lineAt(head).number);
            if (!found || !found.entry) {
                flashStatus(tr('codeStudio.gitNotCommitted', 'Not committed yet'));
                return false;
            }
            const at = view.coordsAtPos(head);
            return !!openBlameCard(tab, found.entry, at ? { x: at.left, y: at.bottom + 2, source: view.contentDOM } : view.contentDOM);
        });
    }
