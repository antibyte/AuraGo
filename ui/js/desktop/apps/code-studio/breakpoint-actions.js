    // What the user does with a breakpoint, beside the line and with the keys. It works in a read-only desktop too: nothing of
    // it is in the project.
    //   breakpointAt(path, line) -> breakpoint | null     the one whose sign stands on this line now
    //   setBreakpoint(path, line, more) -> bool           sets one, or gives the one on this line other values
    //   changeBreakpoint(path, id, more) -> bool
    //   toggleBreakpoint(path, line) -> 'set' | 'removed' | ''
    //   removeBreakpoints([{ path, id }], text)           path '' for one of a function. One with a condition, a count or a log
    //                                                     text can be brought back in the status bar for eight seconds; text
    //                                                     null leaves that to the caller: restoreBreakpoints(what it returned)
    //   breakpointMenu(path, line, id)                    the items for a line. id: the one it is about, '' for none
    //   breakpointLineItems(tab, line)                    the same behind the items of another sign
    //   runToLine(path, line)                             goes on and stops there once
    //   breakpointOnce(program) -> { id, path, line } | null     the line it is running to

    function breakpointAt(path, line) {
        const items = breakpointsOf(path);
        const own = items.find(item => item.line === line);
        if (own) return own;
        const tab = state.openTabs.find(other => other.path === path && tabTakesBreakpoints(other));
        const moved = tab ? MARKS.marksAt(editorMarks(breakpointEditor(tab), 'breakpoint-moved'), line)[0] : null;
        return moved ? items.find(item => item.id === moved.id) || null : null;
    }

    // Says why it did not work, and once in a window that nothing is kept.
    function sayBreakpointProblem(problem) {
        const desk = breakpointDesk();
        if (problem === 'breakpoints') showNotice({ text: tr('codeStudio.breakpointTooMany', 'There are 500 breakpoints already'), detail: tr('codeStudio.breakpointTooManyWhy', 'Remove some that you do not need any more.'), tone: 'warning' });
        else if (problem === 'text') showNotice({ text: tr('codeStudio.breakpointTooLong', 'That is too long. A condition or a log text can have 2,048 characters.'), tone: 'warning' });
        else if (problem === 'storage' && !desk.unkept) {
            desk.unkept = true;
            showNotice({ text: tr('codeStudio.breakpointNotKept', 'Your browser cannot store the breakpoints'), detail: tr('codeStudio.breakpointNotKeptWhy', 'They work until you close this page.'), tone: 'warning' });
        }
        return !problem || problem === 'storage';
    }

    function setBreakpoint(path, line, more = {}) {
        const own = breakpointAt(path, line);
        if (own) return changeBreakpoint(path, own.id, more);
        const text = breakpointText(path);
        const fresh = { id: newDebugId(), line, text: text && line <= text.lines ? BREAKPOINTS.lineText(text.textOf(line)) : '', enabled: true, condition: '', hit: '', log: '', once: false, ...more };
        return sayBreakpointProblem(changeDebugStore(store => { store.files[path] = [...(store.files[path] || []), fresh]; }));
    }

    function changeBreakpoint(path, id, more) {
        writeBreakpoints();
        return sayBreakpointProblem(changeDebugStore(store => { Object.assign((path ? store.files[path] || [] : store.functions).find(item => item.id === id) || {}, more); }));
    }

    function toggleBreakpoint(path, line) {
        const own = breakpointAt(path, line);
        if (own) removeBreakpoints([{ path, id: own.id }]);
        return own ? 'removed' : setBreakpoint(path, line) ? 'set' : '';
    }

    /* ---- Taking away, and back ---- */

    function removeBreakpoints(places, text = '') {
        writeBreakpoints();
        const { known } = breakpointDesk();
        const { files, functions } = debugStore();
        const removed = places.map(({ path, id }) => ({ path, item: (path ? files[path] || [] : functions).find(item => item.id === id) })).filter(({ item }) => item);
        // With it goes one whose line was joined with this one: nobody can see that it is there.
        state.openTabs.filter(tabTakesBreakpoints).forEach(tab => {
            const lines = new Set(removed.filter(({ path }) => path === tab.path).map(({ item }) => item.line));
            if (lines.size) editorMarks(breakpointEditor(tab), 'breakpoint').filter(({ line }) => lines.has(line)).forEach(({ id }) => known.delete(id));
        });
        const ids = new Set(removed.map(({ item }) => item.id));
        const left = items => items.filter(({ id }) => !ids.has(id));
        sayBreakpointProblem(changeDebugStore(store => {
            removed.filter(({ path }) => path).forEach(({ path }) => { store.files[path] = left(store.files[path] || []); });
            store.functions = left(store.functions);
        }));
        const [special] = removed.filter(({ item }) => item.condition || item.hit || item.log);
        if (special && text !== null) offerBreakpointUndo(text || breakpointRemovedText(special.item), removed);
        return removed;
    }

    function breakpointRemovedText(item) {
        switch (BREAKPOINTS.formOf(item)) {
            case 'log': return tr('codeStudio.logpointRemoved', 'Log point removed');
            case 'condition': return tr('codeStudio.breakpointConditionRemoved', 'Breakpoint with a condition removed');
            default: return tr('codeStudio.breakpointCountRemoved', 'Breakpoint with a count removed');
        }
    }

    // saved: [{ path, item }] as they were. Lines may have moved since then.
    function restoreBreakpoints(saved) {
        writeBreakpoints();
        const paths = [...new Set(saved.map(({ path }) => path).filter(Boolean))];
        const lines = new Map(paths.flatMap(path => {
            const text = breakpointText(path);
            return text ? [...BREAKPOINTS.reanchor(saved.filter(entry => entry.path === path).map(({ item }) => item), text)] : [];
        }));
        sayBreakpointProblem(changeDebugStore(store => {
            saved.forEach(({ path, item }) => {
                const line = (lines.get(item.id) || item).line;
                const others = (path ? store.files[path] || [] : store.functions).filter(other => other.id !== item.id && (!path || other.line !== line));
                const own = path ? { ...item, line } : item;
                if (path) store.files[path] = [...others, own];
                else store.functions = [...others, own];
            });
        }));
    }

    function offerBreakpointUndo(text, saved) {
        const desk = breakpointDesk();
        const end = () => {
            clearTimeout(desk.undo && desk.undo.timer);
            desk.undo = null;
            renderStatus();
        };
        if (desk.undo) end();
        desk.undo = { text, timer: setTimeout(bind(end), BREAKPOINT_UNDO_MS), run: () => { end(); restoreBreakpoints(saved); } };
        renderStatus();
        sayInStudio(text);
    }

    registerStatusItem({
        id: 'breakpoint-removed', side: 'left', order: 37,
        render: () => (breakpointDesk().undo ? { icon: 'breakpoints-clear', text: breakpointDesk().undo.text, title: breakpointDesk().undo.text } : null)
    });
    registerStatusItem({
        id: 'breakpoint-undo', side: 'left', order: 38,
        render: () => (breakpointDesk().undo ? { icon: 'undo', text: tr('codeStudio.undo', 'Undo'), title: breakpointDesk().undo.text, className: 'cs-status-undo', run: () => breakpointDesk().undo.run() } : null)
    });

    /* ---- Beside the line ---- */

    function breakpointMenu(path, line, id = '') {
        const item = id ? breakpointsOf(path).find(other => other.id === id) : null;
        const wait = debugWaitText();
        const cursor = { label: tr('codeStudio.debugToHere', 'Run to here'), icon: 'run-to-cursor', disabled: !!wait, reason: wait, run: () => runToLine(path, line) };
        if (!item) return [
            { label: tr('codeStudio.breakpoint', 'Breakpoint'), icon: 'breakpoint', shortcut: shortcutText('F9'), run: () => { setBreakpoint(path, line); } },
            { label: tr('codeStudio.breakpointWith', 'With a condition…'), icon: 'breakpoint-condition', shortcut: shortcutText('Shift+F9'), run: () => editBreakpoint(path, line, 'condition') },
            { label: tr('codeStudio.logpointNew', 'Log point…'), icon: 'logpoint', run: () => editBreakpoint(path, line, 'log') },
            { type: 'separator' }, cursor, ...debugJumpItems(path, line)
        ];
        const { look, reason } = breakpointStanding(path, item);
        return [
            ...(look === 'idle' && reason ? [{ header: runText(reason) }] : []),
            { label: tr('codeStudio.breakpointChange', 'Edit…'), icon: 'edit', shortcut: shortcutText('Shift+F9'), run: () => editBreakpoint(path, item.line, '') },
            breakpointSwitchItem(path, item),
            { label: tr('codeStudio.breakpointRemove', 'Remove'), icon: 'trash', shortcut: shortcutText('F9'), run: () => { removeBreakpoints([{ path, id }]); } },
            { type: 'separator' }, cursor, ...debugJumpItems(path, line)
        ];
    }

    function breakpointSwitchItem(path, { id, enabled }) {
        return { label: enabled ? tr('codeStudio.breakpointOff', 'Switch off') : tr('codeStudio.breakpointOn', 'Switch on'), icon: enabled ? 'breakpoint-off' : 'breakpoint', run: () => { changeBreakpoint(path, id, { enabled: !enabled }); } };
    }

    function breakpointLineItems(tab, line) {
        if (!tabTakesBreakpoints(tab)) return [];
        const [first] = breakpointMenu(tab.path, line);
        return [{ type: 'separator' }, first];
    }

    const breakpointSignParts = ({ elsewhere, kind, text, title }) => (elsewhere ? null : { tone: 'breakpoint', kind, text, title });
    const pressBreakpointSign = ({ tab, line, mark }) => { if (mark) removeBreakpoints([{ path: tab.path, id: mark.id }]); else toggleBreakpoint(tab.path, line); };
    const breakpointSignMenu = ({ tab, line, mark, event }) => openMenu(event, () => breakpointMenu(tab.path, line, mark ? mark.id : ''));

    registerGutterSign('breakpoint', {
        lane: 'signs', order: 10, sign: breakpointSignParts, press: pressBreakpointSign, menu: breakpointSignMenu,
        offer: tab => (tabTakesBreakpoints(tab) ? tr('codeStudio.breakpointSet', 'Set a breakpoint') : '')
    });
    registerGutterSign('breakpoint-moved', { lane: 'signs', order: 11, sign: breakpointSignParts, press: pressBreakpointSign, menu: breakpointSignMenu });

    // The sign of a breakpoint covers the dot of a problem in the same line: the number gets its colour instead.
    const breakpointProblems = new WeakMap(); // marks of the problems -> line -> the worst tone

    function breakpointProblemLines(editorState) {
        const problems = editorMarks(editorState, 'problem');
        const lines = ['breakpoint', 'breakpoint-moved'].flatMap(source => editorMarks(editorState, source)).filter(({ elsewhere }) => !elsewhere).map(({ line }) => line);
        if (!problems.length || !lines.length) return [];
        if (!breakpointProblems.has(problems)) {
            const tones = new Map();
            problems.forEach(({ line, tone }) => { if (tones.get(line) !== 'danger' && (tone === 'danger' || tones.get(line) !== 'warning')) tones.set(line, tone); });
            breakpointProblems.set(problems, tones);
        }
        const tones = breakpointProblems.get(problems);
        return [...new Set(lines)].filter(line => tones.has(line)).sort((a, b) => a - b).map(line => [line, tones.get(line)]);
    }

    registerEditorExtension('breakpoint-problems', {
        order: 90,
        create: (tab, cm) => {
            if (!tabTakesBreakpoints(tab)) return [];
            const beside = tone => new class extends cm.GutterMarker { elementClass = 'cs-line-' + tone; }();
            const looks = Object.fromEntries(['danger', 'warning', 'info'].map(tone => [tone, beside(tone)]));
            return cm.gutterLineClass.compute(['doc', editorMarkParts(cm).field], editorState => {
                const lines = breakpointProblemLines(editorState).filter(([, tone]) => looks[tone]);
                return lines.length ? cm.RangeSet.of(lines.map(([line, tone]) => looks[tone].range(editorState.doc.line(line).from))) : cm.RangeSet.empty;
            });
        }
    });

    /* ---- Running to a line ---- */

    function breakpointOnce(program) {
        const { once } = breakpointDesk();
        return once && once.program === program ? once : null;
    }

    function runToLine(path, line) {
        const program = debugProgram();
        const wait = debugWaitText();
        const sent = wait || !program ? 0 : debugLineAtStart(path, line, program);
        const refuse = reason => flashStatus(tr('codeStudio.debugToHereNot', 'It cannot run to this line: {{reason}}', { reason }), 6000);
        if (wait) return refuse(wait);
        if (!BREAKPOINT_FILES[program.adapter].test(path)) return refuse(runText(BREAKPOINTS.REASONS.language));
        if (!sent) return refuse(runText(BREAKPOINTS.REASONS.changed));
        const own = breakpointsOf(path).find(item => item.line === line);
        if (own && BREAKPOINTS.formOf(own) === 'plain' && breakpointStanding(path, own).look === 'on') return program.resume();
        breakpointDesk().once = { program, id: newDebugId(), path, line };
        program.sendBreakpoints();
    }

    // First the debugger has to say that it will stop there: otherwise the program would run on to its end.
    on('debug-state', ({ program, change }) => {
        const desk = breakpointDesk();
        const once = program && breakpointOnce(program);
        if (!once) return;
        if (change === 'stop' || change === 'end') {
            desk.once = null;
            if (change === 'stop') program.sendBreakpoints();
            return;
        }
        const mark = program.breakpoint(once.id);
        if (change !== 'breakpoints' || once.runs || !mark || mark.state === 'waiting') return;
        if (['active', 'not-loaded'].includes(mark.state)) {
            once.runs = true;
            program.resume();
            return;
        }
        desk.once = null;
        program.sendBreakpoints();
        const { reason } = BREAKPOINTS.standingOf({ ...once, enabled: true }, { programs: [{ fits: true, sent: once.line, mark, can: program.can }] });
        flashStatus(tr('codeStudio.debugToHereNot', 'It cannot run to this line: {{reason}}', { reason: runText(reason) }), 6000);
    });

    /* ---- Commands ---- */

    // The keys belong to the code, also in the text field that stands in for the editor.
    function breakpointKeyIsHere({ editor, typing }) {
        const inCode = editor || (state.editorType === 'textarea' && !!document.activeElement.closest('[data-editor] textarea'));
        return inCode && !typing && (isSourceTab(activeTab()) || !!(activeTab() || {}).takesBreakpoints);
    }

    // Why no breakpoint can be set in the file in front, or ''.
    function breakpointTrouble() {
        const tab = activeTab();
        const hasCode = !!tab && (isSourceTab(tab) || !!tab.takesBreakpoints) && !tab.problem;
        return !hasCode ? tr('codeStudio.noFileOpen', 'No file open') : tabTakesBreakpoints(tab) ? '' : tr('codeStudio.debugNoDebugger', 'There is no debugger for this file');
    }

    const breakpointIsPossible = () => !breakpointTrouble();
    const breakpointAtCursor = run => run(activeTab().path, codeStudioCursor().line);

    registerStudioCommands('debug', [
        ['breakpoint-toggle', () => tr('codeStudio.breakpointToggle', 'Set or remove a breakpoint'), {
            icon: 'breakpoint', shortcut: 'F9', needsFile: true, takesKey: place => breakpointKeyIsHere(place), why: () => breakpointTrouble(), when: () => breakpointIsPossible(),
            run: () => breakpointAtCursor((path, line) => {
                const did = toggleBreakpoint(path, line);
                if (did && !breakpointDesk().undo) sayInStudio(did === 'set' ? tr('codeStudio.breakpointSetAt', 'Breakpoint set in line {{line}}', { line }) : tr('codeStudio.breakpointRemovedAt', 'Breakpoint in line {{line}} removed', { line }));
            })
        }],
        ['breakpoint-edit', () => tr('codeStudio.breakpointEdit', 'Edit the breakpoint…'), {
            icon: 'breakpoint-condition', shortcut: 'Shift+F9', needsFile: true, takesKey: place => breakpointKeyIsHere(place), why: () => breakpointTrouble(), when: () => breakpointIsPossible(),
            words: ['conditional breakpoint', 'hit count', 'bedingter haltepunkt', 'bedingung', 'anzahl'], run: () => breakpointAtCursor((path, line) => editBreakpoint(path, line, ''))
        }],
        ['breakpoint-log', () => tr('codeStudio.logpointHere', 'Log point in this line…'), {
            icon: 'logpoint', needsFile: true, words: ['logpoint', 'tracepoint', 'print', 'logpunkt', 'ausgabe'], why: () => breakpointTrouble(), when: () => breakpointIsPossible(), run: () => breakpointAtCursor((path, line) => editBreakpoint(path, line, 'log'))
        }],
        ['debug-cursor', () => tr('codeStudio.debugToCursor', 'Run to the cursor'), {
            icon: 'run-to-cursor', shortcut: 'Ctrl+F10', needsFile: true, takesKey: () => debugHasKeys(), why: () => debugWaitText() || breakpointTrouble(), when: () => !debugWaitText() && breakpointIsPossible(),
            run: () => breakpointAtCursor((path, line) => { runToLine(path, line); })
        }]
    ]);
