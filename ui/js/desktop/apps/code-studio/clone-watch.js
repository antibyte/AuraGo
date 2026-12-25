    // Clones that go on, whoever has started them: a clone is a run of the workspace, so it lives without the dialog, survives a
    // reload of the page and is in the list of every window. For clone-form.js:
    //   startClone({ url, dir, branch })   sends it and resolves with the run
    //   watchClone(run)                    reads what Git says: { run, progress, draft }, see createProgress() in clone-model.js.
    //                                      draft is what stood in the form
    //   cloneWatches()                     all of them, by the id of the run
    //   cloneInto(dir)                     the clone that is filling this folder, or null
    //   cloneName(run)                     the name of its folder
    //   sayCloneFailed(name, failure, draft)   for a clone that ends while its form is not to be seen
    // The status bar shows it, and its end is said once: in the window that has started it, else in the first one.

    const CLONE_DRAW_MS = 150;
    const CLONE_LAST_WORDS_MS = 4000;    // for the end of the output, after the list has said that the run is over
    const cloneStarters = new Map();     // id of the run and of the window

    async function startClone({ url, dir, branch }) {
        const instance = state;
        const { workspaceId } = instance;
        const ask = requestsOf(instance);
        const known = new Set(studioRuns().map(run => run.id));
        const take = run => {
            rememberOurRun(run.id);
            cloneStarters.set(run.id, instance.windowId);
            const known = { ...run, dir: codeStudioDesktopPath(run.dir || dir) };
            takeRun(workspaceId, known);
            return known;
        };
        try {
            return take(await ask(() => api('/api/code-studio/clone', { method: 'POST', body: JSON.stringify({ url, dir, branch }) })));
        } catch (err) {
            // It goes on in the workspace the window has left, and is found there when somebody comes back.
            if (err.sent && err.answer && err.answer.id) take(err.answer);
            if (!LOST.isLost(err) || !ask.here()) throw err;
            // The answer got lost on its way. The list knows whether the clone runs, or has ended meanwhile.
            const isMine = one => one.kind === 'clone' && !known.has(one.id) && codeStudioDesktopPath(one.dir || '') === dir;
            const run = await lookForLostClone(ask, instance, isMine);
            if (!run) throw err;
            return take(run);
        }
    }

    async function lookForLostClone(ask, instance, isMine) {
        for (const wait of RUNS_LOST_LOOKS_MS) {
            await new Promise(resolve => setTimeout(resolve, wait));
            await ask(refreshRuns);
            const run = runWithInstance(instance, () => studioRuns().find(isMine));
            if (run) return run;
        }
        return null;
    }

    function cloneWatches() { return state.cloneWatches || (state.cloneWatches = new Map()); }

    function cloneInto(dir) { return activeRuns().find(run => run.kind === 'clone' && codeStudioDesktopPath(run.dir || '') === dir) || null; }

    // argv of a clone is [sh, -c, script, git clone, address, folder], see startCodeStudioClone on the server. An address with a
    // password never gets there.
    function cloneAddress(run) { return Array.isArray(run.argv) && run.argv.length === 6 ? String(run.argv[4]) : ''; }

    function cloneName(run) { return RUNS.cleanLabel(baseName(String(run.dir || '')) || CLONE.readAddress(cloneAddress(run)).name || run.name, 60); }

    // For every run that comes into the window, see changeRuns() in runs.js. The server calls a clone "Clone orbit", and what it
    // starts is a script around Git. The list shows what somebody would type.
    function nameCloneRun(run) {
        if (run.kind !== 'clone') return run;
        const words = [cloneAddress(run), codeStudioDesktopPath(run.dir || '')].filter(Boolean);
        return {
            ...run, name: tr('codeStudio.cloneRunName', 'Clone {{name}}', { name: cloneName({ ...run, name: '' }) || 'Git' }),
            command: ['git clone', ...words.map(word => (/^[\w./@%+=:,~-]+$/.test(word) ? word : RUNS.shellQuote(word)))].join(' ')
        };
    }

    function watchClone(run) {
        const known = cloneWatches().get(run.id);
        if (known) return known;
        const decoder = new TextDecoder();
        const progress = CLONE.createProgress();
        const watch = { id: run.id, progress, draft: null, stream: null };
        watch.heard = new Promise(done => { watch.done = done; });
        watch.stream = openRunStream(run, {
            onBytes: bytes => {
                progress.write(decoder.decode(bytes, { stream: true }));
                drawClonesSoon();
            },
            onGap: () => progress.gap(),
            onRun: drawClonesSoon,
            onExit: () => {
                progress.end();
                watch.done();
            },
            onPhase: phase => { if (['gone', 'refused', 'signed-out'].includes(phase)) watch.done(); }
        });
        cloneWatches().set(run.id, watch);
        return watch;
    }

    function drawClonesSoon() {
        const instance = state;
        if (instance.cloneDrawing) return;
        instance.cloneDrawing = setTimeout(bindInstance(instance, () => {
            state.cloneDrawing = 0;
            drawClones();
        }), CLONE_DRAW_MS);
    }

    function drawClones() {
        const form = cloneFormShown();
        if (form && form.runId) form.refresh();
        const item = cloneStatusItem();
        const text = item ? item.text : '';
        if (text === state.cloneStatus) return;
        state.cloneStatus = text;
        renderStatus();
    }

    // The form of the open dialog, when it is the one that is chosen there.
    function cloneFormShown() {
        const { projectDialog: dialog } = state;
        const form = dialog && dialog.forms.get(PROJECT_CLONE);
        return form && dialog.form === form ? form : null;
    }

    /* ---- The status bar ---- */

    function cloneStatusItem() {
        const run = activeRuns().find(other => other.kind === 'clone');
        if (!run) return null;
        const watch = cloneWatches().get(run.id);
        const view = watch ? watch.progress.view() : CLONE.createProgress().view();
        const step = run.stopping ? tr('codeStudio.cloneStopping', 'Stopping…') : runText(CLONE.stepLabel(view, formatBytes));
        const name = cloneName(run);
        return {
            icon: 'clone', text: `${name}: ${step}`, short: view.percent === null ? name : `${formatNumber(view.percent)} %`, className: 'cs-status-clone',
            title: tr('codeStudio.cloneRunning', 'Cloning {{name}}', { name }), run: () => openProjectDialog({ clone: true, run: run.id })
        };
    }

    registerStatusItem({ id: 'clone', side: 'left', order: 55, render: cloneStatusItem });

    on('runs', () => {
        if (canWrite()) activeRuns().filter(run => run.kind === 'clone').forEach(watchClone);
        const { projectDialog: dialog } = state;
        // It can disappear from the list without an end, when AuraGo was started anew.
        const form = dialog && dialog.forms.get(PROJECT_CLONE);
        if (form && form.runId && !findRun(form.runId)) form.backWith(null);
        drawClones();
    });

    /* ---- The end ---- */

    // What a refused or failed clone leaves for the form: { code, text, output, address, folder }.
    function cloneFailure(run, watch) {
        const code = run.reason_code || 'clone_failed';
        const dir = codeStudioDesktopPath(run.dir || '');
        const left = CLONE.hasLeftover(run) ? tr('codeStudio.cloneLeft', 'A part of it can still be in {{folder}}. Clone into this folder again, or delete it.', { folder: dir }) : '';
        const said = RUN_CODES.codeLabel(code, 'clone') ? codeText('clone', code) : runText(viewOfRun(run).word);
        return { code, text: [said, left].filter(Boolean).join(' '), output: watch ? watch.progress.view().lines.join('\n') : '', address: cloneAddress(run), folder: dir };
    }

    function cloneIsDone(run) { return run.state === 'exited' && run.exit_code === 0; }

    function sayCloneFailed(name, failure, draft) {
        showNotice({
            text: tr('codeStudio.cloneNotDone', '{{name}} was not cloned', { name }), detail: failure.text, tone: 'danger', stays: true,
            actions: [{ id: 'clone-form', label: tr('codeStudio.projectBack', 'Back to the form'), run: () => {
                projectDraft().clone = { ...draft, failed: failure };
                openProjectDialog({ clone: true });
            } }]
        });
    }

    function speaksForClone(run) {
        const windows = windowsOnWorkspace(state.workspaceId);
        return runIsOurs(run.id) && state === (windows.find(instance => instance.windowId === cloneStarters.get(run.id)) || windows[0]);
    }

    on('run-exit', ({ run }) => { if (run && run.kind === 'clone') cloneHasEnded(run); });

    async function cloneHasEnded(run) {
        const instance = state;
        const here = sameWorkspace(instance);
        const watch = cloneWatches().get(run.id);
        // The list can say it before the last lines are here, and those hold the reason.
        if (watch) await Promise.race([watch.heard, new Promise(done => { setTimeout(done, CLONE_LAST_WORDS_MS); })]);
        if (!isLiveInstance(instance)) return;
        runWithInstance(instance, () => {
            if (watch) {
                watch.stream.close();
                cloneWatches().delete(run.id);
            }
            if (!here()) return;
            drawClones();
            const { projectDialog: dialog } = state;
            const form = dialog && dialog.forms.get(PROJECT_CLONE);
            const seen = !!form && form.runId === run.id && dialog.form === form;
            if (cloneIsDone(run)) {
                if (form && form.runId === run.id) {
                    form.reset();
                    if (seen) dialog.close();
                }
                if (seen || speaksForClone(run)) openClonedProject(run, { quiet: !seen, address: cloneAddress(run) });
                return;
            }
            const failure = cloneFailure(run, watch);
            if (form && form.runId === run.id) form.backWith(failure);
            // Stopping it was their own wish. The form comes back with what stood in it.
            else if (run.reason_code !== 'clone_stopped' && speaksForClone(run)) {
                sayCloneFailed(cloneName(run), failure, watch && watch.draft || { ...newCloneDraft(), address: failure.address, folder: failure.folder });
            }
        });
    }

    setRunNotice('clone', run => {
        const name = cloneName(run);
        return cloneIsDone(run) ? { title: tr('codeStudio.nextCloned', '{{name}} is cloned.', { name }), message: tr('codeStudio.cloneDoneNotice', 'You can open it in Code Studio.') }
            : { title: tr('codeStudio.cloneNotDone', '{{name}} was not cloned', { name }), message: cloneFailure(run, null).text };
    });
