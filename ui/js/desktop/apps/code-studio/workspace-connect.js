    // Folders on other computers: the dialog "Connect to SSH folder". On the left the saved folders and the computers, on the
    // right the folders of the chosen computer (workspace-connect-folders.js) or, on the left, the form for a new one
    // (workspace-connect-form.js).

    function openConnectDialog(options = {}) {
        const instance = state;
        if (!isLiveInstance(instance)) return Promise.resolve(false);
        if (instance.workspaceDialog) {
            instance.workspaceDialog.focusFirst();
            return instance.workspaceDialog.promise;
        }
        closeOverlays(instance.windowId);
        const dialog = {
            instance, devices: [], devicesLoading: true, devicesError: null, query: '', deviceId: '', savedId: '', formOpen: false,
            home: {}, trusted: {}, browse: null, embed: null, target: '', openWhenListed: false, opening: false, openError: '', check: null,
            initial: { deviceId: String(options.deviceId || ''), path: String(options.path || '') }
        };
        const text = (key, fallback) => esc(tr(key, fallback));
        const overlay = document.createElement('div');
        overlay.className = 'cs-modal-backdrop cs-wsd-backdrop';
        overlay.innerHTML = `<div class="cs-modal cs-wsd" role="dialog" aria-modal="true" aria-labelledby="cs-wsd-title" tabindex="-1" data-step="list">
            <header class="cs-wsd-head">
                <h2 class="cs-ws-dialog-title" id="cs-wsd-title">${text('codeStudio.workspaceDialogTitle', 'Connect to SSH Folder')}</h2>
                <button type="button" class="cs-iconbtn is-small" data-wsd-close aria-label="${text('desktop.close', 'Close')}" title="${text('desktop.close', 'Close')}">${csIcon('x', 14)}</button>
            </header>
            <div class="cs-wsd-body">
                <section class="cs-wsd-hosts" aria-label="${text('codeStudio.workspaceComputers', 'Computers')}">
                    <div class="cs-wsd-hosts-main" data-wsd-hosts-main>
                        <div class="cs-field">${csIcon('search', 14)}<input type="search" data-wsd-search placeholder="${text('codeStudio.workspaceSearch', 'Find a folder or computer')}" aria-label="${text('codeStudio.workspaceSearch', 'Find a folder or computer')}" aria-controls="cs-wsd-hostlist" autocomplete="off" spellcheck="false"></div>
                        <div class="cs-wsd-hostlist cs-scroll" id="cs-wsd-hostlist" role="listbox" aria-label="${text('codeStudio.workspaceComputers', 'Computers')}" data-wsd-hostlist>
                            <div role="group" aria-label="${text('codeStudio.workspaceSaved', 'Saved folders')}" data-wsd-saved-group hidden><div class="cs-wsd-group" aria-hidden="true">${text('codeStudio.workspaceSaved', 'Saved folders')}</div><div data-wsd-saved-list></div></div>
                            <div role="group" aria-label="${text('codeStudio.workspaceComputers', 'Computers')}" data-wsd-device-group hidden><div class="cs-wsd-group" aria-hidden="true">${text('codeStudio.workspaceComputers', 'Computers')}</div><div data-wsd-device-list></div></div>
                            <div class="cs-wsd-list-note" data-wsd-list-note hidden></div>
                        </div>
                        <button type="button" class="cs-btn" data-wsd-new-host>${csIcon('plus', 14)}<span>${text('codeStudio.workspaceNewComputer', 'New computer')}</span></button>
                    </div>
                    <div class="cs-wsd-form-slot" data-wsd-form-slot hidden></div>
                </section>
                <section class="cs-wsd-browser" aria-label="${text('codeStudio.workspacePathLabel', 'Folder path')}" data-wsd-browser>
                    <div class="cs-wsd-where" data-wsd-where hidden>
                        <button type="button" class="cs-iconbtn cs-wsd-back" data-wsd-back aria-label="${text('codeStudio.workspaceBackToList', 'Back to the list')}" title="${text('codeStudio.workspaceBackToList', 'Back to the list')}">${csIcon('back', 15)}</button>
                        <span class="cs-wsd-host-text"><strong data-wsd-where-name></strong><span class="cs-wsd-host-addr" data-wsd-where-address></span></span>
                        <span class="cs-wsd-check" role="status" data-wsd-check></span>
                        <button type="button" class="cs-btn is-small" data-wsd-test>${text('codeStudio.workspaceTest', 'Test connection')}</button>
                    </div>
                    <div class="cs-wsd-status cs-scroll" data-wsd-status></div>
                    <div class="cs-wsd-embed" data-wsd-embed hidden></div>
                </section>
            </div>
            <footer class="cs-wsd-footer" data-wsd-footer>
                <span class="cs-wsd-target" data-wsd-target></span>
                <button type="button" class="cs-btn is-ghost" data-wsd-cancel>${text('desktop.cancel', 'Cancel')}</button>
                <button type="button" class="cs-btn is-primary" data-wsd-open>${text('codeStudio.workspaceOpenFolder', 'Open Folder')}</button>
                <p class="cs-wsd-open-error" role="alert" data-wsd-open-error hidden></p>
            </footer>
        </div>`;
        document.body.appendChild(overlay);
        const release = trapDialogFocus(overlay);
        let settled = false;
        let unregister = () => {};
        let resolvePromise = () => {};
        dialog.promise = new Promise(resolve => { resolvePromise = resolve; });
        dialog.overlay = overlay;
        dialog.part = selector => overlay.querySelector(selector);
        dialog.close = result => {
            if (settled) return;
            settled = true;
            unregister();
            dialogDestroyEmbed(dialog);
            overlay.remove(); // and with it whatever was typed into the form
            release();
            if (instance.workspaceDialog === dialog) instance.workspaceDialog = null;
            resolvePromise(result);
        };
        dialog.isOpen = () => !settled && isLiveInstance(instance);
        dialog.focusFirst = () => {
            const search = dialog.part('[data-wsd-search]');
            if (!search.closest('[hidden]')) search.focus();
        };
        instance.workspaceDialog = dialog;
        unregister = registerDisposer(() => dialog.close(false));
        wireConnectDialog(dialog);
        renderDialogHosts(dialog);
        renderDialogBrowser(dialog);
        renderDialogFooter(dialog);
        dialog.focusFirst();
        dialogLoadDevices(dialog);
        return dialog.promise;
    }

    const WSD_ACTIONS = {
        'data-wsd-close': dialog => dialog.close(false),
        'data-wsd-cancel': dialog => dialog.close(false),
        'data-wsd-new-host': dialog => dialogOpenForm(dialog),
        'data-wsd-form-cancel': dialog => dialogCloseForm(dialog),
        'data-wsd-key-file': dialog => dialog.part('[data-wsd-key-input]').click(),
        'data-wsd-host': (dialog, element) => dialogSelectDevice(dialog, element.dataset.wsdHost, {}),
        'data-wsd-saved': (dialog, element) => dialogSelectSaved(dialog, element.dataset.wsdSaved, false),
        'data-wsd-back': dialog => dialogClearDevice(dialog),
        'data-wsd-other-host': dialog => dialogClearDevice(dialog),
        'data-wsd-test': dialog => dialogTest(dialog),
        'data-wsd-trust': dialog => dialogTrust(dialog),
        'data-wsd-trust-cancel': dialog => dialogClearDevice(dialog),
        'data-wsd-retry': dialog => dialogRetry(dialog),
        'data-wsd-open': dialog => dialogOpen(dialog, {}),
        'data-wsd-copy': (dialog, element) => copyTextToClipboard(element.dataset.wsdCopy)
    };

    // A control that is hidden or switched off takes the keyboard with it. The dialog itself takes it back, so that Escape and
    // Tab work in every step.
    function keepDialogFocus(dialog) {
        const active = document.activeElement;
        const lost = !active || active === document.body || (dialog.overlay.contains(active) && (active.disabled || !active.getClientRects().length));
        if (lost) dialog.part('.cs-wsd').focus({ preventScroll: true });
    }

    function wireConnectDialog(dialog) {
        const overlay = dialog.overlay;
        const on = (type, handler) => overlay.addEventListener(type, bindInstance(dialog.instance, handler));
        const selector = Object.keys(WSD_ACTIONS).map(name => `[${name}]`).join(',');
        on('mousedown', event => { dialog.backdropDown = event.target === overlay; });
        on('click', event => {
            if (event.target === overlay) {
                if (dialog.backdropDown) dialog.close(false);
                return;
            }
            const element = event.target.closest(selector);
            if (!element || element.disabled) return;
            const name = Object.keys(WSD_ACTIONS).find(attribute => element.hasAttribute(attribute));
            WSD_ACTIONS[name](dialog, element);
        });
        on('dblclick', event => {
            const saved = event.target.closest('[data-wsd-saved]');
            if (saved) dialogSelectSaved(dialog, saved.dataset.wsdSaved, true);
        });
        on('input', event => {
            if (event.target.matches('[data-wsd-search]')) {
                dialog.query = event.target.value;
                renderDialogHosts(dialog);
            } else if (event.target.matches('[data-wsd-compare]')) renderDialogComparison(dialog);
            else if (event.target.closest('[data-wsd-form]')) dialogFormInput(dialog, event.target);
        });
        on('change', event => {
            if (event.target.matches('[data-wsd-auth]')) dialogFormAuth(dialog);
            else if (event.target.matches('[data-wsd-key-input]')) dialogLoadKeyFile(dialog, event.target);
            else if (event.target.matches('[name="host"]')) dialogFormAddress(dialog);
        });
        on('submit', event => {
            event.preventDefault();
            if (event.target.matches('[data-wsd-form]')) dialogSubmitForm(dialog, event.target);
        });
        on('keydown', event => dialogKeydown(dialog, event));
    }

    function dialogKeydown(dialog, event) {
        const target = event.target;
        if (event.key === 'Escape') {
            event.preventDefault();
            event.stopPropagation();
            if (dialog.formOpen) dialogCloseForm(dialog);
            else dialog.close(false);
            return;
        }
        if (event.key === 'Enter' && (event.ctrlKey || event.metaKey) && !dialog.formOpen) {
            event.preventDefault();
            dialogOpen(dialog, {});
            return;
        }
        if (target.closest('[data-wsd-hostlist]')) { dialogHostKeydown(dialog, event); return; }
        if (target.closest('[data-wsd-embed]')) return; // the picker owns its keys; its onActivate opens the folder
        if (target.matches('[data-wsd-search]')) {
            const first = dialog.part('[role="option"]');
            if (event.key === 'ArrowDown' && first) { event.preventDefault(); first.focus(); }
            else if (event.key === 'Enter' && !event.isComposing) {
                event.preventDefault();
                if (first) dialogChooseOption(dialog, first);
            }
            return;
        }
        if (event.key !== 'Enter' || event.isComposing) return;
        // A pasted fingerprint that matches is an answer. Enter alone never trusts a key that nobody has compared.
        if (target.matches('[data-wsd-compare]')) {
            event.preventDefault();
            if (dialogComparison(dialog) === 'same') dialogTrust(dialog);
            return;
        }
        if (dialog.browse || target.closest('form, textarea, button, a, input, [role="option"]')) return;
        event.preventDefault();
        dialogOpen(dialog, {}); // Enter anywhere else opens the folder
    }

    function dialogHostKeydown(dialog, event) {
        const options = Array.from(dialog.overlay.querySelectorAll('[role="option"]'));
        const index = options.indexOf(document.activeElement);
        const next = {
            ArrowDown: options[Math.min(options.length - 1, index + 1)], ArrowUp: options[index - 1],
            Home: options[0], End: options[options.length - 1]
        };
        if (['Enter', ' ', 'ArrowRight'].includes(event.key) && index >= 0) {
            event.preventDefault();
            dialogChooseOption(dialog, options[index]);
        } else if (event.key in next) {
            event.preventDefault();
            if (!next[event.key]) {
                if (event.key === 'ArrowUp') dialog.focusFirst();
                return;
            }
            options.forEach(option => { option.tabIndex = -1; });
            next[event.key].tabIndex = 0;
            next[event.key].focus();
        }
    }

    // Enter on a saved folder means "take me there", on a computer "show me its folders".
    function dialogChooseOption(dialog, option) {
        if (option.dataset.wsdSaved) dialogSelectSaved(dialog, option.dataset.wsdSaved, true);
        else dialogSelectDevice(dialog, option.dataset.wsdHost, { focus: 'list' });
    }

    /* ---- The list ---- */

    function dialogDevice(dialog) {
        return dialog.devices.find(device => device.id === dialog.deviceId) || null;
    }

    function dialogSaved(dialog) {
        return (dialog.instance.workspaces || []).filter(ws => ws.kind === 'ssh');
    }

    async function dialogLoadDevices(dialog) {
        dialog.devicesLoading = true;
        dialog.devicesError = null;
        renderDialogHosts(dialog);
        try {
            const [payload] = await Promise.all([apiClient.remoteDevices(), workspaceLoadList(dialog.instance)]);
            if (!dialog.isOpen()) return;
            dialog.devices = WS_MODEL.sortDevices(WS_MODEL.normalizeDeviceList(payload), dialog.instance.workspaces || []);
        } catch (err) {
            if (!dialog.isOpen()) return;
            logWorkspaceError('computers', err);
            const kind = workspaceErrorKind(err);
            // Without a remote computer in play "unreachable" can only mean AuraGo itself.
            dialog.devicesError = kind === 'unreachable' ? { title: tr('codeStudio.auraOffline', 'No connection to AuraGo.'), text: '' } : runWithInstance(dialog.instance, () => workspaceTrouble(kind));
        }
        dialog.devicesLoading = false;
        runWithInstance(dialog.instance, () => {
            renderDialogHosts(dialog);
            const { deviceId, path } = dialog.initial;
            if (deviceId && !dialog.devicesError) dialogShowDevice(dialog, deviceId, path, false, true);
        });
    }

    function renderDialogHosts(dialog) {
        const list = dialog.part('[data-wsd-hostlist]');
        dialog.part('[data-wsd-hosts-main]').hidden = dialog.formOpen;
        dialog.part('[data-wsd-form-slot]').hidden = !dialog.formOpen;
        dialog.part('.cs-wsd').dataset.step = dialog.deviceId && !dialog.formOpen ? 'folder' : 'list';
        const newHost = dialog.part('[data-wsd-new-host]');
        newHost.disabled = !!dialog.instance.readOnly;
        setAttribute(newHost, 'title', dialog.instance.readOnly ? tr('codeStudio.workspaceFormReadOnly', 'The desktop is read-only: new hosts cannot be added.') : null);
        setAttribute(list, 'aria-busy', dialog.devicesLoading ? 'true' : null);
        const saved = dialog.devicesLoading ? [] : WS_MODEL.filterSaved(dialogSaved(dialog), dialog.query);
        const devices = dialog.devicesLoading ? [] : WS_MODEL.filterDevices(dialog.devices, dialog.query);
        dialog.part('[data-wsd-saved-group]').hidden = !saved.length;
        dialog.part('[data-wsd-device-group]').hidden = !devices.length;
        syncChildren(dialog.part('[data-wsd-saved-list]'), saved.map(ws => ({ key: ws.id, ws })), createDialogOption, (option, item) => updateDialogSaved(dialog, option, item.ws));
        syncChildren(dialog.part('[data-wsd-device-list]'), devices.map(device => ({ key: device.id, device })), createDialogOption, (option, item) => updateDialogDevice(dialog, option, item.device));
        keepOneTabStop(list, '[role="option"]', '[aria-selected="true"]');
        renderDialogListNote(dialog, saved.length + devices.length);
        keepDialogFocus(dialog);
    }

    function renderDialogListNote(dialog, shown) {
        const note = dialog.part('[data-wsd-list-note]');
        const query = dialog.query.trim();
        note.hidden = !dialog.devicesLoading && !dialog.devicesError && !!shown;
        note.toggleAttribute('data-wsd-no-match', !dialog.devicesLoading && !dialog.devicesError && !shown && !!query);
        setAttribute(note, 'role', dialog.devicesError ? 'alert' : null);
        if (note.hidden) note.replaceChildren();
        else if (dialog.devicesLoading) note.innerHTML = '<div class="cs-wsd-skeleton cs-skeleton" aria-hidden="true"></div>'.repeat(3);
        else if (dialog.devicesError) {
            note.innerHTML = `<strong>${esc(dialog.devicesError.title)}</strong><p>${esc(dialog.devicesError.text)}</p><button type="button" class="cs-btn is-small" data-wsd-retry>${esc(tr('codeStudio.previewRetry', 'Try again'))}</button>`;
        } else {
            note.innerHTML = `<p>${esc(query ? tr('codeStudio.workspaceNoMatch', 'Nothing matches “{{query}}”.', { query }) : tr('codeStudio.workspaceNoComputers', 'No computer is saved yet. Add the first one below.'))}</p>`;
        }
    }

    function createDialogOption(item) {
        const option = document.createElement('div');
        option.className = 'cs-row cs-wsd-host';
        option.setAttribute('role', 'option');
        option.tabIndex = -1;
        option.dataset[item.ws ? 'wsdSaved' : 'wsdHost'] = item.key;
        option.innerHTML = `${csIcon(item.ws ? 'folder' : 'server', 16)}<span class="cs-wsd-host-text"><span class="cs-wsd-host-name"></span><span class="cs-wsd-host-addr"></span></span><span class="cs-row-end"></span>`;
        return option;
    }

    function updateDialogOption(option, selected, name, address, end) {
        setAttribute(option, 'aria-selected', String(selected));
        setText(option.querySelector('.cs-wsd-host-name'), name);
        setText(option.querySelector('.cs-wsd-host-addr'), address);
        setAttribute(option, 'title', `${name}\n${address}`);
        const place = option.querySelector('.cs-row-end');
        const connected = end === 'connected';
        setAttribute(place, 'data-cs-tone', connected ? 'success' : null);
        if (!connected) setText(place, end);
        else if (!place.querySelector('.cs-dot')) place.innerHTML = `<span class="cs-dot" data-cs-tone="success"></span><span class="cs-sr">${esc(workspaceStatusText('connected'))}</span>`;
    }

    function updateDialogSaved(dialog, option, ws) {
        updateDialogOption(option, ws.id === dialog.savedId, WS_MODEL.folderName(ws), `${ws.deviceName || ws.host}:${WS_MODEL.displayRoot(ws)}`,
            ws.connected ? 'connected' : workspaceLastUsedText(ws.lastUsedAt));
    }

    function updateDialogDevice(dialog, option, device) {
        updateDialogOption(option, device.id === dialog.deviceId && !dialog.savedId, device.name, WS_MODEL.deviceAddress(device),
            workspaceLastUsedText(WS_MODEL.deviceLastUsed(device, dialog.instance.workspaces || [])));
    }

    /* ---- Choosing ---- */

    function dialogSelectDevice(dialog, id, options) {
        if (!dialog.devices.some(device => device.id === id)) return;
        const changed = dialog.deviceId !== id || !!dialog.savedId;
        dialog.savedId = '';
        dialog.openWhenListed = false;
        dialogShowDevice(dialog, id, options.path || '', options.focus === 'list', changed);
    }

    function dialogSelectSaved(dialog, id, open) {
        const ws = dialogSaved(dialog).find(item => item.id === id);
        if (!ws || dialog.opening) return;
        const changed = dialog.savedId !== id;
        dialog.savedId = id;
        dialog.openWhenListed = open;
        if (!changed && open && dialogTargetPath(dialog) === ws.root) dialogOpen(dialog, {});
        else dialogShowDevice(dialog, ws.deviceId, ws.root, false, changed);
    }

    // changed: whether the right side shows something else until now.
    function dialogShowDevice(dialog, id, path, focus, changed) {
        dialog.deviceId = id;
        dialog.openError = '';
        renderDialogHosts(dialog);
        if (!changed && dialog.embed && !dialog.browse) {
            if (focus) dialogFocusFolders(dialog);
            return;
        }
        dialogStartEmbed(dialog, path, focus);
    }

    function dialogClearDevice(dialog) {
        const was = dialog.savedId ? `[data-wsd-saved="${CSS.escape(dialog.savedId)}"]` : `[data-wsd-host="${CSS.escape(dialog.deviceId)}"]`;
        dialogDestroyEmbed(dialog);
        Object.assign(dialog, { deviceId: '', savedId: '', browse: null, check: null, openWhenListed: false, openError: '' });
        renderDialogHosts(dialog);
        renderDialogBrowser(dialog);
        renderDialogFooter(dialog);
        const option = dialog.part(was);
        if (option) option.focus();
        else dialog.focusFirst();
    }

    function dialogRetry(dialog) {
        if (dialog.devicesError) {
            dialogLoadDevices(dialog);
            return;
        }
        const retry = dialog.browse && dialog.browse.error && dialog.browse.error.retry;
        if (retry) retry('');
    }
