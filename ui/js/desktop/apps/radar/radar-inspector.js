/* radar-inspector.js - Right-hand device dossier: header, actions, live ping panel, tab strip (tab bodies live in radar-inspector-tabs.js) */
(function () {
    'use strict';

    const UI = window.RadarUI;
    const el = UI.el;
    const SVGNS = 'http://www.w3.org/2000/svg';

    // State that must survive the frequent re-renders of the dossier lives on the window instance: app.state.ui
    // {pendingFocus, pointerTab (the last tab change came from a mouse/touch press: no focus ring after a click), copied, wolSent}.

    function svgEl(name, attrs) {
        const n = document.createElementNS(SVGNS, name);
        Object.keys(attrs || {}).forEach(k => n.setAttribute(k, String(attrs[k])));
        return n;
    }

    // Area sparkline: accent line + dots, lost samples are drawn as an x on the baseline (not colour only).
    function buildSparkline(samples) {
        const W = 300;
        const H = 60;
        const padX = 8;
        const base = H - 8;
        const svg = svgEl('svg', { viewBox: '0 0 ' + W + ' ' + H, class: 'rdr-sparkline-svg', role: 'img', preserveAspectRatio: 'xMidYMid meet' });
        const list = Array.isArray(samples) ? samples : [];
        if (!list.length) return svg;
        const okRtts = list.filter(s => s && s.success && Number.isFinite(s.rtt_ms)).map(s => s.rtt_ms);
        const maxRtt = Math.max(1, ...okRtts);
        const x = (i) => (list.length > 1 ? padX + (i / (list.length - 1)) * (W - padX * 2) : W / 2);
        const y = (s) => base - (s.rtt_ms / maxRtt) * (H - 22);
        [0.33, 0.66].forEach(f => svg.appendChild(svgEl('line', { x1: padX, x2: W - padX, y1: (base - f * (H - 22)).toFixed(1), y2: (base - f * (H - 22)).toFixed(1), class: 'rdr-spark-grid' })));
        svg.appendChild(svgEl('line', { x1: padX, x2: W - padX, y1: base, y2: base, class: 'rdr-spark-base' }));
        const ok = [];
        list.forEach((s, i) => { if (s && s.success && Number.isFinite(s.rtt_ms)) ok.push({ x: x(i), y: y(s) }); });
        if (ok.length > 1) {
            const line = ok.map((p, i) => (i ? 'L' : 'M') + p.x.toFixed(1) + ' ' + p.y.toFixed(1)).join(' ');
            svg.appendChild(svgEl('path', { d: line + ' L' + ok[ok.length - 1].x.toFixed(1) + ' ' + base + ' L' + ok[0].x.toFixed(1) + ' ' + base + ' Z', class: 'rdr-spark-area' }));
            svg.appendChild(svgEl('path', { d: line, class: 'rdr-spark-line', fill: 'none' }));
        }
        list.forEach((s, i) => {
            if (s && s.success && Number.isFinite(s.rtt_ms)) {
                svg.appendChild(svgEl('circle', { cx: x(i).toFixed(1), cy: y(s).toFixed(1), r: 2.6, class: 'rdr-spark-dot' }));
            } else {
                const cx = x(i);
                svg.appendChild(svgEl('path', { d: 'M' + (cx - 3).toFixed(1) + ' ' + (base - 3) + 'L' + (cx + 3).toFixed(1) + ' ' + (base + 3) + 'M' + (cx + 3).toFixed(1) + ' ' + (base - 3) + 'L' + (cx - 3).toFixed(1) + ' ' + (base + 3), class: 'rdr-spark-lost' }));
            }
        });
        return svg;
    }

    function iconBtn(cls, icon, label, act, size) {
        const b = el('button', cls);
        b.type = 'button';
        b.setAttribute('aria-label', label);
        b.title = label;
        if (act) b.setAttribute('data-act', act);
        b.appendChild(UI.iconEl(icon, size || 14));
        return b;
    }

    function paintCopied(container, ui) {
        const copied = ui.copied;
        const now = Date.now();
        [['ip', 'copy-ip'], ['mac', 'copy-mac']].forEach(([kind, act]) => {
            const b = container.querySelector('[data-act="' + act + '"]');
            if (!b) return;
            const on = copied.kind === kind && copied.until > now;
            b.classList.toggle('is-copied', on);
            b.innerHTML = UI.icon(on ? 'check' : 'copy', 13);
        });
    }

    // ---------- header band ----------

    function buildHead(host, app, container) {
        const util = window.RadarViews.util;
        const tr = app.tr;
        const offline = util.isOffline(host);
        const head = el('header', 'rdr-insp-head');
        head.style.setProperty('--rdr-cat', util.color(host.category));

        const top = el('div', 'rdr-insp-top');
        const wrap = el('span', 'rdr-glyph-wrap is-lg');
        wrap.appendChild(util.glyph(host.category, 22, 'rdr-glyph is-lg'));
        wrap.appendChild(util.dot(offline));
        top.appendChild(wrap);

        const info = el('div', 'rdr-insp-hero-info');
        const name = el('h2', 'rdr-insp-name', util.hostName(host));
        name.title = util.hostName(host);
        info.appendChild(name);
        const addrs = el('div', 'rdr-ident-list');
        const addrRow = (text, act, label) => {
            const row = el('div', 'rdr-ident-row');
            row.appendChild(el('span', 'rdr-mono rdr-ident', text));
            const b = iconBtn('rdr-btn rdr-btn-ghost rdr-btn-icon rdr-copy-btn', 'copy', label, act, 13);
            b.addEventListener('click', () => {
                app.actions.copyText(text);
                app.state.ui.copied = { kind: act === 'copy-ip' ? 'ip' : 'mac', until: Date.now() + 1200 };
                paintCopied(container, app.state.ui);
                setTimeout(() => { if (!app.isDisposed()) paintCopied(container, app.state.ui); }, 1250);
            });
            row.appendChild(b);
            addrs.appendChild(row);
        };
        addrRow(host.ip, 'copy-ip', tr('copy_ip_title'));
        if (host.mac) addrRow(host.mac, 'copy-mac', tr('copy_mac_title'));
        info.appendChild(addrs);
        top.appendChild(info);

        const close = iconBtn('rdr-btn rdr-btn-ghost rdr-btn-icon rdr-insp-close', 'close', tr('close_dossier'), 'insp-close', 15);
        close.addEventListener('click', () => app.actions.clearSelection());
        top.appendChild(close);
        head.appendChild(top);

        // Reachability line
        const status = el('div', 'rdr-insp-status' + (offline ? ' is-off' : ' is-on'));
        status.appendChild(util.dot(offline));
        const parts = [];
        if (offline) {
            parts.push(tr('status_offline_line'));
        } else {
            parts.push(tr('status_online'));
            if (host.rtt_avg_ms) parts.push(UI.fmtMs(host.rtt_avg_ms) + ' ms');
        }
        const nSrc = (host.discovery_sources || []).length;
        if (nSrc) parts.push(tr('sources_n', { count: nSrc }));
        status.appendChild(el('span', 'rdr-insp-status-text', parts.join(' · ')));
        head.appendChild(status);

        // State chips
        const chips = el('div', 'rdr-chip-row');
        chips.appendChild(util.chip('rdr-chip-cat', app.catLabel(host.category)));
        if (host.is_self) chips.appendChild(util.chip('rdr-chip-info', tr('self_badge')));
        if (host.is_gateway) chips.appendChild(util.chip('', tr('gateway_badge'), 'network'));
        if (host.mac_randomized) chips.appendChild(util.chip('rdr-chip-warn', tr('randomized_mac')));
        if (host.diff_status === 'new') chips.appendChild(util.chip('rdr-chip-ok', tr('new_badge')));
        if (host.diff_status === 'changed') chips.appendChild(util.chip('rdr-chip-info', tr('changed_badge')));
        if (offline) chips.appendChild(util.chip('rdr-chip-err', tr('offline_badge')));
        if (host.trusted) chips.appendChild(util.chip('rdr-chip-ok', tr('trusted_badge'), 'shield-check'));
        const al = util.alertChip(host, tr, app.noteTitle);
        if (al) chips.appendChild(al);
        head.appendChild(chips);
        return head;
    }

    // ---------- actions ----------

    function actBtn(icon, label, act, onClick, opts) {
        const o = opts || {};
        const b = el('button', 'rdr-btn rdr-btn-sm rdr-act' + (o.primary ? ' rdr-btn-primary rdr-act-primary' : ''));
        b.type = 'button';
        b.setAttribute('data-act', act);
        if (o.busy) {
            const sp = el('span', 'rdr-spinner');
            sp.setAttribute('aria-hidden', 'true');
            b.appendChild(sp);
        } else if (icon) {
            b.appendChild(UI.iconEl(icon, 14));
        }
        b.appendChild(el('span', 'rdr-act-label', label));
        if (o.title) b.title = o.title;
        b.disabled = !!o.disabled || !!o.busy;
        if (onClick) b.addEventListener('click', onClick);
        return b;
    }

    function buildActions(host, app) {
        const Core = window.RadarCore;
        const tr = app.tr;
        const st = app.state;
        const actions = app.actions;
        const ro = !!st.readonly;
        const roTitle = ro ? tr('readonly_title') : '';
        const wrap = el('div', 'rdr-insp-actions');

        if (Core.firstWebUrl(host)) {
            wrap.appendChild(actBtn('external', tr('action_open_web'), 'act-web', () => actions.openWeb(host), { primary: true }));
        }
        const grid = el('div', 'rdr-act-grid');
        grid.appendChild(actBtn('radar', tr('action_deep_probe'), 'act-probe', () => actions.deepProbe(host), { disabled: ro, title: roTitle, busy: st.probingIp === host.ip }));
        grid.appendChild(actBtn('activity', tr('action_live_ping'), 'act-ping', () => actions.livePing(host), { disabled: ro, title: roTitle, busy: st.pingingIp === host.ip }));
        const watched = st.monitoredHosts.has(Core.hostKey(host));
        const watchLabel = watched ? tr('mon_edit') : tr('mon_watch');
        grid.appendChild(actBtn('shield-check', watchLabel, 'act-monitor', () => actions.monitorHost(host), { disabled: ro, title: roTitle || watchLabel }));
        if (host.mac && !host.is_self) {
            const sent = st.ui.wolSent.ip === host.ip && st.ui.wolSent.until > Date.now();
            const b = actBtn(sent ? 'check' : 'power', sent ? tr('wol_sent') : tr('action_wol'), 'act-wol', () => {
                Promise.resolve(actions.wakeOnLan(host)).then((res) => {
                    if (res !== true || app.isDisposed()) return;
                    st.ui.wolSent = { ip: host.ip, until: Date.now() + 2500 };
                    app.refresh.inspector();
                    setTimeout(() => { if (!app.isDisposed()) app.refresh.inspector(); }, 2600);
                });
            }, { disabled: ro, title: roTitle });
            if (sent) b.classList.add('is-done');
            grid.appendChild(b);
        }
        if (Core.hasRemotePort(host)) grid.appendChild(actBtn('plug', tr('action_quick_connect'), 'act-quickconnect', () => actions.quickConnect(host)));
        grid.appendChild(actBtn('box-in', tr('action_import_inv'), 'act-inventory', () => actions.importInventory(host), { disabled: ro, title: roTitle }));

        // "More" menu: copy helpers
        const anchor = el('div', 'rdr-popover-anchor rdr-act-more');
        const trigger = actBtn('more', tr('act_more'), 'act-more', null, {});
        trigger.setAttribute('aria-haspopup', 'menu');
        const menu = el('div', 'rdr-popover rdr-act-menu');
        menu.setAttribute('role', 'menu');
        const item = (act, label, text) => {
            const b = el('button', 'rdr-menu-item');
            b.type = 'button';
            b.setAttribute('role', 'menuitem');
            b.setAttribute('data-act', act);
            b.appendChild(UI.iconEl('copy', 14));
            b.appendChild(el('span', '', label));
            b.addEventListener('click', () => { pop.close(true); actions.copyText(text); });
            menu.appendChild(b);
        };
        item('act-copy-ip', tr('action_copy_ip'), host.ip);
        if (host.mac) item('act-copy-mac', tr('action_copy_mac'), host.mac);
        item('act-copy-json', tr('action_copy_json'), JSON.stringify(host, null, 2));
        menu.addEventListener('keydown', (ev) => {
            if (ev.key !== 'ArrowDown' && ev.key !== 'ArrowUp') return;
            const items = Array.from(menu.querySelectorAll('.rdr-menu-item'));
            const i = items.indexOf(document.activeElement);
            ev.preventDefault();
            items[(i + (ev.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length].focus();
        });
        anchor.appendChild(trigger);
        anchor.appendChild(menu);
        const pop = UI.popover({
            trigger, panel: menu, root: app.root,
            onOpen: () => { const f = menu.querySelector('.rdr-menu-item'); if (f) f.focus(); }
        });
        grid.appendChild(anchor);
        wrap.appendChild(grid);
        wrap.__pop = pop;
        return wrap;
    }

    // ---------- live ping panel ----------

    function statCell(label, value) {
        const c = el('div', 'rdr-ping-stat');
        c.appendChild(el('span', 'rdr-label', label));
        c.appendChild(el('span', 'rdr-mono rdr-ping-val', value));
        return c;
    }

    function buildPing(host, app) {
        const tr = app.tr;
        const st = app.state;
        const running = st.pingingIp === host.ip;
        const rep = st.pingReport && st.pingReport.host === host.ip ? st.pingReport : null;
        if (!running && !rep) return null;
        const box = el('section', 'rdr-ping');
        const head = el('div', 'rdr-ping-head');
        head.appendChild(el('span', 'rdr-label', tr('action_live_ping')));
        if (rep && !running) head.appendChild(el('span', 'rdr-mono rdr-ping-sum', tr('ping_summary', { received: rep.received, sent: rep.sent })));
        box.appendChild(head);
        if (running) {
            const run = el('div', 'rdr-ping-run');
            const sp = el('span', 'rdr-spinner');
            sp.setAttribute('aria-hidden', 'true');
            run.appendChild(sp);
            run.appendChild(el('span', 'rdr-mono', tr('ping_running', { ip: host.ip })));
            box.appendChild(run);
            box.appendChild(el('div', 'rdr-ping-progress'));
            return box;
        }
        const svg = buildSparkline(rep.samples);
        svg.setAttribute('aria-label', tr('action_live_ping') + ' ' + rep.received + '/' + rep.sent);
        box.appendChild(svg);
        const f = app.fmt.ms;
        const stats = el('div', 'rdr-ping-stats');
        stats.appendChild(statCell(tr('ping_min'), rep.received ? f(rep.min_ms) : '—'));
        stats.appendChild(statCell(tr('ping_avg'), rep.received ? f(rep.avg_ms) : '—'));
        stats.appendChild(statCell(tr('ping_max'), rep.received ? f(rep.max_ms) : '—'));
        stats.appendChild(statCell(tr('ping_jitter'), rep.received ? f(rep.jitter_ms) : '—'));
        stats.appendChild(statCell(tr('ping_loss'), Number(rep.packet_loss || 0).toFixed(0) + ' %'));
        box.appendChild(stats);
        return box;
    }

    // ---------- tab strip ----------

    function tabDefs(host, app) {
        const tr = app.tr;
        const c = window.RadarInspectorTabs.counts(host);
        const sevCls = c.severity === 'critical' ? ' is-err' : (c.severity === 'warning' ? ' is-warn' : '');
        return [
            { id: 'overview', icon: 'info', label: tr('tab_overview'), full: tr('tab_overview'), badge: 0 },
            { id: 'ports', icon: 'plug', label: tr('tab_ports_short'), full: tr('tab_ports'), badge: c.ports, cls: '' },
            { id: 'protocols', icon: 'layers', label: tr('tab_protocols'), full: tr('tab_protocols'), badge: 0 },
            { id: 'security', icon: 'shield-check', label: tr('tab_security_short'), full: tr('tab_security'), badge: c.security, cls: sevCls }
        ];
    }

    function buildTabs(host, app, activeTab) {
        const defs = tabDefs(host, app);
        const strip = el('div', 'rdr-tabs');
        strip.setAttribute('role', 'tablist');
        defs.forEach((d, idx) => {
            const b = el('button', 'rdr-tab' + (activeTab === d.id ? ' is-active' : ''));
            b.type = 'button';
            b.id = 'rdr-tab-' + d.id;
            b.setAttribute('role', 'tab');
            b.setAttribute('aria-selected', activeTab === d.id ? 'true' : 'false');
            b.setAttribute('aria-controls', 'rdr-tabpanel');
            b.tabIndex = activeTab === d.id ? 0 : -1;
            b.setAttribute('data-act', 'tab-' + d.id);
            b.title = d.full;
            b.appendChild(UI.iconEl(d.icon, 14));
            b.appendChild(el('span', 'rdr-tab-label', d.label));
            if (d.badge > 0) {
                const bg = el('span', 'rdr-tab-badge' + (d.cls || ''), String(d.badge));
                b.appendChild(bg);
                b.setAttribute('aria-label', d.full + ' (' + d.badge + ')');
            }
            const ui = app.state.ui;
            b.addEventListener('pointerdown', () => { ui.pointerTab = true; });
            b.addEventListener('click', () => {
                if (ui.pointerTab) {
                    ui.pendingFocus = '';
                } else {
                    ui.pendingFocus = 'tab-' + d.id;
                }
                app.actions.setInspectorTab(d.id);
            });
            b.addEventListener('keydown', (ev) => {
                let next = -1;
                if (ev.key === 'ArrowRight') next = (idx + 1) % defs.length;
                else if (ev.key === 'ArrowLeft') next = (idx - 1 + defs.length) % defs.length;
                else if (ev.key === 'Home') next = 0;
                else if (ev.key === 'End') next = defs.length - 1;
                if (next < 0) return;
                ev.preventDefault();
                ui.pointerTab = false;
                ui.pendingFocus = 'tab-' + defs[next].id;
                app.actions.setInspectorTab(defs[next].id);
            });
            strip.appendChild(b);
        });
        return strip;
    }

    // ---------- frame ----------

    function renderInspector(container, app) {
        const host = app.selectedHost();
        const prev = container.__rdrDoss || null;
        if (prev && prev.pop) prev.pop.dispose();
        if (!host) {
            container.__rdrDoss = null;
            window.RadarOverview.render(container, app);
            return;
        }
        const hostKey = window.RadarCore.hostKey(host);
        const tab = app.state.inspectorTab || 'overview';

        // Remember scroll position and focus, so live updates do not disturb the user.
        const oldScroll = container.querySelector('.rdr-dossier-scroll');
        const sameHost = !!(prev && prev.key === hostKey && oldScroll);
        const savedTop = sameHost ? oldScroll.scrollTop : 0;
        const active = document.activeElement;
        let focus = null;
        if (sameHost && active && container.contains(active) && active.getAttribute) {
            focus = { act: active.getAttribute('data-act') || '' };
            try { focus.start = active.selectionStart; focus.end = active.selectionEnd; } catch (_) { /* not a text control */ }
        }

        const root = el('div', 'rdr-dossier');
        const scroll = el('div', 'rdr-dossier-scroll');
        root.appendChild(scroll);
        scroll.appendChild(buildHead(host, app, container));
        const actions = buildActions(host, app);
        scroll.appendChild(actions);
        const ping = buildPing(host, app);
        if (ping) scroll.appendChild(ping);
        const tabs = buildTabs(host, app, tab);
        scroll.appendChild(tabs);
        const panel = el('div', 'rdr-tabpanel');
        panel.id = 'rdr-tabpanel';
        panel.setAttribute('role', 'tabpanel');
        panel.setAttribute('aria-labelledby', 'rdr-tab-' + tab);
        const fresh = !prev || prev.key !== hostKey || prev.tab !== tab;
        if (fresh) panel.classList.add('is-fresh');
        window.RadarInspectorTabs.render(tab, panel, host, app);
        scroll.appendChild(panel);

        container.textContent = '';
        container.appendChild(root);
        container.__rdrDoss = { key: hostKey, tab, pop: actions.__pop };
        const ui = app.state.ui;
        paintCopied(container, ui);

        // Restore the scroll position; a tab change keeps the strip in view without jumping to the top.
        if (sameHost) {
            let top = savedTop;
            if (prev.tab !== tab) top = Math.min(top, tabs.offsetTop);
            scroll.scrollTop = top;
        }
        let target = ui.pendingFocus || (focus && focus.act);
        if (ui.pointerTab && /^tab-/.test(target || '')) target = '';
        ui.pointerTab = false;
        if (target) {
            const node = container.querySelector('[data-act="' + target + '"]');
            if (node && !node.disabled) {
                node.focus({ preventScroll: true });
                if (!ui.pendingFocus && focus && focus.start !== undefined && focus.start !== null && node.setSelectionRange) {
                    try { node.setSelectionRange(focus.start, focus.end); } catch (_) { /* ignore */ }
                }
            }
        }
        ui.pendingFocus = '';
    }

    window.RadarInspector = { renderInspector };
})();
