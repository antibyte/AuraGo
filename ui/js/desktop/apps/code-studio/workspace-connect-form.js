    // Folders on other computers: the form for a new computer. It is built once. A password or a key is only ever in its
    // input: it is read when the form is sent, never kept in the state, and goes away with the form.

    const WS_KEY_FILE_LIMIT = 64 * 1024;

    function dialogOpenForm(dialog) {
        if (dialog.instance.readOnly) return;
        dialog.formOpen = true;
        const text = (key, fallback) => esc(tr(key, fallback));
        const field = (name, label, control) => `<div class="cs-wsd-field" data-wsd-field="${name}"><label for="cs-wsd-f-${name}">${label}</label>${control(`id="cs-wsd-f-${name}" name="${name}" autocomplete="off" spellcheck="false"`)}<p class="cs-wsd-field-error" id="cs-wsd-e-${name}" hidden></p></div>`;
        const slot = dialog.part('[data-wsd-form-slot]');
        slot.innerHTML = `<form class="cs-wsd-form" data-wsd-form novalidate aria-labelledby="cs-wsd-form-title">
            <div class="cs-wsd-form-head">
                <button type="button" class="cs-iconbtn is-small" data-wsd-form-cancel aria-label="${text('codeStudio.workspaceBackToList', 'Back to the list')}" title="${text('codeStudio.workspaceBackToList', 'Back to the list')}">${csIcon('back', 14)}</button>
                <h3 class="cs-wsd-form-title" id="cs-wsd-form-title">${text('codeStudio.workspaceNewComputer', 'New computer')}</h3>
            </div>
            <div class="cs-wsd-form-fields cs-scroll">
                <div class="cs-wsd-row">
                    ${field('host', text('codeStudio.workspaceFormAddress', 'Address'), attrs => `<input class="cs-field" ${attrs} maxlength="255" placeholder="192.168.1.20">`)}
                    ${field('port', text('codeStudio.workspaceFormPort', 'Port'), attrs => `<input class="cs-field" ${attrs} maxlength="5" inputmode="numeric" value="22">`)}
                </div>
                ${field('username', text('codeStudio.workspaceFormUser', 'User'), attrs => `<input class="cs-field" ${attrs} maxlength="64" placeholder="pi">`)}
                <fieldset class="cs-wsd-auth"><legend>${text('codeStudio.workspaceFormAuth', 'Sign in with')}</legend><div>
                    <label><input type="radio" name="auth" value="password" data-wsd-auth checked><span>${text('codeStudio.workspaceFormPassword', 'Password')}</span></label>
                    <label><input type="radio" name="auth" value="key" data-wsd-auth><span>${text('codeStudio.workspaceFormKey', 'Private key')}</span></label>
                </div></fieldset>
                <div data-wsd-auth-part="password">${field('password', text('codeStudio.workspaceFormPassword', 'Password'), attrs => `<input class="cs-field" type="password" ${attrs.replace('"off"', '"new-password"')}>`)}</div>
                <div class="cs-wsd-key" data-wsd-auth-part="key" hidden>
                    ${field('key', text('codeStudio.workspaceFormKey', 'Private key'), attrs => `<textarea class="cs-field" ${attrs} rows="4" placeholder="-----BEGIN OPENSSH PRIVATE KEY-----"></textarea>`)}
                    <button type="button" class="cs-btn is-small" data-wsd-key-file>${csIcon('file', 14)}<span>${text('codeStudio.workspaceFormKeyFile', 'Load Key File…')}</span></button><input type="file" data-wsd-key-input hidden tabindex="-1">
                    ${field('passphrase', text('codeStudio.workspaceFormPassphrase', 'Passphrase (optional)'), attrs => `<input class="cs-field" type="password" ${attrs}>`)}
                </div>
                ${field('name', text('codeStudio.workspaceFormListName', 'Name in the list (optional)'), attrs => `<input class="cs-field" ${attrs} maxlength="80">`)}
                <p class="cs-wsd-field-hint">${text('codeStudio.workspaceFormVault', 'AuraGo keeps the password or key in its vault. The browser forgets it.')}</p>
            </div>
            <div class="cs-wsd-form-trouble" role="alert" data-wsd-form-trouble hidden><strong></strong><p></p></div>
            <button type="submit" class="cs-btn is-primary" data-wsd-form-submit>${text('codeStudio.workspaceFormConnect', 'Add and connect')}</button>
        </form>`;
        renderDialogHosts(dialog);
        renderDialogFooter(dialog);
        slot.querySelector('[name="host"]').focus();
    }

    function dialogCloseForm(dialog) {
        dialogDropForm(dialog);
        renderDialogHosts(dialog);
        renderDialogFooter(dialog);
        dialog.part('[data-wsd-new-host]').focus();
    }

    function dialogDropForm(dialog) {
        dialog.formOpen = false;
        dialog.part('[data-wsd-form-slot]').replaceChildren();
    }

    // The part that the chosen way to sign in does not need is emptied, not only hidden.
    function dialogFormAuth(dialog) {
        const form = dialog.part('[data-wsd-form]');
        const auth = form.elements.auth.value;
        form.querySelectorAll('[data-wsd-auth-part]').forEach(part => {
            part.hidden = part.dataset.wsdAuthPart !== auth;
            if (part.hidden) part.querySelectorAll('input, textarea').forEach(input => {
                input.value = '';
                dialogFieldError(form, input.name, '');
            });
        });
        form.elements[auth].focus();
    }

    // "pi@192.168.1.20:2222" fills three fields.
    function dialogFormAddress(dialog) {
        const { host, username, port } = dialog.part('[data-wsd-form]').elements;
        const address = WS_MODEL.splitAddress(host.value);
        host.value = address.host;
        if (address.port) port.value = address.port;
        if (address.user && !username.value.trim()) username.value = address.user;
    }

    function dialogFormInput(dialog, input) {
        if (input.name) dialogFieldError(dialog.part('[data-wsd-form]'), input.name, '');
        dialog.part('[data-wsd-form-trouble]').hidden = true;
    }

    function dialogFieldError(form, name, text) {
        const field = form.querySelector(`[data-wsd-field="${name}"]`);
        if (!field) return;
        const message = field.querySelector('.cs-wsd-field-error');
        const input = field.querySelector('.cs-field');
        message.hidden = !text;
        setText(message, text);
        setAttribute(input, 'aria-invalid', text ? 'true' : null);
        setAttribute(input, 'aria-describedby', text ? message.id : null);
    }

    function workspaceFormErrorText(code) {
        if (code === 'host') return tr('codeStudio.workspaceFormBadHost', 'Enter only the host name or IP address, without a user and without ssh:// in front.');
        if (code === 'port') return tr('codeStudio.workspaceFormBadPort', 'Port 1–65535');
        if (code === 'key') return tr('codeStudio.workspaceFormBadKey', 'Paste a private key that starts with -----BEGIN.');
        if (code === 'large') return tr('codeStudio.workspaceFormBigKey', 'This file is too large for a key.');
        if (code === 'name') return tr('codeStudio.workspaceFormNameTaken', 'This name is taken. Choose another one.');
        return tr('codeStudio.workspaceFormRequired', 'Required');
    }

    async function dialogLoadKeyFile(dialog, input) {
        const file = input.files && input.files[0];
        const form = dialog.part('[data-wsd-form]');
        input.value = '';
        if (!file) return;
        if (file.size > WS_KEY_FILE_LIMIT) {
            dialogFieldError(form, 'key', workspaceFormErrorText('large'));
            return;
        }
        const text = await file.text();
        if (!form.isConnected || form.elements.auth.value !== 'key') return;
        form.elements.key.value = text;
        runWithInstance(dialog.instance, () => dialogFieldError(form, 'key', ''));
        form.elements.passphrase.focus();
    }

    function readDialogForm(form) {
        const { host, port, username, auth, password, key, passphrase, name } = form.elements;
        return {
            host: host.value, port: port.value, username: username.value, auth: auth.value, name: name.value.trim() || host.value.trim(),
            secret: auth.value === 'key' ? key.value : password.value, passphrase: passphrase.value
        };
    }

    async function dialogSubmitForm(dialog, form) {
        const submit = form.querySelector('[data-wsd-form-submit]');
        if (submit.disabled) return;
        dialogFormAddress(dialog);
        const secretField = form.elements.auth.value;
        const check = WS_MODEL.validateHostForm(readDialogForm(form));
        ['host', 'port', 'username', 'name'].forEach(name => dialogFieldError(form, name, check.errors[name] ? workspaceFormErrorText(check.errors[name]) : ''));
        dialogFieldError(form, secretField, check.errors.secret ? workspaceFormErrorText(check.errors.secret) : '');
        if (!check.valid) {
            form.querySelector('[aria-invalid="true"]').focus();
            return;
        }
        submit.disabled = true;
        submit.setAttribute('aria-busy', 'true');
        keepDialogFocus(dialog);
        try {
            const device = WS_MODEL.normalizeDevice(await apiClient.createRemoteDevice(check.value));
            if (!device.id) throw new Error('no device id');
            if (!dialog.isOpen()) return;
            dialog.devices = [device].concat(dialog.devices.filter(item => item.id !== device.id));
            dialog.query = '';
            dialog.part('[data-wsd-search]').value = '';
            const shown = form.isConnected;
            if (shown) dialogDropForm(dialog);
            runWithInstance(dialog.instance, () => (shown ? dialogSelectDevice(dialog, device.id, { focus: 'list' }) : renderDialogHosts(dialog)));
        } catch (err) {
            logWorkspaceError('new computer', err);
            if (!dialog.isOpen() || !form.isConnected) return;
            submit.disabled = false;
            submit.removeAttribute('aria-busy');
            runWithInstance(dialog.instance, () => dialogFormFailed(dialog, form, err));
        }
    }

    function dialogFormFailed(dialog, form, err) {
        const kind = err.code === 'vault_unavailable' && err.status === 503 ? 'vault' : workspaceErrorKind(err);
        const trouble = kind === 'unreachable' ? { title: tr('codeStudio.auraOffline', 'No connection to AuraGo.'), text: '' } : workspaceTrouble(kind);
        const field = { passphrase_required: 'passphrase', invalid_private_key: 'key' }[kind] || (err.status === 409 ? 'name' : '');
        if (field) {
            dialogFieldError(form, field, field === 'name' ? workspaceFormErrorText('name') : trouble.text);
            form.elements[field].focus();
            return;
        }
        const box = form.querySelector('[data-wsd-form-trouble]');
        box.hidden = false;
        setText(box.querySelector('strong'), trouble.title);
        setText(box.querySelector('p'), trouble.text);
    }
