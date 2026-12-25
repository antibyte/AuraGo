    // Starting, restarting and stopping: what the run button, F5, Shift+F5 and the start page do. For the other parts:
    //   runEntry(entry, { fresh, reveal })   saves everything and starts the entry. When it runs already it is started again;
    //                                        with fresh, or when the entry says so (again: "parallel"), another one is started
    //                                        beside it. reveal: false leaves the terminal view as it is. Resolves with the run,
    //                                        or with null when nothing was started; what went wrong has been said by then
    //   launchRun(spec, { fresh, reveal, instead })   the same for something that is no entry, such as an installation; spec as
    //                                        for startRun() in runs.js. Nothing is saved. instead: the run whose place it takes
    //   stopStudioRun(run)                   asks for the end and says when that fails
    //   runToStop()                          the run "Stop" means, or null
    //   doRunAction(id, run)                 carries out an action of runView(), see run-model.js
    // Nothing here writes into a shell: a run belongs to the server and lives on without this window.
    //
    // Every start takes the same way, whoever asks for it: save, ask about an entry that came with the project and about a
    // long calculation (run-ask.js), set up missing packages (missing-bar.js), end the old one, start the new one.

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
        const ask = requestsOf(instance);
        const key = RUN_ENTRY_MODEL.entryKey(entry);
        return onceOnTheWay(key, async () => {
            const typed = entry.kind === 'own' && runConfigIsTyped(entry.dir);
            if (!await saveForRun(instance, saveAllFiles) || !stillMayRun(instance, ask)) return null;
            // What was just saved is what the user wants to start, not what the file said before.
            if (typed) await runWithInstance(instance, () => refreshProjects({ wait: true }));
            if (!stillMayRun(instance, ask)) return null;
            return runWithInstance(instance, () => {
                const now = typed ? projectRunEntries().find(other => RUN_ENTRY_MODEL.entryKey(other) === key) : entry;
                if (now) return launchRun(specOfEntry(now), { fresh: fresh || now.again === 'parallel', reveal, instead });
                sayEntryGone(entry);
                return null;
            });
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

    // The file is saved with its save actions, which may change the text that gets run.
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
            if ((tab.modified || tab.pendingSave) && !await saveForRun(instance, () => saveTabWithActions(instance, tab), [tab])) return null;
            // Which folder the file is run in depends on its project.
            if (!runWithInstance(instance, projectsAreRead)) await runWithInstance(instance, () => refreshProjects({ wait: true }));
            if (!stillMayRun(instance, ask) || !instance.openTabs.includes(tab) || tab.path !== path) return null;
            return runWithInstance(instance, () => {
                const spec = currentFileRun(tab);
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

    // packages: false once the user has seen what is missing. Everything has been asked by then.
    async function launchRun({ own, ...spec }, { fresh = false, reveal = true, instead = null, packages = true } = {}) {
        const instance = state;
        const ask = requestsOf(instance);
        let beside = fresh;
        if (!await mayStart({ ...spec, own }) || !stillMayRun(instance, ask)) return null;
        // Right after the page was opened nobody knows yet what runs already.
        if (!runWithInstance(instance, runBook).read) await runWithInstance(instance, refreshRuns);
        await runSignIsPainted();
        if (!stillMayRun(instance, ask)) return null;
        let old = runWithInstance(instance, () => runToReplace(spec.entry, { beside, instead }));
        if (old && packages && RUN_START.looksLikeWork(old, runsNow(), runWithInstance(instance, () => portsOfRun(old.id)))) {
            const answer = await runWithInstance(instance, () => askAboutLongRun(old));
            if (answer === 'cancel' || !stillMayRun(instance, ask)) return null;
            if (answer === 'beside') [beside, instead, old] = [true, null, null];
        }
        return runWithInstance(instance, async () => {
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
                    if (!run.stopping) await ask(() => stopRun(run.id));
                    const ended = await ask(() => runEnded(run.id));
                    // A second one beside what is left would only find its port taken.
                    if (ended && RUNS.isActive(ended)) {
                        if (screen) screen.discard();
                        runWithInstance(instance, () => {
                            takeRunBack(ended.id, 'replaced');
                            if (reveal) showRun(ended.id);
                        });
                        return null;
                    }
                }
                return await ask(() => startRun({ ...spec, ...(screen ? screen.size() : {}) }, {
                    first: started => {
                        if (screen) screen.take(started);
                        if (started.state !== 'failed') forgetRunsBefore(started, { beside, instead });
                    }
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

    // The one a new start ends: of several of one entry the one that is looked at, else the newest. The others were started
    // beside it on purpose.
    function runToReplace(key, { beside, instead }) {
        const active = activeRuns();
        if (instead) return active.find(run => run.id === instead.id) || null;
        const same = beside || !key ? [] : active.filter(run => RUNS.sameEntry(run, key));
        const shown = shownRun();
        return same.find(run => shown && run.id === shown.id) || same[0] || null;
    }

    // The new run takes the place of the last one of the same entry. Otherwise every start would leave one more row behind.
    // Those that run beside each other keep their rows, except for the one that was started again. A run of which something
    // is left stays too: it says what may still hold the port. Its row goes at once, before the server has answered.
    function forgetRunsBefore(run, { beside, instead }) {
        const instance = state;
        studioRuns().filter(old => old.id !== run.id && !RUNS.isActive(old) && !RUNS.isIncomplete(old) && (instead ? old.id === instead.id : !beside && RUNS.sameEntry(old, run.entry))).forEach(old => {
            runsAside().set(old.id, 'forgotten'); // drawn with the new one, which the list does not know yet
            forgetRun(old.id).catch(() => {}).finally(() => { if (isLiveInstance(instance)) runWithInstance(instance, () => takeRunBack(old.id, 'forgotten')); });
        });
    }

    // What the server refuses because of the entry is put right in its dialog.
    function sayRunRefused(spec, err) {
        const entry = spec.entry ? projectRunEntries().find(other => RUN_ENTRY_MODEL.entryKey(other) === spec.entry) : null;
        const field = RUN_ENTRY_FIELDS[err.code];
        const known = RUN_CODES.codeLabel(err.code, 'run', { name: field === 'dir' ? RUNS.cleanLabel(spec.dir, 200) || tr('codeStudio.workspaceRoot', 'Workspace') : RUNS.programOf(spec) });
        const why = known ? runText(known) : codeText('run', err);
        if (field && entry && entry.kind === 'own') {
            openRunEntryDialog(entry, { field, reason: why });
            return;
        }
        showNotice({ text: tr('codeStudio.runNotStartedNamed', '{{name}} was not started', { name: spec.name }), detail: why, tone: 'danger' });
        if (err.code === 'run_limit') openRunMenu();
    }

    /* ---- Stopping ---- */

    // The run on the screen, else one of the chosen entry, else the newest.
    function runToStop() {
        const active = activeRuns().filter(run => !run.stopping);
        const shown = shownRun();
        return active.find(run => shown && run.id === shown.id) || active.find(run => RUNS.sameEntry(run, runKeyOf(selectedRunEntry()))) || active[0] || null;
    }

    async function stopStudioRun(run) {
        const instance = state;
        try {
            return await stopRun(run.id);
        } catch (err) {
            if (err.code !== 'workspace_changed' && isLiveInstance(instance)) runWithInstance(instance, () => showNotice({ text: tr('codeStudio.runNotStopped', '{{name}} was not stopped', { name: RUNS.cleanLabel(run.name) }), detail: codeText('run', err), tone: 'danger' }));
            return null;
        }
    }

    // A run first, then a program somebody has started in a shell.
    function stopWhatRuns() {
        const run = runToStop();
        if (run) return stopStudioRun(run);
        stopTerminalRun();
        return null;
    }

    function somethingCanStop() { return !!runToStop() || (canWrite() && !!state.runSession); }

    function stopLabel() {
        const run = runToStop();
        if (run) return tr('codeStudio.stopNamed', 'Stop: {{name}}', { name: RUNS.cleanLabel(run.name) });
        return state.runSession ? tr('codeStudio.stopRun', 'Stop (Ctrl+C in the terminal)') : tr('codeStudio.stop', 'Stop');
    }

    async function stopAllRuns() { await Promise.all(activeRuns().filter(run => !run.stopping).map(stopStudioRun)); }

    // The run "Restart" means: what is on the screen, over or not, else what "Stop" means.
    function runToRestart() {
        const run = shownRun() || runToStop();
        return run && !run.stopping && canStartAgain(run) ? run : null;
    }

    registerStudioCommands('run', [
        ['run-pick', () => tr('codeStudio.runPick', 'Choose what to run…'), { icon: 'run', run: () => openRunMenu() }],
        ['run-restart', () => tr('codeStudio.runRestart', 'Restart'), { icon: 'restart', writes: true, why: () => tr('codeStudio.runNothingShown', 'No program was started'), when: () => !!runToRestart(), run: () => startAgain(runToRestart()) }],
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
    const RUN_ENTRY_FIELDS = { invalid_command: 'command', invalid_cwd: 'dir', cwd_not_found: 'dir', invalid_env: 'env', invalid_entry: 'name', invalid_kind: 'name' };

    // What is not possible is no button, see runActions().
    const RUN_ACTIONS = {
        stop: stopStudioRun, 'stop-again': stopStudioRun, again: startAgain, retry: startAgain, tools: showWhatIsMissing,
        fix: fixFailedRun,
        entry: run => openRunEntryDialog(entryOfRun(run), { field: RUN_ENTRY_FIELDS[run.reason_code], reason: runText(viewOfRun(run).word) }),
        reconnect: () => (workspaceIsLost() ? runCommand('workspace-reconnect') : refreshRuns())
    };

    // A failed test is fixed by its name, in the view of the tests.
    function canFixRun(run) { return !['clone', 'test'].includes(run.kind) && aiState('agent').available; }

    function runActions(run) {
        const possible = { again: canStartAgain, retry: canStartAgain, fix: canFixRun, tools: () => canWrite() && canSetUpTools(), entry: () => canWrite() && canEditEntry(entryOfRun(run)) };
        return viewOfRun(run).actions.filter(id => Object.hasOwn(RUN_ACTIONS, id) && (!Object.hasOwn(possible, id) || possible[id](run)));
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
            if (output !== null) return fixRun({ command: runCommandText(run), cwd: projectPath(codeStudioDesktopPath(run.cwd)), exitCode: run.exit_code, output });
            flashStatus(tr('codeStudio.runOutputNotHere', 'The output could not be read completely, so Aura was not asked.'), 6000);
            return false;
        });
    }

    // The bar takes the place of the sentence below the output. A program nobody knows is looked up in the list of all tools.
    async function showWhatIsMissing(run) {
        const instance = state;
        const here = sameWorkspace(instance);
        const output = await wholeRunOutput(run);
        if (here()) runWithInstance(instance, () => offerWhatIsMissing(run, output || ''));
    }

    function offerWhatIsMissing(run, output) {
        const program = RUN_START.missingProgram(run, output);
        const tool = TOOLS_MODEL.toolOfProgram(program);
        const project = projectOfPath(projectPath(codeStudioDesktopPath(run.cwd), 'x'));
        const packages = TOOLS_MODEL.missingPackages(project);
        if (tool && hasTool(tool) !== true) showMissingInRun(run, { tool, project });
        else if (packages) showMissingInRun(run, { packages, project });
        else showTools();
    }

    function doRunAction(id, run) { return Object.hasOwn(RUN_ACTIONS, id) ? RUN_ACTIONS[id](run) : null; }
