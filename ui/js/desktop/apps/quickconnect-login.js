    // Quick Connect sign-in dialog and SSH failure texts, bundled inside the Desktop
    // shell IIFE (scripts/build-ui-bundles.js) after quickconnect-console.js.
    // Contract:
    //   prompt(options) -> Promise<{ answers: string[], remember: boolean } | null>
    //     options: { root, t, title, account, message, intro, fields, rememberLabel, note, submitLabel, submitIcon, track }
    //     intro:   { label, lines } - AuraGo's lead-in and the remote server's own words
    //     fields:  [{ label, secret, server }] - server marks a label written by the remote side
    //   answerServer(msg, { root, t, deviceName, track }) -> Promise<string[] | null>
    //   errorText(code, t) -> string, '' for unknown codes
    // Answers live in the inputs and the resolved array only: never in markup, storage or logs.
    // Everything the server sends becomes text content, never markup.
    window.QuickConnectLogin = (() => {
        const ERROR_KEYS = {
            device_not_found: 'desktop.qc_target_missing',
            ssh_protocol_mismatch: 'desktop.qc_ssh_err_protocol',
            ssh_username_missing: 'desktop.qc_ssh_err_username',
            ssh_host_missing: 'desktop.qc_ssh_err_host',
            ssh_credential_unavailable: 'desktop.qc_ssh_err_credential',
            ssh_secret_missing: 'desktop.qc_ssh_err_secret',
            ssh_key_unusable: 'desktop.qc_ssh_key_unusable',
            ssh_unreachable: 'desktop.qc_ssh_err_unreachable',
            ssh_auth_failed: 'desktop.qc_ssh_err_auth',
            ssh_host_key_changed: 'desktop.qc_ssh_err_host_key_changed',
            ssh_host_key_rejected: 'desktop.qc_host_key_rejected',
            ssh_known_hosts_unreadable: 'desktop.qc_ssh_err_known_hosts',
            ssh_session_failed: 'desktop.qc_ssh_err_session',
            ssh_interactive_login_required: 'desktop.qc_ssh_err_interactive',
            ssh_failed: 'desktop.qc_ssh_err_failed',
            auth_cancelled: 'desktop.qc_login_cancelled',
            auth_timeout: 'desktop.qc_login_timeout'
        };
        const REASON_KEYS = {
            missing: 'desktop.qc_login_missing',
            rejected: 'desktop.qc_login_rejected',
            next_step: 'desktop.qc_login_next_step'
        };
        let seq = 0;

        function errorText(code, t) {
            return Object.prototype.hasOwnProperty.call(ERROR_KEYS, code) ? t(ERROR_KEYS[code]) : '';
        }

        function element(tag, className, text) {
            const node = document.createElement(tag);
            if (className) node.className = className;
            if (text !== undefined) node.textContent = text;
            return node;
        }

        // A text of the remote server, isolated so that it cannot reorder AuraGo's words.
        function serverText(tag, className, text) {
            const node = element(tag, className);
            node.appendChild(element('bdi', '', text));
            return node;
        }

        function fieldNode(field, index, id, t) {
            const wrap = element('div', 'vd-qc-login-field');
            const inputId = id + '-' + index;
            const label = field.server
                ? serverText('label', 'vd-qc-label vd-qc-login-server-label', field.label)
                : element('label', 'vd-qc-label', field.label);
            label.htmlFor = inputId;
            const group = element('div', 'vd-qc-input-group');
            const input = element('input', 'vd-qc-input');
            input.id = inputId;
            input.type = field.secret ? 'password' : 'text';
            // Browsers ignore "off" for hidden fields and would offer to save the input.
            input.autocomplete = field.secret ? 'one-time-code' : 'off';
            input.autocapitalize = 'off';
            input.spellcheck = false;
            group.appendChild(input);
            if (field.secret) {
                const toggle = element('button', 'vd-qc-input-toggle');
                toggle.type = 'button';
                toggle.dataset.action = 'toggle-secret';
                const show = shown => {
                    input.type = shown ? 'text' : 'password';
                    const name = t(shown ? 'desktop.qc_hide_password' : 'desktop.qc_show_password');
                    toggle.title = name;
                    toggle.setAttribute('aria-label', name);
                    toggle.innerHTML = iconMarkup(shown ? 'eye-off' : 'eye', shown ? 'H' : 'S', 'vd-qc-input-icon', 14);
                    toggle.classList.toggle('active', shown);
                };
                show(false);
                toggle.addEventListener('click', () => { show(input.type === 'password'); input.focus(); });
                group.appendChild(toggle);
            }
            wrap.append(label, group);
            return { wrap, input };
        }

        function prompt(options) {
            const { root, t, title, account, message, intro, note, submitLabel, submitIcon, track } = options;
            return new Promise(resolve => {
                const id = 'vd-qc-login-' + (++seq);
                const overlay = element('div', 'vd-qc-modal-overlay');
                const form = element('form', 'vd-qc-confirm vd-qc-login');
                form.noValidate = true;
                form.appendChild(element('div', 'vd-qc-confirm-title', title));
                const body = element('div', 'vd-qc-login-body');
                const described = [];
                const describe = (node, suffix) => {
                    node.id = id + '-' + suffix;
                    described.push(node.id);
                    body.appendChild(node);
                };
                if (account) describe(serverText('p', 'vd-qc-login-account', account), 'account');
                if (message) describe(element('p', 'vd-qc-login-message', message), 'message');
                if (intro) {
                    const quote = element('div', 'vd-qc-login-server');
                    quote.appendChild(element('p', 'vd-qc-login-server-head', intro.label));
                    (intro.lines || []).filter(Boolean).forEach(line => quote.appendChild(serverText('p', 'vd-qc-login-server-line', line)));
                    describe(quote, 'intro');
                }
                const fields = (options.fields || []).map((field, index) => fieldNode(field, index, id, t));
                fields.forEach(field => body.appendChild(field.wrap));
                let remember;
                if (options.rememberLabel) {
                    const label = element('label', 'vd-qc-login-remember');
                    remember = element('input');
                    remember.type = 'checkbox';
                    remember.autocomplete = 'off';
                    label.append(remember, element('span', '', options.rememberLabel));
                    body.appendChild(label);
                }
                if (note) describe(element('p', 'vd-qc-login-note', note), 'note');
                form.appendChild(body);

                const actions = element('div', 'vd-qc-confirm-actions');
                actions.innerHTML = `<button class="vd-qc-btn vd-qc-btn-secondary" type="button" data-action="cancel">${iconMarkup('x', 'X', 'vd-qc-btn-icon', 14)}<span>${esc(t('desktop.cancel'))}</span></button>
                    <button class="vd-qc-btn vd-qc-btn-primary" type="submit" data-action="ok">${iconMarkup(submitIcon || 'key', 'OK', 'vd-qc-btn-icon', 14)}<span>${esc(submitLabel)}</span></button>`;
                form.appendChild(actions);
                overlay.appendChild(form);
                root.appendChild(overlay);
                if (described.length) form.setAttribute('aria-describedby', described.join(' '));

                let done = false;
                const cancel = () => finish(null);
                const untrack = typeof track === 'function' ? track(cancel) : () => {};
                const release = QuickConnectConsole.openDialog(overlay, {
                    onCancel: cancel,
                    initialFocus: fields.length ? fields[0].input : actions.querySelector('[data-action="ok"]')
                });
                function finish(value) {
                    if (done) return;
                    done = true;
                    fields.forEach(field => { field.input.value = ''; });
                    untrack();
                    release();
                    overlay.remove();
                    resolve(value);
                }
                actions.querySelector('[data-action="cancel"]').addEventListener('click', cancel);
                // A held Enter from the key press that opened the connection must not answer.
                form.addEventListener('keydown', event => {
                    if (event.key === 'Enter' && (event.repeat || event.isComposing)) event.preventDefault();
                });
                form.addEventListener('submit', event => {
                    event.preventDefault();
                    event.stopPropagation();
                    finish({ answers: fields.map(field => field.input.value), remember: !!remember?.checked });
                });
            });
        }

        // Turns an auth_prompt message of /api/desktop/ssh into the dialog.
        function answerServer(msg, { root, t, deviceName, track }) {
            const clean = value => QuickConnectConsole.cleanTerminalText(value).trim();
            const host = clean(msg.host);
            const user = clean(msg.username);
            const question = msg.code === 'question';
            const fields = question
                ? (Array.isArray(msg.prompts) ? msg.prompts : []).map(item => {
                    const text = clean(item && item.text);
                    const secret = !(item && item.echo);
                    if (text) return { label: text, secret, server: true };
                    return { label: t(secret ? 'desktop.qc_password' : 'desktop.qc_login_server_asks').replace('{{host}}', () => host), secret };
                })
                : [{ label: t('desktop.qc_password'), secret: true }];
            return prompt({
                root,
                t,
                title: t('desktop.qc_login_title').replace('{{name}}', () => clean(deviceName) || host),
                account: user && host ? user + '@' + host : user || host,
                message: REASON_KEYS[msg.reason] ? t(REASON_KEYS[msg.reason]) : '',
                intro: question ? {
                    label: t('desktop.qc_login_server_asks').replace('{{host}}', () => host),
                    lines: [clean(msg.name), clean(msg.instruction)]
                } : null,
                fields,
                note: t('desktop.qc_login_not_saved'),
                submitLabel: t('desktop.qc_login_submit'),
                submitIcon: 'key',
                track
            }).then(reply => reply && reply.answers);
        }

        return { prompt, answerServer, errorText };
    })();
