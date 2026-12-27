// Mailer settings, page "accounts": cards with switches that answer at once, available sources,
// and the form that adds an e-mail, Google or Microsoft account.
(function () {
    'use strict';

    const MAP_KINDS = ['sent', 'drafts', 'archive', 'junk', 'trash'];
    const TYPES = [
        { type: 'email', mark: 'mail', label: 'set_type_email', hint: 'set_type_email_hint' },
        { type: 'google', letter: 'G', label: 'set_type_google', hint: 'set_type_google_hint' },
        { type: 'microsoft', letter: 'M', label: 'set_type_microsoft', hint: 'set_type_microsoft_hint' }
    ];

    // Public server names of common providers; every field stays editable. pop '' = no POP3 there.
    const PRESETS = [
        { domains: ['gmail.com', 'googlemail.com'], imap: 'imap.gmail.com', pop: 'pop.gmail.com', smtp: 'smtp.gmail.com', port: 465, hint: 'set_hint_app' },
        { domains: ['outlook.com', 'outlook.de', 'hotmail.com', 'hotmail.de', 'live.com', 'live.de'], imap: 'outlook.office365.com', pop: 'outlook.office365.com', smtp: 'smtp-mail.outlook.com', port: 587, hint: 'set_hint_microsoft' },
        { domains: ['icloud.com', 'me.com', 'mac.com'], imap: 'imap.mail.me.com', pop: '', smtp: 'smtp.mail.me.com', port: 587, hint: 'set_hint_app', splitUser: true },
        { domains: ['yahoo.com', 'yahoo.de'], imap: 'imap.mail.yahoo.com', pop: 'pop.mail.yahoo.com', smtp: 'smtp.mail.yahoo.com', port: 465, hint: 'set_hint_app' },
        { domains: ['gmx.de', 'gmx.net', 'gmx.at', 'gmx.ch'], imap: 'imap.gmx.net', pop: 'pop.gmx.net', smtp: 'mail.gmx.net', port: 587, hint: 'set_hint_enable' },
        { domains: ['gmx.com'], imap: 'imap.gmx.com', pop: 'pop.gmx.com', smtp: 'mail.gmx.com', port: 587, hint: 'set_hint_enable' },
        { domains: ['web.de'], imap: 'imap.web.de', pop: 'pop3.web.de', smtp: 'smtp.web.de', port: 587, hint: 'set_hint_enable' },
        { domains: ['t-online.de', 'magenta.de'], imap: 'secureimap.t-online.de', pop: 'securepop.t-online.de', smtp: 'securesmtp.t-online.de', port: 465, hint: 'set_hint_tonline' },
        { domains: ['posteo.de', 'posteo.net'], imap: 'posteo.de', pop: 'posteo.de', smtp: 'posteo.de', port: 465, hint: 'set_hint_twofactor' },
        { domains: ['mailbox.org'], imap: 'imap.mailbox.org', pop: 'pop3.mailbox.org', smtp: 'smtp.mailbox.org', port: 465, hint: 'set_hint_twofactor' },
        { domains: ['freenet.de'], imap: 'mx.freenet.de', pop: 'mx.freenet.de', smtp: 'mx.freenet.de', port: 587, hint: 'set_hint_enable' },
        { domains: ['aol.com'], imap: 'imap.aol.com', pop: 'pop.aol.com', smtp: 'smtp.aol.com', port: 465, hint: 'set_hint_app' },
        { domains: ['fastmail.com'], imap: 'imap.fastmail.com', pop: 'pop.fastmail.com', smtp: 'smtp.fastmail.com', port: 465, hint: 'set_hint_app' }
    ];

    function providerPreset(address) {
        const domain = String(address || '').trim().toLowerCase().split('@')[1] || '';
        return PRESETS.find(preset => preset.domains.includes(domain)) || null;
    }

    function create(inst, kit) {
        const { esc, t, icon, showError, setStatus, reloadState, accountSettingsRecord } = kit;
        const reasonText = (_, code) => kit.reasonText(code);
        const open = new Set(), results = new Map(), queues = new Map(), failures = new Map();
        let started = false, banner = null, pending = 0, submitting = false, formType = 'email';

        const off = () => kit.readonly() ? 'disabled' : '';
        const button = (label, attrs, { mark = '', primary = false, danger = false } = {}) =>
            `<button type="button" class="vd-mailer-button${primary ? ' vd-mailer-primary' : ''}${danger ? ' is-danger' : ''}" ${attrs}>${mark ? icon(mark, 16) : ''}<span>${esc(label)}</span></button>`;

        const colour = id => window.MailerViews?.accountColour?.(id) || 'var(--mail-tone-0)';
        const avatar = account => `<span class="vd-mailer-avatar is-square" style="--c:${esc(colour(account.id))}" aria-hidden="true">${esc(([...String(account.name || account.address || '?').trim()][0] || '?').toLocaleUpperCase())}</span>`;
        const escaped = value => window.MailerViews.cssEscape(value);

        function kindLabel(account) {
            const source = String(account.source || '').toLowerCase(), protocol = String(account.protocol || '').toLowerCase();
            if (protocol === 'gmail_api' || source === 'gog' || source === 'google_workspace') return 'Google';
            if (source === 'agentmail') return 'AgentMail';
            return (protocol || source).toUpperCase();
        }

        function ago(value) {
            const at = new Date(value || 0).getTime();
            if (!(at > Date.UTC(2000, 0, 1))) return '';
            const minutes = Math.floor((Date.now() - at) / 60000);
            if (minutes < 1) return t('set_state_now');
            const relative = new Intl.RelativeTimeFormat(document.documentElement.lang || undefined, { style: 'short' });
            const when = minutes < 60 ? relative.format(-minutes, 'minute') : minutes < 1440 ? relative.format(-Math.floor(minutes / 60), 'hour') : relative.format(-Math.floor(minutes / 1440), 'day');
            const text = t('set_state_updated', { when });
            return text.charAt(0).toLocaleUpperCase() + text.slice(1);
        }

        const AUTH = /auth/i;
        function stateOf(account, record) {
            if (record.disabled) return ['off', t('set_state_off')];
            const code = String(account.sync_error || account.reason || '');
            if (code) return ['error', t(AUTH.test(code) ? 'set_state_auth' : code === 'offline' ? 'set_state_offline' : code === 'rule_error' ? 'set_state_rule' : 'set_state_problem')];
            if (account.sync_status === 'error') return ['error', t('set_state_problem')];
            const updated = ago(account.sync_checked_at);
            return updated ? ['ok', updated] : ['off', t('set_state_never')];
        }

        const canConfigureAgentAccess = account => ['email', 'gog'].includes(String(account.source || '').toLowerCase());

        function credentialSentence(account) {
            const source = String(account.source || '').toLowerCase();
            return t(source === 'gog' ? 'set_cred_gog' : source === 'google_workspace' ? 'set_cred_workspace' : source === 'agentmail' ? 'set_cred_agentmail' : 'set_cred_email');
        }

        const accountById = id => (inst.state.accounts || []).find(account => account.id === id);
        const pick = (label, options, value, attrs) => `<label class="vd-mailer-pickfield">${label ? `<em>${esc(label)}</em>` : ''}${kit.select('', options, value, attrs)}${icon('chevronDown', 14)}</label>`;

        function folderControls(account, record) {
            const folders = (inst.state.folders || []).filter(folder => folder.account_id === account.id);
            const locked = kit.readonly() || record.read_only ? 'disabled' : '';
            return MAP_KINDS.map(kind => {
                // The same search as the server: the first folder of this kind.
                const found = folders.find(folder => String(folder.kind || '').toLowerCase() === kind);
                const chosen = record.folder_map[kind] || '';
                const named = folder => window.MailerViews.folderName(inst.ctx, folder, folders);
                const automatic = t('set_automatic_folder', { folder: named(found) || t('set_folder_none') });
                const options = [['', automatic], ...folders.map(folder => [folder.id, named(folder)])];
                if (chosen && !folders.some(folder => folder.id === chosen)) options.push([chosen, t('set_unknown_folder')]);
                const shown = chosen ? options.find(([key]) => key === chosen)[1] : named(found) || automatic;
                const label = t('folder_map_' + kind);
                return `<label class="vd-mailer-pickfield is-cover"><em>${esc(label)}</em><span aria-hidden="true">${esc(shown)}</span>${kit.select('', options, chosen,
                    `data-account-folder-map="${kind}" data-account-id="${esc(account.id)}" aria-label="${esc(label)}" ${locked}`)}${icon('chevronDown', 14)}</label>`;
            }).join('');
        }

        function signatureControl(account, record) {
            const list = (inst.state.signatures || []).filter(item => !item.account_id || item.account_id === account.id);
            return pick('', [['', t('set_signature_none')], ...list.map(item => [item.id, item.name])], record.signature_id,
                `data-account-pref="signature_id" data-account-id="${esc(account.id)}" aria-label="${esc(t('set_signature'))}" ${off()}`);
        }

        function accountCard(account) {
            const record = accountSettingsRecord(inst.state, account.id);
            const id = esc(account.id), expanded = open.has(account.id);
            const [tone, words] = stateOf(account, record);
            const reasonCode = account.sync_error || account.reason || '';
            const expired = AUTH.test(String(reasonCode)) && !!account.reauthorize_supported && !record.disabled;
            const source = String(account.source || '').toLowerCase();
            const provider = source === 'gog' || source === 'google_workspace' ? 'Google' : '';
            const note = failures.get(account.id);
            const reason = !reasonCode || record.disabled ? '' : expired ? (provider ? t('set_expired', { provider }) : t('set_expired_generic')) : reasonText(inst, reasonCode);
            const flag = (key, label, checked) => `<label><span>${esc(label)}</span>${kit.toggle(`data-account-pref="${key}" data-account-id="${id}"`, checked)}</label>`;
            const result = results.get(account.id);
            const test = (direction, allowed, label) => button(label, `data-test-account="${id}" data-direction="${direction}" aria-busy="${kit.probing()}" ${kit.probing() || kit.readonly() || !allowed ? 'disabled' : ''}`, { mark: 'check' });
            const reauthorizeButton = primary => account.reauthorize_supported ? button(t(primary ? 'set_sign_in_again' : 'reauthorize'), `data-reauthorize="${id}" ${off()}`, { primary }) : '';
            const name = account.name || account.address;
            return `<article class="vd-mailer-set-box vd-mailer-account-card" data-account-card="${id}" aria-label="${esc(name)}">
                <header class="vd-mailer-account-head">${avatar(account)}
                    <div class="vd-mailer-account-who"><b>${esc(name)}</b><small>${esc(account.address)}, ${esc(kindLabel(account))}</small></div>
                    <span class="vd-mailer-account-state is-${tone}"><i aria-hidden="true"></i>${esc(words)}</span>
                    <button type="button" class="vd-mailer-icon-button vd-mailer-account-fold" data-do="more" data-account-id="${id}" aria-expanded="${expanded}" aria-label="${esc(t('set_more_for', { name }))}">${icon(expanded ? 'chevronUp' : 'chevronDown', 18)}</button></header>
                <div class="vd-mailer-account-switches">
                    ${flag('disabled', t('set_active'), !record.disabled)}
                    ${canConfigureAgentAccess(account) ? flag('agent_access', t('set_agent'), record.agent_access) : ''}
                    ${flag('read_only', t('set_readonly'), record.read_only)}
                </div>
                ${note ? `<p class="vd-mailer-account-note is-error" role="alert">${icon('warning', 16)}<span>${esc(note)}</span></p>` : ''}
                ${reason ? `<div class="vd-mailer-account-note"><p>${esc(reason)}</p>${expired ? reauthorizeButton(true) : ''}</div>` : ''}
                <div class="vd-mailer-account-more" ${expanded ? '' : 'hidden'}>
                    <span>${esc(t('set_signature'))}</span><div>${signatureControl(account, record)}</div>
                    <span>${esc(t('set_folders'))}</span><div class="vd-mailer-pairs" role="group" aria-label="${esc(t('folder_mappings'))}">${folderControls(account, record)}</div>
                    <span>${esc(t('set_connection'))}</span><div class="vd-mailer-account-tools">
                        ${test('receive', account.capabilities?.includes('read'), t('test_receive'))}${test('send', account.capabilities?.includes('send'), t('test_send'))}${expired ? '' : reauthorizeButton(false)}
                        ${button(t('set_disconnect'), `data-disconnect-account="${id}" ${off()}`, { danger: true })}
                        <p class="vd-mailer-account-result${result?.error ? ' is-error' : ''}" data-result role="status">${esc(result?.text || '')}</p></div>
                    <p class="vd-mailer-account-credentials">${esc(credentialSentence(account))}</p>
                </div>
            </article>`;
        }

        function sourceCard(source) {
            const capabilities = new Set(source.capabilities || []);
            const blocked = !!source.disabled || !capabilities.has('read');
            const reasonCode = source.reason || (source.disabled ? 'account_disabled' : !capabilities.has('read') ? 'mail_read_required' : '');
            const right = (label, yes) => `<li class="${yes ? 'is-yes' : ''}">${icon(yes ? 'check' : 'minus', 13)}<span>${esc(label)}</span><span class="vd-mailer-sr">: ${esc(t(yes ? 'yes' : 'no'))}</span></li>`;
            const name = source.name || source.address;
            return `<article class="vd-mailer-set-box vd-mailer-source-card">
                <div class="vd-mailer-account-head">${avatar(source)}
                    <div class="vd-mailer-account-who"><b>${esc(name)}</b><small>${esc(source.address || '')}${source.address ? ', ' : ''}${esc(kindLabel(source))}</small></div>
                    <span class="vd-mailer-source-actions">${source.reauthorize_supported ? button(t('reauthorize'), `data-reauthorize="${esc(source.id)}" ${off()}`) : ''}${button(t('connect'), `data-connect-source="${esc(source.id)}" ${kit.readonly() || blocked ? 'disabled' : ''}`, { primary: true })}</span></div>
                <ul class="vd-mailer-source-rights">${right(t('set_right_receive'), capabilities.has('read'))}${right(t('set_right_send'), capabilities.has('send'))}${right(t('set_right_agent'), !!source.agent_access)}${source.read_only ? `<li>${esc(t('set_readonly'))}</li>` : ''}</ul>
                ${reasonCode ? `<p class="vd-mailer-account-note">${esc(reasonText(inst, reasonCode))}</p>` : ''}
            </article>`;
        }

        const tiles = (attribute, current) => TYPES.map(({ type, mark, letter, label, hint }) => `<button type="button" ${attribute}="${type}" ${current === undefined ? off() : `role="radio" aria-checked="${type === current}" tabindex="${type === current ? 0 : -1}"`}>
            <span class="vd-mailer-type-mark" aria-hidden="true">${letter || icon(mark, 18)}</span><b>${esc(t(label))}</b><small>${esc(t(hint))}</small></button>`).join('');

        function paint() {
            const accounts = inst.state.accounts || [];
            window.MailerViews.rememberAccounts(accounts);
            const sources = (inst.state.sources || []).filter(source => !source.linked && !accounts.some(account => account.id === source.id));
            if (!started && accounts.length) { open.add(accounts[0].id); started = true; }
            const body = kit.page('accounts', {
                title: t('accounts'), lead: t('set_accounts_lead'),
                action: `<button type="button" class="vd-mailer-button vd-mailer-primary" data-add-account="email" ${off()}>${icon('plus', 16)}<span>${esc(t('set_add_account'))}</span></button>`
            });
            const blocks = [];
            if (banner) blocks.push({ key: 'banner', html: `<p class="vd-mailer-set-banner" role="status">${esc(banner.text)}${banner.url ? ` <a href="${esc(banner.url)}" target="_blank" rel="noopener noreferrer">${esc(t('open_authorize_window'))}</a>` : ''}</p>` });
            if (!accounts.length) blocks.push({ key: 'none', html: `<p class="vd-mailer-set-empty">${esc(t('no_accounts'))}</p>` });
            accounts.forEach(account => blocks.push({ key: 'account:' + account.id, html: accountCard(account) }));
            if (sources.length) {
                blocks.push({ key: 'sources', html: `<h3 class="vd-mailer-set-title">${esc(t('set_sources'))}<small>${esc(t('set_sources_lead'))}</small></h3>` });
                sources.forEach(source => blocks.push({ key: 'source:' + source.id, html: sourceCard(source) }));
            }
            blocks.push({ key: 'new', html: `<section><h3 class="vd-mailer-set-title">${esc(t('set_new_account'))}</h3><div class="vd-mailer-type-tiles">${tiles('data-add-account')}</div></section>` });
            blocks.push({ key: 'sync', html: `<div class="vd-mailer-set-box vd-mailer-set-sync"><label><span><b>${esc(t('set_sync'))}</b><small>${esc(t('set_sync_hint'))}</small></span>${kit.toggle('data-enable-app', !!inst.state.enabled)}</label></div>` });
            blocks.push({ key: 'oauth', html: `<p class="vd-mailer-set-foot">${esc(t('oauth_byok'))} ${esc(t('oauth_private'))}</p>` });
            kit.patch(body, blocks);
        }

        const onAccountsPage = () => kit.isOpen() && kit.content()?.dataset.page === 'accounts';
        function repaint(accountId) {
            if (!onAccountsPage()) return;
            // The control was already changed by the pointer; rebuild so it shows the truth again.
            if (accountId) kit.forget(kit.content().querySelector(`[data-key="account:${escaped(accountId)}"]`));
            paint();
        }

        function result(accountId, text, error) {
            results.set(accountId, { text, error: !!error });
            const node = kit.content()?.querySelector(`[data-account-card="${escaped(accountId)}"] [data-result]`);
            if (!node) return;
            node.textContent = text;
            node.classList.toggle('is-error', !!error);
        }

        function storeRecord(accountId, record) {
            const all = inst.state.account_settings || (inst.state.account_settings = {});
            if (Array.isArray(all)) {
                const at = all.findIndex(item => item.account_id === accountId);
                const entry = Object.assign({ account_id: accountId }, record);
                if (at >= 0) all[at] = entry; else all.push(entry);
            } else all[accountId] = record;
            const account = accountById(accountId);
            if (account) Object.assign(account, record);
        }

        // The card shows the new value at once; the requests of one account go out one after another.
        function update(accountId, key, value) {
            if (inst.state.readonly) return Promise.resolve();
            // saved: what the server holds; waiting: the changes it has not answered yet.
            let line = queues.get(accountId);
            if (!line) {
                line = { saved: accountSettingsRecord(inst.state, accountId), waiting: [], run: Promise.resolve() };
                queues.set(accountId, line);
            }
            const change = { key, value };
            line.waiting.push(change);
            storeRecord(accountId, changed(accountSettingsRecord(inst.state, accountId), change));
            failures.delete(accountId);
            repaint();
            pending++;
            line.run = line.run.then(async () => {
                // Built only now: a change that was refused meanwhile is not sent along.
                const body = changed(line.saved, change);
                let failed = null;
                try { await inst.api.accountSettings(accountId, body); line.saved = body; }
                catch (error) { failed = error; }
                line.waiting.shift();
                storeRecord(accountId, line.waiting.reduce(changed, line.saved));
                if (!line.waiting.length) queues.delete(accountId);
                if (failed) {
                    failures.set(accountId, t('set_err_switch'));
                    showError(inst, failed);
                    repaint(accountId);
                }
                // Reload only when nothing is under way, or an older state would flip a switch back.
                if (--pending === 0 && !inst.disposed) await reloadState(inst).catch(error => showError(inst, error));
            });
            return line.run;
        }

        function changed(record, { key, value }) {
            const next = Object.assign({}, record, { folder_map: Object.assign({}, record.folder_map) });
            if (!key.startsWith('folder_map.')) next[key] = value;
            else if (value) next.folder_map[key.slice('folder_map.'.length)] = value;
            else delete next.folder_map[key.slice('folder_map.'.length)];
            return next;
        }

        async function toggleEnabled(enabled) {
            if (inst.state.readonly) return;
            const before = !!inst.state.enabled;
            inst.state.enabled = enabled;
            try { await inst.api.settings(enabled); setStatus(inst, t(enabled ? 'sync_enabled' : 'sync_disabled')); }
            catch (error) {
                inst.state.enabled = before;
                const control = kit.content()?.querySelector('[data-enable-app]');
                if (control) control.checked = before;
                showError(inst, error);
            }
        }

        async function connect(sourceId) {
            if (inst.state.readonly) return;
            try {
                const answer = await inst.api.connect(sourceId);
                await reloadState(inst);
                setStatus(inst, answer?.connected === false ? t('account_created_connect_required') : t('account_connected'));
            } catch (error) { showError(inst, error); }
        }

        async function createFolder(accountId) {
            const account = accountById(accountId);
            if (inst.state.readonly || !account || account.read_only || !account.capabilities?.includes('folders_create') || !inst.ctx.promptDialog) return;
            const name = String(await inst.ctx.promptDialog(t('new_folder'), '') || '').trim();
            if (!name) return;
            try { await inst.api.createFolder(accountId, name); inst.accountId = accountId; await reloadState(inst); setStatus(inst, t('folder_created')); }
            catch (error) { showError(inst, error); }
        }

        async function disconnect(accountId) {
            if (inst.state.readonly || !await inst.ctx.confirmDialog(t('set_disconnect'), t('disconnect_confirm'))) return;
            try { await inst.api.disconnect(accountId); await reloadState(inst); }
            catch (error) { showError(inst, error); }
        }

        const openPopup = () => window.open('about:blank', 'mailer-oauth-' + Date.now(), 'popup,width=640,height=760');

        function listenFor(popup) {
            inst.stopMailerOAuth?.();
            if (!popup) return () => {};
            const handler = event => {
                if (event.origin !== window.location.origin || event.source !== popup || event.data?.type !== 'aurago-mailer-oauth') return;
                stop();
                if (event.data.status === 'ok') {
                    banner = null;
                    setStatus(inst, t('account_connected'));
                    reloadState(inst).catch(error => showError(inst, error));
                } else setStatus(inst, t('oauth_failed'), true);
            };
            const stop = inst.stopMailerOAuth = () => {
                window.removeEventListener('message', handler);
                clearInterval(timer);
                if (inst.stopMailerOAuth === stop) inst.stopMailerOAuth = null;
            };
            const timer = setInterval(() => { if (popup.closed || inst.disposed) stop(); }, 1000);
            window.addEventListener('message', handler);
            return stop;
        }

        async function reauthorize(accountId, control) {
            if (inst.state.readonly) return;
            const supported = [...(inst.state.accounts || []), ...(inst.state.sources || [])].some(account => account.id === accountId && account.reauthorize_supported);
            if (!supported) return;
            if (control) control.disabled = true;
            // Opened before the first await, or the browser blocks it.
            const popup = openPopup(), stop = listenFor(popup);
            try {
                const auth = await inst.api.startOAuth({ account_id: accountId });
                if (inst.disposed || (popup && inst.stopMailerOAuth !== stop)) { stop(); popup?.close(); return; }
                const authURL = String(auth?.auth_url || '');
                if (!authURL) throw new Error('oauth_start_failed');
                if (popup && !popup.closed) { popup.location.href = authURL; banner = null; }
                else {
                    banner = { text: t('oauth_popup_blocked'), url: authURL };
                    repaint();
                    if (kit.content()) kit.content().scrollTop = 0;
                }
                setStatus(inst, t('oauth_authorizing'));
            } catch (error) {
                stop();
                if (popup && !popup.closed) popup.close();
                showError(inst, error);
            } finally { if (control) control.disabled = false; }
        }

        /* ---- new account -------------------------------------------------- */

        const input = (name, attrs, value = '') => `<input name="${name}" value="${esc(value)}" ${attrs} ${off()}>`;
        const password = name => input(name, 'type="password" autocomplete="new-password"');
        const protocolSelect = options => kit.select('receive_protocol', options, options[0][0], off());
        const INBOUND = [['imap', 'IMAP'], ['pop3', 'POP3']];
        const oauthFields = () => `<div class="vd-mailer-field-row">${kit.field(t('oauth_client_id'), input('oauth_client_id', 'autocomplete="off" spellcheck="false"'), { name: 'oauth_client_id' })}
            ${kit.field(t('oauth_client_secret'), password('oauth_client_secret'), { name: 'oauth_client_secret' })}</div>`;

        const googleSources = protocol => (inst.state.sources || []).filter(source => /gog|google/i.test(source.source || '')
            && (protocol === 'gmail_api' || String(source.id).startsWith('gog:')));
        const modeOptions = protocol => [['', t('choose_google_source')], ...googleSources(protocol).map(source => [source.id, source.name || source.address]), ['__new__', t('google_use_oauth')]];

        const nameField = kept => kit.field(t('account_name'), input('name', 'autocomplete="off" maxlength="120"', kept.name || ''), { name: 'name', hint: t('set_name_hint') });

        function emailFields(kept) {
            const tls = [['tls', t('implicit_tls')], ['starttls', 'STARTTLS']];
            const port = (name, value, long) => input(name, `type="number" inputmode="numeric" min="1" max="65535" data-auto="1" aria-label="${esc(t(long))}"`, value);
            const host = name => input(name, 'autocomplete="off" spellcheck="false" autocapitalize="none"');
            const row = (className, ...fields) => `<div class="vd-mailer-field-row ${className}">${fields.join('')}</div>`;
            return `${kit.field(t('password'), password('password'), { name: 'password' })}
                ${nameField(kept)}
                <p class="vd-mailer-preset" data-preset role="status" hidden></p>
                <details class="vd-mailer-expert"><summary>${icon('chevronRight', 16)}<span>${esc(t('set_expert'))}</span></summary>
                    ${row('', kit.field(t('receive_protocol'), protocolSelect(INBOUND), { name: 'receive_protocol' }), kit.field(t('receive_security'), kit.select('receive_tls', tls, 'tls', off()), { name: 'receive_tls' }))}
                    ${row('is-host', kit.field(t('receive_host'), host('imap_host'), { name: 'imap_host' }), kit.field(t('set_port'), port('imap_port', 993, 'receive_port'), { name: 'imap_port' }))}
                    ${row('is-host', kit.field(t('send_host'), host('smtp_host'), { name: 'smtp_host' }), kit.field(t('set_port'), port('smtp_port', 587, 'send_port'), { name: 'smtp_port' }))}
                    ${row('', kit.field(t('send_security'), kit.select('smtp_tls', [tls[1], tls[0]], 'starttls', `data-auto="1" ${off()}`), { name: 'smtp_tls' }), kit.field(t('smtp_auth_method'), kit.select('smtp_auth_method', [['plain', 'PLAIN'], ['login', 'LOGIN']], 'plain', off()), { name: 'smtp_auth_method' }))}
                    ${kit.field(t('username'), input('username', 'autocomplete="off" spellcheck="false" autocapitalize="none"'), { name: 'username', hint: t('set_username_hint') })}
                    ${row('', kit.field(t('smtp_username'), input('smtp_username', 'autocomplete="off"'), { name: 'smtp_username', hint: t('set_optional_same') }), kit.field(t('smtp_password'), password('smtp_password'), { name: 'smtp_password', hint: t('set_optional_same') }))}
                </details>`;
        }

        function googleFields() {
            const sources = googleSources('gmail_api');
            return `<div class="vd-mailer-field-row">${kit.field(t('receive_protocol'), protocolSelect([['gmail_api', 'Gmail API'], ...INBOUND]), { name: 'receive_protocol' })}
                ${kit.field(t('google_workspace_source'), kit.select('google_mode', modeOptions('gmail_api'), sources.length ? '' : '__new__', `data-google-mode ${off()}`), { name: 'google_mode' })}</div>
                <p class="vd-mailer-field-hint">${esc(t('google_workspace_hint'))}</p>
                <p class="vd-mailer-field-hint" data-google-protocol-hint hidden>${esc(t('google_mail_protocol_hint'))}</p>
                <div data-google-oauth ${sources.length ? 'hidden' : ''}>${oauthFields()}</div>`;
        }

        const microsoftFields = () => `${kit.field(t('receive_protocol'), protocolSelect(INBOUND), { name: 'receive_protocol' })}${oauthFields()}<p class="vd-mailer-field-hint">${esc(t('microsoft_oauth_hint'))}</p>`;

        function paintForm(type, kept = {}) {
            if (inst.state.readonly) return;
            formType = TYPES.some(item => item.type === type) ? type : 'email';
            const body = kit.page('add-account', { title: t('set_new_account'), lead: t('set_new_account_lead'), back: 'form-back' });
            const holder = document.createElement('div');
            holder.dataset.key = 'form';
            holder.innerHTML = `<div class="vd-mailer-type-tiles is-switch" role="radiogroup" aria-label="${esc(t('set_account_type'))}">${tiles('data-account-type', formType)}</div>
                <form class="vd-mailer-set-form vd-mailer-set-box" data-account-form novalidate aria-label="${esc(t('set_new_account'))}">
                    ${kit.field(t('email_address'), input('address', 'type="email" autocomplete="email" spellcheck="false" autocapitalize="none" maxlength="254"', kept.address || ''), { name: 'address' })}
                    ${formType === 'email' ? emailFields(kept) : formType === 'google' ? googleFields() : microsoftFields()}
                    ${formType === 'email' ? '' : nameField(kept)}
                    <p class="vd-mailer-secret-note">${icon('shield', 16)}<span>${esc(t('credential_vault_note'))}</span></p>
                    <p class="vd-mailer-form-error" role="alert" hidden></p>
                    <div class="vd-mailer-form-actions"><span></span><button type="button" class="vd-mailer-button" data-cancel-account-form>${esc(t('cancel'))}</button>
                        <button type="submit" class="vd-mailer-button vd-mailer-primary" data-save-account data-type="${formType}">${esc(t('save_account'))}</button></div>
                </form>`;
            body.replaceChildren(holder);
            const form = holder.querySelector('form');
            if (formType === 'email') applyPreset(form);
            kit.watchForm(form, !!(kept.address || kept.name));
            kit.content().scrollTop = 0;
            form.elements.address.focus();
        }

        function applyPreset(form) {
            const address = form.elements.address.value, preset = providerPreset(address);
            const pop = form.elements.receive_protocol.value === 'pop3';
            const secure = form.elements.receive_tls.value === 'tls';
            const set = (name, value) => {
                const control = form.elements[name];
                if (control.value !== '' && control.dataset.auto !== '1') return;
                control.value = value;
                control.dataset.auto = '1';
                if (value !== '' && control.hasAttribute('aria-invalid')) kit.fieldError(form, name, '');
            };
            set('imap_port', pop ? (secure ? 995 : 110) : (secure ? 993 : 143));
            set('imap_host', preset ? (pop ? preset.pop : preset.imap) : '');
            set('smtp_host', preset ? preset.smtp : '');
            set('smtp_port', preset ? preset.port : 587);
            set('smtp_tls', preset && preset.port === 465 ? 'tls' : 'starttls');
            // Apple: receiving knows the part before the @, sending the whole address.
            set('username', preset?.splitUser ? address.trim().split('@')[0] : '');
            set('smtp_username', preset?.splitUser ? address.trim() : '');
            const line = form.querySelector('[data-preset]');
            line.hidden = !preset;
            if (!preset) return;
            const text = [t('set_preset_filled', { domain: address.trim().split('@')[1].toLowerCase() }), preset.hint ? t(preset.hint) : ''].join(' ').trim();
            if (line.textContent !== text) line.textContent = text;
        }

        // Unknown provider: the server fields have to be seen.
        function revealExpert(form) {
            const address = form.elements.address.value.trim();
            if (/@[^@\s]+\.[^@\s]{2,}$/.test(address) && !providerPreset(address)) form.querySelector('.vd-mailer-expert')?.setAttribute('open', '');
        }

        function formChange(control) {
            const form = control.form;
            if (control.name === 'address' && formType === 'email') { applyPreset(form); revealExpert(form); return; }
            if (formType === 'email' && ['receive_protocol', 'receive_tls'].includes(control.name)) { applyPreset(form); return; }
            if (formType !== 'google') return;
            const protocol = form.elements.receive_protocol.value, mode = form.elements.google_mode;
            if (control.name === 'receive_protocol') {
                const value = mode.value, options = modeOptions(protocol);
                mode.replaceChildren(...options.map(([key, label]) => new Option(label, key)));
                mode.value = options.some(([key]) => key === value) ? value : '';
                form.querySelector('[data-google-protocol-hint]').hidden = protocol === 'gmail_api';
            }
            form.querySelector('[data-google-oauth]').hidden = mode.value !== '__new__';
        }

        function validate(form) {
            const value = name => String(form.elements[name]?.value || '').trim();
            const wrong = [];
            const check = (name, message) => { const control = kit.fieldError(form, name, message); if (message && control) wrong.push(control); };
            check('address', !value('address') ? t('set_err_required') : /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(value('address')) ? '' : t('invalid_address'));
            if (formType === 'email') {
                check('password', form.elements.password.value ? '' : t('set_err_required'));
                for (const name of ['imap_host', 'smtp_host']) check(name, !value(name) ? t('set_err_required') : /[\s/\\@?#]/.test(value(name)) ? t('set_err_host') : '');
                for (const name of ['imap_port', 'smtp_port']) check(name, Number(value(name)) >= 1 && Number(value(name)) <= 65535 ? '' : t('set_err_port'));
            }
            if (formType === 'google') check('google_mode', value('google_mode') ? '' : t('set_err_required'));
            if (formType === 'microsoft' || (formType === 'google' && value('google_mode') === '__new__')) {
                for (const name of ['oauth_client_id', 'oauth_client_secret']) check(name, value(name) ? '' : t('set_err_required'));
            }
            wrong[0]?.focus();
            return !wrong.length;
        }

        const slug = value => String(value).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 64) || 'mail-account';

        function payloadFrom(form, type) {
            const data = new FormData(form);
            const address = String(data.get('address') || '').trim();
            const addressSlug = slug(address);
            const payload = { type, id: addressSlug, name: String(data.get('name') || '').trim() || address, address };
            let oauth = type === 'microsoft';
            if (type === 'email') {
                payload.receive_protocol = data.get('receive_protocol'); payload.receive_tls = data.get('receive_tls');
                const host = String(data.get('imap_host') || '').trim();
                if (payload.receive_protocol === 'imap') { payload.imap_host = host; payload.imap_port = Number(data.get('imap_port')); }
                else { payload.pop3_host = host; payload.pop3_port = Number(data.get('imap_port')); }
                payload.smtp_host = String(data.get('smtp_host') || '').trim(); payload.smtp_port = Number(data.get('smtp_port'));
                payload.smtp_tls = data.get('smtp_tls');
                payload.username = String(data.get('username') || '').trim() || address; payload.password = data.get('password');
                payload.smtp_username = data.get('smtp_username'); payload.smtp_password = data.get('smtp_password'); payload.smtp_auth_method = data.get('smtp_auth_method');
            } else if (type === 'google') {
                const protocol = data.get('receive_protocol') || 'gmail_api';
                const mode = data.get('google_mode') || 'existing';
                if (protocol !== 'gmail_api') {
                    payload.receive_protocol = protocol;
                    payload.id = `${addressSlug.slice(0, 43)}-${protocol}`;
                }
                if (mode === '__new__') { oauth = true; payload.oauth_client_id = data.get('oauth_client_id'); payload.oauth_client_secret = data.get('oauth_client_secret'); }
                else payload.gog_account_id = mode;
            } else {
                payload.receive_protocol = data.get('receive_protocol') || 'imap';
                payload.oauth_client_id = data.get('oauth_client_id'); payload.oauth_client_secret = data.get('oauth_client_secret');
            }
            return { payload, oauth };
        }

        async function saveAccountForm() {
            const form = kit.content()?.querySelector('[data-account-form]');
            if (!form || submitting || inst.state.readonly || !validate(form)) return;
            const save = form.querySelector('[data-save-account]');
            const { payload, oauth } = payloadFrom(form, save.dataset.type);
            const failure = form.querySelector('.vd-mailer-form-error');
            failure.hidden = true;
            submitting = true;
            save.disabled = true;
            save.setAttribute('aria-busy', 'true');
            const popup = oauth ? openPopup() : null, stop = listenFor(popup);
            let created = null, authURL = '';
            try {
                created = await inst.api.createAccount(payload);
                form.querySelectorAll('input[type=password]').forEach(control => { control.value = ''; });
                if (oauth) {
                    const auth = await inst.api.startOAuth({ account_id: created.account_id });
                    if (inst.disposed || (popup && inst.stopMailerOAuth !== stop)) { stop(); popup?.close(); return; }
                    authURL = String(auth?.auth_url || '');
                    if (popup && !popup.closed && authURL) popup.location.href = authURL;
                }
            } catch (error) {
                stop();
                if (popup && !popup.closed) popup.close();
                if (!created) {
                    const exists = error?.body?.error === 'conflict';
                    const message = t(exists ? 'set_err_exists' : 'set_err_create');
                    if (exists) kit.fieldError(form, 'address', message).focus();
                    else { failure.textContent = message; failure.hidden = false; failure.scrollIntoView({ block: 'nearest' }); }
                    setStatus(inst, message, true);
                    return;
                }
                showError(inst, error);
            } finally {
                submitting = false;
                save.disabled = false;
                save.removeAttribute('aria-busy');
            }
            open.add(created.account_id);
            banner = null;
            if (oauth && (!popup || popup.closed) && authURL) banner = { text: t('oauth_popup_blocked'), url: authURL };
            else if (!oauth && created.connected === false && created.connection_error) banner = { text: t('account_connection_error'), url: '' };
            // The account exists now: leave the form without asking.
            kit.watchForm(null);
            if (kit.content()) kit.content().dataset.page = '';
            await reloadState(inst).catch(error => showError(inst, error));
            await kit.repaint();
            const card = kit.content()?.querySelector(`[data-account-card="${escaped(created.account_id)}"]`);
            if (card) { card.scrollIntoView({ block: 'nearest' }); card.querySelector('[data-do="more"]').focus({ preventScroll: true }); }
            if (oauth) setStatus(inst, t(popup && !popup.closed ? 'oauth_authorizing' : 'account_created_connect_required'));
            else setStatus(inst, created.connected === false ? t('account_created_connect_required') : t('account_created'));
        }

        /* ---- events ------------------------------------------------------- */

        function click(event) {
            const hit = selector => event.target.closest(selector);
            let node;
            if ((node = hit('[data-add-account]'))) { paintForm(node.dataset.addAccount); return; }
            if ((node = hit('[data-account-type]'))) {
                if (node.dataset.accountType === formType) return;
                const form = kit.content().querySelector('[data-account-form]');
                paintForm(node.dataset.accountType, { address: form.elements.address.value, name: form.elements.name.value });
                kit.content().querySelector(`[data-account-type="${formType}"]`).focus();
                return;
            }
            if ((node = hit('[data-do="more"]'))) {
                const id = node.dataset.accountId;
                if (open.has(id)) open.delete(id); else open.add(id);
                paint();
                return;
            }
            if ((node = hit('[data-test-account]'))) {
                const control = node;
                kit.test(node.dataset.testAccount, node.dataset.direction).then(() => {
                    if (control.isConnected && document.activeElement === document.body) control.focus({ preventScroll: true });
                });
                return;
            }
            if ((node = hit('[data-reauthorize]'))) { reauthorize(node.dataset.reauthorize, node); return; }
            if ((node = hit('[data-connect-source]'))) { connect(node.dataset.connectSource); return; }
            if ((node = hit('[data-disconnect-account]'))) disconnect(node.dataset.disconnectAccount);
        }

        function change(control) {
            const data = control.dataset;
            if (data.accountPref) {
                // "Aktiv" is shown, the stored field says the opposite.
                const value = control.type !== 'checkbox' ? control.value : data.accountPref === 'disabled' ? !control.checked : control.checked;
                update(data.accountId, data.accountPref, value);
            } else if (data.accountFolderMap) update(data.accountId, 'folder_map.' + data.accountFolderMap, control.value);
            else if (control.matches('[data-enable-app]')) toggleEnabled(control.checked);
            else if (control.form?.matches('[data-account-form]')) formChange(control);
        }

        function typed(control) {
            if (!control.form?.matches('[data-account-form]')) return;
            if (control.name === 'address') { if (formType === 'email') applyPreset(control.form); return; }
            // Typed by hand: the preset leaves it alone from now on.
            delete control.dataset.auto;
        }

        return { paint, paintForm, saveForm: saveAccountForm, connect, disconnect, reauthorize, update, createFolder, toggleEnabled, result, click, change, input: typed };
    }

    window.MailerSettingsAccounts = { create, providerPreset };
})();
