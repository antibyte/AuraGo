    // The editors of a comparison: two columns that scroll as one, or one column with the old lines between the new ones. Here
    // the two texts, their comparison and what is hidden change together: whoever changes one of them gets a picture in which
    // everything fits, in the same step.
    //
    //   const surface = mountDiffViews(body, { tab, live, a, b, compared, blank, ends, hide, unified, single, gone, acts, names, kept });
    //   surface.takeNew(doc, changes, undone), surface.takeOld(doc)     another text on one side
    //   surface.set({ blank, hide, acts })
    //   surface.show(change), surface.step(1), surface.reveal(line)
    //
    // A key costs as little as in an editor: the edited lines count as changed at once (roughEdit), which moves everything to
    // its right place, and in the next frame they are compared. Where that takes longer it waits for a pause.

    const DIFF_MANY_EDITS = 40;  // more places in one step (replace all) are compared at once
    // What an editor has from others, and which of it a comparison can use: nothing that hides or adds lines on one side only,
    // and no marks at the edge, the overview shows the changes of both sides.
    const DIFF_EXTENSIONS = {
        a: ['find-marks', 'indent-guides', 'bracket-colors'],
        b: ['find-marks', 'indent-guides', 'bracket-colors', 'tag-pairs'],
        ab: ['find-marks', 'indent-guides', 'bracket-colors', 'tag-pairs', 'sticky-scroll']
    };

    function diffElement(className, ...children) {
        const element = document.createElement('div');
        element.className = className;
        element.append(...children);
        return element;
    }

    function mountDiffViews(body, options) {
        const { tab, live, unified, single, gone: lost, names, kept } = options;
        const target = state;
        const cm = target.cmModule;
        const parts = diffParts(cm);
        const fromTab = diffFromTab(cm);
        let compared = null;
        let shown = null;
        let edits = null;     // from compared.b to the text of now
        let editable = !!live;
        let frame = 0;
        let timer = 0;
        let gone = false;
        let editors = {};
        let align = null;
        let overview = null;

        /* ---- The building ---- */

        const scroll = diffElement('cs-diff-scroll');
        const panes = diffElement('cs-diff-panes');
        const bars = diffElement('cs-diff-bars' + (unified ? ' is-one' : ''), ...(unified ? ['b'] : ['a', 'b']).map(() => diffElement('cs-diff-bar', diffElement(''))));
        bars.hidden = true;
        bars.setAttribute('aria-hidden', 'true');
        scroll.append(panes);
        body.dataset.diffMode = single ? 'single' : unified ? 'unified' : 'split';
        body.replaceChildren(scroll, bars);
        showActs();

        // The gutter is as wide as what can be done.
        function showActs() {
            const count = (options.acts || []).length;
            if (count) body.style.setProperty('--cs-diff-acts', count);
            else body.style.removeProperty('--cs-diff-acts');
            body.dataset.diffActs = count;
        }

        function compareNow(a, b) {
            compared = compareDocs(cm, a, b, { blank: options.blank, ends: options.ends });
            edits = null;
        }

        function firstShown(rowHeight) {
            const { list } = compared;
            const folds = options.hide ? DIFF.foldsOf(list, { b: compared.b.lines }) : [];
            const wrap = editorSettings().wordWrap && !unified;
            const before = kept && options.hide && kept.lists === list.length && kept.lines === compared.b.lines ? kept.folds : folds;
            return {
                owner: target, a: compared.a, b: compared.b, list, folds: before, language: tab.language, blank: options.blank, wrap, rowHeight, gaps: wrap ? new Map() : null, lead: null, more: new Map(),
                acts: options.acts || null, gone: !!lost
            };
        }

        function editorExtensions(side, compartments) {
            const isNew = side !== 'a';
            const { settings, indent, scheme, policy } = compartments;
            const mounted = mountEditorExtensions(cm, tab, DIFF_EXTENSIONS[side]);
            const extensions = [
                options.ends ? cm.EditorState.lineSeparator.of('\n') : [],
                parts.extensions(side),
                cm.EditorState.phrases.of(editorPhrases()),
                cm.EditorView.contentAttributes.of(() => ({ 'aria-label': signName(isNew ? names.b : names.a), tabindex: '0' })),
                mounted.extensions,
                isNew ? editorMarkExtensions(cm) : [],
                specialCharMarks(cm), edgeMarks(cm, ({ contentDOM }) => contentDOM.querySelectorAll('.cs-diff-add, .cs-diff-del, .cs-peek-row')),
                cm.tooltips({ parent: editorTooltipLayer(), position: 'fixed', tooltipSpace: bind(editorTooltipSpace) }),
                wrapIndentExtension(cm),
                cm.drawSelection(), cm.dropCursor(),
                cm.EditorState.allowMultipleSelections.of(true),
                indent.of(tabIndentExtensions(cm, live && live.tab && isNew ? live.tab : tab)),
                settings.of(editorSettingsExtensions(cm)),
                scheme.of(codeMirrorSchemeExtensions(cm)),
                policy.of(policyOf(side)),
                isNew && live ? [cm.closeBrackets(), cm.autocompletion({ icons: false, addToOptions: [{ render: completionSign, position: 20 }], positionInfo: placeCompletionInfo }), cm.indentOnInput()] : [],
                cm.rectangularSelection(), cm.crosshairCursor(), cm.highlightSelectionMatches(), cm.bracketMatching(),
                languageExtension(cm, tab.language),
                isNew && live ? undoKeys() : [],
                cm.keymap.of([
                    ...(isNew && live ? [cm.indentWithTab, ...cm.closeBracketsKeymap] : []),
                    ...cm.defaultKeymap.filter(binding => binding.key !== 'Mod-i'),
                    ...cm.searchKeymap.filter(binding => binding.key === 'Mod-d' || binding.key === 'Mod-Shift-l'),
                    ...(isNew && live ? cm.completionKeymap : [])
                ]),
                cm.EditorView.domEventHandlers({ focus: bind((_event, view) => {
                    tab.focusedView = view;
                    emit('editor-focus', { tab, view });
                    drawEditorState();
                }) }),
                cm.EditorView.theme({
                    '.cm-selectionBackground': { background: 'var(--cs-selection) !important' },
                    '&.cm-focused .cm-selectionBackground': { background: 'var(--cs-selection-strong) !important' }
                }),
                cm.EditorView.updateListener.of(bind(update => afterUpdate(side, update)))
            ];
            return { extensions, mounted };
        }

        function policyOf(side) {
            const write = side !== 'a' && editable && canWrite();
            return [cm.EditorState.readOnly.of(!write), cm.EditorView.editable.of(write)];
        }

        // Undo belongs to the tab, also when the browser asks for it (the menu of a phone, a gesture).
        function undoKeys() {
            const ask = name => bind(() => { live[name](); return true; });
            return [
                cm.Prec.high(cm.keymap.of([
                    { key: 'Mod-z', run: ask('undo'), preventDefault: true }, { key: 'Mod-y', mac: 'Mod-Shift-z', run: ask('redo'), preventDefault: true }, { linux: 'Ctrl-Shift-z', win: 'Ctrl-Shift-z', run: ask('redo'), preventDefault: true }
                ])),
                cm.EditorView.domEventHandlers({ beforeinput: event => {
                    const name = { historyUndo: 'undo', historyRedo: 'redo' }[event.inputType];
                    if (!name) return false;
                    event.preventDefault();
                    return ask(name)();
                } })
            ];
        }

        function createEditor(side, doc, parent) {
            const compartments = { settings: new cm.Compartment(), indent: new cm.Compartment(), scheme: new cm.Compartment(), policy: new cm.Compartment() };
            const { extensions, mounted } = editorExtensions(side, compartments);
            const length = doc.length;
            const place = pos => Math.min(length, Math.max(0, pos || 0));
            const selection = kept && kept[side === 'a' ? 'a' : 'b'] ? { anchor: place(kept[side === 'a' ? 'a' : 'b'].anchor), head: place(kept[side === 'a' ? 'a' : 'b'].head) } : undefined;
            const editorState = cm.EditorState.create({ doc, selection, extensions });
            const view = new cm.EditorView({
                state: editorState.update({ effects: parts.show.of(shown) }).state, parent,
                dispatchTransactions: side === 'a' ? undefined : bind((transactions, editor) => dispatchNew(transactions, editor))
            });
            view.csSettings = compartments.settings;
            view.csIndent = compartments.indent;
            view.csScheme = compartments.scheme;
            view.csPolicy = compartments.policy;
            view.csPolicyOf = () => policyOf(side);
            view.csLight = usesLightEditorTheme();
            if (!unified) view.csScroller = scroll;
            mounted.attach(view);
            return view;
        }

        /* ---- One step for everything ---- */

        // Both editors show the new values. transactions: a change of the new text that goes with it. Typing inside of a change
        // is of no interest for the old text.
        function showNow(patch, transactions, editor) {
            const other = !transactions || patch.list !== shown.list || patch.folds !== shown.folds;
            shown = { ...shown, ...patch };
            const effects = parts.show.of(shown);
            if (transactions) {
                const last = transactions[transactions.length - 1];
                editor.update([...transactions, last.state.update({ effects })]);
            } else if (editors.b) editors.b.update([editors.b.state.update({ effects })]);
            if (editors.a && other) editors.a.dispatch({ effects });
        }

        // Everything that happens in the new text comes through here.
        function dispatchNew(transactions, editor) {
            const steps = transactions.filter(transaction => transaction.docChanged);
            if (!steps.length) {
                editor.update(transactions);
                return;
            }
            const before = editor.state.doc;
            const doc = transactions[transactions.length - 1].newDoc;
            const change = steps.slice(1).reduce((all, transaction) => all.compose(transaction.changes), steps[0].changes);
            showNow(afterEdit(change, before, doc), transactions, editor);
            if (!steps[0].annotation(fromTab)) live.edit(steps, doc);
            compareSoon();
        }

        // What an edit means for the comparison, before anything is compared again.
        function afterEdit(change, before, doc) {
            const places = editedLines(change, before, doc);
            edits = edits ? edits.compose(change) : change;
            if (places.length > DIFF_MANY_EDITS) {
                const { list } = exactNow(doc);
                return { b: doc, list, folds: options.hide ? DIFF.foldsOf(list, { b: doc.lines }) : [] };
            }
            let { list, folds } = shown;
            places.forEach(place => {
                list = DIFF.roughEdit(list, place);
                folds = DIFF.foldsAfter(folds, list, place);
            });
            return { b: doc, list, folds };
        }

        function exactNow(doc) {
            compared = compareAgain(cm, compared, 'b', edits, doc);
            edits = null;
            return compared;
        }

        function compareSoon() {
            cancelAnimationFrame(frame);
            clearTimeout(timer);
            frame = timer = 0;
            if (!edits) return;
            const { cost } = compared;
            if (cost <= CHANGE_QUICK_MS) frame = requestAnimationFrame(bind(compareEdited));
            else timer = setTimeout(bind(compareEdited), Math.min(CHANGE_PAUSE_MS[1], Math.max(CHANGE_PAUSE_MS[0], cost * 6)));
        }

        function compareEdited() {
            cancelAnimationFrame(frame);
            clearTimeout(timer);
            frame = timer = 0;
            if (gone || !edits) return;
            const { list } = exactNow(editors.b.state.doc);
            showNow({ list, folds: DIFF.foldsAfter(shown.folds, list, null) });
            tellChanged();
        }

        // The exact changes of this moment, for whoever is about to do something with one of them.
        function changesNow() {
            if (edits) compareEdited();
            return shown.list;
        }

        /* ---- Another text on one side ---- */

        // From the tab: its changes, or none when it holds another text now. The caret goes to what was undone.
        function takeNew(doc, changes, undone) {
            const editor = editors.b;
            const before = editor.state.doc;
            let step = changes && changes.length === before.length ? changes : null;
            if (step && step.newLength !== doc.length) step = null;
            if (!step) {
                if (doc.eq(before)) return;
                step = cm.ChangeSet.of(docChanges(before, doc), before.length);
            }
            const spec = { changes: step, annotations: [fromTab.of(true), cm.Transaction.addToHistory.of(false)] };
            if (undone) {
                let place = null;
                step.iterChangedRanges((_fromA, _toA, _fromB, toB) => { if (place === null) place = toB; });
                if (place !== null) Object.assign(spec, { selection: { anchor: place }, scrollIntoView: true, userEvent: 'select' });
            }
            editor.dispatch(spec);
            if (!editor.state.doc.eq(doc)) editor.dispatch({ changes: { from: 0, to: editor.state.doc.length, insert: doc }, annotations: [fromTab.of(true)] });
        }

        function takeOld(doc) {
            if (doc.eq(compared.a)) return;
            if (edits) compareEdited();
            const change = cm.ChangeSet.of(docChanges(compared.a, doc), compared.a.length);
            compared = compareAgain(cm, compared, 'a', change, doc);
            const { list } = compared;
            shown = { ...shown, a: doc, list, folds: DIFF.foldsAfter(shown.folds, list, null) };
            const effects = parts.show.of(shown);
            if (editors.a) editors.a.dispatch({ changes: change, effects });
            editors.b.update([editors.b.state.update({ effects })]);
            tellChanged();
        }

        function set(patch) {
            Object.assign(options, patch);
            if ('found' in patch && shown.found !== patch.found && (patch.found || shown.found)) showNow({ found: patch.found });
            if ('acts' in patch) {
                showActs();
                showNow({ acts: patch.acts || null });
            }
            if ('blank' in patch) {
                if (edits) compareEdited();
                compareNow(compared.a, editors.b.state.doc);
                const { list } = compared;
                showNow({ list, blank: options.blank, folds: options.hide ? DIFF.foldsOf(list, { b: compared.b.lines }) : [] });
                tellChanged();
            } else if ('hide' in patch) {
                const line = topLine();
                showNow({ folds: options.hide ? DIFF.foldsOf(shown.list, { b: shown.b.lines }) : [] });
                keepLine(line);
            }
        }

        // The editors break their lines or not on their own (settings); the room between the lines follows.
        function setWrap(on) {
            const wrap = on && !unified;
            if (wrap !== shown.wrap) showNow({ wrap, gaps: wrap ? new Map() : null, lead: null });
            if (align) align.forgetWidth();
        }

        /* ---- Places ---- */

        const scroller = () => (unified ? editors.b.scrollDOM : scroll);

        // The first line in sight and how far it lies above the edge.
        function topLine() {
            const view = editors.b;
            const top = scroller().getBoundingClientRect().top - view.documentTop;
            const block = view.lineBlockAtHeight(Math.max(0, top));
            return { line: view.state.doc.lineAt(block.from).number - 1, off: top - block.top };
        }

        function keepLine({ line, off }) {
            const view = editors.b;
            const { doc } = view.state;
            const pos = doc.line(Math.min(doc.lines, line + 1)).from;
            view.dispatch({ effects: cm.EditorView.scrollIntoView(pos, { y: 'start', yMargin: -off }) });
        }

        function openAround(line, side) {
            const folds = DIFF.showLine(shown.folds, line, side);
            if (folds !== shown.folds) showNow({ folds });
        }

        const mainSide = () => (editors.a && tab.focusedView === editors.a ? 'a' : 'b');

        function caretLine() {
            const { state: editorState } = editors.b;
            if (mainSide() === 'b') return editorState.doc.lineAt(editorState.selection.main.head).number - 1;
            const old = editors.a.state;
            return Math.min(editorState.doc.lines - 1, DIFF.lineAcross(shown.list, old.doc.lineAt(old.selection.main.head).number - 1, 'a'));
        }

        // The change of the caret, null when it stands in unchanged lines.
        function changeHere() {
            const list = changesNow();
            if (mainSide() === 'a') {
                const { doc, selection } = editors.a.state;
                return DIFF.changeAt(list, doc.lineAt(selection.main.head).number - 1, 'a', doc.lines);
            }
            return DIFF.changeAt(list, caretLine(), 'b', editors.b.state.doc.lines);
        }

        // What lies under the pointer: { view, line (of the new text, from one), change }.
        function placeAt({ target: element, clientX, clientY }) {
            const view = Object.values(editors).find(item => item.dom.contains(element));
            if (!view) return null;
            const list = changesNow();
            const own = view === editors.a ? 'a' : 'b';
            const lost = element.closest('.cs-diff-old');
            let line = lost ? lost.csLine : view.state.doc.lineAt(view.lineBlockAtHeight(clientY - view.documentTop).from).number - 1;
            const side = lost ? 'a' : own;
            const pos = view.posAtCoords({ x: clientX, y: clientY }, false);
            const box = element.closest('.cs-diff-gap, .cs-diff-act-room');
            const change = box ? list.find(item => item[side + '0'] === item[side + '1'] && item[side + '0'] === line) || DIFF.changeAt(list, line, side, view.state.doc.lines)
                : list.find(item => item[side + '0'] <= line && line < item[side + '1']) || null;
            if (!lost && !view.state.selection.ranges.some(range => range.from <= pos && pos <= range.to)) view.dispatch({ selection: { anchor: pos } });
            if (side === 'a') line = DIFF.lineAcross(list, line, 'a');
            return { view, line: Math.min(editors.b.state.doc.lines, line + 1), change };
        }

        // Puts the caret at a line of the new text and shows it with some lines around it.
        function goTo(line, { focus = true, y = 'center' } = {}) {
            const view = editors.b;
            const { doc } = view.state;
            openAround(line, 'b');
            const place = doc.line(Math.max(1, Math.min(doc.lines, line + 1)));
            const anchor = place.from + /^\s*/.exec(place.text)[0].length;
            view.dispatch({ selection: { anchor }, effects: cm.EditorView.scrollIntoView(anchor, { y }), userEvent: 'select' });
            if (focus) view.focus();
        }

        // One column: brings an old line into sight. pos counts in the old text. The caret goes to its change.
        function showOld(pos) {
            const line = shown.a.lineAt(pos).number - 1;
            const change = DIFF.changeAt(shown.list, line, 'a', shown.a.lines);
            if (!change) return;
            const index = line - change.a0;
            if (index >= (shown.more.get(change.key) || DIFF_OLD_ROWS)) showNow({ more: new Map(shown.more).set(change.key, index + DIFF_OLD_ROWS) });
            goTo(change.b0, { focus: false, y: 'nearest' });
            requestAnimationFrame(() => requestAnimationFrame(bindInstance(target, () => {
                const row = Array.from(gone ? [] : editors.b.contentDOM.querySelectorAll('.cs-diff-old')).find(item => item.csLine === line);
                if (!row) return;
                const [box, own] = [scroller().getBoundingClientRect(), row.getBoundingClientRect()];
                const bar = shellPart('[data-find-widget]').getBoundingClientRect();
                const top = Math.max(box.top, bar.height ? bar.bottom : 0);
                if (own.top < top + own.height || own.bottom > box.bottom - 2 * own.height) scroller().scrollTop += own.top - (top + box.bottom) / 2;
            })));
        }

        function goToChange(change, more) {
            goTo(change.b0, more);
        }

        // The change that comes next, null at the end.
        function changeAfter(step) {
            const list = changesNow();
            const place = DIFF.stepFrom(list, caretLine(), step, 'b', editors.b.state.doc.lines);
            return place < 0 ? null : list[place];
        }

        /* ---- After every update ---- */

        function afterUpdate(side, update) {
            if (gone) return;
            if (align && (update.geometryChanged || editorMoved(update))) align.schedule();
            if (overview && (update.geometryChanged || update.heightChanged || update.docChanged)) overview.draw();
            if (update.selectionSet || update.docChanged) {
                const { doc, selection } = update.state;
                const { main } = selection;
                if (update.selectionSet && (main.empty || update.transactions.some(transaction => transaction.isUserEvent('select.search')))) {
                    const line = doc.lineAt(main.head).number - 1;
                    openAround(line, side === 'a' ? 'a' : 'b');
                }
                emit('selection', { tab, view: update.view });
                drawEditorState();
                options.onMove();
            }
        }

        function tellChanged() {
            if (overview) overview.draw();
            options.onChange();
        }

        // Clicks on the rows between the lines and in the gutter. The caret stays where it is.
        scroll.addEventListener('mousedown', event => { if (event.target.closest('.cs-diff-fold, .cs-diff-act-room, .cs-diff-finding')) event.preventDefault(); });
        scroll.addEventListener('click', bind(clicked));

        function clicked(event) {
            const way = event.target.closest('[data-diff-way]');
            if (way) {
                const row = way.closest('[data-diff-fold]');
                openFoldAt(Number(row.dataset.diffFold), way.dataset.diffWay);
                return;
            }
            const more = event.target.closest('[data-diff-more]');
            if (more) {
                const { csKey: key } = more.closest('.cs-diff-fold');
                const all = new Map(shown.more);
                all.set(key, (all.get(key) || DIFF_OLD_ROWS) + 5 * DIFF_OLD_ROWS);
                showNow({ more: all });
                return;
            }
            const finding = event.target.closest('[data-diff-finding]');
            if (finding) {
                openDiffFinding(editors.b, finding.dataset.diffFinding, finding);
                return;
            }
            const act = event.target.closest('[data-diff-act]');
            if (act) options.onAct(act.dataset.diffAct, act.closest('.cs-diff-act-room').csKey, act);
        }

        // The rows that come into sight unfold away from the pointer: what was read stays where it was.
        function openFoldAt(id, way) {
            showNow({ folds: DIFF.openFold(shown.folds, id, way) });
        }

        // For the keyboard: the hidden lines right beside the caret, or the next ones below it.
        function openFoldNear() {
            const line = caretLine();
            const fold = shown.folds.find(item => item.b0 + item.size >= line) || shown.folds[shown.folds.length - 1];
            if (!fold) return false;
            openFoldAt(fold.id, 'all');
            return true;
        }

        function build() {
            compared = options.compared || compareDocs(cm, options.a, options.b, options);
            shown = firstShown(target.diffRowHeight || 20);
            if (unified) {
                const pane = diffElement('cs-diff-side');
                pane.dataset.side = single ? 'b' : 'ab';
                panes.append(pane);
                editors = { b: createEditor(single ? 'b' : 'ab', compared.b, pane) };
            } else {
                const [left, right] = ['a', 'b'].map(side => {
                    const pane = diffElement('cs-diff-side');
                    pane.dataset.side = side;
                    panes.append(pane);
                    return pane;
                });
                editors = { a: createEditor('a', compared.a, left) };
                editors.b = createEditor('b', compared.b, right);
            }
            tab.views = Object.values(editors);
            tab.focusedView = editors.b;
            // The height of a line is asked before the first picture: a wrong one would let everything jump.
            editors.b.coordsAtPos(0);
            const height = editors.b.defaultLineHeight;
            if (Math.abs(height - shown.rowHeight) > 0.01) showNow({ rowHeight: height });
            target.diffRowHeight = height;
            align = createDiffAlign({ a: editors.a, b: editors.b, room: body.parentElement, bars, shown: () => shown, change: patch => showNow(patch) });
            overview = mountDiffOverview(body, { view: editors.b, scroller: scroller(), shown: () => shown, go: change => goToChange(change, { focus: false }) });
            watchEditorScheme();
        }
        build();

        return {
            editors, unified, setWrap, takeNew, takeOld, set, placeAt, goTo, showOld, goToChange, changeAfter, changeHere, changesNow, openFoldNear, topLine, keepLine, scroller,
            get shown() { return shown; },
            get list() { return shown.list; },
            get blank() { return !!options.blank; },
            get hide() { return !!options.hide; },
            get compared() { return compared; },
            // The change of a button. A key was pressed just before: then it has another name by now, at the same place.
            changeOf(key) {
                const old = shown.list.find(change => change.key === key);
                const list = changesNow();
                return list.find(change => change.key === key) || (old && DIFF.changeAt(list, old.b0, 'b', editors.b.state.doc.lines)) || null;
            },
            // The number of the change with the caret, without comparing anything.
            changeAt() {
                const line = caretLine();
                return shown.list.indexOf(DIFF.changeAt(shown.list, line, 'b', editors.b.state.doc.lines));
            },
            caret: caretLine,
            counts() {
                const { added, removed } = DIFF.countsOf(shown.list);
                return lost ? { added: removed, removed: added } : { added, removed };
            },
            allowEdits(on) {
                if (editable === on) return;
                editable = on;
                editors.b.dispatch({ effects: editors.b.csPolicy.reconfigure(policyOf('b')) });
            },
            // What a comparison remembers when it is built again: caret, place and the hidden lines.
            keep: () => ({
                a: editors.a && { anchor: editors.a.state.selection.main.anchor, head: editors.a.state.selection.main.head },
                b: { anchor: editors.b.state.selection.main.anchor, head: editors.b.state.selection.main.head },
                top: topLine(), folds: shown.folds, lists: shown.list.length, lines: shown.b.lines, side: mainSide()
            }),
            focus: () => (tab.focusedView || editors.b).focus(),
            dispose() {
                gone = true;
                cancelAnimationFrame(frame);
                clearTimeout(timer);
                if (align) align.dispose();
                if (overview) overview.dispose();
                Object.values(editors).forEach(view => view.destroy());
                tab.views = [];
                tab.focusedView = null;
                body.replaceChildren();
            }
        };
    }

    // Marks a change that comes from the tab: it does not go back there.
    const diffFromTab = onceForEditor(cm => cm.Annotation.define());
