/* radar-inspector-tabs.js - the four tab bodies of the device dossier (overview, ports, protocols, security) */
(function () {
    'use strict';

    const UI = window.RadarUI;
    const el = UI.el;

    function util() { return window.RadarViews.util; }

    function dateOnly(v) {
        const d = new Date(v);
        if (Number.isNaN(d.getTime())) return '';
        try {
            return new Intl.DateTimeFormat(UI.uiLang(), { dateStyle: 'medium' }).format(d);
        } catch (_) {
            return d.toLocaleDateString();
        }
    }

    function card(titleText) {
        const c = el('section', 'rdr-section-card');
        if (titleText) c.appendChild(el('h3', 'rdr-section-title rdr-label', titleText));
        return c;
    }

    function addKV(grid, label, value, mono) {
        if (value === undefined || value === null || value === '') return;
        grid.appendChild(el('div', 'rdr-kv-k rdr-label', label));
        const v = el('div', 'rdr-kv-v' + (mono ? ' rdr-mono' : ''));
        if (value instanceof Node) v.appendChild(value); else v.textContent = String(value);
        grid.appendChild(v);
    }

    function emptyBlock(icon, title, text) {
        const box = el('div', 'rdr-empty rdr-vempty');
        box.appendChild(el('span', 'rdr-vempty-icon')).innerHTML = UI.icon(icon, 20);
        box.appendChild(el('div', 'rdr-empty-title', title));
        if (text) box.appendChild(el('div', 'rdr-empty-text', text));
        return box;
    }

    function counts(host) {
        const notes = host.security_notes || [];
        return {
            ports: (host.ports || []).length,
            security: notes.length,
            severity: window.RadarCore.highestSeverity(host)
        };
    }

    // ---------- overview ----------

    function renderOverview(body, host, app) {
        const tr = app.tr;
        const fmtMs = app.fmt.ms;

        const idCard = card(tr('sec_identity'));
        const kv = el('div', 'rdr-kv-grid');
        addKV(kv, tr('field_vendor'), host.vendor);
        addKV(kv, tr('col_category'), app.catLabel(host.category));
        addKV(kv, tr('field_os'), host.os_guess || host.os_family);
        addKV(kv, tr('field_ttl'), host.ttl ? String(host.ttl) : '', true);
        if (host.rtt_avg_ms) {
            addKV(kv, tr('field_rtt'), fmtMs(host.rtt_min_ms) + ' / ' + fmtMs(host.rtt_avg_ms) + ' / ' + fmtMs(host.rtt_max_ms) + ' ms', true);
        }
        if (host.rtt_jitter_ms || host.packet_loss) {
            addKV(kv, tr('field_jitter'), fmtMs(host.rtt_jitter_ms) + ' ms · ' + Number(host.packet_loss || 0).toFixed(0) + ' %', true);
        }
        if (host.ipv6s && host.ipv6s.length) {
            const box = el('div', 'rdr-kv-list');
            host.ipv6s.forEach(a => box.appendChild(el('div', 'rdr-mono', a)));
            addKV(kv, tr('field_ipv6'), box);
        }
        if (host.hostnames && host.hostnames.length) {
            const box = el('div', 'rdr-kv-list');
            host.hostnames.forEach(h => {
                const line = el('div', 'rdr-kv-line');
                line.appendChild(el('span', '', h.value));
                if (h.source) line.appendChild(el('span', 'rdr-kv-src', app.srcLabel(h.source)));
                box.appendChild(line);
            });
            addKV(kv, tr('field_hostnames'), box);
        }
        addKV(kv, tr('field_inventory'), host.inventory_name);
        addKV(kv, tr('field_infra'), host.infra_node_id, true);
        addKV(kv, 'FRITZ!Box', host.fritz_interface);
        idCard.appendChild(kv);

        if (host.confidence) {
            const pct = Math.max(0, Math.min(100, Number(host.confidence) || 0));
            const row = el('div', 'rdr-meter-row');
            const head = el('div', 'rdr-meter-head');
            head.appendChild(el('span', 'rdr-label', tr('field_confidence')));
            head.appendChild(el('span', 'rdr-mono rdr-meter-num', pct + ' / 100'));
            row.appendChild(head);
            const meter = el('div', 'rdr-meter');
            meter.setAttribute('role', 'meter');
            meter.setAttribute('aria-valuemin', '0');
            meter.setAttribute('aria-valuemax', '100');
            meter.setAttribute('aria-valuenow', String(pct));
            meter.setAttribute('aria-label', tr('field_confidence'));
            const fill = el('div', 'rdr-meter-fill');
            fill.style.width = pct + '%';
            meter.appendChild(fill);
            row.appendChild(meter);
            idCard.appendChild(row);
        }
        body.appendChild(idCard);

        // Detected by: discovery sources first, then evidence, without duplicates.
        const labels = [];
        (host.discovery_sources || []).concat(host.evidence || []).forEach(id => {
            let l = app.srcLabel(id);
            if (l === id) l = String(id).replace(/_/g, ' ');
            if (l && labels.indexOf(l) < 0) labels.push(l);
        });
        if (labels.length) {
            const det = card(tr('sec_detected_by'));
            const chips = el('div', 'rdr-chip-row');
            labels.forEach(l => chips.appendChild(util().chip('rdr-chip-src', l)));
            det.appendChild(chips);
            body.appendChild(det);
        }

        body.appendChild(buildMetaCard(host, app));
    }

    function buildMetaCard(host, app) {
        const tr = app.tr;
        const state = app.state;
        const actions = app.actions;
        const key = window.RadarCore.hostKey(host);
        const draft = actions.getDraft(key) || {};
        const c = card(tr('sec_your_notes'));
        c.classList.add('rdr-meta');

        const f1 = el('label', 'rdr-meta-field');
        f1.appendChild(el('span', 'rdr-label', tr('label_custom')));
        const labelIn = el('input', 'rdr-input');
        labelIn.type = 'text';
        labelIn.value = draft.custom_label !== undefined ? draft.custom_label : (host.custom_label || '');
        labelIn.placeholder = tr('label_placeholder');
        labelIn.disabled = !!state.readonly;
        labelIn.setAttribute('data-act', 'meta-label');
        f1.appendChild(labelIn);
        c.appendChild(f1);

        const f2 = el('label', 'rdr-meta-field');
        f2.appendChild(el('span', 'rdr-label', tr('notes_label')));
        const notesIn = el('textarea', 'rdr-textarea');
        notesIn.value = draft.notes !== undefined ? draft.notes : (host.notes || '');
        notesIn.placeholder = tr('notes_placeholder');
        notesIn.disabled = !!state.readonly;
        notesIn.rows = 3;
        notesIn.setAttribute('data-act', 'meta-notes');
        f2.appendChild(notesIn);
        c.appendChild(f2);

        const sw = el('label', 'rdr-switch');
        const cb = el('input');
        cb.type = 'checkbox';
        cb.setAttribute('role', 'switch');
        cb.checked = draft.trusted !== undefined ? !!draft.trusted : !!host.trusted;
        cb.disabled = !!state.readonly;
        cb.setAttribute('data-act', 'meta-trusted');
        sw.appendChild(cb);
        sw.appendChild(el('span', 'rdr-switch-track'));
        sw.appendChild(el('span', 'rdr-switch-text', tr('trusted')));
        c.appendChild(sw);

        const foot = el('div', 'rdr-meta-foot');
        const saveBtn = el('button', 'rdr-btn rdr-btn-sm rdr-btn-primary');
        saveBtn.type = 'button';
        saveBtn.setAttribute('data-act', 'meta-save');
        if (state.readonly) saveBtn.title = tr('readonly_title');
        // short-lived "saved" feedback (app.state.ui.savedFlash survives the re-render that saveMeta triggers; one per window)
        const ui = state.ui;
        const flashing = !!(ui.savedFlash && ui.savedFlash.key === key && ui.savedFlash.until > Date.now());

        const current = () => ({ custom_label: labelIn.value.trim(), notes: notesIn.value.trim(), trusted: cb.checked });
        const isDirty = () => {
            const cur = current();
            return cur.custom_label !== (host.custom_label || '') || cur.notes !== String(host.notes || '').trim() || cur.trusted !== !!host.trusted;
        };
        const paint = () => {
            saveBtn.textContent = '';
            if (flashing && !isDirty()) {
                saveBtn.appendChild(UI.iconEl('check', 13));
                saveBtn.appendChild(el('span', '', tr('meta_saved_short')));
                saveBtn.classList.add('is-saved');
            } else {
                saveBtn.appendChild(el('span', '', tr('save_meta')));
                saveBtn.classList.remove('is-saved');
            }
            saveBtn.disabled = !!state.readonly || !isDirty();
        };
        labelIn.addEventListener('input', () => { actions.setDraft(key, { custom_label: labelIn.value }); paint(); });
        notesIn.addEventListener('input', () => { actions.setDraft(key, { notes: notesIn.value }); paint(); });
        cb.addEventListener('change', () => { actions.setDraft(key, { trusted: cb.checked }); paint(); });
        saveBtn.addEventListener('click', () => {
            const cur = current();
            const p = actions.saveMeta(host, { mac: host.mac || '', ip: host.ip || '', custom_label: cur.custom_label, notes: cur.notes, trusted: cur.trusted });
            Promise.resolve(p).then(() => {
                if (app.isDisposed() || actions.getDraft(key)) return;
                ui.savedFlash = { key, until: Date.now() + 1800 };
                app.refresh.inspector();
                setTimeout(() => {
                    if (ui.savedFlash && ui.savedFlash.key === key && !app.isDisposed()) {
                        ui.savedFlash = null;
                        app.refresh.inspector();
                    }
                }, 1850);
            });
        });
        paint();
        foot.appendChild(saveBtn);
        c.appendChild(foot);
        return c;
    }

    // ---------- ports ----------

    function renderPorts(body, host, app) {
        const tr = app.tr;
        const Core = window.RadarCore;
        const ports = host.ports || [];
        if (!ports.length) {
            body.appendChild(emptyBlock('plug', tr('no_ports_title'), tr('no_ports')));
            return;
        }
        ports.forEach(p => {
            const row = el('div', 'rdr-port-row');
            const top = el('div', 'rdr-port-top');
            top.appendChild(el('span', 'rdr-port-num', String(p.port)));
            const meta = el('div', 'rdr-port-meta');
            const l1 = el('div', 'rdr-port-line');
            l1.appendChild(el('span', 'rdr-mono rdr-port-proto', p.protocol || 'tcp'));
            if (p.service) l1.appendChild(el('span', 'rdr-port-svc', p.service));
            meta.appendChild(l1);
            const prod = [p.product, p.version].filter(Boolean).join(' ');
            if (prod) meta.appendChild(el('div', 'rdr-port-prod', prod)).title = prod;
            top.appendChild(meta);
            top.appendChild(util().chip('rdr-chip-ok', tr('port_state_open')));
            const pUrl = Core.safeWebUrl(host, p);
            if (pUrl && (Core.WEB_PORTS.has(p.port) || p.http)) {
                const b = el('button', 'rdr-btn rdr-btn-sm rdr-port-open');
                b.type = 'button';
                b.setAttribute('data-act', 'port-open-' + p.port);
                b.title = tr('action_open_web');
                b.appendChild(UI.iconEl('external', 12));
                b.appendChild(el('span', '', tr('open_short')));
                b.addEventListener('click', () => app.actions.openWeb(host, p));
                top.appendChild(b);
            }
            row.appendChild(top);

            if (p.http) {
                const line = el('div', 'rdr-port-http');
                if (p.http.status_code) line.appendChild(util().chip('rdr-chip-mono', 'HTTP ' + p.http.status_code));
                const txt = [p.http.title, p.http.app_name, p.http.server].filter(Boolean).join(' · ');
                if (txt) line.appendChild(el('span', 'rdr-port-httptext', txt)).title = txt;
                if (line.childNodes.length) row.appendChild(line);
            }
            if (p.tls) {
                const t = el('div', 'rdr-chip-row');
                if (p.tls.version) t.appendChild(util().chip('rdr-chip-mono', p.tls.version, 'shield-check'));
                if (p.tls.subject_cn) t.appendChild(util().chip('rdr-chip-mono', 'CN ' + p.tls.subject_cn));
                if (p.tls.not_after && !String(p.tls.not_after).startsWith('0001')) t.appendChild(util().chip('', tr('tls_until', { date: dateOnly(p.tls.not_after) })));
                if (p.tls.self_signed) t.appendChild(util().chip('rdr-chip-warn', tr('tls_self_signed'), 'alert-triangle'));
                if (p.tls.expired) t.appendChild(util().chip('rdr-chip-err', tr('tls_expired'), 'alert-octagon'));
                else if (p.tls.expiring_soon) t.appendChild(util().chip('rdr-chip-warn', tr('tls_expiring'), 'alert-triangle'));
                row.appendChild(t);
            }
            if (p.banner) {
                const bn = el('div', 'rdr-port-banner', p.banner);
                bn.title = p.banner;
                row.appendChild(bn);
            }
            body.appendChild(row);
        });
    }

    // ---------- protocols ----------

    function renderProtocols(body, host, app) {
        const tr = app.tr;
        let count = 0;
        const section = (title) => { count++; const c = card(title); body.appendChild(c); return c; };
        const kvSection = (title, fill) => {
            const c = section(title);
            const kv = el('div', 'rdr-kv-grid');
            fill(kv);
            c.appendChild(kv);
        };

        if (host.mdns_services && host.mdns_services.length) {
            const c = section(tr('mdns_title'));
            host.mdns_services.forEach(m => {
                const line = el('div', 'rdr-proto-line');
                line.appendChild(el('span', 'rdr-proto-name', m.instance || '—'));
                line.appendChild(el('span', 'rdr-mono rdr-proto-type', m.service_type + (m.port ? ':' + m.port : '')));
                c.appendChild(line);
            });
        }
        if (host.upnp) {
            kvSection(tr('upnp_title'), kv => {
                addKV(kv, tr('field_name'), host.upnp.friendly_name);
                addKV(kv, tr('field_maker'), host.upnp.manufacturer);
                addKV(kv, tr('field_model'), [host.upnp.model_name, host.upnp.model_number].filter(Boolean).join(' '));
                addKV(kv, tr('field_type'), host.upnp.device_type, true);
            });
        }
        if (host.smb) {
            kvSection(tr('smb_title'), kv => {
                addKV(kv, tr('field_computer'), host.smb.computer_name);
                addKV(kv, tr('field_domain'), host.smb.domain_name);
                addKV(kv, tr('field_os_short'), host.smb.os_version);
                addKV(kv, tr('field_dialect'), host.smb.dialect, true);
            });
        }
        if (host.netbios) {
            kvSection(tr('netbios_title'), kv => {
                addKV(kv, tr('field_name'), host.netbios.name);
                addKV(kv, tr('field_workgroup'), host.netbios.workgroup);
                addKV(kv, tr('field_mac'), host.netbios.mac, true);
            });
        }
        if (host.wsd) {
            kvSection(tr('wsd_title'), kv => {
                if (host.wsd.types && host.wsd.types.length) addKV(kv, tr('field_type'), host.wsd.types.join(', '), true);
                if (host.wsd.xaddrs && host.wsd.xaddrs.length) addKV(kv, tr('field_address'), host.wsd.xaddrs.join(', '), true);
            });
        }
        if (host.ntp) {
            kvSection(tr('ntp_title'), kv => {
                addKV(kv, tr('field_stratum'), String(host.ntp.stratum || ''), true);
                addKV(kv, tr('field_version'), String(host.ntp.version || ''), true);
                addKV(kv, tr('field_refid'), host.ntp.ref_id, true);
            });
        }
        if (host.snmp) {
            kvSection(tr('snmp_title'), kv => {
                addKV(kv, tr('field_sysname'), host.snmp.sys_name);
                addKV(kv, tr('field_sysdescr'), host.snmp.sys_descr);
                addKV(kv, tr('field_uptime'), host.snmp.sys_up_time, true);
            });
        }
        if (!count) body.appendChild(emptyBlock('layers', tr('no_protocols_title'), tr('no_protocols')));
    }

    // ---------- security ----------

    function renderSecurity(body, host, app) {
        const tr = app.tr;
        const notes = (host.security_notes || []).slice().sort((a, b) => util().sevRank(b.severity) - util().sevRank(a.severity));
        if (!notes.length) {
            body.appendChild(emptyBlock('shield-check', tr('no_security_title'), tr('no_security')));
        } else {
            const list = el('div', 'rdr-sec-list');
            notes.forEach(n => {
                const sev = n.severity === 'critical' ? 'critical' : (n.severity === 'warning' ? 'warning' : 'info');
                const box = el('div', 'rdr-sec-note is-' + sev);
                const ic = UI.iconEl(util().sevIcon(sev), 16);
                ic.classList.add('rdr-sec-icon');
                ic.title = sev === 'critical' ? tr('sev_critical') : (sev === 'warning' ? tr('sev_warning') : tr('sev_info'));
                box.appendChild(ic);
                const txt = el('div', 'rdr-sec-body');
                txt.appendChild(el('div', 'rdr-sec-title', app.noteTitle(n)));
                const detail = app.noteDetail(n);
                if (detail) txt.appendChild(el('div', 'rdr-sec-detail', detail));
                box.appendChild(txt);
                if (n.port) box.appendChild(util().chip('rdr-chip-mono', ':' + n.port));
                list.appendChild(box);
            });
            body.appendChild(list);
        }
        const hist = card(tr('sec_history'));
        const kv = el('div', 'rdr-kv-grid');
        addKV(kv, tr('field_first_seen'), host.first_seen ? app.fmt.dateTime(host.first_seen) : '');
        addKV(kv, tr('field_last_seen'), host.last_seen ? app.fmt.dateTime(host.last_seen) : '');
        if (kv.childNodes.length) hist.appendChild(kv);
        if (host.diff_details && host.diff_details.length) {
            hist.appendChild(el('div', 'rdr-label rdr-diff-title', tr('field_diff')));
            const ul = el('ul', 'rdr-diff-list');
            host.diff_details.forEach(d => ul.appendChild(el('li', '', d)));
            hist.appendChild(ul);
        }
        if (hist.querySelector('.rdr-kv-grid, .rdr-diff-list')) body.appendChild(hist);
    }

    function render(tabId, body, host, app) {
        if (tabId === 'ports') renderPorts(body, host, app);
        else if (tabId === 'protocols') renderProtocols(body, host, app);
        else if (tabId === 'security') renderSecurity(body, host, app);
        else renderOverview(body, host, app);
    }

    window.RadarInspectorTabs = { render, counts };
})();
