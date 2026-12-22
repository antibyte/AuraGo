(function () {
    'use strict';

    // The frame around the regions: the choices this viewer keeps, the workspaces, the panels with their splitters, the
    // timeline height, inert regions, renders that wait for a pressed pointer, and the popovers of the header.
    const P = window.VideoStudioParts;
    const { PREF_TIMELINE, PREF_VIEW } = P;
    const clamp = (...args) => P.clamp(...args);
    const esc = (...args) => P.esc(...args);
    const icon = (...args) => P.icon(...args);
    const loadProjects = (...args) => P.loadProjects(...args);
    const mutate = (...args) => P.mutate(...args);
    const renderJobs = (...args) => P.renderJobs(...args);
    const renderJobsButton = (...args) => P.renderJobsButton(...args);
    const saveProject = (...args) => P.saveProject(...args);
    const showNotice = (...args) => P.showNotice(...args);
    const tr = (...args) => P.tr(...args);
    const updateTransform = (...args) => P.updateTransform(...args);
    const writePref = (...args) => P.writePref(...args);
    // The app's own breakpoints; the stylesheets use the same widths.
    const PHONE = 650, NARROW = 920, COMPACT_HEIGHT = 820;
    const isPhone = s => s.app.clientWidth <= PHONE;
    const isNarrow = s => s.app.clientWidth <= NARROW;

    // ---- The choices this viewer keeps (localStorage). A damaged value falls back field by field. ----
    const LIBRARY_TABS = ['media', 'text', 'stickers', 'effects', 'transitions', 'ai'];
    function readView() {
        let raw = null;
        try { raw = JSON.parse(P.readPref(PREF_VIEW) || 'null'); } catch (_) { raw = null; }
        const from = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
        const record = value => (value && typeof value === 'object' && !Array.isArray(value) ? value : {});
        const width = value => (Number.isFinite(value) && value >= 120 && value <= 900 ? value : null);
        const flag = (value, fallback) => (typeof value === 'boolean' ? value : fallback);
        const flags = (value, base) => Object.fromEntries(Object.keys(base).map(key => [key, flag(record(value)[key], base[key])]));
        const names = { video: 'picture', title: 'text', image: 'picture', audio: 'sound' };
        const scopes = (Array.isArray(from.colourScopes) ? from.colourScopes : []).filter((name, at, list) => /^[a-z]{1,20}$/.test(name) && list.indexOf(name) === at);
        return {
            v: 1, lib: width(from.lib), insp: width(from.insp), inspHalf: flag(from.inspHalf, false),
            folds: Object.fromEntries(Object.entries(record(from.folds)).filter(([, value]) => typeof value === 'boolean')),
            itab: Object.fromEntries(Object.keys(names).map(kind => { const value = record(from.itab)[kind]; return [kind, typeof value === 'string' && /^[a-z]{1,20}$/.test(value) ? value : names[kind]]; })),
            libOpen: flag(from.libOpen, true), inspOpen: flag(from.inspOpen, true), ltab: LIBRARY_TABS.includes(from.ltab) ? from.ltab : 'media',
            linked: flag(from.linked, true), keepSpeed: flag(from.keepSpeed, false), keepRamp: flag(from.keepRamp, false),
            guides: flags(from.guides, { safe: false, title: false, centre: false }),
            colourScopes: scopes.length ? scopes : ['waveform', 'parade', 'vector'], sort: typeof from.sort === 'string' && /^[a-z_-]{1,20}$/.test(from.sort) ? from.sort : 'date'
        };
    }
    function writeView(s) { clearTimeout(s.viewTimer); s.viewTimer = 0; writePref(PREF_VIEW, JSON.stringify(s.view)); }
    function saveView(s) { clearTimeout(s.viewTimer); s.viewTimer = window.setTimeout(() => writeView(s), 300); }
    // Alt, or the switched off "select picture and sound together", acts on a clip without its partners.
    function unlinked(s, altKey) { return !!altKey || !!s.view && s.view.linked === false; }

    // ---- No rebuild under a pressed pointer ----
    // Runs fn now (true), or keeps it as the region's next render while the pointer is held down inside that region (false).
    // A region with several independent parts names them: 'header:jobs' waits for the header and replaces only itself.
    function whenFree(s, region, fn) {
        const queue = s.heldQueue || (s.heldQueue = new Map());
        queue.delete(region);
        if (s.held && s.held === String(region).split(':')[0]) { queue.set(region, fn); return false; }
        fn();
        return true;
    }
    function release(s, token) {
        if (s.disposed || token !== s.heldToken) return;
        s.held = '';
        const waiting = s.heldQueue ? Array.from(s.heldQueue.values()) : [];
        if (s.heldQueue) s.heldQueue.clear();
        waiting.forEach(fn => { if (!s.disposed) fn(); });
    }
    function wireHold(s) {
        const signal = s.abort.signal, later = () => { const token = s.heldToken; window.setTimeout(() => release(s, token), 0); };
        s.held = ''; s.heldToken = 0; s.heldQueue = new Map();
        s.app.addEventListener('pointerdown', event => { const region = event.target.closest('[data-region]'); s.held = region ? region.dataset.region : ''; s.heldToken++; }, { signal, capture: true });
        // The handlers of a click or a change draw at once and can set the focus in what they drew.
        ['click', 'change'].forEach(type => s.app.addEventListener(type, () => { s.held = ''; }, { signal, capture: true }));
        ['pointerup', 'pointercancel', 'blur'].forEach(type => window.addEventListener(type, later, { signal, capture: true }));
        // The list of a native select swallows the pointerup: the next move without a button ends the hold.
        window.addEventListener('pointermove', event => { if (s.held && !event.buttons) later(); }, { signal, capture: true, passive: true });
    }

    // ---- Workspaces ----
    const WORKSPACES = ['start', 'plan', 'edit', 'colour', 'export'];
    const WORKSPACE_NAMES = { start: ['projects', 'Projects'], plan: ['plan.modePlan', 'Plan'], edit: ['cmdWsEdit', 'Edit'], colour: ['cmdWsColour', 'Colour'], export: ['export', 'Export'] };
    function inWorkspace(s, names) { return (Array.isArray(names) ? names : String(names || '').split(' ')).includes(s.workspace); }
    function planOffered(s) { const tab = s.q('[data-plan-switch]'); return !!window.VideoStudioPlan && !!tab && !tab.hidden; }
    // Closes what floats above the workspace that is left, and the modes that belong to it.
    function leaveWorkspace(s, from, to) {
        if (P.closeMenu) P.closeMenu(s, false);
        if (P.closeMarkerPopover) P.closeMarkerPopover(s, false);
        closePopovers(s, null, false);
        if (P.palette && s.palette) P.palette.close(s, false);
        if (P.closeSheet && s.sheet) P.closeSheet(s, { focus: false });
        if (s.app.classList.contains('vs-show-inspector')) setInspectorOpen(s, false, false);
        s.compare = '';
        if (s.cropMode && P.setCropMode) P.setCropMode(s, false);
        if (s.maskMode && to !== 'colour' && P.setMaskMode) P.setMaskMode(s, false);
        if (from === 'edit' && s.stageMode === 'source' && P.setStageMode) P.setStageMode(s, 'timeline');
        if ((to === 'plan' || to === 'start') && s.preview && s.preview.isPlaying()) s.preview.pause();
    }
    function markWorkspace(s) {
        const name = s.workspace, exportButton = s.q('.vs-export-button');
        s.app.dataset.mode = name;
        const tabs = Array.from(s.app.querySelectorAll('[role="tab"][data-workspace]')), here = tabs.some(tab => tab.dataset.workspace === name) ? name : 'edit';
        tabs.forEach(tab => { tab.setAttribute('aria-selected', String(tab.dataset.workspace === name)); tab.tabIndex = tab.dataset.workspace === here ? 0 : -1; });
        if (exportButton) exportButton.setAttribute('aria-pressed', String(name === 'export'));
        const title = s.q('[data-mode-name]'), back = s.q('[data-back-name]');
        if (title) title.textContent = tr(s, ...WORKSPACE_NAMES[name]);
        if (back) back.textContent = s.project ? tr(s, 'backToProject', 'Back to “{{name}}”').split('{{name}}').join(s.project.name || tr(s, 'untitled', 'Untitled project')) : '';
        const backButton = s.q('[data-action="back-to-project"]');
        if (backButton) backButton.hidden = !s.project;
    }
    // Shows a workspace; false when it was refused and nothing changed. The project, the playhead and the loaded media stay.
    function setWorkspace(s, name, { focus = true } = {}) {
        if (!WORKSPACES.includes(name) || s.disposed || s.wsBusy) return false;
        const from = s.workspace, exportButton = s.q('.vs-export-button');
        if (name === from) return true;
        if (s.timelineDragging || s.fieldGesture || name !== 'start' && !s.project || name === 'plan' && !planOffered(s)) return false;
        if (name === 'export' && (!exportButton || exportButton.disabled)) {
            if (!P.refuse(s) && exportButton) showNotice(s, '', exportButton.title, false, { kind: 'info' });
            return false;
        }
        const active = document.activeElement, inApp = !!active && s.app.contains(active), Plan = window.VideoStudioPlan;
        s.wsBusy = true;
        try {
            if (name === 'plan' && !s.planMode && !Plan.setMode(s, true)) return false;
            leaveWorkspace(s, from, name);
            if (name === 'export' || name === 'start') s.returnTo = from === 'start' ? 'edit' : from;
            s.workspace = name;
            markWorkspace(s);
            if (Plan && name !== 'plan' && s.planMode) Plan.setMode(s, false);
            P.notify(P.onWorkspace, s, name, from);
            P.renderUI(s);
            fit(s);
        } finally { s.wsBusy = false; }
        if (focus) focusWorkspace(s, name, from, inApp ? active : null);
        else if (inApp) keepFocus(s);
        // Until the export workspace has its own form, the dialog is the form.
        if (name === 'export' && !(P.regions.exportForm && P.regions.exportForm.markup) && P.openExport) P.openExport(s);
        return true;
    }
    // A control that is no longer visible has lost the focus to the page: the app takes it, so its keys go on working.
    function keepFocus(s) {
        const active = document.activeElement;
        if (!active || active === document.body || s.app.contains(active) && !active.getClientRects().length) s.app.focus({ preventScroll: true });
    }
    function focusWorkspace(s, name, from, active) {
        const onTab = active && active.matches('[data-workspace]') && active.getClientRects().length;
        const start = name === 'start' ? s.q('[data-start] [aria-current="true"], [data-start] [data-autofocus]') || s.q('[data-start] button:not(:disabled)') : null;
        const target = start || (from === 'export' && !onTab ? s.q('.vs-export-button') : null);
        if (target && !target.disabled && target.getClientRects().length) target.focus({ preventScroll: true });
        else keepFocus(s);
    }
    // Keeps the workspace in step with the project and the plan mode, whoever changed them (a project was deleted, the agent
    // was switched off, a module set the plan mode itself).
    function syncWorkspace(s) {
        if (s.wsBusy || s.disposed || !s.app || !s.workspace) return;
        const wanted = !s.project ? (s.studioLoaded ? 'start' : s.workspace) : s.planMode ? 'plan' : s.workspace === 'plan' ? 'edit' : s.workspace;
        if (wanted === s.workspace) { markWorkspace(s); return; }
        const from = s.workspace;
        s.wsBusy = true;
        try {
            leaveWorkspace(s, from, wanted);
            s.workspace = wanted;
            markWorkspace(s);
            P.notify(P.onWorkspace, s, wanted, from);
            if (s.project) P.renderUI(s);
            fit(s);
        } finally { s.wsBusy = false; }
        keepFocus(s);
    }
    // The button that opens and closes the inspector and is visible now: the drawer's, the one in the phone bar, the edge tab.
    function inspectorToggle(s) {
        const buttons = Array.from(s.app.querySelectorAll('[data-action="toggle-inspector"], [data-sheet-button="clip"]')).filter(button => button.getClientRects().length && !button.disabled);
        return buttons.find(button => isPhone(s) ? button.matches('[data-sheet-button]') : button.matches(isNarrow(s) ? '.vs-drawer-button' : '.vs-edge-tab')) || buttons[0] || null;
    }
    const actions = (s, action) => s.app.querySelectorAll(`[data-action="${action}"]`);
    // The view menu of the monitor bar, until the viewer brings its own (a P.onClick entry before this one, or P.openViewMenu).
    function openViewMenu(s, button) {
        if (P.openViewMenu) { P.openViewMenu(s, button); return; }
        const box = button.getBoundingClientRect(), scopes = s.q('[data-action="scopes"]'), range = s.q('[data-action="range-render"]');
        P.openMenu(s, box.left, box.bottom + 4, [
            { label: tr(s, 'safeGuides', 'Safe area & center guides'), icon: 'guides', checked: !!s.safeGuides, run: () => toggleGuides(s) },
            { label: tr(s, 'scopes', 'Scopes'), icon: 'scopes', checked: !!(s.scopes && s.scopes.open), disabled: !scopes, run: () => scopes.click() },
            { separator: true },
            { label: tr(s, 'exportCompositeFrame', 'Export current frame (PNG)'), icon: 'frameOut', disabled: !range || range.disabled || !P.exportCompositeFrame, run: () => P.exportCompositeFrame(s) }
        ], tr(s, 'mediaView', 'View'), () => button);
    }
    function toggleGuides(s) {
        s.safeGuides = !s.safeGuides;
        const guides = s.q('[data-stage-guides]');
        if (guides) guides.hidden = !s.safeGuides;
        actions(s, 'safe-guides').forEach(item => item.setAttribute('aria-pressed', String(!!s.safeGuides)));
    }
    function onClick(s, event) {
        const tab = event.target.closest('[data-workspace]');
        if (tab) { setWorkspace(s, tab.dataset.workspace); return true; }
        const button = event.target.closest('[data-action]'), action = button && !button.disabled ? button.dataset.action : '';
        if (action === 'ws-edit') setWorkspace(s, 'edit');
        else if (action === 'back-to-project') setWorkspace(s, s.returnTo && s.returnTo !== 'start' ? s.returnTo : 'edit');
        else if (action === 'inspector-size') { s.view.inspHalf = !s.view.inspHalf; saveView(s); syncPanels(s); fit(s); }
        else if (action === 'project-versions') P.openVersions(s);
        else if (action === 'view-menu') openViewMenu(s, button);
        else if (action === 'linked') { s.view.linked = !s.view.linked; saveView(s); actions(s, 'linked').forEach(item => item.setAttribute('aria-pressed', String(s.view.linked))); }
        else if (action === 'monitor-mute') { s.muted = !s.muted; if (s.preview && s.preview.setMuted) s.preview.setMuted(s.muted); actions(s, 'monitor-mute').forEach(item => item.setAttribute('aria-pressed', String(s.muted))); }
        else if (action === 'duplicate-project') { if (!P.refuse(s)) P.openDuplicateProject(s, s.projectId); }
        else return false;
        return true;
    }
    function onKeyFirst(s, event) {
        const target = event.target;
        // Escape in the project name gives the old name back before the popover closes.
        if (event.key === 'Escape' && target.matches('[data-project-rename]')) { target.value = s.project ? s.project.name || '' : ''; return false; }
        const tab = target.closest('[role="tab"][data-workspace]');
        if (!tab || event.ctrlKey || event.metaKey || event.altKey || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return false;
        const tabs = Array.from(s.app.querySelectorAll('[role="tab"][data-workspace]')).filter(item => item.getClientRects().length), at = tabs.indexOf(tab);
        const next = tabs[event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : (at + (event.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length];
        event.preventDefault();
        event.stopPropagation();
        if (next && setWorkspace(s, next.dataset.workspace)) next.focus({ preventScroll: true });
        return true;
    }
    (P.onClick = P.onClick || []).push(onClick);
    (P.onKeyFirst = P.onKeyFirst || []).push(onKeyFirst);
    // The project name ends its edit when the field is left.
    (P.onChange = P.onChange || []).push((s, event) => { if (!event.target.matches('[data-project-rename]')) return false; storeName(s, event.target.value); return true; });
    (P.onDispose = P.onDispose || []).push(s => { if (s.viewTimer) writeView(s); });

    // ---- Inert regions ----
    // Dialogs, the command search and the narrow drawer are modal: everything behind them is inert, so Tab, Space and clicks
    // cannot reach the editor underneath. A phone sheet covers only the timeline; the picture above it stays in use.
    function syncInert(s) {
        if (!s.app) return;
        const modal = !!s.palette || !!s.q('[data-modal-host] .vs-modal, [data-conflict-host] .vs-modal');
        const drawer = s.app.classList.contains('vs-show-inspector'), covered = !!s.sheet;
        s.app.querySelectorAll(':scope > .vs-toolbar, :scope > .vs-disabled, :scope > .vs-start, :scope > .vs-deck, :scope > .vs-resize, :scope > .vs-timeline-panel, :scope > .vs-phone-bar').forEach(el => {
            el.inert = modal || drawer || covered && el.matches('.vs-resize, .vs-timeline-panel');
        });
        s.app.querySelectorAll(':scope > .vs-workspace > *').forEach(el => { el.inert = modal || drawer && !el.matches('.vs-inspector, .vs-inspector-scrim'); });
    }

    // ---- Panels ----
    // Shows the panels as this viewer left them and tells every button that opens or closes one.
    function syncPanels(s) {
        // Without the phone region the library lies over the timeline there and starts closed.
        const app = s.app, narrow = isNarrow(s), strip = isPhone(s) && !P.openSheet;
        const library = strip ? !!s.libraryPhone : narrow && s.libraryNarrow != null ? s.libraryNarrow : s.view.libOpen;
        if (!narrow && app.classList.contains('vs-show-inspector')) setInspectorOpen(s, false, false);
        app.classList.toggle('vs-hide-library', !library);
        app.classList.toggle('vs-hide-inspector', !narrow && !s.view.inspOpen);
        app.classList.toggle('vs-insp-half', s.view.inspHalf);
        const inspector = narrow ? app.classList.contains('vs-show-inspector') : s.view.inspOpen;
        const tell = (action, open, name, key, fallback) => app.querySelectorAll(`[data-action="${action}"]`).forEach(button => {
            button.setAttribute('aria-expanded', String(open));
            if (button.matches('.vs-edge-tab')) { const text = tr(s, key + (open ? 'Close' : 'Open'), (open ? 'Close the ' : 'Open the ') + fallback); button.setAttribute('aria-label', text); button.title = text; }
        });
        tell('toggle-library', isPhone(s) && P.openSheet ? !!s.sheet : library, 'library', 'library', 'library');
        tell('toggle-inspector', isPhone(s) && P.openSheet ? s.sheet === 'clip' : inspector, 'inspector', 'inspector', 'inspector');
        app.querySelectorAll('[data-action="inspector-size"]').forEach(button => button.setAttribute('aria-pressed', String(s.view.inspHalf)));
    }
    function setLibraryOpen(s, open) {
        if (isPhone(s) && P.openSheet) { if (open) P.openSheet(s, 'media'); else P.closeSheet(s, { focus: false }); return; }
        if (isPhone(s)) s.libraryPhone = !!open;
        else if (isNarrow(s)) s.libraryNarrow = !!open;
        else if (s.view.libOpen !== !!open) { s.view.libOpen = !!open; saveView(s); }
        syncPanels(s);
        fit(s);
    }
    // Above 920 px a panel, down to 651 px a drawer (a modal dialog over the editor), on phones a sheet.
    function setInspectorOpen(s, open, moveFocus) {
        const app = s.app, inspector = s.q('.vs-inspector'), narrow = isNarrow(s);
        if (isPhone(s) && P.openSheet) { if (open) P.openSheet(s, 'clip'); else if (s.sheet === 'clip') P.closeSheet(s, { focus: false }); return; }
        if (!narrow && s.view.inspOpen !== !!open && !app.classList.contains('vs-show-inspector')) { s.view.inspOpen = !!open; saveView(s); }
        app.classList.toggle('vs-show-inspector', !!open && narrow);
        if (narrow && open) {
            inspector.setAttribute('role', 'dialog'); inspector.setAttribute('aria-modal', 'true');
        } else {
            inspector.removeAttribute('role'); inspector.removeAttribute('aria-modal');
        }
        syncPanels(s);
        syncInert(s);
        if (narrow && open && moveFocus) (Array.from(inspector.querySelectorAll('button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled)')).find(item => item.getClientRects().length) || inspector).focus({ preventScroll: true });
        if (!narrow) fit(s);
    }
    // The height above which a message would cover the monitor switch.
    function syncDrawer(s) {
        const workspace = s.q('.vs-workspace'), bar = s.q('.vs-monitor-bar');
        if (!workspace || !s.app) return;
        s.app.style.setProperty('--vs-notice-top', workspace.offsetTop + (bar ? bar.offsetHeight : 0) + 'px');
    }

    // ---- Splitters: drag, arrow keys, double-click or Enter for the width that follows the window ----
    const SPLITS = {
        library: { key: 'lib', css: '--vs-lib-drag', min: 178, share: .34, sign: 1, open: s => !s.app.classList.contains('vs-hide-library'), size: s => { const library = s.q('.vs-library'), rail = s.q('.vs-library > .vs-rail'); return library.offsetWidth - (rail ? rail.offsetWidth : 0); } },
        inspector: { key: 'insp', css: '--vs-insp-drag', min: 288, share: .36, sign: -1, open: s => !s.app.classList.contains('vs-hide-inspector'), size: s => s.q('.vs-inspector').offsetWidth }
    };
    const widest = (s, split) => Math.max(split.min, Math.floor(Math.min(460, s.app.clientWidth * split.share)));
    function applyWidths(s) {
        Object.values(SPLITS).forEach(split => {
            const width = s.view[split.key];
            // The kept width stays as it is; a small window only shows less of it.
            if (width == null) s.app.style.removeProperty(split.css); else s.app.style.setProperty(split.css, clamp(width, split.min, widest(s, split)) + 'px');
        });
    }
    function describeSplits(s) {
        Object.entries(SPLITS).forEach(([name, split]) => {
            const handle = s.q(`[data-split="${name}"]`);
            if (!handle) return;
            const open = split.open(s), now = open ? split.size(s) : 0;
            handle.setAttribute('aria-valuemin', String(split.min));
            handle.setAttribute('aria-valuemax', String(widest(s, split)));
            handle.setAttribute('aria-valuenow', String(Math.max(0, now)));
            handle.setAttribute('aria-valuetext', open ? now + ' px' : tr(s, 'panelClosed', 'Closed'));
        });
    }
    function wireSplits(s) {
        const signal = s.abort.signal;
        Object.entries(SPLITS).forEach(([name, split]) => {
            const handle = s.q(`[data-split="${name}"]`);
            if (!handle) return;
            let start = null;
            const set = (width, keep) => { s.view[split.key] = width == null ? null : Math.round(clamp(width, split.min, widest(s, split))); if (keep) saveView(s); applyWidths(s); describeSplits(s); };
            const end = event => {
                if (!start || event.pointerId != null && start.pointer !== event.pointerId) return;
                const moved = start.moved;
                start = null;
                handle.classList.remove('is-dragging');
                s.app.classList.remove('is-resizing-x');
                if (moved) saveView(s);
            };
            handle.addEventListener('pointerdown', event => {
                if (event.button !== 0 || start || event.target.closest('button') || !split.open(s)) return;
                start = { x: event.clientX, width: split.size(s), pointer: event.pointerId, moved: false };
                try { handle.setPointerCapture(event.pointerId); } catch (_) { /* synthetic pointer */ }
                handle.classList.add('is-dragging');
                s.app.classList.add('is-resizing-x');
                handle.focus({ preventScroll: true });
                event.preventDefault();
            }, { signal });
            handle.addEventListener('pointermove', event => {
                if (!start || start.pointer !== event.pointerId || !start.moved && event.clientX === start.x) return;
                start.moved = true;
                set(start.width + split.sign * (event.clientX - start.x), false);
            }, { signal });
            ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(type => handle.addEventListener(type, end, { signal }));
            window.addEventListener('blur', end, { signal });
            handle.addEventListener('dblclick', event => { if (!event.target.closest('button') && split.open(s)) set(null, true); }, { signal });
            handle.addEventListener('keydown', event => {
                if (event.target !== handle || event.ctrlKey || event.metaKey || event.altKey || !split.open(s)) return;
                const step = { ArrowLeft: -16, ArrowRight: 16 }[event.key];
                if (step) set(split.size(s) + split.sign * step, true);
                else if (event.key === 'Home') set(split.min, true);
                else if (event.key === 'End') set(widest(s, split), true);
                else if (event.key === 'Enter') set(null, true);
                else return;
                event.preventDefault();
            }, { signal });
        });
    }

    // ---- Timeline height ----
    // The one place that sets it (--vs-timeline-h), together with the space of the header and a banner (--vs-top).
    // It runs after every change of size; other modules call P.fit(s).
    function fit(s) { if (s.fit) s.fit(); }
    function wireResize(s) {
        const handle = s.q('[data-resize]'), panel = s.q('.vs-timeline-panel'), center = s.q('.vs-center'), stage = s.q('.vs-preview-stage');
        const signal = s.abort.signal, saved = Number(P.readPref(PREF_TIMELINE));
        const height = selector => { const el = s.q(selector); return el ? el.offsetHeight : 0; };
        let preferred = Number.isFinite(saved) && saved >= 120 ? saved : null;
        let minimum, maximum, transportHeight = 0;
        const setHeight = wanted => {
            const value = Math.round(clamp(wanted, minimum, maximum));
            s.app.style.setProperty('--vs-timeline-h', value + 'px');
            handle.setAttribute('aria-valuenow', String(value));
            handle.setAttribute('aria-valuetext', value + ' px');
            return value;
        };
        const measure = () => {
            const app = s.app, W = app.clientWidth, H = app.clientHeight, full = document.fullscreenElement;
            // While the picture fills the screen, its own size says nothing about the window. (The whole desktop in full
            // screen is an ordinary window size.)
            if (s.disposed || !W || full && app.contains(full)) return;
            const phone = W <= PHONE, compact = H < COMPACT_HEIGHT, top = height('.vs-toolbar') + height('[data-disabled]');
            app.style.setProperty('--vs-top', top + 'px');
            syncPanels(s);
            applyWidths(s);
            describeSplits(s);
            if (panel.offsetHeight) {
                const air = phone ? 0 : compact ? 6 : clamp(6 + (H - 860) * .1, 6, 12);
                // The source monitor hides the transport; the split stays where it is.
                transportHeight = height('.vs-transport') || transportHeight || (compact ? 44 : 48);
                const available = H - top - height('.vs-phone-bar');
                const overhead = height('.vs-monitor-bar') + transportHeight + 2 * air + (phone ? height('.vs-scopes-dock') : 0);
                const ratio = Math.min(.5625, s.project ? s.project.height / s.project.width : .5625);
                // What a picture as wide as its column leaves, and the share the timeline gets at least.
                const rest = available - overhead - (center.clientWidth - 2 * air) * ratio;
                const share = compact ? clamp(H - 456, 200, 285) : Math.max(300, H * .383 - 23);
                const auto = phone ? available - overhead - Math.min(W * .5625, H * .34) : Math.max(share, Math.min(H * .6, rest));
                minimum = Math.min(phone ? 180 : 156, Math.floor(available * .45));
                maximum = Math.max(minimum, Math.floor(available - overhead - Math.min(150, available * .26)));
                handle.setAttribute('aria-valuemin', String(minimum));
                handle.setAttribute('aria-valuemax', String(maximum));
                setHeight(phone ? auto : preferred ?? auto);
            }
            updateTransform(s);
            syncDrawer(s);
            P.notify(P.onLayout, s);
        };
        s.fit = measure;
        // Defer layout writes to keep a resize of the observed preview out of its own observer delivery.
        if (typeof ResizeObserver === 'function') {
            let frame = 0;
            s.resizeObserver = new ResizeObserver(() => {
                if (!frame) frame = requestAnimationFrame(() => { frame = 0; measure(); });
            });
            for (const element of [s.app, center, stage, s.q('.vs-preview-mat'), s.q('.vs-toolbar'), s.q('[data-disabled]')]) if (element) s.resizeObserver.observe(element);
            signal.addEventListener('abort', () => cancelAnimationFrame(frame), { once: true });
        }
        document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement) measure(); }, { signal });
        measure();
        const reset = () => { preferred = null; writePref(PREF_TIMELINE, ''); measure(); };
        let start = null;
        handle.addEventListener('pointerdown', event => {
            if (event.button !== 0 || start) return;
            start = { y: event.clientY, height: panel.offsetHeight, pointer: event.pointerId, moved: false };
            try { handle.setPointerCapture(event.pointerId); } catch (_) { /* synthetic pointer */ }
            handle.classList.add('is-dragging');
            s.app.classList.add('is-resizing-y');
            handle.focus({ preventScroll: true });
            event.preventDefault();
        }, { signal });
        handle.addEventListener('pointermove', event => {
            if (!start || start.pointer !== event.pointerId || !start.moved && event.clientY === start.y) return;
            start.moved = true;
            preferred = setHeight(start.height - (event.clientY - start.y));
        }, { signal });
        const end = event => {
            if (!start || (event.pointerId != null && start.pointer !== event.pointerId)) return;
            const moved = start.moved;
            start = null;
            handle.classList.remove('is-dragging');
            s.app.classList.remove('is-resizing-y');
            if (moved && preferred != null) writePref(PREF_TIMELINE, preferred);
        };
        ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(type => handle.addEventListener(type, end, { signal }));
        window.addEventListener('blur', end, { signal });
        handle.addEventListener('dblclick', reset, { signal });
        handle.addEventListener('keydown', event => {
            if (event.key === 'Enter') { event.preventDefault(); reset(); return; }
            if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
            event.preventDefault();
            preferred = setHeight(panel.offsetHeight + (event.key === 'ArrowUp' ? 24 : -24));
            writePref(PREF_TIMELINE, preferred);
        }, { signal });
        wireSplits(s);
        wireHold(s);
    }

    // ---- Popovers of the header ----
    // name -> [the action of the button that opens it, the popover]. The key list has no button of its own.
    const POPOVERS = { project: ['project-menu', '[data-project-popover]'], jobs: ['jobs', '[data-jobs-popover]'], shortcuts: ['palette', '[data-shortcuts-popover]'] };
    function togglePopover(s, name) {
        const [action, selector] = POPOVERS[name];
        const pop = s.q(selector), button = s.q(`[data-action="${action}"]`);
        const open = pop.hidden, active = document.activeElement;
        closePopovers(s);
        if (!open) return;
        if (P.closeMenu) P.closeMenu(s, false);
        s.popoverFocus = active && active !== s.app && s.app.contains(active) && !pop.contains(active) ? active : name === 'shortcuts' ? s.app : button;
        if (name === 'project') { renderProjectPopover(s); if (!s.featureDisabled) loadProjects(s).catch(() => {}); }
        if (name === 'jobs') renderJobs(s);
        pop.hidden = false;
        if (name !== 'shortcuts') button.setAttribute('aria-expanded', 'true');
        // The name of the project comes first in the popover but is not what most people open it for: typing must not change it.
        const items = Array.from(pop.querySelectorAll('input:not(:disabled),button:not(:disabled),a[href]')).filter(item => item.getClientRects().length), first = items.find(item => item.tagName !== 'INPUT') || items[0];
        if (!first) pop.tabIndex = -1;
        (first || pop).focus({ preventScroll: true });
    }
    function closePopovers(s, except, returnFocus) {
        Object.entries(POPOVERS).forEach(([name, [action, selector]]) => {
            if (name === except) return;
            const pop = s.q(selector);
            if (pop && !pop.hidden) {
                const trigger = s.q(`[data-action="${action}"]`), hadFocus = pop.contains(document.activeElement);
                pop.hidden = true;
                if (trigger && name !== 'shortcuts') trigger.setAttribute('aria-expanded', 'false');
                if (returnFocus !== false && (returnFocus || hadFocus)) {
                    const back = s.popoverFocus && s.popoverFocus.isConnected && s.popoverFocus.getClientRects && s.popoverFocus.getClientRects().length ? s.popoverFocus : trigger;
                    if (back) back.focus({ preventScroll: true });
                }
                s.popoverFocus = null;
            }
        });
        renderJobsButton(s);
    }
    function closePopoversOutside(s, target) {
        const anchor = target.closest('.vs-menu-anchor');
        Object.values(POPOVERS).forEach(([, selector]) => {
            const pop = s.q(selector);
            if (pop && !pop.hidden && (!anchor || !anchor.contains(pop))) closePopovers(s);
        });
    }

    // ---- The open project and the last ones ----
    const projectId = item => item.id || item.project_id || '';
    // The poster that stands for a project: the picture of its first visual clip. '' without one.
    function projectPoster(s, id, project) {
        const asset = id && project && P.firstVisualAsset ? P.firstVisualAsset(project) : null;
        return asset && asset.has_poster ? P.API + '/projects/' + encodeURIComponent(id) + '/media/' + encodeURIComponent(asset.id) + '/poster.jpg' : '';
    }
    // Cut to the canvas; an upright project keeps its whole height between dark sides.
    function place(ctx, picture, width, height, W, H, upright) {
        const scale = (upright ? Math.min : Math.max)(W / width, H / height), w = width * scale, h = height * scale;
        ctx.clearRect(0, 0, W, H);
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(picture, (W - w) / 2, (H - h) / 2, w, h);
    }
    // Draws a poster into a small canvas, cut to its shape; without a picture the canvas keeps its dark ground and a film sign.
    function drawPoster(s, canvas, id, project) {
        if (!canvas || typeof canvas.getContext !== 'function') return;
        // The real picture of this project already stands there (paintPoster).
        if (canvas._vsPainted && canvas._vsPainted === id && project && P.T().projectEnd(project) > 0) return;
        canvas._vsPainted = '';
        const url = projectPoster(s, id, project), upright = project && Number(project.height) > Number(project.width), key = url + '|' + upright;
        if (canvas._vsPoster === key) return;
        canvas._vsPoster = key;
        const ctx = canvas.getContext('2d'), W = canvas.width, H = canvas.height;
        if (!ctx) return;
        const blank = () => {
            ctx.clearRect(0, 0, W, H);
            ctx.strokeStyle = 'rgba(214, 217, 222, .5)';
            ctx.lineWidth = Math.max(1.5, H / 32);
            ctx.lineJoin = 'round';
            ctx.beginPath();
            ctx.moveTo(W / 2 - H * .13, H * .31); ctx.lineTo(W / 2 + H * .2, H / 2); ctx.lineTo(W / 2 - H * .13, H * .69); ctx.closePath();
            ctx.stroke();
        };
        blank();
        if (!url || typeof Image !== 'function') return;
        const image = new Image();
        image.onload = () => {
            if (canvas._vsPoster !== key || canvas._vsPainted || s.disposed || !image.naturalWidth) return;
            place(ctx, image, image.naturalWidth, image.naturalHeight, W, H, upright);
        };
        image.src = url;
    }
    // The header shows the picture that is on the stage: taken from a paint, once per saved state, never during playback.
    // A black picture (media still loading, a fade from black) keeps the poster that is there.
    let scratch = null;
    function paintPoster(s) {
        const canvas = s.q('[data-project-poster]'), stage = s.q('[data-preview]'), key = s.projectId + '|' + s.etag, now = performance.now();
        if (!canvas || !stage || !s.project || s.dirty || s.posterKey === key || s.posterAt && now - s.posterAt < 400 || !s.preview || s.preview.isPlaying()) return;
        s.posterAt = now;
        const W = canvas.width, H = canvas.height;
        scratch = scratch || Object.assign(document.createElement('canvas'), { width: W, height: H }).getContext('2d', { willReadFrequently: true });
        if (!scratch) return;
        try {
            place(scratch, stage, stage.width, stage.height, W, H, stage.height > stage.width);
            const data = scratch.getImageData(0, 0, W, H).data;
            let light = 0;
            for (let at = 0; at < data.length; at += 52) light = Math.max(light, data[at], data[at + 1], data[at + 2]);
            if (light < 24) return;
        } catch (_) { return; }
        const ctx = canvas.getContext('2d');
        ctx.clearRect(0, 0, W, H);
        ctx.drawImage(scratch.canvas, 0, 0);
        canvas._vsPainted = s.projectId;
        s.posterKey = key;
    }
    function shortFormat(project) {
        const divide = (a, b) => (b ? divide(b, a % b) : a), w = Number(project.width) || 16, h = Number(project.height) || 9, by = divide(w, h);
        return w / by + ':' + h / by;
    }
    // "yesterday", "3 days ago"; after a week the date.
    function changedAgo(value) {
        const time = value ? new Date(value).getTime() : NaN;
        if (!Number.isFinite(time) || new Date(time).getFullYear() < 1971) return '';
        const locale = P.uiLocale(), seconds = Math.min(0, (time - Date.now()) / 1000), days = Math.round((new Date(time).setHours(0, 0, 0, 0) - new Date().setHours(0, 0, 0, 0)) / 86400000);
        try {
            const words = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
            if (seconds > -3600) return words.format(Math.round(seconds / 60), 'minute');
            if (!days) return words.format(Math.round(seconds / 3600), 'hour');
            if (days > -7) return words.format(days, 'day');
            return new Date(time).toLocaleDateString(locale, { day: 'numeric', month: 'long', ...(new Date(time).getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }) });
        } catch (_) { return new Date(time).toLocaleDateString(); }
    }
    const lengthOf = project => window.VideoStudioTime.clockSeconds(P.T().projectEnd(project) / window.VideoStudioTime.rate(project));
    function renderProjectPopover(s) {
        const pop = s.q('[data-project-popover]');
        if (!pop) return;
        // A list that arrives while the name is being typed leaves the field alone.
        const field = pop.querySelector('[data-project-rename]'), typing = field && field === document.activeElement ? { value: field.value, from: field.selectionStart, to: field.selectionEnd } : null;
        // The same button keeps the focus; otherwise a key press after it would no longer reach the app.
        const active = !typing && pop.contains(document.activeElement) ? document.activeElement : null, had = active ? active.dataset.projectId ? `[data-project-id="${CSS.escape(active.dataset.projectId)}"]` : active.dataset.action ? `[data-action="${active.dataset.action}"]` : '*' : '';
        const label = (key, fallback) => esc(s, tr(s, key, fallback)), off = s.readonly ? ' disabled' : '', project = s.project;
        const folder = String(s.desktopPath || '').split('/').filter(part => part && part !== s.projectId).join(' / ');
        const time = item => new Date(item.updated_at || 0).getTime() || 0;
        const others = s.projects.filter(item => projectId(item) !== s.projectId).sort((a, b) => time(b) - time(a)).slice(0, 4);
        const line = (action, sign, key, fallback, locked) => `<button type="button" data-action="${action}"${locked ? off : ''}>${icon(sign, 18)}<span>${label(key, fallback)}</span></button>`;
        const pictures = project ? project.tracks.filter(track => track.kind !== 'audio').reduce((count, track) => count + track.clips.length, 0) : 0;
        pop.innerHTML = (project ? `<div class="vs-project-now"><canvas data-poster-of="${esc(s, s.projectId)}" width="224" height="126" aria-hidden="true"></canvas><div>`
            + `<input type="text" data-project-rename maxlength="120" value="${esc(s, project.name || '')}" aria-label="${label('projectNameLabel', 'Project name')}" spellcheck="false"${off}>`
            + `<p${folder ? ` title="${label('savedIn', 'Saved in')} ${esc(s, folder)}"` : ''}>${esc(s, project.width + ' × ' + project.height)}, ${esc(s, window.VideoStudioTime.rateLabel(project, P.uiLocale()))}</p>`
            + `<p>${esc(s, P.trCount(s, 'projectLength', pictures, '{{time}} min, 1 picture clip', '{{time}} min, {{count}} picture clips', { time: lengthOf(project) }))}</p></div></div>`
            + `<div class="vs-actions-list">${line('project-settings', 'gear', 'projectSettingsTitle', 'Project settings', true)}${line('project-versions', 'history', 'versionsTitle', 'Versions')}${line('duplicate-project', 'duplicate', 'duplicateTitle', 'Duplicate project', true)}</div><hr>` : '')
            + `<h3>${label('recentProjects', 'Recently opened')}</h3>`
            + (others.map(item => {
                const data = item.project || {}, facts = [data.tracks ? lengthOf(data) : '', shortFormat(data), changedAgo(item.updated_at)].filter(Boolean).join(', ');
                return `<button type="button" class="vs-project-item" data-project-id="${esc(s, projectId(item))}"><canvas data-poster-of="${esc(s, projectId(item))}" width="96" height="54" aria-hidden="true"></canvas><span><strong>${esc(s, data.name || tr(s, 'untitled', 'Untitled project'))}</strong><small>${esc(s, facts)}</small></span></button>`;
            }).join('') || `<p class="vs-pop-none">${label('noOtherProjects', 'No other projects yet.')}</p>`)
            + `<div class="vs-pop-actions"><button type="button" class="vs-button" data-action="new-project"${off}>${icon('plus', 18)}<span>${label('newProject', 'New project')}</span></button><button type="button" class="vs-button" data-action="all-projects"><span>${label('projectManagerTitle', 'All projects')}</span></button></div>`;
        const byId = new Map(s.projects.map(item => [projectId(item), item.project]));
        pop.querySelectorAll('[data-poster-of]').forEach(canvas => { const id = canvas.dataset.posterOf; drawPoster(s, canvas, id, id === s.projectId ? project : byId.get(id)); });
        if (had) {
            const again = pop.querySelector(had === '*' ? 'button:not(:disabled)' : had) || pop.querySelector('button:not(:disabled)');
            if (again) again.focus({ preventScroll: true });
        }
        const input = pop.querySelector('[data-project-rename]');
        if (!input) return;
        if (typing && !input.disabled) { input.value = typing.value; input.focus({ preventScroll: true }); input.setSelectionRange(typing.from, typing.to); }
        input.addEventListener('keydown', event => { if (event.key === 'Enter' && !event.isComposing) { event.preventDefault(); renameProject(s); } });
    }
    function storeName(s, value) {
        const name = String(value || '').trim().slice(0, 120);
        if (!name || !s.project || name === s.project.name || !mutate(s, 'rename', project => { project.name = name; })) return false;
        saveProject(s).then(() => loadProjects(s)).catch(() => {});
        return true;
    }
    // From the open popover it stores the name and closes; as a command it opens the popover with the name selected.
    function renameProject(s) {
        const pop = s.q('[data-project-popover]');
        if (pop && pop.hidden && s.project && !s.readonly) {
            togglePopover(s, 'project');
            const input = s.q('[data-project-rename]');
            if (input) { input.focus({ preventScroll: true }); input.select(); }
            return;
        }
        const input = s.q('[data-project-rename]'), value = input ? input.value : '';
        storeName(s, value);
        closePopovers(s, null, true);
    }
    // The versions stand in the project list, below the projects.
    async function openVersions(s) {
        const dialog = await P.openProjectManager(s), panel = dialog && dialog.querySelector('[data-manager-versions]');
        if (!panel) return;
        const show = () => { panel.scrollIntoView({ block: 'nearest' }); const field = panel.querySelector('input:not(:disabled), button:not(:disabled)'); if (field) field.focus({ preventScroll: true }); };
        if (panel.querySelector('[data-version-form]') || typeof MutationObserver !== 'function') { show(); return; }
        const observer = new MutationObserver(() => { observer.disconnect(); show(); });
        observer.observe(panel, { childList: true });
        s.abort.signal.addEventListener('abort', () => observer.disconnect(), { once: true });
    }

    Object.assign(P, { readView, saveView, unlinked, whenFree, WORKSPACES, inWorkspace, setWorkspace, syncWorkspace, inspectorToggle, syncInert, syncPanels, syncDrawer, setLibraryOpen, setInspectorOpen, fit, wireResize, POPOVERS, togglePopover, closePopovers, closePopoversOutside, renderProjectPopover, renameProject, drawPoster, paintPoster, openVersions, toggleGuides });
})();
