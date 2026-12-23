    // Folders on other computers: the right side of the connect dialog: the connection, the folder browser, the question
    // about a new key, what went wrong, and opening the folder.

    function dialogDestroyEmbed(dialog) {
        const embed = dialog.embed;
        dialog.embed = null;
        dialog.target = '';
        if (embed && embed.handle) { try { embed.handle.destroy(); } catch (_) { /* already gone */ } }
        const host = dialog.part('[data-wsd-embed]');
        if (host) host.replaceChildren();
    }

    // The central picker lists through this source; absolute paths, home is the first path the server reports.
    function dialogSource(dialog, deviceId) {
        const device = dialogDevice(dialog);
        return {
            id: 'ssh-' + deviceId,
            label: device ? device.name : tr('codeStudio.workspacePathLabel', 'Folder path'),
            rootLabel: '/',
            style: 'absolute',
            get home() { return dialog.home[deviceId] || ''; },
            async list(rawPath) {
                const home = dialog.home[deviceId] || '';
                // The picker starts at '/'; until the home folder is known the first listing is the home folder.
                const path = rawPath && (home || rawPath !== '/') ? WS_MODEL.normalizeRemotePath(WS_MODEL.expandHome(rawPath, home), home || '/') : '';
                // '~' before the first listing is the home folder, which the server lists when no path is sent.
                const requestPath = path.startsWith('~') ? '' : path;
                const listing = WS_MODEL.normalizeBrowse(await apiClient.remoteBrowse(deviceId, requestPath, dialog.trusted[deviceId] || ''));
                if (!requestPath && !dialog.home[deviceId]) dialog.home[deviceId] = listing.path;
                return { path: listing.path, entries: listing.entries.map(entry => ({ name: entry.name, path: entry.path, type: entry.dir ? 'directory' : 'file', badge: entry.git ? { text: 'git', title: 'Git' } : undefined })) };
            }
        };
    }

    function dialogStartEmbed(dialog, rawPath, focus) {
        dialogDestroyEmbed(dialog);
        dialog.browse = null;
        const device = dialogDevice(dialog);
        const pickers = window.AuraDesktopFileDialogs;
        if (!device || !pickers || typeof pickers.embed !== 'function') {
            dialog.browse = { path: '', hostKey: null, error: Object.assign(workspaceTrouble(device ? 'other' : 'device_not_found'), { retry: null }) };
            renderDialogBrowser(dialog);
            renderDialogFooter(dialog);
            return;
        }
        setDialogCheck(dialog, 'checking');
        renderDialogBrowser(dialog);
        renderDialogFooter(dialog);
        const entry = { deviceId: device.id, focus, handle: null, listed: false };
        const inDialog = callback => runWithInstance(dialog.instance, callback);
        dialog.embed = entry;
        entry.handle = pickers.embed(dialog.part('[data-wsd-embed]'), {
            mode: 'select-folder',
            source: dialogSource(dialog, device.id),
            initialPath: rawPath,
            compact: true,
            onChange: info => {
                if (dialog.embed !== entry) return;
                if (info && info.failed) {
                    dialog.target = '';
                    inDialog(() => renderDialogFooter(dialog));
                    return;
                }
                entry.listed = true;
                dialog.target = info && info.target ? String(info.target) : '';
                dialog.openError = '';
                inDialog(() => {
                    if (dialog.browse) {
                        dialog.browse = null;
                        renderDialogBrowser(dialog);
                    }
                    if (!dialog.check || dialog.check.state !== 'ok') setDialogCheck(dialog, 'ok');
                    renderDialogFooter(dialog);
                    if (dialog.openWhenListed) {
                        dialog.openWhenListed = false;
                        dialogOpen(dialog, {});
                    } else if (entry.focus) {
                        entry.focus = false;
                        dialogFocusFolders(dialog);
                    }
                });
            },
            onActivate: () => { if (dialog.embed === entry) inDialog(() => dialogOpen(dialog, {})); },
            onError: (err, path) => {
                if (dialog.embed !== entry) return true;
                // A folder error after a successful listing keeps the picker (breadcrumbs, Retry); everything else gets the full card.
                if (entry.listed && ['not_found', 'not_directory', 'other'].includes(WS_MODEL.classifyError(err))) return false;
                inDialog(() => dialogBrowseFailed(dialog, err, path || '', fingerprint => dialogReload(dialog, path || '', fingerprint)));
                return true;
            }
        });
    }

    // Shows the picker again and lists once more (after "Try again" or after the key was trusted).
    function dialogReload(dialog, path, fingerprint) {
        const embed = dialog.embed;
        if (!dialog.isOpen() || !embed || !embed.handle) return;
        if (fingerprint) dialog.trusted[dialog.deviceId] = fingerprint;
        dialog.browse = null;
        embed.focus = true;
        setDialogCheck(dialog, 'checking');
        renderDialogBrowser(dialog);
        renderDialogFooter(dialog);
        const handle = embed.handle;
        if (path && handle.path !== path) handle.navigate(path);
        else handle.refresh();
    }

    // Puts a question about the key or the reason of a failure in the place of the folders.
    function dialogBrowseFailed(dialog, err, path, retry) {
        if (!dialog.deviceId) return;
        const kind = workspaceErrorKind(err);
        const device = dialogDevice(dialog);
        const body = err && err.body || {};
        const key = { host: String(body.host || (device && device.host) || ''), keyType: String(body.key_type || ''), fingerprint: String(body.fingerprint || ''), retry };
        dialog.target = '';
        dialog.openWhenListed = dialog.openWhenListed && kind === 'unknown_host_key';
        dialog.browse = { path, hostKey: null, error: null };
        if (kind === 'unknown_host_key' && key.fingerprint) dialog.browse.hostKey = key;
        else {
            logWorkspaceError('connection', err);
            dialog.browse.error = Object.assign(workspaceTrouble(kind, { host: device ? device.name : '', path }), { retry, fingerprint: key.fingerprint });
        }
        setDialogCheck(dialog, dialog.browse.hostKey ? 'question' : 'failed');
        renderDialogBrowser(dialog);
        renderDialogFooter(dialog);
        if (dialog.browse.hostKey) focusDialogQuestion(dialog);
    }

    // Asks the computer for its home folder, on the connection that is there or on a new one.
    async function dialogTest(dialog) {
        const deviceId = dialog.deviceId;
        const path = dialog.embed && dialog.embed.handle ? dialog.embed.handle.path : '';
        if (!deviceId || dialog.check && dialog.check.state === 'checking') return;
        const started = performance.now();
        setDialogCheck(dialog, 'checking');
        try {
            await apiClient.remoteBrowse(deviceId, '', dialog.trusted[deviceId] || '');
            if (dialog.isOpen() && dialog.deviceId === deviceId) runWithInstance(dialog.instance, () => setDialogCheck(dialog, 'ok', Math.max(1, Math.round(performance.now() - started))));
        } catch (err) {
            if (dialog.isOpen() && dialog.deviceId === deviceId) runWithInstance(dialog.instance, () => dialogBrowseFailed(dialog, err, path, fingerprint => dialogReload(dialog, path, fingerprint)));
        }
    }

    function setDialogCheck(dialog, status, ms) {
        dialog.check = { state: status };
        const line = dialog.part('[data-wsd-check]');
        const text = {
            checking: tr('codeStudio.workspaceStatusConnecting', 'Connecting…'),
            ok: ms ? tr('codeStudio.workspaceAnswers', 'Answers in {{ms}} ms', { ms }) : tr('codeStudio.workspaceStatusConnected', 'Connected'),
            question: tr('codeStudio.workspaceCheckKey', 'Compare the key'),
            failed: tr('codeStudio.workspaceStatusError', 'Connection failed')
        }[status];
        setAttribute(line, 'data-cs-tone', { ok: 'success', question: 'warning', failed: 'danger' }[status] || 'muted');
        line.innerHTML = (status === 'checking' ? '<span class="cs-loader" aria-hidden="true"></span>' : '<span class="cs-dot" data-cs-tone aria-hidden="true"></span>') + `<span>${esc(text)}</span>`;
        const test = dialog.part('[data-wsd-test]');
        setAttribute(test, 'aria-disabled', status === 'checking' ? 'true' : null); // dialogTest() asks once at a time
        test.hidden = !!dialog.browse;
    }

    /* ---- The key of a new computer ---- */

    // Contract: POST /remote/trust stores the key (and pools the connection); the original call is then repeated.
    async function dialogTrust(dialog) {
        const browse = dialog.browse;
        const key = browse && browse.hostKey;
        const button = dialog.part('[data-wsd-trust]');
        if (!key || !button || button.disabled) return;
        const deviceId = dialog.deviceId;
        button.disabled = true;
        button.setAttribute('aria-busy', 'true');
        keepDialogFocus(dialog);
        try {
            await apiClient.trustRemoteHost(deviceId, key.fingerprint);
        } catch (err) {
            if (dialog.isOpen() && dialog.browse === browse) runWithInstance(dialog.instance, () => dialogBrowseFailed(dialog, err, browse.path, key.retry));
            return;
        }
        if (!dialog.isOpen() || dialog.browse !== browse) return;
        dialog.trusted[deviceId] = key.fingerprint;
        runWithInstance(dialog.instance, () => key.retry(key.fingerprint));
    }

    function dialogComparison(dialog) {
        const field = dialog.part('[data-wsd-compare]');
        const key = dialog.browse && dialog.browse.hostKey;
        return field && key ? WS_MODEL.compareFingerprint(field.value, key.fingerprint) : '';
    }

    function renderDialogComparison(dialog) {
        const result = dialogComparison(dialog);
        const line = dialog.part('[data-wsd-compare-result]');
        const [tone, icon, text] = {
            same: ['success', 'check', tr('codeStudio.workspaceKeySame', 'Both are the same.')],
            different: ['danger', 'warning', tr('codeStudio.workspaceKeyDifferent', 'They differ. Do not connect before you know why.')],
            unreadable: ['muted', 'info', tr('codeStudio.workspaceKeyUnreadable', 'There is no whole fingerprint in this text.')]
        }[result] || ['muted', '', ''];
        setAttribute(line, 'data-cs-tone', tone);
        line.innerHTML = text ? csIcon(icon, 14) + `<span>${esc(text)}</span>` : '';
        dialog.part('[data-wsd-trust]').disabled = result === 'different';
    }

    // The field for the comparison, not the button: a quick Enter must not trust a key that nobody has read.
    function focusDialogQuestion(dialog) {
        const coarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
        dialog.part(coarse ? '[data-wsd-card-title]' : '[data-wsd-compare]').focus();
    }

    function dialogCommandHTML(command) {
        const copy = esc(tr('desktop.copy', 'Copy'));
        return `<span class="cs-wsd-command"><code>${esc(command)}</code><button type="button" class="cs-iconbtn is-small" data-wsd-copy="${esc(command)}" aria-label="${copy}" title="${copy}">${csIcon('copy', 13)}</button></span>`;
    }

    function dialogFingerprintHTML(fingerprint) {
        const { algorithm, groups } = WS_MODEL.fingerprintParts(fingerprint);
        const copy = esc(tr('desktop.copy', 'Copy'));
        return `<div class="cs-wsd-fingerprint"><code><span>${esc(algorithm)}</span>${groups.map(group => `<span>${esc(group)}</span>`).join('')}</code><button type="button" class="cs-iconbtn is-small" data-wsd-copy="${esc(fingerprint)}" aria-label="${copy}" title="${copy}">${csIcon('copy', 13)}</button></div>`;
    }

    function dialogKeyHTML(dialog, key) {
        const device = dialogDevice(dialog);
        const text = (id, fallback, vars) => esc(tr(id, fallback, vars));
        return `<div class="cs-wsd-card cs-wsd-trust" role="group" aria-labelledby="cs-wsd-card-title">
            <h3 class="cs-wsd-card-title" id="cs-wsd-card-title" tabindex="-1" data-wsd-card-title>${csIcon('key', 18)}<span>${text('codeStudio.workspaceNewKeyTitle', 'First connection to {{host}}', { host: device ? device.name : key.host })}</span></h3>
            <p>${text('codeStudio.workspaceKeyIntro', 'This is the fingerprint that Code Studio sees. If the computer itself names the same one, you are talking to the right computer.')}</p>
            ${dialogFingerprintHTML(key.fingerprint)}
            <div class="cs-wsd-steps">
                <p>${text('codeStudio.workspaceKeyHow', 'Enter this on the computer to see its fingerprint:')}</p>
                ${dialogCommandHTML(WS_MODEL.showKeyCommand(key.keyType))}
                <label for="cs-wsd-compare">${text('codeStudio.workspaceKeyPaste', 'Paste the answer here, and Code Studio compares it (optional):')}</label>
                <input class="cs-field" id="cs-wsd-compare" type="text" data-wsd-compare autocomplete="off" spellcheck="false" placeholder="SHA256:…">
                <div class="cs-wsd-compare-result" role="status" data-wsd-compare-result></div>
            </div>
            <div class="cs-wsd-card-actions">
                <button type="button" class="cs-btn is-primary" data-wsd-trust>${text('codeStudio.workspaceTrustConnect', 'Trust and connect')}</button>
                <button type="button" class="cs-btn is-ghost" data-wsd-trust-cancel>${text('desktop.cancel', 'Cancel')}</button>
            </div>
        </div>`;
    }

    /* ---- Drawing ---- */

    function dialogTroubleHTML(dialog, error) {
        const text = (id, fallback) => esc(tr(id, fallback));
        const changed = error.kind === 'host_key_mismatch';
        const command = changed ? WS_MODEL.forgetKeyCommand(dialogDevice(dialog)) : '';
        return `<div class="cs-wsd-card" role="alert" data-wsd-trouble="${esc(error.kind)}">
            <h3 class="cs-wsd-card-title is-danger">${csIcon('warning', 18)}<span>${esc(error.title)}</span></h3>
            <p>${esc(error.text)}</p>
            ${changed && error.fingerprint ? `<p>${text('codeStudio.workspaceKeyNow', 'It now shows this fingerprint:')}</p>${dialogFingerprintHTML(error.fingerprint)}` : ''}
            ${command ? `<p>${text('codeStudio.workspaceKeyForget', 'If you know the reason, forget the old key: enter this on the AuraGo server, then try again.')}</p>${dialogCommandHTML(command)}` : ''}
            <div class="cs-wsd-card-actions">
                ${error.retry ? `<button type="button" class="cs-btn${changed ? '' : ' is-primary'}" data-wsd-retry>${text('codeStudio.previewRetry', 'Try again')}</button>` : ''}
                <button type="button" class="cs-btn is-ghost" data-wsd-other-host>${text('codeStudio.workspaceChooseOther', 'Choose another computer')}</button>
            </div>
        </div>`;
    }

    function renderDialogBrowser(dialog) {
        const status = dialog.part('[data-wsd-status]');
        const host = dialog.part('[data-wsd-embed]');
        const where = dialog.part('[data-wsd-where]');
        const inside = status.contains(document.activeElement) || host.contains(document.activeElement);
        const device = dialogDevice(dialog);
        const browse = dialog.browse;
        where.hidden = !device;
        if (device) {
            setText(where.querySelector('[data-wsd-where-name]'), device.name);
            setText(where.querySelector('[data-wsd-where-address]'), WS_MODEL.deviceAddress(device));
        }
        if (browse && browse.hostKey) status.innerHTML = dialogKeyHTML(dialog, browse.hostKey);
        else if (browse && browse.error) status.innerHTML = dialogTroubleHTML(dialog, browse.error);
        else if (!device) status.innerHTML = `<div class="cs-empty">${csIcon('folder', 28)}<div class="cs-empty-hint">${esc(tr('codeStudio.workspacePickComputer', 'Choose a computer to see its folders.'))}</div></div>`;
        else status.replaceChildren();
        // The picker keeps its own state (folder, focus, scroll): it is only hidden while a card is shown.
        status.hidden = !status.firstChild;
        host.hidden = !device || !!browse;
        dialog.part('[data-wsd-test]').hidden = !!browse;
        const next = inside && browse && browse.error && status.querySelector('[data-wsd-retry], [data-wsd-other-host]');
        if (next) next.focus();
        keepDialogFocus(dialog);
    }

    function dialogFocusFolders(dialog) {
        const host = dialog.part('[data-wsd-embed]');
        if (!host || host.hidden) return;
        const target = host.querySelector('[role="listbox"] [tabindex="0"]') || host.querySelector('[role="listbox"]') || host.querySelector('input, button');
        if (target) target.focus();
    }

    function dialogTargetPath(dialog) {
        return dialog.embed && !dialog.browse ? dialog.target : '';
    }

    function renderDialogFooter(dialog) {
        const device = dialogDevice(dialog);
        const path = dialogTargetPath(dialog);
        const target = dialog.part('[data-wsd-target]');
        const text = device && path ? WS_MODEL.userAtHost(device) + ':' + path : '';
        // A narrow window shows this row only while there are folders to choose from; every other step has its own actions.
        dialog.part('.cs-wsd').toggleAttribute('data-wsd-folders', !!device && !dialog.browse && !dialog.formOpen);
        target.classList.toggle('is-empty', !text);
        setText(target, text || tr('codeStudio.workspaceNoFolder', 'No folder selected'));
        setAttribute(target, 'title', text || null);
        const error = dialog.part('[data-wsd-open-error]');
        error.hidden = !dialog.openError;
        setText(error, dialog.openError);
        const open = dialog.part('[data-wsd-open]');
        open.disabled = !text || dialog.opening || dialog.formOpen;
        setAttribute(open, 'aria-busy', dialog.opening ? 'true' : null);
        setText(open, dialog.opening ? tr('codeStudio.workspaceOpening', 'Opening…') : tr('codeStudio.workspaceOpenFolder', 'Open Folder'));
        keepDialogFocus(dialog);
    }

    /* ---- Opening ---- */

    async function dialogOpen(dialog, options) {
        const device = dialogDevice(dialog);
        const root = dialogTargetPath(dialog);
        if (!device || !root || dialog.opening || dialog.formOpen) return;
        const instance = dialog.instance;
        dialog.opening = true;
        dialog.openError = '';
        renderDialogFooter(dialog);
        const trust = options.trust || dialog.trusted[device.id] || '';
        // A folder that is already in the list keeps its entry with name and tabs.
        const saved = dialogSaved(dialog).find(ws => ws.deviceId === device.id && ws.root === root);
        let workspace;
        try {
            workspace = saved ? WS_MODEL.mergeWorkspace(saved, await apiClient.connectWorkspace(saved.id, trust))
                : WS_MODEL.normalizeWorkspace(await apiClient.createWorkspace(Object.assign({ device_id: device.id, root }, trust ? { trust_host_key: trust } : {})));
            if (!WS_MODEL.isRemote(workspace.id)) throw new Error('no workspace id');
        } catch (err) {
            if (!dialog.isOpen()) return;
            dialog.opening = false;
            runWithInstance(instance, () => dialogOpenFailed(dialog, device, root, err));
            return;
        }
        if (!dialog.isOpen()) return;
        const list = (instance.workspaces || [WS_MODEL.localWorkspace()]).filter(ws => ws.id !== workspace.id);
        list.splice(1, 0, workspace);
        instance.workspaces = list;
        // The dialog stays open while the switch asks about dirty tabs; Cancel there keeps the dialog.
        const switched = await runWithInstance(instance, () => switchWorkspace(workspace.id, { workspace, connected: true }));
        if (!dialog.isOpen()) return;
        dialog.opening = false;
        if (switched) dialog.close(true);
        else runWithInstance(instance, () => renderDialogFooter(dialog));
    }

    function dialogOpenFailed(dialog, device, root, err) {
        const kind = workspaceErrorKind(err);
        if (['not_found', 'not_directory', 'invalid_root', 'other'].includes(kind)) {
            logWorkspaceError('open folder', err);
            dialog.openError = workspaceErrorText(kind, { host: device.name, path: root });
            renderDialogFooter(dialog);
            return;
        }
        dialogBrowseFailed(dialog, err, root, fingerprint => {
            if (kind !== 'unknown_host_key') {
                dialogReload(dialog, root, fingerprint);
                return;
            }
            dialog.browse = null;
            dialog.target = root;
            setDialogCheck(dialog, 'ok');
            renderDialogBrowser(dialog);
            dialogOpen(dialog, { trust: fingerprint });
        });
    }
