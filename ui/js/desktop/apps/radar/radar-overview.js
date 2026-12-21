/* radar-overview.js - side panel shown when no device is selected: network overview built from the hosts in memory */
(function () {
    'use strict';

    const UI = window.RadarUI;
    const el = UI.el;

    const BUCKETS = [
        { id: 'lt1', label: '< 1', test: v => v < 1 },
        { id: 'b5', label: '1–5', test: v => v >= 1 && v < 5 },
        { id: 'b25', label: '5–25', test: v => v >= 5 && v < 25 },
        { id: 'b100', label: '25–100', test: v => v >= 25 && v < 100 },
        { id: 'gt100', label: '> 100', test: v => v >= 100 }
    ];

    const CAT_LIMIT = 6;

    function util() { return window.RadarViews.util; }

    function section(title, extra) {
        const c = el('section', 'rdr-ov-card');
        const head = el('div', 'rdr-ov-head');
        head.appendChild(el('h3', 'rdr-label rdr-ov-title', title));
        if (extra) head.appendChild(extra);
        c.appendChild(head);
        return c;
    }

    function activeCategory(app) {
        const q = String(app.state.searchQuery || '').trim().toLowerCase();
        return q.indexOf('category:') === 0 && q.indexOf(' ') < 0 ? q.slice(9) : '';
    }

    function renderEmpty(wrap, app) {
        const tr = app.tr;
        const box = el('div', 'rdr-empty rdr-vempty rdr-ov-empty');
        const sp = el('span', 'rdr-spinner');
        sp.setAttribute('aria-hidden', 'true');
        box.appendChild(sp);
        box.appendChild(el('div', 'rdr-empty-title', tr('scanning')));
        box.appendChild(el('div', 'rdr-empty-text', tr('ov_waiting')));
        wrap.appendChild(box);
    }

    function hostRow(h, app, n, sub, trailing) {
        const U = util();
        const b = el('button', 'rdr-ov-row');
        b.type = 'button';
        b.setAttribute('data-act', 'ov-host-' + n);
        b.setAttribute('data-host', U.hostKey(h));
        b.style.setProperty('--rdr-cat', U.color(h.category));
        b.appendChild(trailing.lead);
        const txt = el('span', 'rdr-ov-row-text');
        txt.appendChild(el('span', 'rdr-ov-row-name', U.hostName(h)));
        txt.appendChild(el('span', 'rdr-ov-row-sub', sub));
        b.appendChild(txt);
        if (trailing.end) b.appendChild(trailing.end);
        b.title = U.hostName(h) + ' · ' + h.ip;
        b.addEventListener('click', () => app.actions.selectHost(U.hostKey(h)));
        return b;
    }

    function render(container, app) {
        const U = util();
        const tr = app.tr;
        const Core = window.RadarCore;
        const hosts = app.hosts();

        const old = container.querySelector('.rdr-ov-scroll');
        const savedTop = old ? old.scrollTop : 0;

        const root = el('div', 'rdr-ov');
        const scroll = el('div', 'rdr-ov-scroll');
        root.appendChild(scroll);

        const head = el('header', 'rdr-ov-top');
        const titleRow = el('div', 'rdr-ov-titlerow');
        titleRow.appendChild(el('h2', 'rdr-ov-name', tr('ov_title')));
        if (typeof app.actions.togglePanel === 'function') {
            const close = el('button', 'rdr-btn rdr-btn-ghost rdr-btn-icon rdr-ov-close');
            close.type = 'button';
            close.title = tr('close_panel');
            close.setAttribute('aria-label', tr('close_panel'));
            close.setAttribute('data-act', 'ov-close');
            close.appendChild(UI.iconEl('close', 15));
            close.addEventListener('click', () => app.actions.togglePanel());
            titleRow.appendChild(close);
        }
        head.appendChild(titleRow);
        const run = app.state.currentRun;
        const sub = [];
        if (run && run.subnet) sub.push(run.subnet);
        if (hosts.length) sub.push(tr('ov_devices', { count: hosts.length }));
        if (sub.length) head.appendChild(el('div', 'rdr-ov-sub rdr-mono', sub.join(' · ')));
        scroll.appendChild(head);

        let n = 0;
        if (!hosts.length) {
            renderEmpty(scroll, app);
        } else {
            // Device mix
            const counts = new Map();
            hosts.forEach(h => { const c = h.category || 'unknown'; counts.set(c, (counts.get(c) || 0) + 1); });
            const cats = Array.from(counts.entries()).sort((a, b) => b[1] - a[1] || String(app.catLabel(a[0])).localeCompare(String(app.catLabel(b[0]))));
            const clear = el('button', 'rdr-btn rdr-btn-ghost rdr-btn-sm rdr-ov-clear', tr('ov_show_all'));
            clear.type = 'button';
            clear.setAttribute('data-act', 'ov-cat-clear');
            clear.hidden = !activeCategory(app);
            clear.addEventListener('click', () => { app.actions.setSearch(''); sync(); });
            const mix = section(tr('ov_mix'), clear);
            const bar = el('div', 'rdr-ov-bar');
            bar.setAttribute('aria-hidden', 'true');
            cats.forEach(([cat, count]) => {
                const seg = el('span', 'rdr-ov-seg');
                seg.style.setProperty('--rdr-cat', U.color(cat));
                seg.style.flexGrow = String(count);
                seg.title = app.catLabel(cat) + ': ' + count;
                bar.appendChild(seg);
            });
            mix.appendChild(bar);
            const list = el('div', 'rdr-ov-cats');
            const rowsById = new Map();
            cats.forEach(([cat, count]) => {
                const b = el('button', 'rdr-ov-cat');
                b.type = 'button';
                b.setAttribute('data-act', 'ov-cat-' + cat);
                b.style.setProperty('--rdr-cat', U.color(cat));
                b.appendChild(el('span', 'rdr-ov-swatch'));
                b.appendChild(U.glyph(cat, 13, 'rdr-glyph is-xs'));
                b.appendChild(el('span', 'rdr-ov-cat-name', app.catLabel(cat)));
                b.appendChild(el('span', 'rdr-mono rdr-ov-count', String(count)));
                b.addEventListener('click', () => {
                    app.actions.setSearch(activeCategory(app) === cat ? '' : 'category:' + cat);
                    sync();
                });
                rowsById.set(cat, b);
                list.appendChild(b);
            });
            const more = el('button', 'rdr-btn rdr-btn-ghost rdr-btn-sm rdr-ov-expand');
            more.type = 'button';
            more.setAttribute('data-act', 'ov-cat-more');
            more.hidden = cats.length <= CAT_LIMIT;
            more.addEventListener('click', () => { app.state.ui.catsExpanded = !app.state.ui.catsExpanded; sync(); });
            const sync = () => {
                const active = activeCategory(app);
                const activeIdx = cats.findIndex(c => c[0] === active);
                const open = app.state.ui.catsExpanded || activeIdx >= CAT_LIMIT;
                let i = 0;
                rowsById.forEach((b, cat) => {
                    b.classList.toggle('is-active', cat === active);
                    b.setAttribute('aria-pressed', cat === active ? 'true' : 'false');
                    b.hidden = !open && i >= CAT_LIMIT;
                    i++;
                });
                more.textContent = open ? tr('ov_fewer') : tr('ov_more', { count: cats.length - CAT_LIMIT });
                more.setAttribute('aria-expanded', open ? 'true' : 'false');
                clear.hidden = !active;
                bar.classList.toggle('has-active', !!active);
                bar.querySelectorAll('.rdr-ov-seg').forEach((seg, i) => seg.classList.toggle('is-active', cats[i][0] === active));
            };
            sync();
            mix.appendChild(list);
            mix.appendChild(more);
            scroll.appendChild(mix);

            // Needs attention: hosts with security notes, worst first
            const flagged = hosts.filter(h => (h.security_notes || []).length)
                .map(h => ({ h, sev: Core.highestSeverity(h), n: (h.security_notes || []).length }))
                .sort((a, b) => U.sevRank(b.sev) - U.sevRank(a.sev) || b.n - a.n);
            const att = section(tr('ov_attention'));
            if (!flagged.length) {
                const ok = el('div', 'rdr-ov-ok');
                ok.appendChild(UI.iconEl('shield-check', 16));
                ok.appendChild(el('span', '', tr('ov_no_attention')));
                att.appendChild(ok);
            } else {
                flagged.slice(0, 6).forEach(f => {
                    const worst = (f.h.security_notes || []).slice().sort((a, b) => U.sevRank(b.severity) - U.sevRank(a.severity))[0];
                    const lead = UI.iconEl(U.sevIcon(f.sev), 15);
                    lead.classList.add('rdr-ov-sev', 'is-' + f.sev);
                    const end = f.n > 1 ? el('span', 'rdr-ov-more rdr-mono', '+' + (f.n - 1)) : null;
                    att.appendChild(hostRow(f.h, app, n++, worst ? app.noteTitle(worst) : '', { lead, end }));
                });
                if (flagged.length > 6) att.appendChild(el('div', 'rdr-ov-rest', tr('ov_more', { count: flagged.length - 6 })));
            }
            scroll.appendChild(att);

            // New and changed since the previous scan
            const fresh = hosts.filter(h => h.diff_status === 'new' || h.diff_status === 'changed');
            if (fresh.length) {
                const ch = section(tr('ov_changes'));
                fresh.slice(0, 6).forEach(h => {
                    const lead = U.glyph(h.category, 13, 'rdr-glyph is-xs');
                    const end = U.chip(h.diff_status === 'new' ? 'rdr-chip-ok' : 'rdr-chip-info', h.diff_status === 'new' ? tr('new_badge') : tr('changed_badge'));
                    ch.appendChild(hostRow(h, app, n++, h.ip, { lead, end }));
                });
                if (fresh.length > 6) ch.appendChild(el('div', 'rdr-ov-rest', tr('ov_more', { count: fresh.length - 6 })));
                scroll.appendChild(ch);
            }

            // Response times
            const lat = section(tr('ov_latency'));
            const withRtt = hosts.filter(h => h.rtt_avg_ms > 0 && !U.isOffline(h));
            if (!withRtt.length) {
                lat.appendChild(el('div', 'rdr-ov-none', tr('ov_no_latency')));
            } else {
                const bc = BUCKETS.map(b => ({ b, c: withRtt.filter(h => b.test(h.rtt_avg_ms)).length }));
                const max = Math.max(1, ...bc.map(x => x.c));
                const hist = el('div', 'rdr-ov-hist');
                bc.forEach(({ b, c }) => {
                    const row = el('div', 'rdr-ov-hrow' + (c ? '' : ' is-zero'));
                    row.appendChild(el('span', 'rdr-mono rdr-ov-hlabel', b.label + ' ms'));
                    const track = el('span', 'rdr-ov-htrack');
                    const fill = el('span', 'rdr-ov-hfill is-' + (b.id === 'lt1' || b.id === 'b5' ? 'good' : (b.id === 'gt100' ? 'slow' : 'fair')));
                    fill.style.width = Math.round((c / max) * 100) + '%';
                    track.appendChild(fill);
                    row.appendChild(track);
                    row.appendChild(el('span', 'rdr-mono rdr-ov-hcount', String(c)));
                    hist.appendChild(row);
                });
                lat.appendChild(hist);
            }
            scroll.appendChild(lat);
            scroll.appendChild(el('p', 'rdr-ov-hint', tr('ov_hint')));
        }

        container.textContent = '';
        container.appendChild(root);
        if (old) scroll.scrollTop = savedTop;
    }

    window.RadarOverview = { render };
})();
