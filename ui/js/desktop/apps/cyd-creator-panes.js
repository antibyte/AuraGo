// CYD Creator pane bar (P.panes): on narrow windows the workbench shows the canvas or the editor on
// top and one sheet below it. The bar picks the sheet (Screens, Widgets, Properties, Agent; Files and
// Agent in code mode) by setting data-cc-pane on the workbench; the panes are the existing hosts and
// no node moves. CSS shows the bar and applies the choice only at compact width. Pressing the picked
// segment again folds the sheet away.
(function () {
    'use strict';

    const P = window.CYDCreatorParts = window.CYDCreatorParts || {};
    const PANES = [
        { id: 'screens', mode: 'design', icon: 'screens', key: 'cyd_creator.app.pane_screens', designer: true },
        { id: 'widgets', mode: 'design', icon: 'grid', key: 'cyd_creator.app.pane_widgets', designer: true },
        { id: 'properties', mode: 'design', icon: 'sliders', key: 'cyd_creator.app.panel_properties' },
        { id: 'files', mode: 'code', icon: 'folder', key: 'cyd_creator.app.pane_files' },
        { id: 'agent', mode: 'both', icon: 'sparkles', key: 'cyd_creator.app.panel_agent' }
    ];

    // create(inst, v): v is the project view (workbench, tabs' hosts). Returns {el, show, sync}.
    function create(inst, v) {
        const { el } = P.util;
        const t = inst.t;
        const picked = { design: 'properties', code: 'files' };
        const hosts = {
            screens: v.screensHost, widgets: v.paletteHost, properties: v.inspectorHost, agent: v.agentHost, files: v.codeHost
        };
        Object.keys(hosts).forEach(id => {
            const host = hosts[id];
            if (host && !host.getAttribute('id')) host.setAttribute('id', inst.domId('pane-' + id));
        });
        const bar = el('div', { class: 'cydc-panebar', role: 'tablist', 'aria-label': t('cyd_creator.app.panes') });
        const tabs = PANES.map(pane => {
            const label = t(pane.key);
            const button = el('button', {
                type: 'button', role: 'tab', class: 'cydc-pane-tab', dataset: { ccPaneTab: pane.id },
                'aria-selected': 'false', 'aria-controls': hosts[pane.id] && hosts[pane.id].getAttribute('id'),
                title: label, 'aria-label': label
            }, P.ui.icon(pane.icon), el('span', { class: 'cydc-pane-label' }, label));
            bar.appendChild(button);
            return { pane, button };
        });

        const mode = () => (inst.mode === 'code' ? 'code' : 'design');
        const offered = () => tabs.filter(x => (x.pane.mode === 'both' || x.pane.mode === mode()) && (!x.pane.designer || !!inst.designer));

        function sync() {
            bar.hidden = inst.mode === 'simulator';
            if (bar.hidden) { v.workbench.dataset.ccPane = 'none'; return; }
            const shown = offered();
            let current = picked[mode()];
            if (current !== 'none' && !shown.some(x => x.pane.id === current)) current = picked[mode()] = shown[0].pane.id;
            v.workbench.dataset.ccPane = current;
            tabs.forEach(x => {
                const on = x.pane.id === current;
                x.button.hidden = !shown.includes(x);
                x.button.setAttribute('aria-selected', on ? 'true' : 'false');
                x.button.tabIndex = on || (current === 'none' && x === shown[0]) ? 0 : -1;
            });
        }

        // show picks a pane of the current mode (showPanel and reveal move the sheet this way).
        function show(id) {
            if (!offered().some(x => x.pane.id === id)) return;
            picked[mode()] = id;
            sync();
        }

        // choose is the user's press: the picked pane folds away, the panels follow their tabs.
        function choose(id) {
            // Compact windows: the dock folds when a sheet is picked (one sheet at a time).
            if (v.compact && inst.dock && picked[mode()] !== id) inst.dock.setCollapsed(true);
            if (picked[mode()] === id) {
                picked[mode()] = 'none';
                sync();
                return;
            }
            picked[mode()] = id;
            if (id === 'properties' || id === 'agent') inst.showPanel(id);
            sync();
        }

        tabs.forEach(x => {
            x.button.addEventListener('click', () => choose(x.pane.id));
            x.button.addEventListener('keydown', event => {
                const list = offered();
                const at = list.indexOf(x);
                let next = null;
                if (event.key === 'ArrowRight') next = list[(at + 1) % list.length];
                else if (event.key === 'ArrowLeft') next = list[(at - 1 + list.length) % list.length];
                else if (event.key === 'Home') next = list[0];
                else if (event.key === 'End') next = list[list.length - 1];
                if (!next) return;
                event.preventDefault();
                if (picked[mode()] !== next.pane.id) choose(next.pane.id);
                next.button.focus();
            });
        });

        inst.projectBag.add(inst.bus.on('mode:changed', sync));
        inst.projectBag.add(inst.bus.on('dock:open', () => {
            if (!v.compact) return;
            picked[mode()] = 'none';
            sync();
        }));
        sync();
        return { el: bar, show, sync };
    }

    P.panes = { create };
})();
