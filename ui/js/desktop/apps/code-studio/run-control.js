    // Starting, restarting and stopping: what the run button, F5, Shift+F5 and the start page do. For the other parts:
    //   runEntry(entry, { fresh, reveal })   saves everything and starts the entry. When it runs already it is started again;
    //                                        with fresh, or when the entry says so (again: "parallel"), another one is started
    //                                        beside it. reveal: false leaves the terminal view as it is. Resolves with the run,
    //                                        or with null when nothing was started; what went wrong has been said by then
    //   launchRun(spec, { fresh, reveal, instead })   the same for something that is no entry, such as an installation; spec as
    //                                        for startRun() in runs.js. Nothing is saved. instead: the run whose place it takes
    //   stopStudioRun(run)                   asks for the end and says when that fails
    //   meantRunsNow()                       { deck, stop, restart, isNamed }: the runs that the name in the deck, "Stop" and
    //                                        "Restart" mean at this moment, see run-target-model.js. Nobody decides that elsewhere
    //   doRunAction(id, run)                 carries out an action of runView(), see run-model.js
    // Nothing here writes into a shell: a run belongs to the server and lives on without this window.
    //
    // Every start takes the same way, whoever asks for it: save, ask about an entry that came with the project and about a
    // long calculation (run-ask.js), set up missing packages (missing-bar.js), end the old one, start the new one.

    const RUN_TARGET = window.CodeStudioRunTarget;
    const RUN_STOP_REST_MS = 600;       // a second click that was meant for the first run
    const RUNS_ASK_FIRST_MS = 600;      // for the list before a start
    const runsOnTheirWay = new Set();   // workspace and entry between the click and the answer, so a double click starts once

    async function runEntry(entry, { fresh = false, reveal = true, instead = null } = {}) {
        const instance = state;
        const reason = runEntryReason(entry);
        if (reason) {
            flashStatus(reason, 4000);
            return null;
        }
        if (entry === CURRENT_FILE_ENTRY) return runCurrentFile({ fresh, reveal });
        if (entry.kind === 'app') {
            await publishApp(entry.dir, { open: true });
            return null;
        }
        return onceOnTheWay(RUN_ENTRY_MODEL.entryKey(entry), async () => {
            const now = await savedEntry(entry, instance, requestsOf(instance));
            return now && runWithInstance(instance, () => launchRun(specOfEntry(now), { fresh: fresh || now.again === 'parallel', reveal, instead }));
        });
    }

    // Saves everything. What was just saved is what the user wants to start, not what run.json said before. null when nothing
    // may start, which has been said by then.
    async function savedEntry(entry, instance, ask) {
        const typed = entry.kind === 'own' && runConfigIsTyped(entry.dir);
        if (!await saveForRun(instance, saveAllFiles) || !stillMayRun(instance, ask)) return null;
        if (!typed) return entry;
        await runWithInstance(instance, () => refreshProjects({ wait: true }));
        if (!stillMayRun(instance, ask)) return null;
        return runWithInstance(instance, () => {
            const key = RUN_ENTRY_MODEL.entryKey(entry);
            const now = projectRunEntries().find(other => RUN_ENTRY_MODEL.entryKey(other) === key);
            if (!now) sayEntryGone(entry);
            return now || null;
        });
    }

    // own: somebody has written the entry into the project, see mayStart().
    function specOfEntry(entry) {
        return {
            name: runEntryLabel(entry), kind: 'run', command: entry.command, dir: entry.cwd === undefined ? entry.dir : entry.cwd, env: entry.env, entry: RUN_ENTRY_MODEL.entryKey(entry), own: entry.kind === 'own'
        };
    }

    // The desktop may have become read-only meanwhile, or the window has turned to another workspace, which speaks for itself.
    function stillMayRun(instance, ask) {
        if (!ask.here()) return false;
        if (!canWrite(instance)) runWithInstance(instance, () => flashStatus(tr('codeStudio.readOnlyReason', 'The desktop is read-only.'), 4000));
        return canWrite(instance);
    }

    function sayEntryGone(entry) {
        const broken = runConfigTrouble(entry.dir);
        if (broken) showNotice({ text: tr('codeStudio.runNotStartedNamed', '{{name}} was not started', { name: runEntryLabel(entry) }), detail: broken.text, tone: 'danger', actions: [broken.action] });
        else showNotice({ text: tr('codeStudio.runEntryGone', '“{{name}}” is no longer in run.json, so nothing was started.', { name: runEntryLabel(entry) }), tone: 'warning' });
    }

    // Whoever types on while the files are saved starts what was there when they asked for it: that is on disk. For the tab
    // itself it is not saved then, and save() says no. What cannot be saved stops the start, and its tab says why.
    async function saveForRun(instance, save, tabs = instance.openTabs.filter(tab => tab.modified)) {
        const before = tabs.map(tab => ({ tab, path: tab.path, saved: tab.saved }));
        if (await save()) return true;
        return before.every(({ tab, path, saved }) => !tab.modified || (instance.openTabs.includes(tab) && tab.path === path && tab.saved !== saved && !tab.conflict && !tab.saveError));
    }

    // Everything that was typed is saved before, with the save actions: the program reads the other files too.
    async function runCurrentFile({ fresh = false, reveal = true } = {}) {
        const instance = state;
        const tab = activeTab();
        const reason = runEntryReason(CURRENT_FILE_ENTRY);
        if (reason) {
            flashStatus(reason, 4000);
            return null;
        }
        const ask = requestsOf(instance);
        const { path } = tab;
        return onceOnTheWay('file:' + path, async () => {
            if (!await saveForRun(instance, saveAllFiles)) return null;
            // Which folder the file is run in depends on its project.
            await runWithInstance(instance, () => projectIsFound(path));
            const isSame = () => stillMayRun(instance, ask) && instance.openTabs.includes(tab) && tab.path === path;
            if (!isSame()) return null;
            // The same as for the debugger: a file of tests has no program, and some files of Go belong to none.
            const target = runWithInstance(instance, () => debugFileTarget(tab));
            if (target.kind === 'tests') return runWithInstance(instance, () => runTests(target.scope, { reveal }));
            if (target.language === 'go') {
                runWithInstance(instance, () => flashStatus(target.reason, 6000));
                return null;
            }
            const asFolder = languageForPath(path) === 'go' && await goBuildsFolder(instance, ask, path);
            if (!isSame()) return null;
            return runWithInstance(instance, () => {
                const spec = currentFileRun(tab, asFolder);
                if (spec) return launchRun({ kind: 'run', ...spec }, { fresh, reveal });
                flashStatus(tr('codeStudio.noRunner', 'No runner for this file'), 4000);
                return null;
            });
        });
    }

    async function onceOnTheWay(key, start) {
        const instance = state;
        const lock = `${instance.workspaceId}|${key}`;
        if (runsOnTheirWay.has(lock)) return null;
        runsOnTheirWay.add(lock);
        instance.runStarting = (instance.runStarting || 0) + 1;
        renderDeckState();
        try {
            return await start();
        } finally {
            runsOnTheirWay.delete(lock);
            instance.runStarting -= 1;
            if (isLiveInstance(instance)) runWithInstance(instance, renderDeckState);
        }
    }

    // The first screen takes the browser longer than a frame. The sign that something happens is to be seen before that.
    function runSignIsPainted() {
        return new Promise(resolve => {
            const late = setTimeout(resolve, 50); // a hidden page draws nothing
            requestAnimationFrame(() => setTimeout(() => {
                clearTimeout(late);
                resolve();
            }));
        });
    }

    // Everything that is asked before something starts, for a run and for the debugger: { beside, instead, old }, old is the run
    // that has to end first. null when nothing shall start. goOn() starts it beside what is left of the last run, see
    // holdForRest(). asked: what is there and how long it runs has been asked before.
    async function prepareRun(spec, { fresh = false, reveal = true, instead = null, asked = false, goOn = null } = {}) {
        const instance = state;
        const ask = requestsOf(instance);
        let beside = fresh;
        if (!await mayStart(spec) || !stillMayRun(instance, ask)) return null;
        // Another window of the browser may have started the entry a moment ago. Nothing starts before the list was read once;
        // later a slow answer holds nobody up.
        const { read } = runWithInstance(instance, runBook);
        const list = runWithInstance(instance, refreshRuns);
        await Promise.all([runSignIsPainted(), read ? Promise.race([list, new Promise(resolve => setTimeout(resolve, RUNS_ASK_FIRST_MS))]) : list]);
        if (!stillMayRun(instance, ask)) return null;
        if (!beside && runWithInstance(instance, () => holdForRest(restOf(spec.entry, instead), { reveal, goOn }))) return null;
        let old = runWithInstance(instance, () => runToReplace(spec.entry, { beside, instead }));
        if (old && !asked && RUN_START.looksLikeWork(old, runsNow(), runWithInstance(instance, () => portsOfRun(old.id)))) {
            const answer = await runWithInstance(instance, () => askAboutLongRun(old));
            if (answer === 'cancel' || !stillMayRun(instance, ask)) return null;
            if (answer === 'beside') [beside, instead, old] = [true, null, null];
        }
        return { beside, instead, old };
    }

    // Resolves when it is over, with the run when something of it is left. A second one beside that would only find its port taken.
    async function endRunForStart(run, ask) {
        if (!run.stopping) await ask(() => stopRun(run.id));
        const ended = await ask(() => runEnded(run.id));
        return RUNS.isActive(ended) || RUNS.mayGoOn(ended) ? ended : null;
    }

    // packages: false once the user has seen what is missing. Everything has been asked by then.
    async function launchRun({ own, ...spec }, { fresh = false, reveal = true, packages = true, ...options } = {}) {
        const instance = state;
        const ask = requestsOf(instance);
        const plan = await prepareRun({ ...spec, own }, { fresh, reveal, instead: options.instead, asked: !packages });
        if (!plan) return null;
        const { beside, instead, old } = plan;
        return runWithInstance(instance, async () => {
            instance.runHeld = '';
            instance.runStopped = null; // Whoever starts something has seen what stopped.
            const screen = reveal ? prepareRunScreen(spec) : null;
            // What installs the packages is no program that waits for them.
            if (packages && screen && spec.kind === 'run' && screen.waitForPackages(() => launchRun({ ...spec, own }, { fresh: beside, reveal, instead: old || instead, packages: false }))) return null;
            try {
                const run = old && findRun(old.id);
                if (run && RUNS.isActive(run)) {
                    if (screen) {
                        putRunAside(run.id, 'replaced');
                        screen.waitForEnd();
                    }
                    const left = await endRunForStart(run, ask);
                    if (left) {
                        if (screen) screen.discard();
                        runWithInstance(instance, () => {
                            takeRunBack(left.id, 'replaced');
                            holdForRest(left, { reveal });
                        });
                        return null;
                    }
                }
                return await ask(() => startRun({ ...spec, ...(screen ? screen.size() : {}) }, {
                    first: started => {
                        if (screen) screen.take(started);
                        if (started.state !== 'failed') forgetRunsBefore(started, { beside, instead });
                    },
                    twins: sayStartedTwice
                }));
            } catch (err) {
                if (screen) screen.discard();
                if (err.code !== 'workspace_changed') runWithInstance(instance, () => { if (isLiveInstance(instance)) sayRunRefused({ ...spec, own }, err); });
                return null;
            } finally {
                // It could not be stopped, something of it is left, or the new one was refused.
                if (old && isLiveInstance(instance)) runWithInstance(instance, () => takeRunBack(old.id, 'replaced'));
            }
        });
    }

    // What is left of the last run of the entry, or of the one whose place is to be taken, unless the user has said that it may
    // stay. An own program that runs already is stopped first, and its end says then what is left.
    function restOf(key, instead) {
        const runs = instead ? [findRun(instead.id)] : studioRuns().filter(run => RUNS.sameEntry(run, key));
        return runs.some(RUNS.isActive) ? null : runs.find(run => RUNS.mayGoOn(run) && !runRestsSeen().has(run.id)) || null;
    }

    function runRestsSeen() { return state.runRestsSeen || (state.runRestsSeen = new Set()); }

    // Nothing starts beside a rest without a click. Its row says what is left and has the ways on. "Start anyway" does goOn(),
    // without it the run starts again.
    function holdForRest(run, { reveal, goOn = null }) {
        if (!run) return false;
        state.runHeld = run.id;
        state.runHeldGoOn = goOn;
        if (reveal) showRun(run.id);
        const screen = runScreenOf(run.id);
        if (screen) drawRunNote(screen);
        flashStatus(tr('codeStudio.runHeldWhy', '{{name}} was not started again. {{reason}}', { name: shownName(run.name), reason: runText(viewOfRun(run).word) }), 6000);
        return true;
    }

    function startBesideRest(run) {
        const { runHeld, runHeldGoOn } = state;
        runRestsSeen().add(run.id);
        state.runHeld = '';
        return runHeld === run.id && runHeldGoOn ? runHeldGoOn() : startAgain(run);
    }

    // The connection broke off, and the browser has sent the start once more by itself.
    function sayStartedTwice(run, others) {
        const going = others.filter(RUNS.isActive);
        if (!going.length) return;
        showNotice({
            text: tr('codeStudio.runTimes', '{{name}} was started {{count}} times', { name: shownName(run.name), count: formatNumber(others.length + 1) }), detail: tr('codeStudio.runTwiceWhy', 'The connection broke off at the start, so the browser sent it again.'), tone: 'warning', stays: true,
            actions: [{ id: 'stop-twin', icon: 'stop', label: tr('codeStudio.runKeepOne', 'Keep only one'), run: () => { going.forEach(stopStudioRun); } }]
        });
    }

    // Nobody can say at the moment whether it runs. Once the list can be read again, this is said.
    function sayRunUnknown(spec, err) {
        const name = spec.name;
        const asked = showNotice({
            text: tr('codeStudio.runStartUnknown', 'Whether {{name}} was started is not known', { name }), detail: tr('codeStudio.runStartUnknownWhy', 'AuraGo does not answer. As soon as it does, this is looked up.'), tone: 'warning', stays: true
        });
        awaitLostStart(err, run => {
            if (asked && asked.isConnected) hideNotice();
            if (run) showRun(run.id);
            else showNotice({ text: tr('codeStudio.runNotStartedNamed', '{{name}} was not started', { name }), detail: tr('codeStudio.runStartLost', 'The connection to AuraGo broke off before that.'), tone: 'danger' });
        });
    }

    // The one a new start ends: of several of one entry the one the deck names. The others were started beside it on purpose.
    function runToReplace(key, { beside, instead }) {
        const run = instead ? findRun(instead.id) : beside ? null : RUN_TARGET.ownRun(studioRuns(), key, (shownRun() || {}).id);
        return RUNS.isActive(run) ? run : null;
    }

    // The new run takes the place of the last one of the same entry. Otherwise every start would leave one more row behind.
    // Those that run beside each other keep their rows, except for the one that was started again. A run of which something
    // may go on stays too: it says what may still hold the port. Its row goes at once, before the server has answered.
    function forgetRunsBefore(run, { beside, instead }) {
        const instance = state;
        studioRuns().filter(old => old.id !== run.id && !RUNS.isActive(old) && !RUNS.mayGoOn(old) && (instead ? old.id === instead.id : !beside && RUNS.sameEntry(old, run.entry))).forEach(old => {
            runsAside().set(old.id, 'forgotten'); // drawn with the new one, which the list does not know yet
            forgetRun(old.id).catch(() => {}).finally(() => { if (isLiveInstance(instance)) runWithInstance(instance, () => takeRunBack(old.id, 'forgotten')); });
        });
    }

    // What the server refuses because of the entry is put right in its dialog.
    function sayRunRefused(spec, err) {
        if (err.code === 'run_unknown') {
            sayRunUnknown(spec, err);
            return;
        }
        const entry = spec.entry ? projectRunEntries().find(other => RUN_ENTRY_MODEL.entryKey(other) === spec.entry) : null;
        const field = RUN_ENTRY_FIELDS[err.code];
        const known = RUN_CODES.codeLabel(err.code, 'run', { name: field === 'dir' ? RUNS.cleanLabel(spec.dir, 200) || tr('codeStudio.workspaceRoot', 'Workspace') : RUNS.programOf(spec) });
        const why = known ? runText(known) : codeText('run', err);
        if (field && entry && entry.kind === 'own') {
            openRunEntryDialog(entry, { field, reason: why });
            return;
        }
        // What no field shows, such as its id, stands in the file.
        const file = err.code === 'invalid_entry' && entry && entry.kind === 'own' ? [{ id: 'run-config', label: tr('codeStudio.runConfigOpen', 'Open file'), run: () => openRunConfig(entry.dir) }] : [];
        showNotice({ text: tr('codeStudio.runNotStartedNamed', '{{name}} was not started', { name: spec.name }), detail: why, tone: 'danger', actions: file });
        if (err.code === 'run_limit') openRunMenu();
    }

    /* ---- Stopping ---- */

    // Tests that run with every save were not asked for, so nobody means them.
    function meantRunsNow() {
        return RUN_TARGET.meantRuns({ runs: studioRuns().filter(run => !runIsQuiet(run)), key: pendingRunChoice() ? '' : runKeyOf(selectedRunEntry()), seen: (shownRun() || {}).id });
    }

    async function stopStudioRun(run) {
        const instance = state;
        try {
            return await stopRun(run.id);
        } catch (err) {
            const name = shownName(run.name);
            if (err.code !== 'workspace_changed' && isLiveInstance(instance)) {
                runWithInstance(instance, () => showNotice({
                    text: LOST.isLost(err) ? tr('codeStudio.runStopUnknown', 'Whether {{name}} was stopped is not known', { name }) : tr('codeStudio.runNotStopped', '{{name}} was not stopped', { name }), detail: codeText('run', err), tone: 'danger'
                }));
            }
            return null;
        }
    }

    // A run first, then a program somebody has started in a shell: { run } or { session }, null when there is nothing to stop.
    function whatStopMeans() {
        const { stop } = meantRunsNow();
        if (stop) return { run: stop };
        return canWrite() && state.runSession && !activeRuns().some(run => run.stopping && !runIsQuiet(run)) ? { session: state.runSession } : null;
    }

    // Whoever clicks twice has ended one program with the first click, and the button means another one now.
    function stopWhatRuns() {
        const target = whatStopMeans();
        if (!target) return null;
        const { run, session } = target;
        const last = state.runStopped;
        if (last && (!run || run.id !== last.id) && performance.now() - last.at < RUN_STOP_REST_MS) {
            state.runStopped = null;
            flashStatus(tr('codeStudio.stopNext', '{{name}} goes on. Stop once more to end it as well.', { name: stopName(target) }), 5000);
            return null;
        }
        if (!run) {
            stopTerminalRun(session);
            return null;
        }
        state.runStopped = { id: run.id, at: performance.now() }; // counts from its end, see below
        return stopStudioRun(run);
    }

    function somethingCanStop() { return !!whatStopMeans(); }

    // With its number only while another program of that name goes on: next to an ended one it says nothing.
    function goingRunName(run) {
        const name = shownName(run.name);
        return activeRuns().some(other => other.id !== run.id && shownName(other.name) === name) ? runName(run) : name;
    }

    function stopName({ run, session }) { return run ? goingRunName(run) : terminalName(session); }

    function stopLabel() {
        const target = whatStopMeans();
        if (!target) return tr('codeStudio.stop', 'Stop');
        return target.run ? tr('codeStudio.stopNamed', 'Stop: {{name}}', { name: stopName(target) }) : tr('codeStudio.stopShell', 'Stop in {{name}} (Ctrl+C)', { name: stopName(target) });
    }

    function whyNotStop() {
        const stops = activeRuns().find(run => run.stopping && !runIsQuiet(run));
        return stops ? tr('codeStudio.stopGoesOn', '{{name}} is being stopped…', { name: runName(stops) }) : tr('codeStudio.nothingRuns', 'Nothing is running');
    }

    on('run-exit', ({ run }) => { if (run && state.runStopped && state.runStopped.id === run.id) state.runStopped.at = performance.now(); });

    async function stopAllRuns() { await Promise.all(activeRuns().filter(run => !run.stopping).map(stopStudioRun)); }

    function runToRestart() {
        const { restart } = meantRunsNow();
        return restart && canStartAgain(restart) ? restart : null;
    }

    function restartLabel() {
        const run = runToRestart();
        return run ? tr('codeStudio.runRestartNamed', 'Restart: {{name}}', { name: RUNS.isActive(run) ? goingRunName(run) : runName(run) }) : tr('codeStudio.runRestart', 'Restart');
    }

    registerStudioCommands('run', [
        ['run-pick', () => tr('codeStudio.runPick', 'Choose what to run…'), { icon: 'run', run: () => openRunMenu() }],
        ['run-restart', () => restartLabel(), { icon: 'restart', writes: true, why: () => tr('codeStudio.runNothingShown', 'No program was started'), when: () => !!runToRestart(), run: () => startAgain(runToRestart()) }],
        ['run-stop-all', () => tr('codeStudio.runStopAll', 'Stop all'), { icon: 'stop', why: () => tr('codeStudio.nothingRuns', 'Nothing is running'), when: () => activeRuns().some(run => !run.stopping), run: () => stopAllRuns() }]
    ]);

    /* ---- Actions of a run ---- */

    function entryOfRun(run) { return projectRunEntries().find(entry => RUN_ENTRY_MODEL.entryKey(entry) === run.entry) || null; }

    // The entry as it is now, or the same command once more when there is no entry (any more). Of those that may run beside each
    // other only this one is started again.
    async function startAgain(run, { beside = false } = {}) {
        const instance = state;
        const entry = entryOfRun(run);
        if (entry) return runEntry(entry, { fresh: beside, instead: entry.again === 'parallel' && !beside ? run : null });
        const ask = requestsOf(instance);
        const command = Array.isArray(run.argv) && run.argv.length ? { argv: run.argv } : { command: run.command };
        return onceOnTheWay(run.entry || run.id, async () => {
            if (!await saveForRun(instance, saveAllFiles) || !stillMayRun(instance, ask)) return null;
            return runWithInstance(instance, () => launchRun({ name: run.name, kind: run.kind, ...command, dir: codeStudioDesktopPath(run.cwd), entry: run.entry || undefined }, { fresh: beside, instead: run.entry || beside ? null : run }));
        });
    }

    // Clones and tests are started by their own views. The server tells only the names of the environment, so without the
    // entry nobody knows its values.
    function canStartAgain(run) {
        return canWrite() && !['clone', 'test'].includes(run.kind) && (!!entryOfRun(run) || !(run.env_names && run.env_names.length));
    }

    // The field of the dialog that a refusal is about.
    const RUN_ENTRY_FIELDS = { invalid_command: 'command', invalid_cwd: 'dir', cwd_not_found: 'dir', invalid_env: 'env' };

    // What is not possible is no button, see runActions().
    const RUN_ACTIONS = {
        stop: stopStudioRun, 'stop-again': stopStudioRun, again: startAgain, retry: startAgain, anyway: startBesideRest, 'end-rest': stopStudioRun, tools: showWhatIsMissing,
        fix: fixFailedRun, debug: debugRun,
        entry: run => openRunEntryDialog(entryOfRun(run), { field: RUN_ENTRY_FIELDS[run.reason_code], reason: runText(viewOfRun(run).word) }),
        reconnect: () => (workspaceIsLost() ? runCommand('workspace-reconnect') : refreshRuns())
    };

    // A failed test is fixed by its name, in the view of the tests.
    function canFixRun(run) { return !['clone', 'test'].includes(run.kind) && aiState('agent').available; }

    function runActions(run) {
        const possible = { again: canStartAgain, retry: canStartAgain, anyway: canStartAgain, 'end-rest': () => canWrite(), fix: canFixRun, debug: canDebugRun, tools: () => canWrite() && canSetUpTools(), entry: () => canWrite() && canEditEntry(entryOfRun(run)) };
        return viewOfRun(run).actions.filter(id => Object.hasOwn(RUN_ACTIONS, id) && (!Object.hasOwn(possible, id) || possible[id](run)));
    }

    // The values of variables whose name says that they are secret. DB_PASS and SENTRY_DSN are too short for the rule of all texts.
    function secretsOfEntry(entry) {
        return Object.entries(entry && entry.env || {}).filter(([name, value]) => String(value).length >= 4 && (DEBUG_VALUES.isSecretName(name) || /(?:^|_)(?:PASS|PW|PIN|KEY|AUTH|DSN|SALT|CREDS?)$/i.test(name)))
            .map(([, value]) => String(value)).sort((a, b) => b.length - a.length);
    }

    // Aura gets the end of the output, never a guess: "it has printed nothing" would send her looking in the wrong place.
    async function fixFailedRun(run) {
        const instance = state;
        const here = sameWorkspace(instance);
        const lock = `${instance.workspaceId}|fix|${run.id}`;
        if (runsOnTheirWay.has(lock)) return false;
        runsOnTheirWay.add(lock);
        const output = await wholeRunOutput(run).finally(() => runsOnTheirWay.delete(lock));
        if (!here()) return false;
        return runWithInstance(instance, () => {
            if (output !== null) return fixRun({ command: runCommandText(run), cwd: projectPath(codeStudioDesktopPath(run.cwd)), exitCode: run.exit_code, output, secrets: secretsOfEntry(entryOfRun(run)) });
            flashStatus(tr('codeStudio.runOutputNotHere', 'The output could not be read completely, so Aura was not asked.'), 6000);
            return false;
        });
    }

    // The bar takes the place of the sentence below the output. A program nobody knows is looked up in the list of all tools.
    async function showWhatIsMissing(run) {
        const instance = state;
        const here = sameWorkspace(instance);
        const [output] = await Promise.all([wholeRunOutput(run), workspaceTools().catch(() => null)]);
        if (here()) runWithInstance(instance, () => offerWhatIsMissing(run, output || ''));
    }

    function offerWhatIsMissing(run, output) {
        const program = RUN_START.missingProgram(run, output);
        const tool = TOOLS_MODEL.toolOfProgram(program);
        const project = projectOfPath(projectPath(codeStudioDesktopPath(run.cwd), 'x'));
        const packages = TOOLS_MODEL.packagesOfMissing(project, runCommandText(run), program);
        if (tool && hasTool(tool) !== true) showMissingInRun(run, { tool, project });
        else if (program === 'python') sayPythonName(run);
        else if (packages) showMissingInRun(run, { packages, project });
        else showTools();
    }

    // Many systems have no "python", only a python3.
    function pythonNameText() { return tr('codeStudio.toolPythonName', 'Python is called “python3” here. There is no program “python”.'); }

    function sayPythonName(run) {
        const entry = entryOfRun(run);
        if (canWrite() && canEditEntry(entry)) openRunEntryDialog(entry, { field: 'command', reason: pythonNameText() });
        else showNotice({ text: pythonNameText(), tone: 'warning' });
    }

    function doRunAction(id, run) { return Object.hasOwn(RUN_ACTIONS, id) ? RUN_ACTIONS[id](run) : null; }
