    // The row below a line where the condition, the count and the log text of a breakpoint are written.
    //   editBreakpoint(path, line, kind = '')     kind: 'condition' | 'count' | 'log', '' for what it has. Opens the file when it
    //                                             has to. A line without a breakpoint gets one when the row is saved, not before
    //   editBreakpointFunction(id, anchor)        the same for one of a function, beside an element
    //   placeBreakpointRow(tab)                   after another editor has taken over the tab
    // The row is no part of the text and belongs to its tab. It keeps what is typed in it while the debugger stops, while the
    // file is read again and while other tabs are in front: there is one element, and the editor shows it wherever its line
    // is. The text field that stands in for the editor has no rows, there it opens beside the caret.

    const BREAKPOINT_FIELDS = { condition: 'condition', count: 'hit', log: 'log' };
    const BREAKPOINT_TEXT = 2048; // as in debug-store-model.js
    const BREAKPOINT_EXAMPLES = { go: 'sat.ID == "hubble"', python: 'sat.id == "hubble"', node: 'sat.id === "hubble"' };

    function breakpointKindWords(kind) {
        switch (kind) {
            case 'condition': return {
                name: tr('codeStudio.breakpointKindCondition', 'Condition'), hint: tr('codeStudio.breakpointHintCondition', 'Stops only when this is true.'),
                cannot: tr('codeStudio.breakpointCannotCondition', 'This debugger cannot check conditions.')
            };
            case 'count': return {
                name: tr('codeStudio.breakpointKindCount', 'Count'), example: tr('codeStudio.breakpointExampleCount', 'Which time? For example 5'),
                hint: tr('codeStudio.breakpointHintCount', '5: only the 5th time. >8: from the 9th time on. %4: every 4th time.'),
                cannot: tr('codeStudio.breakpointCannotCount', 'This debugger cannot count.')
            };
            default: return {
                name: tr('codeStudio.breakpointKindLog', 'Log text'), example: tr('codeStudio.breakpointExampleLog', 'Text, values in {curly} brackets'),
                hint: tr('codeStudio.breakpointHintLog', 'Writes the text to the debug console and does not stop.'),
                cannot: tr('codeStudio.breakpointCannotLog', 'This debugger cannot write log texts.')
            };
        }
    }

    /* ---- Opening ---- */

    async function editBreakpoint(path, line, kind = '') {
        const target = state;
        const here = sameWorkspace(target);
        if (!activeTab() || activeTab().path !== path) await openSearchResult(path, line);
        if (here()) runWithInstance(target, () => openBreakpointRow(activeTab(), line, kind));
    }

    function openBreakpointRow(tab, line, kind) {
        if (!tab || !tabTakesBreakpoints(tab)) return;
        const record = breakpointTab(tab);
        const item = breakpointAt(tab.path, line);
        const old = record.row;
        if (old && item && old.id === item.id) {
            chooseBreakpointKind(old, kind || old.kind);
            focusBreakpointRow(old);
            return;
        }
        const row = newBreakpointRow({ tab, item, line, kind });
        row.close = focus => closeBreakpointRow(tab, focus);
        const view = editorViewsOf(tab).includes(focusedEditorView(tab)) ? focusedEditorView(tab) : editorViewsOf(tab)[0];
        if (!view) {
            openBreakpointPopover(row, breakpointCaret);
            return;
        }
        if (old) closeBreakpointRow(tab, false);
        record.row = row;
        showBreakpointRow(view, row, item ? item.line : line);
        focusBreakpointRow(row);
    }

    function editBreakpointFunction(id, anchor) {
        const item = debugStore().functions.find(other => other.id === id);
        if (item) openBreakpointPopover(newBreakpointRow({ tab: null, item, line: 0, kind: '' }), anchor);
    }

    // Where the caret of the text field is nobody can say, so it opens above the text.
    function breakpointCaret() { return shellPart('[data-breadcrumbs]') || shellPart('[data-editor]'); }

    function openBreakpointPopover(row, anchor) {
        const popover = openPopover(anchor, row.element, { label: row.element.getAttribute('aria-label'), className: 'cs-breakpoint-popover', sheet: true, toggle: false, focus: 'input' });
        row.close = () => { if (popover) popover.close(); };
    }

    // item: null for a line without a breakpoint. drafts: what is in the three fields.
    function newBreakpointRow({ tab, item, line, kind }) {
        const drafts = Object.fromEntries(Object.entries(BREAKPOINT_FIELDS).map(([name, field]) => [name, item ? item[field] || '' : '']));
        const form = item ? BREAKPOINTS.formOf(item) : 'plain';
        const row = { tab, id: item ? item.id : '', line, drafts, kind: kind || (form === 'plain' ? 'condition' : form), problem: '', hasFocus: false, element: null, close: null };
        buildBreakpointRow(row);
        return row;
    }

    /* ---- The elements ---- */

    function buildBreakpointRow(row) {
        const element = row.element = document.createElement('div');
        element.className = 'cs-breakpoint-row';
        element.setAttribute('role', 'group');
        nameBreakpointRow(row);
        const kinds = document.createElement('div');
        kinds.className = 'cs-seg';
        kinds.setAttribute('role', 'radiogroup');
        kinds.setAttribute('aria-label', tr('codeStudio.breakpointKinds', 'What it does'));
        Object.keys(BREAKPOINT_FIELDS).filter(kind => breakpointRowPath(row) || kind !== 'log').forEach(kind => {
            const button = studioButton('', () => { chooseBreakpointKind(row, kind); focusBreakpointRow(row); });
            button.dataset.kind = kind;
            button.setAttribute('role', 'radio');
            button.textContent = breakpointKindWords(kind).name;
            kinds.append(button);
        });
        const field = document.createElement('div');
        field.className = 'cs-field';
        field.innerHTML = '<input type="text" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false">';
        const [input] = field.children;
        const save = studioButton('cs-btn is-small is-primary', () => saveBreakpointRow(row));
        save.dataset.save = '';
        save.textContent = tr('codeStudio.save', 'Save');
        const cancel = studioButton('cs-iconbtn is-small', () => leaveBreakpointRow(row));
        cancel.innerHTML = csIcon('close', 14);
        cancel.title = tr('codeStudio.breakpointDiscard', 'Discard (Esc)');
        cancel.setAttribute('aria-label', cancel.title);
        const hint = document.createElement('div');
        hint.className = 'cs-breakpoint-hint';
        hint.id = 'cs-breakpoint-hint-' + newDebugId();
        hint.setAttribute('role', 'status');
        input.setAttribute('aria-describedby', hint.id);
        const cannot = document.createElement('div');
        cannot.className = 'cs-breakpoint-cannot';
        element.append(kinds, field, save, cancel, hint, cannot);
        row.parts = { kinds, field, input, hint, cannot };

        input.addEventListener('input', bind(() => {
            row.drafts[row.kind] = input.value;
            if (row.problem) row.problem = breakpointRowProblem(row, row.kind);
            drawBreakpointRow(row);
        }));
        element.addEventListener('keydown', bind(event => {
            if (event.isComposing) return;
            if (event.key === 'Escape') leaveBreakpointRow(row);
            else if (event.key === 'Enter' && event.target === input) saveBreakpointRow(row);
            else {
                if (kinds.contains(event.target)) moveInToolbar(event, kinds, 'button', button => button.click());
                return;
            }
            event.preventDefault();
            event.stopPropagation();
        }));
        // The caret of the text stays where it is.
        element.addEventListener('mousedown', event => event.stopPropagation());
        element.addEventListener('focusin', () => { row.hasFocus = true; });
        element.addEventListener('focusout', event => { if (event.relatedTarget && !element.contains(event.relatedTarget)) row.hasFocus = false; });
        chooseBreakpointKind(row, row.kind);
    }

    function nameBreakpointRow({ element, tab, line }) {
        setAttribute(element, 'aria-label', tab ? tr('codeStudio.breakpointRow', 'Breakpoint in line {{line}}', { line }) : tr('codeStudio.breakpointRowFunction', 'Breakpoint of a function'));
    }

    function drawBreakpointRow(row) {
        const { kinds, field, input, hint, cannot } = row.parts;
        const adapter = adapterOfBreakpoint(breakpointRowPath(row));
        const can = breakpointRowPath(row) ? breakpointAbilities(adapter) : { conditions: true, counts: true, logs: true };
        const able = { condition: can.conditions, count: can.counts, log: can.logs };
        const words = breakpointKindWords(row.kind);
        kinds.querySelectorAll('button').forEach(button => {
            const { kind } = button.dataset;
            const { cannot: reason } = breakpointKindWords(kind);
            button.disabled = !able[kind] && !row.drafts[kind]; // What is there can still be taken out.
            setAttribute(button, 'aria-checked', kind === row.kind);
            setAttribute(button, 'title', able[kind] ? null : reason);
            setAttribute(button, 'data-has-text', row.drafts[kind].trim() ? '' : null);
        });
        keepOneTabStop(kinds, 'button', '[aria-checked="true"]');
        if (input.value !== row.drafts[row.kind]) input.value = row.drafts[row.kind];
        input.placeholder = words.example || BREAKPOINT_EXAMPLES[adapter] || BREAKPOINT_EXAMPLES.go;
        setAttribute(input, 'aria-label', words.name);
        setAttribute(input, 'aria-invalid', row.problem ? 'true' : null);
        setAttribute(field, 'data-invalid', row.problem ? '' : null);
        setAttribute(hint, 'data-problem', row.problem ? '' : null);
        setText(hint, row.problem || words.hint);
        const reasons = Object.keys(able).filter(kind => !able[kind]).map(kind => breakpointKindWords(kind).cannot);
        cannot.hidden = !reasons.length;
        setText(cannot, reasons.join(' '));
    }

    function chooseBreakpointKind(row, kind) {
        if (kind !== row.kind) row.problem = '';
        row.kind = kind;
        drawBreakpointRow(row);
    }

    function focusBreakpointRow(row) {
        const { input } = row.parts;
        row.hasFocus = true;
        if (!input.isConnected) return; // The editor draws it in a moment, see breakpointRowIsBack().
        input.focus({ preventScroll: true });
        input.setSelectionRange(input.value.length, input.value.length);
    }

    /* ---- Saving ---- */

    function breakpointRowProblem(row, kind) {
        const text = row.drafts[kind].trim();
        if (text.length > BREAKPOINT_TEXT) return tr('codeStudio.breakpointTextTooLong', 'That is too long. {{count}} characters fit.', { count: formatNumber(BREAKPOINT_TEXT) });
        const problem = !text ? null : kind === 'count' ? BREAKPOINTS.countProblem(text) : kind === 'log' ? BREAKPOINTS.logProblem(text, adapterOfBreakpoint(breakpointRowPath(row))) : null;
        return problem ? runText(problem) : '';
    }

    function saveBreakpointRow(row) {
        const wrong = [row.kind, ...Object.keys(BREAKPOINT_FIELDS)].find(kind => breakpointRowProblem(row, kind));
        if (wrong) {
            row.kind = wrong;
            row.problem = breakpointRowProblem(row, wrong);
            drawBreakpointRow(row);
            focusBreakpointRow(row);
            return;
        }
        const more = Object.fromEntries(Object.entries(BREAKPOINT_FIELDS).map(([kind, field]) => [field, row.drafts[kind].trim()]));
        const old = (breakpointRowPath(row) ? breakpointsOf(breakpointRowPath(row)) : debugStore().functions).find(item => item.id === row.id);
        if (!old && !breakpointRowPath(row)) return row.close(true);
        const done = old ? changeBreakpoint(breakpointRowPath(row), row.id, more) : setBreakpoint(breakpointRowPath(row), breakpointRowLine(row), more);
        if (!done) return undefined;
        const lost = old && Object.values(BREAKPOINT_FIELDS).find(field => old[field] && !more[field]);
        if (lost) offerBreakpointUndo(breakpointClearedText(lost), [{ path: breakpointRowPath(row), item: old }]);
        return leaveBreakpointRow(row);
    }

    // The file may get another name while somebody writes. '' for the breakpoint of a function.
    function breakpointRowPath({ tab }) { return tab ? tab.path : ''; }

    function breakpointClearedText(field) {
        switch (field) {
            case 'condition': return tr('codeStudio.breakpointConditionCleared', 'Condition removed');
            case 'hit': return tr('codeStudio.breakpointCountCleared', 'Count removed');
            default: return tr('codeStudio.breakpointLogCleared', 'Log text removed');
        }
    }

    function leaveBreakpointRow(row) { row.close(true); }

    /* ---- Between the lines ---- */

    // The field has { row, place }: a place in its line, which follows the text.
    const breakpointRowParts = onceForEditor(cm => {
        const { Decoration, EditorView, StateEffect, StateField, WidgetType } = cm;
        const set = StateEffect.define();
        class BreakpointRow extends WidgetType {
            constructor(row) {
                super();
                this.row = row;
            }

            eq(other) {
                return other.row === this.row;
            }

            get estimatedHeight() {
                return this.row.height || 64;
            }

            toDOM(view) {
                breakpointRowIsBack(this.row, view);
                return this.row.room;
            }

            ignoreEvent() {
                return true;
            }
        }
        const none = { row: null, place: -1, drawn: Decoration.none };
        const draw = (row, place, doc) => {
            const { at, side } = rowBelow(doc.lineAt(Math.min(place, doc.length)), doc);
            return { row, place, drawn: Decoration.set([Decoration.widget({ widget: new BreakpointRow(row), block: true, side }).range(at)]) };
        };
        const field = StateField.define({
            create: () => none,
            update(value, transaction) {
                let next = value;
                if (transaction.docChanged && value.row) next = draw(value.row, transaction.changes.mapPos(value.place, 1), transaction.newDoc);
                transaction.effects.forEach(effect => { if (effect.is(set)) next = effect.value ? draw(effect.value.row, effect.value.place, transaction.newDoc) : none; });
                return next;
            },
            provide: own => EditorView.decorations.from(own, value => value.drawn)
        });
        return { set, field };
    });

    registerEditorExtension('breakpoint-row', { order: 7, create: (tab, cm) => (tabTakesBreakpoints(tab) ? breakpointRowParts(cm).field : []) });

    function breakpointRowIn(view) {
        const parts = breakpointRowParts();
        const value = parts && view.state.field(parts.field, false);
        return value && value.row ? value : null;
    }

    function showBreakpointRow(view, row, line) {
        const parts = breakpointRowParts();
        const { doc } = view.state;
        if (!parts || !view.state.field(parts.field, false)) return;
        if (!row.room) {
            row.room = document.createElement('div');
            row.room.className = 'cs-breakpoint-room';
            row.room.append(row.element);
        }
        row.line = Math.min(line, doc.lines);
        nameBreakpointRow(row);
        keepCodeRoom(view);
        view.dispatch({ effects: parts.set.of({ row, place: doc.line(row.line).from }) });
        scrollToBreakpointRow(view, row);
        // How high it is depends on the width, which the page knows only now.
        requestAnimationFrame(bind(() => { if ((breakpointRowIn(view) || {}).row === row) scrollToBreakpointRow(view, row); }));
    }

    function scrollToBreakpointRow(view, row) {
        view.requestMeasure({
            key: 'breakpoint-row',
            read: () => {
                const { from, to } = view.state.doc.line(row.line);
                const height = row.room.offsetHeight;
                row.height = height || row.height;
                // The row stands in the block of the next line.
                return { top: view.lineBlockAt(from).top, bottom: view.lineBlockAt(to).bottom + height, now: view.scrollDOM.scrollTop, room: view.scrollDOM.clientHeight, pad: view.documentPadding.top };
            },
            write: ({ top, bottom, now, room, pad }) => {
                const down = bottom + pad + 12 - room;
                const up = top + pad - 8 - stickyHeight(view);
                const next = Math.min(Math.max(now, down), up);
                if (next !== now) view.scrollDOM.scrollTop = next;
            }
        });
    }

    // The line it is about by now.
    function breakpointRowLine(row) {
        const view = editorViewsOf(row.tab).find(other => (breakpointRowIn(other) || {}).row === row);
        return view ? view.state.doc.lineAt(breakpointRowIn(view).place).number : row.line;
    }

    // It was out of sight, or its tab was behind another one. The keys go on where they went, unless somebody has turned to
    // something else in the meantime.
    function breakpointRowIsBack(row, view) {
        const { input } = row.parts;
        if (!row.hasFocus || input.isConnected) return;
        const { selectionStart, selectionEnd } = input;
        view.requestMeasure({
            key: 'breakpoint-row-focus',
            read: () => input.isConnected && (document.activeElement === document.body || view.dom.contains(document.activeElement)),
            write: isFree => {
                if (!isFree) return;
                input.focus({ preventScroll: true });
                input.setSelectionRange(selectionStart, selectionEnd);
            }
        });
    }

    function closeBreakpointRow(tab, focus) {
        const record = breakpointTab(tab);
        const { row } = record;
        const parts = breakpointRowParts();
        if (!row) return;
        row.line = breakpointRowLine(row);
        record.row = null;
        editorViewsOf(tab).filter(breakpointRowIn).forEach(view => {
            view.dispatch({ effects: parts.set.of(null) });
            if (focus) view.focus();
        });
    }

    // Another editor, or another text in it. A breakpoint that is gone takes its row along, a line that was moved too.
    function placeBreakpointRow(tab) {
        const { row } = breakpointTab(tab);
        const [first] = editorViewsOf(tab);
        if (!row || !first) return;
        const item = row.id ? breakpointsOf(tab.path).find(({ id }) => id === row.id) : null;
        if (row.id && !item) {
            closeBreakpointRow(tab, row.element.contains(document.activeElement));
            return;
        }
        const own = editorViewsOf(tab).find(view => (breakpointRowIn(view) || {}).row === row);
        const line = item ? item.line : breakpointRowLine(row);
        if (own && line === breakpointRowLine(row)) return;
        showBreakpointRow(own || first, row, line);
    }

    on('editor-mount', ({ tab }) => { if (tabTakesBreakpoints(tab) && breakpointTab(tab).row) Promise.resolve().then(bind(() => placeBreakpointRow(tab))); });
    on('debug-state', ({ program, change }) => {
        state.openTabs.forEach(tab => {
            const { row } = breakpointDesk().tabs.get(tab) || {};
            if (!row) return;
            if (change === 'store') Promise.resolve().then(bind(() => placeBreakpointRow(tab)));
            else if (program && change === 'state') drawBreakpointRow(row); // It may be able to do less than was thought.
        });
    });
