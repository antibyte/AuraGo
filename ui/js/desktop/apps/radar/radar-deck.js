/* radar-deck.js - command deck (brand, target, mode, options, start/stop, history, export), banners, composes the strip builders */
(function () {
    'use strict';

    const UI = window.RadarUI;
    const el = UI.el;

    const BRAND_SVG = '<svg viewBox="0 0 32 32" width="24" height="24" aria-hidden="true">'
        + '<circle cx="16" cy="16" r="12.5" fill="none" stroke="currentColor" stroke-opacity=".55" stroke-width="1.4"/>'
        + '<circle cx="16" cy="16" r="7.6" fill="none" stroke="currentColor" stroke-opacity=".38" stroke-width="1.2"/>'
        + '<circle cx="16" cy="16" r="2.2" fill="currentColor"/>'
        + '<g class="rdr-brand-arm"><path d="M16 16V3.5A12.5 12.5 0 0 1 26.6 9.6Z" fill="currentColor" fill-opacity=".26"/>'
        + '<path d="M16 16V3.5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" fill="none"/></g>'
        + '<circle cx="22.4" cy="21.2" r="1.5" fill="currentColor" fill-opacity=".85"/>'
        + '<circle cx="9.6" cy="11.6" r="1.1" fill="currentColor" fill-opacity=".6"/></svg>';

    function button(cls, act) {
        const b = el('button', cls);
        b.type = 'button';
        if (act) b.setAttribute('data-act', act);
        return b;
    }

    function field(iconName, control) {
        const wrap = el('div', 'rdr-field');
        if (iconName) {
            const ic = UI.iconEl(iconName, 15);
            ic.classList.add('rdr-field-icon');
            wrap.appendChild(ic);
        } else {
            wrap.classList.add('rdr-field-plain');
        }
        wrap.appendChild(control);
        if (control.tagName === 'SELECT') {
            const caret = UI.iconEl('caret-down', 12);
            caret.classList.add('rdr-field-caret');
            wrap.appendChild(caret);
        }
        return wrap;
    }

    function helper(text) {
        return el('span', 'rdr-field-help', text);
    }

    function create(app) {
        const tr = app.tr;
        const state = app.state;
        const actions = app.actions;
        const lang = UI.uiLang();

        // --- Brand with the live context line ---
        const deck = el('div', 'rdr-deck');
        const brand = el('div', 'rdr-brand');
        const brandIcon = el('div', 'rdr-brand-icon');
        brandIcon.innerHTML = BRAND_SVG;
        brand.appendChild(brandIcon);
        const brandText = el('div', 'rdr-brand-text');
        brandText.appendChild(el('div', 'rdr-brand-title', tr('title')));
        const brandSub = el('div', 'rdr-brand-sub', tr('subtitle'));
        brandText.appendChild(brandSub);
        brand.appendChild(brandText);
        deck.appendChild(brand);

        // --- Target, mode, options ---
        const controls = el('div', 'rdr-deck-controls');
        const subnetSelect = el('select', 'rdr-select');
        subnetSelect.setAttribute('aria-label', tr('subnet_label'));
        subnetSelect.title = tr('subnet_label');
        subnetSelect.setAttribute('data-act', 'subnet');
        const targetField = field('network', subnetSelect);
        targetField.classList.add('rdr-target-field');
        const cidrInput = el('input', 'rdr-input rdr-cidr-input');
        cidrInput.type = 'text';
        cidrInput.placeholder = tr('subnet_placeholder');
        cidrInput.setAttribute('aria-label', tr('subnet_custom'));
        cidrInput.setAttribute('data-act', 'cidr');
        cidrInput.spellcheck = false;
        const cidrField = field('plus', cidrInput);
        cidrField.classList.add('rdr-cidr-field');
        cidrField.hidden = true;
        controls.appendChild(targetField);
        controls.appendChild(cidrField);

        const modeSeg = el('div', 'rdr-seg rdr-modeseg');
        modeSeg.setAttribute('role', 'group');
        modeSeg.setAttribute('aria-label', tr('mode_label'));
        const quickBtn = button('rdr-seg-btn is-active', 'mode-quick');
        quickBtn.title = tr('mode_quick_hint');
        quickBtn.appendChild(UI.iconEl('bolt', 14));
        quickBtn.appendChild(el('span', 'rdr-seg-label', tr('mode_quick')));
        const deepBtn = button('rdr-seg-btn', 'mode-deep');
        deepBtn.title = tr('mode_deep_hint');
        deepBtn.appendChild(UI.iconEl('layers', 14));
        deepBtn.appendChild(el('span', 'rdr-seg-label', tr('mode_deep')));
        modeSeg.appendChild(quickBtn);
        modeSeg.appendChild(deepBtn);
        controls.appendChild(modeSeg);

        // Deep options popover (only offered in deep mode)
        const optsAnchor = el('div', 'rdr-popover-anchor');
        const optsBtn = button('rdr-btn rdr-btn-icon rdr-opts-btn', 'options');
        optsBtn.title = tr('options');
        optsBtn.setAttribute('aria-label', tr('options'));
        optsBtn.setAttribute('aria-haspopup', 'dialog');
        optsBtn.appendChild(UI.iconEl('sliders', 16));
        optsBtn.appendChild(el('span', 'rdr-btn-label', tr('options')));
        const optsPop = el('div', 'rdr-popover rdr-opts-pop');
        optsPop.setAttribute('role', 'dialog');
        optsPop.setAttribute('aria-label', tr('options'));
        optsPop.appendChild(el('div', 'rdr-pop-title', tr('options')));

        const profSel = el('select', 'rdr-select');
        [
            ['homelab_250', tr('profile_homelab')],
            ['top_1000', tr('profile_top1000')],
            ['custom', tr('profile_custom')]
        ].forEach(([v, l]) => { const o = el('option', '', l); o.value = v; profSel.appendChild(o); });
        const profLbl = el('label', 'rdr-field-label');
        profLbl.appendChild(el('span', 'rdr-label', tr('port_profile')));
        profLbl.appendChild(field('', profSel));
        profLbl.appendChild(helper(tr('opt_profile_help')));
        optsPop.appendChild(profLbl);

        const customPortsLbl = el('label', 'rdr-field-label');
        customPortsLbl.appendChild(el('span', 'rdr-label', tr('custom_ports')));
        const customPortsIn = el('input', 'rdr-input rdr-mono-input');
        customPortsIn.type = 'text';
        customPortsIn.placeholder = tr('custom_ports_hint');
        customPortsIn.spellcheck = false;
        customPortsLbl.appendChild(customPortsIn);
        customPortsLbl.appendChild(helper(tr('opt_ports_help')));
        customPortsLbl.hidden = true;
        optsPop.appendChild(customPortsLbl);

        const spdSel = el('select', 'rdr-select');
        [
            ['polite', tr('speed_polite')],
            ['balanced', tr('speed_balanced')],
            ['fast', tr('speed_fast')]
        ].forEach(([v, l]) => { const o = el('option', '', l); o.value = v; spdSel.appendChild(o); });
        const spdLbl = el('label', 'rdr-field-label');
        spdLbl.appendChild(el('span', 'rdr-label', tr('speed_profile')));
        spdLbl.appendChild(field('', spdSel));
        spdLbl.appendChild(helper(tr('opt_speed_help')));
        optsPop.appendChild(spdLbl);

        const snmpRow = el('label', 'rdr-checkbox-row');
        const snmpCb = el('input');
        snmpCb.type = 'checkbox';
        snmpRow.appendChild(snmpCb);
        const snmpText = el('span', 'rdr-checkbox-text');
        snmpText.appendChild(el('span', '', tr('enable_snmp')));
        snmpText.appendChild(helper(tr('opt_snmp_warn')));
        snmpRow.appendChild(snmpText);
        optsPop.appendChild(snmpRow);

        optsAnchor.appendChild(optsBtn);
        optsAnchor.appendChild(optsPop);
        controls.appendChild(optsAnchor);
        deck.appendChild(controls);

        // --- Start / Stop share one slot ---
        const slot = el('div', 'rdr-deck-slot');
        const startBtn = button('rdr-btn rdr-btn-primary rdr-start', 'start');
        startBtn.appendChild(UI.iconEl('radar', 15));
        startBtn.appendChild(el('span', 'rdr-btn-text', tr('start_scan')));
        const stopBtn = button('rdr-btn rdr-btn-danger rdr-stop', 'stop');
        const stopSpin = el('span', 'rdr-spinner');
        const stopText = el('span', 'rdr-btn-text', tr('stop_scan'));
        stopBtn.appendChild(stopSpin);
        stopBtn.appendChild(stopText);
        stopBtn.hidden = true;
        slot.appendChild(startBtn);
        slot.appendChild(stopBtn);
        deck.appendChild(slot);

        // --- History, delete, export ---
        const tail = el('div', 'rdr-deck-tail');
        const historySel = el('select', 'rdr-select');
        historySel.setAttribute('aria-label', tr('history'));
        historySel.title = tr('history');
        historySel.setAttribute('data-act', 'history');
        const historyField = field('clock', historySel);
        historyField.classList.add('rdr-history-field');
        const delScanBtn = button('rdr-btn rdr-btn-icon rdr-btn-ghost', 'delete-scan');
        delScanBtn.appendChild(UI.iconEl('trash', 16));
        delScanBtn.title = tr('delete_scan');
        delScanBtn.setAttribute('aria-label', tr('delete_scan'));

        const expAnchor = el('div', 'rdr-popover-anchor');
        const expBtn = button('rdr-btn rdr-export-btn', 'export');
        expBtn.setAttribute('aria-haspopup', 'menu');
        expBtn.title = tr('export');
        expBtn.appendChild(UI.iconEl('download', 15));
        expBtn.appendChild(el('span', 'rdr-btn-text', tr('export')));
        expBtn.appendChild(UI.iconEl('caret-down', 12));
        const expPop = el('div', 'rdr-popover rdr-export-menu');
        expPop.setAttribute('role', 'menu');
        const expItems = [];
        [
            ['json', 'JSON', tr('export_json_desc'), 'box-in'],
            ['csv', 'CSV', tr('export_csv_desc'), 'table'],
            ['md', 'Markdown', tr('export_md_desc'), 'legend']
        ].forEach(([fmt, name, desc, ic]) => {
            const mi = button('rdr-menu-item', 'export-' + fmt);
            mi.setAttribute('role', 'menuitem');
            mi.appendChild(UI.iconEl(ic, 16));
            const txt = el('span', 'rdr-menu-text');
            txt.appendChild(el('span', 'rdr-menu-name', name));
            txt.appendChild(el('span', 'rdr-menu-desc', desc));
            mi.appendChild(txt);
            mi.addEventListener('click', () => { expPopover.close(false); actions.exportReport(fmt); });
            expPop.appendChild(mi);
            expItems.push(mi);
        });
        expAnchor.appendChild(expBtn);
        expAnchor.appendChild(expPop);
        const monitors = button('rdr-btn rdr-mon-launch', 'monitors');
        monitors.title = tr('mon_title');
        monitors.setAttribute('aria-label', tr('mon_title'));
        monitors.append(UI.iconEl('shield-check', 16), el('span', '', tr('mon_title')));
        monitors.addEventListener('click', () => actions.showMonitors());
        tail.appendChild(monitors);
        tail.appendChild(historyField);
        tail.appendChild(delScanBtn);
        tail.appendChild(expAnchor);
        deck.appendChild(tail);

        // Phone layout: the controls and the tail live in a drawer below the row.
        const moreBtn = button('rdr-btn rdr-btn-icon rdr-deck-more', 'deck-more');
        moreBtn.title = tr('deck_more');
        moreBtn.setAttribute('aria-label', tr('deck_more'));
        moreBtn.setAttribute('aria-expanded', 'false');
        moreBtn.appendChild(UI.iconEl('sliders', 16));
        moreBtn.addEventListener('click', () => {
            const open = !deck.classList.contains('is-drawer-open');
            deck.classList.toggle('is-drawer-open', open);
            moreBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
        });
        deck.appendChild(moreBtn);

        // --- Popovers: keep inside the app, move focus in, arrow keys in the menu ---
        function clamp(panel) {
            panel.style.setProperty('--rdr-pop-x', '0px');
            const rr = app.root.getBoundingClientRect();
            const pr = panel.getBoundingClientRect();
            let dx = 0;
            if (pr.right > rr.right - 8) dx = rr.right - 8 - pr.right;
            if (pr.left + dx < rr.left + 8) dx = rr.left + 8 - pr.left;
            if (dx) panel.style.setProperty('--rdr-pop-x', Math.round(dx) + 'px');
        }
        const optsPopover = UI.popover({
            trigger: optsBtn,
            panel: optsPop,
            root: app.root,
            onOpen: () => { clamp(optsPop); profSel.focus(); }
        });
        const expPopover = UI.popover({
            trigger: expBtn,
            panel: expPop,
            root: app.root,
            onOpen: () => { clamp(expPop); expItems[0].focus(); }
        });
        expPop.addEventListener('keydown', (ev) => {
            if (ev.key !== 'ArrowDown' && ev.key !== 'ArrowUp') return;
            const i = expItems.indexOf(document.activeElement);
            const next = expItems[(i + (ev.key === 'ArrowDown' ? 1 : expItems.length - 1) + expItems.length) % expItems.length];
            next.focus();
            ev.preventDefault();
        });

        // --- Banners, status strip, filter bar ---
        const bannersEl = el('div', 'rdr-banners');
        const pipeline = window.RadarStrip.createPipeline(app);
        const filter = window.RadarStrip.createFilterBar(app);

        // --- Events ---
        subnetSelect.addEventListener('change', () => {
            cidrField.hidden = subnetSelect.value !== '__custom__';
            if (subnetSelect.value !== '__custom__') state.subnet = subnetSelect.value;
            else cidrInput.focus();
        });
        quickBtn.addEventListener('click', () => { state.mode = 'quick'; app.prefs.set('mode', 'quick'); syncControls(); });
        deepBtn.addEventListener('click', () => { state.mode = 'deep'; app.prefs.set('mode', 'deep'); syncControls(); });
        profSel.addEventListener('change', () => {
            state.portProfile = profSel.value;
            app.prefs.set('portProfile', profSel.value);
            customPortsLbl.hidden = profSel.value !== 'custom';
            clamp(optsPop);
        });
        spdSel.addEventListener('change', () => { state.speed = spdSel.value; app.prefs.set('speed', spdSel.value); });
        snmpCb.addEventListener('change', () => { state.enableSnmp = snmpCb.checked; });
        startBtn.addEventListener('click', () => actions.startScan());
        stopBtn.addEventListener('click', () => actions.stopScan());
        delScanBtn.addEventListener('click', () => actions.deleteScan());
        historySel.addEventListener('change', () => actions.openScan(historySel.value));

        // --- Context line ---
        function contextText() {
            const run = state.currentRun;
            if (state.cancelling) return tr('cancelling');
            if (state.scanning) {
                const prog = (run && run.progress) || {};
                const pct = Math.floor(Math.max(0, Math.min(100, prog.percent || 0)) / 5) * 5;
                return tr('ctx_scanning') + ' · ' + pipeline.phaseLabel(prog.phase || '') + ' · ' + pct + '%';
            }
            if (run) {
                const parts = [];
                if (run.subnet) parts.push(run.subnet);
                const count = (run.summary && run.summary.total_hosts) || state.hosts.length;
                parts.push(tr('stat_devices') + ': ' + count);
                if (run.started_at) {
                    const when = app.fmt.relTime(run.started_at);
                    if (when) parts.push(when);
                }
                return parts.join(' · ');
            }
            return tr('subtitle');
        }

        function renderContext() {
            const text = contextText();
            if (brandSub.textContent !== text) brandSub.textContent = text;
            brandSub.title = text;
        }
        const ctxTimer = setInterval(renderContext, 30000);

        function syncControls() {
            const failed = !!state.loadFailed;
            // Start waits for the first /state answer and for its own request (a second click can never start a second scan).
            const starting = !!state.starting || !!state.loading;
            const locked = state.readonly || state.enabled === false || failed;
            const busy = state.scanning;
            app.root.classList.toggle('is-scanning', busy);
            startBtn.hidden = busy;
            startBtn.disabled = locked || starting;
            startBtn.classList.toggle('is-busy', starting && !locked);
            startBtn.setAttribute('aria-busy', starting && !locked ? 'true' : 'false');
            startBtn.title = state.enabled === false ? tr('disabled_hint') : (failed ? tr('err_load_title') : (state.readonly ? tr('start_readonly_hint') : (state.loading ? tr('stage_loading') : tr('start_scan'))));
            stopBtn.hidden = !busy;
            // Stop is deliberately NOT locked by read-only: cancelling an active scan stays allowed there (design record, decision 2; the server route has no read-only guard).
            stopBtn.disabled = state.cancelling;
            stopText.textContent = state.cancelling ? tr('cancelling') : tr('stop_scan');
            delScanBtn.disabled = locked || !state.currentRun || state.scanning;
            expBtn.disabled = !state.currentRun || failed;
            quickBtn.classList.toggle('is-active', state.mode === 'quick');
            deepBtn.classList.toggle('is-active', state.mode === 'deep');
            quickBtn.setAttribute('aria-pressed', state.mode === 'quick' ? 'true' : 'false');
            deepBtn.setAttribute('aria-pressed', state.mode === 'deep' ? 'true' : 'false');
            const deep = state.mode === 'deep';
            optsAnchor.hidden = !deep;
            if (!deep) optsPopover.close(false);
            subnetSelect.disabled = busy || state.enabled === false || failed;
            cidrInput.disabled = busy || failed;
            quickBtn.disabled = deepBtn.disabled = busy || state.enabled === false || failed;
            optsBtn.disabled = busy || failed;
            if (profSel.value !== state.portProfile) profSel.value = state.portProfile;
            if (spdSel.value !== state.speed) spdSel.value = state.speed;
            snmpCb.checked = !!state.enableSnmp;
            customPortsLbl.hidden = state.portProfile !== 'custom';
            historySel.disabled = busy || failed || !state.history.length;
            renderContext();
        }

        // Layout mode (first run, load error, off) changed: banners and the filter bar follow.
        let modeSig = '';
        function syncMode() {
            const mode = app.viewMode ? app.viewMode() : 'ready';
            filter.setBare(mode !== 'ready' || (!state.hosts.length && !state.scanning));
            if (mode !== modeSig) {
                modeSig = mode;
                renderBanners();
            }
        }

        // --- Banners ---
        const BANNER_ICON = { err: 'alert-octagon', warn: 'alert-triangle', info: 'info' };
        function banner(def) {
            const b = el('div', 'rdr-banner rdr-banner-' + def.kind);
            b.setAttribute('role', def.kind === 'err' ? 'alert' : 'status');
            b.setAttribute('data-banner', def.id);
            const ic = UI.iconEl(BANNER_ICON[def.kind], 16);
            ic.classList.add('rdr-banner-icon');
            b.appendChild(ic);
            const body = el('div', 'rdr-banner-body');
            body.appendChild(el('strong', 'rdr-banner-title', def.title));
            if (def.text) body.appendChild(el('span', 'rdr-banner-text', def.text));
            if (def.code) body.appendChild(el('code', 'rdr-banner-code rdr-mono', def.code));
            // A banner with a short summary expands to the full text (chevron always offered).
            if (def.more) {
                b.setAttribute('data-more', 'true');
                body.appendChild(el('span', 'rdr-banner-full', def.more));
            }
            b.appendChild(body);
            const acts = el('div', 'rdr-banner-actions');
            if (def.retry) {
                const r = button('rdr-btn rdr-btn-sm', 'banner-retry');
                r.appendChild(UI.iconEl('refresh', 13));
                r.appendChild(el('span', 'rdr-btn-text', tr('banner_retry')));
                r.addEventListener('click', def.retry);
                acts.appendChild(r);
            }
            const ex = button('rdr-btn rdr-btn-icon rdr-btn-sm rdr-btn-ghost rdr-banner-expand', 'banner-expand');
            ex.title = tr('banner_expand');
            ex.setAttribute('aria-label', tr('banner_expand'));
            ex.setAttribute('aria-expanded', 'false');
            ex.hidden = !def.more;
            ex.appendChild(UI.iconEl('chevron-down', 14));
            ex.addEventListener('click', () => {
                const on = b.classList.toggle('is-expanded');
                ex.setAttribute('aria-expanded', on ? 'true' : 'false');
            });
            acts.appendChild(ex);
            const dis = button('rdr-btn rdr-btn-icon rdr-btn-sm rdr-btn-ghost', 'banner-dismiss');
            dis.title = tr('banner_dismiss');
            dis.setAttribute('aria-label', tr('banner_dismiss'));
            dis.appendChild(UI.iconEl('close', 14));
            dis.addEventListener('click', def.dismiss);
            acts.appendChild(dis);
            b.appendChild(acts);
            return b;
        }

        // The expand chevron only shows when the text is actually cut off.
        function updateBannerOverflow() {
            bannersEl.querySelectorAll('.rdr-banner').forEach(b => {
                const body = b.querySelector('.rdr-banner-body');
                const ex = b.querySelector('.rdr-banner-expand');
                if (!body || !ex || b.hasAttribute('data-more')) return;
                ex.hidden = !(b.classList.contains('is-expanded') || body.scrollWidth > body.clientWidth + 1);
            });
        }
        const bannerObs = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(updateBannerOverflow) : null;
        if (bannerObs) bannerObs.observe(bannersEl);

        function dockerKey() {
            return String((state.dockerNotice && state.dockerNotice.network_mode) || 'default');
        }

        function renderBanners() {
            bannersEl.textContent = '';
            const mode = app.viewMode ? app.viewMode() : 'ready';
            // A failed first load is explained once, by the stage (or the empty list) with its own retry button.
            if (state.error && !(state.loadFailed && state.error.kind === 'load')) {
                bannersEl.appendChild(banner({
                    id: 'error',
                    kind: 'err',
                    title: state.error.title,
                    text: state.error.message,
                    code: state.error.code,
                    retry: state.error.retry,
                    dismiss: () => { state.error = null; state.errorMsg = ''; renderBanners(); }
                }));
            }
            const dismissedDocker = app.prefs.get('dockerDismissed', {}) || {};
            if (mode !== 'off' && state.dockerNotice && state.dockerNotice.limited_l2 && !dismissedDocker[dockerKey()]) {
                bannersEl.appendChild(banner({
                    id: 'docker',
                    kind: 'warn',
                    title: tr('docker_bridge_title'),
                    text: tr('docker_bridge_summary'),
                    more: tr('docker_bridge_body'),
                    dismiss: () => {
                        const map = Object.assign({}, dismissedDocker);
                        map[dockerKey()] = true;
                        app.prefs.set('dockerDismissed', map);
                        renderBanners();
                    }
                }));
            }
            if (mode !== 'off' && state.readonly && !state.dismissedReadonly) {
                bannersEl.appendChild(banner({
                    id: 'readonly',
                    kind: 'info',
                    title: tr('readonly_title'),
                    text: tr('readonly_banner'),
                    dismiss: () => { state.dismissedReadonly = true; renderBanners(); }
                }));
            }
            requestAnimationFrame(updateBannerOverflow);
        }

        // --- Target and history ---
        function renderInterfaces() {
            const keep = subnetSelect.value;
            subnetSelect.textContent = '';
            if (state.loadFailed) {
                const ph = el('option', '', tr('deck_unavailable'));
                ph.value = '';
                subnetSelect.appendChild(ph);
                cidrField.hidden = true;
                return;
            }
            state.interfaces.forEach(iface => {
                const o = el('option', '', iface.name + ' · ' + iface.cidr + ' (' + iface.host_count + ')');
                o.value = iface.cidr;
                if (iface.is_default) o.selected = true;
                subnetSelect.appendChild(o);
            });
            const cust = el('option', '', tr('subnet_custom'));
            cust.value = '__custom__';
            subnetSelect.appendChild(cust);
            if (state.interfaces.length && !state.subnet) {
                const def = state.interfaces.find(i => i.is_default) || state.interfaces[0];
                state.subnet = def.cidr;
                subnetSelect.value = def.cidr;
            } else if (keep && Array.from(subnetSelect.options).some(o => o.value === keep)) {
                subnetSelect.value = keep;
            }
        }

        function historyWhen(date) {
            const d = new Date(date);
            if (Number.isNaN(d.getTime())) return '';
            try {
                const time = new Intl.DateTimeFormat(lang, { hour: '2-digit', minute: '2-digit' }).format(d);
                const startOf = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
                const days = Math.round((startOf(d) - startOf(new Date())) / 86400000);
                if (days === 0 || days === -1) {
                    const word = new Intl.RelativeTimeFormat(lang, { numeric: 'auto' }).format(days, 'day');
                    return word.charAt(0).toLocaleUpperCase(lang) + word.slice(1) + ' ' + time;
                }
                return new Intl.DateTimeFormat(lang, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(d);
            } catch (_) {
                return d.toLocaleString();
            }
        }

        function renderHistory() {
            historySel.textContent = '';
            if (!state.history.length) {
                const o = el('option', '', state.loadFailed ? tr('deck_unavailable') : tr('history_empty'));
                o.value = '';
                historySel.appendChild(o);
                historySel.disabled = true;
                return;
            }
            historySel.disabled = state.scanning;
            state.history.forEach(item => {
                const parts = [];
                parts.push(item.started_at ? historyWhen(item.started_at) : item.id);
                parts.push(item.mode === 'deep' ? tr('mode_deep') : tr('mode_quick'));
                const n = item.summary && item.summary.total_hosts;
                if (n) parts.push(tr('stat_devices') + ': ' + n);
                if (item.status === 'cancelled') parts.push(tr('run_cancelled'));
                else if (item.status === 'failed') parts.push(tr('run_failed'));
                const o = el('option', '', parts.join(' · '));
                o.value = item.id;
                if (state.currentRun && state.currentRun.id === item.id) o.selected = true;
                historySel.appendChild(o);
            });
        }

        return {
            el: deck,
            bannersEl,
            pipelineEl: pipeline.el,
            filterEl: filter.el,
            searchInput: filter.searchInput,
            syncControls,
            syncMode,
            renderBanners,
            renderPipeline: () => { pipeline.render(); renderContext(); },
            phaseLabel: pipeline.phaseLabel,
            renderFacetCounts: () => { filter.renderFacetCounts(); pipeline.syncFacet(); },
            renderCount: filter.renderCount,
            renderInterfaces,
            renderHistory,
            syncView: filter.syncView,
            syncSort: filter.syncSort,
            syncPanel: filter.syncPanel,
            setSearchValue: filter.setSearchValue,
            focusSearch: filter.focusSearch,
            // The subnet the user picked (custom CIDR text when "custom" is chosen).
            getTarget: () => (subnetSelect.value === '__custom__' ? cidrInput.value.trim() : subnetSelect.value),
            getCustomPorts: () => (state.portProfile === 'custom' ? customPortsIn.value.trim() : ''),
            closePopovers: () => { optsPopover.close(false); expPopover.close(false); },
            closeDrawer: () => {
                if (!deck.classList.contains('is-drawer-open')) return false;
                deck.classList.remove('is-drawer-open');
                moreBtn.setAttribute('aria-expanded', 'false');
                moreBtn.focus();
                return true;
            },
            dispose: () => {
                clearInterval(ctxTimer);
                if (bannerObs) bannerObs.disconnect();
                optsPopover.dispose();
                expPopover.dispose();
                filter.dispose();
            }
        };
    }

    window.RadarDeck = { create };
})();
