    // Workspaces: the container or a folder on an SSH server. The menu and the state in the status bar, the connection with
    // its banner and its retries, the sessions of each workspace, and the switch from one to the other. The calculations
    // are in workspace-model.js, the dialog that connects is in workspace-connect.js.
    // For the other parts: state.workspaceId, activeWorkspace(), workspaceIsRemote(), workspaceHostLabel(),
    // workspaceHas(name), workspaceURL(url), workspaceSocketURL(path, instance), workspaceShellCommand(command).

    const WS_MODEL = window.CodeStudioWorkspaceModel;
    const WS_KEY_FILE_LIMIT = 64 * 1024;

    function workspaceIsRemote(instance = state) { return !!instance && WS_MODEL.isRemote(instance.workspaceId); }
    function activeWorkspace(instance = state) { return (instance && instance.workspace) || WS_MODEL.localWorkspace(); }
    function workspaceHostLabel(ws = activeWorkspace()) { return WS_MODEL.userAtHost(ws); }
    function workspaceDisplayLabel(ws = activeWorkspace()) {
        return ws && ws.kind === 'ssh' ? WS_MODEL.workspaceLabel(ws) : tr('codeStudio.workspaceLocal', 'Local workspace');
    }
    function workspaceURL(url, instance = state || currentInstance()) {
        return WS_MODEL.withWorkspaceQuery(url, instance ? instance.workspaceId : WS_MODEL.LOCAL_ID);
    }
    function workspaceSocketURL(path, instance = state || currentInstance()) {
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
            case 'hostkey': return tr('codeStudio.workspaceTrustTitle', 'Unknown host key');
            case 'error': return tr('codeStudio.workspaceStatusError', 'Connection failed');
            case 'disconnected': return tr('codeStudio.workspaceStatusDisconnected', 'Not connected');
            default: return tr('codeStudio.workspaceLocal', 'Local workspace');
        }
    }
    function workspaceDotState(ws) {
        if (state && ws.id === state.workspaceId) return workspaceChipState();
        return ws.connected ? 'connected' : 'disconnected';
    }
    function workspaceErrorText(kind, details) {
        const vars = Object.assign({ host: workspaceHostLabel(), path: '', error: '' }, details || {});
        switch (kind) {
            case 'host_key_mismatch': return tr('codeStudio.workspaceErrorHostKeyMismatch', 'The host key of {{host}} has changed. Code Studio does not connect until known_hosts is fixed.', vars);
            case 'auth': return tr('codeStudio.workspaceErrorAuth', 'Sign-in to {{host}} failed. Check the user name and the password or key.', vars);
            case 'unreachable': return tr('codeStudio.workspaceErrorUnreachable', '{{host}} cannot be reached.', vars);
            case 'not_directory': return tr('codeStudio.workspaceErrorNotDirectory', '{{path}} is not a folder.', vars);
            case 'not_found': return tr('codeStudio.workspaceErrorNotFound', '{{path}} does not exist.', vars);
            case 'workspace_not_found': return tr('codeStudio.workspaceMissing', 'This SSH workspace no longer exists. Code Studio switched to the local workspace.', vars);
            default: return tr('codeStudio.workspaceErrorOther', 'Something went wrong: {{error}}', vars);
        }
    }
    function workspaceFormErrorText(code) {
        if (code === 'host') return tr('codeStudio.workspaceFormBadHost', 'Enter a host name or IP address, without user or scheme');
        if (code === 'port') return tr('codeStudio.workspaceFormBadPort', 'Port 1–65535');
        if (code === 'key') return tr('codeStudio.workspaceFormBadKey', 'Paste a private key that starts with -----BEGIN');
        return tr('codeStudio.workspaceFormRequired', 'Required');
    }
    function workspaceLastUsedText(ts) {
        const rel = WS_MODEL.relativeTime(ts, Date.now());
        if (!rel) return tr('codeStudio.workspaceNeverUsed', 'Never used');
        try {
            return new Intl.RelativeTimeFormat(document.documentElement.lang || undefined, { numeric: 'auto' }).format(rel.value, rel.unit);
        } catch (_) {
            return new Date(ts).toLocaleDateString();
        }
    }

    // Called by api() in core.js for a failed scoped request of the given workspace.
    function workspaceNoteRequestError(instance, workspaceId, err) {
        if (!isLiveInstance(instance) || !WS_MODEL.isRemote(workspaceId) || instance.workspaceId !== workspaceId) return;
        const kind = WS_MODEL.classifyError(err);
        if (kind === 'unreachable') runWithInstance(instance, () => workspaceMarkLost(err));
        else if (kind === 'workspace_not_found') runWithInstance(instance, workspaceForgetMissing);
    }

    function workspaceApplySession(id) {
        closeTabPicker();
        state.tabNavigation = createTabNavigation();
        const session = WS_MODEL.readSessions(localStorage)[id];
        if (!session) {
            // A new SSH workspace starts empty; local without a stored session keeps the tabs loadState read.
            if (WS_MODEL.isRemote(id)) {
                state.openTabs = [];
                state.activeTabIndex = -1;
                state.recentFiles = [];
                restoreSplitPreference(null);
            }
            return;
        }
        const paths = normalizePersistedPaths(session.openTabs);
        state.openTabs = paths.map(path => ({ path, pinned: session.pinnedTabs.includes(path), content: '', modified: false, language: languageForPath(path), view: null }));
        state.activeTabIndex = paths.length ? Math.min(Math.max(session.activeTabIndex, 0), paths.length - 1) : -1;
        state.recentFiles = normalizePersistedPaths(session.recentFiles);
        restoreSplitPreference(session.split);
    }

    function workspaceSaveSession(session) {
        WS_MODEL.writeSession(localStorage, state.workspaceId, session, Date.now());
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

    function workspaceTerminalLabel(name) { return workspaceIsRemote() ? workspaceHostLabel() + ' · ' + name : name; }
    function workspaceTerminalBanner() {
        return workspaceIsRemote() ? ' (' + workspaceHostLabel() + ':' + WS_MODEL.displayRoot(activeWorkspace()) + ')' : '';
    }
    function workspaceToast(message) {
        const notify = state && state.context && state.context.notify;
        if (typeof notify === 'function') notify({ title: tr('codeStudio.title', 'Code Studio'), message });
        flashStatus(message, 6000);
    }
    // A failed save keeps the tab dirty (saveTab never clears modified on error); remote workspaces also get a toast.
    function workspaceSaveFailed(tab, err) {
        if (!workspaceIsRemote() || !tab) return;
        const kind = WS_MODEL.classifyError(err);
        const error = kind === 'unreachable' ? workspaceErrorText('unreachable') : (err && err.message || String(err || ''));
        workspaceToast(tr('codeStudio.workspaceSaveFailedToast', '{{file}} was not saved. {{error}} Your changes stay in the tab.', { file: baseName(tab.path), error }));
    }

    // --- Banner ----------------------------------------------------------------------------------------

    function workspaceRenderBanner() {
        const banner = shellPart('[data-ws-banner]');
        if (!banner) return;
        const status = state.workspaceStatus;
        const show = workspaceIsRemote() && !state.workspaceSwitching
            && (['lost', 'hostkey', 'error'].includes(status) || (status === 'connecting' && state.workspaceWasLost));
        if (!show) {
            if (!banner.hidden) {
                banner.hidden = true;
                banner.innerHTML = '';
                banner.dataset.signature = '';
                delete banner.dataset.wsBannerState;
            }
            return;
        }
        const host = workspaceHostLabel();
        const error = state.workspaceError || {};
        let text;
        let actions;
        if (status === 'connecting') {
            text = tr('codeStudio.workspaceStatusConnecting', 'Connecting…') + ' ' + host;
            actions = [];
        } else if (status === 'lost') {
            text = tr('codeStudio.workspaceLost', 'Connection to {{host}} lost', { host });
            actions = ['reconnect', 'local'];
        } else if (status === 'hostkey') {
            text = tr('codeStudio.workspaceTrustTitle', 'Unknown host key') + ': ' + host;
            actions = ['review', 'local'];
        } else {
            text = workspaceErrorText(error.kind, { host, path: activeWorkspace().root, error: error.message || '' });
            actions = error.kind === 'host_key_mismatch' ? ['local'] : ['reconnect', 'local'];
        }
        const seconds = status === 'lost' && state.workspaceRetryAt ? Math.max(0, Math.ceil((state.workspaceRetryAt - Date.now()) / 1000)) : -1;
        const detail = seconds >= 0 ? tr('codeStudio.workspaceRetryIn', 'Retrying in {{seconds}} s', { seconds }) : '';
        const signature = [status, text, actions.join(',')].join('|');
        banner.hidden = false;
        banner.dataset.wsBannerState = status;
        if (banner.dataset.signature === signature) {
            // The countdown tick changes only the detail, so focus and screen readers stay calm.
            const countdown = banner.querySelector('[data-ws-banner-detail]');
            if (countdown) countdown.textContent = detail;
            return;
        }
        banner.dataset.signature = signature;
        banner.setAttribute('role', status === 'error' ? 'alert' : 'status');
        const labels = {
            reconnect: tr('codeStudio.workspaceReconnect', 'Reconnect'),
            local: tr('codeStudio.workspaceUseLocal', 'Use local workspace'),
            review: tr('codeStudio.workspaceReviewHostKey', 'Review host key…')
        };
        banner.innerHTML = `<span class="cs-ws-banner-icon">${status === 'connecting' ? '<span class="cs-loader" aria-hidden="true"></span>' : csIcon('warning', 16)}</span>
            <span class="cs-ws-banner-text"><strong>${esc(text)}</strong><span class="cs-ws-banner-detail" data-ws-banner-detail aria-hidden="true">${esc(detail)}</span></span>
            <span class="cs-ws-banner-actions">${actions.map(action => `<button type="button" class="cs-btn is-small${action === 'local' ? '' : ' is-primary'}" data-ws-banner-action="${action}">${esc(labels[action])}</button>`).join('')}</span>`;
        banner.querySelectorAll('[data-ws-banner-action]').forEach(button => button.addEventListener('click', bind(() => workspaceBannerAction(button.dataset.wsBannerAction))));
    }

    function workspaceBannerAction(action) {
        if (action === 'reconnect') workspaceReconnect();
        else if (action === 'local') switchWorkspace(WS_MODEL.LOCAL_ID);
        else if (action === 'review') {
            const ws = activeWorkspace();
            openConnectDialog({ deviceId: ws.deviceId, path: ws.root });
        }
    }

    function workspaceRenderChrome() {
        if (!state || !studioRoot()) return;
        renderDeckState();
        renderStatus();
        workspaceRenderBanner();
        workspaceUpdateWindowTitle();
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

    async function workspaceRemove(id) {
        const target = state;
        const ws = (target.workspaces || []).find(item => item.id === id);
        if (!ws) return;
        const confirmed = await confirmValue(tr('codeStudio.workspaceRemoveConfirm', 'Remove {{workspace}} from the list? The files on the host stay untouched.', { workspace: workspaceDisplayLabel(ws) }), { confirmLabel: tr('codeStudio.workspaceRemove', 'Remove'), confirmIcon: 'trash' });
        if (!confirmed || !isLiveInstance(target)) return;
        if (target.workspaceId === id && !await runWithInstance(target, () => switchWorkspace(WS_MODEL.LOCAL_ID))) return;
        try {
            await apiClient.deleteWorkspace(id);
        } catch (err) {
            if (!isLiveInstance(target)) return;
            if (err.status !== 404) {
                runWithInstance(target, () => workspaceToast(workspaceErrorText('other', { error: err.message })));
                return;
            }
        }
        if (!isLiveInstance(target)) return;
        WS_MODEL.forgetSession(localStorage, id);
        target.workspaces = (target.workspaces || []).filter(item => item.id !== id);
        runWithInstance(target, workspaceRenderChrome);
    }

    // --- Boot, connect, reconnect --------------------------------------------------------------

    async function workspaceBoot(instance) {
        const target = instance || state;
        if (!isLiveInstance(target)) return;
        addDisposer(target, () => workspaceClearRetry(target));
        const wanted = WS_MODEL.readActive(localStorage);
        await workspaceLoadList(target);
        if (!isLiveInstance(target)) return;
        const saved = wanted !== WS_MODEL.LOCAL_ID ? (target.workspaces || []).find(ws => ws.id === wanted) : null;
        runWithInstance(target, () => {
            if (saved) {
                target.workspaceId = saved.id;
                target.workspace = saved;
                target.workspaceStatus = 'connecting';
            } else if (wanted !== WS_MODEL.LOCAL_ID) {
                WS_MODEL.writeActive(localStorage, WS_MODEL.LOCAL_ID);
            }
            workspaceApplySession(target.workspaceId);
            renderTabs();
            workspaceRenderChrome();
        });
        if (saved) await workspaceConnectActive(target);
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
        const kind = WS_MODEL.classifyError(err);
        if (kind === 'workspace_not_found') {
            workspaceForgetMissing();
            return;
        }
        instance.workspaceError = { kind, message: err && err.message ? err.message : String(err || '') };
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
        refreshFiles(instance.currentPath);
        scheduleGitRefresh();
        const open = typeof WebSocket !== 'undefined' ? WebSocket.OPEN : 1;
        if (canWrite() && (instance.terminalSessions || []).every(session => !session.ws || session.ws.readyState !== open)) {
            closeTerminalSessionSockets(instance);
            startTerminal();
            renderTerminal();
        }
        if (instance.lsp) {
            Object.keys(instance.lsp.connections).forEach(language => {
                const conn = instance.lsp.connections[language];
                if (conn.state === 'error' || conn.state === 'disconnected') lspRestart(language);
            });
        }
        instance.openTabs.forEach(tab => reloadCleanTabFromDisk(instance, tab));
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
        workspaceToast(tr('codeStudio.workspaceMissing', 'This SSH workspace no longer exists. Code Studio switched to the local workspace.'));
        switchWorkspace(WS_MODEL.LOCAL_ID).then(ok => {
            if (ok) WS_MODEL.forgetSession(localStorage, id);
        }).finally(() => { instance.workspaceForgetting = false; });
    }

    // --- Switching -----------------------------------------------------------------------------

    function chooseWorkspaceSwitch(count, label) {
        return new Promise(resolve => {
            const instance = state;
            const overlay = document.createElement('div');
            overlay.className = 'cs-modal-backdrop';
            overlay.innerHTML = `<div class="cs-modal cs-ws-dirty" role="alertdialog" aria-modal="true" aria-labelledby="cs-ws-dirty-title" aria-describedby="cs-ws-dirty-text">
                <h2 class="cs-ws-dialog-title" id="cs-ws-dirty-title">${esc(tr('codeStudio.workspaceDirtyTitle', 'Unsaved changes'))}</h2>
                <p id="cs-ws-dirty-text">${esc(tr('codeStudio.workspaceDirtyPrompt', '{{count}} files have unsaved changes. Save them before switching to {{workspace}}?', { count, workspace: label }))}</p>
                <div class="cs-modal-actions">
                    <button type="button" class="cs-btn" data-choice="cancel">${esc(tr('desktop.cancel', 'Cancel'))}</button>
                    <button type="button" class="cs-btn is-danger" data-choice="discard">${esc(tr('codeStudio.discard', 'Discard'))}</button>
                    <button type="button" class="cs-btn is-primary" data-choice="save"${canWrite(instance) ? '' : ' disabled'}>${esc(tr('codeStudio.saveAll', 'Save All'))}</button>
                </div>
            </div>`;
            document.body.appendChild(overlay);
            const release = trapDialogFocus(overlay);
            let settled = false;
            let unregister = () => {};
            const done = choice => {
                if (settled) return;
                settled = true;
                unregister();
                overlay.remove();
                release();
                resolve(choice);
            };
            runWithInstance(instance, () => { unregister = registerDisposer(() => done('cancel')); });
            overlay.querySelectorAll('[data-choice]').forEach(button => button.addEventListener('click', () => done(button.dataset.choice)));
            overlay.addEventListener('click', event => { if (event.target === overlay) done('cancel'); });
            overlay.addEventListener('keydown', event => {
                if (event.key !== 'Escape') return;
                event.preventDefault();
                event.stopPropagation();
                done('cancel');
            });
            (overlay.querySelector('[data-choice="save"]:not([disabled])') || overlay.querySelector('[data-choice="cancel"]')).focus();
        });
    }

    // Dirty tabs ask Save all / Discard / Cancel; pending saves finish before the workspace id changes.
    async function workspaceSettleTabs(target, next) {
        const dirty = target.openTabs.filter(tab => tab.modified && !isVirtualTab(tab));
        if (dirty.length) {
            const choice = await runWithInstance(target, () => chooseWorkspaceSwitch(dirty.length, workspaceDisplayLabel(next)));
            if (choice === 'cancel' || !isLiveInstance(target)) return false;
            if (choice === 'save' && !await runWithInstance(target, () => saveAllFiles())) {
                if (isLiveInstance(target)) runWithInstance(target, () => workspaceToast(tr('codeStudio.workspaceSwitchFailed', 'Could not open {{workspace}}: {{error}}', { workspace: workspaceDisplayLabel(next), error: tr('codeStudio.unsavedChanges', 'Unsaved changes') })));
                return false;
            }
        }
        await Promise.all(target.openTabs.map(tab => tab.pendingSave).filter(Boolean));
        return isLiveInstance(target) && !target.openTabs.some(tab => tab.pathMutation);
    }

    async function switchWorkspace(id, options = {}) {
        const target = state;
        if (!isLiveInstance(target) || target.workspaceSwitching) return false;
        const nextId = WS_MODEL.normalizeId(id);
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
        target.workspaceSwitching = true;
        try {
            if (!await workspaceSettleTabs(target, next)) return false;
            if (next.kind === 'ssh' && !options.connected) {
                runWithInstance(target, () => { target.workspaceSwitchTarget = next.id; workspaceRenderChrome(); });
                try {
                    next = WS_MODEL.mergeWorkspace(next, await apiClient.connectWorkspace(next.id, options.trust || ''));
                } catch (err) {
                    if (!isLiveInstance(target)) return false;
                    const kind = WS_MODEL.classifyError(err);
                    const failed = next;
                    runWithInstance(target, () => {
                        if (kind === 'unknown_host_key') openConnectDialog({ deviceId: failed.deviceId, path: failed.root });
                        else workspaceToast(tr('codeStudio.workspaceSwitchFailed', 'Could not open {{workspace}}: {{error}}', { workspace: workspaceDisplayLabel(failed), error: workspaceErrorText(kind, { host: workspaceHostLabel(failed), path: failed.root, error: err.message || String(err) }) }));
                    });
                    return false;
                } finally {
                    if (isLiveInstance(target)) runWithInstance(target, () => { target.workspaceSwitchTarget = ''; workspaceRenderChrome(); });
                }
            }
            if (!isLiveInstance(target)) return false;
            runWithInstance(target, () => workspaceActivate(next));
            await runAsyncStep(target, () => refreshFiles(WORKSPACE_ROOT));
            await runAsyncStep(target, restoreTabs);
            await runAsyncStep(target, workspaceReady);
            return isLiveInstance(target);
        } finally {
            if (isLiveInstance(target)) target.workspaceSwitching = false;
        }
    }

    // Tears the old workspace down (explorer, search, git, problems, terminals, LSP, tabs) and applies the new session.
    function workspaceActivate(next) {
        const instance = state;
        saveState(); // the leaving workspace's session
        closeOverlays(instance.windowId);
        instance.booted = false;
        coverEditor(tr('codeStudio.openingWorkspace', 'Opening {{name}}...', { name: workspaceDisplayLabel(next) }));
        // Requests of the old workspace that are still in flight must not land in the new one.
        instance.treeRequest = instance.openRequest = instance.pathRequest = instance.gitRequest = instance.projectRequest = Symbol('workspace');
        if (instance.agentAbortController) instance.agentAbortController.abort();
        closeTerminalSessionSockets(instance);
        lspShutdownInstance(instance);
        if (instance.findOpen) closeFindWidget();
        instance.openTabs.forEach(tab => destroyTabView(tab, true));
        instance.openTabs = [];
        instance.activeTabIndex = -1;
        resetSplitState();
        resetPreview(); // A preview token names one workspace; close the pane and drop the token
        instance.files = [];
        instance.filesLoaded = false;
        instance.treeError = '';
        instance.project = null;
        instance.gitRepository = '';
        instance.treeCache = {};
        instance.expandedDirs.clear();
        instance.currentPath = instance.selectedDir = WORKSPACE_ROOT;
        instance.searchResults = [];
        instance.searchPerformed = false;
        instance.searchTruncated = false;
        instance.gitReview = newGitReview();
        instance.gitHistoryRequest = Symbol('workspace');
        instance.gitHistoryPath = '';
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
        WS_MODEL.writeActive(localStorage, next.id);
        workspaceApplySession(next.id);
        setProblems([]);
        renderTabs();
        renderBreadcrumbs();
        renderSearchPanel();
        refreshViews();
        renderWindowMenus();
        workspaceRenderChrome();
    }
