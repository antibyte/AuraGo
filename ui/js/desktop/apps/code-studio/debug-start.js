    // Starting the debugger, whoever asks for it, and the only caller of startDebugProgram(). What there is to debug: debug-target.js.
    //   debugEntry(entry, options)       all of them resolve with the program, or with null when nothing was started; the reason
    //   debugFile(path, options)         has been said by then
    //   debugCurrentFile(options)
    //   debugTest(scope, options)        in debug-tests.js
    //   debugAgain(options)              what was debugged last, also after a reload of the page
    //     options   { stopAt, stopAtStart }: stop once at a place, as for startDebugProgram(), or where the program begins
    //   debugLastLabel() -> text         its name, '' when there is none (any more)
    //   beginDebug(wish)                 wish: { key, label, read(instance, ask), stopAt, stopAtStart, without, asked }
    //     read(…) saves and looks: { plan, project, spec, fresh, needs, test }, or null when it has said why not. plan as in
    //     debug-launch.js; spec as for launchRun(), when a run may be in the way; needs: the packages it may wait for
    //   prepareDebug(label, async isOn => plan) -> plan     around everything that has to be waited for before a start. null when
    //                                    it was called off or another start is on its way. isOn() is false from then on
    //   debugIsPreparing() -> bool       callOffDebug() ends it
    //   refuseDebug(target)              says why not, and what is possible: the menu of debug-target.js
    //
    // Every start takes the same way, and every restart takes it again: save, look what the entry says now, name a debugger that
    // is missing, ask about an entry that came with the project and about a long calculation, set up missing packages, end the
    // normal run of the same thing, start. The questions are those of a run (run-control.js, run-ask.js), so whoever has
    // agreed to an entry is not asked again.

    const PROJECTS_NOTE_MS = 10000; // It goes with the wait. This is only for one that never ends.
    const debugWishes = new WeakMap(); // program -> { program, wish, next, tests, notes }. next: another wish for the same thing. tests: it runs tests

    /* ---- What was wished for ---- */

    function debugEntryWish(entry) {
        return { key: RUN_ENTRY_MODEL.entryKey(entry), label: runEntryLabel(entry), read: (instance, ask) => readDebugEntry(entry, instance, ask) };
    }

    function debugFileWish(path) {
        return { key: 'file:' + codeStudioDesktopPath(path), label: RUNS.cleanLabel(baseName(path)), read: (instance, ask) => readDebugFile(path, instance, ask) };
    }

    async function debugEntry(entry, options) {
        if (entry === CURRENT_FILE_ENTRY) return debugCurrentFile(options);
        const target = debugEntryTarget(entry);
        return target.adapter ? beginDebug({ ...debugEntryWish(entry), ...options }) : refuseDebug(target);
    }

    // Is what this key stands for the same that the file in front would start?
    function debugIsOfFile(key, tab) {
        if (!isSourceTab(tab)) return false;
        const path = codeStudioDesktopPath(tab.path);
        if (!key.startsWith('tests:')) return key === 'file:' + path;
        const [ownerKey, files] = JSON.parse(key.slice('tests:'.length));
        const owner = testOwnerOf(tab.path);
        return !!files && files.length === 1 && !!owner && owner.key === ownerKey && joinNames(owner.dir, files[0]) === path;
    }

    async function debugFile(path, options) { return beginDebug({ ...debugFileWish(path), ...options }); }

    async function debugCurrentFile(options) {
        const target = debugFileTarget();
        return target.adapter ? startDebugTarget(target, options) : refuseDebug(target);
    }

    function startDebugTarget({ kind, entry, path, scope }, options) {
        return kind === 'entry' ? debugEntry(entry, options) : kind === 'tests' ? debugTest(scope, options) : debugFile(path, options);
    }

    function refuseDebug(target) {
        const locked = debugLocked();
        if (locked) flashStatus(locked, 4000);
        else openDebugMenu(null, target);
        return null;
    }

    /* ---- What it is now ---- */

    // npm reads package.json by itself, the debugger gets its launch from what the page knows of it.
    async function readDebugEntry(wanted, instance, ask) {
        const within = fn => runWithInstance(instance, fn);
        const key = RUN_ENTRY_MODEL.entryKey(wanted);
        const folder = projectPath(wanted.dir);
        const isTyped = instance.openTabs.some(tab => tab.modified && parentPath(tab.path) === folder);
        const saved = await savedEntry(within(() => debugEntryOfKey(key)) || wanted, instance, ask);
        if (!saved) return null;
        await within(() => (isTyped ? refreshProjects({ wait: true }) : projectBook().loading));
        if (!stillMayRun(instance, ask)) return null;
        const entry = within(() => debugEntryOfKey(key));
        if (!entry) {
            within(() => (saved.kind === 'own' ? sayEntryGone(saved) : flashStatus(tr('codeStudio.debugEntryGone', '“{{name}}” is not there any more, so nothing was started.', { name: runEntryLabel(saved) }), 6000)));
            return null;
        }
        const project = within(() => projectOfEntry(entry));
        let plan = within(() => debugEntryPlan(entry));
        if (plan.launch && plan.launch.module === 'pytest') {
            const settings = await debugPytestSettings(ask, project);
            plan = within(() => debugEntryPlan(entry, settings));
        }
        const spec = within(() => specOfEntry(entry));
        return { plan, project, spec, fresh: entry.again === 'parallel', needs: TOOLS_MODEL.missingPackages(project, commandOf(spec)), about: within(() => debugEntryTarget(entry)) };
    }

    async function readDebugFile(path, instance, ask) {
        const within = fn => runWithInstance(instance, fn);
        // All of them: the program is built from the other files too, and the lines of their breakpoints are those on the screen.
        if (!await saveForRun(instance, saveAllFiles)) return null;
        await within(() => projectIsKnown(path));
        if (!stillMayRun(instance, ask)) return null;
        const name = baseName(path);
        const language = languageForPath(path);
        const text = await debugFileText(instance, ask, path);
        if (text === null) {
            within(() => flashStatus(tr('codeStudio.debugFileGone', '{{name}} cannot be read any more, so it was not started.', { name: RUNS.cleanLabel(name) }), 6000));
            return null;
        }
        const project = within(() => projectOfPath(path)) || null;
        const mains = language === 'go' ? await debugGoMains(ask, parentPath(path)) : 0;
        const folder = projectPath(project ? project.dir : '');
        const plan = DEBUG_LAUNCH.launchOfFile({ path, language, text, mains }, { label: name, folder, dir: folder, project, env: {}, libraries: within(debugStore).libraries });
        const place = codeStudioDesktopPath(path);
        const { command = '', dir = '' } = RUN_ENTRY_MODEL.runCommandFor(place, language, project, language === 'go' && !!plan.launch && plan.launch.program !== path) || {};
        return {
            plan, project, spec: { name: within(() => shownName(name)), kind: 'run', command, dir, entry: RUN_ENTRY_MODEL.entryKey({ dir: '', id: 'file:' + place }), own: false },
            needs: TOOLS_MODEL.missingPackages(project, command), about: { kind: 'file', path, label: name, ways: [] }
        };
    }

    // The folder of a program is that of its project. Right after the start of the page only those near the root are known, so
    // while the names are being read a nearer one may still come, unless it is in the very folder of the file. And one that
    // another program has made meanwhile is in no list yet.
    async function projectIsKnown(path) {
        const project = projectOfPath(path);
        if (projectsAreRead() && project && projectPath(project.dir) === parentPath(path)) return;
        const instance = state;
        const text = tr('codeStudio.debugProjectsRead', 'Looking for the project of the file first…');
        const note = setTimeout(bindInstance(instance, () => flashStatus(text, PROJECTS_NOTE_MS)), 300);
        if (projectsAreRead()) await projectBook().loading;
        await runWithInstance(instance, () => projectIsFound(path));
        clearTimeout(note);
        if (instance.statusMessage !== text || !isLiveInstance(instance)) return;
        instance.statusMessage = '';
        runWithInstance(instance, () => renderStatus());
    }

    /* ---- The one way to a start ---- */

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
            if (isLiveInstance(instance)) runWithInstance(instance, () => { renderDeckState(); renderWindowMenus(); redrawDebugView(); });
        };
        tell(own);
        try {
            const plan = await prepare(() => !own.off);
            return own.off ? null : plan;
        } finally {
            tell(null);
        }
    }

    function redrawDebugView() { if (state.debugView) drawDebugView(state.debugView); }

    async function beginDebug(wish) {
        const instance = state;
        const locked = debugLocked();
        if (locked) {
            flashStatus(locked, 4000);
            return null;
        }
        // The other start is on its way to the server, where nobody could end it yet.
        if (runsOnTheirWay.has(`${instance.workspaceId}|${wish.key}`)) {
            flashStatus(tr('codeStudio.debugStartsAlready', '{{name}} is being started without the debugger at this moment.', { name: wish.label }), 5000);
            return null;
        }
        // Whoever has pressed the key twice sees that it starts. Another window does not.
        if (runsOnTheirWay.has(`${instance.workspaceId}|debug:${wish.key}`) && !instance.debugPreparing) {
            flashStatus(tr('codeStudio.debugStartsElsewhere', '{{name}} is being started for the debugger in another window.', { name: wish.label }), 5000);
            return null;
        }
        const ask = requestsOf(instance);
        return onceOnTheWay('debug:' + wish.key, async () => {
            const same = activeDebugPrograms().map(program => debugWishes.get(program)).find(own => own && own.program.entryKey === wish.key);
            if (same) return restartDebug(same, wish);
            let plan = null;
            try {
                plan = await prepareDebug(wish.label, isOn => readyDebug(wish, instance, ask, isOn));
            } catch (err) {
                if (err.code !== 'workspace_changed' && isLiveInstance(instance)) runWithInstance(instance, () => showOperationError(err));
            }
            return plan && ask.here() ? runWithInstance(instance, () => startReadyDebug(plan, wish)) : null;
        });
    }

    function startReadyDebug(plan, wish) {
        const instance = state;
        dropDebugMissing();
        const own = { program: null, wish: laterDebugWish(wish), next: null, tests: wish.isTest || launchRunsTests(plan.launch), notes: plan.notes };
        own.program = startDebugProgram({ ...plan, label: wish.label, entryKey: wish.key, respawn: () => respawnDebug(own, instance) });
        debugWishes.set(own.program, own);
        instance.debugAgain = { id: instance.workspaceId, wish: own.wish };
        changeDebugStore(store => { store.last = wish.key; });
        return own.program;
    }

    function launchRunsTests({ mode, module }) { return mode === 'test' || ['pytest', 'unittest'].includes(module); }

    // A place to stop at is meant for one start, and so is an answer. What the user has seen of the packages stays true.
    function laterDebugWish(wish) { return { ...wish, stopAt: null, stopAtStart: false, asked: false }; }

    // Two of the same would take each other's port. It ends first, and then its wish is read again.
    function restartDebug(own, wish) {
        const { program } = own;
        if (!program.can.restart) {
            flashStatus(debugWaitText(), 4000);
            return program;
        }
        own.next = wish;
        chooseDebugProgram(program.id);
        program.restart();
        return program;
    }

    async function respawnDebug(own, instance) {
        const wish = own.next || own.wish;
        Object.assign(own, { next: null, wish: laterDebugWish(wish) });
        const ask = requestsOf(instance);
        const plan = await readyDebug(wish, instance, ask, () => true);
        if (!plan || !ask.here()) return null;
        // The entry starts a program of another language now, and that one needs another debugger.
        if (plan.adapter !== own.program.adapter) {
            setTimeout(bindInstance(instance, () => beginDebug(wish)));
            return null;
        }
        Object.assign(own, { tests: wish.isTest || launchRunsTests(plan.launch), notes: plan.notes });
        return { launch: plan.launch, cwd: plan.cwd, label: wish.label, stopAt: plan.stopAt };
    }

    // => { adapter, cwd, launch, stopAt, notes }, or null when nothing shall start, which has been said by then. isOn() is false
    // once the user has called it off.
    async function readyDebug(wish, instance, ask, isOn) {
        const within = fn => runWithInstance(instance, fn);
        const goesOn = () => isOn() && stillMayRun(instance, ask);
        const again = more => bindInstance(instance, () => beginDebug({ ...wish, ...more }));
        const found = await wish.read(instance, ask);
        if (!found || !goesOn()) return null;
        const { plan, project, spec, needs } = found;
        if (plan.reason) {
            within(() => refuseDebug({ ...found.about, adapter: null, reason: runText(plan.reason), ways: plan.ways, packages: plan.packages }));
            return null;
        }
        const { tool } = DAP_ADAPTERS.adapterInfo(plan.adapter);
        if (within(() => hasTool(tool)) === false) {
            within(() => showDebugMissing({ tool, project, label: wish.label, then: again() }));
            return null;
        }
        const begins = wish.stopAtStart ? debugBeginning(plan, found) : { launch: plan.launch, stopAt: wish.stopAt || null };
        if (!begins) {
            within(() => flashStatus(whyNoDebugBeginning(), 8000));
            return null;
        }
        const run = spec ? await within(() => prepareRun(spec, { fresh: found.fresh, asked: wish.asked, goOn: again() })) : {};
        if (!run || !goesOn()) return null;
        if (needs && !wish.without && !(spec && within(() => goesWithoutPackages(spec, project)))) {
            const goOn = ({ without }) => {
                if (without && spec) within(() => rememberWithoutPackages(spec, project));
                again({ without, asked: true })();
            };
            within(() => showDebugMissing({ packages: needs, project, label: wish.label, then: goOn }));
            return null;
        }
        if (run.old && !await endRunBeforeDebug(run.old, instance, ask, again({ asked: true })) || !goesOn()) return null;
        if (found.test && !await within(() => endTestsOf(found.test.owner, ask, { isSave: false, again: again() })) || !goesOn()) return null;
        const notes = [...plan.notes.map(note => ({ text: runText(note) })), ...await within(() => debugReloadNote(plan, instance, ask))];
        if (run.old) notes.unshift({ text: tr('codeStudio.debugRunEnded', '{{name}} was already running and was ended first.', { name: shownName(run.old.name) }) });
        return goesOn() ? { adapter: plan.adapter, cwd: plan.cwd, ...begins, notes } : null;
    }

    function debugBeginning(plan, { test }) {
        const first = test && test.first;
        return first ? { launch: plan.launch, stopAt: DEBUG_LAUNCH_TESTS.testsStopAt(test.owner.runner.id, first, projectPath(test.owner.dir)) } : DEBUG_LAUNCH.startsAtBeginning(plan);
    }

    function whyNoDebugBeginning() { return tr('codeStudio.debugNoBeginning', 'Where this program begins is not known, because its command starts it through others. Set a breakpoint in its first file instead.'); }

    async function endRunBeforeDebug(run, instance, ask, goOn) {
        const within = fn => runWithInstance(instance, fn);
        try {
            const left = await endRunForStart(run, ask);
            if (left) within(() => holdForRest(left, { reveal: true, goOn }));
            return !left;
        } catch (err) {
            if (err.code !== 'workspace_changed') within(() => showNotice({ text: tr('codeStudio.runNotStopped', '{{name}} was not stopped', { name: shownName(run.name) }), detail: codeText('run', err), tone: 'danger' }));
            return false;
        }
    }

    // A server that starts itself again does so in a child, where no breakpoint counts.
    async function debugReloadNote(plan, instance, ask) {
        const text = plan.look && plan.adapter === 'python' ? await debugFileText(instance, ask, plan.look) : '';
        if (!text || !DEBUG_LAUNCH.programReloads(text)) return [];
        return [{ tone: 'warning', text: runWithInstance(instance, () => tr('codeStudio.debugReloads', 'This program restarts itself in a second process, where no breakpoint works. Start it with use_reloader=False or reload=False.')) }];
    }

    // In the console, in front of what the program writes. With its first news a program gets a line there that begins it, and
    // these belong below that line.
    on('debug-state', ({ program }) => {
        const own = program ? debugWishes.get(program) : null;
        if (!own || !own.notes.length) return;
        const notes = own.notes.splice(0);
        queueMicrotask(bind(() => notes.forEach(note => debugLog(note))));
    });

    /* ---- Again ---- */

    // What a run in the terminal has started, null when no debugger can take it.
    function debugTargetOfRun(run) {
        const entry = entryOfRun(run);
        const [, path = ''] = entry ? [] : /^\|file:([^]+)$/.exec(run.entry || '') || [];
        if (path) return DEBUG_LAUNCH.adapterOfFile(path, languageForPath(path)).adapter ? { kind: 'file', path: desktopToCodeStudioPath(path) } : null;
        const target = entry && debugEntryTarget(entry);
        return target && target.adapter ? target : null;
    }

    function canDebugRun(run) { return !debugLocked() && !!debugTargetOfRun(run); }

    function debugRun(run) { return startDebugTarget(debugTargetOfRun(run)); }

    function lastDebugWish() {
        const { debugAgain: last, workspaceId } = state;
        if (last && last.id === workspaceId) return last.wish;
        const key = debugStore().last;
        if (!key) return null;
        if (key.startsWith('file:')) return debugFileWish(desktopToCodeStudioPath(key.slice(5)));
        if (key.startsWith('tests:')) return debugTestWishOfKey(key);
        const entry = debugEntryOfKey(key);
        return entry && debugEntryWish(entry);
    }

    function debugLastLabel() { return (lastDebugWish() || { label: '' }).label; }

    async function debugAgain(options) {
        const wish = lastDebugWish();
        if (wish) return beginDebug({ ...wish, ...options });
        flashStatus(whyNotDebugLast(), 4000);
        return null;
    }

    function whyNotDebugLast() { return debugLocked() || (lastDebugWish() ? '' : tr('codeStudio.debugNoLast', 'Nothing was debugged here yet.')); }

    /* ---- Commands ---- */

    // From the beginning: what is debugged once more, else what debugTarget() says. The keyboard means the next best thing when
    // what is chosen cannot be debugged, and hears about it. The bug asks first, see pressDebugButton().
    function debugFromStart() {
        if (debugIsOn()) return takeDebugProgram().restart();
        const target = debugTarget();
        if (!target.adapter) return refuseDebug(target);
        if (target.instead) flashStatus(tr('codeStudio.debugInstead', '{{reason}} Now {{name}} is debugged.', { reason: debugMenuReason(target.instead), name: target.label }), 8000);
        return startDebugTarget(target);
    }

    // The bug: it never does nothing.
    function pressDebugButton(button) {
        const target = debugIsOn() ? null : debugTarget();
        if (target && (!target.adapter || target.instead)) openDebugMenu(button);
        else runCommand('debug-start');
    }

    registerStudioCommands('debug', [
        ['debug-start', () => (debugIsOn() ? tr('codeStudio.debugRestartNamed', 'Debug from the start: {{name}}', { name: debugProgram().label })
            : debugTarget().adapter ? tr('codeStudio.debugNamed', 'Debug: {{name}}', { name: debugTarget().label }) : tr('codeStudio.debugStart', 'Debug')), {
            icon: 'debug-start', shortcut: 'Ctrl+Shift+F5', writes: true, why: () => (debugIsOn() ? debugWaitText() : debugLocked() || debugChoosing()),
            when: () => (debugIsOn() ? debugProgram().can.restart : !debugLocked() && !debugChoosing()), run: () => debugFromStart()
        }],
        ['debug-pick', () => tr('codeStudio.debugPick', 'Choose what to debug…'), { icon: 'debug', writes: true, why: () => debugLocked(), when: () => !debugLocked(), run: () => openDebugMenu() }],
        ['debug-current', () => tr('codeStudio.debugCurrent', 'Debug current file'), {
            icon: 'debug-start', writes: true, why: () => debugLocked() || debugFileTarget().reason, when: () => !debugLocked() && !!debugFileTarget().adapter, run: () => debugCurrentFile()
        }],
        ['debug-last', () => tr('codeStudio.debugLast', 'Debug the last one again'), { icon: 'restart', writes: true, why: () => whyNotDebugLast(), when: () => !whyNotDebugLast(), run: () => debugAgain() }]
    ]);
