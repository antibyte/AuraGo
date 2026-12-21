/* radar-deck.js - command deck, banners container, status strip and filter bar */
(function () {
    'use strict';

    const UI = window.RadarUI;
    const el = UI.el;

    function create(app) {
        const tr = app.tr;
        const state = app.state;
        const actions = app.actions;

        // --- Command deck ---
        const deck = el('div', 'rdr-deck');
        const brand = el('div', 'rdr-brand');
        const brandIcon = el('div', 'rdr-brand-icon');
        brandIcon.innerHTML = UI.icon('radar', 15);
        brand.appendChild(brandIcon);
        const brandText = el('div', '');
        brandText.appendChild(el('div', 'rdr-brand-title', tr('title')));
        brandText.appendChild(el('div', 'rdr-brand-sub', tr('subtitle')));
        brand.appendChild(brandText);
        deck.appendChild(brand);

        const subnetSelect = el('select', 'rdr-select');
        subnetSelect.setAttribute('aria-label', tr('subnet_label'));
        subnetSelect.setAttribute('data-act', 'subnet');
        const cidrInput = el('input', 'rdr-input rdr-cidr-input');
        cidrInput.type = 'text';
        cidrInput.placeholder = tr('subnet_placeholder');
        cidrInput.setAttribute('aria-label', tr('subnet_custom'));
        cidrInput.setAttribute('data-act', 'cidr');
        cidrInput.hidden = true;

        const modeSeg = el('div', 'rdr-seg');
        modeSeg.setAttribute('role', 'group');
        const quickBtn = el('button', 'rdr-seg-btn is-active', tr('mode_quick'));
        quickBtn.type = 'button';
        quickBtn.title = tr('mode_quick_hint');
        quickBtn.setAttribute('data-act', 'mode-quick');
        const deepBtn = el('button', 'rdr-seg-btn', tr('mode_deep'));
        deepBtn.type = 'button';
        deepBtn.title = tr('mode_deep_hint');
        deepBtn.setAttribute('data-act', 'mode-deep');
        modeSeg.appendChild(quickBtn);
        modeSeg.appendChild(deepBtn);

        // Deep options popover
        const optsAnchor = el('div', 'rdr-popover-anchor');
        const optsBtn = el('button', 'rdr-btn', tr('options'));
        optsBtn.type = 'button';
        optsBtn.setAttribute('data-act', 'options');
        optsBtn.setAttribute('aria-haspopup', 'dialog');
        const optsPop = el('div', 'rdr-popover');

        const profLbl = el('label', 'rdr-field-label', tr('port_profile'));
        const profSel = el('select', 'rdr-select');
        [
            ['homelab_250', tr('profile_homelab')],
            ['top_1000', tr('profile_top1000')],
            ['custom', tr('profile_custom')]
        ].forEach(([v, l]) => { const o = el('option', '', l); o.value = v; profSel.appendChild(o); });
        profLbl.appendChild(profSel);
        optsPop.appendChild(profLbl);

        const customPortsLbl = el('label', 'rdr-field-label', tr('custom_ports'));
        const customPortsIn = el('input', 'rdr-input');
        customPortsIn.type = 'text';
        customPortsIn.placeholder = tr('custom_ports_hint');
        customPortsLbl.appendChild(customPortsIn);
        customPortsLbl.hidden = true;
        optsPop.appendChild(customPortsLbl);

        const spdLbl = el('label', 'rdr-field-label', tr('speed_profile'));
        const spdSel = el('select', 'rdr-select');
        [
            ['polite', tr('speed_polite')],
            ['balanced', tr('speed_balanced')],
            ['fast', tr('speed_fast')]
        ].forEach(([v, l]) => { const o = el('option', '', l); o.value = v; spdSel.appendChild(o); });
        spdSel.value = 'balanced';
        spdLbl.appendChild(spdSel);
        optsPop.appendChild(spdLbl);

        const snmpRow = el('label', 'rdr-checkbox-row');
        const snmpCb = el('input');
        snmpCb.type = 'checkbox';
        snmpRow.appendChild(snmpCb);
        snmpRow.appendChild(el('span', '', tr('enable_snmp')));
        optsPop.appendChild(snmpRow);

        optsAnchor.appendChild(optsBtn);
        optsAnchor.appendChild(optsPop);
        const optsPopover = UI.popover({ trigger: optsBtn, panel: optsPop, root: app.root });

        const startBtn = el('button', 'rdr-btn rdr-btn-primary', tr('start_scan'));
        startBtn.type = 'button';
        startBtn.setAttribute('data-act', 'start');
        const stopBtn = el('button', 'rdr-btn rdr-btn-danger', tr('stop_scan'));
        stopBtn.type = 'button';
        stopBtn.setAttribute('data-act', 'stop');
        stopBtn.hidden = true;

        const ctrlGroup = el('div', 'rdr-control-group');
        ctrlGroup.appendChild(subnetSelect);
        ctrlGroup.appendChild(cidrInput);
        ctrlGroup.appendChild(modeSeg);
        ctrlGroup.appendChild(optsAnchor);
        ctrlGroup.appendChild(startBtn);
        ctrlGroup.appendChild(stopBtn);
        deck.appendChild(ctrlGroup);

        deck.appendChild(el('div', 'rdr-deck-spacer'));

        const historySel = el('select', 'rdr-select rdr-history-select');
        historySel.setAttribute('aria-label', tr('history'));
        historySel.setAttribute('data-act', 'history');
        const delScanBtn = el('button', 'rdr-btn rdr-btn-icon');
        delScanBtn.type = 'button';
        delScanBtn.innerHTML = UI.icon('trash', 15);
        delScanBtn.title = tr('delete_scan');
        delScanBtn.setAttribute('aria-label', tr('delete_scan'));
        delScanBtn.setAttribute('data-act', 'delete-scan');

        const expAnchor = el('div', 'rdr-popover-anchor');
        const expBtn = el('button', 'rdr-btn', tr('export'));
        expBtn.type = 'button';
        expBtn.setAttribute('data-act', 'export');
        expBtn.setAttribute('aria-haspopup', 'menu');
        const expPop = el('div', 'rdr-popover rdr-export-menu');
        const expPopover = UI.popover({ trigger: expBtn, panel: expPop, root: app.root });
        [
            ['json', tr('export_json')],
            ['csv', tr('export_csv')],
            ['md', tr('export_md')]
        ].forEach(([fmt, label]) => {
            const mi = el('button', 'rdr-menu-item', label);
            mi.type = 'button';
            mi.setAttribute('data-act', 'export-' + fmt);
            mi.addEventListener('click', () => { expPopover.close(false); actions.exportReport(fmt); });
            expPop.appendChild(mi);
        });
        expAnchor.appendChild(expBtn);
        expAnchor.appendChild(expPop);

        const rightGroup = el('div', 'rdr-control-group');
        rightGroup.appendChild(historySel);
        rightGroup.appendChild(delScanBtn);
        rightGroup.appendChild(expAnchor);
        deck.appendChild(rightGroup);

        // --- Banners, status strip, filter bar ---
        const bannersEl = el('div', 'rdr-banners');
        const pipeline = window.RadarStrip.createPipeline(app);
        const filter = window.RadarStrip.createFilterBar(app);

        // --- Events ---
        subnetSelect.addEventListener('change', () => {
            cidrInput.hidden = subnetSelect.value !== '__custom__';
            if (subnetSelect.value !== '__custom__') state.subnet = subnetSelect.value;
        });
        quickBtn.addEventListener('click', () => { state.mode = 'quick'; syncControls(); });
        deepBtn.addEventListener('click', () => { state.mode = 'deep'; syncControls(); });
        profSel.addEventListener('change', () => {
            state.portProfile = profSel.value;
            customPortsLbl.hidden = profSel.value !== 'custom';
        });
        spdSel.addEventListener('change', () => { state.speed = spdSel.value; });
        snmpCb.addEventListener('change', () => { state.enableSnmp = snmpCb.checked; });
        startBtn.addEventListener('click', () => actions.startScan());
        stopBtn.addEventListener('click', () => actions.stopScan());
        delScanBtn.addEventListener('click', () => actions.deleteScan());
        historySel.addEventListener('change', () => actions.openScan(historySel.value));

        function syncControls() {
            startBtn.hidden = state.scanning;
            startBtn.disabled = state.readonly;
            stopBtn.hidden = !state.scanning;
            stopBtn.disabled = state.cancelling;
            stopBtn.textContent = state.cancelling ? tr('cancelling') : tr('stop_scan');
            delScanBtn.disabled = state.readonly || !state.currentRun || state.scanning;
            expBtn.disabled = !state.currentRun;
            quickBtn.classList.toggle('is-active', state.mode === 'quick');
            deepBtn.classList.toggle('is-active', state.mode === 'deep');
        }

        function renderBanners() {
            bannersEl.textContent = '';
            if (state.errorMsg) {
                const b = el('div', 'rdr-banner rdr-banner-err');
                b.appendChild(el('span', 'rdr-banner-dot'));
                b.appendChild(el('span', '', state.errorMsg));
                bannersEl.appendChild(b);
            }
            if (state.dockerNotice && state.dockerNotice.limited_l2) {
                const b = el('div', 'rdr-banner rdr-banner-warn');
                b.appendChild(el('span', 'rdr-banner-dot'));
                const wrap = el('div', '');
                wrap.appendChild(el('strong', '', tr('docker_bridge_title') + ': '));
                wrap.appendChild(el('span', '', tr('docker_bridge_body')));
                b.appendChild(wrap);
                bannersEl.appendChild(b);
            }
            if (state.readonly) {
                const b = el('div', 'rdr-banner rdr-banner-info');
                b.appendChild(el('span', 'rdr-banner-dot'));
                b.appendChild(el('span', '', tr('readonly_banner')));
                bannersEl.appendChild(b);
            }
        }

        function renderInterfaces() {
            subnetSelect.textContent = '';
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
            }
        }

        function renderHistory() {
            historySel.textContent = '';
            if (!state.history.length) {
                const o = el('option', '', tr('history_empty'));
                o.value = '';
                historySel.appendChild(o);
                return;
            }
            state.history.forEach(item => {
                const when = item.started_at ? new Date(item.started_at).toLocaleString() : item.id;
                const modeLbl = item.mode === 'deep' ? tr('mode_deep') : tr('mode_quick');
                const o = el('option', '', modeLbl + ' · ' + item.subnet + ' · ' + when);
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
            renderBanners,
            renderPipeline: pipeline.render,
            renderFacetCounts: filter.renderFacetCounts,
            renderInterfaces,
            renderHistory,
            syncView: filter.syncView,
            setSearchValue: filter.setSearchValue,
            focusSearch: filter.focusSearch,
            // The subnet the user picked (custom CIDR text when "custom" is chosen).
            getTarget: () => (subnetSelect.value === '__custom__' ? cidrInput.value.trim() : subnetSelect.value),
            getCustomPorts: () => (state.portProfile === 'custom' ? customPortsIn.value.trim() : ''),
            closePopovers: () => { optsPopover.close(false); expPopover.close(false); },
            dispose: () => { optsPopover.dispose(); expPopover.dispose(); }
        };
    }

    window.RadarDeck = { create };
})();
