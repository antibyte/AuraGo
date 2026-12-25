    // The ports of what is being debugged, and their pages while it stands still. Package D5.
    //   portRuns(id) -> [run]          who can have a port in this workspace: the active runs, and every program that is debugged in one
    //                                  of its windows, in the form of a run with the program in `debugged`
    //   debuggedRun(session) -> run    the one the server means with debug_session, also when it is over, or null
    //   portPageIsPaused(page)         the program behind this page stands still at the debugger
    //   portPageOutlasts(page, code)   the page got no answer in time because of that. No news, and nothing to do for the user
    //
    // A paused program answers nobody, and its page looks broken then. So the preview says why it waits, with the way on beside it.
    // What has run into a time limit meanwhile is loaded again when the program goes on.

    const PORT_LATE_CODES = ['port_timeout', 'port_connection_lost'];

    const debugAsRun = program => ({
        id: program.id, kind: 'debug', name: program.label, entry: program.entryKey, get state() { return DEBUG_OVER.includes(program.state) ? 'exited' : 'running'; },
        // By the clock of the server, as that of a run.
        started_at: new Date(runsNow() - (program.startedAt ? debugNow() - program.startedAt : 0)).toISOString(), debugged: program
    });

    function debuggedRuns(id = state.workspaceId) {
        return windowsOnWorkspace(id).filter(instance => instance.booted).flatMap(instance => runWithInstance(instance, debugPrograms)).map(debugAsRun).reverse();
    }

    function debuggedRun(session) { return session ? debuggedRuns().find(run => run.id === session) || null : null; }

    function portRuns(id = state.workspaceId) { return [...debuggedRuns(id).filter(RUNS.isActive), ...runBook(id).runs.filter(RUNS.isActive)]; }

    /* ---- When to look for ports ---- */

    on('debug-state', ({ program, change }) => {
        if (!program) return;
        if (change === 'end') {
            forgetPortsOf(program.id, entry => entry.debug_session === program.id);
            state.debugPagesOpened = (state.debugPagesOpened || []).filter(id => id !== program.id);
        } else if (change === 'state' && program.state === 'running' && !program.stops) {
            // Its server opens at any moment.
            portBook().since = Date.now();
            followPorts(state.workspaceId, true);
        }
        followPausedPort(program);
    });

    // An entry that opens its page by itself does so here as well, once for each program.
    on('ports', () => {
        activeDebugPrograms().forEach(program => {
            const opened = state.debugPagesOpened || (state.debugPagesOpened = []);
            const run = debugAsRun(program);
            const [first] = opened.includes(program.id) || previewWish(run) !== 'open' ? [] : offeredEntries(run);
            if (!first) return;
            opened.push(program.id);
            openPort(first.port, { target: 'preview' });
        });
    });

    /* ---- The page of a program that stands still ---- */

    // A step takes a few milliseconds. The line stays there meanwhile.
    function pausedBehindPort(page) {
        const run = page && page.port ? runOfPort(portEntry(page.port) || page.program && page.program.entry) : null;
        const program = run && run.debugged;
        return program && (program.state === 'paused' || (program.stepping && program.state === 'running')) ? program : null;
    }

    function portPageIsPaused(page) { return !!pausedBehindPort(page); }

    function portPageOutlasts(page, code) {
        const paused = portPageIsPaused(page);
        if (!PORT_LATE_CODES.includes(code) || !(paused || page.sawPause)) return false;
        stopPortWait(page);
        dropPortFrame(page, 'next');
        Object.assign(page, { phase: page.frame ? 'ready' : 'loading', busy: !page.frame, cover: null, outlasted: true });
        // It goes on already, so only the answer was too late.
        if (!paused) loadPortPageAgain(page);
        drawPortPage();
        return true;
    }

    function followPausedPort(program) {
        const page = state.portPage;
        if (!page || !page.port || !state.portParts) return;
        const paused = pausedBehindPort(page);
        if (paused && page.busy) page.sawPause = true;
        if (!paused && page.outlasted && program.state === 'running') loadPortPageAgain(page);
        drawPortLineSoon();
    }

    // Another line can wait, but not the one about what somebody types.
    function portLineNow(page) {
        const program = page.line && page.line.kind === 'path' ? null : pausedBehindPort(page);
        return program ? { kind: 'paused', text: tr('codeStudio.portPaused', 'The program is paused. The page is waiting.') } : page.line;
    }

    function portContinueButton() {
        const button = studioButton('cs-btn is-small', () => {
            const program = pausedBehindPort(portPage());
            if (program) program.resume();
        });
        button.dataset.portContinue = '';
        button.innerHTML = `${csIcon('continue', 13)}<span>${esc(tr('codeStudio.debugContinue', 'Continue'))}</span>`;
        return button;
    }
