    // What is debugged, and the only caller of startDebugProgram(). Package D1. So far only the file in front.
    //   debugTarget() -> { label, detail, adapter, reason }    what the bug and Ctrl+Shift+F5 take. adapter is null and reason
    //                                                          says why when there is nothing
    //   canDebug(entry) -> { ok, reason }                      an entry of runEntries()
    //   debugEntry(entry, { stopAt, stopAtStart })             all four resolve with the program, or with null when nothing was
    //   debugTest(scope, { stopAt })                           started; the reason has been said then
    //   debugCurrentFile({ stopAt })
    //   debugAgain()                                           what was debugged last
    //   prepareDebug(label, async () => plan) -> plan          around everything that has to be waited for before a start. null
    //                                                          when it was called off or another start is on its way
    //   debugIsPreparing() -> bool                             callOffDebug() ends it
    // stopAt as for startDebugProgram().

    const DEBUG_LAUNCH = window.CodeStudioDebugLaunch;
    const PROJECTS_NOTE_MS = 10000; // It goes with the wait. This is only for one that never ends.

    function debugPlanOf(tab) {
        const project = projectOfPath(tab.path);
        return DEBUG_LAUNCH.launchOfFile({ path: tab.path, language: languageForPath(tab.path), text: String(tab.text), folder: projectPath(project ? project.dir : '') });
    }

    // The title bar asks after every key.
    function debugTarget() {
        const tab = activeTab();
        const label = isSourceTab(tab) ? baseName(tab.path) : '';
        const nothing = reason => ({ label, detail: '', adapter: null, reason });
        if (!canWrite()) return nothing(tr('codeStudio.readOnlyReason', 'The desktop is read-only.'));
        if (!label) return nothing(tr('codeStudio.noFileOpen', 'No file open'));
        const { adapter = null, reason } = DEBUG_LAUNCH.adapterOfFile(tab.path, languageForPath(tab.path));
        return { label, detail: codeStudioDesktopPath(tab.path), adapter, reason: reason ? runText(reason) : '' };
    }

    function canDebug(entry) {
        const { reason } = entry === CURRENT_FILE_ENTRY ? debugTarget() : { reason: notAvailable() };
        return { ok: !reason, reason };
    }

    async function debugEntry(entry, { stopAt } = {}) {
        if (entry === CURRENT_FILE_ENTRY) return debugCurrentFile({ stopAt });
        sayNotAvailable();
        return null;
    }

    async function debugCurrentFile({ stopAt = null } = {}) {
        const instance = state;
        const tab = activeTab();
        const { reason, adapter } = debugTarget();
        if (reason) {
            flashStatus(reason, 4000);
            return null;
        }
        const ask = requestsOf(instance);
        const { path } = tab;
        return onceOnTheWay('debug:' + path, async () => {
            const plan = await prepareDebug(baseName(path), () => debugPlanFor(instance, ask, path));
            if (!plan) return null;
            const respawn = () => debugPlanFor(instance, ask, path);
            return runWithInstance(instance, () => startDebugProgram({ ...plan, adapter, stopAt, label: RUNS.cleanLabel(baseName(path)), entryKey: 'file:' + codeStudioDesktopPath(path), respawn }));
        });
    }

    // Until the file is saved and its project is known there is no program yet. The keys belong to the debugger all the same,
    // or F5 would start the program beside it, and stop calls the start off.
    function debugIsPreparing() { return !!state.debugPreparing; }

    function callOffDebug() { state.debugPreparing.off = true; }

    async function prepareDebug(label, prepare) {
        const instance = state;
        if (instance.debugPreparing) return null;
        const own = { label, off: false };
        const tell = now => {
            instance.debugPreparing = now;
            if (isLiveInstance(instance)) runWithInstance(instance, () => { renderDeckState(); renderWindowMenus(); });
        };
        tell(own);
        try {
            const plan = await prepare();
            return own.off ? null : plan;
        } finally {
            tell(null);
        }
    }

    // Saves and looks again: what is on the screen is what gets started, at the first start and at every other one.
    async function debugPlanFor(instance, ask, path) {
        const tab = instance.openTabs.find(other => other.path === path && !isVirtualTab(other));
        if (!tab) {
            if (ask.here()) runWithInstance(instance, () => flashStatus(tr('codeStudio.debugFileClosed', 'The file is not open any more, so it was not started.'), 6000));
            return null;
        }
        if ((tab.modified || tab.pendingSave) && !await saveForRun(instance, () => saveTabWithActions(instance, tab), [tab])) return null;
        await runWithInstance(instance, () => projectIsKnown(path));
        if (!stillMayRun(instance, ask)) return null;
        const { cwd, launch, reason } = runWithInstance(instance, () => debugPlanOf(tab));
        if (reason) runWithInstance(instance, () => flashStatus(runText(reason), 6000));
        return launch ? { cwd, launch } : null;
    }

    // The folder of a program is that of its project. Right after the start of the page only those near the root are known, so
    // while the names are being read a nearer one may still come, unless it is in the very folder of the file.
    async function projectIsKnown(path) {
        const project = projectOfPath(path);
        const reading = !projectsAreRead() ? refreshProjects({ wait: true }) : project && projectPath(project.dir) === parentPath(path) ? null : projectBook().loading;
        if (!reading) return;
        const instance = state;
        const text = tr('codeStudio.debugProjectsRead', 'Looking for the project of the file first …');
        const note = setTimeout(bindInstance(instance, () => flashStatus(text, PROJECTS_NOTE_MS)), 300);
        await reading;
        clearTimeout(note);
        if (instance.statusMessage !== text || !isLiveInstance(instance)) return;
        instance.statusMessage = '';
        runWithInstance(instance, () => renderStatus());
    }

    async function debugTest() {
        sayNotAvailable();
        return null;
    }

    async function debugAgain() {
        sayNotAvailable();
        return null;
    }

    // From the beginning: what is debugged once more, else what debugTarget() says.
    function debugFromStart() {
        if (debugIsOn()) return debugProgram().restart();
        return debugCurrentFile();
    }

    registerStudioCommands('debug', [
        ['debug-start', () => (debugIsOn() ? tr('codeStudio.debugRestartNamed', 'Debug from the start: {{name}}', { name: debugProgram().label })
            : debugTarget().label ? tr('codeStudio.debugNamed', 'Debug: {{name}}', { name: debugTarget().label }) : tr('codeStudio.debugStart', 'Debug')), {
            icon: 'debug-start', shortcut: 'Ctrl+Shift+F5', writes: true, why: () => (debugIsOn() ? debugWaitText() : debugTarget().reason),
            when: () => (debugIsOn() ? debugProgram().can.restart : !debugTarget().reason), run: () => debugFromStart()
        }],
        ['debug-pick', () => tr('codeStudio.debugPick', 'Choose what to debug…'), { icon: 'debug', why: notAvailable, when: () => false, run: () => sayNotAvailable() }],
        ['debug-current', () => tr('codeStudio.debugCurrent', 'Debug current file'), {
            icon: 'debug-start', writes: true, why: () => debugTarget().reason, when: () => !debugTarget().reason, run: () => debugCurrentFile()
        }],
        ['debug-test', () => tr('codeStudio.debugTestHere', 'Debug the test at the cursor'), { icon: 'debug-start', writes: true, why: notAvailable, when: () => false, run: () => debugTest() }],
        ['debug-last', () => tr('codeStudio.debugLast', 'Debug the last one again'), { icon: 'restart', writes: true, why: notAvailable, when: () => false, run: () => debugAgain() }]
    ]);
