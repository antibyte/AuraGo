    // Starting, restarting and stopping: what the run button, F5, Shift+F5 and the start page do. For the other parts:
    //   runEntry(entry, { fresh, reveal })   saves everything and starts the entry. When it runs already it is started again,
    //                                        with fresh another one is started beside it. reveal: false leaves the terminal
    //                                        view as it is. Resolves with the run, or with null when nothing was started; what
    //                                        went wrong has been said by then
    //   launchRun(spec, { fresh, reveal })   the same for something that is no entry, such as an installation; spec as for
    //                                        startRun() in runs.js. Nothing is saved
    //   stopStudioRun(run)                   asks for the end and says when that fails
    //   runToStop()                          the run "Stop" means, or null
    //   doRunAction(id, run)                 carries out an action of runView(), see run-model.js
    // Nothing here writes into a shell: a run belongs to the server and lives on without this window.

    const runsOnTheirWay = new Set();   // workspace and entry between the click and the answer, so a double click starts once

    async function runEntry(entry, { fresh = false, reveal = true } = {}) {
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
        return onceOnTheWay(RUN_ENTRY_MODEL.entryKey(entry), async () => {
            if (!await saveAllFiles() || !ask.here() || !canWrite(instance)) return null;
            return runWithInstance(instance, () => launchRun({
                name: runEntryLabel(entry), kind: 'run', command: entry.command, dir: entry.cwd === undefined ? entry.dir : entry.cwd, env: entry.env, entry: RUN_ENTRY_MODEL.entryKey(entry)
            }, { fresh, reveal }));
        });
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
            if ((tab.modified || tab.pendingSave) && !await saveTabWithActions(instance, tab)) return null;
            // Which folder the file is run in depends on its project.
            if (!runWithInstance(instance, projectsAreRead)) await runWithInstance(instance, () => refreshProjects({ wait: true }));
            if (!ask.here() || !canWrite(instance) || !instance.openTabs.includes(tab) || tab.path !== path || tab.modified) return null;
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

    async function launchRun(spec, { fresh = false, reveal = true } = {}) {
        const instance = state;
        const ask = requestsOf(instance);
        const old = fresh || !spec.entry ? [] : activeRuns().filter(run => RUNS.sameEntry(run, spec.entry));
        const screen = reveal ? prepareRunScreen(spec.name) : null;
        try {
            for (const run of old) {
                if (!run.stopping) await ask(() => stopRun(run.id));
                const ended = await ask(() => runEnded(run.id));
                // A second one beside what is left would only find its port taken.
                if (ended && RUNS.isActive(ended)) {
                    if (screen) screen.discard();
                    runWithInstance(instance, () => { if (reveal) showRun(ended.id); });
                    return null;
                }
            }
            const run = await ask(() => startRun({ ...spec, ...(screen ? screen.size() : {}) }, { first: started => { if (screen) screen.take(started); } }));
            if (!fresh && run.state !== 'failed') runWithInstance(instance, () => forgetRunsBefore(run));
            return run;
        } catch (err) {
            if (screen) screen.discard();
            if (err.code !== 'workspace_changed') runWithInstance(instance, () => { if (isLiveInstance(instance)) sayRunRefused(spec, err); });
            return null;
        }
    }

    // The new run takes the place of the last one of the same entry. Otherwise every start would leave one more row behind.
    function forgetRunsBefore(run) {
        studioRuns().filter(old => old.id !== run.id && !RUNS.isActive(old) && RUNS.sameEntry(old, run.entry)).forEach(old => {
            forgetRun(old.id).catch(() => { /* Then its row stays. */ });
        });
    }

    function sayRunRefused(spec, err) {
        showNotice({ text: tr('codeStudio.runNotStartedNamed', '{{name}} was not started', { name: spec.name }), detail: codeText('run', err), tone: 'danger' });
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

    // The entry as it is now, or the same command once more when there is no entry (any more).
    async function startAgain(run) {
        const instance = state;
        const entry = entryOfRun(run);
        if (entry) return runEntry(entry);
        const ask = requestsOf(instance);
        const command = Array.isArray(run.argv) && run.argv.length ? { argv: run.argv } : { command: run.command };
        if (!await saveAllFiles() || !ask.here() || !canWrite(instance)) return null;
        return runWithInstance(instance, () => launchRun({ name: run.name, kind: run.kind, ...command, dir: codeStudioDesktopPath(run.cwd), entry: run.entry || undefined }));
    }

    // Clones and tests are started by their own views. The server tells only the names of the environment, so without the
    // entry nobody knows its values.
    function canStartAgain(run) {
        return canWrite() && !['clone', 'test'].includes(run.kind) && (!!entryOfRun(run) || !(run.env_names && run.env_names.length));
    }

    // Actions that belong to another part and are not here are no buttons, see runActions().
    const RUN_ACTIONS = {
        stop: stopStudioRun, 'stop-again': stopStudioRun, again: startAgain, retry: startAgain,
        reconnect: () => (workspaceIsLost() ? runCommand('workspace-reconnect') : refreshRuns())
    };

    function runActions(run) {
        return viewOfRun(run).actions.filter(id => Object.hasOwn(RUN_ACTIONS, id) && (!['again', 'retry'].includes(id) || canStartAgain(run)));
    }

    function doRunAction(id, run) { return Object.hasOwn(RUN_ACTIONS, id) ? RUN_ACTIONS[id](run) : null; }

    /* ---- The group in the deck ---- */

    function deckRunMarkup() {
        return `<div class="cs-run" role="group" aria-label="${esc(tr('desktop.menu_run', 'Run'))}">
                <button type="button" class="cs-run-entry" data-run-entry aria-haspopup="menu"><span class="cs-run-badge"></span><span class="cs-run-label"></span>${csIcon('chevron-down', 12)}</button>
                <button type="button" class="cs-run-start" data-action="run"></button>
                <button type="button" class="cs-run-stop" data-action="stop">${csIcon('stop', 14)}</button>
            </div>`;
    }

    // group: the element of deckRunMarkup().
    function wireDeckRun(group) {
        const click = (selector, fn) => {
            const button = group.querySelector(selector);
            button.addEventListener('click', bind(() => fn(button)));
        };
        click('[data-action="run"]', () => runCommand('run-entry'));
        click('[data-action="stop"]', () => runCommand('stop-run'));
        click('[data-run-entry]', openRunMenu);
    }

    function openRunMenu(button = state.deck.element.querySelector('[data-run-entry]')) {
        return openMenu(button, runEntryMenu, { label: tr('codeStudio.runWhat', 'Run'), minWidth: 240 });
    }

    // Called after every step, so it writes only what is different.
    function renderDeckRun(group, ready) {
        const entry = selectedRunEntry();
        const label = runEntryLabel(entry);
        const run = newestRunOf(entry);
        const running = RUNS.isActive(run);
        const button = group.querySelector('[data-run-entry]');
        const badge = button.querySelector('.cs-run-badge');
        const sign = state.runStarting ? 'loading' : running ? (runsTrouble() ? 'unknown' : 'running') : runEntrySign(entry) || 'file';
        if (badge.dataset.sign !== sign) {
            badge.dataset.sign = sign;
            const signs = { loading: '<span class="cs-loader"></span>', running: '<span class="cs-run-dot"></span>', unknown: csIcon('warning', 14), file: csIcon('run-file', 14) };
            badge.innerHTML = Object.hasOwn(signs, sign) ? signs[sign] : fileBadge(sign);
        }
        setText(button.querySelector('.cs-run-label'), label);
        const choose = [tr('codeStudio.runChoose', 'Choose what to run: {{name}}', { name: label }), run ? runText(viewOfRun(run).word) : ''].filter(Boolean).join('\n');
        button.disabled = !ready;
        setAttribute(button, 'title', choose);
        setAttribute(button, 'aria-label', choose);
        const start = group.querySelector('[data-action="run"]');
        start.disabled = !ready || !!state.runStarting || !commandAvailable('run-entry');
        setIcon(start, running ? 'restart' : 'run', 14);
        setAttribute(start, 'title', titleWithReason(commandTitle('run-entry'), 'run-entry'));
        setAttribute(start, 'aria-label', commandLabel('run-entry'));
        const stop = group.querySelector('[data-action="stop"]');
        stop.hidden = !activeRuns().length;
        stop.disabled = !runToStop();
        setAttribute(stop, 'title', commandTitle('stop-run'));
        setAttribute(stop, 'aria-label', commandLabel('stop-run'));
    }

    // What decides about the width of the group, for fitDeck().
    function deckRunText(group) { return Array.from(group.children, child => (child.hidden ? '' : child.textContent || '+')).join('/'); }

    function runEntryMenu() {
        const selected = selectedRunEntry();
        const tab = activeTab();
        const item = entry => ({
            type: 'radio', label: runEntryLabel(entry), checked: entry === selected, run: () => selectRunEntry(entry),
            badge: entry !== CURRENT_FILE_ENTRY ? runEntrySign(entry) : isSourceTab(tab) ? tab.path : '', icon: 'run-file',
            detail: entry !== CURRENT_FILE_ENTRY ? RUNS.cleanLabel(entry.command, 200) : isSourceTab(tab) ? baseName(tab.path) : ''
        });
        return [
            { header: tr('codeStudio.runWhat', 'Run') }, ...runEntries().map(item), { type: 'separator' },
            ...commandMenu(['?stop-run', '?run-stop-all', 'run-checks', 'new-terminal', '-', 'run-new-entry', 'run-edit-config'])
        ];
    }

    on('runs', () => {
        renderDeckState();
        renderWindowMenus();
    });
