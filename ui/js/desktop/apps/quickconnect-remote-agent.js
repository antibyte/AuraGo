    // Quick Connect: install the AuraGo Remote agent on an SSH device, bundled inside the Desktop
    // shell IIFE (scripts/build-ui-bundles.js). The dialog probes the device over SSH, shows
    // what the install would do and only then uploads the agent. The sudo password is sent in
    // the install request body only and cleared from the field right after sending.
    window.QuickConnectRemoteAgent = (() => {
        const BLOCKING_PRIVILEGES = ['no_sudo', 'not_admin'];
        const PRIVILEGE_KEYS = {
            root: 'desktop.qc_remote_agent_priv_root',
            sudo_nopasswd: 'desktop.qc_remote_agent_priv_sudo',
            sudo_password: 'desktop.qc_remote_agent_priv_sudo_password',
            no_sudo: 'desktop.qc_remote_agent_priv_no_sudo',
            user: 'desktop.qc_remote_agent_priv_user',
            admin: 'desktop.qc_remote_agent_priv_admin',
            not_admin: 'desktop.qc_remote_agent_priv_not_admin'
        };
        const OS_NAMES = { linux: 'Linux', darwin: 'macOS', windows: 'Windows' };
        const ERROR_KEYS = {
            remote_control_disabled: 'desktop.qc_remote_agent_err_disabled',
            supervisor_not_wss: 'desktop.qc_remote_agent_err_not_wss',
            not_ssh_device: 'desktop.qc_remote_agent_err_not_ssh',
            ssh_auth_failed: 'desktop.qc_remote_agent_err_auth',
            ssh_key_unusable: 'desktop.qc_ssh_key_unusable',
            ssh_unreachable: 'desktop.qc_remote_agent_err_unreachable',
            unsupported_platform: 'desktop.qc_remote_agent_err_platform',
            binary_missing: 'desktop.qc_remote_agent_err_binary',
            sudo_unavailable: 'desktop.qc_remote_agent_err_sudo',
            sudo_password_required: 'desktop.qc_remote_agent_err_password_required',
            sudo_password_wrong: 'desktop.qc_remote_agent_err_password_wrong',
            windows_admin_required: 'desktop.qc_remote_agent_err_admin',
            install_in_progress: 'desktop.qc_remote_agent_err_in_progress',
            install_failed: 'desktop.qc_remote_agent_err_failed',
            host_key_changed: 'desktop.qc_remote_agent_err_host_key_changed',
            device_not_found: 'desktop.qc_remote_agent_err_device_not_found',
            ssh_credentials_missing: 'desktop.qc_remote_agent_err_credentials_missing',
            detect_failed: 'desktop.qc_remote_agent_err_detect_failed',
            personalize_failed: 'desktop.qc_remote_agent_err_personalize_failed'
        };

        function canInstall(device) {
            if (!device || device.is_template || device.quick_connect !== true) return false;
            const protocol = String(device.protocol || '').toLowerCase();
            return protocol === '' || protocol === 'ssh';
        }

        function codeOf(err) {
            const body = err && err.body;
            return body && typeof body.code === 'string' ? body.code : '';
        }

        function errorMessage(err, t) {
            const body = (err && err.body) || {};
            const key = ERROR_KEYS[codeOf(err)];
            if (!key) return body.error || (err && err.message) || t('desktop.qc_remote_agent_err_generic');
            return t(key)
                .replace('{{os}}', () => String(body.os || ''))
                .replace('{{arch}}', () => String(body.arch || ''))
                .replace('{{file}}', () => String(body.file || ''));
        }

        function systemLabel(probe) {
            const os = String(probe.os || '').toLowerCase();
            return [OS_NAMES[os] || probe.os || '?', probe.arch || '?'].join(' · ');
        }

        // Why the probe result cannot be installed, or '' when it can.
        function blockerOf(probe, t) {
            if (probe.remote_control_enabled === false) return t('desktop.qc_remote_agent_block_disabled');
            if (probe.supervisor_error) return t('desktop.qc_remote_agent_block_supervisor').replace('{{error}}', () => String(probe.supervisor_error));
            if (probe.platform_supported === false) return t('desktop.qc_remote_agent_block_platform').replace('{{system}}', () => systemLabel(probe));
            if (probe.binary_available === false) return t('desktop.qc_remote_agent_block_binary');
            if (BLOCKING_PRIVILEGES.includes(probe.privilege)) {
                return t(probe.privilege === 'no_sudo' ? 'desktop.qc_remote_agent_block_no_sudo' : 'desktop.qc_remote_agent_block_not_admin');
            }
            return '';
        }

        function open(device, ctx) {
            const { api, t, esc, iconMarkup, openDialog, showNotify } = ctx;
            const mount = ctx.mount;
            const deviceId = device.id;
            const query = '?device_id=' + encodeURIComponent(deviceId);
            const jsonPost = payload => ({
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            });
            const icon = (name, fallback) => iconMarkup(name, fallback, 'vd-qc-btn-icon', 14);

            const overlay = document.createElement('div');
            overlay.className = 'vd-qc-modal-overlay';
            overlay.innerHTML = `<div class="vd-qc-modal vd-qc-ra" role="dialog" aria-modal="true" aria-labelledby="vd-qc-ra-title">
                <div class="vd-qc-modal-header">
                    <span class="vd-qc-modal-title" id="vd-qc-ra-title">${esc(t('desktop.qc_remote_agent_title'))}</span>
                    <button class="vd-qc-modal-close" type="button" data-action="close" title="${esc(t('desktop.close'))}" aria-label="${esc(t('desktop.close'))}">${iconMarkup('x', 'X', 'vd-qc-close-icon', 14)}</button>
                </div>
                <div class="vd-qc-modal-body vd-qc-ra-body" data-ra-body aria-live="polite"></div>
                <div class="vd-qc-modal-footer" data-ra-footer></div>
            </div>`;
            mount.appendChild(overlay);
            const body = overlay.querySelector('[data-ra-body]');
            const footer = overlay.querySelector('[data-ra-footer]');
            let closed = false;
            let busy = false;
            let release = () => {};
            const close = () => {
                if (closed) return;
                closed = true;
                release();
                overlay.remove();
            };
            release = openDialog(overlay, { onCancel: close, initialFocus: overlay.querySelector('[data-action="close"]') });
            overlay.querySelector('[data-action="close"]').addEventListener('click', close);

            const closeBtn = label => `<button class="vd-qc-btn vd-qc-btn-secondary" type="button" data-action="cancel">${icon('x', 'X')}<span>${esc(label || t('desktop.cancel'))}</span></button>`;
            const primaryBtn = (action, label, iconName, fallback) => `<button class="vd-qc-btn vd-qc-btn-primary" type="button" data-action="${action}">${icon(iconName, fallback)}<span>${esc(label)}</span></button>`;
            const row = (label, value, extraClass) => `<div class="vd-qc-ra-row"><dt>${esc(label)}</dt><dd class="${extraClass || ''}">${esc(value)}</dd></div>`;
            const outputMarkup = output => output
                ? `<details class="vd-qc-ra-output"><summary>${esc(t('desktop.qc_remote_agent_output'))}</summary><pre>${esc(output)}</pre></details>`
                : '';

            function render(bodyHTML, footerHTML, focusSelector) {
                if (closed) return;
                body.innerHTML = bodyHTML;
                footer.innerHTML = footerHTML;
                footer.querySelectorAll('[data-action="cancel"]').forEach(b => b.addEventListener('click', close));
                const target = focusSelector && overlay.querySelector(focusSelector);
                if (target) target.focus();
            }

            function renderChecking() {
                busy = true;
                render(`<div class="vd-qc-ra-progress" role="status"><span class="vd-qc-ra-spinner" aria-hidden="true"></span><span>${esc(t('desktop.qc_remote_agent_checking').replace('{{name}}', () => String(device.name || '')))}</span></div>`,
                    closeBtn(), '[data-action="cancel"]');
            }

            function renderError(err, extra) {
                busy = false;
                const body = (err && err.body) || {};
                render(`<div class="vd-qc-ra-notice vd-qc-ra-notice-err" role="alert">${esc(errorMessage(err, t))}</div>${outputMarkup(body.output)}${extra || ''}`,
                    `${primaryBtn('retry', t('desktop.qc_remote_agent_retry'), 'refresh', 'R')}${closeBtn(t('desktop.close'))}`, '[data-action="retry"]');
                footer.querySelector('[data-action="retry"]').addEventListener('click', probe);
            }

            async function trustHostKey(info) {
                busy = false;
                const detail = t('desktop.qc_host_key_prompt_message')
                    .replace('{{host}}', () => String(info.host || ''))
                    .replace('{{key_type}}', () => String(info.key_type || ''))
                    .replace('{{fingerprint}}', () => String(info.fingerprint || ''));
                render(`<div class="vd-qc-ra-notice">${esc(detail)}</div>`,
                    `${closeBtn()}${primaryBtn('trust', t('desktop.qc_remote_agent_trust'), 'check-square', 'OK')}`, '[data-action="cancel"]');
                footer.querySelector('[data-action="trust"]').addEventListener('click', async () => {
                    renderChecking();
                    try {
                        await api('/api/desktop/sftp/hostkey' + query, jsonPost({ device_id: deviceId, fingerprint: info.fingerprint }));
                    } catch (err) {
                        renderError(err);
                        return;
                    }
                    probe();
                });
            }

            async function probe() {
                renderChecking();
                let result;
                try {
                    result = await api('/api/desktop/remote-agent/probe' + query, jsonPost({}));
                } catch (err) {
                    if (closed) return;
                    const info = (err && err.body) || {};
                    if (codeOf(err) === 'unknown_host_key' && info.fingerprint) trustHostKey(info);
                    else renderError(err);
                    return;
                }
                if (closed) return;
                busy = false;
                renderResult(result || {}, '');
            }

            function renderResult(p, passwordNote) {
                const blocker = blockerOf(p, t);
                const needsPassword = !blocker && (p.privilege === 'sudo_password' || !!passwordNote);
                const useStored = needsPassword && p.stored_password === true && !passwordNote;
                const user = String(p.ssh_user || '');
                const privKey = PRIVILEGE_KEYS[p.privilege];
                let html = `<dl class="vd-qc-ra-rows">
                    ${row(t('desktop.qc_remote_agent_row_system'), systemLabel(p))}
                    ${row(t('desktop.qc_remote_agent_row_rights'), privKey ? t(privKey) : String(p.privilege || '?'))}
                    ${row(t('desktop.qc_remote_agent_row_agent'), p.installed ? t('desktop.qc_remote_agent_installed') : t('desktop.qc_remote_agent_not_installed'))}
                    ${row(t('desktop.qc_remote_agent_row_server'), p.supervisor_url || '-', 'vd-qc-ra-mono')}
                </dl>`;
                if (p.insecure_host_key === true) html += `<div class="vd-qc-ra-notice vd-qc-ra-notice-warn" role="alert">${esc(t('desktop.qc_remote_agent_insecure_host_key'))}</div>`;
                if (blocker) html += `<div class="vd-qc-ra-notice vd-qc-ra-notice-err" role="alert">${esc(blocker)}</div>`;
                if (passwordNote) html += `<div class="vd-qc-ra-notice vd-qc-ra-notice-err" role="alert">${esc(passwordNote)}</div>`;
                if (useStored) html += `<div class="vd-qc-ra-notice">${esc(t('desktop.qc_remote_agent_stored_password'))}</div>`;
                if (needsPassword && !useStored) {
                    html += `<label class="vd-qc-label">${esc(t('desktop.qc_remote_agent_sudo_password').replace('{{user}}', () => user))}
                        <input class="vd-qc-input" type="password" name="sudo_password" autocomplete="off" autocapitalize="off" spellcheck="false" data-ra-password>
                    </label>`;
                }
                if (!blocker && p.installed) html += `<div class="vd-qc-ra-hint">${esc(t('desktop.qc_remote_agent_will_update'))}</div>`;
                const install = blocker ? '' : primaryBtn('install', p.installed ? t('desktop.qc_remote_agent_update') : t('desktop.qc_remote_agent_install'), 'download', 'I');
                render(html, `${closeBtn(blocker ? t('desktop.close') : t('desktop.cancel'))}${install}`,
                    needsPassword && !useStored ? '[data-ra-password]' : (blocker ? '[data-action="cancel"]' : '[data-action="install"]'));
                const installBtn = footer.querySelector('[data-action="install"]');
                if (!installBtn) return;
                const field = body.querySelector('[data-ra-password]');
                const submit = () => doInstall(p, field);
                installBtn.addEventListener('click', submit);
                if (field) field.addEventListener('keydown', ev => { if (ev.key === 'Enter') { ev.preventDefault(); submit(); } });
            }

            async function doInstall(p, field) {
                if (busy) return;
                busy = true;
                const password = field ? field.value : '';
                const payload = password ? { sudo_password: password } : {};
                if (field) field.value = '';
                render(`<div class="vd-qc-ra-progress" role="status"><span class="vd-qc-ra-spinner" aria-hidden="true"></span><span>${esc(t('desktop.qc_remote_agent_installing'))}</span></div>`,
                    `<button class="vd-qc-btn vd-qc-btn-secondary" type="button" disabled>${icon('x', 'X')}<span>${esc(t('desktop.cancel'))}</span></button>`);
                let res;
                try {
                    res = await api('/api/desktop/remote-agent/install' + query, jsonPost(payload));
                } catch (err) {
                    if (closed) return;
                    busy = false;
                    const code = codeOf(err);
                    if (code === 'sudo_password_wrong' || code === 'sudo_password_required') {
                        renderResult(p, errorMessage(err, t));
                    } else if (code === 'unknown_host_key' && err.body && err.body.fingerprint) {
                        trustHostKey(err.body);
                    } else {
                        renderError(err);
                    }
                    return;
                }
                if (closed) return;
                busy = false;
                res = res || {};
                const messageKey = res.connected ? 'desktop.qc_remote_agent_done_connected'
                    : (res.updated ? 'desktop.qc_remote_agent_done_updated' : 'desktop.qc_remote_agent_done_installed');
                render(`<div class="vd-qc-ra-notice vd-qc-ra-notice-ok" role="status">${esc(t(messageKey))}</div>${outputMarkup(res.output)}`,
                    primaryBtn('cancel', t('desktop.close'), 'check-square', 'OK'), '[data-action="cancel"]');
                if (showNotify) showNotify(t(messageKey));
            }

            probe();
            return close;
        }

        return { canInstall, open, errorMessage, blockerOf };
    })();
