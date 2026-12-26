    // The bar at a selection: change, explain, repair, test and document it. The same five are in the menu on the text and in the
    // search of commands, so nobody needs the bar, and it never takes the keyboard. When and where it shows is in
    // selection-bar-model.js, how it floats in floating-bar.js.
    //
    // state.selectionBar: { bar, view, end, timer, scrolled, down, waits, pointer }. down: a button of the mouse is held; waits: with
    // a new selection. timer and scrolled bring the bar, end() ends what listens for it. pointer: how high the mouse is in the window.

    const SELECTION_BAR = window.CodeStudioSelectionBarModel;
    const BAR_AFTER_POINTER_MS = 350;
    const BAR_AFTER_KEY_MS = 700;
    const BAR_AFTER_SCROLL_MS = 160;
    const BAR_ENOUGH_TEXT = 300; // to see that it is more than a word

    /* ---- What it does ---- */

    // feature: what of Aura it needs, see aiState(). name is for the bar, label for the menu and the search.
    const SELECTION_TASKS = [
        {
            id: 'ai-edit', icon: 'ai-edit', feature: 'edit', shortcut: 'Ctrl+I', name: () => tr('codeStudio.barEdit', 'Change'), label: () => tr('codeStudio.aiEdit', 'Change with Aura'),
            run: ({ view, from, to }) => startInlineEdit(view, { from, to })
        },
        {
            id: 'ai-explain', icon: 'ai-explain', feature: 'ask', name: () => tr('codeStudio.explain', 'Explain'), label: () => tr('codeStudio.barExplainLong', 'Explain the selection'),
            words: ['what does this do', 'understand', 'erklären', 'verstehen'], run: selection => askAboutSelection(selection, 'explain', tr('codeStudio.barAskExplain', 'Explain this code to me'))
        },
        {
            id: 'ai-fix', icon: 'ai-fix', feature: 'edit', name: () => tr('codeStudio.barFix', 'Fix'), label: () => tr('codeStudio.barFixLong', 'Fix the selection'),
            words: ['repair', 'bug', 'error', 'problem', 'beheben', 'reparieren', 'fehler'], run: selection => fixSelection(selection)
        },
        {
            id: 'ai-test', icon: 'ai-test', feature: 'agent', name: () => tr('codeStudio.barTest', 'Write tests'), label: () => tr('codeStudio.barTestLong', 'Write tests for the selection'),
            words: ['unit test', 'generate tests', 'testen', 'tests schreiben'], run: selection => askAboutSelection(selection, 'tests', tr('codeStudio.barAskTest', 'Write tests for this code and run them'))
        },
        {
            id: 'ai-document', icon: 'ai-document', feature: 'edit', name: () => tr('codeStudio.barDocument', 'Document'), label: () => tr('codeStudio.barDocumentLong', 'Document the selection'),
            words: ['comment', 'doc comment', 'docstring', 'dokumentieren', 'kommentieren'],
            run: ({ view, from, to }) => openInlineTask(view, { from, to, send: true, instruction: tr('codeStudio.barAskDocument', 'Document this code and change nothing else') })
        }
    ];

    // The selection of the editor with the keyboard: { tab, view, from, to }, or null.
    function selectionForTask() {
        const tab = activeTab();
        const view = isSourceTab(tab) && !tab.diff && !tab.problem ? focusedEditorView(tab) : null;
        const range = view && view.state && view.state.selection.main;
        return range && !range.empty ? { tab, view, from: range.from, to: range.to } : null;
    }

    function selectionTaskReason({ feature }, selection = selectionForTask()) {
        const reason = inlineReason(activeTab(), feature);
        if (reason) return reason;
        if (!selection) return tr('codeStudio.barNothing', 'Select some code first');
        const { tab, view, from, to } = selection;
        return holdsCredentials(tab.path, view.state.sliceDoc(from, to)) ? errorText(aiError('ai_secret_file', 422)) : '';
    }

    function runSelectionTask(task, selection = selectionForTask()) {
        closeSelectionBar();
        const reason = selectionTaskReason(task, selection);
        if (reason) flashStatus(reason);
        else task.run(selection);
    }

    // The panel gets whole lines, because half a line tells nobody much. intent: the code of these answers does not take the place
    // of the selection.
    function askAboutSelection({ tab, from, to }, intent, text) {
        askAura({ text, intent, mode: intent === 'tests' ? 'agent' : 'ask', send: true, attachments: [inlineAttachment(tab, INLINE_MODEL.wholeLines(tabDoc(tab), from, to))] });
    }

    function problemsOfSelection({ tab, from, to }) {
        const { first, last } = INLINE_MODEL.wholeLines(tabDoc(tab), from, to);
        return problemsForFile(tab.path).filter(problem => problem.severity !== 'info' && problem.line <= last && (problem.endLine || problem.line) >= first);
    }

    function fixSelection({ tab, view, from, to }) {
        const problems = problemsOfSelection({ tab, from, to });
        openInlineTask(view, {
            from, to, diagnostics: FIX_MODEL.reportsOf(problems), send: true,
            instruction: problems.length ? fixReportedText(problems.length) : tr('codeStudio.barAskFix', 'Find the mistake in this code and fix it')
        });
    }

    // For the menu on the text, see showCodeActionMenu(). Without a selection it has the ready-made tasks for the whole file.
    function selectionMenuItems() {
        const selection = selectionForTask();
        return !selection ? [] : SELECTION_TASKS.map(task => {
            const { id, icon, shortcut } = task;
            const reason = selectionTaskReason(task, selection);
            return { id, label: task.label(), icon, shortcut, disabled: !!reason, reason, action: bind(() => runSelectionTask(task, selection)) };
        });
    }

    registerStudioCommands('ai', SELECTION_TASKS.filter(({ words }) => words).map(task => {
        const { id, icon, words } = task;
        return [id, task.label, { icon, scope: 'editor', writes: true, words, why: () => selectionTaskReason(task), when: () => !selectionTaskReason(task), run: () => runSelectionTask(task) }];
    }));

    /* ---- When it shows ---- */

    function selectionBarMemory() {
        return state.selectionBar || (state.selectionBar = { bar: null, view: null, end: null, timer: 0, scrolled: 0, down: false, waits: false, pointer: 0 });
    }

    function planSelectionBar(tab, view, wait) {
        const memory = selectionBarMemory();
        clearTimeout(memory.timer);
        memory.timer = setTimeout(bind(() => openSelectionBar(tab, view)), wait);
    }

    function watchSelection(tab, { view, state: now, transactions, selectionSet, docChanged, focusChanged, geometryChanged }) {
        const memory = selectionBarMemory();
        if (!docChanged && !selectionSet && !(focusChanged && !view.hasFocus)) {
            if (memory.bar && geometryChanged) memory.bar.update();
            return;
        }
        if (memory.bar || memory.timer) closeSelectionBar();
        memory.waits = false;
        // Only what a hand has selected. A match of the search and a jump select something, too.
        if (docChanged || !selectionSet || now.selection.main.empty || !transactions.some(item => item.isUserEvent('select') && !item.isUserEvent('select.search'))) return;
        if (memory.down) memory.waits = true;
        else planSelectionBar(tab, view, BAR_AFTER_KEY_MS);
    }

    function openSelectionBar(tab, view) {
        const memory = selectionBarMemory();
        memory.timer = 0;
        if (memory.down || !view.dom.isConnected) return;
        const { doc, selection } = view.state;
        const { from, to } = selection.main;
        const target = { tab, view, from, to };
        const wanted = SELECTION_BAR.wantsBar({
            on: editorSettings().aiSelectionBar, writable: canWrite(), editor: tab === activeTab() && isSourceTab(tab) && !tab.problem, secret: holdsCredentials(tab.path, ''),
            focus: view.hasFocus, composing: view.composing, card: !!tab.inlineEdit, carets: selection.ranges.length, whole: from === 0 && to === doc.length,
            text: doc.sliceString(from, Math.min(to, from + BAR_ENOUGH_TEXT))
        });
        // What cannot work now is in the menu, with its reason. A bar of grey buttons only stands in the way.
        const tasks = wanted ? SELECTION_TASKS.filter(task => !selectionTaskReason(task, target)) : [];
        if (!tasks.length) return;
        const problems = problemsOfSelection(target).length;
        const touch = matchMedia('(pointer: coarse)').matches;
        // What the mouse has brought up over the word lies where the bar goes. It comes back beside it.
        view.dispatch({ effects: state.cmModule.closeHoverTooltips });
        memory.view = view;
        memory.bar = openFloatingBar(view, {
            className: 'cs-selection-bar', wide: touch, label: tr('codeStudio.barLabel', 'What Aura can do with the selection'), place: size => placeSelectionBar(target, size, touch),
            items: tasks.map(task => {
                const { id, icon } = task;
                const marked = id === 'ai-fix' && problems > 0;
                return {
                    id, label: task.name(), icon, tone: marked ? 'warning' : '', run: () => runSelectionTask(task, target),
                    title: marked ? countedText('codeStudio.barProblems', ['Fix 1 problem', '', 'Fix {{count}} problems'], problems) : [task.label(), task.shortcut && `(${shortcutText(task.shortcut)})`].filter(Boolean).join(' ')
                };
            })
        });
        memory.end = followSelectionBar(memory, view.scrollDOM);
    }

    // It is away while the code moves below it, and comes back at its new place.
    function followSelectionBar(memory, scroller) {
        const { bar } = memory;
        const screen = window.visualViewport;
        const scroll = bind(() => {
            clearTimeout(memory.scrolled);
            memory.scrolled = setTimeout(bind(() => {
                memory.scrolled = 0;
                bar.update();
            }), BAR_AFTER_SCROLL_MS);
            bar.hide();
        });
        scroller.addEventListener('scroll', scroll, { passive: true });
        if (screen) screen.addEventListener('resize', bar.update);
        return () => {
            scroller.removeEventListener('scroll', scroll);
            if (screen) screen.removeEventListener('resize', bar.update);
        };
    }

    // true when there was one.
    function closeSelectionBar() {
        const memory = selectionBarMemory();
        const { bar, end } = memory;
        clearTimeout(memory.timer);
        clearTimeout(memory.scrolled);
        Object.assign(memory, { bar: null, view: null, end: null, timer: 0, scrolled: 0 });
        if (!bar) return false;
        end();
        bar.close();
        return true;
    }

    /* ---- Where ---- */

    // The box of a place on the screen, also of one that is not drawn.
    function boxOfPlace(view, pos, side) {
        const box = view.coordsAtPos(pos, side);
        if (box) return box;
        const { top, bottom } = view.lineBlockAt(pos);
        const { left } = view.contentDOM.getBoundingClientRect();
        return { left, right: left, top: view.documentTop + top * view.scaleY, bottom: view.documentTop + bottom * view.scaleY };
    }

    function placeSelectionBar({ view, from, to }, { pane, bar }, dock) {
        if (selectionBarMemory().scrolled) return null;
        const { doc } = view.state;
        const ends = SELECTION_BAR.linesOf(doc, from, to);
        const first = boxOfPlace(view, ends.from, 1);
        const last = boxOfPlace(view, ends.to, -1);
        const line = doc.lineAt(ends.to);
        // Below the last line it stands where the text of that line begins.
        const begin = line.from <= from ? first : view.coordsAtPos(line.from + /^\s*/.exec(line.text)[0].length, 1) || last;
        const widget = shellPart('[data-find-widget]');
        return SELECTION_BAR.placeBar({ first, last: { ...last, left: begin.left }, pane, bar, dock, blocked: widget && !widget.hidden ? [widget.getBoundingClientRect()] : [] });
    }

    // What is left of the space for hover boxes: the side of the bar on which the mouse is.
    function besideSelectionBar(view, { top, bottom }) {
        const memory = state && state.selectionBar;
        if (!memory || !memory.bar || memory.view !== view || 'away' in memory.bar.element.dataset) return null;
        const box = memory.bar.element.getBoundingClientRect();
        return memory.pointer < box.top ? { bottom: Math.min(bottom, box.top) } : { top: Math.max(top, box.bottom) };
    }

    /* ---- The editor ---- */

    registerEditorExtension('selection-bar', {
        order: 40,
        create: (tab, cm) => [
            cm.EditorView.updateListener.of(bind(update => watchSelection(tab, update))),
            // Escape takes only the bar away. It comes back with another selection.
            cm.Prec.high(cm.keymap.of([{ key: 'Escape', run: bind(() => closeSelectionBar()) }])),
            cm.EditorView.domEventHandlers({
                mousemove: bind(event => { selectionBarMemory().pointer = event.clientY; }),
                pointerdown: bind((event, view) => {
                    const memory = selectionBarMemory();
                    closeSelectionBar();
                    memory.waits = false;
                    if (event.button) return; // A menu comes instead.
                    memory.down = true;
                    const ends = ['pointerup', 'pointercancel'];
                    const up = bind(() => {
                        ends.forEach(name => window.removeEventListener(name, up, true));
                        memory.down = false;
                        if (memory.waits) planSelectionBar(tab, view, BAR_AFTER_POINTER_MS);
                        memory.waits = false;
                    });
                    ends.forEach(name => window.addEventListener(name, up, true));
                }),
                contextmenu: bind(() => { closeSelectionBar(); })
            })
        ]
    });

    on('settings', () => { if (state.selectionBar && !editorSettings().aiSelectionBar) closeSelectionBar(); });
