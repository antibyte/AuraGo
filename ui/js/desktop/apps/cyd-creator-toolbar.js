// CYD Creator toolbar (P.toolbar), with the banners and window states around it: one row over the project view with the way home, the project and
// its board, the Design | Code switch, the state chips and the actions. Versions, Export, Devices and
// mail form one group that becomes a menu card behind "more" on narrow windows (CSS decides). Built
// once per project view by cyd-creator-app.js, which keeps the wiring of the actions.
(function () {
    'use strict';

    const P = window.CYDCreatorParts = window.CYDCreatorParts || {};
    const COMPACT_WIDTH = 620;
    // The save state: the icon in front of the label; "dirty" keeps the dot the pill draws itself.
    const SAVE_ICONS = { saved: 'check', saving: '', offline: 'cloud-off', locked: 'lock', failed: 'alert', conflict: 'error', dirty: '' };

    function chip(dataset, icon, text, tone) {
        const { el } = P.util;
        const node = el('span', { class: 'cydc-pill cydc-chip-state', dataset, hidden: true },
            P.ui.icon(icon), el('span', { class: 'cydc-chip-label' }, text));
        node.title = text;
        if (tone) node.dataset.tone = tone;
        return node;
    }

    // build returns the header and the references the app wires and renders.
    function build(inst) {
        const { el } = P.util;
        const t = inst.t;
        const v = {};
        const action = (name, key, icon, kind, cls) => P.ui.button({
            label: t(key), icon, kind, cls, dataset: { ccAction: name }, attrs: { title: t(key) }
        });

        v.homeBtn = P.ui.iconButton({ label: t('cyd_creator.toolbar.home'), icon: 'chevron-left', cls: 'cydc-toolbar-home', dataset: { ccAction: 'home' } });
        v.title = el('span', { class: 'cydc-project-title', dataset: { ccProjectTitle: '' } });
        v.boardChip = el('span', { class: 'cydc-board-chip' });
        // The segments keep the button frame and add .cydc-seg.
        v.modeDesign = action('mode-design', 'cyd_creator.toolbar.design', 'layout-design', '', 'cydc-seg');
        v.modeCode = action('mode-code', 'cyd_creator.toolbar.code', 'file-code', '', 'cydc-seg');
        v.modeSim = action('mode-simulator', 'cyd_creator.sim.title', 'terminal', '', 'cydc-seg');
        v.modeDesign.setAttribute('aria-pressed', 'true');
        v.modeCode.setAttribute('aria-pressed', 'false');

        v.readonlyChip = chip({ ccReadonlyState: '' }, 'eye', t('cyd_creator.app.readonly'), 'warning');
        v.streamChip = chip({ ccStreamState: '' }, 'unplug', t('cyd_creator.app.reconnecting'), 'warning');
        v.saveLabel = el('span', { class: 'cydc-chip-label' });
        v.saveIcon = el('span', { class: 'cydc-save-icon', 'aria-hidden': 'true' });
        v.saveChip = el('span', { class: 'cydc-pill cydc-save', role: 'status', dataset: { ccSaveState: '' } }, v.saveIcon, v.saveLabel);

        v.revisionsBtn = action('revisions', 'cyd_creator.toolbar.revisions', 'history', 'ghost');
        v.exportBtn = action('export', 'cyd_creator.toolbar.export', 'export', 'ghost');
        v.otaBtn = action('ota', 'cyd_creator.toolbar.ota', 'devices', 'ghost');
        v.flashBtn = action('flash', 'cyd_creator.toolbar.flash', 'flash');
        v.buildBtn = action('build', 'cyd_creator.toolbar.build', 'hammer', 'primary');

        v.moreBtn = P.ui.iconButton({ label: t('cyd_creator.toolbar.more'), icon: 'more', cls: 'cydc-toolbar-morebtn', dataset: { ccAction: 'more' }, attrs: { 'aria-haspopup': 'true', 'aria-expanded': 'false' } });
        v.group = el('div', { class: 'cydc-toolbar-group' }, v.revisionsBtn, v.exportBtn, v.otaBtn);
        v.more = el('div', { class: 'cydc-toolbar-more' }, v.moreBtn, v.group);
        v.actions = el('div', { class: 'cydc-toolbar-actions' }, v.flashBtn, v.buildBtn);

        v.toolbar = el('header', { class: 'cydc-toolbar', role: 'toolbar', 'aria-label': t('cyd_creator.toolbar.label') },
            v.homeBtn,
            el('div', { class: 'cydc-toolbar-project' }, v.title, v.boardChip),
            el('div', { class: 'cydc-segmented cydc-mode', role: 'group', 'aria-label': t('cyd_creator.toolbar.mode') }, v.modeDesign, v.modeCode, v.modeSim),
            el('span', { class: 'cydc-dock-spacer' }),
            el('div', { class: 'cydc-toolbar-state' }, v.readonlyChip, v.streamChip, v.saveChip),
            el('span', { class: 'cydc-toolbar-divider', 'aria-hidden': 'true' }),
            v.more,
            el('span', { class: 'cydc-toolbar-divider', 'aria-hidden': 'true' }),
            v.actions);
        return v;
    }

    function setOpen(v, open) {
        v.more.dataset.ccOpen = open ? 'true' : 'false';
        v.moreBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
    }

    // wire connects the "more" card (open, Escape, outside press, after an action) and keeps the mail
    // button in the right place when the window crosses the compact width. b is the view's bag.
    function wire(inst, v, b) {
        const isOpen = () => v.more.dataset.ccOpen === 'true';
        const close = focus => {
            if (!isOpen()) return;
            setOpen(v, false);
            if (focus) v.moreBtn.focus();
        };
        setOpen(v, false);
        b.on(v.moreBtn, 'click', () => setOpen(v, !isOpen()));
        // Capture phase: the action runs after the card is closed, so a dialog it opens takes the
        // focus last and returns it to the "more" button.
        b.on(v.group, 'click', () => close(true), true);
        b.on(v.more, 'keydown', event => {
            if (event.key !== 'Escape' || !isOpen()) return;
            event.preventDefault();
            event.stopPropagation();
            close(true);
        });
        b.on(document, 'pointerdown', event => {
            if (isOpen() && typeof v.more.contains === 'function' && !v.more.contains(event.target)) close(false);
        }, true);
        if (typeof ResizeObserver !== 'function') return;
        // The work runs after the observer's turn: moving the mail button there would loop it.
        const apply = () => {
            const width = inst.root.clientWidth || 0;
            const compact = width > 0 && width <= COMPACT_WIDTH;
            if (compact === !!v.compact) return;
            v.compact = compact;
            close(false);
            // A dock that is already open becomes the sheet of the compact layout.
            if (compact && inst.dock && !inst.dock.el.classList.contains('is-collapsed')) inst.bus.emit('dock:open');
            if (inst.emailBinding && typeof inst.emailBinding.refresh === 'function') inst.emailBinding.refresh();
        };
        const observer = new ResizeObserver(() => (typeof requestAnimationFrame === 'function' ? requestAnimationFrame(apply) : apply()));
        observer.observe(v.toolbar);
        b.add(() => observer.disconnect());
    }

    // mailSlot is where the desktop's mail button goes: the right end of the bar, or the menu card.
    function mailSlot(v) { return v.compact ? v.group : v.actions; }

    function render(inst, v, state) {
        const t = inst.t;
        const project = inst.project || {};
        v.title.textContent = project.name || '';
        v.title.title = project.name || '';
        const board = ((inst.caps && inst.caps.boards) || []).find(x => x.id === project.board);
        v.boardChip.textContent = board ? board.label : (project.board || '');
        v.boardChip.title = board ? board.label + ' · ' + t.or('cyd_creator.board.status_' + board.status, board.status) : '';
        const can = state.can;
        v.flashBtn.hidden = !can.flash;
        v.otaBtn.hidden = !can.ota;
        v.exportBtn.hidden = !can.export;
        const blocker = state.blocker;
        v.buildBtn.disabled = !!blocker || !!state.running;
        v.buildBtn.title = blocker ? t(blocker) : (state.running ? t('cyd_creator.build.status_running') : t('cyd_creator.toolbar.build_hint'));
        P.ui.setBusy(v.buildBtn, !!state.running);
        v.readonlyChip.hidden = !inst.readonly;
    }

    // renderSave shows the save state (the worst of layout and code); the icon changes only with the
    // state, so a running spinner is not restarted by every keystroke.
    function renderSave(inst, v, state, detail) {
        const label = inst.t('cyd_creator.code.state_' + state);
        v.saveLabel.textContent = label;
        v.saveChip.hidden = !!inst.readonly;
        v.saveChip.title = detail || label;
        if (v.saveState === state) return;
        v.saveState = state;
        v.saveChip.dataset.state = state;
        const icon = SAVE_ICONS[state] || '';
        v.saveIcon.replaceChildren(...(state === 'saving' ? [P.util.el('span', { class: 'cydc-spinner' })] : (icon ? [P.ui.icon(icon)] : [])));
        v.saveIcon.hidden = !icon && state !== 'saving';
    }

    // ── banners and window states ──

    // problemDetail shows details.problem of CYD_DISABLED (a generic reason, no paths or secrets).
    function problemDetail(err) {
        const problem = err && err.details && typeof err.details.problem === 'string' ? err.details.problem : '';
        return problem ? P.util.el('code', { class: 'cydc-banner-detail', text: problem }) : null;
    }

    // stateCard fills the window when the CYD Creator cannot be used: icon, title, reason, Retry.
    function stateCard(inst, spec) {
        const { el } = P.util;
        const retry = P.ui.button({ label: inst.t('cyd_creator.app.retry'), icon: 'reset', kind: 'primary', dataset: { ccAction: 'retry' } });
        retry.addEventListener('click', spec.retry);
        return el('div', { class: 'cydc-state-card', dataset: { ccState: spec.titleKey } },
            el('span', { class: 'cydc-empty-icon', 'aria-hidden': 'true' }, P.ui.icon(spec.icon)),
            el('h2', { text: inst.t(spec.titleKey) }),
            el('p', { text: spec.text }),
            spec.detail || null,
            el('div', { class: 'cydc-state-actions' }, retry));
    }

    function loading(inst) {
        const { el } = P.util;
        return el('div', { class: 'cydc-loading', role: 'status' },
            el('span', { class: 'cydc-spinner', 'aria-hidden': 'true' }), el('span', { text: inst.t('cyd_creator.app.loading') }));
    }

    // banner builds a callout: the parts first, the icon last (P.ui.callout does the same).
    function banner(tone, icon, dataset, parts) {
        const { el } = P.util;
        return el('div', { class: 'cydc-banner cydc-banner--' + tone, role: 'status', dataset }, parts, P.ui.icon(icon));
    }

    // toolchain renders the state of the build tools tc into container (toolbar slot, start screen).
    function toolchain(inst, container, tc, pull) {
        const { el } = P.util;
        const t = inst.t;
        if (!container) return;
        const update = tc.simulator_update_required && !inst.caps.simulator_disabled;
        if (tc.docker_available && tc.present && !update && !tc.pulling) { container.replaceChildren(); container.hidden = true; return; }
        container.hidden = false;
        if (!tc.docker_available) {
            container.replaceChildren(banner('danger', 'error', { ccToolchainState: 'docker' },
                el('span', { class: 'cydc-banner-text' },
                    el('strong', { text: t('cyd_creator.error.CYD_DOCKER_UNAVAILABLE') }), ' ', el('span', { text: t('cyd_creator.app.docker_help') }))));
            return;
        }
        if (tc.pulling) {
            const percent = Math.round(P.util.clamp(tc.progress, 0, 1) * 100);
            const label = t('cyd_creator.app.toolchain_pulling', { percent });
            container.replaceChildren(banner('info', 'download', { ccToolchainState: 'pulling' }, [
                el('span', { class: 'cydc-banner-text', text: label }),
                el('progress', { class: 'cydc-progress', max: '100', value: String(percent), 'aria-label': label })
            ]));
            return;
        }
        const action = update ? 'cyd_creator.app.toolchain_update' : 'cyd_creator.app.toolchain_pull';
        const message = update ? 'cyd_creator.app.toolchain_simulator' : 'cyd_creator.app.toolchain_missing';
        const button = P.ui.button({
            label: t(tc.error ? 'cyd_creator.app.toolchain_retry' : action), icon: tc.error ? 'reset' : 'download',
            dataset: { ccAction: 'pull-toolchain' }, attrs: inst.readonly ? { disabled: true } : null
        });
        button.addEventListener('click', pull);
        container.replaceChildren(banner(tc.error ? 'danger' : 'warn', tc.error ? 'error' : 'alert', { ccToolchainState: tc.error ? 'error' : update ? 'update' : 'missing' }, [
            el('span', { class: 'cydc-banner-text', text: t(tc.error ? 'cyd_creator.error.CYD_IMAGE_PULL_FAILED' : message) }),
            tc.error ? el('code', { class: 'cydc-banner-detail', text: String(tc.error) }) : null,
            el('div', { class: 'cydc-banner-actions' }, button)
        ]));
    }

    P.toolbar = { build, wire, render, renderSave, mailSlot, problemDetail, stateCard, loading, toolchain };
})();
