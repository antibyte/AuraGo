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
    const severities = ['critical', 'warning', 'info'];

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
        const timeOnly = value => value ? new Date(value).toLocaleTimeString(document.documentElement.lang || undefined) : '—';
        const chip = (key, tone = key) => `<span class="sg-chip sg-${esc(tone)}">${tx(key)}</span>`;
        const scope = value => tx(value === 'container' ? 'container' : 'native');
        const sevOf = row => {
            const sev = String(row?.severity || '').toLowerCase();
            return severities.includes(sev) ? sev : 'info';
        };
        const sevCounts = rows => rows.reduce((counts, row) => {
            const sev = sevOf(row);
            counts[sev] = (counts[sev] || 0) + 1;
            return counts;
        }, {});
        const orderedFindings = (findings, priorities) => [
            ...priorities.map(fid => findings.find(row => row.id === fid)).filter(Boolean),
            ...findings.filter(row => !priorities.includes(row.id))
        ];
        const elapsed = startedAt => {
            const ms = Date.now() - new Date(startedAt).getTime();
            if (!(ms >= 0)) return '';
            const total = Math.floor(ms / 1000);
            const pad = n => String(n).padStart(2, '0');
            const h = Math.floor(total / 3600);
            return h ? `${h}:${pad(Math.floor(total / 60) % 60)}:${pad(total % 60)}` : `${Math.floor(total / 60)}:${pad(total % 60)}`;
        };
        const tabs = ['overview', 'guardian', 'scan', 'monitor'];
        const uid = String(id).replace(/[^a-zA-Z0-9_-]/g, '') || 'x';
        const app = {
            host, selected: 'overview', offset: 0, pageVersion: 0, page: null, state: null, error: '',
            readonly: context.readonly, busy: false, timer: null, pending: false, control: new AbortController(),
            sevFilter: 'all', socketQuery: '', group: 'open', limit: 25, revision: 0
        };
        instances.set(id, app);

        function startBtn(extra = '') {
            return `<button class="sg-primary sg-start ${esc(extra)}" type="button" data-sg-start disabled>` +
                `<span class="sg-spinner" data-sg-spinner aria-hidden="true" hidden></span>` +
                `<span data-sg-start-label>${tx('start')}</span></button>`;
        }

        host.innerHTML = `
            <section class="sg-window">
                <header class="sg-header">
                    <nav class="sg-tabs" role="tablist" aria-label="SystemGuard" data-sg-tablist>
                        ${tabs.map(tab => `<button type="button" role="tab" id="sg-tab-${tab}-${uid}" data-sg-tab="${tab}" aria-selected="${tab === 'overview'}" aria-controls="sg-panel-${tab}-${uid}" tabindex="${tab === 'overview' ? '0' : '-1'}">${tx(tab)}</button>`).join('')}
                    </nav>
                    ${startBtn()}
                </header>
                <div class="sg-statusbar" data-sg-statusbar data-state="loading">
                    <span class="sg-status-dot" aria-hidden="true"></span>
                    <span class="sg-status-text" role="status" data-sg-status>${esc(t('desktop.loading'))}</span>
                    <button type="button" class="sg-retry" data-sg-retry hidden>${esc(t('desktop.retry'))}</button>
                </div>
                <div class="sg-progress" data-sg-progress aria-hidden="true" hidden><span></span></div>
                <div class="sg-scroll">
                    <section role="tabpanel" id="sg-panel-overview-${uid}" aria-labelledby="sg-tab-overview-${uid}" tabindex="0" data-sg-view="overview"></section>
                    <section role="tabpanel" id="sg-panel-guardian-${uid}" aria-labelledby="sg-tab-guardian-${uid}" tabindex="0" data-sg-view="guardian" hidden>
                        <div class="sg-row sg-filters sg-card">
                            <label class="sg-field"><span>${tx('source')}</span><select data-sg-source>
                                <option value="">${tx('all')}</option>
                                ${Object.entries(sources).map(([key, name]) => `<option value="${key}">${esc(name)}</option>`).join('')}
                            </select></label>
                            <label class="sg-field"><span>${tx('decision')}</span><select data-sg-decision>
                                <option value="">${tx('all')}</option><option value="block">${tx('block')}</option>
                                <option value="quarantine">${tx('quarantine')}</option>
                            </select></label>
                            <button type="button" class="sg-reset" data-sg-reset disabled>${tx('reset_filters')}</button>
                        </div>
                        <div data-sg-events></div>
                        <div class="sg-row sg-pagination">
                            <button type="button" data-sg-prev aria-label="${tx('previous')}" disabled><span aria-hidden="true">←</span> ${tx('previous')}</button>
                            <span class="sg-range" data-sg-range></span>
                            <button type="button" data-sg-next aria-label="${tx('next')}" disabled>${tx('next')} <span aria-hidden="true">→</span></button>
                        </div>
                    </section>
                    <section role="tabpanel" id="sg-panel-scan-${uid}" aria-labelledby="sg-tab-scan-${uid}" tabindex="0" data-sg-view="scan" hidden>
                        <div data-sg-scan-empty></div>
                        <div data-sg-scan-body hidden>
                            <div data-sg-scan-head></div>
                            <div data-sg-checks></div>
                            <div data-sg-firewall></div>
                            <div data-sg-updates></div>
                            <div class="sg-section-head">
                                <h3>${tx('findings')} <span class="sg-count" data-sg-findings-count></span></h3>
                                <div class="sg-row sg-sev-filter" role="group" aria-label="${tx('findings')}">
                                    <button type="button" data-sg-severity="all" aria-pressed="true">${tx('all')} <span class="sg-count" data-sg-sev-count="all"></span></button>
                                    ${severities.map(sev => `<button type="button" data-sg-severity="${sev}" aria-pressed="false" hidden>${tx(sev)} <span class="sg-count" data-sg-sev-count="${sev}"></span></button>`).join('')}
                                </div>
                            </div>
                            <div data-sg-findings></div>
                            <div class="sg-scan-tools">
                                <label class="sg-field sg-scan-filter"><span>${tx('filter_ports')}</span>
                                    <input type="search" data-sg-socket-filter placeholder="${tx('filter_ports')}" autocomplete="off" spellcheck="false">
                                </label>
                                <span class="sg-muted sg-showing" data-sg-showing></span>
                            </div>
                            <div data-sg-listeners></div>
                            <div data-sg-published></div>
                        </div>
                    </section>
                    <section role="tabpanel" id="sg-panel-monitor-${uid}" aria-labelledby="sg-tab-monitor-${uid}" tabindex="0" data-sg-view="monitor" hidden>
                        <div class="sg-card sg-watch">
                            <div class="sg-row sg-card-head"><h3>${tx('monitor')}</h3>
                                <span data-sg-watch-status></span>
                                <button type="button" class="sg-primary" data-sg-switch disabled></button>
                            </div>
                            <p class="sg-muted">${tx('schedule')}</p>
                            <p class="sg-muted">${tx('integrity_help')}</p>
                            <div class="sg-row sg-radar">
                                <button type="button" data-sg-radar aria-pressed="false" disabled>${tx('radar_use')}</button>
                                <span data-sg-radar-status></span>
                            </div>
                            <p class="sg-muted">${tx('radar_help')}</p>
                            <div data-sg-times class="sg-times"></div>
                            <div data-sg-weekly></div>
                            <div data-sg-coverage></div>
                            <p class="sg-notice" data-sg-storage hidden>${tx('storage')}</p>
                        </div>
                        <div class="sg-row sg-groups" role="group" aria-label="${tx('findings')}">
                            ${['open','accepted','resolved'].map(key => `<button type="button" data-sg-group="${key}"></button>`).join('')}
                        </div>
                        <div data-sg-alerts></div>
                        <button type="button" data-sg-more hidden>${tx('next')}</button>
                    </section>
                </div>
            </section>`;
        const find = selector => host.querySelector(selector);
        const findAll = selector => host.querySelectorAll(selector);
        const body = tab => find('[data-sg-view="' + tab + '"]');
        const update = (node, html) => {
            if (!node || node.sgHTML === html) return;
            node.innerHTML = html;
            node.sgHTML = html;
        };

        function finding(row, priorities, actions = '') {
            const title = row.title || label(row.code);
            const help = ['listener_scope_drift', 'firewall_disabled', 'docker_wide_binding', 'updates_pending', 'vault_permissions', 'config_permissions'].includes(row.code)
                ? label(row.code + '_help') : row.code?.endsWith('_permissions') ? label('permission_help') : '';
            const detail = row.description || help;
            const binding = value => value ? label(value === 'all' ? 'all_interfaces' : value) : '';
            const evidence = [row.detail, [binding(row.before), binding(row.after)].filter(Boolean).join(' → ')].filter(Boolean).join(' · ');
            const sev = sevOf(row);
            return `<article class="sg-finding sg-sev-${sev}">
                <div class="sg-row sg-finding-head">${chip(sev)}${priorities.includes(row.id) ? chip('priority', 'accent') : ''}${row.code ? `<code class="sg-code">${esc(row.code)}</code>` : ''}</div>
                <strong>${esc(title)}</strong>${evidence ? `<p class="sg-evidence">${esc(evidence)}</p>` : ''}
                ${detail ? `<p>${esc(detail)}</p>` : ''}${actions}
            </article>`;
        }

        const groupOf = alert => alert.resolved ? 'resolved' : alert.accepted ? 'accepted' : 'open';
        function monitor() {
            const watch = app.state?.monitor;
            const enabled = !!watch?.enabled;
            const blocked = app.busy || !watch || app.readonly || app.state?.readonly;
            const toggle = find('[data-sg-switch]');
            toggle.disabled = blocked;
            toggle.textContent = label(enabled ? 'disable_watch' : 'enable_watch');
            const paused = enabled && (app.readonly || app.state?.readonly);
            update(find('[data-sg-watch-status]'), paused ? chip('paused', 'warning') : chip(enabled ? 'enabled' : 'disabled', enabled ? 'ok' : 'unknown'));
            find('[data-sg-storage]').hidden = !app.state || (!!watch && !app.state.storage_error);
            const times = [['guardian_health', watch?.last_health], ['listeners', watch?.last_network], ['last_scan', watch?.last_full]];
            update(find('[data-sg-times]'), enabled ? times.map(([key, time]) =>
                `<div><span class="sg-muted">${tx(key)}</span><strong>${esc(dt(time))}</strong></div>`).join('') : '');
            const radar = find('[data-sg-radar]');
            const available = !!app.state?.radar_available;
            radar.disabled = blocked || !!app.state?.active || (!available && !watch?.radar);
            radar.setAttribute('aria-pressed', String(!!watch?.radar));
            const radarStatus = !available ? (watch?.radar ? 'paused' : 'radar_disabled') : (watch?.radar ? 'enabled' : 'disabled');
            update(find('[data-sg-radar-status]'), chip(radarStatus, available && watch?.radar ? 'ok' : 'unknown'));
            const weekly = watch?.weekly;
            update(find('[data-sg-weekly]'), weekly ? `<h3>${tx('weekly')} · ${esc(dt(weekly.at))}</h3>
                <div class="sg-times">${['critical', 'warning', 'accepted', 'resolved'].map(key =>
                    `<div><span class="sg-muted">${tx(key)}</span><strong>${esc(weekly[key === 'warning' ? 'warnings' : key])}</strong></div>`).join('')}</div>` : '');
            const alerts = watch?.alerts || [];
            const gaps = Object.entries(watch?.checks || {}).filter(([, value]) => value === 'partial' || value === 'unknown');
            update(find('[data-sg-coverage]'), enabled && gaps.length ? `<details class="sg-coverage">
                <summary>${tx('checks')} · ${tx('partial')} (${gaps.length})</summary>
                <ul class="sg-checks">${gaps.map(([key,status]) => `<li>${tx(key)}${chip(status)}</li>`).join('')}</ul></details>` : '');
            for (const btn of findAll('[data-sg-group]')) {
                const key = btn.dataset.sgGroup;
                btn.setAttribute('aria-pressed', String(app.group === key));
                btn.textContent = label(key) + ' · ' + alerts.filter(a => groupOf(a) === key).length;
            }
            const rows = alerts.filter(a => groupOf(a) === app.group);
            const cards = rows.slice(0, app.limit).map(a => {
                const buttons = a.accepted ? ['reopen'] : ['week', 'accept'];
                const actions = a.resolved || !enabled ? '' : buttons.map(op =>
                    `<button type="button" data-sg-action="${op}" data-id="${esc(a.id)}">${tx(op)}</button>`).join('');
                const status = watch.checks?.[a.source];
                const coverage = !a.resolved && ['partial', 'unknown'].includes(status) ? chip(status) : '';
                return finding(a, [], `<div class="sg-row sg-actions">${coverage}<span class="sg-muted">${esc(dt(a.first))}
                    ${a.until || a.resolved ? ' → ' + esc(dt(a.until || a.resolved)) : ''}</span>${actions}</div>`);
            });
            update(find('[data-sg-alerts]'), cards.join('') || `<div class="sg-empty sg-empty-card">${tx('empty_watch')}</div>`);
            for (const btn of findAll('[data-sg-action]')) btn.disabled = blocked || !!app.state?.active;
            find('[data-sg-more]').hidden = rows.length <= app.limit;
        }

        function overview() {
            const state = app.state;
            if (!state) return;
            const guard = state.guardian || {};
            const metrics = guard.metrics || {};
            const last = state.last;
            const findings = last?.report?.findings || [];
            const priorities = last?.priority || [];
            const counts = sevCounts(findings);
            const checks = last?.report?.checks || [];
            const okChecks = checks.filter(check => check.status === 'ok').length;
            const ordered = orderedFindings(findings, priorities);
            const hero = !last
                ? `<div class="sg-card sg-hero">
                    <p class="sg-eyebrow">${tx('last_scan')}</p>
                    <p class="sg-hero-lead">${tx('scan_cta')}</p>
                    ${startBtn('sg-hero-start')}
                    <p class="sg-muted">${tx('first_scan')}</p>
                </div>`
                : `<div class="sg-card sg-hero">
                    <p class="sg-eyebrow">${tx('last_scan')} · ${esc(dt(last.finished_at))}</p>
                    <div class="sg-hero-row">
                        <strong class="sg-hero-count">${findings.length}</strong>
                        <div class="sg-hero-meta"><span class="sg-hero-label">${tx('findings')}</span>
                            <span class="sg-row">${findings.length ? severities.filter(sev => counts[sev]).map(sev => chip(sev)).join('') : chip('ok')}</span>
                        </div>
                    </div>
                    ${findings.length ? '' : `<p class="sg-muted sg-hero-note">${tx('no_findings')}</p>`}
                    <div class="sg-row sg-hero-foot">
                        <span class="sg-muted">${scope(state.scope || last.report?.scope)} · ${esc(last.report?.platform || '—')} ${esc(last.report?.version || '')}</span>
                        <span class="sg-muted">${okChecks}/${checks.length} ${tx('checks')}</span>
                        <button type="button" class="sg-link" data-sg-link="scan">${tx('view_all')} →</button>
                    </div>
                </div>`;
            update(body('overview'), `
                ${hero}
                ${state.storage_error || !state.monitor ? `<p class="sg-notice" role="status">${tx('storage')}</p>` : ''}
                <div class="sg-row sg-card sg-watch-link">
                    ${chip(state.monitor?.enabled ? (app.readonly ? 'paused' : 'enabled') : 'disabled', state.monitor?.enabled && !app.readonly ? 'ok' : 'unknown')}
                    <strong>${tx('monitor')}</strong>
                    <button class="sg-link" type="button" data-sg-link="monitor">${tx('open')} · ${(state.monitor?.alerts || []).filter(a => groupOf(a) === 'open').length} →</button>
                </div>
                <div class="sg-card sg-guardian-card">
                    <div class="sg-row sg-card-head"><h3>${tx('guardian')}</h3><span class="sg-muted">${tx('local_protection')}</span>${chip('enabled', 'ok')}</div>
                    <div class="sg-metrics">
                        <div class="sg-metric"><strong>${esc(metrics.blocks ?? '—')}</strong><span>${tx('block')}</span></div>
                        <div class="sg-metric"><strong>${esc(metrics.quarantines ?? '—')}</strong><span>${tx('quarantine')}</span></div>
                    </div>
                    <div class="sg-row sg-guardian-meta">
                        <span>${tx('llm_guardian')} ${chip(guard.llm_ready ? 'enabled' : guard.llm_enabled ? 'unknown' : 'disabled', guard.llm_ready ? 'ok' : 'unknown')}</span>
                        ${guard.llm_ready && guard.fail_safe ? `<span class="sg-muted">${tx('fail_safe')} · <code>${esc(guard.fail_safe)}</code></span>` : ''}
                        <button type="button" class="sg-link" data-sg-link="guardian">${tx('view_all')} →</button>
                    </div>
                    <p class="sg-muted sg-card-note">${tx('runtime_counts')}</p>
                    ${guard.missed_events ? `<p class="sg-notice" role="status">${tx('missed', { count: guard.missed_events })}</p>` : ''}
                </div>
                ${ordered.length ? `<div class="sg-section-head"><h3>${tx('findings')}</h3><button type="button" class="sg-link" data-sg-link="scan">${tx('view_all')} →</button></div>${ordered.slice(0, 3).map(row => finding(row, priorities)).join('')}` : ''}
            `);
        }

        function socketRows(rows) {
            const query = app.socketQuery.trim().toLowerCase();
            if (!query) return rows;
            return rows.filter(row => [row.address, row.port, row.protocol, row.binding, row.service, row.pid, row.target]
                .join(' ').toLowerCase().includes(query));
        }

        function socketTable(title, allRows) {
            if (!allRows?.length) {
                return title === 'listeners'
                    ? `<h3>${tx(title)} <span class="sg-count">0</span></h3><p class="sg-empty">${tx('no_listeners')}</p>`
                    : '';
            }
            const rows = socketRows(allRows);
            const bodyRows = rows.length ? rows.map(row => `<tr><td><code>${esc(row.address)}</code></td><td><code>${esc(row.port)}${row.target ? ' → ' + esc(row.target) : ''}</code></td>
                <td><span class="sg-proto">${esc(String(row.protocol || '').toUpperCase())}</span></td>
                <td><span class="sg-bind sg-bind-${esc(row.binding)}">${tx(row.binding === 'all' ? 'all_interfaces' : row.binding)}</span></td>
                <td>${esc(row.service || '—')}${row.pid ? ' <small class="sg-pid">PID ' + esc(row.pid) + '</small>' : ''}</td></tr>`).join('')
                : `<tr><td colspan="5" class="sg-empty-cell">${tx('no_filter_match')}</td></tr>`;
            return `<h3>${tx(title)} <span class="sg-count">${rows.length}</span></h3>
                <div class="sg-table-wrap"><table class="sg-table">
                    <thead><tr><th scope="col">${tx('address')}</th><th scope="col">${tx('port')}</th>
                        <th scope="col">${tx('protocol')}</th><th scope="col">${tx('binding')}</th><th scope="col">${tx('service')}</th></tr></thead>
                    <tbody>${bodyRows}</tbody>
                </table></div>`;
        }

        function renderSockets() {
            const report = app.state?.last?.report;
            if (!report) return;
            const sockets = report.sockets || [];
            const published = report.published || [];
            update(find('[data-sg-listeners]'), socketTable('listeners', sockets));
            update(find('[data-sg-published]'), socketTable('docker_ports', published));
            const total = sockets.length + published.length;
            find('[data-sg-showing]').textContent = total
                ? label('showing', { shown: socketRows(sockets).length + socketRows(published).length, total })
                : '';
        }

        function renderFindings() {
            const last = app.state?.last;
            const findings = last?.report?.findings || [];
            const priorities = last?.priority || [];
            const counts = sevCounts(findings);
            if (app.sevFilter !== 'all' && !counts[app.sevFilter]) app.sevFilter = 'all';
            for (const btn of findAll('[data-sg-severity]')) {
                const sev = btn.dataset.sgSeverity;
                btn.setAttribute('aria-pressed', String(sev === app.sevFilter));
                if (sev !== 'all') btn.hidden = !counts[sev];
                const countEl = btn.querySelector('[data-sg-sev-count]');
                if (countEl) countEl.textContent = sev === 'all' ? (findings.length || '') : (counts[sev] || '');
            }
            find('[data-sg-findings-count]').textContent = findings.length || '';
            const rows = orderedFindings(findings, priorities)
                .filter(row => app.sevFilter === 'all' || sevOf(row) === app.sevFilter);
            update(find('[data-sg-findings]'), rows.length
                ? rows.map(row => finding(row, priorities)).join('')
                : `<p class="sg-empty">${tx(app.sevFilter === 'all' ? 'no_findings' : 'no_filter_match')}</p>`);
        }

        function scanReport() {
            const last = app.state?.last;
            const report = last?.report;
            const emptyHost = find('[data-sg-scan-empty]');
            const wrap = find('[data-sg-scan-body]');
            if (!report) {
                update(emptyHost, `<div class="sg-card sg-empty-card">
                    <strong>${tx('first_scan')}</strong>
                    <p class="sg-muted">${tx('scan_cta')}</p>
                    ${startBtn()}
                </div>`);
                wrap.hidden = true;
                return;
            }
            update(emptyHost, '');
            wrap.hidden = false;
            update(find('[data-sg-scan-head]'), `
                <div class="sg-card sg-scan-head-card">
                    <div class="sg-row sg-scan-heading"><strong>${scope(report.scope)} · ${esc(report.platform)} ${esc(report.version || '')}</strong>
                        <time datetime="${esc(last.finished_at || '')}">${esc(dt(last.finished_at))}</time></div>
                    <p class="sg-note">${tx('external_unknown')}</p>
                    ${last.review && last.review !== 'not_needed' ? `<p class="sg-muted">${tx('agent_review')} · ${tx(last.review)}</p>` : ''}
                </div>`);
            update(find('[data-sg-checks]'), report.checks?.length ? `
                <h3>${tx('checks')}</h3>
                <ul class="sg-checks">${report.checks.map(check => `<li><span>${tx(check.id)}${check.detail ? ` · ${esc(check.detail)}` : ''}</span>${chip(check.status)}</li>`).join('')}</ul>
                ${report.checks.some(c => c.id === 'backup') ? `<p class="sg-muted">${tx('backup_help')}</p>` : ''}
                ${report.checks.some(c => c.id === 'binary_integrity') ? `<p class="sg-muted">${tx('integrity_help')}</p>` : ''}` : '');
            update(find('[data-sg-firewall]'), report.firewall?.length ? `
                <div class="sg-card">
                    <h3 class="sg-card-title">${tx('firewall')}</h3>
                    ${report.firewall.map(profile => `<div class="sg-row sg-fw-row"><strong>${esc(profile.profile)}</strong>${chip(profile.state, profile.state === 'enabled' ? 'ok' : 'unknown')}${profile.inbound ? `<span class="sg-muted">${tx(profile.inbound === 'block' || profile.inbound === 'drop' ? 'firewall_deny' : profile.inbound === 'allow' || profile.inbound === 'accept' ? 'firewall_allow' : 'unknown')}</span>` : ''}</div>`).join('')}
                </div>` : '');
            update(find('[data-sg-updates]'), report.updates ? `
                <div class="sg-card sg-row sg-updates-row">
                    <strong class="sg-updates-count">${esc(report.updates.count)}</strong>
                    <span>${tx('updates')} · ${tx(report.updates.source)}</span>
                    <span class="sg-muted">${esc(dt(report.updates.as_of))}</span>
                </div>` : '');
            renderFindings();
            renderSockets();
        }

        const filtersActive = () => !!(find('[data-sg-source]')?.value || find('[data-sg-decision]')?.value);

        function eventRows() {
            const panel = find('[data-sg-events]');
            const page = app.page;
            panel.setAttribute('aria-busy', String(!page));
            if (!page) {
                update(panel, `<div class="sg-events" aria-hidden="true">${'<div class="sg-event sg-skel"><span></span><span></span><span></span></div>'.repeat(3)}</div>`);
            } else if (page.items.length === 0) {
                update(panel, `<div class="sg-empty sg-empty-card"><strong>${tx('no_events')}</strong>${filtersActive() ? `<button type="button" data-sg-reset>${tx('reset_filters')}</button>` : ''}</div>`);
            } else {
                update(panel, `<div class="sg-events">${page.items.map(event => `<article class="sg-event sg-decision-${esc(event.decision)}">
                    <div class="sg-row sg-event-head">${chip(event.decision, event.decision === 'block' ? 'critical' : 'warning')}<strong>${esc(sources[event.source] || event.source)}</strong>
                        <time datetime="${esc(event.timestamp)}">${esc(dt(event.timestamp))}</time></div>
                    <div class="sg-event-meta">${tx(event.stage)}${event.tool ? ' · <code>' + esc(event.tool) + '</code>' : ''}${event.operation ? ' · <code>' + esc(event.operation) + '</code>' : ''}</div>
                    <small class="sg-event-reason">${tx('reason_' + event.reason)}${event.rule ? ' · <code>' + esc(event.rule) + '</code>' : ''}</small>
                </article>`).join('')}</div>`);
            }
            const reset = find('[data-sg-reset]');
            if (reset) reset.disabled = !filtersActive();
            find('[data-sg-prev]').disabled = !page || page.offset === 0;
            find('[data-sg-next]').disabled = !page || page.offset + page.limit >= page.total;
            find('[data-sg-range]').textContent = page?.total ? `${page.offset + 1}–${Math.min(page.offset + page.limit, page.total)} / ${page.total}` : '';
        }

        function refreshView() {
            const state = app.state;
            const live = state?.active;
            const phase = live?.phase || state?.outcome?.phase;
            for (const button of findAll('[data-sg-start]')) {
                const text = button.querySelector('[data-sg-start-label]');
                if (text) text.textContent = label(live ? 'stop' : 'start');
                const spinner = button.querySelector('[data-sg-spinner]');
                if (spinner) spinner.hidden = !(live || app.busy);
                button.disabled = app.busy || !state || (live ? live.phase === 'cancelling' : app.readonly || state.readonly);
                button.classList.toggle('is-live', !!live);
                button.setAttribute('aria-busy', String(app.busy));
            }
            const bar = find('[data-sg-statusbar]');
            const status = find('[data-sg-status]');
            const provider = state?.model ? `${label('agent_review')} · ${[state.provider, state.model].filter(Boolean).join(' / ')}` : '';
            let line;
            if (app.error) line = app.error;
            else if (live) {
                const parts = [label(phase || 'checking')];
                if (live.started_at) {
                    const took = elapsed(live.started_at);
                    parts.push(`${label('started')} ${timeOnly(live.started_at)}${took ? ' (' + took + ')' : ''}`);
                }
                if (live.automatic) parts.push(label('monitor'));
                if (provider && (!live.kind || live.kind === 'full')) parts.push(provider);
                line = parts.join(' · ');
            } else if (!state) line = t('desktop.loading');
            else {
                const outcome = state.outcome?.phase && state.outcome.phase !== 'completed' ? label(state.outcome.phase) : '';
                line = [outcome, provider || label('ready')].filter(Boolean).join(' · ');
            }
            if (status.textContent !== line) status.textContent = line;
            bar.dataset.state = app.error ? 'error' : live ? 'running' : state ? 'ready' : 'loading';
            find('[data-sg-progress]').hidden = !live;
            find('[data-sg-retry]').hidden = !app.error;
            bar.classList.toggle('sg-error', !!app.error);
            if (app.selected === 'overview') overview();
            if (app.selected === 'scan') scanReport();
            if (app.selected === 'guardian') eventRows();
            if (app.selected === 'monitor') monitor();
        }

        function visible() {
            return !document.hidden && host.isConnected && host.getClientRects().length > 0 &&
                !host.closest('.vd-window.vd-space-hidden, .vd-window.minimized, .vd-window.vd-minimized');
        }

        async function poll() {
            if (app.pending || app.control.signal.aborted) return;
            const revision = app.revision;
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
                const state = await request('/state', app.control.signal);
                if (revision !== app.revision || app.busy) return;
                app.state = state;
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

        function select(tab, focusTab = false) {
            app.selected = tab;
            for (const id of tabs) {
                body(id).hidden = id !== tab;
                const btn = find('[data-sg-tab="' + id + '"]');
                btn.setAttribute('aria-selected', String(id === tab));
                btn.tabIndex = id === tab ? 0 : -1;
                if (focusTab && id === tab) btn.focus();
            }
            refreshView();
            void poll();
        }

        async function activate(mutation = '') {
            if (!app.state || app.busy) return;
            const live = app.state.active;
            app.busy = true;
            app.revision++;
            if (!live && !mutation) select('scan');
            refreshView();
            try {
                const path = mutation || (live ? '/scans/' + encodeURIComponent(live.id) + '/cancel' : '/scans');
                await request(path, app.control.signal, 'POST');
                app.state = await request('/state', app.control.signal);
                app.readonly = app.state.readonly;
                app.error = '';
            } catch (error) {
                if (!app.control.signal.aborted) app.error = error.message === 'systemguard_scan_running' ? label('checking') : t('desktop.request_failed');
            } finally {
                app.revision++;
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

        function resetFilters() {
            find('[data-sg-source]').value = '';
            find('[data-sg-decision]').value = '';
            changePage(0);
        }

        const options = { signal: app.control.signal };
        host.addEventListener('click', event => {
            const button = event.target.closest('button');
            if (!button || button.disabled) return;
            const tab = button.dataset.sgTab || button.dataset.sgLink;
            if (tabs.includes(tab)) select(tab);
            if (button.hasAttribute('data-sg-start')) void activate();
            if (button.hasAttribute('data-sg-switch')) void activate('/monitor/' + (app.state.monitor.enabled ? 'disable' : 'enable'));
            if (button.hasAttribute('data-sg-radar')) void activate('/monitor/' + (app.state.monitor.radar ? 'radar-off' : 'radar-on'));
            if (button.dataset.sgAction) void activate('/monitor/' + button.dataset.sgAction + '/' + encodeURIComponent(button.dataset.id));
            if (button.dataset.sgGroup) {
                app.group = button.dataset.sgGroup;
                app.limit = 25;
                monitor();
            }
            if (button.hasAttribute('data-sg-more')) {
                app.limit += 25;
                monitor();
            }
            if (button.hasAttribute('data-sg-reset')) resetFilters();
            if (button.dataset.sgSeverity) {
                app.sevFilter = button.dataset.sgSeverity;
                renderFindings();
            }
            if (button.hasAttribute('data-sg-prev')) changePage(app.offset - app.page.limit);
            if (button.hasAttribute('data-sg-next')) changePage(app.offset + app.page.limit);
        }, options);
        find('[data-sg-tablist]').addEventListener('keydown', event => {
            if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
            event.preventDefault();
            const index = tabs.indexOf(app.selected);
            const next = event.key === 'Home' ? 0
                : event.key === 'End' ? tabs.length - 1
                    : (index + (event.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
            select(tabs[next], true);
        }, options);
        for (const field of ['[data-sg-source]', '[data-sg-decision]']) {
            find(field).addEventListener('change', () => changePage(0), options);
        }
        const socketFilter = find('[data-sg-socket-filter]');
        socketFilter.addEventListener('input', () => {
            app.socketQuery = socketFilter.value;
            renderSockets();
        }, options);
        socketFilter.addEventListener('keydown', event => {
            if (event.key !== 'Escape' || !socketFilter.value) return;
            socketFilter.value = '';
            app.socketQuery = '';
            renderSockets();
        }, options);
        find('[data-sg-retry]').addEventListener('click', () => void poll(), options);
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
