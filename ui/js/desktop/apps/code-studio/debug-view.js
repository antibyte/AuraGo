    // The Debug view on the left: variables, watch expressions, callers and breakpoints. Package D3. Its parts: debug-variables.js,
    // debug-watch.js, debug-stack.js, breakpoints-list.js, and debug-card.js for the time without values.
    //   showDebug(section)     brings it to the front: '' or 'variables', 'watch', 'stack', 'breakpoints'
    //
    // After a stop it asks in this order: callers, scopes, variables of the open scopes, watch expressions and open rows, threads.
    // Only for what is on the screen; the client drops the rest when the program goes on. Until the answers are here the values
    // of the last stop stay in their places, and after DEBUG_LATE_MS they are dimmed.
    //
    // The arrangement of the window: a start turns to "Debug" and remembers where it came from. When the last program has ended
    // it goes back, unless something is left to be read here. Whoever changes the arrangement in between has decided.

    const DEBUG_LATE_MS = 200;
    const DEBUG_QUICK_MS = 400;   // between two stops while a key is held
    const DEBUG_THREADS_MS = 120; // then the threads wait for a moment without a step
    const DEBUG_SAY_MS = 1000;
    const DEBUG_OVER_MS = 12000;
    const DEBUG_KEPT_OUTPUT = 32768;
    const DEBUG_SECTIONS = ['variables', 'watch', 'stack', 'breakpoints'];

    const debugSheets = new WeakMap(); // program, or the window without one -> what the view knows of it

    registerView({
        id: 'debug', dock: 'left', order: 40, icon: 'debug',
        title: () => tr('codeStudio.debugShow', 'Debug'),
        mount: mountDebugView
    });

    function debugSectionLabel(name) {
        switch (name) {
            case 'variables': return tr('codeStudio.debugVariables', 'Variables');
            case 'watch': return tr('codeStudio.debugWatches', 'Watch');
            case 'stack': return tr('codeStudio.debugStack', 'Call stack');
            default: return tr('codeStudio.menuBreakpoints', 'Breakpoints');
        }
    }

    /* ---- What is known of a program ---- */

    function debugSheet(program) {
        const owner = program || state;
        if (!debugSheets.has(owner)) debugSheets.set(owner, newDebugSheet(program));
        return debugSheets.get(owner);
    }

    function newDebugSheet(program) {
        return {
            program, values: DEBUG_VALUES.newTree(), watch: DEBUG_VALUES.newTree(), refusals: new Map(), asked: new Set(),
            stacks: new Map(), processes: [], stopped: null, focus: null, open: new Set(), shut: new Set(), filter: '',
            // round: the place its values are of. done: the sections that have asked for it. ready: there is something to show
            round: '', done: new Set(), changes: 0, place: '', kept: 0, ready: false, late: false, lateTimer: 0, threadsTimer: 0, stoppedAt: 0, quick: false, resumedAt: 0, saidAt: 0, keptPlace: '', keptOpen: 0,
            crash: null, printed: '', output: ''
        };
    }

    // Another run or none at all: the values go, and what was open is remembered.
    function clearDebugSheet(sheet, keep) {
        const { program, values, watch, open, shut } = sheet;
        clearTimeout(sheet.lateTimer);
        clearTimeout(sheet.threadsTimer);
        const next = newDebugSheet(program);
        next.values.wish = values.wish;
        next.watch.wish = watch.wish;
        Object.assign(sheet, next, { open, shut }, keep);
        const { debugView: view } = state;
        if (view && view.sheet === sheet) view.sheet = null;
    }

    /* ---- The view ---- */

    function mountDebugView(host) {
        host.classList.add('cs-debug');
        host.innerHTML = `<div class="cs-debug-top"></div>${DEBUG_SECTIONS.map(name => `<section class="cs-section cs-debug-section" data-debug-section="${name}">
                <div class="cs-debug-section-head"><button type="button" class="cs-section-head">${csIcon('chevron-down', 12)}<span>${esc(debugSectionLabel(name))}</span></button></div>
                <div class="cs-section-body cs-scroll"></div>
            </section>`).join('')}`;
        const sections = Object.fromEntries(DEBUG_SECTIONS.map(name => {
            const section = host.querySelector(`[data-debug-section="${name}"]`);
            return [name, { section, head: section.querySelector('.cs-section-head'), body: section.querySelector('.cs-section-body') }];
        }));
        const view = { host, sections, sheet: null, timer: 0, card: mountDebugCard(host.firstElementChild) };
        state.debugView = view;
        DEBUG_SECTIONS.forEach(name => sections[name].head.addEventListener('click', bind(() => {
            setSectionOpen('debug-' + name, !sectionIsOpen('debug-' + name));
            drawDebugView(view);
        })));
        mountDebugValues(view);
        view.watch = mountDebugWatch(sections.watch.body);
        view.stack = mountDebugStack(sections.stack.body);
        view.breakpoints = mountBreakpointList(sections.breakpoints.body);
        drawDebugView(view);
        return {
            update: () => { drawDebugView(view); view.breakpoints.update(); },
            focus: () => focusDebugView(view),
            actions: debugViewActions,
            dispose() {
                clearInterval(view.timer);
                [view.tree, view.watch, view.stack, view.breakpoints].forEach(part => { if (part.dispose) part.dispose(); });
                if (state && state.debugView === view) state.debugView = null;
            }
        };
    }

    function mountDebugValues(view) {
        const { section, body } = view.sections.variables;
        body.innerHTML = '<div></div>';
        view.tree = createDebugTree(body.firstElementChild, {
            program: () => (view.sheet ? view.sheet.program : null), scroller: body, edit: true, label: debugSectionLabel('variables'), changed: rows => holdDebugHeight(view, rows)
        });
        // Beside the name of the section, so that nothing moves when the program runs.
        section.querySelector('.cs-debug-section-head').insertAdjacentHTML('beforeend', '<span class="cs-debug-run" hidden></span>');
        view.run = section.querySelector('.cs-debug-run');
        view.pause = studioButton('cs-iconbtn is-small', () => runCommand('debug-continue'));
        view.pause.innerHTML = csIcon('pause', 14);
        view.pause.setAttribute('aria-label', tr('codeStudio.debugPause', 'Pause'));
        view.run.after(view.pause);
    }

    // In a loop variables come and go with every step. As long as it is the same function the callers below them stay where they
    // are; the room is given back when a row is closed.
    function holdDebugHeight(view, rows) {
        const { sheet, tree } = view;
        if (!sheet) return; // An answer came in the moment between the end of a program and the next drawing.
        const open = rows.filter(row => row.open).length;
        const same = sheet.keptPlace === sheet.place && sheet.keptOpen <= open;
        Object.assign(sheet, { kept: same ? Math.max(sheet.kept, rows.length) : rows.length, keptPlace: sheet.place, keptOpen: open });
        const rest = sheet.kept > rows.length && sheet.kept <= 60 ? sheet.kept : 0;
        view.sections.variables.section.classList.toggle('is-short', sheet.kept < 6);
        tree.host.style.minHeight = rest ? `calc(${rest} * var(--cs-debug-row))` : '';
        const node = tree.model.roots.map(path => tree.model.nodes.get(path)).find(root => root.fresh && (root.done || root.closed));
        if (node) settleDebugSheet(view, sheet);
    }

    function debugViewActions() {
        const add = tr('codeStudio.debugAdd', 'Add');
        const more = tr('codeStudio.moreActions', 'More');
        return [
            { id: 'add', icon: 'plus', title: add, run: button => openMenu(button, () => commandMenu(['debug-watch-add', '?breakpoint-function', 'breakpoint-toggle']), { label: add }) },
            { id: 'more', icon: 'more', title: more, run: button => openMenu(button, () => commandMenu(['debug-libraries', 'debug-values', '-', 'debug-exceptions', 'debug-mute', 'debug-clear']), { label: more }) }
        ];
    }

    function focusDebugView(view) {
        if (view.card.focus()) return true;
        const { variables, watch } = view.sections;
        if (!variables.section.hidden && sectionIsOpen('debug-variables') && view.tree.list.focus(view.tree.list.active)) return true;
        (variables.section.hidden ? watch : variables).head.focus();
        return true;
    }

    function showDebug(section = '') {
        if (!showView('debug', { focus: !section })) return false;
        const { debugView: view } = state;
        if (!section || !view) return true;
        setSectionOpen('debug-' + section, true);
        drawDebugView(view);
        const part = { variables: { focus: () => view.tree.list.focus(view.tree.list.active) }, watch: view.watch, stack: view.stack, breakpoints: view.breakpoints }[section];
        if (view.sections[section].section.hidden || part.focus() === false) view.sections[section].head.focus();
        return true;
    }

    function debugViewIsShown() {
        const mounted = state.views.get('debug');
        return !!state.debugView && !!mounted && mounted.shown;
    }

    // Everything that depends on the state of the program. The rows are drawn when their answers come.
    function drawDebugView(view) {
        const program = shownDebugProgram();
        const sheet = debugSheet(program);
        const other = view.sheet !== sheet;
        if (other) {
            view.sheet = sheet;
            view.tree.editing = null;
            view.tree.model = sheet.values;
            view.stack.show(sheet);
        }
        view.watch.show(sheet);
        // What a lost program has shown last can still be read and copied.
        const live = !!program && program.stops > 0 && sheet.ready && !['ended', 'failed'].includes(program.state);
        view.card.draw(program, sheet);
        DEBUG_SECTIONS.forEach(name => {
            const { section, head } = view.sections[name];
            const open = sectionIsOpen('debug-' + name);
            section.hidden = !live && (name === 'variables' || name === 'stack');
            section.classList.toggle('is-open', open);
            setAttribute(head, 'aria-expanded', String(open));
        });
        const running = live && program.state === 'running' && sheet.late;
        view.host.classList.toggle('is-late', live && (sheet.late || program.state === 'lost'));
        view.run.hidden = view.pause.hidden = !running;
        view.pause.disabled = !program || !program.can.pause || program.pausing;
        setAttribute(view.pause, 'title', commandTitle('debug-continue'));
        if (other) {
            view.tree.draw();
            view.stack.draw();
        }
        if (other || !live) view.watch.draw();
        tickDebugView(view);
        // One second is enough for a clock, and without one nothing runs.
        const ticks = debugViewIsShown() && (running || !!(view.card.card && view.card.card.since));
        if (ticks && !view.timer) view.timer = setInterval(bind(() => (debugViewIsShown() ? tickDebugView(view) : drawDebugView(view))), 1000);
        else if (!ticks && view.timer) {
            clearInterval(view.timer);
            view.timer = 0;
        }
        loadDebugSheet(view);
    }

    function tickDebugView(view) {
        const { sheet } = view;
        view.card.tick();
        if (view.run.hidden) return;
        const time = clockText(Date.now() - sheet.resumedAt);
        setText(view.run, sheet.program.pausing ? tr('codeStudio.debugWaitsForLine', 'Waiting for the next line') : tr('codeStudio.debugRunningSince', 'Running {{time}}', { time }));
    }

    /* ---- What is asked after a stop ---- */

    function loadDebugSheet(view) {
        const { sheet } = view;
        const { program } = sheet || {}; // While breakpoints are written back it may be drawn before it has one.
        if (!debugViewIsShown() || !program || program.state !== 'paused' || !program.focus.frame) return;
        const { session, thread, frame } = program.focus;
        const round = [program.stops, session, thread, frame.index, sheet.changes].join(' ');
        if (sheet.round === round) {
            if (sheet.known === round) loadDebugSections(view);
            return;
        }
        Object.assign(sheet, { round, done: new Set() });
        // The program itself has asked for these, so this costs nothing.
        program.stack(thread, { start: 0, count: DEBUG_STACK.PAGE, session }).then(bind(answer => {
            if (sheet.round !== round || answer.why === 'old') return;
            const key = DEBUG_STACK.stackKey(session, thread);
            const { frames, total } = answer.ok ? answer.value : { frames: [frame], total: 0 };
            const known = sheet.stacks.get(key);
            // More of them may have been loaded for the same stop.
            if (!known || known.stops !== program.stops) sheet.stacks.set(key, { frames, total, note: answer.ok ? '' : answer.why === 'silent' ? 'silent' : answer.text || 'refused', round, stops: program.stops });
            else known.round = round;
            Object.assign(sheet, { known: round, place: `${session} ${(total || frames.length) - frame.index} ${frame.name}` });
            if (view.sheet === sheet) loadDebugSections(view);
        }));
    }

    function loadDebugSections(view) {
        const { sheet } = view;
        const { program, done, round } = sheet;
        const due = name => {
            if (done.has(name) || !sectionIsOpen('debug-' + (name === 'threads' ? 'stack' : name))) return false;
            done.add(name);
            return true;
        };
        if (due('stack')) {
            view.stack.draw();
            view.stack.load();
        }
        const rest = () => {
            if (due('watch')) {
                DEBUG_VALUES.beginStop(sheet.watch, sheet.place, program.stops);
                sheet.asked.clear();
                view.watch.load();
            }
            if (due('threads')) {
                clearTimeout(sheet.threadsTimer);
                sheet.threadsTimer = setTimeout(bind(() => { if (sheet.round === round && view.sheet === sheet) view.stack.loadThreads(); }), sheet.quick ? DEBUG_THREADS_MS : 0);
            }
        };
        if (!due('variables')) {
            if (!sectionIsOpen('debug-variables')) settleDebugSheet(view, sheet);
            rest();
            return;
        }
        program.scopes().then(bind(answer => {
            if (sheet.round !== round || answer.why === 'old') return;
            if (view.sheet === sheet) closeForeignField(view.tree, sheet.place);
            DEBUG_VALUES.beginStop(sheet.values, sheet.place, program.stops);
            DEBUG_VALUES.useRoots(sheet.values, answer.ok ? debugScopes(answer.value) : [{ name: 'Locals', scope: true, note: answer }]);
            if (view.sheet !== sheet) return;
            view.tree.load();
            if (!answer.ok || !answer.value.length) {
                view.tree.draw();
                settleDebugSheet(view, sheet);
            }
            rest();
        }));
    }

    // What the card says when the program ends there. text is '' as long as nobody has said what it was.
    function crashOf(program) {
        const crash = { text: '', frame: program.focus.frame };
        debugErrorText(program).then(words => { crash.text = DEBUG_VALUES.coverText(words.split('\n')[0]).slice(0, 200); });
        return crash;
    }

    // The same for an error it has not stopped at, from what it has printed about it.
    function printedCrash(output) { return DEBUG_VALUES.coverText(RUN_CRASH.crashesIn(output).last).slice(0, 200); }

    // Registers are for people who read machine code. What costs much, and the globals of Python, wait until somebody opens them.
    // The values of a JavaScript module are what its own code works with. Inside a function they would be in the way.
    function debugScopes(scopes) {
        const inFunction = scopes.some(({ name }) => /^Locals?\b/.test(name));
        const waits = ({ name, expensive }) => (name === 'Module' ? inFunction : expensive || /^globals?$/i.test(name));
        return scopes.filter(({ name, kind }) => kind !== 'registers' && name !== 'Registers').map(item => ({ name: item.name, scope: true, item, closed: waits(item) }));
    }

    // The values of now are on the screen, or as much of them as there is.
    function settleDebugSheet(view, sheet) {
        clearTimeout(sheet.lateTimer);
        sheet.lateTimer = 0;
        sheet.settled = sheet.program.stops;
        if (!sheet.late && sheet.ready) return;
        Object.assign(sheet, { late: false, ready: true });
        if (view.sheet === sheet) drawDebugView(view);
    }

    function lateDebugSheet(sheet) {
        clearTimeout(sheet.lateTimer);
        sheet.lateTimer = setTimeout(bind(() => {
            const { stopped, stepping, stops } = sheet.program;
            // The debugger has refused the step: the program stands where it stood, and these are still its values.
            if (stopped && !stepping && sheet.settled === stops) return;
            Object.assign(sheet, { late: true, ready: true });
            // The status bar still names the last place, as it does during a step that nobody can see.
            if (sheet.program.stepping) {
                state.debugStatusItem = null;
                renderStatus();
            }
            if (debugViewIsShown()) drawDebugView(state.debugView);
        }), DEBUG_LATE_MS);
    }

    /* ---- What happens to a program ---- */

    on('debug-state', ({ program, change }) => {
        if (program) {
            turnToDebug(program);
            noteDebugChange(program, debugSheet(program), change);
        }
        // Only now: a start may just have brought the view here, and an end may have taken it away.
        if (!debugViewIsShown()) return;
        const { debugView: view } = state;
        if (!program) {
            drawDebugView(view);
            view.watch.draw();
            view.watch.load();
            view.breakpoints.update();
            return;
        }
        const sheet = debugSheet(program);
        if (change === 'breakpoints') view.breakpoints.update();
        else if (change === 'threads') {
            if (sheet.ready && view.sheet === sheet && program.state === 'paused' && sheet.done.has('threads')) view.stack.draw();
        } else if (!(change === 'resume' && program.stepping)) drawDebugView(view);
    });

    function noteDebugChange(program, sheet, change) {
        const { stopped } = program;
        switch (change) {
            case 'values': sheet.changes++; break;
            case 'resume':
                sheet.resumedAt = Date.now();
                if (sheet.ready) lateDebugSheet(sheet);
                break;
            case 'stop':
                sheet.quick = performance.now() - sheet.stoppedAt < DEBUG_QUICK_MS;
                sheet.stoppedAt = performance.now();
                // It is here, and has as long again to say what it knows.
                if (!sheet.late) lateDebugSheet(sheet);
                break;
            case 'focus':
                if (!stopped || !stopped.frame || sheet.saidAt === program.stops) break;
                sheet.saidAt = program.stops;
                sheet.crash = stopped.reason === 'exception' ? crashOf(program) : null;
                sayDebug(debugStopWords(program));
                break;
            case 'state':
                // From the beginning: the same program with another run.
                if (program.state === 'preparing') {
                    clearDebugSheet(sheet);
                    state.debugOver = null;
                }
                if (!sheet.hears) sheet.hears = program.onOutput(bind(item => { if (item.category !== 'telemetry') sheet.output = (sheet.output + item.text).slice(-DEBUG_KEPT_OUTPUT); }));
                break;
            case 'end':
                sheet.printed = printedCrash(sheet.output);
                sayDebug(`${program.label}: ${debugOverText(program, sheet)}`);
                // What a lost program has shown last can still be read.
                if (program.state !== 'lost') clearDebugSheet(sheet, { crash: sheet.crash, printed: sheet.printed, output: sheet.output });
                returnFromDebug(program, sheet);
                break;
            default:
        }
    }

    function debugStopWords(program) {
        const { path, line, source } = program.focus.frame;
        const file = path ? baseName(path) : source && source.name || '';
        return file && line ? tr('codeStudio.debugSayStop', 'Paused in {{file}}, line {{line}}', { file, line }) : tr('codeStudio.debugPaused', 'Paused');
    }

    // For whoever cannot see it. With a held key only the last place is worth a word.
    function sayDebug(text) {
        const instance = state;
        const root = studioRoot();
        if (!root) return;
        const voice = instance.debugVoice || (instance.debugVoice = { element: null, at: 0, timer: 0 });
        if (!voice.element || !root.contains(voice.element)) {
            voice.element = document.createElement('div');
            voice.element.className = 'cs-sr';
            voice.element.setAttribute('role', 'status');
            root.append(voice.element);
        }
        clearTimeout(voice.timer);
        voice.timer = setTimeout(bind(() => {
            voice.at = Date.now();
            voice.element.textContent = debugMark(text);
        }), Math.max(50, voice.at + DEBUG_SAY_MS - Date.now()));
    }

    /* ---- The arrangement of the window ---- */

    // For the first word of a program, not for one that starts again.
    function turnToDebug(program) {
        state.debugKnown = state.debugKnown || new WeakSet();
        if (state.debugKnown.has(program)) return;
        state.debugKnown.add(program);
        // Whoever sees nothing but the code has asked for that.
        if (state.zenMode) return;
        if (currentLayout() === 'debug') {
            // Still there from the program before, with the tests in front from which this one was started.
            const front = activeView('left');
            if (front && front !== 'debug' && viewIsVisible(front)) showView('debug');
            return;
        }
        const from = currentLayout();
        state.debugReturn = null;
        applyLayout('debug');
        if (currentLayout() === 'debug') state.debugReturn = { from };
    }

    on('layout', ({ layout }) => { if (layout !== 'debug') state.debugReturn = null; });

    function returnFromDebug(program, sheet) {
        const { debugReturn: back } = state;
        const { end, stops } = program;
        const readsHere = ['debug', 'debug-console'].some(id => { const host = viewHost(id); return !!host && viewIsVisible(id) && host.contains(document.activeElement); });
        const isDone = end.kind === 'stopped' || (endedWell(program) && stops > 0 && !readsHere);
        const goes = !!back && isDone && !activeDebugPrograms().length && !state.zenMode && currentLayout() === 'debug';
        if (goes) {
            state.debugReturn = null;
            applyLayout(back.from);
        }
        if (goes || !viewIsVisible('debug')) sayDebugOver(program, sheet);
    }

    // Where the view has gone from the screen the status bar says for a while how it went.
    function sayDebugOver(program, sheet) {
        const { end } = program;
        const words = endedWell(program) && end.exitCode === 0 ? tr('codeStudio.debugOverCode', '{{name}} ended, code {{code}}', { name: program.label, code: 0 })
            : endedWell(program) || (end.kind === 'stopped' && !debugEndText(end)) ? tr('codeStudio.debugOver', '{{name}} ended', { name: program.label }) : `${program.label}: ${debugOverText(program, sheet)}`;
        const over = { text: debugMark(words), short: shownName(program.label, 24), tone: ['danger', 'warning'].includes(end.tone) ? end.tone : '' };
        state.debugOver = over;
        renderStatus();
        setTimeout(bind(() => {
            if (state.debugOver !== over) return;
            state.debugOver = null;
            renderStatus();
        }), DEBUG_OVER_MS);
    }

    registerStatusItem({
        id: 'debug-over', side: 'left', order: 36.1,
        render: () => (state.debugOver ? { icon: 'debug', text: state.debugOver.text, short: state.debugOver.short, tone: state.debugOver.tone, title: tr('codeStudio.debugShow', 'Debug'), run: () => showDebug() } : null)
    });
    registerStatusItem({
        id: 'debug-output', side: 'left', order: 36.2,
        render: () => (state.debugOver ? { text: tr('codeStudio.panelOutput', 'Output'), title: tr('codeStudio.debugConsole', 'Debug console'), run: () => runCommand('debug-console-show') } : null)
    });

    /* ---- What the card offers depends on the file and the place in it ---- */

    ['file-open', 'editor-focus', 'projects', 'tools', 'selection', 'command'].forEach(name => on(name, () => {
        const { debugView: view } = state;
        if (!debugViewIsShown() || !view.card.card || view.cardTimer) return;
        view.cardTimer = setTimeout(bind(() => {
            view.cardTimer = 0;
            if (debugViewIsShown() && view.sheet) view.card.draw(view.sheet.program, view.sheet); // Without one it is about to be drawn anew.
        }), 150);
    }));

    /* ---- Commands ---- */

    function debugLibrariesReason() {
        const program = debugProgram();
        const adapter = program && debugIsOn() ? program.adapter : debugTarget().adapter;
        return adapter === 'go' ? tr('codeStudio.debugLibrariesGo', 'Go programs can always be followed into libraries') : '';
    }

    function toggleDebugLibraries() {
        changeDebugStore(store => { store.libraries = !store.libraries; });
        if (debugIsOn()) flashStatus(tr('codeStudio.debugFromNextStart', 'This holds from the next start on'), 5000);
    }

    registerStudioCommands('debug', [
        ['debug-show', () => tr('codeStudio.debugShow', 'Debug'), { icon: 'debug', checked: () => viewIsVisible('debug'), run: () => showDebug('') }],
        ['debug-libraries', () => tr('codeStudio.debugLibraries', 'Debug libraries too'), {
            icon: 'package', why: () => debugLibrariesReason(), when: () => !debugLibrariesReason(), checked: () => debugStore().libraries, run: () => toggleDebugLibraries()
        }]
    ]);
