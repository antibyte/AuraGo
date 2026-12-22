(function () {
    'use strict';

    function create(inst, deps) {
        const { esc, t, accountSettingsRecord, showError, setStatus, reloadState, reasonText } = deps;
        function paintAccountsSettings(inst, content) {
            const sources = inst.state.sources || [];
            const accounts = inst.state.accounts || [];
            content.innerHTML = `<div class="vd-mailer-settings-toolbar"><label class="vd-mailer-inline-check"><input type="checkbox" data-enable-app ${inst.state.enabled ? 'checked' : ''} ${inst.state.readonly ? 'disabled' : ''}><span>${esc(t(inst.ctx, 'background_sync'))}</span></label><div class="vd-mailer-create-account-actions"><button type="button" class="vd-mailer-button" data-add-account="email" ${inst.state.readonly ? 'disabled' : ''}>${esc(t(inst.ctx, 'add_email_account'))}</button><button type="button" class="vd-mailer-button" data-add-account="google" ${inst.state.readonly ? 'disabled' : ''}>${esc(t(inst.ctx, 'add_google_account'))}</button><button type="button" class="vd-mailer-button" data-add-account="microsoft" ${inst.state.readonly ? 'disabled' : ''}>${esc(t(inst.ctx, 'add_microsoft_account'))}</button></div></div>
                <section class="vd-mailer-source-list"><h3>${esc(t(inst.ctx, 'connect_existing'))}</h3>${sources.map(source => {
                    const caps = new Set(source.capabilities || []);
                    const blocked = !!source.disabled || !caps.has('read');
                    const reasonCode = source.reason || (source.disabled ? 'account_disabled' : !caps.has('read') ? 'mail_read_required' : '');
                    return `<article class="vd-mailer-source ${source.linked ? 'is-linked' : ''}"><div><b>${esc(source.name || source.address)}</b><small>${esc(source.address || source.source || '')} · ${esc(t(inst.ctx, 'source_' + String(source.source || '').toLowerCase()))}${source.protocol ? ` · ${esc(t(inst.ctx, 'receive_protocol'))}: ${esc(source.protocol)}` : ''}</small>${reasonCode ? `<p>${esc(reasonText(inst, reasonCode))}</p>` : ''}<div class="vd-mailer-source-rights"><span>${esc(t(inst.ctx, 'test_receive'))}: ${esc(t(inst.ctx, caps.has('read') ? 'yes' : 'no'))}</span><span>${esc(t(inst.ctx, 'test_send'))}: ${esc(t(inst.ctx, caps.has('send') ? 'yes' : 'no'))}</span><span>${esc(t(inst.ctx, 'agent_access'))}: ${esc(t(inst.ctx, source.agent_access ? 'yes' : 'no'))}</span>${source.read_only ? `<span>${esc(t(inst.ctx, 'account_readonly'))}</span>` : ''}</div></div><div class="vd-mailer-source-actions">${source.reauthorize_supported ? `<button type="button" class="vd-mailer-button" data-reauthorize="${esc(source.id)}" ${inst.state.readonly ? 'disabled' : ''}>${esc(t(inst.ctx, 'reauthorize'))}</button>` : ''}${source.linked ? `<span class="vd-mailer-connected">${esc(t(inst.ctx, 'connected'))}</span>` : `<button type="button" class="vd-mailer-button" data-connect-source="${esc(source.id)}" ${inst.state.readonly || blocked ? 'disabled' : ''}>${esc(t(inst.ctx, 'connect'))}</button>`}</div></article>`;
                }).join('') || `<p class="vd-mailer-empty-copy">${esc(t(inst.ctx, 'no_sources'))}</p>`}</section>
                <section class="vd-mailer-connected-list"><h3>${esc(t(inst.ctx, 'connected_accounts'))}</h3>${accounts.map(account => {
                    const reasonCode = account.sync_error || account.reason || (account.disabled ? 'account_disabled' : '');
                    return `<article class="vd-mailer-account-setting"><div><b>${esc(account.name || account.address)}</b><small>${esc(account.address)} · ${esc(account.source)}</small>${reasonCode ? `<p>${esc(reasonText(inst, reasonCode))}</p>` : ''}</div><div class="vd-mailer-account-setting-controls"><button type="button" data-test-account="${esc(account.id)}" data-direction="receive" aria-busy="${deps.probing()}" ${deps.probing() || inst.state.readonly || !account.capabilities?.includes('read') ? 'disabled' : ''}>${esc(t(inst.ctx, 'test_receive'))}</button><button type="button" data-test-account="${esc(account.id)}" data-direction="send" aria-busy="${deps.probing()}" ${deps.probing() || inst.state.readonly || !account.capabilities?.includes('send') ? 'disabled' : ''}>${esc(t(inst.ctx, 'test_send'))}</button>${account.reauthorize_supported ? `<button type="button" data-reauthorize="${esc(account.id)}" ${inst.state.readonly ? 'disabled' : ''}>${esc(t(inst.ctx, 'reauthorize'))}</button>` : ''}<label class="vd-mailer-inline-check"><input type="checkbox" data-account-pref="disabled" data-account-id="${esc(account.id)}" ${account.disabled ? 'checked' : ''} ${inst.state.readonly ? 'disabled' : ''}><span>${esc(t(inst.ctx, 'account_disabled'))}</span></label><label class="vd-mailer-inline-check"><input type="checkbox" data-account-pref="read_only" data-account-id="${esc(account.id)}" ${account.read_only ? 'checked' : ''} ${inst.state.readonly ? 'disabled' : ''}><span>${esc(t(inst.ctx, 'account_readonly'))}</span></label>${canConfigureAgentAccess(account) ? `<label class="vd-mailer-inline-check"><input type="checkbox" data-account-pref="agent_access" data-account-id="${esc(account.id)}" ${account.agent_access ? 'checked' : ''} ${inst.state.readonly ? 'disabled' : ''}><span>${esc(t(inst.ctx, 'agent_access'))}</span></label>` : ''}${folderMappingControls(inst, account)}<button type="button" data-disconnect-account="${esc(account.id)}" ${inst.state.readonly ? 'disabled' : ''}>${esc(t(inst.ctx, 'disconnect'))}</button></div></article>`;
                }).join('') || `<p class="vd-mailer-empty-copy">${esc(t(inst.ctx, 'no_accounts'))}</p>`}</section>
                <section class="vd-mailer-oauth-guidance"><h3>${esc(t(inst.ctx, 'oauth_title'))}</h3><p>${esc(t(inst.ctx, 'oauth_byok'))}</p><p>${esc(t(inst.ctx, 'oauth_private'))}</p></section>`;
            content.querySelectorAll('[data-account-pref]').forEach(input => input.addEventListener('change', () => updateAccountPref(inst, input.dataset.accountId, input.dataset.accountPref, input.type === 'checkbox' ? input.checked : input.value)));
            content.querySelectorAll('[data-account-folder-map]').forEach(input => input.addEventListener('change', () => updateAccountPref(inst, input.dataset.accountId, 'folder_map.' + input.dataset.accountFolderMap, input.value)));
            content.onclick = event => {
                const button = event.target.closest('[data-reauthorize]');
                if (button) reauthorizeAccount(inst, button.dataset.reauthorize, button);
            };
        }

        async function reauthorizeAccount(inst, accountId, button) {
            if (inst.state.readonly) return;
            const supported = [...(inst.state.accounts || []), ...(inst.state.sources || [])].some(account => account.id === accountId && account.reauthorize_supported);
            if (!supported) return;
            if (button) button.disabled = true;
            const popup = window.open('about:blank', 'mailer-oauth-' + Date.now(), 'popup,width=640,height=760');
            let handler = null;
            if (popup) {
                handler = event => {
                    if (event.origin !== window.location.origin || event.source !== popup || event.data?.type !== 'aurago-mailer-oauth') return;
                    window.removeEventListener('message', handler);
                    handler = null;
                    if (event.data.status === 'ok') {
                        setStatus(inst, t(inst.ctx, 'account_connected'));
                        reloadState(inst).catch(showError.bind(null, inst));
                    } else setStatus(inst, t(inst.ctx, 'oauth_failed'), true);
                };
                window.addEventListener('message', handler);
            }
            try {
                const auth = await inst.api.startOAuth({ account_id: accountId });
                const authURL = String(auth?.auth_url || '');
                if (!authURL) throw new Error('oauth_start_failed');
                if (popup && !popup.closed) popup.location.href = authURL;
                else {
                    const note = contentMessage(inst, t(inst.ctx, 'oauth_popup_blocked'));
                    const link = document.createElement('a'); link.href = authURL; link.target = '_blank'; link.rel = 'noopener noreferrer'; link.textContent = t(inst.ctx, 'open_authorize_window'); note.append(' ', link);
                }
                setStatus(inst, t(inst.ctx, 'oauth_authorizing'));
            } catch (error) {
                if (handler) window.removeEventListener('message', handler);
                if (popup && !popup.closed) popup.close();
                showError(inst, error);
            } finally { if (button) button.disabled = false; }
        }

        function folderMappingControls(inst, account) {
            const map = accountSettingsRecord(inst.state, account.id).folder_map;
            const folders = inst.state.folders.filter(folder => folder.account_id === account.id);
            const kinds = ['sent', 'drafts', 'archive', 'junk', 'trash'];
            return `<details class="vd-mailer-folder-mapping"><summary>${esc(t(inst.ctx, 'folder_mappings'))}</summary><div>${kinds.map(kind => `<label><span>${esc(t(inst.ctx, 'folder_map_' + kind))}</span><select data-account-folder-map="${kind}" data-account-id="${esc(account.id)}" ${inst.state.readonly || account.read_only ? 'disabled' : ''}><option value="">${esc(t(inst.ctx, 'automatic'))}</option>${folders.map(folder => `<option value="${esc(folder.id)}" ${map[kind] === folder.id ? 'selected' : ''}>${esc(folder.name)}</option>`).join('')}</select></label>`).join('')}</div></details>`;
        }

        async function connectSource(inst, sourceId) {
            if (inst.state.readonly) return;
            try { const result = await inst.api.connect(sourceId); await reloadState(inst); setStatus(inst, result?.connected === false ? t(inst.ctx, 'account_created_connect_required') : t(inst.ctx, 'account_connected')); }
            catch (error) { showError(inst, error); }
        }

        async function createFolder(inst, accountId) {
            const account = inst.state.accounts.find(item => item.id === accountId);
            if (inst.state.readonly || !account || account.read_only || !account.capabilities?.includes('folders_create') || !inst.ctx.promptDialog) return;
            const name = String(await inst.ctx.promptDialog(t(inst.ctx, 'new_folder'), '') || '').trim();
            if (!name) return;
            try { await inst.api.createFolder(accountId, name); inst.accountId = accountId; await reloadState(inst); setStatus(inst, t(inst.ctx, 'folder_created')); }
            catch (error) { showError(inst, error); }
        }

        async function disconnectAccount(inst, accountId) {
            if (inst.state.readonly || !await inst.ctx.confirmDialog(t(inst.ctx, 'disconnect'), t(inst.ctx, 'disconnect_confirm'))) return;
            try { await inst.api.disconnect(accountId); await reloadState(inst); }
            catch (error) { showError(inst, error); }
        }

        async function updateAccountPref(inst, accountId, key, value) {
            if (inst.state.readonly) return;
            const current = accountSettingsRecord(inst.state, accountId);
            const next = Object.assign({}, current);
            if (key.startsWith('folder_map.')) {
                next.folder_map = Object.assign({}, current.folder_map || {});
                const kind = key.slice('folder_map.'.length);
                if (value) next.folder_map[kind] = value; else delete next.folder_map[kind];
            } else next[key] = value;
            try { await inst.api.accountSettings(accountId, next); await reloadState(inst); }
            catch (error) { showError(inst, error); }
        }

        async function toggleEnabled(inst, enabled) {
            if (inst.state.readonly) return;
            try { await inst.api.settings(enabled); inst.state.enabled = enabled; setStatus(inst, t(inst.ctx, enabled ? 'sync_enabled' : 'sync_disabled')); }
            catch (error) { showError(inst, error); }
        }

        function paintAccountForm(inst, type) {
            const content = inst.host.querySelector('[data-settings-content]');
            const googleSources = (inst.state.sources || []).filter(source => /gog|google/i.test(source.source || ''));
            content.innerHTML = `<form class="vd-mailer-account-form" data-account-form><h3>${esc(t(inst.ctx, 'new_account_' + type))}</h3><label><span>${esc(t(inst.ctx, 'account_name'))}</span><input name="name" required maxlength="120"></label><label><span>${esc(t(inst.ctx, 'email_address'))}</span><input name="address" type="email" required autocomplete="email"></label>
                ${type === 'google' ? `<label><span>${esc(t(inst.ctx, 'receive_protocol'))}</span><select name="receive_protocol" data-google-protocol><option value="gmail_api">Gmail API</option><option value="imap">IMAP</option><option value="pop3">POP3</option></select></label><label><span>${esc(t(inst.ctx, 'google_workspace_source'))}</span><select name="google_mode" data-google-mode required><option value="">${esc(t(inst.ctx, 'choose_google_source'))}</option>${googleSources.map(source => `<option value="${esc(source.id)}">${esc(source.name || source.address)}</option>`).join('')}<option value="__new__">${esc(t(inst.ctx, 'google_use_oauth'))}</option></select><small>${esc(t(inst.ctx, 'google_workspace_hint'))}</small><small data-google-protocol-hint hidden>${esc(t(inst.ctx, 'google_mail_protocol_hint'))}</small></label><div class="vd-mailer-form-grid" data-google-oauth hidden><label><span>${esc(t(inst.ctx, 'oauth_client_id'))}</span><input name="oauth_client_id" autocomplete="off"></label><label><span>${esc(t(inst.ctx, 'oauth_client_secret'))}</span><input name="oauth_client_secret" type="password" autocomplete="new-password"></label></div>` : ''}
                ${type === 'microsoft' ? `<label><span>${esc(t(inst.ctx, 'receive_protocol'))}</span><select name="receive_protocol"><option value="imap">IMAP</option><option value="pop3">POP3</option></select></label><div class="vd-mailer-form-grid"><label><span>${esc(t(inst.ctx, 'oauth_client_id'))}</span><input name="oauth_client_id" required autocomplete="off"></label><label><span>${esc(t(inst.ctx, 'oauth_client_secret'))}</span><input name="oauth_client_secret" type="password" required autocomplete="new-password"></label></div><p>${esc(t(inst.ctx, 'microsoft_oauth_hint'))}</p>` : ''}
                ${type === 'email' ? `<div class="vd-mailer-form-grid"><label><span>${esc(t(inst.ctx, 'receive_protocol'))}</span><select name="receive_protocol"><option value="imap">IMAP</option><option value="pop3">POP3</option></select></label><label><span>${esc(t(inst.ctx, 'receive_security'))}</span><select name="receive_tls"><option value="tls">${esc(t(inst.ctx, 'implicit_tls'))}</option><option value="starttls">STARTTLS</option></select></label>
                    <label><span>${esc(t(inst.ctx, 'receive_host'))}</span><input name="imap_host" autocomplete="url"></label><label><span>${esc(t(inst.ctx, 'receive_port'))}</span><input name="imap_port" type="number" min="1" max="65535" value="993"></label>
                    <label><span>${esc(t(inst.ctx, 'send_host'))}</span><input name="smtp_host" required autocomplete="url"></label><label><span>${esc(t(inst.ctx, 'send_port'))}</span><input name="smtp_port" type="number" min="1" max="65535" value="587"></label><label><span>${esc(t(inst.ctx, 'send_security'))}</span><select name="smtp_tls"><option value="starttls">STARTTLS</option><option value="tls">${esc(t(inst.ctx, 'implicit_tls'))}</option></select></label>
                    <label><span>${esc(t(inst.ctx, 'username'))}</span><input name="username" required autocomplete="username"></label><label><span>${esc(t(inst.ctx, 'password'))}</span><input name="password" type="password" autocomplete="new-password"></label>
                    <label><span>${esc(t(inst.ctx, 'smtp_username'))}</span><input name="smtp_username" autocomplete="username"></label><label><span>${esc(t(inst.ctx, 'smtp_password'))}</span><input name="smtp_password" type="password" autocomplete="new-password"></label><label><span>${esc(t(inst.ctx, 'smtp_auth_method'))}</span><select name="smtp_auth_method"><option value="plain">${esc(t(inst.ctx, 'password'))}</option></select></label></div>` : ''}
                <p class="vd-mailer-secret-note">${esc(t(inst.ctx, 'credential_vault_note'))}</p><div class="vd-mailer-form-actions"><button type="button" class="vd-mailer-button" data-cancel-account-form>${esc(t(inst.ctx, 'cancel'))}</button><button type="button" class="vd-mailer-button vd-mailer-primary" data-save-account data-type="${esc(type)}">${esc(t(inst.ctx, 'save_account'))}</button></div></form>`;
            const mode = content.querySelector('[data-google-mode]');
            if (mode) mode.addEventListener('change', () => {
                const useOAuth = mode.value === '__new__';
                content.querySelector('[data-google-oauth]').hidden = !useOAuth;
                content.querySelector('[data-google-oauth] input[name=oauth_client_id]').required = useOAuth;
                content.querySelector('[data-google-oauth] input[name=oauth_client_secret]').required = useOAuth;
            });
            const googleProtocol = content.querySelector('[data-google-protocol]');
            if (googleProtocol) googleProtocol.addEventListener('change', () => {
                content.querySelector('[data-google-protocol-hint]').hidden = googleProtocol.value === 'gmail_api';
            });
            content.querySelector('[name=name]').focus();
        }

        async function saveAccountForm(inst) {
            const form = inst.host.querySelector('[data-account-form]');
            const type = inst.host.querySelector('[data-save-account]').dataset.type;
            if (!form.reportValidity()) return;
            const data = new FormData(form);
            const addressSlug = slug(String(data.get('address') || ''));
            const payload = { type, id: addressSlug, name: data.get('name'), address: data.get('address') };
            let oauthRequired = type === 'microsoft';
            let authURL = '';
            if (type === 'email') {
                payload.receive_protocol = data.get('receive_protocol'); payload.receive_tls = data.get('receive_tls');
                const host = String(data.get('imap_host') || '');
                if (payload.receive_protocol === 'imap') { payload.imap_host = host; payload.imap_port = Number(data.get('imap_port')); }
                else { payload.pop3_host = host; payload.pop3_port = Number(data.get('imap_port')); }
                payload.smtp_host = data.get('smtp_host'); payload.smtp_port = Number(data.get('smtp_port'));
                payload.smtp_tls = data.get('smtp_tls');
                payload.username = data.get('username'); payload.password = data.get('password');
                payload.smtp_username = data.get('smtp_username'); payload.smtp_password = data.get('smtp_password'); payload.smtp_auth_method = data.get('smtp_auth_method');
            } else if (type === 'google') {
                const protocol = data.get('receive_protocol') || 'gmail_api';
                const mode = data.get('google_mode') || 'existing';
                if (protocol !== 'gmail_api') {
                    payload.receive_protocol = protocol;
                    payload.id = `${addressSlug.slice(0, 43)}-${protocol}`;
                }
                if (mode === '__new__') { oauthRequired = true; payload.oauth_client_id = data.get('oauth_client_id'); payload.oauth_client_secret = data.get('oauth_client_secret'); }
                else payload.gog_account_id = mode;
            } else if (type === 'microsoft') { payload.receive_protocol = data.get('receive_protocol') || 'imap'; payload.oauth_client_id = data.get('oauth_client_id'); payload.oauth_client_secret = data.get('oauth_client_secret'); }
            const popup = oauthRequired ? window.open('about:blank', 'mailer-oauth-' + Date.now(), 'popup,width=640,height=760') : null;
            let oauthHandler = null;
            if (oauthRequired && popup) {
                oauthHandler = event => {
                    if (event.origin !== window.location.origin || event.source !== popup || event.data?.type !== 'aurago-mailer-oauth') return;
                    window.removeEventListener('message', oauthHandler);
                    oauthHandler = null;
                    if (event.data.status === 'ok') {
                        setStatus(inst, t(inst.ctx, 'account_connected'));
                        reloadState(inst).catch(showError.bind(null, inst));
                    } else setStatus(inst, t(inst.ctx, 'oauth_failed'), true);
                };
                window.addEventListener('message', oauthHandler);
            }
            try {
                const created = await inst.api.createAccount(payload);
                form.querySelectorAll('input[type=password]').forEach(input => input.value = '');
                if (oauthRequired) {
                    const auth = await inst.api.startOAuth({ account_id: created.account_id });
                    authURL = auth.auth_url;
                    if (popup && !popup.closed) popup.location.href = auth.auth_url;
                }
                await reloadState(inst);
                if (authURL && (!popup || popup.closed)) {
                    const note = contentMessage(inst, t(inst.ctx, 'oauth_popup_blocked'));
                    const link = document.createElement('a'); link.href = authURL; link.target = '_blank'; link.rel = 'noopener noreferrer'; link.textContent = t(inst.ctx, 'open_authorize_window'); note.append(' ', link);
                }
                if (oauthRequired) setStatus(inst, t(inst.ctx, popup && !popup.closed ? 'oauth_authorizing' : 'account_created_connect_required'));
                else setStatus(inst, created.connected === false ? t(inst.ctx, 'account_created_connect_required') : t(inst.ctx, 'account_created'));
                if (!oauthRequired && created.connected === false && created.connection_error) contentMessage(inst, t(inst.ctx, 'account_connection_error'));
            } catch (error) { if (oauthHandler) window.removeEventListener('message', oauthHandler); if (popup && !popup.closed) popup.close(); form.querySelectorAll('input[type=password]').forEach(input => input.value = ''); showError(inst, error); }
        }

        function contentMessage(inst, message) {
            const node = document.createElement('p'); node.className = 'vd-mailer-oauth-status'; node.setAttribute('role', 'status'); node.textContent = message;
            inst.host.querySelector('[data-settings-content]').prepend(node); return node;
        }

        function slug(value) { return String(value).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 64) || 'mail-account'; }

        function canConfigureAgentAccess(account) {
            const source = String(account.source || '').toLowerCase();
            return ['email', 'gog'].includes(source);
        }

        return {
            paint: content => paintAccountsSettings(inst, content),
            connect: sourceId => connectSource(inst, sourceId),
            createFolder: accountId => createFolder(inst, accountId),
            disconnect: accountId => disconnectAccount(inst, accountId),
            paintForm: type => paintAccountForm(inst, type),
            saveForm: () => saveAccountForm(inst),
            toggleEnabled: enabled => toggleEnabled(inst, enabled)
        };
    }

    window.MailerSettingsAccounts = { create };
})();
