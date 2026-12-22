    // Folders on other computers: the "Connect to SSH Folder" dialog with its host list and the form for a new host.
    // The folder browser, the host key cards and the final step are in workspace-connect-folders.js.

    const WSD_FOCUS_ATTRS = ['data-wsd-trust', 'data-wsd-trust-cancel', 'data-wsd-retry', 'data-wsd-other-host'];

    function wsdSkeleton(count) {
        return Array.from({ length: count }, () => '<div class="cs-wsd-skeleton" aria-hidden="true"></div>').join('');
    }

    function openConnectDialog(options = {}) {
        const instance = state;
        if (!isLiveInstance(instance)) return Promise.resolve(false);
        if (instance.workspaceDialog) {
            instance.workspaceDialog.focusFirst();
            return instance.workspaceDialog.promise;
        }
        closeOverlays(instance.windowId);
        const dialog = {
            instance, devices: [], devicesLoading: true, devicesError: '', query: '', deviceId: '', form: null,
            home: {}, trusted: {}, browse: null, embed: null, target: '', opening: false, openError: '',
            initial: { deviceId: String(options.deviceId || ''), path: String(options.path || '') }
        };
        const overlay = document.createElement('div');
        overlay.className = 'cs-modal-backdrop cs-wsd-backdrop';
        overlay.innerHTML = `<div class="cs-modal cs-wsd" role="dialog" aria-modal="true" aria-labelledby="cs-wsd-title">
            <header class="cs-wsd-head">
                <h2 class="cs-ws-dialog-title" id="cs-wsd-title">${esc(tr('codeStudio.workspaceDialogTitle', 'Connect to SSH Folder'))}</h2>
                <button type="button" class="cs-iconbtn is-small" data-wsd-close aria-label="${esc(tr('desktop.close', 'Close'))}" title="${esc(tr('desktop.close', 'Close'))}">${csIcon('x', 14)}</button>
            </header>
            <div class="cs-wsd-body">
                <section class="cs-wsd-hosts" aria-labelledby="cs-wsd-hosts-title">
                    <div class="cs-wsd-pane-title" id="cs-wsd-hosts-title" data-wsd-hosts-title>${esc(tr('codeStudio.workspaceHosts', 'Hosts'))}</div>
                    <div class="cs-wsd-hosts-main" data-wsd-hosts-main>
                        <input type="search" class="cs-wsd-search" data-wsd-search placeholder="${esc(tr('codeStudio.workspaceSearchHosts', 'Search hosts'))}" aria-label="${esc(tr('codeStudio.workspaceSearchHosts', 'Search hosts'))}" aria-controls="cs-wsd-hostlist" autocomplete="off" spellcheck="false">
                        <div class="cs-wsd-hostlist" id="cs-wsd-hostlist" role="listbox" aria-labelledby="cs-wsd-hosts-title" data-wsd-hostlist></div>
                        <button type="button" class="cs-btn cs-wsd-new-host" data-wsd-new-host>${csIcon('plus', 14)}<span>${esc(tr('codeStudio.workspaceNewHost', 'New SSH Host'))}</span></button>
                    </div>
                    <div class="cs-wsd-form-slot" data-wsd-form-slot hidden></div>
                </section>
                <section class="cs-wsd-browser" aria-label="${esc(tr('codeStudio.workspacePathLabel', 'Folder path'))}" data-wsd-browser><div class="cs-wsd-status" data-wsd-status></div><div class="cs-wsd-embed" data-wsd-embed hidden></div></section>
            </div>
            <footer class="cs-wsd-footer" data-wsd-footer></footer>
        </div>`;
        document.body.appendChild(overlay);
        const release = trapDialogFocus(overlay);
        let settled = false;
        let unregister = () => {};
        let resolvePromise = () => {};
        dialog.promise = new Promise(resolve => { resolvePromise = resolve; });
        dialog.overlay = overlay;
        dialog.close = result => {
            if (settled) return;
            settled = true;
            unregister();
            dialog.form = null; // drops any typed secret
            dialogDestroyEmbed(dialog);
            overlay.remove();
            release();
            if (instance.workspaceDialog === dialog) instance.workspaceDialog = null;
            resolvePromise(result);
        };
        dialog.isOpen = () => !settled && isLiveInstance(instance);
        dialog.focusFirst = () => {
            const search = overlay.querySelector('[data-wsd-search]');
            if (search && !search.closest('[hidden]')) search.focus();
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

    function wireConnectDialog(dialog) {
        const overlay = dialog.overlay;
        const on = (type, handler) => overlay.addEventListener(type, bindInstance(dialog.instance, handler));
        on('mousedown', event => { dialog.backdropDown = event.target === overlay; });
        on('click', event => {
            if (event.target === overlay) {
                if (dialog.backdropDown) dialog.close(false);
                return;
            }
            const el = event.target.closest('[data-wsd-close],[data-wsd-cancel],[data-wsd-new-host],[data-wsd-host],[data-wsd-trust],[data-wsd-trust-cancel],[data-wsd-retry],[data-wsd-other-host],[data-wsd-open],[data-wsd-form-cancel],[data-wsd-key-file],[data-wsd-copy]');
            if (!el || el.disabled || el.getAttribute('aria-disabled') === 'true') return;
            const d = el.dataset;
            if ('wsdClose' in d || 'wsdCancel' in d) dialog.close(false);
            else if ('wsdNewHost' in d) dialogOpenForm(dialog);
            else if ('wsdHost' in d) dialogSelectDevice(dialog, d.wsdHost, {});
            else if ('wsdTrust' in d) dialogTrust(dialog);
            else if ('wsdTrustCancel' in d || 'wsdOtherHost' in d) dialogClearDevice(dialog);
            else if ('wsdRetry' in d) dialogRetry(dialog);
            else if ('wsdOpen' in d) dialogOpen(dialog, {});
            else if ('wsdFormCancel' in d) dialogCloseForm(dialog);
            else if ('wsdKeyFile' in d) { const input = overlay.querySelector('[data-wsd-key-input]'); if (input) input.click(); }
            else if ('wsdCopy' in d) copyTextToClipboard(d.wsdCopy);
        });
        on('input', event => {
            if (event.target.matches('[data-wsd-search]')) {
                dialog.query = event.target.value;
                renderDialogHosts(dialog);
            } else if (event.target.closest('[data-wsd-form]')) {
                dialogFormInput(dialog, event.target);
            }
        });
        on('change', event => {
            if (event.target.matches('[data-wsd-auth]')) dialogFormAuth(dialog);
            else if (event.target.matches('[data-wsd-key-input]')) dialogLoadKeyFile(dialog, event.target);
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
            if (dialog.form) dialogCloseForm(dialog);
            else dialog.close(false);
            return;
        }
        if (event.key === 'Enter' && (event.ctrlKey || event.metaKey) && !dialog.form) {
            event.preventDefault();
            dialogOpen(dialog, {});
            return;
        }
        if (target.closest('[data-wsd-hostlist]')) { dialogHostKeydown(dialog, event); return; }
        if (target.closest('[data-wsd-embed]')) return; // the picker owns its keys; its onActivate opens the folder
        if (target.matches('[data-wsd-search]')) {
            const first = dialog.overlay.querySelector('[data-wsd-host]');
            if (event.key === 'ArrowDown' && first) { event.preventDefault(); first.focus(); }
            else if (event.key === 'Enter' && !event.isComposing) {
                event.preventDefault();
                if (first) dialogSelectDevice(dialog, first.dataset.wsdHost, { focus: 'list' });
            }
            return;
        }
        if (event.key !== 'Enter' || event.isComposing) return;
        if (target.closest('form, textarea, button, a, input, [role="option"]')) return;
        event.preventDefault();
        dialogOpen(dialog, {}); // Enter anywhere else opens the folder
    }

    function dialogHostKeydown(dialog, event) {
        const options = Array.from(dialog.overlay.querySelectorAll('[data-wsd-host]'));
        const index = options.indexOf(document.activeElement);
        let next = null;
        if (event.key === 'ArrowDown') next = options[Math.min(options.length - 1, index + 1)];
        else if (event.key === 'ArrowUp') {
            if (index <= 0) {
                event.preventDefault();
                dialog.overlay.querySelector('[data-wsd-search]').focus();
                return;
            }
            next = options[index - 1];
        } else if (event.key === 'Home') next = options[0];
        else if (event.key === 'End') next = options[options.length - 1];
        else if (['Enter', ' ', 'ArrowRight'].includes(event.key)) {
            if (index >= 0) {
                event.preventDefault();
                dialogSelectDevice(dialog, options[index].dataset.wsdHost, { focus: 'list' });
            }
            return;
        } else return;
        event.preventDefault();
        if (next) {
            options.forEach(option => { option.tabIndex = -1; });
            next.tabIndex = 0;
            next.focus();
        }
    }

    function dialogDevice(dialog) {
        return dialog.devices.find(device => device.id === dialog.deviceId) || null;
    }

    async function dialogLoadDevices(dialog) {
        dialog.devicesLoading = true;
        dialog.devicesError = '';
        renderDialogHosts(dialog);
        try {
            const [payload] = await Promise.all([apiClient.remoteDevices(), workspaceLoadList(dialog.instance)]);
            if (!dialog.isOpen()) return;
            dialog.devices = WS_MODEL.sortDevices(WS_MODEL.normalizeDeviceList(payload), dialog.instance.workspaces || []);
        } catch (err) {
            if (!dialog.isOpen()) return;
            dialog.devicesError = workspaceErrorText('other', { error: err.message || String(err) });
        }
        dialog.devicesLoading = false;
        runWithInstance(dialog.instance, () => {
            renderDialogHosts(dialog);
            const initial = dialog.initial.deviceId;
            if (initial && dialog.devices.some(device => device.id === initial)) dialogSelectDevice(dialog, initial, { path: dialog.initial.path });
        });
    }

    function renderDialogHosts(dialog) {
        const overlay = dialog.overlay;
        const list = overlay.querySelector('[data-wsd-hostlist]');
        overlay.querySelector('[data-wsd-hosts-main]').hidden = !!dialog.form;
        overlay.querySelector('[data-wsd-hosts-title]').hidden = !!dialog.form;
        overlay.querySelector('[data-wsd-form-slot]').hidden = !dialog.form;
        const newHost = overlay.querySelector('[data-wsd-new-host]');
        newHost.disabled = !!dialog.instance.readOnly;
        newHost.title = dialog.instance.readOnly ? tr('codeStudio.workspaceFormReadOnly', 'The desktop is read-only: new hosts cannot be added.') : '';
        if (dialog.devicesLoading) {
            list.setAttribute('aria-busy', 'true');
            list.innerHTML = wsdSkeleton(3);
            return;
        }
        list.removeAttribute('aria-busy');
        if (dialog.devicesError) {
            list.innerHTML = `<div class="cs-wsd-empty" role="alert"><span>${esc(dialog.devicesError)}</span><button type="button" class="cs-btn" data-wsd-retry>${esc(tr('desktop.retry', 'Retry'))}</button></div>`;
            return;
        }
        if (!dialog.devices.length) {
            list.innerHTML = `<div class="cs-wsd-empty">${esc(tr('codeStudio.workspaceNoHosts', 'No SSH hosts in the inventory yet.'))}</div>`;
            return;
        }
        const devices = WS_MODEL.filterDevices(dialog.devices, dialog.query);
        if (!devices.length) {
            list.innerHTML = `<div class="cs-wsd-empty" data-wsd-no-match>${esc(tr('codeStudio.workspaceNoHostMatch', 'No host matches “{{query}}”', { query: dialog.query.trim() }))}</div>`;
            return;
        }
        const hadFocus = list.contains(document.activeElement) ? document.activeElement.dataset.wsdHost : '';
        const focusId = devices.some(device => device.id === dialog.deviceId) ? dialog.deviceId : devices[0].id;
        list.innerHTML = devices.map(device => {
            const selected = device.id === dialog.deviceId;
            return `<div class="cs-wsd-host${selected ? ' is-selected' : ''}" role="option" data-wsd-host="${esc(device.id)}" aria-selected="${selected}" tabindex="${device.id === focusId ? 0 : -1}">
                <span class="cs-wsd-host-icon">${csIcon('server', 16)}</span>
                <span class="cs-wsd-host-text"><span class="cs-wsd-host-name">${esc(device.name)}</span><span class="cs-wsd-host-addr">${esc(WS_MODEL.deviceAddress(device))}</span></span>
                <span class="cs-wsd-host-used">${esc(workspaceLastUsedText(WS_MODEL.deviceLastUsed(device, dialog.instance.workspaces || [])))}</span>
            </div>`;
        }).join('');
        if (hadFocus) {
            const again = Array.from(list.querySelectorAll('[data-wsd-host]')).find(option => option.dataset.wsdHost === hadFocus);
            if (again) again.focus();
        }
    }

    function dialogSelectDevice(dialog, id, options) {
        if (!dialog.devices.some(device => device.id === id)) return;
        const changed = dialog.deviceId !== id;
        dialog.deviceId = id;
        dialog.openError = '';
        renderDialogHosts(dialog);
        if (!changed && dialog.embed && !dialog.browse) {
            if (options.focus === 'list') dialogFocusFolders(dialog);
            return;
        }
        dialogStartEmbed(dialog, options.path || '', options.focus === 'list');
    }

    function dialogClearDevice(dialog) {
        dialogDestroyEmbed(dialog);
        dialog.deviceId = '';
        dialog.browse = null;
        dialog.openError = '';
        renderDialogHosts(dialog);
        renderDialogBrowser(dialog);
        renderDialogFooter(dialog);
        const option = dialog.overlay.querySelector('[data-wsd-host][tabindex="0"]');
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

    function dialogOpenForm(dialog) {
        if (dialog.instance.readOnly) return;
        dialog.form = { values: { name: '', host: '', port: '22', username: '', auth: 'password', secret: '', passphrase: '' }, errors: {}, busy: false, error: '' };
        renderDialogHosts(dialog);
        renderDialogForm(dialog);
        renderDialogFooter(dialog);
        const name = dialog.overlay.querySelector('[data-wsd-form] [name="name"]');
        if (name) name.focus();
    }

    function dialogCloseForm(dialog) {
        dialog.form = null;
        dialog.overlay.querySelector('[data-wsd-form-slot]').innerHTML = '';
        renderDialogHosts(dialog);
        renderDialogFooter(dialog);
        dialog.overlay.querySelector('[data-wsd-new-host]').focus();
    }

    function readDialogForm(formEl) {
        const data = new FormData(formEl);
        const get = name => String(data.get(name) || '');
        return { name: get('name'), host: get('host'), port: get('port'), username: get('username'), auth: get('auth') || 'password', secret: get('secret'), passphrase: get('passphrase') };
    }

    function renderDialogForm(dialog) {
        const slot = dialog.overlay.querySelector('[data-wsd-form-slot]');
        const form = dialog.form;
        if (!slot || !form) return;
        const v = form.values;
        const e = form.errors;
        const attrs = name => `id="cs-wsd-f-${name}" name="${name}" aria-invalid="${e[name] ? 'true' : 'false'}"${e[name] ? ` aria-describedby="cs-wsd-e-${name}"` : ''}`;
        const msg = name => (e[name] ? `<span class="cs-wsd-field-error" id="cs-wsd-e-${name}">${esc(workspaceFormErrorText(e[name]))}</span>` : '');
        const key = v.auth === 'key';
        slot.innerHTML = `<form class="cs-wsd-form" data-wsd-form novalidate aria-labelledby="cs-wsd-form-title">
            <div class="cs-wsd-form-head">
                <button type="button" class="cs-iconbtn is-small" data-wsd-form-cancel aria-label="${esc(tr('codeStudio.workspaceBackToHosts', 'Back to hosts'))}" title="${esc(tr('codeStudio.workspaceBackToHosts', 'Back to hosts'))}">${csIcon('back', 14)}</button>
                <h3 class="cs-wsd-form-title" id="cs-wsd-form-title">${esc(tr('codeStudio.workspaceNewHost', 'New SSH Host'))}</h3>
            </div>
            <div class="cs-wsd-form-fields">
            <div class="cs-wsd-field"><label for="cs-wsd-f-name">${esc(tr('codeStudio.workspaceFormName', 'Name'))}</label><input ${attrs('name')} value="${esc(v.name)}" autocomplete="off" maxlength="80" placeholder="build-box">${msg('name')}</div>
            <div class="cs-wsd-row">
                <div class="cs-wsd-field"><label for="cs-wsd-f-host">${esc(tr('codeStudio.workspaceFormHost', 'Host'))}</label><input ${attrs('host')} value="${esc(v.host)}" autocomplete="off" spellcheck="false" placeholder="192.168.1.20">${msg('host')}</div>
                <div class="cs-wsd-field"><label for="cs-wsd-f-port">${esc(tr('codeStudio.workspaceFormPort', 'Port'))}</label><input ${attrs('port')} value="${esc(v.port)}" inputmode="numeric" autocomplete="off">${msg('port')}</div>
            </div>
            <div class="cs-wsd-field"><label for="cs-wsd-f-username">${esc(tr('codeStudio.workspaceFormUser', 'User'))}</label><input ${attrs('username')} value="${esc(v.username)}" autocomplete="off" spellcheck="false" placeholder="pi">${msg('username')}</div>
            <fieldset class="cs-wsd-auth"><legend>${esc(tr('codeStudio.workspaceFormAuth', 'Sign in with'))}</legend>
                <label><input type="radio" name="auth" value="password" data-wsd-auth${key ? '' : ' checked'}><span>${esc(tr('codeStudio.workspaceFormPassword', 'Password'))}</span></label>
                <label><input type="radio" name="auth" value="key" data-wsd-auth${key ? ' checked' : ''}><span>${esc(tr('codeStudio.workspaceFormKey', 'Private key'))}</span></label>
            </fieldset>
            ${key ? `<div class="cs-wsd-field"><label for="cs-wsd-f-secret">${esc(tr('codeStudio.workspaceFormKey', 'Private key'))}</label><textarea ${attrs('secret')} rows="4" spellcheck="false" autocomplete="off" placeholder="-----BEGIN OPENSSH PRIVATE KEY-----">${esc(v.secret)}</textarea>${msg('secret')}
                    <button type="button" class="cs-btn cs-wsd-keyfile" data-wsd-key-file>${esc(tr('codeStudio.workspaceFormKeyFile', 'Load Key File…'))}</button><input type="file" data-wsd-key-input hidden tabindex="-1"></div>
                <div class="cs-wsd-field"><label for="cs-wsd-f-passphrase">${esc(tr('codeStudio.workspaceFormPassphrase', 'Passphrase (optional)'))}</label><input type="password" ${attrs('passphrase')} value="${esc(v.passphrase)}" autocomplete="off"></div>`
            : `<div class="cs-wsd-field"><label for="cs-wsd-f-secret">${esc(tr('codeStudio.workspaceFormPassword', 'Password'))}</label><input type="password" ${attrs('secret')} value="${esc(v.secret)}" autocomplete="new-password">${msg('secret')}</div>`}
            <p class="cs-wsd-field-hint">${esc(tr('codeStudio.workspaceFormVaultHint', 'The secret is stored in the AuraGo vault and never kept in the browser.'))}</p>
            ${form.error ? `<div class="cs-wsd-open-error" role="alert">${csIcon('warning', 14)}<span>${esc(form.error)}</span></div>` : ''}
            </div>
            <div class="cs-wsd-actions cs-wsd-form-actions">
                <button type="button" class="cs-btn" data-wsd-form-cancel>${esc(tr('desktop.cancel', 'Cancel'))}</button>
                <button type="submit" class="cs-btn is-primary"${form.busy ? ' disabled aria-busy="true"' : ''}>${esc(tr('codeStudio.workspaceFormAdd', 'Add Host'))}</button>
            </div>
        </form>`;
    }

    function dialogFormInput(dialog, input) {
        if (!dialog.form || !input.name) return;
        dialog.form.values[input.name] = input.value;
        if (!dialog.form.errors[input.name]) return;
        delete dialog.form.errors[input.name];
        const field = input.closest('.cs-wsd-field');
        const error = field && field.querySelector('.cs-wsd-field-error');
        if (error) error.remove();
        input.setAttribute('aria-invalid', 'false');
        input.removeAttribute('aria-describedby');
    }

    function dialogFormAuth(dialog) {
        const formEl = dialog.overlay.querySelector('[data-wsd-form]');
        if (!dialog.form || !formEl) return;
        dialog.form.values = Object.assign(readDialogForm(formEl), { secret: '', passphrase: '' });
        delete dialog.form.errors.secret;
        renderDialogForm(dialog);
        const secret = dialog.overlay.querySelector('[data-wsd-form] [name="secret"]');
        if (secret) secret.focus();
    }

    function dialogLoadKeyFile(dialog, input) {
        const file = input.files && input.files[0];
        const formEl = dialog.overlay.querySelector('[data-wsd-form]');
        if (!file || !dialog.form || !formEl) return;
        if (file.size > WS_KEY_FILE_LIMIT) {
            dialog.form.values = readDialogForm(formEl);
            dialog.form.errors.secret = 'key';
            renderDialogForm(dialog);
            return;
        }
        file.text().then(bindInstance(dialog.instance, text => {
            const current = dialog.overlay.querySelector('[data-wsd-form]');
            if (!dialog.isOpen() || !dialog.form || !current) return;
            dialog.form.values = Object.assign(readDialogForm(current), { secret: text });
            delete dialog.form.errors.secret;
            renderDialogForm(dialog);
            const passphrase = dialog.overlay.querySelector('[data-wsd-form] [name="passphrase"]');
            if (passphrase) passphrase.focus();
        }));
    }

    async function dialogSubmitForm(dialog, formEl) {
        const form = dialog.form;
        if (!form || form.busy) return;
        form.values = readDialogForm(formEl);
        const check = WS_MODEL.validateHostForm(form.values);
        form.errors = check.errors;
        form.error = '';
        if (!check.valid) {
            renderDialogForm(dialog);
            const first = dialog.overlay.querySelector('[data-wsd-form] [aria-invalid="true"]');
            if (first) first.focus();
            return;
        }
        form.busy = true;
        renderDialogForm(dialog);
        try {
            const created = await apiClient.createRemoteDevice(check.value);
            if (!dialog.isOpen()) return;
            const device = WS_MODEL.normalizeDevice(created);
            if (!device.id) throw new Error('no device id');
            dialog.devices = [device].concat(dialog.devices.filter(item => item.id !== device.id));
            dialog.form = null; // drops the secret from memory
            runWithInstance(dialog.instance, () => {
                dialog.overlay.querySelector('[data-wsd-form-slot]').innerHTML = '';
                dialog.query = '';
                dialog.overlay.querySelector('[data-wsd-search]').value = '';
                dialogSelectDevice(dialog, device.id, { focus: 'list' });
            });
        } catch (err) {
            if (!dialog.isOpen() || dialog.form !== form) return;
            form.busy = false;
            form.error = tr('codeStudio.workspaceFormSaveFailed', 'Could not add the host: {{error}}', { error: err.message || String(err) });
            runWithInstance(dialog.instance, () => renderDialogForm(dialog));
        }
    }
