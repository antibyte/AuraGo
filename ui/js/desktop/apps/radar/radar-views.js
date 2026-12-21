/* radar-views.js - Cards grid and sortable Table views for Radar, plus small shared host helpers (RadarViews.util) used by the dossier and the overview */
(function () {
    'use strict';

    const UI = window.RadarUI;
    const el = UI.el;

    // ---------- shared helpers (also used by radar-inspector*.js and radar-overview.js) ----------

    const util = {
        hostKey: (h) => window.RadarCore.hostKey(h),
        hostName: (h) => window.RadarCore.hostName(h),
        isOffline: (h) => h.diff_status === 'offline' || !h.reachable,
        color: (cat) => window.RadarCore.catColor(cat),
        // good <= 5 ms, fair <= 50 ms, slow above; '' when unknown
        quality(ms) {
            const v = Number(ms);
            if (!(v > 0)) return '';
            return v <= 5 ? 'good' : (v <= 50 ? 'fair' : 'slow');
        },
        qualityLabel(q, tr) {
            switch (q) {
                case 'good': return tr('lat_good');
                case 'fair': return tr('lat_fair');
                case 'slow': return tr('lat_slow');
                default: return '';
            }
        },
        // Three bars, filled by quality, so the information is not colour only.
        qbars(q) {
            const on = q === 'good' ? 3 : (q === 'fair' ? 2 : (q === 'slow' ? 1 : 0));
            const box = el('span', 'rdr-qbars' + (q ? ' is-' + q : ''));
            box.setAttribute('aria-hidden', 'true');
            for (let i = 0; i < 3; i++) box.appendChild(el('i', i < on ? 'is-on' : ''));
            return box;
        },
        // Category glyph tile; the category colour travels as --rdr-cat, all tints are derived in CSS.
        glyph(cat, size, cls) {
            const g = el('span', cls || 'rdr-glyph');
            g.style.setProperty('--rdr-cat', util.color(cat));
            g.innerHTML = window.RadarCore.categorySvg(cat, size || 17);
            return g;
        },
        dot(offline) {
            const d = el('span', 'rdr-dot ' + (offline ? 'is-off' : 'is-on'));
            d.setAttribute('aria-hidden', 'true');
            return d;
        },
        chip(cls, text, icon) {
            const c = el('span', 'rdr-chip' + (cls ? ' ' + cls : ''));
            if (icon) c.appendChild(UI.iconEl(icon, 11));
            if (text !== undefined && text !== null && text !== '') c.appendChild(el('span', 'rdr-chip-text', text));
            return c;
        },
        sevIcon(sev) {
            return sev === 'critical' ? 'alert-octagon' : (sev === 'warning' ? 'alert-triangle' : 'info');
        },
        sevRank(sev) {
            return sev === 'critical' ? 3 : (sev === 'warning' ? 2 : (sev === 'info' ? 1 : 0));
        },
        // Compact icon + count chip; the tooltip lists the (translated) titles of the notes.
        alertChip(h, tr, noteTitle) {
            const sev = window.RadarCore.highestSeverity(h);
            if (sev !== 'critical' && sev !== 'warning') return null;
            const notes = h.security_notes || [];
            const c = util.chip(sev === 'critical' ? 'rdr-chip-err' : 'rdr-chip-warn', String(notes.length), util.sevIcon(sev));
            const lines = [tr('alerts_title', { count: notes.length })];
            if (noteTitle) notes.slice(0, 5).forEach(n => { const t = noteTitle(n); if (t) lines.push('\u2022 ' + t); });
            c.title = lines.join('\n');
            return c;
        },
        // First-run block (icon, title, text, the two start options, buttons, subnet). Used by the stage card and the cards/table empty state.
        // act = prefix of the data-act hooks; returns {quick, deep}.
        firstRun(container, app, act) {
            const tr = app.tr;
            const icon = UI.iconEl('radar', 28);
            icon.classList.add('rdr-empty-icon');
            container.appendChild(icon);
            container.appendChild(el('h3', 'rdr-empty-title', tr('stage_first_run_title')));
            container.appendChild(el('p', 'rdr-empty-text', tr('stage_first_run_text')));
            const opts = el('div', 'rdr-opts');
            [['bolt', tr('mode_quick'), tr('mode_quick_hint')], ['layers', tr('mode_deep'), tr('mode_deep_hint')]].forEach(([ic, title, text]) => {
                const row = el('div', 'rdr-opt');
                row.appendChild(UI.iconEl(ic, 18));
                const body = el('div', 'rdr-opt-body');
                body.appendChild(el('div', 'rdr-opt-title', title));
                body.appendChild(el('div', 'rdr-opt-text', text));
                row.appendChild(body);
                opts.appendChild(row);
            });
            container.appendChild(opts);
            const actions = el('div', 'rdr-empty-actions');
            const quick = el('button', 'rdr-btn rdr-btn-primary');
            quick.type = 'button';
            quick.setAttribute('data-act', act);
            quick.appendChild(UI.iconEl('play', 15));
            quick.appendChild(el('span', '', tr('stage_first_run_start')));
            quick.addEventListener('click', () => app.actions.startScan('quick'));
            const deep = el('button', 'rdr-btn');
            deep.type = 'button';
            deep.setAttribute('data-act', act + '-deep');
            deep.appendChild(UI.iconEl('layers', 15));
            deep.appendChild(el('span', '', tr('mode_deep')));
            deep.addEventListener('click', () => app.actions.startScan('deep'));
            actions.appendChild(quick);
            actions.appendChild(deep);
            container.appendChild(actions);
            let target = '';
            try { target = (app.deck && app.deck.getTarget ? app.deck.getTarget() : '') || app.state.subnet || ''; } catch (_) { target = app.state.subnet || ''; }
            const net = el('div', 'rdr-empty-net');
            net.appendChild(el('span', 'rdr-label', tr('subnet_label')));
            net.appendChild(el('span', 'rdr-mono rdr-empty-subnet', target || '\u2014'));
            container.appendChild(net);
            const blocked = !!app.state.readonly || !!app.state.scanning;
            [quick, deep].forEach(b => {
                b.disabled = blocked;
                if (app.state.readonly) b.title = tr('readonly_banner');
            });
            return { quick, deep };
        },
        // Load error block: icon, title, one readable sentence (+ raw code small), retry button. Returns the retry button.
        loadError(container, app, act) {
            const tr = app.tr;
            const err = app.state.error || {};
            const icon = UI.iconEl('alert-octagon', 28);
            icon.classList.add('rdr-empty-icon', 'is-err');
            container.appendChild(icon);
            container.appendChild(el('h3', 'rdr-empty-title', tr('err_load_title')));
            const text = el('p', 'rdr-empty-text', err.message || tr('errmsg_generic'));
            if (err.code) text.appendChild(el('code', 'rdr-empty-code rdr-mono', err.code));
            container.appendChild(text);
            const actions = el('div', 'rdr-empty-actions');
            const retry = el('button', 'rdr-btn rdr-btn-primary');
            retry.type = 'button';
            retry.setAttribute('data-act', act);
            retry.appendChild(UI.iconEl('refresh', 15));
            retry.appendChild(el('span', '', tr('banner_retry')));
            retry.addEventListener('click', () => app.actions.retryLoad());
            actions.appendChild(retry);
            container.appendChild(actions);
            return retry;
        },
        // Keyed in-place update: reuses unchanged nodes (keeps focus, hover, animation), replaces changed ones, removes stale ones, fixes the order.
        reconcile(parent, items, keyOf, sigOf, build) {
            const old = parent.__rdrRows || new Map();
            const next = new Map();
            const active = document.activeElement;
            items.forEach((it) => {
                const k = keyOf(it);
                const sig = sigOf(it);
                let rec = old.get(k);
                if (!rec || rec.sig !== sig) {
                    const node = build(it);
                    if (rec) {
                        const hadFocus = rec.el === active;
                        rec.el.replaceWith(node);
                        if (hadFocus) node.focus({ preventScroll: true });
                    }
                    rec = { el: node, sig };
                }
                next.set(k, rec);
            });
            old.forEach((rec, k) => { if (!next.has(k)) rec.el.remove(); });
            let cursor = parent.firstChild;
            next.forEach((rec) => {
                if (rec.el === cursor) cursor = cursor.nextSibling;
                else parent.insertBefore(rec.el, cursor);
            });
            parent.__rdrRows = next;
            if (active && active !== document.activeElement && parent.contains(active) && active.focus) active.focus({ preventScroll: true });
            return next;
        },
        // Selection + roving tabindex in one pass (cheap, no rebuild).
        patchSelection(rows, selectedKey, attr) {
            let first = null;
            let tabbed = false;
            rows.forEach((rec, k) => {
                const sel = k === selectedKey;
                if (!first) first = rec.el;
                rec.el.classList.toggle('is-selected', sel);
                if (sel) rec.el.setAttribute(attr, 'true'); else rec.el.removeAttribute(attr);
                rec.el.tabIndex = sel ? 0 : -1;
                if (sel) tabbed = true;
            });
            if (!tabbed && first) first.tabIndex = 0;
        }
    };

    // ---------- host context menu (right click / Shift+F10) ----------

    function showHostMenu(ev, key, app) {
        const ctx = app.ctx;
        if (!ctx || typeof ctx.showContextMenu !== 'function') return false;
        const h = app.state.hostsByKey.get(key);
        if (!h) return false;
        ev.preventDefault();
        let x = ev.clientX;
        let y = ev.clientY;
        if (!x && !y && ev.target && ev.target.getBoundingClientRect) {
            const r = ev.target.getBoundingClientRect();
            x = r.left + 28;
            y = r.top + r.height / 2;
        }
        const tr = app.tr;
        const ro = !!app.state.readonly;
        const hint = ro ? tr('readonly_title') : '';
        const items = [
            { id: 'open', label: tr('action_open_web'), icon: 'globe', fallback: '↗', disabled: !window.RadarCore.firstWebUrl(h), action: () => app.actions.openWeb(h) },
            { id: 'ping', label: tr('action_live_ping'), icon: 'activity', fallback: '~', disabled: ro, disabledHint: hint, action: () => { app.actions.selectHost(key); app.actions.livePing(h); } },
            { id: 'probe', label: tr('action_deep_probe'), icon: 'search', fallback: '?', disabled: ro, disabledHint: hint, action: () => { app.actions.selectHost(key); app.actions.deepProbe(h); } },
            { separator: true },
            { id: 'copy-ip', label: tr('action_copy_ip'), icon: 'copy', fallback: '#', action: () => app.actions.copyText(h.ip) },
            { id: 'copy-mac', label: tr('action_copy_mac'), icon: 'copy', fallback: '#', disabled: !h.mac, action: () => app.actions.copyText(h.mac) }
        ];
        ctx.showContextMenu(x, y, items);
        return true;
    }

    // ---------- empty state ----------

    function renderEmpty(container, app) {
        const tr = app.tr;
        container.textContent = '';
        container.__rdrGrid = null;
        container.__rdrTable = null;
        const filtered = app.hosts().length > 0;
        const box = el('div', 'rdr-empty rdr-vempty');
        const mode = app.viewMode ? app.viewMode() : 'ready';
        if (mode === 'load-error') {
            box.classList.add('is-firstrun');
            util.loadError(box, app, 'view-retry');
            container.appendChild(box);
            return;
        }
        if (mode === 'first-run' && app.state.loading) {
            const sp = el('span', 'rdr-spinner');
            sp.setAttribute('aria-hidden', 'true');
            box.appendChild(sp);
            box.appendChild(el('div', 'rdr-empty-title', app.tr('stage_loading')));
            container.appendChild(box);
            return;
        }
        if (mode === 'first-run') {
            box.classList.add('is-firstrun');
            util.firstRun(box, app, 'view-start');
            container.appendChild(box);
            return;
        }
        box.appendChild(el('span', 'rdr-vempty-icon')).innerHTML = UI.icon(filtered ? 'search' : 'radar', 22);
        if (filtered) {
            box.appendChild(el('div', 'rdr-empty-title', tr('no_match_title')));
            box.appendChild(el('div', 'rdr-empty-text', tr('no_match')));
            const b = el('button', 'rdr-btn', tr('clear_filters'));
            b.type = 'button';
            b.setAttribute('data-act', 'clear-filters');
            b.addEventListener('click', () => app.actions.clearFilters());
            box.appendChild(b);
        } else if (app.state.scanning) {
            const sp = el('span', 'rdr-spinner');
            sp.setAttribute('aria-hidden', 'true');
            box.appendChild(el('div', 'rdr-empty-title', tr('scanning')));
            box.appendChild(sp);
        } else {
            box.appendChild(el('div', 'rdr-empty-title', tr('no_devices_title')));
            box.appendChild(el('div', 'rdr-empty-text', tr('stage_nodevices_text')));
            const b = el('button', 'rdr-btn rdr-btn-primary');
            b.type = 'button';
            b.disabled = !!app.state.readonly || app.state.loading;
            if (app.state.readonly) b.title = tr('readonly_title');
            b.setAttribute('data-act', 'view-start');
            b.appendChild(UI.iconEl('play', 14));
            b.appendChild(el('span', '', tr('start_scan')));
            b.addEventListener('click', () => app.actions.startScan());
            box.appendChild(b);
        }
        container.appendChild(box);
    }

    // Replays the entrance of the first 24 cards when the pane becomes visible again (never on live updates).
    function watchVisibility(container) {
        if (container.__rdrVisObs || typeof MutationObserver === 'undefined') return;
        container.__rdrVisObs = new MutationObserver(() => {
            if (!container.hidden && container.__rdrGrid) playEntrance(container, container.__rdrGrid);
        });
        container.__rdrVisObs.observe(container, { attributes: true, attributeFilter: ['hidden'] });
    }

    function playEntrance(container, grid) {
        grid.classList.remove('is-entering');
        void grid.offsetWidth;
        grid.classList.add('is-entering');
        clearTimeout(container.__rdrEnterTimer);
        container.__rdrEnterTimer = setTimeout(() => grid.classList.remove('is-entering'), 900);
    }

    // ---------- cards ----------

    function cardSig(h) {
        const ports = h.ports || [];
        return [
            util.hostName(h), h.ip, h.vendor || '', h.category || '', util.isOffline(h) ? 1 : 0, h.rtt_avg_ms || 0,
            h.is_self ? 1 : 0, h.is_gateway ? 1 : 0, h.diff_status || '', h.trusted ? 1 : 0,
            window.RadarCore.highestSeverity(h), (h.security_notes || []).length,
            ports.length, ports.slice(0, 3).map(p => p.port + ':' + (p.service || '')).join(',')
        ].join('|');
    }

    function buildCard(h, app) {
        const Core = window.RadarCore;
        const tr = app.tr;
        const key = util.hostKey(h);
        const offline = util.isOffline(h);
        const card = el('button', 'rdr-card' + (offline ? ' is-offline' : ''));
        card.type = 'button';
        card.setAttribute('data-host', key);
        card.style.setProperty('--rdr-cat', util.color(h.category));

        // Row 1: glyph + identity + latency
        const head = el('span', 'rdr-card-head');
        const wrap = el('span', 'rdr-glyph-wrap');
        wrap.appendChild(util.glyph(h.category, 18, 'rdr-glyph'));
        wrap.appendChild(util.dot(offline));
        head.appendChild(wrap);
        const ids = el('span', 'rdr-card-id');
        const title = el('span', 'rdr-card-title', util.hostName(h));
        title.title = util.hostName(h);
        ids.appendChild(title);
        const sub = el('span', 'rdr-card-sub');
        sub.appendChild(el('span', 'rdr-mono', h.ip));
        if (h.vendor) sub.appendChild(el('span', 'rdr-card-vendor', h.vendor));
        sub.title = h.ip + (h.vendor ? ' · ' + h.vendor : '');
        ids.appendChild(sub);
        head.appendChild(ids);
        const right = el('span', 'rdr-card-right');
        if (offline) {
            right.appendChild(util.chip('rdr-chip-err', tr('offline_badge')));
        } else {
            const q = util.quality(h.rtt_avg_ms);
            const lat = el('span', 'rdr-lat' + (q ? ' is-' + q : ''));
            lat.appendChild(el('span', 'rdr-lat-val rdr-mono', q ? UI.fmtMs(h.rtt_avg_ms) + ' ms' : '—'));
            lat.appendChild(util.qbars(q));
            if (q) lat.title = util.qualityLabel(q, tr);
            right.appendChild(lat);
        }
        head.appendChild(right);
        card.appendChild(head);

        // Row 2: badges
        const badges = el('span', 'rdr-card-badges');
        const cat = util.chip('rdr-chip-cat', app.catLabel(h.category));
        badges.appendChild(cat);
        if (h.is_self) badges.appendChild(util.chip('rdr-chip-info', tr('self_badge')));
        if (h.is_gateway) badges.appendChild(util.chip('', tr('gateway_badge'), 'network'));
        if (h.diff_status === 'new') badges.appendChild(util.chip('rdr-chip-ok', tr('new_badge')));
        if (h.diff_status === 'changed') badges.appendChild(util.chip('rdr-chip-info', tr('changed_badge')));
        if (h.trusted) {
            const t = util.chip('rdr-chip-icon', '', 'shield-check');
            t.title = tr('trusted_badge');
            t.setAttribute('aria-label', tr('trusted_badge'));
            badges.appendChild(t);
        }
        const al = util.alertChip(h, tr, app.noteTitle);
        if (al) badges.appendChild(al);
        card.appendChild(badges);

        // Row 3: ports (row is always reserved)
        const prow = el('span', 'rdr-card-ports');
        const ports = h.ports || [];
        if (!ports.length) {
            prow.appendChild(el('span', 'rdr-card-noports', tr('card_no_ports')));
        } else {
            ports.slice(0, 3).forEach(p => {
                const c = el('span', 'rdr-chip rdr-chip-mono rdr-pchip');
                c.appendChild(el('b', '', String(p.port)));
                if (p.service) c.appendChild(el('span', 'rdr-pchip-svc', p.service));
                prow.appendChild(c);
            });
            if (ports.length > 3) prow.appendChild(el('span', 'rdr-chip rdr-chip-mono rdr-pchip-more', '+' + (ports.length - 3)));
        }
        card.appendChild(prow);
        return card;
    }

    function gridCols(grid) {
        const kids = grid.children;
        if (!kids.length) return 1;
        const top = kids[0].offsetTop;
        let n = 0;
        while (n < kids.length && kids[n].offsetTop === top) n++;
        return Math.max(1, n);
    }

    function wireGrid(grid, container, app) {
        grid.addEventListener('click', (ev) => {
            const c = ev.target.closest('.rdr-card');
            if (c) app.actions.selectHost(c.getAttribute('data-host'));
        });
        grid.addEventListener('contextmenu', (ev) => {
            const c = ev.target.closest('.rdr-card');
            if (c) showHostMenu(ev, c.getAttribute('data-host'), app);
        });
        grid.addEventListener('keydown', (ev) => {
            const c = ev.target.closest && ev.target.closest('.rdr-card');
            if (!c || ev.altKey || ev.ctrlKey || ev.metaKey) return;
            const kids = Array.from(grid.children);
            const i = kids.indexOf(c);
            let next = -1;
            const cols = gridCols(grid);
            switch (ev.key) {
                case 'ArrowRight': next = i + 1; break;
                case 'ArrowLeft': next = i - 1; break;
                case 'ArrowDown': next = i + cols; break;
                case 'ArrowUp': next = i - cols; break;
                case 'Home': next = 0; break;
                case 'End': next = kids.length - 1; break;
                default: return;
            }
            ev.preventDefault();
            if (next < 0 || next >= kids.length) return;
            kids.forEach(k => { k.tabIndex = -1; });
            kids[next].tabIndex = 0;
            kids[next].focus();
        });
    }

    function renderCards(container, hosts, app) {
        container.classList.add('rdr-pane-cards');
        if (!hosts.length) { renderEmpty(container, app); return; }
        let grid = container.__rdrGrid;
        if (!grid || grid.parentNode !== container) {
            container.textContent = '';
            container.__rdrTable = null;
            grid = el('div', 'rdr-cards-grid');
            grid.__rdrRows = null;
            container.__rdrGrid = grid;
            wireGrid(grid, container, app);
            container.appendChild(grid);
            watchVisibility(container);
            playEntrance(container, grid);
        }
        const rows = util.reconcile(grid, hosts, util.hostKey, cardSig, (h) => buildCard(h, app));
        let i = 0;
        rows.forEach((rec) => { if (i < 24) rec.el.style.setProperty('--rdr-i', String(i)); i++; });
        util.patchSelection(rows, app.state.selectedKey, 'aria-pressed');
    }

    // ---------- table ----------

    const COLS = [
        { id: 'name', cls: 'c-name', label: 'col_device' },
        { id: 'ip', cls: 'c-ip', label: 'col_ip' },
        { id: 'mac', cls: 'c-mac', label: 'col_mac' },
        { id: 'category', cls: 'c-cat', label: 'col_category' },
        { id: 'rtt', cls: 'c-rtt', label: 'col_rtt', num: true },
        { id: 'ports', cls: 'c-ports', label: 'col_ports' },
        { id: 'sources', cls: 'c-src', label: 'col_sources', nosort: true },
        { id: 'status', cls: 'c-status', label: 'col_status' }
    ];

    function colLabel(tr, col) {
        switch (col.label) {
            case 'col_device': return tr('col_device');
            case 'col_ip': return tr('col_ip');
            case 'col_mac': return tr('col_mac');
            case 'col_category': return tr('col_category');
            case 'col_rtt': return tr('col_rtt');
            case 'col_ports': return tr('col_ports');
            case 'col_sources': return tr('col_sources');
            default: return tr('col_status');
        }
    }

    function rowSig(h) {
        const ports = h.ports || [];
        return [
            util.hostName(h), h.ip, h.mac || '', h.vendor || '', h.category || '', util.isOffline(h) ? 1 : 0, h.rtt_avg_ms || 0,
            h.diff_status || '', window.RadarCore.highestSeverity(h), (h.security_notes || []).length,
            ports.length, ports.slice(0, 3).map(p => p.port).join(','), (h.discovery_sources || []).join(',')
        ].join('|');
    }

    function td(cls, title) {
        const c = el('td', cls);
        if (title) c.title = title;
        return c;
    }

    function buildRow(h, app) {
        const tr = app.tr;
        const key = util.hostKey(h);
        const offline = util.isOffline(h);
        const row = el('tr', 'rdr-row' + (offline ? ' is-offline' : ''));
        row.setAttribute('data-host', key);
        row.style.setProperty('--rdr-cat', util.color(h.category));

        const name = util.hostName(h);
        const t1 = td('c-name', name);
        const c1 = el('span', 'rdr-cell');
        const wrap = el('span', 'rdr-glyph-wrap is-sm');
        wrap.appendChild(util.glyph(h.category, 14, 'rdr-glyph is-sm'));
        wrap.appendChild(util.dot(offline));
        c1.appendChild(wrap);
        const idBox = el('span', 'rdr-row-id');
        idBox.appendChild(el('span', 'rdr-row-name', name));
        // the address moves under the name in narrow panes (the IP column drops out there)
        idBox.appendChild(el('span', 'rdr-row-ip rdr-mono', h.ip));
        c1.appendChild(idBox);
        t1.appendChild(c1);
        row.appendChild(t1);

        const t2 = td('c-ip rdr-mono', h.ip);
        t2.textContent = h.ip;
        row.appendChild(t2);

        const t3 = td('c-mac', [h.mac, h.vendor].filter(Boolean).join(' · '));
        const c3 = el('span', 'rdr-cell');
        if (h.mac) c3.appendChild(el('span', 'rdr-mono', h.mac));
        if (h.vendor) c3.appendChild(el('span', 'rdr-row-muted', h.vendor));
        if (!h.mac && !h.vendor) c3.appendChild(el('span', 'rdr-row-muted', '—'));
        t3.appendChild(c3);
        row.appendChild(t3);

        const cat = app.catLabel(h.category);
        row.appendChild(td('c-cat', cat)).textContent = cat;

        const q = util.quality(h.rtt_avg_ms);
        const t5 = td('c-rtt', q ? util.qualityLabel(q, tr) : '');
        const c5 = el('span', 'rdr-cell is-end');
        c5.appendChild(el('span', 'rdr-mono rdr-lat-num', q ? UI.fmtMs(h.rtt_avg_ms) + ' ms' : '—'));
        const bar = el('span', 'rdr-micro' + (q ? ' is-' + q : ''));
        bar.setAttribute('aria-hidden', 'true');
        if (q) {
            const fill = el('span', 'rdr-micro-fill');
            fill.style.width = Math.round(window.RadarCore.latencyToNormRadius(h.rtt_avg_ms) * 100) + '%';
            bar.appendChild(fill);
        }
        c5.appendChild(bar);
        t5.appendChild(c5);
        row.appendChild(t5);

        const ports = h.ports || [];
        const t6 = td('c-ports', ports.map(p => p.port).join(', '));
        const c6 = el('span', 'rdr-cell');
        if (ports.length) {
            c6.appendChild(el('span', 'rdr-port-count', String(ports.length)));
            ports.slice(0, 3).forEach(p => c6.appendChild(el('span', 'rdr-mono rdr-row-port', String(p.port))));
        } else {
            c6.appendChild(el('span', 'rdr-row-muted', '—'));
        }
        t6.appendChild(c6);
        row.appendChild(t6);

        const srcs = (h.discovery_sources || []).map(s => app.srcLabel(s));
        const t7 = td('c-src', srcs.join(', '));
        const c7 = el('span', 'rdr-cell');
        if (srcs.length) {
            srcs.slice(0, 2).forEach(s => c7.appendChild(util.chip('rdr-chip-src', s)));
            if (srcs.length > 2) c7.appendChild(util.chip('rdr-chip-src', '+' + (srcs.length - 2)));
        } else {
            c7.appendChild(el('span', 'rdr-row-muted', '—'));
        }
        t7.appendChild(c7);
        row.appendChild(t7);

        const t8 = td('c-status');
        const c8 = el('span', 'rdr-cell');
        // One state (offline > new > changed > online) plus the compact alert count; online stays a quiet dot with text.
        if (offline) c8.appendChild(util.chip('rdr-chip-err', tr('offline_badge'), 'power'));
        else if (h.diff_status === 'new') c8.appendChild(util.chip('rdr-chip-ok', tr('new_badge'), 'plus'));
        else if (h.diff_status === 'changed') c8.appendChild(util.chip('rdr-chip-info', tr('changed_badge'), 'refresh'));
        else {
            const up = el('span', 'rdr-up');
            up.appendChild(el('i', 'rdr-up-dot'));
            up.appendChild(el('span', 'rdr-up-text', tr('status_online')));
            c8.appendChild(up);
        }
        const al = util.alertChip(h, tr, app.noteTitle);
        if (al) c8.appendChild(al);
        t8.appendChild(c8);
        row.appendChild(t8);
        return row;
    }

    function buildTable(container, app) {
        const tr = app.tr;
        const table = el('table', 'rdr-table');
        const thead = el('thead');
        const hr = el('tr');
        COLS.forEach(col => {
            const th = el('th', col.cls + (col.num ? ' is-num' : ''));
            th.scope = 'col';
            th.setAttribute('data-col', col.id);
            const label = colLabel(tr, col);
            if (col.nosort) {
                th.appendChild(el('span', 'rdr-th-label', label));
            } else {
                const b = el('button', 'rdr-th-btn');
                b.type = 'button';
                b.setAttribute('data-act', 'sort-' + col.id);
                b.appendChild(el('span', 'rdr-th-label', label));
                const caret = el('span', 'rdr-th-caret');
                caret.setAttribute('aria-hidden', 'true');
                b.appendChild(caret);
                th.appendChild(b);
                th.setAttribute('aria-sort', 'none');
                // One listener on the th: a click on the inner button bubbles here, and a direct th click works too.
                th.addEventListener('click', () => {
                    const st = app.state;
                    app.actions.setSort(col.id, st.sortKey === col.id ? (st.sortDir === 'asc' ? 'desc' : 'asc') : 'asc');
                });
            }
            hr.appendChild(th);
        });
        thead.appendChild(hr);
        table.appendChild(thead);
        const tbody = el('tbody');
        tbody.addEventListener('click', (ev) => {
            const r = ev.target.closest('tr');
            if (r) app.actions.selectHost(r.getAttribute('data-host'));
        });
        tbody.addEventListener('contextmenu', (ev) => {
            const r = ev.target.closest('tr');
            if (r) showHostMenu(ev, r.getAttribute('data-host'), app);
        });
        tbody.addEventListener('keydown', (ev) => {
            const r = ev.target.closest && ev.target.closest('tr');
            if (!r || ev.altKey || ev.ctrlKey || ev.metaKey) return;
            if (ev.key === 'Enter' || ev.key === ' ') {
                ev.preventDefault();
                app.actions.selectHost(r.getAttribute('data-host'));
                return;
            }
            const rows = Array.from(tbody.children);
            const i = rows.indexOf(r);
            let next = -1;
            if (ev.key === 'ArrowDown') next = i + 1;
            else if (ev.key === 'ArrowUp') next = i - 1;
            else if (ev.key === 'Home') next = 0;
            else if (ev.key === 'End') next = rows.length - 1;
            else return;
            ev.preventDefault();
            if (next < 0 || next >= rows.length) return;
            rows.forEach(x => { x.tabIndex = -1; });
            rows[next].tabIndex = 0;
            rows[next].focus();
        });
        table.appendChild(tbody);
        table.__tbody = tbody;
        return table;
    }

    function renderTable(container, hosts, app) {
        container.classList.add('rdr-pane-table');
        if (!hosts.length) { renderEmpty(container, app); return; }
        let table = container.__rdrTable;
        if (!table || table.parentNode !== container) {
            container.textContent = '';
            container.__rdrGrid = null;
            table = buildTable(container, app);
            container.__rdrTable = table;
            container.appendChild(table);
            if (!container.__rdrScroll) {
                container.__rdrScroll = true;
                container.addEventListener('scroll', () => container.classList.toggle('is-scrolled', container.scrollTop > 0), { passive: true });
            }
        }
        const st = app.state;
        table.querySelectorAll('th[data-col]').forEach(th => {
            const id = th.getAttribute('data-col');
            const active = st.sortKey === id;
            const caret = th.querySelector('.rdr-th-caret');
            if (!caret) return;
            th.setAttribute('aria-sort', active ? (st.sortDir === 'desc' ? 'descending' : 'ascending') : 'none');
            th.classList.toggle('is-sorted', active);
            caret.innerHTML = UI.icon(active ? (st.sortDir === 'desc' ? 'sort-desc' : 'sort-asc') : 'sort', 12);
        });
        const rows = util.reconcile(table.__tbody, hosts, util.hostKey, rowSig, (h) => buildRow(h, app));
        util.patchSelection(rows, st.selectedKey, 'aria-current');
    }

    // Stops what a rendered pane keeps running (visibility observer of the cards, entrance timer); called when the window is disposed.
    function dispose(container) {
        if (!container) return;
        if (container.__rdrVisObs) {
            container.__rdrVisObs.disconnect();
            container.__rdrVisObs = null;
        }
        clearTimeout(container.__rdrEnterTimer);
        container.__rdrEnterTimer = 0;
    }

    window.RadarViews = { renderCards, renderTable, dispose, util };
})();
