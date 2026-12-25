    // Workspaces: the container or a folder on an SSH server. The menu and the state in the status bar, the connection with
    // its banner and its retries, and the switch from one to the other. What is remembered of each workspace is in session.js,
    // the calculations are in workspace-model.js, the reasons of a failure in workspace-errors.js, the dialog that connects
    // is in workspace-connect.js.
    // For the other parts: state.workspaceId, activeWorkspace(), workspaceIsRemote(), workspaceHostLabel(),
    // workspaceHas(name), workspaceURL(url), workspaceSocketURL(path, instance), workspaceShellCommand(command).

    const WS_MODEL = window.CodeStudioWorkspaceModel;

    function workspaceIsRemote(instance = state) { return !!instance && WS_MODEL.isRemote(instance.workspaceId); }
    function activeWorkspace(instance = state) { return (instance && instance.workspace) || WS_MODEL.localWorkspace(); }
    function workspaceHostLabel(ws = activeWorkspace()) { return WS_MODEL.userAtHost(ws); }
    function workspaceDisplayLabel(ws = activeWorkspace()) {
        return ws && ws.kind === 'ssh' ? WS_MODEL.workspaceLabel(ws) : tr('codeStudio.workspaceLocal', 'Local workspace');
    }
    function workspaceURL(url, instance = state || currentInstance()) {
        return WS_MODEL.withWorkspaceQuery(url, instance ? instance.workspaceId : WS_MODEL.LOCAL_ID);
    }
    // A connection cannot be opened while the container is away. It would only be refused, and it must not start one itself.
    function workspaceSocketURL(path, instance = state || currentInstance()) {
        if (!workspaceIsRemote(instance) && containerIsAway()) throw containerError({ code: 'container_not_running' });
        return WS_MODEL.socketURL(location, path, instance ? instance.workspaceId : WS_MODEL.LOCAL_ID);
    }
    // Capabilities gate a feature only when the host reported them; unknown means available.
    function workspaceHas(name, instance = state) {
        if (!workspaceIsRemote(instance)) return true;
        const caps = activeWorkspace(instance).capabilities;
        return !caps || caps[name] !== false;
    }
    function workspaceChipState(instance = state) {
        if (!instance) return 'local';
        if (instance.workspaceSwitchTarget) return 'connecting';
        return workspaceIsRemote(instance) ? (instance.workspaceStatus || 'connected') : 'local';
    }
    function workspaceStatusText(status) {
        switch (status) {
            case 'connected': return tr('codeStudio.workspaceStatusConnected', 'Connected');
            case 'connecting': return tr('codeStudio.workspaceStatusConnecting', 'Connecting…');
            case 'lost': return tr('codeStudio.workspaceStatusLost', 'Connection lost');
            case 'hostkey': return tr('codeStudio.workspaceCheckKey', 'Compare the key');
            case 'error': return tr('codeStudio.workspaceStatusError', 'Connection failed');
            case 'disconnected': return tr('codeStudio.workspaceStatusDisconnected', 'Not connected');
            default: return tr('codeStudio.workspaceLocal', 'Local workspace');
        }
    }
    function workspaceDotState(ws) {
        if (state && ws.id === state.workspaceId) return workspaceChipState();
        return ws.connected ? 'connected' : 'disconnected';
    }
    // Empty for something that was never used.
    function workspaceLastUsedText(ts) {
        const rel = WS_MODEL.relativeTime(ts, Date.now());
        if (!rel) return '';
        try {
            return new Intl.RelativeTimeFormat(document.documentElement.lang || undefined, { numeric: 'auto' }).format(rel.value, rel.unit);
        } catch (_) {
            return new Date(ts).toLocaleDateString();
        }
    }

    // Called by api() in api.js for a failed scoped request of the given workspace.
    function workspaceNoteRequestError(instance, workspaceId, err) {
        if (!isLiveInstance(instance) || !WS_MODEL.isRemote(workspaceId) || instance.workspaceId !== workspaceId) return;
        const kind = WS_MODEL.classifyError(err);
        if (kind === 'unreachable') runWithInstance(instance, () => workspaceMarkLost(err));
        else if (kind === 'workspace_not_found') runWithInstance(instance, workspaceForgetMissing);
    }

    // The desktop window subtitle shows user@host:~/path (the Files app uses the same slot for its folder).
    function workspaceUpdateWindowTitle() {
        const win = state && state.root && typeof state.root.closest === 'function' ? state.root.closest('.vd-window') : null;
        const subtitle = win && win.querySelector('.vd-window-subtitle');
        if (!subtitle) return;
        const ws = activeWorkspace();
        if (workspaceIsRemote()) subtitle.setAttribute('data-cs-subtitle', 'ssh');
        else subtitle.removeAttribute('data-cs-subtitle');
        subtitle.textContent = workspaceIsRemote() ? workspaceHostLabel(ws) + ':' + WS_MODEL.displayRoot(ws) : '';
        subtitle.title = workspaceIsRemote() ? workspaceHostLabel(ws) + ':' + ws.root : '';
    }
    // Commands name files by their place in the container. In an SSH workspace the shell runs on the server, where the
    // workspace has its own path.
    function workspaceShellCommand(command) {
        const root = workspaceIsRemote() ? activeWorkspace().root : '';
        if (!root || root === WORKSPACE_ROOT) return command;
        return command.replaceAll("'" + WORKSPACE_ROOT, "'" + (root === '/' ? '' : root).replaceAll("'", "'\"'\"'"));
    }

    // --- Banner ----------------------------------------------------------------------------------------

    function workspaceRenderBanner() {
        const banner = shellPart('[data-ws-banner]');
        if (!banner) return;
        const note = state.workspaceSwitchNext && state.workspaceSwitchShown ? workspaceGoingNote()
            : workspaceIsRemote() ? workspaceBannerNote() : state.booted ? containerNote() : null;
        if (!note || note.early) {
            if (!banner.hidden) {
                banner.hidden = true;
                banner.innerHTML = '';
                banner.dataset.signature = '';
                delete banner.dataset.wsBannerState;
            }
            return;
        }
        const signature = [note.state || note.tone, note.title, note.actions.map(action => action.id)].join('|');
        const focused = banner.contains(document.activeElement);
        banner.hidden = false;
        banner.dataset.wsBannerState = note.state || note.tone;
        if (banner.dataset.signature === signature) {
            // Only the time goes on, so focus and screen readers stay calm.
            setText(banner.querySelector('[data-ws-banner-detail]'), note.text);
            return;
        }
        banner.dataset.signature = signature;
        banner.setAttribute('role', note.tone === 'danger' ? 'alert' : 'status');
        banner.innerHTML = `<span class="cs-ws-banner-icon">${note.busy ? '<span class="cs-loader" aria-hidden="true"></span>' : csIcon(note.icon || 'warning', 16)}</span>
            <span class="cs-ws-banner-text"><strong>${esc(note.title)}</strong><span class="cs-ws-banner-detail" data-ws-banner-detail${note.counts ? ' aria-hidden="true"' : ''}>${esc(note.text)}</span></span>
            <span class="cs-ws-banner-actions">${note.actions.map(action => `<button type="button" class="cs-btn is-small${action.primary ? ' is-primary' : ''}" data-ws-banner-action="${action.id}">${esc(action.label)}</button>`).join('')}</span>`;
        banner.querySelectorAll('[data-ws-banner-action]').forEach(button => button.addEventListener('click', bind(() => note.actions.find(action => action.id === button.dataset.wsBannerAction).run())));
        if (focused) (banner.querySelector('button') || studioRoot().querySelector('[data-status-remote]') || document.body).focus();
    }

    // On the way to another computer, while the window goes on working.
    function workspaceGoingNote() {
        return {
            state: 'connecting', tone: 'info', busy: true, title: tr('codeStudio.workspaceGoingTo', 'Connecting to {{workspace}}', { workspace: workspaceDisplayLabel(state.workspaceSwitchNext) }),
            text: tr('codeStudio.workspaceGoingHint', 'You can go on working here until it is connected.'),
            actions: [{ id: 'cancel', label: tr('desktop.cancel', 'Cancel'), run: () => { if (state.workspaceSwitchStop) state.workspaceSwitchStop.abort(); } }]
        };
    }

    // What the banner says about the connection to another computer: the same fields as containerNote(). counts: the text is a
    // clock and is not read out.
    function workspaceBannerNote() {
        const status = state.workspaceStatus;
        if (state.workspaceSwitching || !(['lost', 'hostkey', 'error'].includes(status) || (status === 'connecting' && (state.workspaceWasLost || state.workspaceBootSlow)))) return null;
        const host = workspaceHostLabel();
        const error = state.workspaceError || {};
        const act = (id, label, run) => ({ id, label, primary: id !== 'local', run });
        const reconnect = act('reconnect', tr('codeStudio.workspaceReconnect', 'Reconnect'), () => workspaceReconnect());
        const local = act('local', tr('codeStudio.workspaceUseLocal', 'Use local workspace'), () => switchWorkspace(WS_MODEL.LOCAL_ID));
        const review = act('review', tr('codeStudio.workspaceReviewHostKey', 'Review host key…'), () => {
            const ws = activeWorkspace();
            openConnectDialog({ deviceId: ws.deviceId, path: ws.root });
        });
        if (status === 'connecting') return { state: status, tone: 'info', busy: true, title: tr('codeStudio.workspaceStatusConnecting', 'Connecting…') + ' ' + host, text: '', actions: state.booted ? [] : [local] };
        if (status === 'lost') {
            const seconds = state.workspaceRetryAt ? Math.max(0, Math.ceil((state.workspaceRetryAt - Date.now()) / 1000)) : -1;
            return {
                state: status, tone: 'warning', title: tr('codeStudio.workspaceLost', 'Connection to {{host}} lost', { host }), counts: seconds >= 0,
                text: seconds >= 0 ? tr('codeStudio.workspaceRetryIn', 'Retrying in {{seconds}} s', { seconds }) : '', actions: [reconnect, local]
            };
        }
        const { title, text } = workspaceTrouble(status === 'hostkey' ? 'unknown_host_key' : error.kind, { host, path: activeWorkspace().root });
        return { state: status, tone: status === 'hostkey' ? 'warning' : 'danger', title, text, actions: [status === 'hostkey' || error.kind === 'host_key_mismatch' ? review : reconnect, local] };
    }

    function workspaceRenderChrome() {
        if (!state || !studioRoot()) return;
        renderDeckState();
        renderStatus();
        workspaceRenderBanner();
        workspaceUpdateWindowTitle();
        refreshStartPage();
        if (state.workspaceMenu && state.workspaceMenu.open) state.workspaceMenu.update();
    }

    // --- List -----------------------------------------------------------------------------------

    async function workspaceLoadList(instance = state) {
        const target = instance;
        try {
            const payload = await apiClient.workspaces();
            if (!isLiveInstance(target)) return [];
            target.workspaces = WS_MODEL.normalizeWorkspaceList(payload);
            if (workspaceIsRemote(target)) {
                const fresh = target.workspaces.find(ws => ws.id === target.workspaceId);
                if (fresh) target.workspace = Object.assign({}, target.workspace, fresh, { capabilities: fresh.capabilities || (target.workspace && target.workspace.capabilities) || null });
            }
        } catch (_) {
            if (isLiveInstance(target) && !(target.workspaces || []).length) target.workspaces = [WS_MODEL.localWorkspace()];
        }
        return target.workspaces;
    }

    // agreed: the drafts that the user has read about in the question. When there are more of them by then, it comes again.
    async function workspaceRemove(id, agreed = null) {
        const target = state;
        const ws = (target.workspaces || []).find(item => item.id === id);
        if (!ws) return;
        const drafts = await draftsOfWorkspace(id);
        if (!isLiveInstance(target)) return;
        const named = drafts.map(draft => draft.key);
        if (agreed && !PLACE.listSince(agreed, named).fresh.length) return void await runAsyncStep(target, () => workspaceTakeOut(id));
        const question = runWithInstance(target, () => tr('codeStudio.workspaceRemoveConfirm', 'Remove {{workspace}} from the list? The files on the host stay untouched.', { workspace: workspaceDisplayLabel(ws) })
            + (drafts.length ? ' ' + tr('codeStudio.workspaceRemoveDrafts', 'This browser still has unsaved text for it, which is lost: {{names}}.', { names: draftNames(drafts) }) : ''));
        const confirmed = await runWithInstance(target, () => confirmValue(question, { confirmLabel: tr('codeStudio.workspaceRemove', 'Remove'), confirmIcon: 'trash' }));
        if (confirmed) await runAsyncStep(target, () => workspaceRemove(id, named));
    }

    async function workspaceTakeOut(id) {
        const target = state;
        if (target.workspaceId === id && !await runWithInstance(target, () => switchWorkspace(WS_MODEL.LOCAL_ID))) return;
        try {
            await apiClient.deleteWorkspace(id);
        } catch (err) {
            const lost = PLACE.answerIsLost(err);
            if (lost) await workspaceLoadList(target);
            if (!isLiveInstance(target)) return;
            if (err.status !== 404 && !(lost && !(target.workspaces || []).some(item => item.id === id))) {
                runWithInstance(target, () => showWorkspaceTrouble(workspaceErrorKind(err)));
                return;
            }
        }
        if (!isLiveInstance(target)) return;
        forgetSessions(id);
        deleteDraftsOfWorkspace(id);
        target.workspaces = (target.workspaces || []).filter(item => item.id !== id);
        runWithInstance(target, workspaceRenderChrome);
    }

    // --- Boot, connect, reconnect --------------------------------------------------------------

    async function workspaceBoot(instance) {
        const target = instance || state;
        if (!isLiveInstance(target)) return;
        addDisposer(target, () => workspaceClearRetry(target));
        const wanted = target.sessionWorkspace;
        await Promise.all([workspaceLoadList(target), sealedValuesKnown()]);
        if (!isLiveInstance(target)) return;
        const saved = wanted !== WS_MODEL.LOCAL_ID ? (target.workspaces || []).find(ws => ws.id === wanted) : null;
        runWithInstance(target, () => {
            if (saved) {
                target.workspaceId = saved.id;
                target.workspace = saved;
                target.workspaceStatus = 'connecting';
            } else if (wanted !== WS_MODEL.LOCAL_ID) {
                rememberWorkspace(WS_MODEL.LOCAL_ID);
            }
            takeProjectValues();
            applyWorkspaceSession(target.workspaceId);
            renderTabs();
            if (saved) coverEditor(tr('codeStudio.workspaceGoingTo', 'Connecting to {{workspace}}', { workspace: workspaceDisplayLabel(saved) }));
            workspaceRenderChrome();
        });
        if (saved) {
            // Nobody waits for a computer that is switched off without a way out.
            const note = setTimeout(bindInstance(target, () => {
                target.workspaceBootSlow = true;
                workspaceRenderBanner();
            }), OPEN_NOTE_DELAY_MS * 5);
            await workspaceConnectActive(target);
            clearTimeout(note);
            target.workspaceBootSlow = false;
        }
    }

    async function workspaceConnectActive(target, options = {}) {
        const id = target.workspaceId;
        if (!WS_MODEL.isRemote(id)) return true;
        runWithInstance(target, () => { target.workspaceStatus = 'connecting'; workspaceRenderChrome(); });
        try {
            const payload = await apiClient.connectWorkspace(id, options.trust || '');
            if (!isLiveInstance(target) || target.workspaceId !== id) return false;
            runWithInstance(target, () => {
                target.workspace = WS_MODEL.mergeWorkspace(target.workspace, payload);
                target.workspaceStatus = 'connected';
                target.workspaceError = null;
                workspaceRenderChrome();
                renderGitPanel();
            });
            return true;
        } catch (err) {
            if (isLiveInstance(target) && target.workspaceId === id) runWithInstance(target, () => workspaceConnectFailed(err));
            return false;
        }
    }

    function workspaceConnectFailed(err) {
        const instance = state;
        const kind = workspaceErrorKind(err);
        if (kind === 'workspace_not_found') {
            workspaceForgetMissing();
            return;
        }
        logWorkspaceError('connection', err);
        instance.workspaceError = { kind };
        instance.workspaceWasLost = true;
        if (kind === 'unknown_host_key') {
            instance.workspaceStatus = 'hostkey';
            workspaceClearRetry(instance);
        } else if (kind !== 'unreachable') {
            // Contract fix: host_key_mismatch, auth_failed, device_not_found, remote_scope_required, invalid_root ...
            // will not heal by retrying; only a broken connection backs off and redials.
            instance.workspaceStatus = 'error';
            workspaceClearRetry(instance);
        } else {
            instance.workspaceStatus = 'lost';
            workspaceScheduleRetry();
        }
        workspaceRenderChrome();
    }

    function workspaceMarkLost(err) {
        const instance = state;
        if (instance.workspaceSwitching || ['lost', 'connecting', 'hostkey', 'error'].includes(instance.workspaceStatus)) return;
        workspaceConnectFailed(err);
    }

    function workspaceClearRetry(instance = state, keepAttempt = false) {
        if (!instance) return;
        if (instance.workspaceRetryTimer) clearTimeout(instance.workspaceRetryTimer);
        if (instance.workspaceRetryTick) clearInterval(instance.workspaceRetryTick);
        instance.workspaceRetryTimer = 0;
        instance.workspaceRetryTick = 0;
        instance.workspaceRetryAt = 0;
        if (!keepAttempt) instance.workspaceRetryAttempt = 0;
    }

    function workspaceScheduleRetry() {
        const instance = state;
        workspaceClearRetry(instance, true);
        const attempt = instance.workspaceRetryAttempt || 0;
        const delay = WS_MODEL.backoffDelay(attempt);
        instance.workspaceRetryAt = Date.now() + delay;
        instance.workspaceRetryTick = setInterval(bindInstance(instance, workspaceRenderBanner), 1000);
        instance.workspaceRetryTimer = setTimeout(bindInstance(instance, () => {
            workspaceClearRetry(instance, true);
            instance.workspaceRetryAttempt = attempt + 1;
            workspaceReconnect({ auto: true });
        }), delay);
    }

    async function workspaceReconnect(options = {}) {
        const target = state;
        if (!workspaceIsRemote(target) || target.workspaceStatus === 'connecting' || target.workspaceSwitching) return false;
        if (!options.auto) {
            workspaceClearRetry(target);
            target.workspaceWasLost = true; // a manual reconnect refreshes everything
        }
        const ok = await workspaceConnectActive(target, options);
        if (ok && isLiveInstance(target)) runWithInstance(target, workspaceAfterReconnect);
        return ok;
    }

    function workspaceAfterReconnect() {
        const instance = state;
        const wasLost = instance.workspaceWasLost;
        instance.workspaceWasLost = false;
        workspaceClearRetry(instance);
        workspaceRenderChrome();
        if (!wasLost) return;
        flashStatus(tr('codeStudio.workspaceReconnected', 'Reconnected to {{host}}', { host: workspaceHostLabel() }));
        const open = typeof WebSocket !== 'undefined' ? WebSocket.OPEN : 1;
        if (canWrite() && (instance.terminalSessions || []).every(session => !session.ws || session.ws.readyState !== open)) {
            closeTerminalSessionSockets(instance);
            startTerminal();
            renderTerminal();
        }
        workspaceCatchUp();
    }

    // The files can be read again: everything that shows them asks once more.
    function workspaceCatchUp() {
        const instance = state;
        filesChangedOnDisk(null, { only: instance });
        restoreFolders();
        if (instance.lsp) {
            Object.keys(instance.lsp.connections).forEach(language => {
                const conn = instance.lsp.connections[language];
                if (conn.state === 'error' || conn.state === 'disconnected') lspRestart(language);
            });
        }
    }

    // A remote shell that closes may mean the SSH connection broke: one connect call tells (and redials).
    function workspaceTerminalClosed() {
        const instance = state;
        if (!workspaceIsRemote(instance) || instance.workspaceStatus !== 'connected' || instance.workspaceSwitching) return;
        const id = instance.workspaceId;
        apiClient.connectWorkspace(id).then(payload => {
            if (isLiveInstance(instance) && instance.workspaceId === id) instance.workspace = WS_MODEL.mergeWorkspace(instance.workspace, payload);
        }, err => {
            if (isLiveInstance(instance) && instance.workspaceId === id) runWithInstance(instance, () => workspaceConnectFailed(err));
        });
    }

    function workspaceForgetMissing() {
        const instance = state;
        if (instance.workspaceForgetting) return;
        instance.workspaceForgetting = true;
        const id = instance.workspaceId;
        instance.workspaces = (instance.workspaces || []).filter(ws => ws.id !== id);
        switchWorkspace(WS_MODEL.LOCAL_ID).then(ok => {
            if (ok) forgetSessions(id);
            if (!isLiveInstance(instance)) return;
            runWithInstance(instance, () => showWorkspaceTrouble('workspace_not_found', ok ? tr('codeStudio.workspaceMissingHint', 'Code Studio shows the container instead.') : ''));
        }).finally(() => { instance.workspaceForgetting = false; });
    }

    // --- Switching -----------------------------------------------------------------------------

    // Everything the window has to let go of: saves and renames end first, unsaved text and running programs are asked about.
    // Called again after the connection, it only asks about what has come since; given knows what was given up already.
    async function workspaceSettle(target, next, given) {
        const workspace = runWithInstance(target, () => workspaceDisplayLabel(next));
        do {
            if (!await textMayGo(target, () => target.openTabs, {
                given,
                question: () => (canWrite() ? { message: tr('codeStudio.workspaceUnsaved', '{{workspace}} is opened next. Without saving, your changes are lost.', { workspace }) } : {}),
                failed: () => showNotice({ tone: 'warning', text: tr('codeStudio.workspaceStays', '{{workspace}} was not opened', { workspace }), detail: tr('codeStudio.workspaceStaysHint', 'Some files could not be saved.') })
            })) return false;
            if (!await terminalSettle(target, next, given) || !await auraMayGo(target)) return false;
        } while (target.openTabs.some(tab => textWouldBeLost(tab, given) || tabWork(tab).length));
        return isLiveInstance(target);
    }

    // The connection to another computer can take long. The window goes on working meanwhile, says where it is going, and the
    // user can call it off. Null when it did not come about.
    async function workspaceConnectNext(target, next, trust) {
        const stop = target.workspaceSwitchStop = new AbortController();
        const giveUp = () => stop.abort();
        addDisposer(target, giveUp);
        runWithInstance(target, () => {
            Object.assign(target, { workspaceSwitchTarget: next.id, workspaceSwitchNext: next, workspaceSwitchShown: false });
            workspaceRenderChrome();
        });
        // A fast answer needs no word about it.
        const note = setTimeout(bindInstance(target, () => {
            target.workspaceSwitchShown = true;
            workspaceRenderBanner();
        }), OPEN_NOTE_DELAY_MS);
        try {
            return WS_MODEL.mergeWorkspace(next, await apiClient.connectWorkspace(next.id, trust, stop.signal));
        } catch (err) {
            if (!isLiveInstance(target)) return null;
            runWithInstance(target, () => {
                if (stop.signal.aborted) {
                    flashStatus(tr('codeStudio.workspaceStays', '{{workspace}} was not opened', { workspace: workspaceDisplayLabel(next) }), 4000);
                    return;
                }
                const kind = workspaceErrorKind(err);
                logWorkspaceError('switch', err);
                if (kind === 'workspace_not_found') {
                    target.workspaces = target.workspaces.filter(ws => ws.id !== next.id);
                    showWorkspaceTrouble(kind);
                    return;
                }
                // The dialog has the room for the cause, the remedy and another try.
                openConnectDialog({ deviceId: next.deviceId, path: next.root });
            });
            return null;
        } finally {
            clearTimeout(note);
            target.disposers = target.disposers.filter(item => item !== giveUp);
            if (isLiveInstance(target)) runWithInstance(target, () => {
                Object.assign(target, { workspaceSwitchTarget: '', workspaceSwitchNext: null, workspaceSwitchStop: null });
                workspaceRenderChrome();
            });
        }
    }

    // The last choice counts: a connection that is under way is called off, and a workspace that is still opening is left. While
    // the window asks about the old one, the next choice waits for the answer.
    async function switchWorkspace(id, options = {}) {
        const target = state;
        const nextId = WS_MODEL.normalizeId(id);
        while (target.workspaceSwitching && !target.workspaceTurn.opens) {
            const { id: goesTo, ended } = target.workspaceTurn;
            if (target.workspaceSwitchStop && nextId !== goesTo) target.workspaceSwitchStop.abort();
            await ended;
            if (nextId === goesTo) return target.workspaceId === nextId;
        }
        if (!isLiveInstance(target)) return false;
        if (nextId === target.workspaceId) {
            // Same workspace (a host-key review ended in the dialog): take the fresh data and refresh.
            if (options.workspace && WS_MODEL.isRemote(nextId)) {
                target.workspace = Object.assign({}, target.workspace, options.workspace, { connected: true });
                target.workspaceStatus = 'connected';
                target.workspaceError = null;
                target.workspaceWasLost = true;
                runWithInstance(target, workspaceAfterReconnect);
            }
            return true;
        }
        let next = nextId === WS_MODEL.LOCAL_ID ? WS_MODEL.localWorkspace() : (options.workspace || (target.workspaces || []).find(ws => ws.id === nextId));
        if (!next) return false;
        const turn = target.workspaceTurn = { id: nextId, opens: false }; // opens: the window has turned already, the rest may be left
        turn.ended = new Promise(resolve => { turn.end = resolve; });
        target.workspaceSwitching = true;
        const given = new Map();
        try {
            if (!await workspaceSettle(target, next, given)) return false;
            if (next.kind === 'ssh' && !options.connected) {
                next = await workspaceConnectNext(target, next, options.trust || '');
                // Somebody may have gone on typing for a minute.
                if (!next || !await workspaceSettle(target, next, given)) return false;
            }
            if (!isLiveInstance(target)) return false;
            runWithInstance(target, () => workspaceActivate(next));
            turn.opens = true;
            const opened = runAsyncStep(target, () => workspaceOpen());
            if (next.kind === 'ssh') return await opened;
            // A container that takes minutes, or has trouble, opens the workspace later. The way back stays free meanwhile.
            opened.catch(err => { if (isLiveInstance(target)) runWithInstance(target, () => showOperationError(err)); });
            await Promise.race([opened, containerSettles().then(() => (target.containerWait ? null : opened))]);
            return isLiveInstance(target);
        } finally {
            if (target.workspaceTurn === turn) target.workspaceSwitching = false;
            turn.end();
        }
    }

    // The files and the tabs of the workspace that the window has just turned to. Everything stops when the window closes or
    // turns to another one meanwhile, also when it comes back to this one later. container: what the server has just said
    // about it.
    async function workspaceOpen({ container } = {}) {
        const target = state;
        const visit = target.workspaceVisit = Symbol('workspace');
        const here = () => isLiveInstance(target) && target.workspaceVisit === visit;
        if (!workspaceIsRemote(target) && !await openContainer(target, here, container)) return false;
        const steps = [() => { restoreFolders(); return refreshFiles(WORKSPACE_ROOT); }, restoreTabs, workspaceReady];
        for (const step of steps) {
            if (!here()) return false;
            await runAsyncStep(target, step);
        }
        return isLiveInstance(target);
    }

    // Tears the old workspace down (explorer, search, git, problems, terminals, LSP, tabs) and applies the new session.
    function workspaceActivate(next) {
        const instance = state;
        const questions = cancelQuestions(instance); // They are about the old one.
        saveState(); // the leaving workspace's session
        leaveCommitDraft();
        closeOverlays(instance.windowId);
        instance.booted = instance.tabsKnown = instance.containerWait = false;
        instance.workspaceVisit = null; // Whoever still opened the old one stops, see workspaceOpen().
        coverEditor(tr('codeStudio.openingWorkspace', 'Opening {{name}}…', { name: workspaceDisplayLabel(next) }));
        // Requests of the old workspace that are still in flight must not land in the new one.
        instance.treeRequest = instance.openRequest = instance.pathRequest = instance.gitRequest = Symbol('workspace');
        leaveAura();
        closeTerminalSessionSockets(instance);
        leaveRuns();
        lspShutdownInstance(instance);
        if (instance.findOpen) closeFindWidget();
        instance.openTabs.forEach(tab => {
            dropDraft(tab); // What is unsaved now was given up.
            destroyTabView(tab, true);
        });
        instance.openTabs = [];
        instance.activeTabIndex = -1;
        resetSplitState();
        resetPreview(); // A preview token names one workspace; close the pane and drop the token
        instance.files = [];
        instance.filesLoaded = false;
        instance.treeError = '';
        instance.gitRepository = '';
        instance.treeCache = {};
        instance.expandedDirs.clear();
        instance.currentPath = instance.selectedDir = WORKSPACE_ROOT;
        instance.searchResults = [];
        instance.searchPerformed = false;
        instance.searchTruncated = false;
        instance.gitReview = newGitReview();
        instance.gitIdentityName = instance.gitIdentityEmail = '';
        instance.gitIdentityPrompt = false;
        instance.gitIsRepo = null;
        instance.gitBranch = '';
        instance.gitChanges = [];
        instance.gitLog = [];
        instance.gitHistory = [];
        instance.gitCommitMessage = '';
        instance.outputLines = [];
        instance.workspaceId = next.id;
        instance.workspace = next.kind === 'ssh' ? next : null;
        instance.workspaceStatus = next.kind === 'ssh' ? 'connected' : 'local';
        instance.workspaceError = null;
        instance.workspaceWasLost = false;
        workspaceClearRetry(instance);
        wakeContainerWaiters();
        rememberWorkspace(next.id);
        forgetLaunchPath(instance);
        applyWorkspaceSession(next.id);
        setProblems([]);
        hideNotice(); // It is about the old workspace, and its buttons do nothing in the new one, which may take long to open.
        if (questions) showNotice({
            tone: 'warning', stays: true, text: tr('codeStudio.questionGivenUp', 'The question was closed, and nothing was changed'),
            detail: tr('codeStudio.questionGivenUpHint', 'It was about the workspace that was open before. Now it is {{workspace}}.', { workspace: workspaceDisplayLabel(next) })
        });
        renderTabs();
        renderBreadcrumbs();
        renderSearchPanel();
        refreshViews();
        renderWindowMenus();
        workspaceRenderChrome();
    }
