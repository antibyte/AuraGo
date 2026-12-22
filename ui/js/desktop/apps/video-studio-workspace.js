(function () {
    'use strict';

    // The frame around the regions: popovers, the project list, the library switch, the narrow inspector drawer, inert
    // regions and the timeline height.
    const P = window.VideoStudioParts;
    const { PREF_TIMELINE } = P;
    const clamp = (...args) => P.clamp(...args);
    const esc = (...args) => P.esc(...args);
    const icon = (...args) => P.icon(...args);
    const loadProjects = (...args) => P.loadProjects(...args);
    const mutate = (...args) => P.mutate(...args);
    const renderJobs = (...args) => P.renderJobs(...args);
    const renderJobsButton = (...args) => P.renderJobsButton(...args);
    const saveProject = (...args) => P.saveProject(...args);
    const tr = (...args) => P.tr(...args);
    const updateTransform = (...args) => P.updateTransform(...args);
    const writePref = (...args) => P.writePref(...args);

    // Keep notices below the monitor switch and clear of transport controls and the phone library.
    function syncDrawer(s) {
        const workspace = s.q('.vs-workspace');
        if (!workspace || !s.app) return;
        const top = workspace.offsetTop + s.q('.vs-monitor-bar').offsetHeight;
        s.app.style.setProperty('--vs-notice-top', top + 'px');
    }
    // Dialogs and the narrow drawer are modal: everything behind them is inert, so Tab, Space and clicks
    // cannot reach the editor underneath.
    function syncInert(s) {
        if (!s.app) return;
        const modal = !!s.q('[data-modal-host] .vs-modal, [data-conflict-host] .vs-modal');
        const drawer = s.app.classList.contains('vs-show-inspector');
        s.app.querySelectorAll(':scope > .vs-toolbar, :scope > .vs-disabled, :scope > .vs-resize, :scope > .vs-timeline-panel, :scope > .vs-workspace > .vs-library, :scope > .vs-workspace > .vs-center').forEach(el => { el.inert = modal || drawer; });
        s.app.querySelectorAll(':scope > .vs-workspace > .vs-inspector, :scope > .vs-workspace > .vs-inspector-scrim').forEach(el => { el.inert = modal; });
    }
    function setLibraryOpen(s, open) {
        // On phones the scopes and the media strip share the same space.
        if (open && s.app.clientWidth <= 650 && s.q('.vs-scopes-dock')?.offsetHeight) P.setScopesOpen(s, false);
        s.libraryOpen = open;
        s.app.classList.toggle('vs-hide-library', !open);
        s.q('.vs-library-toggle').setAttribute('aria-expanded', String(open));
    }
    function setInspectorOpen(s, open, moveFocus) {
        const app = s.app, inspector = s.q('.vs-inspector');
        const narrow = app.getBoundingClientRect().width <= 920;
        if (!narrow) app.classList.toggle('vs-hide-inspector', !open);
        app.classList.toggle('vs-show-inspector', !!open && narrow);
        s.q('.vs-inspector-toggle').setAttribute('aria-expanded', String(open));
        if (narrow && open) {
            inspector.setAttribute('role', 'dialog'); inspector.setAttribute('aria-modal', 'true');
            if (moveFocus) inspector.querySelector('button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled)')?.focus();
        } else {
            inspector.removeAttribute('role'); inspector.removeAttribute('aria-modal');
        }
        syncInert(s);
    }
    const POPOVERS = { project: ['project-menu', '[data-project-popover]'], jobs: ['jobs', '[data-jobs-popover]'], shortcuts: ['shortcuts', '[data-shortcuts-popover]'] };
    function togglePopover(s, name) {
        const [action, selector] = POPOVERS[name];
        const pop = s.q(selector), button = s.q(`[data-action="${action}"]`);
        const open = pop.hidden;
        closePopovers(s);
        if (!open) return;
        if (name === 'project') { renderProjectPopover(s); if (!s.featureDisabled) loadProjects(s).catch(() => {}); }
        if (name === 'jobs') renderJobs(s);
        pop.hidden = false;
        button.setAttribute('aria-expanded', 'true');
        pop.querySelector('input,button:not(:disabled),a')?.focus();
    }
    function closePopovers(s, except, returnFocus) {
        Object.entries(POPOVERS).forEach(([name, [action, selector]]) => {
            if (name === except) return;
            const pop = s.q(selector);
            if (pop && !pop.hidden) {
                const trigger = s.q(`[data-action="${action}"]`), hadFocus = pop.contains(document.activeElement);
                pop.hidden = true;
                if (trigger) { trigger.setAttribute('aria-expanded', 'false'); if (returnFocus || hadFocus) trigger.focus({ preventScroll: true }); }
            }
        });
        renderJobsButton(s);
    }
    function closePopoversOutside(s, target) {
        const anchor = target.closest('.vs-menu-anchor');
        Object.entries(POPOVERS).forEach(([name, [, selector]]) => {
            const pop = s.q(selector);
            if (pop && !pop.hidden && (!anchor || !anchor.contains(pop))) closePopovers(s);
        });
    }
    function renderProjectPopover(s) {
        const pop = s.q('[data-project-popover]');
        if (!pop) return;
        const folder = String(s.desktopPath || '').split('/').filter(part => part && part !== s.projectId).join(' / ');
        const projects = s.projects.map(item => {
            const id = item.id || item.project_id || '';
            const name = item.project && item.project.name || tr(s, 'untitled', 'Untitled project');
            const current = id === s.projectId;
            return `<li><button type="button" data-project-id="${esc(s, id)}" ${current ? 'aria-current="true"' : ''}>${icon(current ? 'check' : 'project', 15)}<span>${esc(s, name)}</span></button></li>`;
        }).join('');
        pop.innerHTML = `${s.project ? `<div class="vs-pop-section"><label class="vs-field vs-field-wide"><span>${esc(s, tr(s, 'projectNameLabel', 'Project name'))}</span><span class="vs-inline-field"><input type="text" data-project-rename maxlength="120" value="${esc(s, s.project.name || '')}" ${s.readonly ? 'disabled' : ''}><button type="button" data-action="rename-project" ${s.readonly ? 'disabled' : ''}>${esc(s, tr(s, 'rename', 'Rename'))}</button></span></label><button type="button" class="vs-link-button" data-action="project-settings" ${s.readonly ? 'disabled' : ''}>${icon('sliders', 14)}<span>${esc(s, tr(s, 'projectSettings', 'Project settings…'))}</span></button>${folder ? `<p class="vs-hint">${icon('folder', 13)} ${esc(s, tr(s, 'savedIn', 'Saved in'))} ${esc(s, folder)}</p>` : ''}</div>` : ''}<div class="vs-pop-section"><h4>${esc(s, tr(s, 'projects', 'Projects'))}</h4>${projects ? `<ul class="vs-project-list">${projects}</ul>` : `<p class="vs-hint">${esc(s, tr(s, 'noProjectsYet', 'No projects yet.'))}</p>`}</div><div class="vs-pop-foot"><button type="button" data-action="all-projects">${icon('project', 15)}<span>${esc(s, tr(s, 'allProjects', 'All projects…'))}</span></button><button type="button" class="vs-primary" data-action="new-project" ${s.readonly ? 'disabled' : ''}>${icon('plus', 15)}<span>${esc(s, tr(s, 'newProject', 'New project'))}</span></button></div>`;
        pop.querySelector('[data-project-rename]')?.addEventListener('keydown', event => { if (event.key === 'Enter') { event.preventDefault(); renameProject(s); } });
    }
    function renameProject(s) {
        const input = s.q('[data-project-rename]');
        const name = input ? input.value.trim().slice(0, 120) : '';
        if (!name || !s.project || name === s.project.name) { closePopovers(s); return; }
        mutate(s, 'rename', project => { project.name = name; });
        closePopovers(s);
        saveProject(s).then(() => loadProjects(s)).catch(() => {});
    }
    function wireResize(s) {
        const handle = s.q('[data-resize]'), panel = s.q('.vs-timeline-panel'), workspace = s.q('.vs-workspace');
        const center = s.q('.vs-center'), library = s.q('.vs-library'), stage = s.q('.vs-preview-stage');
        const saved = Number(P.readPref(PREF_TIMELINE));
        let preferred = Number.isFinite(saved) && saved >= 120 ? saved : null;
        let minimum, maximum, transportHeight = 0;
        const setHeight = height => {
            const value = Math.round(clamp(height, minimum, maximum));
            s.app.style.setProperty('--vs-timeline-h', value + 'px');
            handle.setAttribute('aria-valuenow', String(value));
            return value;
        };
        // Only give surplus height to the timeline when the whole picture already fits.
        // Measure the actual controls: plan, scopes and the phone strip can all change the available room.
        const fit = () => {
            if (s.disposed || !s.app.clientWidth) return;
            const phone = s.app.clientWidth <= 650;
            if (s.app.clientWidth > 920 && s.app.classList.contains('vs-show-inspector')) setInspectorOpen(s, true, false);
            const compact = phone && s.app.clientHeight < 720 && !s.planMode;
            const showLibrary = s.libraryOpen ?? !compact;
            s.app.classList.toggle('vs-hide-library', !!s.project && !showLibrary);
            s.q('.vs-library-toggle').setAttribute('aria-expanded', String(!!library.offsetWidth));
            s.q('.vs-inspector-toggle').setAttribute('aria-expanded', String(!!s.q('.vs-inspector').offsetWidth));
            if (panel.offsetHeight) {
                const available = workspace.offsetHeight + panel.offsetHeight;
                const strip = phone ? library.offsetHeight : 0;
                // Keep the split stable when switching monitors, including during a mouse scrub.
                // The source controls wrap within their own space, the timeline transport is hidden.
                const transport = s.q('.vs-transport');
                if (!transport.hidden) transportHeight = transport.offsetHeight;
                const scopes = s.q('.vs-scopes-dock')?.offsetHeight || 0;
                const overhead = strip + s.q('.vs-monitor-bar').offsetHeight + transportHeight + scopes + 16;
                const aspect = s.project ? s.project.width / s.project.height : 16 / 9;
                const picture = Math.max(0, center.clientWidth - 16) / aspect;
                // In short windows keep the first three tracks in reach (overlay, Video 2, Video 1).
                const tracks = phone ? 0 : Math.min(218, available * .43);
                const auto = clamp(available - overhead - picture, Math.max(tracks, available * .38), available * .46);
                minimum = Math.min(phone ? 180 : 156, Math.floor(available * .45));
                const minPicture = Math.min(150, available * .26);
                maximum = Math.max(minimum, Math.floor(available - overhead - minPicture));
                handle.setAttribute('aria-valuemin', String(minimum));
                handle.setAttribute('aria-valuemax', String(maximum));
                setHeight(preferred ?? auto);
            }
            updateTransform(s);
            syncDrawer(s);
        };
        // Defer layout writes to keep a resize of the observed preview out of its own observer delivery.
        if (typeof ResizeObserver === 'function') {
            let frame = 0;
            s.resizeObserver = new ResizeObserver(() => {
                if (!frame) frame = requestAnimationFrame(() => { frame = 0; fit(); });
            });
            for (const element of [s.app, center, stage, s.q('.vs-preview-mat'), s.q('.vs-toolbar')]) s.resizeObserver.observe(element);
            s.abort.signal.addEventListener('abort', () => cancelAnimationFrame(frame), { once: true });
        }
        fit();
        const reset = () => { preferred = null; writePref(PREF_TIMELINE, ''); fit(); };
        let start = null;
        handle.addEventListener('pointerdown', event => {
            if (event.button !== 0 || start) return;
            start = { y: event.clientY, height: panel.offsetHeight, pointer: event.pointerId };
            try { handle.setPointerCapture(event.pointerId); } catch (_) { /* synthetic pointer */ }
            handle.classList.add('is-active');
            event.preventDefault();
        }, { signal: s.abort.signal });
        handle.addEventListener('pointermove', event => {
            if (start && start.pointer === event.pointerId) preferred = setHeight(start.height - (event.clientY - start.y));
        }, { signal: s.abort.signal });
        const end = event => {
            if (!start || (event.pointerId != null && start.pointer !== event.pointerId)) return;
            start = null;
            handle.classList.remove('is-active');
            if (preferred != null) writePref(PREF_TIMELINE, preferred);
        };
        handle.addEventListener('pointerup', end, { signal: s.abort.signal });
        handle.addEventListener('pointercancel', end, { signal: s.abort.signal });
        handle.addEventListener('lostpointercapture', end, { signal: s.abort.signal });
        window.addEventListener('blur', end, { signal: s.abort.signal });
        handle.addEventListener('dblclick', reset, { signal: s.abort.signal });
        handle.addEventListener('keydown', event => {
            if (event.key === 'Enter') { event.preventDefault(); reset(); return; }
            if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
            event.preventDefault();
            preferred = setHeight(panel.offsetHeight + (event.key === 'ArrowUp' ? 24 : -24));
            writePref(PREF_TIMELINE, preferred);
        }, { signal: s.abort.signal });
    }

    Object.assign(P, { syncInert, syncDrawer, setLibraryOpen, setInspectorOpen, POPOVERS, togglePopover, closePopovers, closePopoversOutside, renderProjectPopover, renameProject, wireResize });
})();
