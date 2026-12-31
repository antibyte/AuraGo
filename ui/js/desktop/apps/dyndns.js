(function () {
    'use strict';

    const sessions = new Map();
    const zone = 'dyn.aurago.org';
    const endpoint = '/api/desktop/dyndns';
    const errors = new Set(['invalid_email', 'invalid_name', 'expired', 'wrong_code', 'rate_limit',
        'mail_failed', 'taken', 'limit', 'not_found', 'vault', 'forbidden', 'desktop_readonly']);

    function dispose(id) {
        sessions.get(id)?.();
        sessions.delete(id);
    }

    async function render(host, id, { esc, t, readonly }) {
        if (!host) return;
        dispose(id);
        const controller = new AbortController();
        const { signal } = controller;
        const word = (key, vars) => t('dyndns.' + key, vars);
        const txt = (key, vars) => esc(word(key, vars));
        const language = document.documentElement.lang || 'de';
        const date = (seconds, withTime) => new Date(seconds * 1000).toLocaleString(language,
            withTime ? { dateStyle: 'short', timeStyle: 'short' } : { dateStyle: 'medium' });
        let data = {}, view = '', selected = '', busy = false, refresh, poll, retries = 0;
        let wanted = '', emailStep = false, lookup;
        const locked = () => readonly || data.readonly;
        const root = document.createElement('section');
        root.className = 'dyn-app';
        host.replaceChildren(root);
        function stopRefresh() {
            clearTimeout(refresh);
            poll?.abort();
        }
        sessions.set(id, () => {
            stopRefresh();
            lookup?.abort();
            controller.abort();
            root.replaceChildren();
        });
        // A policy change must not redraw a one-time router password or an unfinished form.
        document.addEventListener('aurago:desktop-policy', e => {
            if (typeof e.detail?.readonly !== 'boolean') return;
            readonly = data.readonly = e.detail.readonly;
            root.querySelector('[data-policy]')?.toggleAttribute('hidden', !readonly);
            root.querySelectorAll('button[type=submit],[data-dyn=manage],[data-dyn=forget],[data-dyn=stop],[data-dyn=delete]')
                .forEach(b => { b.disabled = readonly && !b.closest('[data-op=check]'); });
        }, { signal });

        const btn = (key, action, name = '', variant = '', disabled = false) =>
            `<button type="button" class="${variant}" data-dyn="${action}" data-name="${esc(name)}"${disabled ? ' disabled' : ''}>${txt(key)}</button>`;
        const submit = (key, variant = 'dyn-primary') =>
            `<button type="submit" class="${variant}"${locked() && key !== 'check' ? ' disabled' : ''}>${txt(key)}</button>`;
        const banner = (message) => `<p class="dyn-message" role="status">${message}</p>`;
        const record = () => data.names?.find(n => n.name === selected);
        const fqdn = name => esc(name) + '<wbr>.' + zone;
        const nameField = () => `<label>${txt('name')}
            <span class="dyn-input"><input name="name" required minlength="3" maxlength="32" autocomplete="off" autocapitalize="off" spellcheck="false" value="${esc(wanted)}"><span>.${zone}</span></span></label>`;

        function signIn() {
            const verify = data.phase === 'verify';
            const form = !verify && !emailStep ? `
                <form data-op="check">
                    <h2>${txt('welcome')}</h2>
                    <p>${txt('intro')}</p>
                    ${nameField()}
                    <small>${txt('rules')}</small>
                    <div data-check role="status"></div>
                    <div class="dyn-actions">${submit('check')}${btn('existing', 'login')}</div>
                </form>` : `<form data-op="${verify ? 'verify' : 'request'}">
                    <h2>${txt(verify ? 'verify_title' : 'welcome')}</h2>
                    ${wanted && !verify ? `<div data-available role="status"><strong>${fqdn(wanted)}</strong>${txt('available')}</div>` :
                        `<p>${txt(verify ? 'verify_intro' : 'intro')}</p>`}
                    <label>${txt(verify ? 'code' : 'email')}
                    ${verify
                        ? '<input type="text" name="code" inputmode="numeric" pattern="[0-9]{8}" required maxlength="8" autocomplete="one-time-code" placeholder="00000000">'
                        : '<input type="email" name="email" required autocomplete="email" maxlength="254">'}</label>
                    ${verify ? '' : '<small data-mail-privacy>' + txt('email_privacy') + '</small>'}
                    <div class="dyn-actions">${submit(verify ? 'verify' : 'request')}
                        ${btn('back', verify ? 'logout' : 'choose')}</div>
                </form>`;
            return `<div class="dyn-intro">
                <div class="dyn-art" aria-hidden="true"><img src="/img/desktop-icons/dyndns-network.svg" alt=""><b>${zone}</b></div>
                ${form}
            </div><p class="dyn-note">${txt('privacy')}</p>`;
        }

        function item(n, localOnly) {
            const local = localOnly ? n : data.local?.find(l => l.name === n.name && l.key_id === n.key_id);
            const addresses = [n.ipv4, n.ipv6].filter(Boolean);
            let status = 'active';
            if (local?.revoked) status = 'revoked';
            else if (n.pending) status = 'pending';
            else if (!localOnly && !n.mode) status = 'reserved';
            else if (local?.checked && !local.ipv4 && !local.ipv6) status = 'offline';
            else if (!addresses.length) status = 'missing';
            else if (n.family === 'both' && addresses.length < 2) status = 'partial';
            const device = n.mode === 'router' ? 'router' : local ? 'auto' : 'other';
            const detail = localOnly ? '' : txt('expiry', { date: date(n.expires) });
            const last = local?.checked ? txt('checked', { date: date(local.checked, true) }) : '';
            return `<article class="dyn-record">
                <div><h3>${fqdn(n.name)}</h3>
                    <div class="dyn-line"><span data-state="${status}">${txt(status)}</span>
                    ${n.mode || localOnly ? ' · ' + txt(device) : ''}</div>
                    ${addresses.map(ip => `<code>${esc(ip)}</code>`).join('')}
                    <small>${[detail, last].filter(Boolean).join(' · ')}</small>
                </div>
                ${localOnly ? btn('forget', 'forget', n.name, '', locked()) :
                    btn(n.mode ? 'manage' : 'renew', 'manage', n.name, n.mode ? '' : 'dyn-primary', locked())}
            </article>`;
        }

        function overview() {
            const signed = data.phase === 'manage';
            const names = data.names || [];
            const locals = (data.local || []).filter(l => !names.some(n => l.key_id === n.key_id && n.name === l.name));
            const reserve = `<form class="dyn-reserve" data-op="reserve">${nameField()}
                ${submit('reserve')}<small>${txt('rules')}</small></form>`;
            return (signed ? `<div class="dyn-heading"><h2>${txt('names')}</h2><strong>${names.length} / 3</strong></div>
                ${names.length < 3 ? reserve : wanted ? banner(txt('limit')) : ''}
                ${names.map(n => item(n, false)).join('')}
                <p class="dyn-note">${txt('limit_info')}</p>` : signIn())
                + (locals.length ? `<h3 class="dyn-subhead">${txt('local')}</h3>${locals.map(n => item(n, true)).join('')}` : '');
        }

        function configure(n) {
            const option = (v, label, active) => `<option value="${v}"${v === active ? ' selected' : ''}>${label}</option>`;
            return `<form class="dyn-settings" data-op="configure">
                <h2>${fqdn(selected)}</h2>
                <div class="dyn-fields">
                    <label>${txt('method')}<select name="mode">
                        ${option('auto', txt('auto'), n.mode)}${option('router', txt('router'), n.mode)}
                    </select></label>
                    <label>${txt('family')}<select name="family">
                        ${option('ipv4', 'IPv4', n.family)}${option('ipv6', 'IPv6', n.family)}${option('both', 'IPv4 + IPv6', n.family)}
                    </select></label>
                </div>
                <p data-hint>${txt(n.mode === 'router' ? 'router_info' : 'auto_info')}</p>
                <small>${txt('privacy')}</small>
                ${n.mode ? banner(txt('rotate')) : ''}
                <div class="dyn-actions">${submit('activate')}${btn('cancel', 'back')}</div>
            </form><div class="dyn-actions dyn-remove">
                ${n.mode ? btn('stop', 'stop', n.name, '', locked()) : ''}${btn('delete', 'delete', n.name, 'dyn-danger', locked())}
            </div>`;
        }

        function router(family) {
            const hosts = family === 'ipv4' ? ['v4'] : family === 'ipv6' ? ['v6'] : ['v4', 'v6'];
            const url = hosts.map(h => 'https://' + h + '.' + zone + '/nic/update?hostname=<domain>').join(' ');
            const field = (label, value, secret) => `<div class="dyn-field"><label>${label}
                <input type="${secret ? 'password' : 'text'}" readonly autocomplete="off" value="${esc(value)}"></label>
                <div class="dyn-actions">${secret ? btn('show', 'show') : ''}${btn('copy', 'copy')}</div></div>`;
            return `<div class="dyn-settings"><h2>${txt('ready')}</h2><p>${txt('instructions')}</p>
                ${field(txt('url'), url)}
                ${field(txt('user'), selected + '.' + zone)}
                ${field(txt('password'), '', true)}
                <div class="dyn-actions">${btn('done', 'back', '', 'dyn-primary')}</div></div>`;
        }

        function confirm() {
            const release = view === 'delete';
            return `<form class="dyn-settings" data-op="${view}"><h2>${fqdn(selected)}</h2>
                ${release ? `<label>${txt('confirm', { name: selected })}<input name="confirm" required autocomplete="off" autocapitalize="off" spellcheck="false"></label>` : `<p>${txt(view + '_info')}</p>`}
                <div class="dyn-actions">${submit(view, 'dyn-danger')}${btn('cancel', 'back')}</div></form>`;
        }

        function draw(key, family) {
            stopRefresh();
            if (signal.aborted) return;
            let body;
            if (key) body = router(family);
            else if (view === 'manage' && record()) body = configure(record());
            else if (['delete', 'stop', 'forget'].includes(view)) body = confirm();
            else body = overview();
            const tools = !view && (data.phase === 'manage' || data.local?.length) ?
                btn('refresh', 'refresh') + (data.phase === 'manage' ? btn('logout', 'logout') : '') : '';
            root.innerHTML = `<header><img src="/img/desktop-icons/dyndns.svg" alt=""><strong>AuraGo DynDNS</strong>
                <div class="dyn-actions">${tools}</div></header>
                <div class="dyn-body"><div class="dyn-content">
                    <p class="dyn-message" role="status" data-policy${locked() ? '' : ' hidden'}>${txt('readonly')}</p>
                    <div class="dyn-error" role="alert" tabindex="-1" hidden></div>
                    ${body}
                </div></div>`;
            if (key) root.querySelector('input[type="password"]').value = key;
            if (!view && retries && data.phase === 'manage') {
                refresh = setTimeout(() => {
                    if (busy || root.querySelector('input:focus, button:focus, select:focus, input:not([readonly]):valid')) return;
                    retries--;
                    run('list', {}, true);
                }, 2800);
            }
        }

        function warn(error) {
            const el = root.querySelector('.dyn-error');
            const safe = error === 'desktop_readonly' ? 'readonly' : errors.has(error) || error === 'failed_copy' ? error : 'unavailable';
            el.textContent = word(safe);
            el.hidden = false;
            el.focus();
        }

        async function send(action, attrs, requestSignal = signal) {
            const opts = { credentials: 'same-origin', cache: 'no-store', signal: requestSignal, redirect: 'error' };
            if (action) Object.assign(opts, {
                method: 'POST', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ action, ...attrs })
            });
            const response = await fetch(endpoint, opts);
            const out = await response.json();
            if (!response.ok || out.error) {
                throw new Error(out.error || (response.status === 403 ? 'forbidden' : 'unavailable'));
            }
            return out;
        }

        async function run(action, attrs = {}, quiet = false) {
            if (busy || signal.aborted) return;
            stopRefresh();
            const feedback = action === 'check' && root.querySelector('[data-check]');
            const request = quiet || feedback ? new AbortController() : controller;
            if (quiet) poll = request;
            if (feedback) {
                lookup = request;
                feedback.dataset.check = 'pending';
                feedback.textContent = word('checking');
            }
            busy = !quiet;
            if (!quiet) root.setAttribute('aria-busy', 'true');
            try {
                let out = await send(action, attrs, request.signal);
                if (!action && out.phase === 'manage') {
                    data = out;
                    out = await send('list');
                }
                if (request.signal.aborted) return;
                if (feedback) {
                    if (out.available !== true) throw new Error(out.available === false ? 'taken' : 'unavailable');
                    wanted = attrs.name;
                    emailStep = true;
                    draw();
                    root.querySelector('[name=email]')?.focus();
                    return;
                }
                if (action === 'reserve' || action === 'logout') {
                    wanted = '';
                    emailStep = false;
                }
                const key = out.key;
                delete out.key;
                if (action === 'forget' && out.phase === 'manage') out.names = data.names;
                data = out;
                selected = attrs.name || '';
                view = key ? 'router' : action === 'reserve' ? 'manage' : '';
                const pending = out.names?.some(n => n.pending || (n.mode === 'auto' && !n.ipv4 && !n.ipv6));
                if (!quiet) retries = action === 'configure' || pending ? 3 : 0;
                else if (!pending) retries = 0;
                draw(key, attrs.family);
                if (!quiet) root.querySelector('input[name="code"], .dyn-settings select, .dyn-settings input')?.focus();
            } catch (e) {
                if (request.signal.aborted) return;
                if (feedback) {
                    feedback.dataset.check = 'error';
                    feedback.textContent = word(['invalid_name', 'taken', 'rate_limit', 'forbidden'].includes(e.message) ? e.message : 'unavailable');
                    return;
                }
                if (!action || e.message === 'expired' || e.message === 'desktop_readonly') {
                    view = '';
                    emailStep = false;
                    data = { local: data.local, readonly: data.readonly || e.message === 'desktop_readonly' };
                    draw();
                }
                warn(e.message);
            } finally {
                if (feedback) lookup = undefined;
                if (!quiet) {
                    root.removeAttribute('aria-busy');
                    busy = false;
                }
            }
        }

        root.addEventListener('change', e => {
            if (e.target.name === 'mode') {
                root.querySelector('[data-hint]').textContent = word(e.target.value === 'router' ? 'router_info' : 'auto_info');
            }
        }, { signal });
        root.addEventListener('submit', e => {
            e.preventDefault();
            const form = e.target, op = form.dataset.op;
            if (busy || (locked() && op !== 'check')) return;
            const values = Object.fromEntries(new FormData(form));
            if (op === 'request') values.language = language.toLowerCase().split('-')[0];
            if (op === 'reserve' || op === 'check') values.name = values.name.trim().toLowerCase();
            if (view) values.name = selected;
            if (op === 'delete' && values.confirm !== selected) {
                form.elements.confirm.setCustomValidity(word('confirm', { name: selected }));
                form.elements.confirm.reportValidity();
                return;
            }
            run(op, values);
        }, { signal });
        root.addEventListener('input', e => {
            e.target.setCustomValidity?.('');
            const feedback = root.querySelector('[data-check]');
            if (feedback) {
                lookup?.abort();
                feedback.dataset.check = '';
                feedback.textContent = '';
            }
            stopRefresh();
        }, { signal });
        root.addEventListener('focusin', stopRefresh, { signal });
        root.addEventListener('click', async e => {
            const button = e.target.closest('[data-dyn]');
            if (!button || busy || button.disabled) return;
            const action = button.dataset.dyn;
            if (action === 'login' || action === 'choose') {
                emailStep = action === 'login';
                if (emailStep) wanted = '';
                draw();
                root.querySelector('.dyn-intro input')?.focus();
                return;
            }
            if (action === 'refresh') return run(data.phase === 'manage' ? 'list' : '');
            if (action === 'logout') return run('logout');
            if (action === 'copy' || action === 'show') {
                const input = button.closest('.dyn-field').querySelector('input');
                if (action === 'show') {
                    input.type = input.type === 'password' ? 'text' : 'password';
                    button.textContent = word(input.type === 'password' ? 'show' : 'hide');
                    return;
                }
                try {
                    await navigator.clipboard.writeText(input.value);
                    button.textContent = word('copied');
                } catch {
                    if (signal.aborted) return;
                    warn('failed_copy');
                    input.focus();
                    input.select();
                }
                return;
            }
            if (action === 'back') {
                view = '';
                selected = '';
                draw();
                if (data.phase === 'manage') run('list');
                return;
            }
            if (locked()) return;
            selected = button.dataset.name;
            view = action;
            draw();
            root.querySelector('.dyn-settings input, .dyn-settings select, [data-dyn="back"]')?.focus();
        }, { signal });
        root.innerHTML = banner(txt('loading'));
        await run('');
    }

    window.DynDNSApp = { render, dispose };
})();
