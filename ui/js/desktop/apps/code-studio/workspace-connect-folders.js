    // Plan C (SSH workspaces): the right side of the connect dialog: folder browser, host key cards, opening the folder.

    function dialogDestroyEmbed(dialog) {
        const embed = dialog.embed;
        dialog.embed = null;
        dialog.target = '';
        if (embed && embed.handle) { try { embed.handle.destroy(); } catch (_) { /* already gone */ } }
        const host = dialog.overlay && dialog.overlay.querySelector('[data-wsd-embed]');
        if (host) host.replaceChildren();
    }

    // The central picker lists through this source; absolute paths, home is the first path the server reports.
    function dialogSource(dialog, deviceId) {
        return {
            id: 'ssh-' + deviceId,
            label: tr('codeStudio.workspacePathLabel', 'Folder path'),
            icon: '🖥',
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
        const host = dialog.overlay.querySelector('[data-wsd-embed]');
        renderDialogBrowser(dialog);
        renderDialogFooter(dialog);
        if (!device || !host) return;
        const pickers = window.AuraDesktopFileDialogs;
        if (!pickers || typeof pickers.embed !== 'function') {
            dialog.browse = { deviceId: device.id, path: '', hostKey: null, error: { kind: 'other', text: workspaceErrorText('other', { error: 'file picker unavailable' }), retry: null } };
            renderDialogBrowser(dialog);
            return;
        }
        const home = dialog.home[device.id] || '';
        const recent = WS_MODEL.recentRoots(dialog.instance.workspaces || [], device.id).map(root => ({ path: root, label: WS_MODEL.tildePath(root, home) }));
        const entry = { deviceId: device.id, focus, handle: null };
        dialog.embed = entry;
        entry.handle = pickers.embed(host, {
            mode: 'select-folder',
            source: dialogSource(dialog, device.id),
            initialPath: rawPath,
            compact: true,
            recent,
            onChange: info => {
                if (dialog.embed !== entry) return;
                if (info && info.failed) {
                    dialog.target = '';
                    runWithInstance(dialog.instance, () => renderDialogFooter(dialog));
                    return;
                }
                entry.listed = true;
                if (dialog.browse) { dialog.browse = null; runWithInstance(dialog.instance, () => renderDialogBrowser(dialog)); }
                dialog.target = info && info.target ? String(info.target) : '';
                dialog.openError = '';
                runWithInstance(dialog.instance, () => {
                    renderDialogFooter(dialog);
                    if (entry.focus) { entry.focus = false; dialogFocusFolders(dialog); }
                });
            },
            onActivate: () => { if (dialog.embed === entry) runWithInstance(dialog.instance, () => dialogOpen(dialog, {})); },
            onError: (err, path) => {
                if (dialog.embed !== entry) return true;
                // A folder error after a successful listing keeps the picker (breadcrumbs, Retry); everything else gets the full card.
                const kind = WS_MODEL.classifyError(err);
                if (entry.listed && (kind === 'not_found' || kind === 'not_directory' || kind === 'other')) return false;
                runWithInstance(dialog.instance, () => dialogEmbedFailed(dialog, err, path));
                return true;
            }
        });
    }

    function dialogEmbedFailed(dialog, err, path) {
        const deviceId = dialog.deviceId;
        if (!deviceId) return;
        dialog.target = '';
        dialog.browse = { deviceId, path: path || '', hostKey: null, error: null };
        dialogBrowseFailed(dialog, err, path || '', fp => dialogReload(dialog, path || '', fp));
        renderDialogBrowser(dialog);
        renderDialogFooter(dialog);
        const trustButton = dialog.overlay.querySelector('[data-wsd-trust]');
        if (trustButton) trustButton.focus();
    }

    // Shows the picker again and lists once more (after Retry or after the host key was trusted).
    function dialogReload(dialog, path, fingerprint) {
        const embed = dialog.embed;
        if (!dialog.isOpen() || !embed || !embed.handle) return;
        if (fingerprint) dialog.trusted[dialog.deviceId] = fingerprint;
        dialog.browse = null;
        embed.focus = true;
        renderDialogBrowser(dialog);
        renderDialogFooter(dialog);
        const handle = embed.handle;
        if (path && handle.path !== path) handle.navigate(path);
        else handle.refresh();
    }

    function dialogBrowseFailed(dialog, err, path, retry) {
        const kind = WS_MODEL.classifyError(err);
        const device = dialogDevice(dialog);
        const browse = dialog.browse;
        if (path) browse.path = path;
        if (kind === 'unknown_host_key') {
            const body = err.body || {};
            browse.hostKey = { host: String(body.host || (device && device.host) || ''), keyType: String(body.key_type || ''), fingerprint: String(body.fingerprint || ''), retry };
            return;
        }
        browse.error = {
            kind,
            text: workspaceErrorText(kind, { host: device ? WS_MODEL.deviceAddress(device) : '', path: path || browse.path, error: err.message || String(err) }),
            retry: kind === 'host_key_mismatch' ? null : retry
        };
    }

    // Contract: POST /remote/trust stores the key (and pools the connection); the original call is then repeated.
    async function dialogTrust(dialog) {
        const key = dialog.browse && dialog.browse.hostKey;
        if (!key || !key.fingerprint || dialog.trusting) return;
        const deviceId = dialog.deviceId;
        const browse = dialog.browse;
        dialog.trusting = true;
        const button = dialog.overlay.querySelector('[data-wsd-trust]');
        if (button) { button.disabled = true; button.setAttribute('aria-busy', 'true'); }
        try {
            await apiClient.trustRemoteHost(deviceId, key.fingerprint);
        } catch (err) {
            dialog.trusting = false;
            if (!dialog.isOpen() || dialog.browse !== browse) return;
            const kind = WS_MODEL.classifyError(err);
            const device = dialogDevice(dialog);
            browse.hostKey = null;
            browse.error = {
                kind,
                text: workspaceErrorText(kind, { host: device ? WS_MODEL.deviceAddress(device) : '', path: browse.path, error: err.message || String(err) }),
                retry: kind === 'host_key_mismatch' ? null : (fp => dialogReload(dialog, browse.path, fp))
            };
            runWithInstance(dialog.instance, () => { renderDialogBrowser(dialog); renderDialogFooter(dialog); });
            return;
        }
        dialog.trusting = false;
        if (!dialog.isOpen() || dialog.browse !== browse) return;
        dialog.trusted[deviceId] = key.fingerprint;
        key.retry(key.fingerprint);
    }

    function renderDialogBrowser(dialog) {
        const pane = dialog.overlay.querySelector('[data-wsd-browser]');
        const status = pane && pane.querySelector('[data-wsd-status]');
        const host = pane && pane.querySelector('[data-wsd-embed]');
        if (!status || !host) return;
        const active = status.contains(document.activeElement) ? document.activeElement : null;
        const focusAttr = active ? WSD_FOCUS_ATTRS.find(attr => active.hasAttribute(attr)) : '';
        const device = dialogDevice(dialog);
        const browse = dialog.browse;
        let html = '';
        if (!device) {
            html = `<div class="cs-wsd-placeholder">${wsGlyph('folder', 28)}<p>${esc(tr('codeStudio.workspacePickHost', 'Choose a host to see its folders.'))}</p></div>`;
        } else if (browse && browse.hostKey) {
            const key = browse.hostKey;
            html = `<div class="cs-wsd-card cs-wsd-trust" role="group" aria-labelledby="cs-wsd-trust-title">
                <span class="cs-wsd-card-icon">${wsGlyph('key', 20)}</span>
                <h3 class="cs-wsd-card-title" id="cs-wsd-trust-title">${esc(tr('codeStudio.workspaceTrustTitle', 'Unknown host key'))}</h3>
                <p>${esc(tr('codeStudio.workspaceTrustText', 'Code Studio has not connected to {{host}} before. Compare the fingerprint with the one the server shows before you trust it.', { host: key.host }))}</p>
                <dl class="cs-wsd-facts">
                    <dt>${esc(tr('codeStudio.workspaceFormHost', 'Host'))}</dt><dd><code>${esc(key.host)}</code></dd>
                    <dt>${esc(tr('codeStudio.workspaceTrustKeyType', 'Key type'))}</dt><dd><code>${esc(key.keyType)}</code></dd>
                    <dt>${esc(tr('codeStudio.workspaceTrustFingerprint', 'Fingerprint'))}</dt><dd><code>${esc(key.fingerprint)}</code><button type="button" class="cs-icon-button" data-wsd-copy="${esc(key.fingerprint)}" aria-label="${esc(tr('desktop.copy', 'Copy'))}" title="${esc(tr('desktop.copy', 'Copy'))}">${iconMarkup('copy', 'C', 'cs-icon-button-icon', 13)}</button></dd>
                </dl>
                <div class="cs-wsd-card-actions">
                    <button type="button" class="cs-button" data-wsd-trust-cancel>${esc(tr('desktop.cancel', 'Cancel'))}</button>
                    <button type="button" class="cs-button primary" data-wsd-trust>${esc(tr('codeStudio.workspaceTrustContinue', 'Trust and Continue'))}</button>
                </div>
            </div>`;
        } else if (browse && browse.error && browse.error.kind === 'host_key_mismatch') {
            html = `<div class="cs-wsd-card cs-wsd-danger" role="alert">
                <span class="cs-wsd-card-icon">${wsGlyph('warning', 20)}</span>
                <h3 class="cs-wsd-card-title">${esc(tr('codeStudio.workspaceMismatchTitle', 'Host key changed'))}</h3>
                <p>${esc(browse.error.text)}</p>
                <div class="cs-wsd-card-actions"><button type="button" class="cs-button" data-wsd-other-host>${esc(tr('codeStudio.workspaceChooseOtherHost', 'Choose Another Host'))}</button></div>
            </div>`;
        } else if (browse && browse.error) {
            html = `<div class="cs-wsd-card cs-wsd-error" role="alert">${wsGlyph('warning', 18)}<p>${esc(browse.error.text)}</p>${browse.error.retry ? `<button type="button" class="cs-button" data-wsd-retry>${esc(tr('desktop.retry', 'Retry'))}</button>` : ''}</div>`;
        }
        // The picker keeps its own state (folder, focus, scroll): it is only hidden while a card is shown.
        status.innerHTML = html;
        status.hidden = !html;
        host.hidden = !device || !!browse;
        if (active && !status.contains(document.activeElement)) {
            const target = (focusAttr && status.querySelector('[' + focusAttr + ']:not([disabled])')) || status.querySelector('[data-wsd-trust], [data-wsd-other-host], [data-wsd-retry]');
            if (target) target.focus();
        }
    }

    function dialogFocusFolders(dialog) {
        const host = dialog.overlay.querySelector('[data-wsd-embed]');
        if (!host || host.hidden) return;
        const target = host.querySelector('[role="listbox"] [tabindex="0"]') || host.querySelector('[role="listbox"]') || host.querySelector('input, button');
        if (target) target.focus();
    }

    function dialogTargetPath(dialog) {
        return dialog.embed && !dialog.browse ? dialog.target : '';
    }

    function renderDialogFooter(dialog) {
        const footer = dialog.overlay.querySelector('[data-wsd-footer]');
        if (!footer) return;
        const device = dialogDevice(dialog);
        const target = dialogTargetPath(dialog);
        const ready = !!device && !!target && !dialog.opening && !dialog.form;
        const preview = device && target ? WS_MODEL.userAtHost(device) + ':' + target : '';
        const focused = footer.contains(document.activeElement) ? (document.activeElement.hasAttribute('data-wsd-open') ? '[data-wsd-open]' : '[data-wsd-cancel]') : '';
        footer.innerHTML = `${preview ? `<code class="cs-wsd-target" data-wsd-target title="${esc(preview)}">${esc(preview)}</code>` : `<span class="cs-wsd-target is-empty" data-wsd-target>${esc(tr('codeStudio.workspaceNoFolder', 'No folder selected'))}</span>`}
            ${dialog.openError ? `<div class="cs-wsd-open-error" role="alert">${wsGlyph('warning', 14)}<span>${esc(dialog.openError)}</span></div>` : ''}
            <div class="cs-wsd-actions">
                <button type="button" class="cs-button" data-wsd-cancel>${esc(tr('desktop.cancel', 'Cancel'))}</button>
                <button type="button" class="cs-button primary" data-wsd-open${ready ? '' : ' disabled aria-disabled="true"'} aria-busy="${dialog.opening}">${dialog.opening ? '<span class="cs-ws-spinner" aria-hidden="true"></span>' : ''}<span>${esc(dialog.opening ? tr('codeStudio.workspaceOpening', 'Opening…') : tr('codeStudio.workspaceOpenFolder', 'Open Folder'))}</span></button>
            </div>`;
        if (focused) {
            const el = footer.querySelector(focused);
            (el && !el.disabled ? el : footer.querySelector('[data-wsd-cancel]')).focus();
        }
    }

    async function dialogOpen(dialog, options) {
        const device = dialogDevice(dialog);
        const root = dialogTargetPath(dialog);
        if (!device || !root || dialog.opening || dialog.form) return;
        const instance = dialog.instance;
        dialog.opening = true;
        dialog.openError = '';
        renderDialogFooter(dialog);
        const trust = options.trust || dialog.trusted[device.id] || '';
        let workspace;
        try {
            const body = { device_id: device.id, root };
            if (trust) body.trust_host_key = trust;
            workspace = WS_MODEL.normalizeWorkspace(await apiClient.createWorkspace(body));
            if (!WS_MODEL.isRemote(workspace.id)) throw new Error('no workspace id');
        } catch (err) {
            if (!dialog.isOpen()) return;
            dialog.opening = false;
            const kind = WS_MODEL.classifyError(err);
            runWithInstance(instance, () => {
                if (kind === 'unknown_host_key') {
                    const b = err.body || {};
                    dialog.browse = {
                        deviceId: device.id, path: root, error: null,
                        hostKey: {
                            host: String(b.host || device.host), keyType: String(b.key_type || ''), fingerprint: String(b.fingerprint || ''),
                            retry: fp => {
                                dialog.browse = null;
                                dialog.trusted[device.id] = fp;
                                renderDialogBrowser(dialog);
                                dialogOpen(dialog, { trust: fp });
                            }
                        }
                    };
                    renderDialogBrowser(dialog);
                    const trustButton = dialog.overlay.querySelector('[data-wsd-trust]');
                    if (trustButton) trustButton.focus();
                } else if (kind === 'host_key_mismatch') {
                    dialog.browse = { deviceId: device.id, path: root, hostKey: null, error: { kind, text: workspaceErrorText(kind, { host: device.host }), retry: null } };
                    renderDialogBrowser(dialog);
                } else {
                    dialog.openError = workspaceErrorText(kind, { host: WS_MODEL.deviceAddress(device), path: root, error: err.message || String(err) });
                }
                renderDialogFooter(dialog);
            });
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
