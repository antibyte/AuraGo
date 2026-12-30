// Protected auth settings use their own save action and preserve the ordinary config draft.
function renderWebAuthnSection(settings, status) {
    if (!status.enabled || !status.password_set || !status.authenticated) {
        return `<section id="auth-webauthn" aria-labelledby="auth-webauthn-title" aria-disabled="true"><h2 class="auth-section-title auth-section-title-spaced" id="auth-webauthn-title">${t('webauthn.title')}</h2><p class="field-help" role="status">${t('webauthn.owner_required')}</p></section>`;
    }
    const field = (id, key, input, help = '') => `<div class="field-group"><label class="field-label" for="${id}">${t(key)}</label>${input}${help}</div>`;
    return `<section id="auth-webauthn" aria-labelledby="auth-webauthn-title">
        <h2 class="auth-section-title auth-section-title-spaced" id="auth-webauthn-title">${t('webauthn.title')}</h2>
        <p class="field-help">${t('webauthn.intro')}</p>
        <p class="field-help" id="auth-webauthn-capability"></p>
        <div class="field-group"><div class="field-label" id="wa-enabled-label">${t('common.enabled')}</div><div class="toggle-wrap"><div class="toggle${settings.enabled ? ' on' : ''}" id="wa-enabled" data-search-path="auth.webauthn.enabled" role="switch" aria-labelledby="wa-enabled-label" aria-describedby="wa-enabled-help"></div></div><div class="field-help" id="wa-enabled-help">${t('config.auth.webauthn_enabled_help')}</div></div>
        ${field('wa-mode', 'webauthn.mode', `<select class="field-input" id="wa-mode" data-search-path="auth.webauthn.login_mode"><option value="passkey" ${settings.login_mode !== 'second_factor' ? 'selected' : ''}>${t('webauthn.mode_passkey')}</option><option value="second_factor" ${settings.login_mode === 'second_factor' ? 'selected' : ''}>${t('webauthn.mode_second_factor')}</option></select>`, '<div class="field-help" id="wa-mode-help"></div>')}
        ${field('wa-rpid', 'webauthn.rpid', `<input class="field-input" id="wa-rpid" data-search-path="auth.webauthn.rp_id" value="${escapeAttr(settings.rp_id || '')}" placeholder="aurago.example.test" autocomplete="off" spellcheck="false">`, `<div class="field-help">${t('config.auth.webauthn_rpid_help')}</div>`)}
        ${field('wa-origins', 'webauthn.origins', `<textarea class="field-input" id="wa-origins" data-search-path="auth.webauthn.origins" rows="2" placeholder="https://aurago.example.test" spellcheck="false">${escapeHtml((settings.origins || []).join('\n'))}</textarea>`, `<div class="field-help">${t('webauthn.origin_hint')}</div>`)}
        ${field('auth-webauthn-current-pw', 'config.auth.current_password_placeholder', '<input class="field-input" id="auth-webauthn-current-pw" type="password" autocomplete="current-password">', `<div class="field-help">${t('webauthn.step_up')}</div>`)}
        ${status.totp_enabled ? field('auth-webauthn-current-totp', 'config.auth.current_totp_placeholder', '<input class="field-input" id="auth-webauthn-current-totp" inputmode="numeric" autocomplete="one-time-code" maxlength="6">', `<div class="field-help">${t('config.auth.current_totp_help')}</div>`) : ''}
        <button type="button" class="auth-primary-btn" data-wa-action="settings">${t('common.btn_save')}</button>
        <p class="field-help">${t('webauthn.verify_hint')}</p>
        ${field('wa-label', 'webauthn.label', '<input class="field-input" id="wa-label" maxlength="64" autocomplete="off">', `<div class="field-help">${t('config.auth.webauthn_key_name_help')}</div>`)}
        <button type="button" class="auth-primary-btn" data-wa-action="add">${t('webauthn.add')}</button>
        <button type="button" class="auth-totp-disable-btn is-hidden" data-wa-cancel>${t('common.btn_cancel')}</button>
        <p id="wa-status" class="auth-inline-msg cfg-action-result" role="status" aria-live="polite"></p>
        <div id="wa-credentials" aria-live="polite"></div>
    </section>`;
}

function initWebAuthnSection() {
    const root = document.getElementById('auth-webauthn');
    if (!root || root.getAttribute('aria-disabled') === 'true' || !globalThis.AuraWebAuthn) return;
    const api = AuraWebAuthn;
    const infoController = new AbortController();
    let actionController = null;
    let registryRP = '';
    let listRevision = 0;
    let pending = false;
    let activeAction = '';
    let savedSettings = configData.auth?.webauthn || {};
    let settingsEdited = false;
    const el = id => root.querySelector('#' + id);
    const status = el('wa-status');
    const capability = root.querySelector('#auth-webauthn-capability');
    capability.textContent = t(api.available() ? 'webauthn.passkey_hint' : 'webauthn.unsupported');
    // The enable switch is a .toggle (E4); it saves with the section's own button, not with the config draft.
    const syncSwitch = toggle => {
        const locked = toggle.classList.contains('cfg-toggle-disabled');
        toggle.setAttribute('aria-checked', toggle.classList.contains('on') ? 'true' : 'false');
        toggle.setAttribute('tabindex', locked ? '-1' : '0');
        if (locked) toggle.setAttribute('aria-disabled', 'true'); else toggle.removeAttribute('aria-disabled');
    };
    const setEnabled = on => { const toggle = el('wa-enabled'); toggle.classList.toggle('on', on); syncSwitch(toggle); };
    syncSwitch(el('wa-enabled'));
    el('wa-enabled').addEventListener('click', () => {
        const toggle = el('wa-enabled');
        if (toggle.getAttribute('aria-disabled') === 'true') return;
        setEnabled(!toggle.classList.contains('on'));
        settingsEdited = true;
    });
    const modeHelp = () => { el('wa-mode-help').textContent = t(el('wa-mode').value === 'second_factor' ? 'webauthn.second_factor_hint' : 'webauthn.passkey_hint'); };
    el('wa-mode').addEventListener('change', modeHelp); modeHelp();
    const readSettings = () => ({ enabled: el('wa-enabled').classList.contains('on'), login_mode: el('wa-mode').value, rp_id: el('wa-rpid').value.trim(), origins: el('wa-origins').value.split('\n').map(s => s.trim()).filter(Boolean) });
    root.addEventListener('input', event => { if (event.target.matches('[data-search-path]')) settingsEdited = true; });
    root.addEventListener('change', event => { if (event.target.matches('[data-search-path]')) settingsEdited = true; });
    function setBusy(value) {
        pending = value;
        root.querySelectorAll('button, input, select, textarea').forEach(control => { control.disabled = value; });
        const enabledToggle = el('wa-enabled');
        enabledToggle.classList.toggle('cfg-toggle-disabled', value);
        syncSwitch(enabledToggle);
        const cancel = root.querySelector('[data-wa-cancel]');
        cancel.disabled = false; cancel.classList.toggle('is-hidden', !value || activeAction !== 'add');
        if (!value) root.querySelector('[data-wa-action="add"]').disabled = !api.available();
        root.setAttribute('aria-busy', String(value));
    }
    const observer = new MutationObserver(() => {
        if (!root.isConnected) { infoController.abort(); actionController?.abort(); observer.disconnect(); }
    });
    observer.observe(document.getElementById('content'), { childList: true, subtree: true });
    async function loadCredentials(signal) {
	    const revision = ++listRevision;
        const data = await api.send('/api/auth/webauthn/credentials', null, 'GET', signal);
        if (!root.isConnected || revision !== listRevision) return;
        registryRP = data.registry_rp_id || '';
        savedSettings = data.settings;
        if (!settingsEdited) {
            const baseline = window.AuraConfigState?.get('auth.webauthn') || {};
            configData.auth = configData.auth || {};
            configData.auth.webauthn = savedSettings;
            if (window.AuraConfigState) window.AuraConfigState.commitSectionSent('auth.webauthn', savedSettings, baseline);
            setEnabled(!!savedSettings.enabled);
            el('wa-mode').value = savedSettings.login_mode || 'passkey';
            el('wa-rpid').value = savedSettings.rp_id || '';
            el('wa-origins').value = (savedSettings.origins || []).join('\n');
            modeHelp();
        }
        const list = el('wa-credentials');
        list.replaceChildren();
        if (!data.credentials.length) { const empty = document.createElement('p'); empty.className = 'field-help'; empty.textContent = t('webauthn.no_keys'); list.appendChild(empty); }
        for (const credential of data.credentials) {
            const row = document.createElement('div'); row.className = 'field-group'; row.dataset.credential = credential.id;
            const label = document.createElement('input'); label.className = 'field-input'; label.value = credential.label; label.maxLength = 64; label.setAttribute('aria-label', t('webauthn.label')); row.appendChild(label);
            if (credential.last_used_at && !credential.last_used_at.startsWith('0001-')) { const date = document.createElement('small'); date.className = 'field-help'; date.textContent = t('webauthn.last_used') + ': ' + new Date(credential.last_used_at).toLocaleString(document.documentElement.lang); row.appendChild(date); }
            for (const [action, key] of [['rename', 'common.btn_save'], ['remove', 'common.btn_delete']]) {
                const button = document.createElement('button'); button.type = 'button'; button.className = action === 'remove' ? 'auth-totp-disable-btn' : 'auth-primary-btn'; button.dataset.waAction = action; button.textContent = t(key); row.appendChild(button);
            }
            list.appendChild(row);
        }
        setBusy(pending);
    }
    root.addEventListener('click', async event => {
        if (event.target.closest('[data-wa-cancel]')) { actionController?.abort(); return; }
        const button = event.target.closest('[data-wa-action]');
        if (!button || pending) return;
        const action = button.dataset.waAction;
        const sentSettings = window.AuraConfigState?.get('auth.webauthn') || {};
        const stepUp = authReadStepUp('auth-webauthn');
        if (authStepUpMissing(stepUp)) { authSetStatus(status, 'error', t('webauthn.step_up')); return; }
        let settings, reset = false;
        if (action === 'settings') {
            settings = readSettings();
            if (registryRP && registryRP !== settings.rp_id) {
                if (settings.enabled || configData.auth?.webauthn?.enabled) { authSetStatus(status, 'error', t('webauthn.reset_required')); return; }
                if (!await showConfirm(t('webauthn.title'), t('webauthn.reset_confirm'))) return;
                reset = true;
            }
        }
        if (action === 'remove' && !await showConfirm(t('webauthn.title'), t('webauthn.remove_confirm'))) return;
        if (!root.isConnected) return;
        if (action === 'add' && !el('wa-label').value.trim()) { authSetStatus(status, 'error', t('webauthn.label')); el('wa-label').focus(); return; }
        if (action === 'add' && JSON.stringify(readSettings()) !== JSON.stringify({ enabled: !!savedSettings.enabled, login_mode: savedSettings.login_mode || 'passkey', rp_id: savedSettings.rp_id || '', origins: savedSettings.origins || [] })) { authSetStatus(status, 'error', t('webauthn.verify_hint')); return; }
        activeAction = action;
        actionController = new AbortController(); setBusy(true);
        authSetStatus(status, '', t('common.loading'));
        try {
            if (action === 'settings') {
                await api.send('/api/auth/webauthn/settings', { settings, reset_credentials: reset, ...stepUp }, 'PUT', actionController.signal);
                if (root.isConnected) {
                    settingsEdited = false;
                    configData.auth = configData.auth || {};
                    configData.auth.webauthn = settings;
                    if (window.AuraConfigState) window.AuraConfigState.commitSectionSent('auth.webauthn', settings, sentSettings);
                }
            } else if (action === 'add') {
                const label = el('wa-label').value.trim();
                await api.register(label, stepUp, actionController.signal);
            } else {
                const row = button.closest('[data-credential]');
                await api.send('/api/auth/webauthn/credentials/' + encodeURIComponent(row.dataset.credential), { ...stepUp, label: row.querySelector('input').value.trim() }, action === 'remove' ? 'DELETE' : 'PATCH', actionController.signal);
            }
            if (!root.isConnected) return;
            authSetStatus(status, 'success', t('webauthn.saved'));
            el('auth-webauthn-current-pw').value = '';
            const code = el('auth-webauthn-current-totp'); if (code) code.value = '';
            await loadCredentials(actionController.signal);
        } catch (error) {
            if (root.isConnected) authSetStatus(status, 'error', t(api.errorKey(error)));
            if (error.code === 'webauthn_uncertain' && root.isConnected) await loadCredentials(infoController.signal).catch(() => {});
        } finally {
            actionController = null;
            activeAction = '';
            if (root.isConnected) { setBusy(false); if (button.isConnected) button.focus(); }
        }
    });
    setBusy(false);
    loadCredentials(infoController.signal).catch(error => { if (root.isConnected) authSetStatus(status, 'error', t(api.errorKey(error))); });
}
