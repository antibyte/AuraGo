    // Renewing the container of the local workspace with a newer image. Everything outside of /workspace is lost with the old
    // one, so it happens only when the user asks for it and has read what that means. For the other parts:
    //   canRenewWorkspace()    a newer image waits on this computer. Without one there is no button: loading gigabytes only to
    //                          hear that nothing is newer helps nobody
    //   askToRenewWorkspace()  the question, and the start of it
    //   workspaceRenewal()     the job of the server while it runs, else null
    //   noteRenewal(job)       container-start.js tells what GET /status says about it. A job another page has started is
    //                          followed as well
    // The job belongs to the server and goes on without this page. While the old container ends, container-start.js says in every
    // window what is happening; afterwards the windows go on by themselves.

    const RENEWAL = window.CodeStudioContainerUpdate;
    const renewal = { job: null, following: false, asked: false };   // One for all windows, because there is one local workspace.

    function canRenewWorkspace(instance = state) { return !workspaceIsRemote(instance) && !!instance.containerInfo && instance.containerInfo.update_available === true; }

    function workspaceRenewal() { return CONTAINER_MODEL.jobRuns(renewal.job) ? renewal.job : null; }

    function localWindows() { return Array.from(instances.values()).filter(instance => !workspaceIsRemote(instance)); }

    function noteRenewal(job) {
        if (!CONTAINER_MODEL.jobRuns(job)) return;
        renewal.job = job;
        renewalChanged();
        if (!renewal.following) followRenewal();
    }

    async function followRenewal() {
        renewal.following = true;
        const lost = [];
        try {
            while (localWindows().length && lost.length < CONTAINER_LOST_ANSWERS) {
                await new Promise(resolve => setTimeout(resolve, CONTAINER_POLL_MS));
                // Another part may have asked in the meantime. Only this one says how it ended.
                const status = await readContainerStatus().catch(err => { lost.push(err); });
                if (!status) continue;
                lost.length = 0;
                const step = RENEWAL.renewalStep(renewal.job, status.update);
                if (step === 'runs') continue;
                renewalIsOver(step === 'ended' ? status.update : null);
                return;
            }
            renewalIsOver(null, lost.at(-1));
        } finally {
            renewal.following = false;
        }
    }

    // job: null when nobody knows how it ended.
    function renewalIsOver(job, err) {
        renewal.job = null;
        const words = job ? RENEWAL.renewalWords(job) : { text: { key: 'codeStudio.renewUnknown', text: 'It is not known whether the workspace was renewed.' }, detail: [], tone: 'warning' };
        const again = { id: 'again', label: tr('codeStudio.tryAgain', 'Try again'), icon: 'refresh', run: askToRenewWorkspace };
        localWindows().filter(instance => instance.booted).forEach(instance => runWithInstance(instance, () => {
            const detail = [...words.detail.map(runText), err ? errorText(err) : ''].filter(Boolean).join(' ');
            const mayAgain = words.tone === 'danger' && canWrite() && canRenewWorkspace();
            showNotice({ text: runText(words.text), detail, tone: words.tone, stays: words.tone !== 'success' || !!detail, actions: mayAgain ? [again] : [] });
        }));
        renewalChanged();
        // Whoever has missed the container catches up by itself. When nobody has noticed, the screens still have to.
        if (containerStart.promise) return;
        const runs = job && RENEWAL.endedSomething(job) && job.message_code !== 'workspace_stopped';
        if (runs && !containerIsBack() && !containerStart.away) containerReturned();
        else if (!runs && containerStart.away) readContainerStatus().catch(() => {});
    }

    function renewalChanged() {
        localWindows().forEach(instance => { if (instance.root && isLiveInstance(instance)) runWithInstance(instance, () => { renderStatus(); renderWindowMenus(); emit('container', { back: false }); }); });
    }

    /* ---- The question ---- */

    async function askToRenewWorkspace() {
        const instance = state;
        const ask = requestsOf(instance);
        if (renewal.asked || workspaceRenewal() || !canWrite()) return;
        renewal.asked = true;
        try {
            // What the page knows may be old, and a button never does nothing.
            if (!canRenewWorkspace()) await readContainerStatus();
            if (!ask.here()) return;
            if (!canRenewWorkspace(instance)) {
                runWithInstance(instance, () => showNotice({ text: tr('codeStudio.renewNothing', 'Docker has no newer image'), tone: 'info' }));
                return;
            }
            const answer = await runWithInstance(instance, () => askChoice({
                title: tr('codeStudio.renewTitle', 'Renew the workspace?'), message: tr('codeStudio.renewMessage', 'It gets the newer image. You can go on working until that is loaded.'),
                details: [
                    tr('codeStudio.renewStays', 'Your projects stay.'),
                    tr('codeStudio.renewLost', 'You lose programs, logins and SSH keys that you have put into the workspace outside of /workspace.'),
                    renewalEndsText()
                ],
                focus: 'cancel', prose: true, choices: [{ id: 'renew', kind: 'primary', label: tr('codeStudio.renew', 'Renew') }]
            }));
            if (answer !== 'renew' || !ask.here() || !canWrite(instance)) return;
            await startRenewal();
        } catch (err) {
            if (!isLiveInstance(instance)) return;
            runWithInstance(instance, () => {
                const { text, detail, tone } = RENEWAL.renewalRefused(err);
                showNotice({ text: runText(text), detail: detail.length ? detail.map(runText).join(' ') : errorText(err), tone, stays: true });
            });
        } finally {
            renewal.asked = false;
        }
    }

    function renewalEndsText() {
        const count = activeRuns().length + activeDebugPrograms().length;
        const terminals = tr('codeStudio.renewTerminals', 'Terminals are closed.');
        if (runsTrouble()) return `${tr('codeStudio.renewEndsPrograms', 'Running programs are ended.')} ${terminals}`;
        if (!count) return `${tr('codeStudio.renewEndsNone', 'No program is running at the moment.')} ${terminals}`;
        return `${count === 1 ? tr('codeStudio.renewEndsOne', '1 running program is ended.') : tr('codeStudio.renewEnds', '{{count}} running programs are ended.', { count: formatNumber(count) })} ${terminals}`;
    }

    // A request can still be on its way when the connection breaks, so one look is not enough.
    async function renewalHasBegun() {
        let answered = false;
        for (const wait of RUNS_LOST_LOOKS_MS) {
            answered = await readContainerStatus().then(() => true, () => false);
            if (answered && workspaceRenewal()) return true;
            await new Promise(resolve => setTimeout(resolve, wait));
        }
        if (answered) return false;
        throw codedError('renew_unknown');
    }

    // It is about the computer AuraGo runs on, whatever the window shows by the time the user answers.
    async function startRenewal() {
        try {
            const answer = await sendRequest('/api/code-studio/container/update', { method: 'POST' }, WS_MODEL.LOCAL_ID);
            noteRenewal(answer.update);
        } catch (err) {
            // Another page was faster, or the answer was lost: then the status knows more.
            if (!LOST.isLost(err) && err.code !== 'container_busy') throw err;
            if (!await renewalHasBegun()) throw err;
        }
    }

    registerStudioCommands('file', [
        ['workspace-renew', () => tr('codeStudio.renewAsk', 'Renew workspace…'), {
            icon: 'container', writes: true, run: () => askToRenewWorkspace(), when: () => canRenewWorkspace() && !workspaceRenewal(),
            why: () => (workspaceIsRemote() ? tr('codeStudio.updateError_local_only', 'Only the local workspace can be renewed. AuraGo does not manage the other ones.')
                : workspaceRenewal() ? tr('codeStudio.updateError_container_busy', 'The workspace is already being renewed.') : tr('codeStudio.renewNothing', 'Docker has no newer image'))
        }]
    ]);

    registerStatusItem({
        id: 'renewal', side: 'left', order: 45,
        render() {
            const job = workspaceIsRemote() ? null : workspaceRenewal();
            return job ? { busy: true, text: tr('codeStudio.renewShort', 'Workspace is being renewed'), title: runText(RENEWAL.renewalWords(job).text), run: () => showTools() } : null;
        }
    });
