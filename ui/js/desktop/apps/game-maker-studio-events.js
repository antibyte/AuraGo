(function () {
    'use strict';

    const studio = window.GameMakerStudioParts ||= {};
    const phases = ['building', 'ready'];
    const eventTypes = [
        'project_created', 'project_updated', 'job_status', 'phase',
        'skill_activation', 'file_changed', 'asset_changed', 'preview_reload', 'tool_call', 'model_progress',
        'diagnostic', 'revision', 'validation_reset', 'validation_result', 'visual_result', 'visual_observation', 'visual_progress',
        'plan_summary', 'stream_ready', 'build_started', 'agent_capture', 'preview_diagnostic'
    ];
    function phaseMarkup(state, current) {
        const { esc, t } = state.context;
        const currentIndex = phases.indexOf(current);
        return phases.map((phase, index) => {
            const mode = phase === current ? 'is-current' : (currentIndex >= 0 && index < currentIndex ? 'is-done' : '');
            return `<li class="${mode}" data-phase="${phase}"><i>${index + 1}</i><span>${esc(t('game_maker.phase_' + phase))}</span></li>`;
        }).join('');
    }

    function connectEvents(state) {
        if (!state.project || typeof EventSource !== 'function') return;
        // With a project cursor every incoming event is newer than the snapshot.
        state.eventCatchup = !state.lastEventID;
        state.backlogControl = null;
        state.backlogPreviewReload = null;
        const source = new EventSource(state.api.eventURL(state.project.id, state.lastEventID));
        state.eventSource = source;
        source.onopen = () => {
            if (state.disposed || source !== state.eventSource) return;
            state.reconnecting = false;
            studio.updateStatus(state, state.job?.status || state.project?.status || 'draft');
        };
        eventTypes.forEach(type => source.addEventListener(type, event => {
            if (state.disposed || source !== state.eventSource) return;
            const body = parseEvent(event) || {};
            if (body.project_id && body.project_id !== state.project.id) return;
            if (!body.type) body.type = type;
            const id = Number(body.id || event.lastEventId || 0);
            if (id) state.lastEventID = Math.max(state.lastEventID, id);
            if (body.type === 'stream_ready') {
                finishEventBacklog(state);
                return;
            }
            if (!eventMatchesJob(state, body)) return;
            if (state.eventCatchup) {
                if (body.type === 'validation_result') noteGameplay(state, body);
                if (body.type === 'plan_summary') state.planSummary = body.payload || null;
                if (body.type === 'job_status') {
                    // A later status often omits the job object. Keep the earlier
                    // one so the reloaded project record does not hide it.
                    if (body.payload?.job) state.job = body.payload.job;
                    if (state.job && body.payload?.status) state.job.status = body.payload.status;
                    rememberJobOutcome(state, body.payload);
                    state.backlogControl = body;
                } else if (body.type === 'phase') {
                    state.backlogControl = body;
                } else if (body.type === 'preview_reload') {
                    // A reload that arrived while the Studio was closed must
                    // still load the pending validation preview.
                    state.backlogPreviewReload = body;
                }
                return;
            }
            handleEvent(state, body);
        }));
        source.addEventListener('stream_error', () => {
            if (!state.disposed && source === state.eventSource) studio.showNotice(state, state.context.t('game_maker.error_internal'), 'error');
        });
        source.onerror = () => {
            if (state.disposed || source !== state.eventSource) return;
            state.reconnecting = true;
            studio.updateStatus(state, studio.terminalStatuses.has(state.job?.status) ? state.job.status : 'reconnecting');
        };
    }

    function eventMatchesJob(state, event) {
        const incoming = event.payload?.job;
        const id = event.job_id || incoming?.id;
        if (!id || !state.job?.id || id === state.job.id) return true;
        // Only a new job's initial event can replace the displayed job. Late
        // terminal/preview events must also stay isolated during history replay.
        if (event.type !== 'job_status' || event.payload?.status !== 'queued' || incoming?.id !== id) return false;
        const currentStart = Date.parse(state.job.created_at);
        return Number.isFinite(currentStart)
            ? Date.parse(incoming.created_at) >= currentStart
            : !state.eventCatchup;
    }

    function noteGameplay(state, event) {
        const status = event.payload?.result?.gameplay_status;
        if (status) state.gameplayStatus = status;
    }

    function finishEventBacklog(state) {
        if (!state.eventCatchup) return;
        state.eventCatchup = false;
        const control = state.backlogControl;
        const reload = state.backlogPreviewReload;
        state.backlogControl = null;
        state.backlogPreviewReload = null;
        if (control) handleEvent(state, control);
        if (reload) handleEvent(state, reload);
        studio.renderPlanCard(state);
    }

    function parseEvent(event) {
        try { return JSON.parse(event.data); } catch (_) { return null; }
    }

    function handleEvent(state, event) {
        if (!eventMatchesJob(state, event)) return;
        if (state.reconnecting) {
            state.reconnecting = false;
            studio.updateStatus(state, (state.job && state.job.status) || (state.project && state.project.status) || 'ready');
        }
        const payload = event.payload || {};
        switch (event.type) {
        case 'job_status':
            handleJobStatus(state, payload);
            break;
        case 'plan_summary':
            state.planSummary = payload;
            studio.renderPlanCard(state);
            break;
        case 'phase': {
            const step = payload.phase;
            state.lastPhase = step;
            if (!state.job) state.job = { id: event.job_id };
            state.job.phase = step;
            state.job.status = step;
            studio.updateStatus(state, step);
            if (!state.jobStartedAt) state.jobStartedAt = studio.jobStartMillis(state.job) || Date.now();
            state.container.querySelector('[data-gm-phases]').innerHTML = phaseMarkup(state, step);
            studio.syncJobControls(state);
            break;
        }
        case 'diagnostic':
            studio.addDiagnostic(state, payload);
            break;
        case 'build_started':
            state.buildID = payload.build_id;
            studio.clearDiagnostics(state);
            break;
        case 'agent_capture':
            window.GameMakerStudioPreview?.showAgentCapture(state, payload);
            break;
        case 'preview_diagnostic':
            if (payload.build_id === state.buildID) studio.addDiagnostic(state, { ...payload.diagnostic, build_id: payload.build_id });
            break;
        case 'preview_reload':
            if (payload.build_id) state.buildID = payload.build_id;
            if (state.revisionMutationInProgress === state.project?.id) break;
            if (state.project?.variant === 'voxel' && payload.revision != null) {
                studio.refreshLatestPreview(state, { revision: payload.revision });
            } else {
                studio.refreshPreview(state);
            }
            break;
        case 'revision':
            studio.appendActivity(state, state.context.t('game_maker.revision_published'));
            if (state.revisionMutationInProgress === state.project?.id) break;
            if (state.project?.variant === 'voxel') {
                studio.refreshLatestPreview(state, { revision: payload.revision });
            } else {
                studio.reloadProjectRecord(state).then(loaded => {
                    if (loaded) studio.refreshPreview(state);
                });
            }
            break;
        }
        state.activity?.event(event);
    }

    function handleJobStatus(state, payload) {
        state.pollRequest = null;
        if (payload.job) state.job = payload.job;
        if (state.job && payload.status) state.job.status = payload.status;
        rememberJobOutcome(state, payload);
        if (state.job && !studio.terminalStatuses.has(payload.status)) {
            state.activeJob = {
                job_id: state.job.id,
                project_id: state.project.id,
                status: state.job.status,
                phase: state.job.phase,
                started_at: state.job.started_at
            };
        } else if (state.activeJob?.job_id === state.job?.id) {
            state.activeJob = null;
        }
        const started = studio.jobStartMillis(state.job);
        if (started) state.jobStartedAt = started;
        else if (!state.jobStartedAt) state.jobStartedAt = Date.now();
        studio.updateStatus(state, payload.status || 'working');
        studio.syncJobControls(state);
        if (!studio.terminalStatuses.has(payload.status)) return;
        studio.stopElapsed(state);
        const status = payload.status;
        const job = state.job;
        state.latestJob = Object.assign({}, job || {});

        state.lastPhase = '';

        state.container.querySelector('[data-gm-phases]').innerHTML = phaseMarkup(state, status);
        studio.reloadProjectRecord(state).then(() => {
            if (state.disposed || state.job !== job) return;
            if (status === 'ready') {
                const gameplay = payload.gameplay_status || state.gameplayStatus || job?.gameplay_status;
                if (state.project?.dimension === '3d' && state.project?.variant !== 'voxel' && gameplay === 'unverified') {
                    studio.appendActivity(state, state.context.t('game_maker.gameplay_unverified'));
                }
            }
            studio.renderProjects(state);
            studio.refreshWorkspaceDrift(state);
        });
    }

    const outcomeFields = ['error', 'error_code', 'checks_passed', 'checks_failed', 'repair_passes', 'gameplay_status', 'usage'];

    function rememberJobOutcome(state, payload) {
        if (!payload) return;
        if (!state.job) state.job = {};
        outcomeFields.forEach(key => {
            if (payload[key] === undefined || payload[key] === null) return;
            if (key === 'error_code' && !payload[key]) return;
            state.job[key] = payload[key];
        });
        if (studio.terminalStatuses.has(payload.status || state.job.status)) {
            state.latestJob = Object.assign({}, state.job);
        }
    }

    function closeEvents(state) {
        if (state.eventSource) state.eventSource.close();
        state.eventSource = null;
        state.reconnecting = false;
        state.lastEventID = 0;
    }

    Object.assign(studio, {
        closeEvents, connectEvents, handleEvent, handleJobStatus, phaseMarkup,
    });
})();
