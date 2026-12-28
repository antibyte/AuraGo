(function () {
    'use strict';

    const studio = window.GameMakerStudioParts ||= {};
    const { confirmAction } = window.GameMakerStudioModals;

    async function preparePreviewReplacement(state) {
        const current = studio.currentView(state);
        const saved = await window.GameMakerStudioPreview?.flush(state);
        if (!current()) return false;
        if (saved !== false) return true;
        return confirmAction(state, state.context.t('game_maker.save_failed_title'), state.context.t('game_maker.leave_unsaved'));
    }

    async function refreshLatestPreview(state, options = {}) {
        if (!state.project || state.project.variant !== 'voxel') return refreshPreview(state);
        const projectID = state.project.id, frame = state.frame, grant = state.previewGrant;
        const requestedRevision = Number(options.revision?.number ?? options.revision);
        const targetRevision = Number.isSafeInteger(requestedRevision) && requestedRevision > 0
            ? requestedRevision : null;
        const attempted = state.lastRevisionRefreshAttempt;
        if (!options.force && targetRevision !== null && attempted?.projectID === projectID && attempted.revision === targetRevision) return false;
        const activeRefresh = state.revisionRefreshIdentity;
        if (activeRefresh && activeRefresh.projectID === projectID && activeRefresh.frame === frame && activeRefresh.grant === grant) return activeRefresh.promise;
        const current = studio.currentView(state);
        const stillCurrentFrame = () => current()
            && state.frame === frame && state.previewGrant === grant;
        const markAttempted = revision => {
            if (revision !== null && revision !== undefined) state.lastRevisionRefreshAttempt = { projectID, revision };
        };
        const task = (async () => {
            const proceed = await preparePreviewReplacement(state);
            if (!stillCurrentFrame()) return false;
            if (!proceed) {
                markAttempted(targetRevision);
                return false;
            }
            if (!await studio.reloadProjectRecord(state) || !stillCurrentFrame()) return false;
            const currentRevision = Number(state.project.current_revision) || 0;
            if (targetRevision !== null && currentRevision < targetRevision) return false;
            state.playStateRevisionInvalid = false;
            const refreshed = await refreshPreview(state, { skipFlush: true });
            if (refreshed) markAttempted(currentRevision);
            return refreshed;
        })();
        const identity = { projectID, frame, grant, promise: task };
        state.revisionRefreshIdentity = identity;
        try {
            return await task;
        } finally {
            if (state.revisionRefreshIdentity === identity) state.revisionRefreshIdentity = null;
        }
    }

    async function refreshPreview(state, options = {}) {
        if (!state.project) return;
        const projectID = state.project.id;
        const requestID = state.previewRequestID = (state.previewRequestID || 0) + 1;
        if (!options.skipFlush && !await preparePreviewReplacement(state)) return false;
        if (state.disposed || state.project?.id !== projectID || state.previewRequestID !== requestID) return;
        if (window.GameMakerStudioPreview) {window.GameMakerStudioPreview.cancelVisual(state);window.GameMakerStudioPreview.clearLoading(state);}
        try {
            state.previewAbort?.abort();
            state.previewAbort = new AbortController();
            const grant = await state.api.previewGrant(projectID, state.previewAbort.signal);
            if (state.disposed || state.project?.id !== projectID || state.previewRequestID !== requestID) return;
            state.previewGrant = grant;
            state.previewProjectID = projectID;
            state.playStateBusy = false;
            state.playStateRevisionInvalid = false;
            const channelID = crypto.getRandomValues(new Uint32Array(4)).join('-');
            state.channelID = channelID;
            const frame = document.createElement('iframe');
            frame.className = 'gm-preview-frame';
            frame.title = state.context.t('game_maker.live_preview');
            frame.setAttribute('sandbox', 'allow-scripts allow-pointer-lock');
            frame.setAttribute('allowfullscreen', '');
            frame.setAttribute('referrerpolicy', 'no-referrer');
            const shell = state.container.querySelector('[data-gm-preview]');
            const drift = shell.querySelector('[data-gm-drift]');
            state.previewVisibility?.disconnect();
            shell.replaceChildren(frame);
            if (drift) shell.append(drift);
            state.frame = frame;
            state.activity?.sync();
            let visible=true;
            const signalActive=()=>frame.contentWindow?.postMessage({type:'aurago:game:active',active:visible&&!document.hidden},'*');
            state.previewVisibility=new IntersectionObserver(entries=>{visible=entries[0].isIntersecting;signalActive()});state.previewVisibility.observe(frame);
            frame.addEventListener('load',signalActive);
            state.previewStale = false;
            // Attach load listeners before assigning src so cached responses
            // cannot settle the iframe before the loading overlay is armed.
            if (window.GameMakerStudioPreview) window.GameMakerStudioPreview.showLoading(state, shell, frame);
            frame.src = grant.url + '#gm-channel=' + encodeURIComponent(channelID) + (state.sceneDebug ? '&gm-debug=1' : '');
            return true;
        } catch (error) {
            if (state.disposed || state.project?.id !== projectID || state.previewRequestID !== requestID) return;
            studio.fail(state, error);
            return false;
        }
    }

    function handlePreviewMessage(state, event) {
        window.GameMakerStudioPreview.handleMessage(state, event);
    }

    function errorDiagnostics(state) {
        return (state.diagnostics || []).filter(item =>
            item && (item.level === 'error' || item.level === 'runtime') && String(item.message || '').trim());
    }

    // The server accepts 20 messages of 1000 code points. Count encoded JSON,
    // including the rest of the job, because escaped text can grow on the wire.
    function currentPreviewDiagnostics(state, body = {}) {
        const encoder = new TextEncoder();
        let remaining = 256 * 1024 - encoder.encode(JSON.stringify({ ...body, preview_diagnostics: [] })).length;
        const items = [], seen = new Set();
        const errors = errorDiagnostics(state).reverse();
        const runtime = state.previewProjectID === state.project?.id ? (state.previewDiagnostics || []) : [];
        const candidates = [...errors.filter(item => item.level === 'error'), ...runtime.slice().reverse(), ...errors];
        for (const item of candidates) {
            const message = String(item.message || '').trim().slice(0, 1000);
            if (!message || seen.has(message)) continue;
            const diagnostic = { level: item.level, message };
            if (item.file) diagnostic.file = String(item.file).slice(0, 240);
            const bytes = encoder.encode(JSON.stringify(diagnostic)).length + (items.length ? 1 : 0);
            if (bytes > remaining) continue;
            remaining -= bytes;
            seen.add(message);
            items.push(diagnostic);
            if (items.length === 20) break;
        }
        return items;
    }

    function syncDiagnosticsControls(state) {
        const button = state.container?.querySelector('[data-gm-fix-diagnostics]');
        if (!button) return;
        const hasErrors = errorDiagnostics(state).length > 0;
        button.hidden = !hasErrors;
        const otherBusy = studio.otherProjectBusy(state);
        const editable = Boolean(state.project && !state.jobActive &&
            state.capabilities && state.capabilities.allow_edit && !otherBusy);
        button.disabled = !editable;
        if (!editable && state.capabilities && (state.capabilities.readonly || !state.capabilities.allow_edit)) {
            button.title = state.context.t('game_maker.readonly_notice');
        } else {
            button.removeAttribute('title');
        }
    }

    function addDiagnostic(state, diagnostic) {
        state.diagnostics.push({
            level: String(diagnostic.level || 'info').slice(0, 32),
            message: String(diagnostic.message || '').slice(0, 1000),
            file: String(diagnostic.file || '').slice(0, 240)
        });
        state.diagnostics = state.diagnostics.slice(-50);
        const list = state.container.querySelector('[data-gm-diagnostic-list]');
        list.innerHTML = state.diagnostics.map(item => `<li class="is-${state.context.esc(item.level)}">
            <strong>${state.context.esc(item.level)}</strong>
            <span>${state.context.esc(item.message)}</span>
            ${item.file ? `<small>${state.context.esc(item.file)}</small>` : ''}
        </li>`).join('');
        state.container.querySelector('[data-gm-diagnostic-count]').textContent = String(state.diagnostics.length);
        const panel = state.container.querySelector('[data-gm-diagnostics]');
        panel.classList.toggle('has-errors', errorDiagnostics(state).length > 0);
        if (diagnostic.level === 'error' || diagnostic.level === 'runtime') {
            panel.open = true;
        }
        syncDiagnosticsControls(state);
    }

    function clearDiagnostics(state) {
        state.diagnostics = [];
        state.previewDiagnostics = [];
        state.previewReported = new Set();
        state.container.querySelector('[data-gm-diagnostic-list]').innerHTML = '';
        state.container.querySelector('[data-gm-diagnostic-count]').textContent = '0';
        const panel = state.container.querySelector('[data-gm-diagnostics]');
        panel.classList.remove('has-errors');
        panel.open = false;
        syncDiagnosticsControls(state);
    }

    Object.assign(studio, {
        addDiagnostic, clearDiagnostics, currentPreviewDiagnostics, errorDiagnostics,
        handlePreviewMessage, preparePreviewReplacement, refreshLatestPreview,
        refreshPreview, syncDiagnosticsControls,
    });
})();
