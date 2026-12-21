/* radar-views.js - Cards grid and sortable Table views for Radar */
(function () {
    'use strict';

    const el = window.RadarUI.el;

    function renderCards(container, hosts, app) {
        const Core = window.RadarCore;
        const tr = app.tr;
        const state = { selectedKey: app.state.selectedKey, totalHosts: app.hosts().length };
        container.textContent = '';

        if (!hosts.length) {
            container.appendChild(el('div', 'rdr-empty-inline', state.totalHosts ? tr('no_match') : tr('empty_body')));
            return;
        }
        const grid = el('div', 'rdr-cards-grid');
        hosts.forEach(h => {
            const key = h.host_key || h.ip;
            const isOffline = h.diff_status === 'offline' || !h.reachable;
            const card = el('button', 'rdr-card' + (key === state.selectedKey ? ' is-selected' : '') + (isOffline ? ' is-offline' : ''));
            card.type = 'button';

            const head = el('div', 'rdr-card-head');
            const glyph = el('div', 'rdr-cat-glyph');
            glyph.innerHTML = Core.categorySvg(h.category, 17);
            glyph.style.color = Core.CATEGORY_COLORS[h.category] || '';
            head.appendChild(glyph);

            const titles = el('div', '');
            titles.style.minWidth = '0';
            titles.appendChild(el('div', 'rdr-card-title', h.custom_label || h.display_name || h.ip));
            titles.appendChild(el('div', 'rdr-card-sub', h.ip + (h.vendor ? ' · ' + h.vendor : '')));
            head.appendChild(titles);
            card.appendChild(head);

            const meta = el('div', 'rdr-card-meta');
            meta.appendChild(el('span', 'rdr-chip', app.catLabel(h.category)));
            if (h.rtt_avg_ms) meta.appendChild(el('span', 'rdr-chip rdr-chip-mono', h.rtt_avg_ms.toFixed(1) + ' ms'));
            if (h.diff_status === 'new') meta.appendChild(el('span', 'rdr-chip rdr-chip-ok', tr('new_badge')));
            if (h.diff_status === 'changed') meta.appendChild(el('span', 'rdr-chip rdr-chip-info', tr('changed_badge')));
            if (isOffline) meta.appendChild(el('span', 'rdr-chip rdr-chip-err', tr('offline_badge')));
            const sev = Core.highestSeverity(h);
            if (sev === 'critical') meta.appendChild(el('span', 'rdr-chip rdr-chip-err', '!' + (h.security_notes || []).length));
            else if (sev === 'warning') meta.appendChild(el('span', 'rdr-chip rdr-chip-warn', '!' + (h.security_notes || []).length));
            card.appendChild(meta);

            const ports = h.ports || [];
            if (ports.length) {
                const pRow = el('div', 'rdr-card-meta');
                ports.slice(0, 6).forEach(p => {
                    pRow.appendChild(el('span', 'rdr-chip rdr-chip-mono', p.port + (p.service ? ' ' + p.service : '')));
                });
                if (ports.length > 6) pRow.appendChild(el('span', 'rdr-chip rdr-chip-mono', '+' + (ports.length - 6)));
                card.appendChild(pRow);
            }

            card.setAttribute('data-host', key);
            card.addEventListener('click', () => app.actions.selectHost(h));
            grid.appendChild(card);
        });
        container.appendChild(grid);
    }

    function renderTable(container, hosts, app) {
        const Core = window.RadarCore;
        const tr = app.tr;
        const state = { selectedKey: app.state.selectedKey, totalHosts: app.hosts().length, sortKey: app.state.sortKey, sortDir: app.state.sortDir };
        container.textContent = '';

        if (!hosts.length) {
            container.appendChild(el('div', 'rdr-empty-inline', state.totalHosts ? tr('no_match') : tr('empty_body')));
            return;
        }
        const table = el('table', 'rdr-table');
        const thead = el('thead');
        const hr = el('tr');
        const cols = [
            { id: 'name', label: tr('col_device') },
            { id: 'ip', label: tr('col_ip') },
            { id: 'mac', label: tr('col_mac') },
            { id: 'category', label: tr('col_category') },
            { id: 'rtt', label: tr('col_rtt') },
            { id: 'ports', label: tr('col_ports') },
            { id: 'sources', label: tr('col_sources'), nosort: true },
            { id: 'status', label: tr('col_status') }
        ];
        cols.forEach(col => {
            const arrow = (!col.nosort && state.sortKey === col.id) ? (state.sortDir === 'desc' ? ' ▼' : ' ▲') : '';
            const th = el('th', '', col.label + arrow);
            if (!col.nosort) {
                th.addEventListener('click', () => app.actions.setSort(col.id, state.sortKey === col.id ? (state.sortDir === 'asc' ? 'desc' : 'asc') : 'asc'));
            }
            hr.appendChild(th);
        });
        thead.appendChild(hr);
        table.appendChild(thead);

        const tbody = el('tbody');
        hosts.forEach(h => {
            const key = h.host_key || h.ip;
            const isOffline = h.diff_status === 'offline' || !h.reachable;
            const trEl = el('tr', (key === state.selectedKey ? 'is-selected ' : '') + (isOffline ? 'is-offline' : ''));

            const nameTd = el('td', '');
            nameTd.textContent = h.custom_label || h.display_name || h.ip;
            trEl.appendChild(nameTd);

            trEl.appendChild(el('td', 'rdr-mono', h.ip));
            trEl.appendChild(el('td', 'rdr-mono', [h.mac, h.vendor].filter(Boolean).join(' · ') || '—'));
            trEl.appendChild(el('td', '', app.catLabel(h.category)));
            trEl.appendChild(el('td', 'rdr-mono', h.rtt_avg_ms ? h.rtt_avg_ms.toFixed(1) + ' ms' : '—'));

            const pTd = el('td', 'rdr-mono');
            const pList = (h.ports || []).slice(0, 5).map(p => p.port).join(', ');
            pTd.textContent = pList ? (pList + ((h.ports || []).length > 5 ? ' +' + ((h.ports || []).length - 5) : '')) : '—';
            trEl.appendChild(pTd);

            trEl.appendChild(el('td', '', (h.discovery_sources || []).join(', ') || '—'));

            const stTd = el('td', '');
            if (h.diff_status === 'new') stTd.appendChild(el('span', 'rdr-chip rdr-chip-ok', tr('new_badge')));
            else if (h.diff_status === 'changed') stTd.appendChild(el('span', 'rdr-chip rdr-chip-info', tr('changed_badge')));
            else if (isOffline) stTd.appendChild(el('span', 'rdr-chip rdr-chip-err', tr('offline_badge')));
            else stTd.appendChild(el('span', 'rdr-chip', 'OK'));
            const sev = Core.highestSeverity(h);
            if (sev === 'critical' || sev === 'warning') {
                stTd.appendChild(document.createTextNode(' '));
                stTd.appendChild(el('span', 'rdr-chip ' + (sev === 'critical' ? 'rdr-chip-err' : 'rdr-chip-warn'), '!' + (h.security_notes || []).length));
            }
            trEl.appendChild(stTd);

            trEl.setAttribute('data-host', key);
            trEl.addEventListener('click', () => app.actions.selectHost(h));
            tbody.appendChild(trEl);
        });
        table.appendChild(tbody);
        container.appendChild(table);
    }

    window.RadarViews = { renderCards, renderTable };
})();
