/* radar-inspector.js - Right-hand Device Dossier Inspector */
(function () {
    'use strict';

    const el = window.RadarUI.el;

    function buildSparkline(samples) {
        const W = 280;
        const H = 40;
        const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
        svg.setAttribute('class', 'rdr-sparkline-svg');
        const list = Array.isArray(samples) ? samples : [];
        const ok = list.filter(s => s && s.success && Number.isFinite(s.rtt_ms));
        if (!ok.length) return svg;
        const maxRtt = Math.max(1, ...ok.map(s => s.rtt_ms));
        const pts = list.map((s, i) => {
            const x = list.length > 1 ? (i / (list.length - 1)) * (W - 12) + 6 : W / 2;
            const y = s.success ? (H - 6 - (s.rtt_ms / maxRtt) * (H - 14)) : H - 3;
            return { x, y, success: !!s.success };
        });
        const polyPts = pts.filter(p => p.success).map(p => p.x.toFixed(1) + ',' + p.y.toFixed(1)).join(' ');
        if (polyPts) {
            const poly = document.createElementNS('http://www.w3.org/2000/svg', 'polyline');
            poly.setAttribute('fill', 'none');
            poly.setAttribute('stroke', '#10b981');
            poly.setAttribute('stroke-width', '2');
            poly.setAttribute('stroke-linejoin', 'round');
            poly.setAttribute('points', polyPts);
            svg.appendChild(poly);
        }
        pts.forEach(p => {
            const c = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
            c.setAttribute('cx', p.x.toFixed(1));
            c.setAttribute('cy', p.y.toFixed(1));
            c.setAttribute('r', p.success ? '2.8' : '2.4');
            c.setAttribute('fill', p.success ? '#34d399' : '#ef4444');
            svg.appendChild(c);
        });
        return svg;
    }

    function addKV(grid, label, value, mono) {
        if (value === undefined || value === null || value === '') return;
        grid.appendChild(el('div', 'rdr-kv-k', label));
        grid.appendChild(el('div', mono ? 'rdr-kv-v rdr-mono' : 'rdr-kv-v', value));
    }

    function renderInspector(container, app) {
        const Core = window.RadarCore;
        const tr = app.tr;
        const state = app.state;
        const actions = app.actions;
        const fmtMs = app.fmt.ms;
        const host = app.selectedHost();
        container.textContent = '';

        if (!host) {
            window.RadarOverview.render(container, app);
            return;
        }
        const hostKey = host.host_key || host.ip;
        const draft = actions.getDraft(hostKey) || {};

        const scroll = el('div', 'rdr-insp-scroll');

        // Hero Header
        const hero = el('div', 'rdr-insp-hero');
        const glyph = el('div', 'rdr-cat-glyph');
        glyph.innerHTML = Core.categorySvg(host.category, 18);
        glyph.style.color = Core.CATEGORY_COLORS[host.category] || '';
        hero.appendChild(glyph);

        const info = el('div', 'rdr-insp-hero-info');
        info.appendChild(el('div', 'rdr-insp-name', host.custom_label || host.display_name || host.ip));
        info.appendChild(el('div', 'rdr-insp-ip', host.ip + (host.mac ? ' · ' + host.mac : '')));
        const chips = el('div', 'rdr-card-meta');
        chips.style.marginTop = '5px';
        chips.appendChild(el('span', 'rdr-chip', app.catLabel(host.category)));
        if (host.is_self) chips.appendChild(el('span', 'rdr-chip rdr-chip-info', tr('self_badge')));
        if (host.is_gateway) chips.appendChild(el('span', 'rdr-chip rdr-chip-warn', tr('gateway_badge')));
        if (host.mac_randomized) chips.appendChild(el('span', 'rdr-chip rdr-chip-warn', tr('randomized_mac')));
        if (host.diff_status === 'new') chips.appendChild(el('span', 'rdr-chip rdr-chip-ok', tr('new_badge')));
        if (host.diff_status === 'changed') chips.appendChild(el('span', 'rdr-chip rdr-chip-info', tr('changed_badge')));
        if (host.diff_status === 'offline' || !host.reachable) chips.appendChild(el('span', 'rdr-chip rdr-chip-err', tr('offline_badge')));
        info.appendChild(chips);
        hero.appendChild(info);

        const closeBtn = el('button', 'rdr-btn rdr-btn-icon rdr-mobile-close', '×');
        closeBtn.type = 'button';
        closeBtn.setAttribute('aria-label', app.t('desktop.close') || '×');
        closeBtn.setAttribute('data-act', 'insp-close');
        closeBtn.addEventListener('click', () => actions.clearSelection());
        hero.appendChild(closeBtn);
        scroll.appendChild(hero);

        // Quick Actions
        const actBar = el('div', 'rdr-insp-actions');
        const webUrl = Core.firstWebUrl(host);
        if (webUrl) {
            const openBtn = el('button', 'rdr-btn rdr-btn-sm rdr-btn-primary', tr('action_open_web'));
            openBtn.type = 'button';
            openBtn.setAttribute('data-act', 'act-web');
            openBtn.addEventListener('click', () => actions.openWeb(host));
            actBar.appendChild(openBtn);
        }
        const probeBtn = el('button', 'rdr-btn rdr-btn-sm', tr('action_deep_probe'));
        probeBtn.type = 'button';
        probeBtn.disabled = state.readonly || state.probingIp === host.ip;
        probeBtn.setAttribute('data-act', 'act-probe');
        probeBtn.addEventListener('click', () => actions.deepProbe(host));
        actBar.appendChild(probeBtn);

        const pingBtn = el('button', 'rdr-btn rdr-btn-sm', tr('action_live_ping'));
        pingBtn.type = 'button';
        pingBtn.disabled = state.readonly || state.pingingIp === host.ip;
        pingBtn.setAttribute('data-act', 'act-ping');
        pingBtn.addEventListener('click', () => actions.livePing(host));
        actBar.appendChild(pingBtn);

        if (host.mac && !host.is_self) {
            const wolBtn = el('button', 'rdr-btn rdr-btn-sm', tr('action_wol'));
            wolBtn.type = 'button';
            wolBtn.disabled = state.readonly;
            wolBtn.setAttribute('data-act', 'act-wol');
            wolBtn.addEventListener('click', () => actions.wakeOnLan(host));
            actBar.appendChild(wolBtn);
        }

        if (Core.hasRemotePort(host)) {
            const qcBtn = el('button', 'rdr-btn rdr-btn-sm', tr('action_quick_connect'));
            qcBtn.type = 'button';
            qcBtn.setAttribute('data-act', 'act-quickconnect');
            qcBtn.addEventListener('click', () => actions.quickConnect(host));
            actBar.appendChild(qcBtn);
        }

        const invBtn = el('button', 'rdr-btn rdr-btn-sm', tr('action_import_inv'));
        invBtn.type = 'button';
        invBtn.disabled = state.readonly;
        invBtn.setAttribute('data-act', 'act-inventory');
        invBtn.addEventListener('click', () => actions.importInventory(host));
        actBar.appendChild(invBtn);

        const copyIpBtn = el('button', 'rdr-btn rdr-btn-sm', tr('action_copy_ip'));
        copyIpBtn.type = 'button';
        copyIpBtn.setAttribute('data-act', 'act-copy-ip');
        copyIpBtn.addEventListener('click', () => actions.copyText(host.ip));
        actBar.appendChild(copyIpBtn);

        const copyJsonBtn = el('button', 'rdr-btn rdr-btn-sm', tr('action_copy_json'));
        copyJsonBtn.type = 'button';
        copyJsonBtn.setAttribute('data-act', 'act-copy-json');
        copyJsonBtn.addEventListener('click', () => actions.copyText(JSON.stringify(host, null, 2)));
        actBar.appendChild(copyJsonBtn);
        scroll.appendChild(actBar);

        // Live Ping Sparkline (shown when ping report exists for this host)
        if (state.pingReport && state.pingReport.host === host.ip) {
            const sp = state.pingReport;
            const box = el('div', 'rdr-sparkline-box');
            const head = el('div', 'rdr-section-title');
            head.appendChild(el('span', '', tr('action_live_ping') + ' · ' + sp.received + '/' + sp.sent));
            head.appendChild(el('span', 'rdr-mono', fmtMs(sp.min_ms) + ' / ' + fmtMs(sp.avg_ms) + ' / ' + fmtMs(sp.max_ms) + ' ms'));
            box.appendChild(head);
            box.appendChild(buildSparkline(sp.samples));
            scroll.appendChild(box);
        } else if (state.pingingIp === host.ip) {
            scroll.appendChild(el('div', 'rdr-empty-inline', tr('ping_running', { ip: host.ip })));
        }

        // 4 ARIA Tabs
        const tabs = el('div', 'rdr-tabs');
        tabs.setAttribute('role', 'tablist');
        const tabDefs = [
            { id: 'overview', label: tr('tab_overview') },
            { id: 'ports', label: tr('tab_ports') + ' (' + ((host.ports || []).length) + ')' },
            { id: 'protocols', label: tr('tab_protocols') },
            { id: 'security', label: tr('tab_security') }
        ];
        const activeTab = state.inspectorTab || 'overview';
        tabDefs.forEach((td, idx) => {
            const b = el('button', 'rdr-tab' + (activeTab === td.id ? ' is-active' : ''), td.label);
            b.type = 'button';
            b.setAttribute('role', 'tab');
            b.setAttribute('aria-selected', activeTab === td.id ? 'true' : 'false');
            b.setAttribute('data-act', 'tab-' + td.id);
            b.addEventListener('click', () => actions.setInspectorTab(td.id));
            b.addEventListener('keydown', (ev) => {
                if (ev.key === 'ArrowRight' || ev.key === 'ArrowLeft') {
                    ev.preventDefault();
                    const nextIdx = (idx + (ev.key === 'ArrowRight' ? 1 : -1) + tabDefs.length) % tabDefs.length;
                    actions.setInspectorTab(tabDefs[nextIdx].id);
                }
            });
            tabs.appendChild(b);
        });

        container.appendChild(tabs);

        const body = el('div', '');
        body.style.display = 'flex';
        body.style.flexDirection = 'column';
        body.style.gap = '10px';
        body.setAttribute('role', 'tabpanel');

        if (activeTab === 'overview') {
            const metaCard = el('div', 'rdr-section-card');
            metaCard.appendChild(el('div', 'rdr-section-title', tr('tab_overview')));
            const kv = el('div', 'rdr-kv-grid');
            addKV(kv, tr('col_mac'), [host.mac, host.vendor].filter(Boolean).join(' · '), false);
            addKV(kv, tr('field_os'), host.os_guess || host.os_family, false);
            addKV(kv, tr('field_ttl'), host.ttl ? String(host.ttl) : '', true);
            if (host.rtt_avg_ms) {
                addKV(kv, tr('field_rtt'), fmtMs(host.rtt_min_ms) + ' / ' + fmtMs(host.rtt_avg_ms) + ' / ' + fmtMs(host.rtt_max_ms) + ' ms', true);
            }
            if (host.rtt_jitter_ms || host.packet_loss) {
                addKV(kv, tr('field_jitter'), fmtMs(host.rtt_jitter_ms) + ' ms · ' + Number(host.packet_loss || 0).toFixed(0) + '%', true);
            }
            if (host.ipv6s && host.ipv6s.length) addKV(kv, tr('field_ipv6'), host.ipv6s.join(', '), true);
            if (host.hostnames && host.hostnames.length) {
                addKV(kv, tr('field_hostnames'), host.hostnames.map(h => h.value + ' (' + h.source + ')').join(', '), false);
            }
            const eco = [];
            if (host.inventory_name) eco.push('Inventory: ' + host.inventory_name);
            if (host.infra_node_id) eco.push('Infra: ' + host.infra_node_id);
            if (host.fritz_interface) eco.push('FRITZ!Box: ' + host.fritz_interface);
            if (eco.length) addKV(kv, tr('field_ecosystem'), eco.join(' · '), false);
            metaCard.appendChild(kv);

            if (host.confidence) {
                const confWrap = el('div', '');
                confWrap.appendChild(el('div', 'rdr-kv-k', tr('field_confidence') + ': ' + host.confidence + '%'));
                const bar = el('div', 'rdr-conf-bar');
                const fill = el('div', 'rdr-conf-fill');
                fill.style.width = Math.max(0, Math.min(100, host.confidence)) + '%';
                bar.appendChild(fill);
                confWrap.appendChild(bar);
                metaCard.appendChild(confWrap);
            }
            if (host.evidence && host.evidence.length) {
                const evWrap = el('div', 'rdr-card-meta');
                host.evidence.forEach(ev => evWrap.appendChild(el('span', 'rdr-chip', ev)));
                metaCard.appendChild(evWrap);
            }
            body.appendChild(metaCard);

            // Inline Custom Label & Notes editor
            const editCard = el('div', 'rdr-section-card');
            const labelLbl = el('label', 'rdr-field-label', tr('label_custom'));
            const labelIn = el('input', 'rdr-input');
            labelIn.type = 'text';
            labelIn.value = draft.custom_label !== undefined ? draft.custom_label : (host.custom_label || '');
            labelIn.setAttribute('data-act', 'meta-label');
            labelIn.addEventListener('input', () => actions.setDraft(hostKey, { custom_label: labelIn.value }));
            labelIn.placeholder = tr('label_placeholder');
            labelIn.disabled = state.readonly;
            labelLbl.appendChild(labelIn);
            editCard.appendChild(labelLbl);

            const notesLbl = el('label', 'rdr-field-label', tr('notes_label'));
            const notesIn = el('textarea', 'rdr-textarea');
            notesIn.value = draft.notes !== undefined ? draft.notes : (host.notes || '');
            notesIn.setAttribute('data-act', 'meta-notes');
            notesIn.addEventListener('input', () => actions.setDraft(hostKey, { notes: notesIn.value }));
            notesIn.placeholder = tr('notes_placeholder');
            notesIn.disabled = state.readonly;
            notesLbl.appendChild(notesIn);
            editCard.appendChild(notesLbl);

            const trustLbl = el('label', 'rdr-checkbox-row');
            const trustCb = el('input');
            trustCb.type = 'checkbox';
            trustCb.checked = draft.trusted !== undefined ? !!draft.trusted : !!host.trusted;
            trustCb.setAttribute('data-act', 'meta-trusted');
            trustCb.addEventListener('change', () => actions.setDraft(hostKey, { trusted: trustCb.checked }));
            trustCb.disabled = state.readonly;
            trustLbl.appendChild(trustCb);
            trustLbl.appendChild(el('span', '', tr('trusted')));
            editCard.appendChild(trustLbl);

            const saveBtn = el('button', 'rdr-btn rdr-btn-sm rdr-btn-primary', tr('save_meta'));
            saveBtn.type = 'button';
            saveBtn.disabled = state.readonly;
            saveBtn.setAttribute('data-act', 'meta-save');
            saveBtn.addEventListener('click', () => actions.saveMeta(host, {
                mac: host.mac || '',
                ip: host.ip || '',
                custom_label: labelIn.value.trim(),
                notes: notesIn.value.trim(),
                trusted: trustCb.checked
            }));
            editCard.appendChild(saveBtn);
            body.appendChild(editCard);
        } else if (activeTab === 'ports') {
            const ports = host.ports || [];
            if (!ports.length) {
                body.appendChild(el('div', 'rdr-empty-inline', tr('no_ports')));
            } else {
                ports.forEach(p => {
                    const row = el('div', 'rdr-port-row');
                    const top = el('div', 'rdr-port-top');
                    const left = el('div', 'rdr-card-meta');
                    left.appendChild(el('span', 'rdr-chip rdr-chip-info rdr-chip-mono', p.port + '/' + (p.protocol || 'tcp')));
                    if (p.service) left.appendChild(el('span', 'rdr-chip', p.service));
                    if (p.product || p.version) left.appendChild(el('span', '', [p.product, p.version].filter(Boolean).join(' ')));
                    top.appendChild(left);
                    const pUrl = Core.safeWebUrl(host, p);
                    if (pUrl && (Core.WEB_PORTS.has(p.port) || p.http)) {
                        const openP = el('button', 'rdr-btn rdr-btn-sm', tr('action_open_web'));
                        openP.type = 'button';
                        openP.addEventListener('click', () => actions.openWeb(host, p));
                        top.appendChild(openP);
                    }
                    row.appendChild(top);
                    if (p.http) {
                        const httpLine = [p.http.status_code ? 'HTTP ' + p.http.status_code : '', p.http.title, p.http.app_name, p.http.server].filter(Boolean).join(' · ');
                        if (httpLine) row.appendChild(el('div', 'rdr-port-banner', httpLine));
                    }
                    if (p.tls) {
                        const tlsTags = el('div', 'rdr-card-meta');
                        if (p.tls.version) tlsTags.appendChild(el('span', 'rdr-chip rdr-chip-mono', p.tls.version));
                        if (p.tls.self_signed) tlsTags.appendChild(el('span', 'rdr-chip rdr-chip-warn', tr('tls_self_signed')));
                        if (p.tls.expired) tlsTags.appendChild(el('span', 'rdr-chip rdr-chip-err', tr('tls_expired')));
                        else if (p.tls.expiring_soon) tlsTags.appendChild(el('span', 'rdr-chip rdr-chip-warn', tr('tls_expiring')));
                        if (p.tls.subject_cn) tlsTags.appendChild(el('span', 'rdr-chip', p.tls.subject_cn));
                        row.appendChild(tlsTags);
                    }
                    if (p.banner) row.appendChild(el('div', 'rdr-port-banner', p.banner));
                    body.appendChild(row);
                });
            }
        } else if (activeTab === 'protocols') {
            let count = 0;
            if (host.mdns_services && host.mdns_services.length) {
                count++;
                const c = el('div', 'rdr-section-card');
                c.appendChild(el('div', 'rdr-section-title', tr('mdns_title')));
                host.mdns_services.forEach(m => {
                    c.appendChild(el('div', 'rdr-mono', (m.instance || '-') + ' · ' + m.service_type + (m.port ? ':' + m.port : '')));
                });
                body.appendChild(c);
            }
            if (host.upnp) {
                count++;
                const c = el('div', 'rdr-section-card');
                c.appendChild(el('div', 'rdr-section-title', tr('upnp_title')));
                const kv = el('div', 'rdr-kv-grid');
                addKV(kv, 'Name', host.upnp.friendly_name);
                addKV(kv, 'Maker', host.upnp.manufacturer);
                addKV(kv, 'Model', [host.upnp.model_name, host.upnp.model_number].filter(Boolean).join(' '));
                addKV(kv, 'Type', host.upnp.device_type, true);
                c.appendChild(kv);
                body.appendChild(c);
            }
            if (host.smb) {
                count++;
                const c = el('div', 'rdr-section-card');
                c.appendChild(el('div', 'rdr-section-title', tr('smb_title')));
                const kv = el('div', 'rdr-kv-grid');
                addKV(kv, 'Computer', host.smb.computer_name);
                addKV(kv, 'Domain', host.smb.domain_name);
                addKV(kv, 'OS', host.smb.os_version);
                addKV(kv, 'Dialect', host.smb.dialect, true);
                c.appendChild(kv);
                body.appendChild(c);
            }
            if (host.netbios) {
                count++;
                const c = el('div', 'rdr-section-card');
                c.appendChild(el('div', 'rdr-section-title', tr('netbios_title')));
                const kv = el('div', 'rdr-kv-grid');
                addKV(kv, 'Name', host.netbios.name);
                addKV(kv, 'Workgroup', host.netbios.workgroup);
                addKV(kv, 'MAC', host.netbios.mac, true);
                c.appendChild(kv);
                body.appendChild(c);
            }
            if (host.wsd) {
                count++;
                const c = el('div', 'rdr-section-card');
                c.appendChild(el('div', 'rdr-section-title', tr('wsd_title')));
                if (host.wsd.types) c.appendChild(el('div', 'rdr-mono', host.wsd.types.join(', ')));
                if (host.wsd.xaddrs) c.appendChild(el('div', 'rdr-mono', host.wsd.xaddrs.join(', ')));
                body.appendChild(c);
            }
            if (host.ntp) {
                count++;
                const c = el('div', 'rdr-section-card');
                c.appendChild(el('div', 'rdr-section-title', tr('ntp_title')));
                const kv = el('div', 'rdr-kv-grid');
                addKV(kv, 'Stratum', String(host.ntp.stratum || ''), true);
                addKV(kv, 'Version', String(host.ntp.version || ''), true);
                addKV(kv, 'Ref ID', host.ntp.ref_id, true);
                c.appendChild(kv);
                body.appendChild(c);
            }
            if (host.snmp) {
                count++;
                const c = el('div', 'rdr-section-card');
                c.appendChild(el('div', 'rdr-section-title', tr('snmp_title')));
                const kv = el('div', 'rdr-kv-grid');
                addKV(kv, 'sysName', host.snmp.sys_name);
                addKV(kv, 'sysDescr', host.snmp.sys_descr);
                addKV(kv, 'sysUpTime', host.snmp.sys_up_time, true);
                c.appendChild(kv);
                body.appendChild(c);
            }
            if (!count) body.appendChild(el('div', 'rdr-empty-inline', tr('no_protocols')));
        } else if (activeTab === 'security') {
            const notes = host.security_notes || [];
            if (!notes.length) {
                body.appendChild(el('div', 'rdr-empty-inline', tr('no_security')));
            } else {
                notes.forEach(n => {
                    const box = el('div', 'rdr-sec-note' + (n.severity === 'critical' ? ' is-critical' : n.severity === 'warning' ? ' is-warning' : ''));
                    box.appendChild(el('strong', '', n.title + (n.port ? ' (:' + n.port + ')' : '')));
                    box.appendChild(el('div', '', n.detail));
                    body.appendChild(box);
                });
            }
            const hist = el('div', 'rdr-section-card');
            hist.appendChild(el('div', 'rdr-section-title', tr('tab_security')));
            const kv = el('div', 'rdr-kv-grid');
            addKV(kv, tr('field_first_seen'), host.first_seen ? new Date(host.first_seen).toLocaleString() : '');
            addKV(kv, tr('field_last_seen'), host.last_seen ? new Date(host.last_seen).toLocaleString() : '');
            hist.appendChild(kv);
            if (host.diff_details && host.diff_details.length) {
                hist.appendChild(el('div', 'rdr-kv-k', tr('field_diff')));
                host.diff_details.forEach(d => hist.appendChild(el('div', 'rdr-mono', '• ' + d)));
            }
            body.appendChild(hist);
        }

        scroll.appendChild(body);
        container.appendChild(scroll);
    }

    window.RadarInspector = { renderInspector };
})();
