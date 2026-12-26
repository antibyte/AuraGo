    // The debug console at the bottom: what the program writes, where it stops, what was evaluated. Package D5.
    // debug-console-model.js has the lines, debug-console-lines.js draws them, debug-console-input.js is the field below them.
    //   debugLog({ tone, text, action })     a line of Code Studio itself. tone: '' or 'warning', 'danger'; action: { label, run }.
    //                                        While nobody sees the console the status bar says it too
    //   shownDebugPage() -> page             { program, book, … } of the program with the controls, or what was written last
    //   drawDebugConsoleSoon()               once for each frame, and only while the console can be seen
    //   runDebuggedInTerminal(program)       ends it and starts the same thing where it gets an input
    //
    // A page has the runs of one program after the other, with a line between them; it can be read when they are over. A program
    // that starts beside another one gets a page of its own.
    // Whoever hears the output only sorts it into the book. That is all a program waits for, however much it writes.

    const DEBUG_BOOK = window.CodeStudioDebugConsoleModel;
    const DEBUG_ASKS_MS = 2500; // without another word, then a question seems to wait for its answer
    const DEBUG_REASON = 300;

    const debugPages = new WeakMap(); // program -> page

    /* ---- Pages ---- */

    function newDebugPage() { return { program: null, run: null, book: DEBUG_BOOK.newBook(), begun: false, halt: null, note: '', heardAt: 0, asks: 0, saidInput: false, lines: null }; }

    function debugPageOf(program) {
        if (!debugPages.has(program)) {
            const last = state.debugPage;
            const page = last && (!last.program || DEBUG_OVER.includes(last.program.state)) ? last : newDebugPage();
            Object.assign(page, { program, run: debugAsRun(program), begun: false, halt: null, note: '' });
            debugPages.set(program, page);
            state.debugPage = page;
            program.onOutput(bind(item => hearDebugOutput(page, item)));
        }
        return debugPages.get(program);
    }

    function shownDebugPage() {
        const program = shownDebugProgram();
        if (program) return debugPageOf(program);
        state.debugPage = state.debugPage || newDebugPage();
        return state.debugPage;
    }

    on('workspace', () => {
        // The store has a key to ask for, so only somebody who was debugging here waits for it.
        if (debugOpenPlaces().includes(state.workspaceId)) debugStoreIsRead().then(bind(sayWhatDebugLost));
        if (!state.debugPage) return;
        state.debugPage = null;
        drawDebugConsoleSoon();
    });

    /* ---- What a program writes ---- */

    function hearDebugOutput(page, item) {
        const { book, program } = page;
        page.heardAt = performance.now();
        if (['stdout', 'stderr'].includes(item.category)) notePortsIn(page.run, item.text);
        if (item.condition) {
            DEBUG_BOOK.addLine(book, 'own', { ...failedConditionLine(item.condition), tone: 'warning' });
        } else if (item.own || (item.code && item.category === 'important')) {
            // Why it has ended is said at its end.
            const words = debugNoticeText(item.code) || (Object.hasOwn(DEBUG_ENDS.TEXTS, item.code) ? '' : item.text.trim());
            if (words) DEBUG_BOOK.addLine(book, 'own', { text: words, tone: 'warning' });
        } else if (!DEBUG_BOOK.isFarewell(item) && !DAP_ADAPTERS.isChatter(program.adapter, { category: item.category, output: item.text })) DEBUG_BOOK.addOutput(book, item.ref > 0 ? { ...item, program } : item);
        listenForDebugQuestion(page);
        drawDebugConsoleSoon();
    }

    // The debugger says it in English, each time the program comes by, and not always for which breakpoint.
    function failedConditionLine({ ids, text }) {
        const why = DEBUG_VALUES.coverText(text);
        const { files } = debugStore();
        const path = Object.keys(files).find(name => files[name].some(({ id }) => ids.includes(id)));
        if (!path || ids.length > 1) return { text: tr('codeStudio.debugConditionFails', 'The condition of a breakpoint cannot be evaluated: {{reason}}', { reason: why }) };
        const { line, column } = breakpointsOf(path).find(({ id }) => ids.includes(id));
        const place = debugPlace({ path, line });
        return { place: { path, line, column, label: signName(place) }, text: tr('codeStudio.debugConditionFailsAt', 'The breakpoint in {{place}} does not stop, its condition cannot be evaluated: {{reason}}', { place, reason: why }) };
    }

    /* ---- Lines of the console itself ---- */

    function debugLog({ tone = '', text, action = null }) {
        DEBUG_BOOK.addLine(shownDebugPage().book, 'own', { text, tone, action: action && { label: action.label, run: bind(action.run) } });
        if (!viewIsVisible('debug-console')) flashStatus(text, 8000);
        drawDebugConsoleSoon();
    }

    on('debug-state', ({ program, change }) => {
        if (!program) return;
        const page = debugPageOf(program);
        noteForDebugConsole(page, program, change);
        drawDebugConsoleSoon();
    });

    function noteForDebugConsole(page, program, change) {
        const { book, halt } = page;
        switch (change) {
            case 'state':
                if (!['preparing', 'connecting'].includes(program.state)) page.begun = false;
                else if (!page.begun) beginDebugRun(page, program);
                break;
            case 'stop':
                forgetDebugObjects(page, false);
                // A step says nothing: one sees where it went.
                page.halt = ['step', 'goto'].includes(program.stopped.reason) && !program.stopped.hits.length ? null : { stops: program.stops, line: DEBUG_BOOK.addLine(book, 'own', debugHaltLine(program)) };
                if (page.halt && program.stopped.reason === 'exception') askWhyDebugHalts(page, program);
                break;
            case 'focus':
                // Now it is known where that is.
                if (halt && halt.stops === program.stops && program.stopped) DEBUG_BOOK.changeLine(book, halt.line, debugHaltLine(program, halt.why));
                break;
            case 'resume':
                forgetDebugObjects(page, false);
                if (!program.stepping) listenForDebugQuestion(page);
                break;
            case 'end':
                page.begun = false;
                forgetDebugObjects(page, true);
                if (DEBUG_BOOK.linesOf(book).slice(-30).some(line => line.kind === 'out' && DEBUG_BOOK.endsInput(DEBUG_BOOK.textOf(line)))) sayNoDebugInput(page, false);
                sayDebugRefusal(book, program.end);
                DEBUG_BOOK.addLine(book, 'own', { text: debugEndWords(program), tone: program.end.exitCode ? 'danger' : ['warning', 'danger'].includes(program.end.tone) ? program.end.tone : '' });
                break;
            default:
        }
        if (program.note === page.note) return;
        page.note = program.note;
        const words = { slow: tr('codeStudio.debugSlow', 'The debugger is taking unusually long to start.'), 'no-process': tr('codeStudio.debugNoProcess', 'Node has started, but no program has reported to the debugger yet.') }[page.note];
        if (words) DEBUG_BOOK.addLine(book, 'own', { text: words, tone: 'warning' });
    }

    function beginDebugRun(page, program) {
        Object.assign(page, { begun: true, halt: null, note: '', saidInput: false });
        if (page.book.lines.length) DEBUG_BOOK.addLine(page.book, 'start', { text: program.label, at: Date.now() });
    }

    function debugHaltLine(program, why = '') {
        const { reason, hits, frame, text, description } = program.stopped;
        const place = debugPlace(frame);
        const at = { place: frame && frame.path && frame.line ? { path: frame.path, line: frame.line, column: frame.column, label: signName(place) } : null };
        if (reason === 'exception') {
            const words = why || DEBUG_BOOK.errorWords({ text, description });
            const shown = DEBUG_VALUES.coverText(words.split('\n')[0]).slice(0, DEBUG_REASON);
            return { ...at, tone: 'danger', text: !shown ? debugPausedWords(place) : place ? tr('codeStudio.debugPausedWhy', 'Paused in {{place}}: {{reason}}', { place, reason: shown }) : shown };
        }
        if (reason === 'condition') {
            const why = DEBUG_VALUES.coverText(text);
            return { ...at, tone: 'warning', text: place ? tr('codeStudio.debugPausedCondition', 'Paused in {{place}}, because the condition cannot be evaluated: {{reason}}', { place, reason: why })
                : tr('codeStudio.debugConditionFails', 'The condition of a breakpoint cannot be evaluated: {{reason}}', { reason: why }) };
        }
        const { files, functions } = debugStore();
        const point = [...Object.values(files).flat(), ...functions].find(({ id }) => hits.includes(id));
        const { condition = '', hit = '' } = point || {};
        if (place && condition) return { ...at, text: tr('codeStudio.debugPausedIf', 'Paused in {{place}}, condition {{condition}}', { place, condition: DEBUG_VALUES.coverText(condition) }) };
        return { ...at, text: place && hit ? tr('codeStudio.debugPausedHits', 'Paused in {{place}}, hits {{hits}}', { place, hits: hit }) : debugPausedWords(place) };
    }

    const debugPausedWords = place => (place ? tr('codeStudio.debugPausedAt', 'Paused in {{place}}', { place }) : tr('codeStudio.debugPaused', 'Paused'));

    async function askWhyDebugHalts(page, program) {
        const { halt } = page;
        if (program.stopped.text) return;
        const instance = state;
        const why = await debugErrorText(program);
        if (!why || !isLiveInstance(instance) || !program.stopped || halt.stops !== program.stops) return;
        halt.why = why;
        runWithInstance(instance, () => {
            DEBUG_BOOK.changeLine(page.book, halt.line, debugHaltLine(program, halt.why));
            drawDebugConsoleSoon();
        });
    }

    // What the debugger has said about a start it refuses stands in its answer. The output has only what it has printed besides.
    function sayDebugRefusal(book, { kind, code, detail }) {
        if (kind !== 'failed' || !['debugger_launch_failed', 'debugger_launch_invalid', 'program_missing'].includes(code) || !detail.trim()) return;
        if (!DEBUG_BOOK.linesOf(book).slice(-30).some(line => DEBUG_BOOK.textOf(line).includes(detail.trim()))) DEBUG_BOOK.addLine(book, 'own', { text: DEBUG_VALUES.coverText(detail.trim()) });
    }

    function debugEndWords(program) {
        const { end, startedAt, endedAt } = program;
        if (end.kind !== 'exit' || !Number.isInteger(end.exitCode)) return debugOverText(program, null);
        const time = startedAt && endedAt ? runText(RUNS.duration(endedAt - startedAt, { coarse: true })) : '';
        return time ? tr('codeStudio.debugExitAfter', 'Ended with code {{code}}, after {{time}}', { code: end.exitCode, time }) : tr('codeStudio.debugExit', 'Ended with code {{code}}', { code: end.exitCode });
    }

    // Objects can be opened while their stop lasts; js-debug keeps what console.log has shown until the program ends.
    function forgetDebugObjects({ book }, all) {
        DEBUG_BOOK.linesOf(book).forEach(line => { if (line.item && !line.gone && (all || line.item.at.level)) DEBUG_BOOK.changeLine(book, line, { gone: true }); });
    }

    /* ---- A program that wants an input. In the debugger it gets none ---- */

    function listenForDebugQuestion(page) {
        if (page.asks || page.saidInput || !['go', 'node'].includes(page.program.adapter)) return;
        const wait = ms => { page.asks = setTimeout(bind(look), ms); };
        const look = () => {
            page.asks = 0;
            if (page.program.state !== 'running') return;
            const left = page.heardAt + DEBUG_ASKS_MS - performance.now();
            if (left > 0) wait(left);
            else if (DEBUG_BOOK.asksForInput(page.book)) sayNoDebugInput(page, true);
        };
        wait(DEBUG_ASKS_MS);
    }

    function sayNoDebugInput(page, waits) {
        const { program } = page;
        if (page.saidInput) return;
        page.saidInput = true;
        DEBUG_BOOK.addLine(page.book, 'own', {
            text: waits ? tr('codeStudio.debugWaitsForInput', 'That looks like a question. The program gets no answer here: while it is debugged it has no input.')
                : tr('codeStudio.debugNoInput', 'While it is debugged the program has no input, so reading one fails at once.'),
            tone: 'warning', action: debugRunsInTerminal(program) ? { label: tr('codeStudio.debugInTerminal', 'Start in the terminal'), run: bind(() => runDebuggedInTerminal(program)) } : null
        });
        drawDebugConsoleSoon();
    }

    const debugRunsInTerminal = program => !!program && canWrite() && !!(debugEntryOf(program) || debugFileOf(program));

    // It is started there to be answered, so the keyboard goes along.
    function runDebuggedInTerminal(program) {
        const instance = state;
        const start = async wanted => {
            const run = await runWithInstance(instance, () => runEntry(wanted));
            if (run && isLiveInstance(instance)) runWithInstance(instance, () => showRun(run.id, { focus: true }));
        };
        if (!DEBUG_OVER.includes(program.state)) program.stop();
        const entry = debugEntryOf(program);
        if (entry) start(entry);
        else openFilePreview(normalizeCodeStudioPath(debugFileOf(program)), () => start(CURRENT_FILE_ENTRY));
    }

    /* ---- This tab was debugging when its page was left ---- */

    function sayWhatDebugLost() {
        const { workspaceId } = state;
        // In another window of this page it may still be going on.
        const goesOn = Array.from(instances.values()).some(other => other.workspaceId === workspaceId && runWithInstance(other, activeDebugPrograms).length > 0);
        if (!debugStore().open || goesOn) return;
        rememberDebugOpen(false);
        const actions = commandAvailable('debug-last') ? [{ label: commandLabel('debug-last'), run: () => runCommand('debug-last') }] : [];
        showNotice({ text: tr('codeStudio.debugLostWithPage', 'The program you were debugging ended when the page was left.'), actions });
    }

    /* ---- The view ---- */

    registerView({
        id: 'debug-console', dock: 'bottom', order: 5, icon: 'debug-console',
        title: () => tr('codeStudio.debugConsole', 'Debug console'),
        // In other layouts its tab would only be in the way until there is something in it.
        when: () => currentLayout() === 'debug' || debugPrograms().length > 0,
        mount(host) {
            const label = tr('codeStudio.debugConsole', 'Debug console');
            host.classList.add('cs-debug-console');
            host.innerHTML = `<div class="cs-debug-console-find" hidden></div>
                <div class="cs-debug-console-scroll cs-scroll" role="log" aria-live="off" tabindex="0" aria-label="${esc(label)}"><p class="cs-debug-console-gone" hidden></p></div>
                <div class="cs-empty cs-debug-console-none" hidden>${emptyPageParts('debug-console', '', tr('codeStudio.debugConsoleEmpty', 'What the program prints appears here. While it is paused you can evaluate expressions.'))}</div>`;
            const [find, scroller, none] = host.children;
            const view = state.debugConsole = { host, find, scroller, gone: scroller.firstElementChild, none, page: null, follow: true, opened: null, turn: 0, drawnAt: 0, filter: '', frame: 0, program: '', input: null, near: null, top: 0 };
            view.input = mountDebugInput(host);
            watchDebugScroller(view);
            mountDebugFilter(view);
            scroller.addEventListener('click', bind(openDebugLink));
            scroller.addEventListener('keydown', bind(event => keyInDebugConsole(event, view)));
            host.addEventListener('contextmenu', bind(event => {
                if (event.target.closest('input, textarea, .cs-debug-tree')) return;
                event.preventDefault();
                openMenu(event, debugConsoleMenu(), { label });
            }));
            // Below the last line is the field, as in a terminal.
            host.addEventListener('click', bind(event => { if (event.target === host) view.input.focus(); }));
            return {
                update: () => drawDebugConsole(),
                focus: () => { if (!view.input.focus()) scroller.focus({ preventScroll: true }); },
                actions: () => debugConsoleActions(view)
            };
        }
    });

    function debugConsoleHasFocus() {
        const { debugConsole: view } = state || {};
        return !!view && view.host.contains(document.activeElement);
    }

    function keyInDebugConsole(event, view) {
        if (event.isComposing || event.target !== view.scroller) return;
        if (event.key === 'Escape') {
            event.preventDefault();
            event.stopPropagation();
            focusEditor();
        } else if (event.key.length === 1 && event.key !== ' ' && !event.ctrlKey && !event.metaKey && !event.altKey) view.input.focus(); // The sign goes there.
    }

    function debugConsoleActions(view) {
        const empty = !shownDebugPage().book.lines.length;
        const programs = debugPrograms();
        return [
            programs.length > 1 && { id: 'program', icon: 'debug', text: debugProgramName(shownDebugProgram(), programs), menu: true, title: tr('codeStudio.debugPrograms', 'Programs'), run: button => openMenu(button, debugProgramItems, { label: tr('codeStudio.debugPrograms', 'Programs') }) },
            !view.follow && { id: 'end', icon: 'follow-output', title: tr('codeStudio.debugToEnd', 'To the end'), run: () => followDebugConsole(view) },
            { id: 'filter', icon: 'filter', title: commandTitle('debug-console-filter'), active: !view.find.hidden, disabled: empty && view.find.hidden, run: () => filterDebugConsole(view, view.find.hidden) },
            { id: 'wrap', icon: 'wrap', title: tr('codeStudio.debugWrap', 'Wrap lines'), active: debugWraps(), run: wrapDebugConsole },
            { id: 'clear', icon: 'trash', title: tr('codeStudio.clearPanel', 'Clear'), disabled: empty, run: clearDebugConsole }
        ].filter(Boolean);
    }

    const debugProgramItems = () => debugPrograms().map((program, _, programs) => ({
        label: debugMark(debugProgramName(program, programs)), detail: debugStateText(program), type: 'radio', checked: program === shownDebugProgram(), run: () => chooseDebugProgram(program.id)
    }));

    // The name says when it is on, because nothing remembered means the usual: lines are wrapped.
    const debugWraps = () => !sectionIsOpen('debug-console-long');

    function wrapDebugConsole() {
        setSectionOpen('debug-console-long', debugWraps());
        drawDebugConsole();
        refreshHeads();
    }

    function clearDebugConsole() {
        DEBUG_BOOK.clear(shownDebugPage().book);
        drawDebugConsole();
        refreshHeads();
    }

    function debugConsoleMenu() {
        const selected = String(document.getSelection());
        const page = shownDebugPage();
        const { program, book } = page;
        const empty = !book.lines.length;
        return [
            { label: tr('desktop.copy', 'Copy'), icon: 'copy', disabled: !selected, run: () => copyTextToClipboard(selected) },
            { label: tr('codeStudio.copyAll', 'Copy everything'), icon: 'copy', disabled: empty, run: () => copyTextToClipboard(DEBUG_BOOK.textOfAll(book)) },
            { label: tr('codeStudio.debugEvaluate', 'Evaluate in the console'), icon: 'debug-console', hidden: !selected.trim() || !program || !program.can.evaluate, run: () => evaluateInConsole(selected) },
            { type: 'separator' },
            { label: tr('codeStudio.debugWrap', 'Wrap lines'), icon: 'wrap', checked: debugWraps(), run: wrapDebugConsole },
            { label: tr('codeStudio.clearPanel', 'Clear'), icon: 'trash', disabled: empty, run: clearDebugConsole },
            { type: 'separator', hidden: !debugRunsInTerminal(program) },
            {
                label: tr('codeStudio.debugInTerminal', 'Start in the terminal'), detail: tr('codeStudio.debugGetsNoInput', 'While it is debugged the program gets no input.'), icon: 'terminal',
                hidden: !debugRunsInTerminal(program), run: () => runDebuggedInTerminal(program)
            }
        ];
    }

    registerStudioCommands('debug', [
        ['debug-console-show', () => tr('codeStudio.debugConsole', 'Debug console'), {
            icon: 'debug-console', checked: () => viewIsVisible('debug-console'), when: () => viewAvailable('debug-console'), run: () => showView('debug-console', { focus: true })
        }],
        ['debug-console-filter', () => tr('codeStudio.debugFilterConsole', 'Filter the debug console'), {
            icon: 'filter', shortcut: 'Ctrl+F', takesKey: () => debugConsoleHasFocus(), when: () => viewIsVisible('debug-console') && !!state.debugConsole, run: () => filterDebugConsole(state.debugConsole, true)
        }]
    ]);
