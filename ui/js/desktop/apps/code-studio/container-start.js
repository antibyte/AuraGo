    // The container of the local workspace. Files, terminals, Git and language servers all need it, and each of them can be the
    // first to find out that it does not run. It is started here and nowhere else: once, however many windows and requests wait
    // for it. An SSH workspace has none.
    //
    //   openContainer(target, here)   the first step of a window with the local workspace: waits until its files can be read
    //   containerForRequest(...)      api() calls this for a refused request; afterwards the request can be sent again
    //   startContainer(options)       resolves when the container can be used, with one promise for everybody who asks
    //   askContainer()                for a connection that was refused: browsers do not tell why, GET /status does
    //   containerIsAway()             no connection can be opened now
    //   containerNote()               what a window says about it: the banner, the page in the place of the editor, the status bar
    //
    // The rules of the answers are in container-start-model.js.

    const CONTAINER_MODEL = window.CodeStudioContainerStartModel;
    const CONTAINER_POLL_MS = 1500;
    const CONTAINER_LOOK_MS = 20000; // While it is missing: another page or the settings may have brought it back.
    const CONTAINER_LOST_ANSWERS = 5;
    const CONTAINER_TRIES = 6;
    const CONTAINER_NOTE_MS = 1200;  // A container that only stands still is back before that; a banner would flicker.

    // One for all windows, because there is one local workspace.
    const containerStart = {
        promise: null,
        away: false,     // somebody was told that the container cannot be used
        need: '',        // what the server said last
        phase: '',       // 'starting', 'loading', 'ending', 'busy' or 'asking', while promise is there
        since: 0,        // of this phase
        began: 0,        // of the whole attempt
        trouble: null,   // why the last attempt ended without a container, see troubleOf() of the model
        keptFor: '',     // the reason for which the user did not want to replace it now
        denied: '',      // the code with which the server refused to replace it for this user
        waiters: new Set(),
        timer: 0
    };

    function containerIsAway() { return containerStart.away; }

    // Text and facts of the reason. An error like this one says in every place why something did not happen.
    function containerError({ code, need, error }) {
        if (error && error.status && !CONTAINER_MODEL.isReplaceNeed(need)) return error;
        const failed = new Error(errorText(error || { code: code || 'container_not_running' }));
        return Object.assign(failed, { code: code || 'container_not_running', status: 409, body: error && error.body });
    }

    /* ---- Starting ---- */

    // again: try once more although the last attempt failed. ask: the user pressed the button, so the question comes again.
    // job: what the server has begun for somebody who has asked the user already.
    function startContainer({ again = false, ask = false, job = null } = {}) {
        const box = containerStart;
        if (box.promise) return box.promise;
        if (box.trouble && !again && !ask) return Promise.reject(containerError(box.trouble));
        if (ask) box.keptFor = box.denied = '';
        const now = Date.now();
        // A window that shows the trouble goes over to the new attempt without a gap.
        Object.assign(box, { began: box.trouble ? 0 : now, trouble: null, phase: 'starting', since: now });
        box.promise = bringContainer(job).then(() => {
            const returned = box.away;
            Object.assign(box, { promise: null, away: false, need: '', phase: '', keptFor: '', denied: '' });
            containerChanged();
            if (returned) containerReturned();
        }, err => {
            const trouble = CONTAINER_MODEL.troubleOf(err);
            if (!trouble.need && CONTAINER_MODEL.isReplaceNeed(box.need)) trouble.need = box.need;
            if (trouble.need && trouble.kind === 'denied') box.denied = trouble.code;
            Object.assign(box, { promise: null, away: true, phase: '', trouble });
            containerChanged();
            throw containerError(trouble);
        });
        box.promise.catch(() => {}); // Whoever waits gets the error; nobody has to.
        containerChanged();
        return box.promise;
    }

    async function bringContainer(begun) {
        const box = containerStart;
        let replace = false;
        for (let round = 1; ; round += 1) {
            try {
                const answer = begun ? { start: begun } : await sendRequest('/api/code-studio/start', { method: 'POST', body: replace ? JSON.stringify({ replace }) : undefined }, WS_MODEL.LOCAL_ID);
                const job = answer && CONTAINER_MODEL.jobRuns(answer.start) ? answer.start : null;
                if (!job) break;
                begun = null;
                replace = false;
                noteContainerPhase(CONTAINER_MODEL.phaseOf(job.state));
                if (await containerJobEnds(job.started_at)) break;
            } catch (err) {
                const code = GIT_MODEL.errorCode(err);
                const need = CONTAINER_MODEL.needOfError(err) || (code === 'container_busy' ? 'busy' : '');
                if (CONTAINER_MODEL.readingStarts(err, box.need)) break;
                if (!need || round >= CONTAINER_TRIES) throw err;
                box.away = true;
                box.need = need;
                if (CONTAINER_MODEL.isReplaceNeed(need)) {
                    if (!await askToReplaceContainer(need)) throw err;
                    replace = true;
                    noteContainerPhase('ending');
                } else {
                    noteContainerPhase(need === 'busy' ? 'busy' : 'starting');
                    if (need === 'busy' && await containerJobEnds('')) break;
                }
                continue;
            }
            if (round >= CONTAINER_TRIES) throw codedError('container_start_failed');
        }
        // What the bar tells about it (its network, when it stops) comes from the status. It is no reason to wait.
        if (box.away) readContainerStatus().catch(() => {});
    }

    function codedError(code, body) {
        const error = new Error(code);
        return Object.assign(error, { code, status: 503, body: Object.assign({ code }, body) });
    }

    // Asks until the job has ended. True: the container can be used. False: nobody is at work any more, so it has to be started.
    async function containerJobEnds(startedAt) {
        let silent = 0;
        for (;;) {
            await new Promise(resolve => setTimeout(resolve, CONTAINER_POLL_MS));
            let status;
            try {
                status = await readContainerStatus();
                silent = 0;
            } catch (err) {
                silent += 1;
                if (err.status === 401 || err.status === 403 || silent >= CONTAINER_LOST_ANSWERS) throw err;
                continue;
            }
            const step = CONTAINER_MODEL.nextStep(status, startedAt);
            if (step.act === 'ready') return true;
            if (step.act === 'start') return false;
            if (step.act === 'failed') throw codedError(step.job.code || 'container_start_failed', step.job);
            if (step.job && step.job === status.start) startedAt = step.job.started_at;
            noteContainerPhase(step.phase);
        }
    }

    function noteContainerPhase(phase) {
        const box = containerStart;
        box.away = true;
        if (box.phase !== phase) box.since = Date.now();
        box.phase = phase;
        containerChanged();
    }

    /* ---- Who asks ---- */

    // A request of this window was refused because of the container. Resolves when it can be sent again. What was refused has
    // done nothing, so it may be repeated, but only for the workspace it was meant for.
    async function containerForRequest(instance, error, signal) {
        const box = containerStart;
        const here = () => !instance || (isLiveInstance(instance) && !workspaceIsRemote(instance));
        if (!here()) throw workspaceChangedError(false); // It left while the request was on its way.
        const need = CONTAINER_MODEL.needOfError(error);
        const changed = !!box.trouble && need !== box.trouble.need && (need === 'busy' || !!box.trouble.need);
        if (!box.promise) box.need = need;
        if (!box.away) {
            box.away = true;
            containerChanged();
        }
        const started = startContainer({ again: changed });
        const attempt = box.promise;
        // Nobody waits for minutes for what nobody wants any more.
        if (attempt) await Promise.race([containerMoves(() => !here() || box.promise !== attempt), ...(signal ? [aborted(signal)] : [])]);
        if (!here()) throw workspaceChangedError(false);
        await started;
    }

    function aborted(signal) {
        return new Promise((_, reject) => {
            const stop = () => reject(signal.reason || new DOMException('Aborted', 'AbortError'));
            if (signal.aborted) stop();
            else signal.addEventListener('abort', stop, { once: true });
        });
    }

    // A connection to the container was refused or has broken. Resolves with what the server says it needs, '' for nothing.
    async function askContainer() {
        const status = await readContainerStatus();
        if (status.need && !containerStart.promise) {
            Object.assign(containerStart, { away: true, need: status.need });
            containerChanged();
        }
        return status;
    }

    // A window turns to the local workspace. While that takes long, or when it does not work, the window says why in the
    // place of the editor and goes on by itself as soon as the container runs. Everything that needs no container works.
    // False: the window has left before.
    // status: what the server has just said, if it was asked.
    async function openContainer(target, here, status) {
        const box = containerStart;
        if (status && status.need) Object.assign(box, { away: true, need: status.need });
        target.containerWait = true;
        startContainer({ again: true }).catch(() => {}); // The trouble stands in the window.
        if (status && !box.away) {
            target.containerWait = false;
            return true; // It runs. The start only tells the server that somebody came.
        }
        runWithInstance(target, showContainerState); // Another window may have begun long ago.
        addDisposer(target, () => setTimeout(wakeContainerWaiters));
        await containerMoves(() => !here() || (!box.promise && !box.trouble));
        if (!here()) return false;
        target.containerWait = false;
        if (shellPart('.cs-container-page')) runWithInstance(target, () => coverEditor(tr('codeStudio.openingWorkspace', 'Opening {{name}}\u2026', { name: workspaceDisplayLabel() })));
        return true;
    }

    // Resolves with the next change after which done() holds.
    function containerMoves(done) {
        return new Promise(resolve => {
            const look = () => {
                if (!done()) return;
                containerStart.waiters.delete(look);
                resolve();
            };
            containerStart.waiters.add(look);
            look();
        });
    }

    function wakeContainerWaiters() {
        Array.from(containerStart.waiters).forEach(look => look());
    }

    // Resolves when nothing more comes soon: the container runs, there is trouble, or it takes minutes.
    function containerSettles() {
        const box = containerStart;
        return containerMoves(() => !box.promise || box.phase !== 'starting');
    }

    /* ---- The question ---- */

    async function askToReplaceContainer(need) {
        const box = containerStart;
        const target = [currentInstance(), ...instances.values()].find(instance => isLiveInstance(instance) && !workspaceIsRemote(instance));
        if (!target || box.keptFor === need || box.denied) return false;
        if (target.readOnly) {
            box.denied = 'desktop_readonly';
            return false;
        }
        noteContainerPhase('asking');
        const here = sameWorkspace(target);
        const agreed = await runWithInstance(target, () => askReplaceQuestion(containerNeedText(need)));
        if (!agreed && here()) box.keptFor = need; // Otherwise nobody has said no.
        return agreed;
    }

    async function askReplaceQuestion(message) {
        return await askChoice({
            title: tr('codeStudio.containerReplaceTitle', 'Replace the container?'), message,
            details: [
                tr('codeStudio.containerReplaceStays', 'Everything in /workspace stays.'),
                tr('codeStudio.containerReplaceEnds', 'Running programs and terminals end.'),
                tr('codeStudio.containerReplaceGone', 'What was installed outside of /workspace is gone.')
            ],
            // It comes unasked, maybe while somebody types: Enter must not end any programs.
            focus: 'cancel', prose: true, choices: [{ id: 'replace', kind: 'primary', label: tr('codeStudio.containerReplace', 'Replace container') }], cancelLabel: tr('codeStudio.notNow', 'Not now')
        }) === 'replace';
    }

    function containerNeedText(need) {
        if (need === 'workspace_folder') return tr('codeStudio.containerNeedFolder', 'The container uses another folder than the one in the settings of AuraGo.');
        if (need === 'network') return tr('codeStudio.containerNeedNetwork', 'The network access of the container does not match the settings of AuraGo.');
        return tr('codeStudio.containerNeedSettings', 'The container does not match the settings of AuraGo.');
    }

    /* ---- What the windows know and say ---- */

    // The windows take over what the server says about the container and about the desktop.
    async function readContainerStatus() {
        const revisions = new Map(Array.from(instances.values(), instance => [instance, instance.policyRevision]));
        const answer = await sendRequest('/api/code-studio/status', undefined, WS_MODEL.LOCAL_ID);
        instances.forEach(instance => runWithInstance(instance, () => rememberContainerStatus(answer, revisions.get(instance))));
        noteRenewal(answer && answer.update);
        const status = CONTAINER_MODEL.readStatus(answer);
        // A renewal says itself when it is over: until then the old container still answers.
        if (status.enabled && !status.need && !workspaceRenewal()) containerIsBack();
        return status;
    }

    // Somebody was told that the container is away, and it runs without an attempt of this page. Nobody else would take that back,
    // and no terminal, no debugger and no language server could connect any more. False: that was not the case.
    function containerIsBack() {
        const box = containerStart;
        if (!box.away || box.promise || box.trouble) return false;
        Object.assign(box, { away: false, need: '', phase: '' });
        containerChanged();
        containerReturned();
        return true;
    }

    // policyRevision: an event of the desktop that came while the request was on its way knows better.
    function rememberContainerStatus(answer, policyRevision) {
        const info = Object.assign({}, answer && answer.code_studio);
        if (answer && answer.ai) info.ai = answer.ai;
        // What container-update.js needs: its job, and whether a newer image waits.
        if (answer) Object.assign(info, { update: answer.update || null, update_available: answer.update_available === true });
        const offers = () => [canRenewWorkspace(), networkIsOff(), networkIsAllowed()].join();
        const before = offers();
        state.containerInfo = info;
        // Its buttons stand in the tools, in the menus and wherever the network is needed.
        if (state.root && before !== offers()) {
            renderWindowMenus();
            renderStatus();
            emit('container', { back: false });
        }
        if (policyRevision === state.policyRevision && typeof info.read_only === 'boolean') applyStudioPolicy(info.read_only);
        info.read_only = state.readOnly;
    }

    // { tone, busy, early, icon, title, text, actions: [{ id, label, icon, primary, run }] }, or null when there is nothing to say.
    // early: it may be over before anybody has read it.
    function containerNote() {
        const { away, promise, phase, began, trouble } = containerStart;
        if (!away || (!promise && !trouble)) return null;
        if (promise) return { tone: 'info', busy: phase !== 'asking', early: phase === 'starting' && Date.now() - began < CONTAINER_NOTE_MS, icon: 'container', ...containerPhaseText(phase), actions: [] };
        const again = { id: 'again', label: tr('codeStudio.tryAgain', 'Try again'), icon: 'refresh', primary: true, run: () => startContainer({ again: true }) };
        if (trouble.kind === 'failed') {
            return {
                tone: 'danger', icon: 'error', title: tr('codeStudio.containerStartFailed', 'The container could not be started'),
                text: [errorText(trouble.error), containerLeftText(trouble.left)].filter(Boolean).join(' '), actions: [again]
            };
        }
        const title = trouble.need ? tr('codeStudio.containerReplaceNeeded', 'The container has to be replaced') : tr('codeStudio.terminalNoContainer', 'The container is not running');
        const code = trouble.kind === 'denied' ? trouble.code || 'unauthorized' : containerStart.denied;
        if (code) {
            const text = [trouble.need && containerNeedText(trouble.need), containerDeniedText(code)].filter(Boolean).join(' ');
            return { tone: 'warning', icon: 'lock', title, text, actions: [{ ...again, run: () => startContainer({ ask: true }) }] };
        }
        return {
            tone: 'info', icon: 'container', title, text: containerNeedText(trouble.need) + ' ' + tr('codeStudio.containerUntilThen', 'Until then the local workspace cannot be used.'),
            actions: [{ id: 'replace', label: tr('codeStudio.containerReplaceAsk', 'Replace…'), primary: true, run: () => startContainer({ ask: true }) }]
        };
    }

    function containerPhaseText(phase) {
        const minutes = Math.floor((Date.now() - containerStart.since) / 60000);
        const since = minutes ? ' ' + tr('codeStudio.containerSince', 'Running for {{time}}.', { time: formatNumber(minutes, { style: 'unit', unit: 'minute', unitDisplay: 'long' }) }) : '';
        switch (phase) {
            case 'loading': return {
                title: tr('codeStudio.containerLoading', 'The image of the workspace is loading'),
                text: tr('codeStudio.containerLoadingText', 'The first time this takes a few minutes. The settings and folders on an SSH server can be used meanwhile.') + since
            };
            case 'ending': return { title: tr('codeStudio.containerEnding', 'The old container is ending…'), text: '' };
            case 'busy': return { title: tr('codeStudio.containerBusy', 'The container is being changed'), text: tr('codeStudio.containerBusyText', 'Somebody is starting, stopping or renewing it. It goes on by itself.') + since };
            case 'asking': return { title: tr('codeStudio.containerReplaceNeeded', 'The container has to be replaced'), text: containerNeedText(containerStart.need) };
            default: return { title: tr('codeStudio.starting', 'Starting container…'), text: '' };
        }
    }

    // Who can help when this user may not.
    function containerDeniedText(code) {
        switch (code) {
            case 'desktop_readonly': return tr('codeStudio.containerAskWritable', 'The desktop is read-only. An administrator of AuraGo can change that in the settings.');
            case 'desktop_scope_required': return CONTAINER_MODEL.isReplaceNeed(containerStart.need) ? tr('codeStudio.containerAskAdmin', 'Only an administrator of AuraGo may do that.')
                : tr('codeStudio.containerAskWriter', 'Your access may only read. Somebody with write access to the desktop can start it.');
            case 'docker_disabled': return tr('codeStudio.containerAskDocker', 'Docker is switched off. An administrator of AuraGo can switch it on in the settings.');
            case 'docker_readonly': return tr('codeStudio.containerAskDockerWrite', 'AuraGo may only read from Docker. An administrator can change that in the settings.');
            default: return errorText(containerStart.trouble && containerStart.trouble.error || { code });
        }
    }

    // What there is after an attempt that failed. Nothing to add when nothing has changed that the user would notice.
    function containerLeftText(left) {
        switch (left) {
            case 'workspace_unchanged': return tr('codeStudio.containerUnchanged', 'Nothing was ended or changed.');
            case 'workspace_restored': return tr('codeStudio.containerRestored', 'The old container runs again. Its programs and terminals have ended, your files are unchanged.');
            case 'workspace_stopped': return tr('codeStudio.containerGone', 'The old container has ended. The next start creates a new one, your files are unchanged.');
            default: return '';
        }
    }

    // Every window shows the new state, and whoever waits looks again.
    function containerChanged() {
        const box = containerStart;
        clearTimeout(box.timer);
        box.timer = 0;
        if (box.away && box.promise) box.timer = setTimeout(containerChanged, Math.max(CONTAINER_NOTE_MS - (Date.now() - box.began), 0) || 30000);
        else if (box.away) box.timer = setTimeout(lookForContainer, CONTAINER_LOOK_MS);
        instances.forEach(instance => { if (!workspaceIsRemote(instance)) runWithInstance(instance, showContainerState); });
        wakeContainerWaiters();
    }

    // It may be back without anybody pressing a button here.
    async function lookForContainer() {
        const box = containerStart;
        const watched = !document.hidden && Array.from(instances.values()).some(instance => !workspaceIsRemote(instance));
        const status = watched ? await readContainerStatus().catch(() => null) : null;
        if (box.promise || !box.away) return;
        const moved = status && box.trouble && (!status.need || status.need === 'busy' || (!!box.trouble.need && status.need !== box.trouble.need));
        if (moved) startContainer({ again: true });
        else box.timer = setTimeout(lookForContainer, CONTAINER_LOOK_MS);
    }

    function showContainerState() {
        if (!studioRoot()) return;
        studioRoot().toggleAttribute('data-container-trouble', !!containerStart.trouble && state.containerWait);
        renderStatus();
        workspaceRenderBanner();
        if (state.containerWait) coverWithContainerNote();
        if (state.projectDialog) state.projectDialog.form.refresh(); // A clone may be waiting for it.
        state.terminalSessions.filter(session => session.status === 'connecting' && !session.ws).forEach(session => renderTerminalNote(session, true));
    }

    // The page in the place of the editor while the workspace cannot open. A tab without a file, like the settings, lies above.
    function coverWithContainerNote() {
        const cover = shellPart('[data-editor-cover]');
        const note = containerNote();
        if (!cover || !note) return;
        if (note.busy && !note.text) {
            coverEditor(note.title);
            return;
        }
        const signature = [note.title, note.tone, note.actions.map(action => action.id)].join('|');
        const page = cover.querySelector('.cs-container-page');
        if (page && page.dataset.signature === signature) {
            setText(page.querySelector('.cs-empty-hint'), note.text); // Only the time goes on: nothing is read out again.
            return;
        }
        const focused = cover.contains(document.activeElement);
        const elsewhere = [
            { id: 'ssh', label: commandLabel('workspace-connect'), icon: 'server-connect', run: () => runCommand('workspace-connect') },
            { id: 'settings', label: commandLabel('open-settings'), icon: 'settings', run: () => runCommand('open-settings') }
        ];
        const actions = [...note.actions, ...elsewhere];
        cover.hidden = false;
        cover.dataset.yields = '';
        cover.innerHTML = emptyPage(note.icon, note.title, note.text, {
            role: note.tone === 'danger' ? 'alert' : 'status',
            actions: actions.map(({ id, label, icon, primary }) => `<button type="button" class="cs-btn${primary ? ' is-primary' : ''}" data-container-action="${id}">${csIcon(icon || 'container', 14)}<span>${esc(label)}</span></button>`).join('')
        });
        const shown = cover.firstElementChild;
        shown.classList.add('cs-container-page');
        shown.dataset.signature = signature;
        shown.dataset.tone = note.tone;
        if (note.busy) shown.querySelector('svg').replaceWith(Object.assign(document.createElement('span'), { className: 'cs-loader', ariaHidden: 'true' }));
        shown.querySelectorAll('[data-container-action]').forEach(button => button.addEventListener('click', bind(() => actions.find(action => action.id === button.dataset.containerAction).run())));
        if (focused) (shown.querySelector('.is-primary') || shown.querySelector('button')).focus();
    }

    // The container is back after somebody missed it: the windows that were open catch up with what they could not read.
    function containerReturned() {
        instances.forEach(instance => {
            if (workspaceIsRemote(instance) || !instance.booted) return;
            runWithInstance(instance, () => {
                flashStatus(tr('codeStudio.containerBack', 'The container is running'));
                state.terminalSessions.filter(session => session.status === 'closed' && ['lost', 'unreachable'].includes(session.end && session.end.kind)).forEach(session => { if (canWrite()) openTerminalSocket(session); });
                startTerminal();
                workspaceCatchUp();
                emit('container', { back: true });
            });
        });
    }
