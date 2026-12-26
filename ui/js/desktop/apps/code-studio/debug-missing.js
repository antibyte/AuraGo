    // Something is missing before a program can be debugged: the debugger, or the packages of the project. The bar of missing-bar.js
    // stands in the Debug view in the place of its card. It shows the exact command and starts it after a click, and then the
    // debugging that was wished for goes on, once.
    //   showDebugMissing({ tool, packages, project, label, then })     as for showMissing(); label: the program it is about
    //   installDebugger(program)       for a program whose start has found out that its debugger is not there
    //   debugMissingCard()             for debug-card.js: the card while it is being looked up, null while the bar stands there,
    //                                  undefined when nothing is missing
    //   placeDebugMissing(host)        puts the bar into the view, also after the view was made anew
    //   focusDebugMissing()

    function showDebugMissing({ tool = '', packages = '', project = null, label = '', then }) {
        const instance = state;
        takeDebugMissing();
        const slot = document.createElement('div');
        slot.className = 'cs-debug-missing';
        const mine = instance.debugMissing = { label, slot, away: null, watcher: null };
        // The user can close the bar, and it goes by itself with the workspace.
        mine.watcher = new MutationObserver(bindInstance(instance, () => { if (!slot.firstChild) takeDebugMissing(mine); }));
        mine.away = showMissing(slot, { tool, packages, project, then: how => {
            takeDebugMissing(mine);
            then(how);
        } });
        mine.watcher.observe(slot, { childList: true });
        redrawDebugView();
        showDebug();
    }

    function takeDebugMissing(mine = state.debugMissing) {
        if (!mine || state.debugMissing !== mine) return;
        state.debugMissing = null;
        if (mine.watcher) mine.watcher.disconnect();
        if (mine.away) mine.away();
        if (mine.slot) mine.slot.remove();
        redrawDebugView();
    }

    // Another program starts, and an offer nobody has taken up would stand in the place of its card. An installation goes on and
    // starts its own program afterwards.
    function dropDebugMissing() {
        const { slot = null } = state.debugMissing || {};
        const { phase = '' } = slot && slot.firstChild ? slot.firstChild.dataset : {};
        if (slot && !['starting', 'running', 'checking'].includes(phase)) takeDebugMissing();
    }

    function debugMissingCard() {
        const { debugMissing: missing } = state;
        if (!missing) return undefined;
        return missing.slot ? null : { busy: true, title: missing.label, text: tr('codeStudio.missingChecks', 'Checking whether everything is there…'), actions: [] };
    }

    function placeDebugMissing(host) {
        const { slot } = state.debugMissing || {};
        if (slot && slot.parentNode !== host) host.append(slot);
    }

    function focusDebugMissing() {
        const button = state.debugMissing && state.debugMissing.slot && state.debugMissing.slot.querySelector('.cs-missing-actions button:not(:disabled)');
        if (button) button.focus();
        return !!button;
    }

    // An SSH server says how it gets the debugger, and what is wrong with one that is there. So it is asked first.
    async function installDebugger(program) {
        const instance = state;
        const { label, adapter, end } = program;
        const own = debugWishes.get(program);
        const tool = end && end.tool || DAP_ADAPTERS.adapterInfo(adapter).tool;
        const ask = requestsOf(instance);
        takeDebugMissing();
        const mine = instance.debugMissing = { label, slot: null };
        redrawDebugView();
        await ask(checkTools).catch(err => { if (ask.here()) runWithInstance(instance, () => flashStatus(codeText('run', err), 6000)); });
        if (!isLiveInstance(instance) || instance.debugMissing !== mine) return;
        runWithInstance(instance, () => {
            takeDebugMissing(mine);
            if (!ask.here()) return;
            const again = bindInstance(instance, () => (own ? beginDebug(own.wish) : debugAgain()));
            if (hasTool(tool) === true) again();
            else showDebugMissing({ tool, project: projectOfPath(program.cwd + '/x'), label, then: again });
        });
    }

    /* ---- A Python environment that does not start ---- */

    // debugpy tells it only by an error of the system. The bar for packages knows what to do with such an environment, see
    // packagesTrouble(): it is made anew, with the packages of the project.
    const DEBUG_NO_PYTHON = /Failed to spawn launcher: .*'(\/[^']*)\/bin\/python[\d.]*'/;

    on('debug-state', ({ program, change }) => {
        if (change !== 'end' || !program || program.adapter !== 'python' || !program.end) return;
        const [, folder] = DEBUG_NO_PYTHON.exec(`${program.end.detail}\n${program.end.output}`) || [];
        const project = folder ? studioProjects().find(({ dir, environment }) => environment && projectPath(dir, environment) === folder) : null;
        const own = debugWishes.get(program);
        if (!project || !own) return;
        debugBrokenPython().set(project.dir, project.environment);
        noteTroubles();
        showDebugMissing({ packages: 'python', project, label: program.label, then: bindInstance(state, () => beginDebug(own.wish)) });
    });

    // dir of the project -> its environment. Until an installation has gone through.
    function debugBrokenPython() { return state.debugBrokenPython || (state.debugBrokenPython = new Map()); }

    on('run-exit', ({ run }) => { if (run && run.kind === 'task' && run.exit_code === 0) debugBrokenPython().delete(codeStudioDesktopPath(run.cwd)); });
    on('workspace', () => debugBrokenPython().clear());
