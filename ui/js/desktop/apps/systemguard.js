(function () {
    'use strict';

    const instances = new Map();
    const endpoint = '/api/desktop/systemguard';
    const sources = {
        a2a: 'A2A', agent: 'AuraGo', agentmail: 'AgentMail', agentmail_tool: 'AgentMail',
        desktop: 'AuraGo Desktop', discord: 'Discord', email: 'E-Mail', email_fetch: 'IMAP',
        email_watcher: 'IMAP Watcher', flow: 'EasyDrag', heartbeat: 'Heartbeat', meshcore: 'MeshCore',
        mission: 'Missions', mqtt: 'MQTT', rocketchat: 'Rocket.Chat', sip: 'SIP', speech: 'Live Speech',
        telegram: 'Telegram', telnyx_sms: 'Telnyx SMS', web: 'Web', web_chat: 'Web Chat',
        webhook: 'Webhook', whatsapp: 'WhatsApp'
    };

    async function request(path, signal, method = 'GET') {
        const response = await fetch(endpoint + path, { method, signal, credentials: 'same-origin', cache: 'no-store' });
        if (response.status === 204) return null;
        const data = await response.json();
        if (!response.ok) throw new Error(data.error);
        return data;
    }

    function render(host, id, context) {
        if (!host) return;
        dispose(id);
        const { esc, t } = context;
        const label = (key, vars) => t('systemguard.' + key, vars);
        const tx = (key, vars) => esc(label(key, vars));
        const dt = value => value ? new Date(value).toLocaleString(document.documentElement.lang || undefined) : '—';
        const chip = (key, tone = key) => `<span class="sg-chip sg-${esc(tone)}">${tx(key)}</span>`;
        const scope = value => tx(value === 'container' ? 'container' : 'native');
        const tabs = ['overview', 'guardian', 'scan'];
        const app = {
            host, selected: 'overview', offset: 0, pageVersion: 0, page: null, state: null, error: '',
            readonly: context.readonly, busy: false, timer: null, pending: false, control: new AbortController()
        };
        instances.set(id, app);
        host.innerHTML = `
            <section class="sg-window">
                <header class="sg-header">
                    <nav class="sg-tabs" aria-label="SystemGuard">
                        ${tabs.map(tab => `<button type="button" data-sg-tab="${tab}" aria-pressed="${tab === 'overview'}">${tx(tab)}</button>`).join('')}
                    </nav>
                    <button class="sg-primary" type="button" data-sg-start disabled>${tx('start')}</button>
                </header>
                <div class="sg-status" role="status" data-sg-status>${esc(t('desktop.loading'))}</div>
                <div class="sg-scroll">
                    <section data-sg-view="overview"></section>
                    <section data-sg-view="guardian" hidden>
                        <div class="sg-row sg-filters">
                            <label>${tx('source')} <select data-sg-source>
                                <option value="">${tx('all')}</option>
                                ${Object.entries(sources).map(([key, name]) => `<option value="${key}">${esc(name)}</option>`).join('')}
                            </select></label>
                            <label>${tx('decision')} <select data-sg-decision>
                                <option value="">${tx('all')}</option><option value="block">${tx('block')}</option>
                                <option value="quarantine">${tx('quarantine')}</option>
                            </select></label>
                        </div>
                        <div data-sg-events></div>
                        <div class="sg-row sg-pagination">
                            <button type="button" data-sg-prev aria-label="${tx('previous')}" disabled>←</button>
                            <span data-sg-range></span>
                            <button type="button" data-sg-next aria-label="${tx('next')}" disabled>→</button>
                        </div>
                    </section>
                    <section data-sg-view="scan" hidden></section>
                </div>
            </section>`;
        const find = selector => host.querySelector(selector);
        const body = tab => find('[data-sg-view="' + tab + '"]');
        const update = (node, html) => {
            if (node.sgHTML === html) return;
            node.innerHTML = html;
            node.sgHTML = html;
        };

        function finding(row, priorities) {
            const title = row.title || label(row.code);
            const detail = row.description || label(row.code + '_help');
            return `<article class="sg-finding">
                <div class="sg-row">${chip(row.severity)}${priorities.includes(row.id) ? chip('priority', 'finding') : ''}</div>
                <strong>${esc(title)}</strong><p>${esc(detail)}</p>
            </article>`;
        }

        function overview() {
            const state = app.state;
            if (!state) return;
            const guard = state.guardian;
            const last = state.last;
            const findings = last?.report?.findings || [];
            const priorities = last?.priority || [];
            const ordered = [...priorities.map(id => findings.find(row => row.id === id)).filter(Boolean), ...findings.filter(row => !priorities.includes(row.id))];
            update(body('overview'), `
                <div class="sg-board">
                    <article><span>${tx('scope')}</span><strong>${scope(state.scope)}</strong><small>${esc(last?.report?.platform || '—')} ${esc(last?.report?.version || '')}</small></article>
                    <article><span>${tx('guardian')}</span><strong>${tx('local_protection')} ${chip('enabled', 'ok')}</strong>
                        <small>LLM ${chip(guard.llm_ready ? 'enabled' : guard.llm_enabled ? 'unknown' : 'disabled', guard.llm_ready ? 'ok' : 'unknown')}</small></article>
                    <article><span>${tx('last_scan')}</span><strong>${esc(dt(last?.finished_at))}</strong><small>${last ? findings.length + ' ' + tx('findings') : tx('first_scan')}</small></article>
                </div>
                <div class="sg-card sg-row sg-metrics">
                    <div><strong>${esc(guard.metrics?.blocks ?? '—')}</strong> ${tx('block')}</div>
                    <div><strong>${esc(guard.metrics?.quarantines ?? '—')}</strong> ${tx('quarantine')}</div>
                    <small>${tx('runtime_counts')}${guard.llm_ready && guard.fail_safe ? ' · Fail-safe ' + esc(guard.fail_safe) : ''}</small>
                    <button type="button" data-sg-link="guardian">${tx('guardian')} →</button>
                </div>
                ${guard.missed_events ? `<p class="sg-notice">${tx('missed', { count: guard.missed_events })}</p>` : ''}
                ${ordered.length ? `<h3>${tx('findings')}</h3>${ordered.slice(0, 3).map(row => finding(row, priorities)).join('')}<button type="button" data-sg-link="scan">${tx('scan')} →</button>` : ''}
            `);
        }

        function socketTable(title, rows) {
            if (!rows?.length) return '';
            return `<h3>${tx(title)} <span class="sg-count">${rows.length}</span></h3>
                <div class="sg-table-wrap"><table class="sg-table">
                    <thead><tr><th scope="col">${tx('address')}</th><th scope="col">Port</th>
                        <th scope="col">${tx('protocol')}</th><th scope="col">${tx('binding')}</th><th scope="col">${tx('service')}</th></tr></thead>
                    <tbody>${rows.map(row => `<tr><td><code>${esc(row.address)}</code></td><td><code>${esc(row.port)}${row.target ? ' → ' + esc(row.target) : ''}</code></td>
                        <td>${esc(row.protocol.toUpperCase())}</td><td>${tx(row.binding === 'all' ? 'all_interfaces' : row.binding)}</td><td>${esc(row.service || '—')}${row.pid ? ' <small>PID ' + esc(row.pid) + '</small>' : ''}</td></tr>`).join('')}</tbody>
                </table></div>`;
        }

        function scanReport() {
            const last = app.state?.last;
            const report = last?.report;
            if (!report) {
                update(body('scan'), `<p class="sg-empty">${tx('first_scan')}</p>`);
                return;
            }
            const priority = last.priority || [];
            update(body('scan'), `
                <div class="sg-row sg-scan-heading"><strong>${scope(report.scope)} · ${esc(report.platform)} ${esc(report.version || '')}</strong>
                    <small>${esc(dt(last.finished_at))}</small></div>
                <p class="sg-muted">${tx('external_unknown')}</p>
                <ul class="sg-checks">${report.checks.map(check => `<li><span>${tx(check.id)}</span>${chip(check.status)}</li>`).join('')}</ul>
                ${report.firewall?.length ? `<div class="sg-card sg-row">${report.firewall.map(profile => `<span>${esc(profile.profile)} ${chip(profile.state, profile.state === 'enabled' ? 'ok' : 'unknown')}${profile.inbound ? ' · ' + tx(profile.inbound === 'block' || profile.inbound === 'drop' ? 'firewall_deny' : profile.inbound === 'allow' || profile.inbound === 'accept' ? 'firewall_allow' : 'unknown') : ''}</span>`).join('')}</div>` : ''}
                ${report.updates ? `<p class="sg-muted">${esc(report.updates.count)} · ${tx(report.updates.source)} · ${esc(dt(report.updates.as_of))}</p>` : ''}
                <h3>${tx('findings')} <span class="sg-count">${report.findings.length}</span></h3>
                ${last.review && last.review !== 'not_needed' ? `<p class="sg-muted">${tx('agent_review')} · ${tx(last.review)}</p>` : ''}
                ${report.findings.length ? report.findings.map(row => finding(row, priority)).join('') : `<p class="sg-empty">${tx('no_findings')}</p>`}
                ${socketTable('listeners', report.sockets)}${socketTable('docker_ports', report.published || [])}
            `);
        }

        function eventRows() {
            const panel = find('[data-sg-events]');
            const page = app.page;
            if (!page) {
                update(panel, `<p class="sg-empty">${esc(t('desktop.loading'))}</p>`);
            } else if (page.items.length === 0) {
                update(panel, `<p class="sg-empty">${tx('no_events')}</p>`);
            } else {
                update(panel, page.items.map(event => `<article class="sg-event">
                    <div class="sg-row">${chip(event.decision, 'finding')}<strong>${esc(sources[event.source] || event.source)}</strong>
                        <time datetime="${esc(event.timestamp)}">${esc(dt(event.timestamp))}</time></div>
                    <div>${tx(event.stage)}${event.tool ? ' · <code>' + esc(event.tool) + '</code>' : ''}${event.operation ? ' · <code>' + esc(event.operation) + '</code>' : ''}</div>
                    <small>${tx('reason_' + event.reason)}${event.rule ? ' · <code>' + esc(event.rule) + '</code>' : ''}</small>
                </article>`).join(''));
            }
            find('[data-sg-prev]').disabled = !page || page.offset === 0;
            find('[data-sg-next]').disabled = !page || page.offset + page.limit >= page.total;
            find('[data-sg-range]').textContent = page?.total ? `${page.offset + 1}–${Math.min(page.offset + page.limit, page.total)} / ${page.total}` : '';
        }

        function refreshView() {
            const state = app.state;
            const live = state?.active;
            const phase = live?.phase || state?.outcome?.phase;
            const button = find('[data-sg-start]');
            button.textContent = label(live ? 'stop' : 'start');
            button.disabled = app.busy || !state || (live ? live.phase === 'cancelling' : app.readonly || state.readonly);
            const status = find('[data-sg-status]');
            const provider = state?.model ? `${label('agent_review')} · ${[state.provider, state.model].filter(Boolean).join(' / ')}` : '';
            const line = app.error || (phase ? [label(phase), provider].filter(Boolean).join(' · ') :
                provider || (state ? label('unavailable') : t('desktop.loading')));
            if (status.textContent !== line) status.textContent = line;
            status.classList.toggle('sg-error', !!app.error);
            if (app.selected === 'overview') overview();
            if (app.selected === 'scan') scanReport();
            if (app.selected === 'guardian') eventRows();
        }

        function visible() {
            return !document.hidden && host.isConnected && host.getClientRects().length > 0 &&
                !host.closest('.vd-window.vd-space-hidden, .vd-window.minimized, .vd-window.vd-minimized');
        }

        async function poll() {
            if (app.pending || app.control.signal.aborted) return;
            clearTimeout(app.timer);
            app.pending = true;
            try {
                if (!visible()) return;
                const pageVersion = app.pageVersion;
                if (app.selected === 'guardian' && (!app.page || app.offset === 0)) {
                    const query = new URLSearchParams({
                        source: find('[data-sg-source]').value, decision: find('[data-sg-decision]').value, offset: app.offset
                    });
                    const page = await request('/events?' + query, app.control.signal);
                    if (pageVersion === app.pageVersion) app.page = page;
                }
                app.state = await request('/state', app.control.signal);
                app.readonly = app.state.readonly;
                app.error = '';
            } catch (error) {
                if (!app.control.signal.aborted) app.error = error.message === 'systemguard_admin_login_required' ? label('admin_required') : t('desktop.load_failed');
            } finally {
                app.pending = false;
                if (!app.control.signal.aborted) {
                    refreshView();
                    app.timer = setTimeout(poll, app.state?.active ? 1200 : 5000);
                }
            }
        }

        function select(tab) {
            app.selected = tab;
            for (const id of tabs) {
                body(id).hidden = id !== tab;
                find('[data-sg-tab="' + id + '"]').setAttribute('aria-pressed', String(id === tab));
            }
            refreshView();
            void poll();
        }

        async function activate() {
            if (!app.state || app.busy) return;
            const live = app.state.active;
            app.busy = true;
            if (!live) select('scan');
            refreshView();
            try {
                await request(live ? '/scans/' + encodeURIComponent(live.id) + '/cancel' : '/scans', app.control.signal, 'POST');
                app.state = await request('/state', app.control.signal);
                app.error = '';
            } catch (error) {
                if (!app.control.signal.aborted) app.error = error.message === 'systemguard_scan_running' ? label('checking') : t('desktop.request_failed');
            } finally {
                app.busy = false;
                if (!app.control.signal.aborted) refreshView();
            }
        }

        function changePage(offset) {
            app.offset = Math.max(0, offset);
            app.pageVersion++;
            app.page = null;
            eventRows();
            void poll();
        }

        const options = { signal: app.control.signal };
        host.addEventListener('click', event => {
            const button = event.target.closest('button');
            if (!button || button.disabled) return;
            const tab = button.dataset.sgTab || button.dataset.sgLink;
            if (tabs.includes(tab)) select(tab);
            if (button.hasAttribute('data-sg-start')) void activate();
            if (button.hasAttribute('data-sg-prev')) changePage(app.offset - app.page.limit);
            if (button.hasAttribute('data-sg-next')) changePage(app.offset + app.page.limit);
        }, options);
        for (const field of ['[data-sg-source]', '[data-sg-decision]']) {
            find(field).addEventListener('change', () => changePage(0), options);
        }
        document.addEventListener('visibilitychange', poll, options);
        window.addEventListener('aurago:desktop-policy', event => {
            app.readonly = !!(event.detail?.readonly ?? event.detail?.read_only);
            refreshView();
            void poll();
        }, options);
        void poll();
    }

    function dispose(id) {
        const app = instances.get(id);
        if (!app) return;
        app.control.abort();
        clearTimeout(app.timer);
        instances.delete(id);
    }

    window.SystemGuardApp = { render, dispose };
})();
