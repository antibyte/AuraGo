(function () {
    'use strict';

    const studio = window.GameMakerStudioParts ||= {};
    const { confirmAction } = window.GameMakerStudioModals;

    function currentView(state) {
        const id = state.project?.id, view = state.viewID;
        return () => !state.disposed && state.viewID === view && state.project?.id === id;
    }

    function releaseView(state) {
        state.viewID = (state.viewID || 0) + 1;
        state.pendingStart = state.recordRequest = state.pollRequest = state.historyRequest = null;
        state.adoptPending = false;
        state.driftRequestID = (state.driftRequestID || 0) + 1;
        state.revisionRefreshIdentity = state.lastRevisionRefreshAttempt = null;
        studio.closeEvents(state);
        studio.stopElapsed(state);
        state.lastPhase = state.gameplayStatus = state.buildID = '';
        state.previewStale = false;
        state.planSummary = state.latestJob = state.drift = null;
        state.job = null;
        state.jobActive = false;
        state.messages = [];
        state.hasOlder = false;
        state.previewRequestID = (state.previewRequestID || 0) + 1;
        state.previewAbort?.abort();
        window.GameMakerStudioPreview?.clearLoading(state);
        window.GameMakerStudioPreview?.cancelVisual(state);
        state.previewVisibility?.disconnect();
        state.frame?.remove();
        state.frame = state.previewGrant = state.previewProjectID = null;
        state.channelID = '';
        state.playStateBusy = false;
        state.activity?.reset();
    }

    function renderProjects(state) {
        const { esc, t } = state.context;
        const list = state.container.querySelector('[data-gm-projects]');
        state.container.querySelector('[data-gm-count]').textContent = String(state.projects.length);
        renderMobileSelect(state);
        if (!state.projects.length) {
            // An empty list has no items, so it stops pretending to be one.
            list.removeAttribute('role');
            list.innerHTML = `<div class="gm-library-empty">${esc(t('game_maker.no_projects'))}</div>`;
            return;
        }
        list.setAttribute('role', 'list');
        const runningID = state.activeJob && state.activeJob.project_id;
        const deleteLabel = t('game_maker.delete');
        list.innerHTML = state.projects.map(project => {
            const updated = relativeTime(state, project.updated_at);
            const running = runningID === project.id;
            const active = Boolean(state.project && state.project.id === project.id);
            return `
            <div role="listitem" class="gm-project-item">
            <button type="button" class="gm-project-card ${active ? 'is-active' : ''} ${running ? 'is-running' : ''}"
                data-project-id="${esc(project.id)}"${active ? ' aria-current="true"' : ''}>
                <span class="gm-project-dimension">${esc(project.variant === 'voxel' ? t('game_maker.voxel') : String(project.dimension).toUpperCase())}</span>
                <span><strong title="${esc(project.name)}">${esc(project.name)}</strong><small>${esc(statusLabel(state, project.status, project))}${updated ? ' · ' + esc(updated) : ''}</small></span>
                <span class="gm-project-revision">v${Number(project.current_revision || 0)}</span>
                ${running ? `<span class="gm-project-running" title="${esc(t('game_maker.status_working'))}"></span>` : ''}
            </button>
            <button type="button" class="gm-project-delete" data-gm-action="delete-project" data-gm-project="${esc(project.id)}"
                aria-label="${esc(deleteLabel)}"><svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none"
                stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16"/><path d="M9 7V5h6v2"/><path d="M6 7l1 13h10l1-13"/></svg></button>
            </div>`;
        }).join('');
        syncDeleteControls(state);
    }

    // Deleting a game is an explicit admin grant, not a side effect of the
    // studio being writable. Every delete control therefore states the real
    // reason when the grant is missing instead of blaming read-only mode.
    function syncDeleteControls(state) {
        const capabilities = state.capabilities || {};
        const allowed = Boolean(capabilities.allow_delete);
        const reasonKey = capabilities.readonly ? 'game_maker.readonly_notice' : 'game_maker.delete_notice';
        const reason = allowed ? '' : state.context.t(reasonKey);
        state.container.querySelectorAll('[data-gm-action="delete"], [data-gm-action="delete-project"]').forEach(button => {
            button.disabled = !allowed;
            if (reason) button.title = reason;
            else button.removeAttribute('title');
        });
    }

    function statusLabel(state, status, project) {
        const raw = status === 'waiting_preview' ? 'validating' : String(status || 'draft');
        const key = studio.editOutcomeKey(raw, project) || 'game_maker.status_' + raw.replaceAll('-', '_');
        const label = state.context.t(key);
        return label && label !== key ? label : raw;
    }

    function renderMobileSelect(state) {
        const { esc } = state.context;
        const select = state.container.querySelector('[data-gm-mobile-projects]');
        if (!select) return;
        select.hidden = !state.projects.length;
        select.innerHTML = state.projects.map(project =>
            `<option value="${esc(project.id)}" ${state.project && state.project.id === project.id ? 'selected' : ''}>${esc(project.name)}</option>`
        ).join('');
    }

    function relativeTime(state, iso) {
        const stamp = Date.parse(iso || '');
        if (!stamp) return '';
        const minutes = Math.floor(Math.max(0, Date.now() - stamp) / 60000);
        const t = state.context.t;
        if (minutes < 1) return t('game_maker.just_now');
        if (minutes < 60) return t('game_maker.minutes_ago', { n: minutes });
        const hours = Math.floor(minutes / 60);
        if (hours < 24) return t('game_maker.hours_ago', { n: hours });
        return t('game_maker.days_ago', { n: Math.floor(hours / 24) });
    }

    async function openProject(state, projectID) {
        if (!projectID || state.disposed) return;
        const requestID = state.projectRequestID = (state.projectRequestID || 0) + 1;
        try {
            if (state.frame && await window.GameMakerStudioPreview?.flush(state) === false) return;
            if (state.disposed || state.projectRequestID !== requestID) return;
            const body = await state.api.getProject(projectID);
            if (state.disposed || state.projectRequestID !== requestID || body.project?.id !== projectID) return;
            releaseView(state);
            const shell = state.container.querySelector('[data-gm-preview]');
            if (!shell.querySelector('.gm-preview-empty') && state.previewEmpty) shell.prepend(state.previewEmpty.cloneNode(true));
            if (state.knowledgeClose && state.project?.id !== body.project.id) state.knowledgeClose();
            if (state.project?.id !== body.project.id) {
                const images = state.container.querySelector('[data-gm-visual]');
                images?.querySelectorAll('img').forEach(image => image.remove());
                if (images) images.hidden = true;
            }
            state.project = body.project;
            state.messages = body.messages || [];
            state.hasOlder = Boolean(body.has_older);
            state.lastEventID = body.event_cursor || 0;
            if (body.plan_summary) state.planSummary = body.plan_summary;
            if (body.latest_job) state.latestJob = body.latest_job;
            // A new-game dialog owns the live selection until it closes.
            if (!state.selectionHold && window.GameMakerStudioAssets?.applyProjectSelection) {
                window.GameMakerStudioAssets.applyProjectSelection(state);
            }
            state.job = null;
            studio.clearDiagnostics(state);
            state.container.querySelector('[data-gm-phases]').innerHTML = studio.phaseMarkup(state, '');
            // The project response is newer than the capability snapshot.
            if (state.latestJob && studio.activeStatuses.has(state.latestJob.status)) {
                state.activeJob = { ...state.latestJob, job_id: state.latestJob.id, project_id: projectID };
            } else if (studio.terminalStatuses.has(state.latestJob?.status) && state.activeJob?.job_id === state.latestJob.id) {
                state.activeJob = null;
            }
            if (state.activeJob && state.activeJob.project_id === state.project.id) {
                state.job = {
                    ...state.latestJob,
                    id: state.activeJob.job_id,
                    status: state.activeJob.status,
                    phase: state.activeJob.phase,
                    started_at: state.activeJob.started_at
                };
                state.jobStartedAt = studio.jobStartMillis(state.job) || Date.now();
                state.container.querySelector('[data-gm-phases]').innerHTML = studio.phaseMarkup(state, state.activeJob.phase);
            } else if (state.latestJob && studio.terminalStatuses.has(state.latestJob.status)) {
                state.job = state.latestJob;
            }
            renderProjects(state);
            renderProject(state, true);
            studio.connectEvents(state);
            refreshWorkspaceDrift(state);
            if (state.project.current_revision || state.job?.status === 'waiting_preview') studio.refreshPreview(state);
        } catch (error) {
            if (!state.disposed && state.projectRequestID === requestID) studio.fail(state, error);
        }
    }

    function renderProject(state, forceScroll) {
        renderProjectMeta(state);
        studio.renderConversation(state);
        studio.scrollConversation(state, forceScroll);
    }

    function renderProjectMeta(state) {
        const project = state.project;
        state.container.querySelector('[data-gm-title]').textContent = project.name;
        state.container.querySelector('[data-gm-engine]').textContent = project.variant === 'voxel'
            ? `${state.context.t('game_maker.voxel')} ${state.capabilities.voxel_version || 1} · Three.js ${state.capabilities.three_version}` : project.dimension === '3d'
            ? `Three.js ${state.capabilities.three_version}` : `Phaser ${state.capabilities.phaser_version}`;
        const revisionReady = Boolean(project.current_revision);
        const previewTitle = state.container.querySelector('[data-gm-preview-title]');
        if (previewTitle) {
            previewTitle.textContent = revisionReady
                ? state.context.t('game_maker.preview_version', { n: Number(project.current_revision) })
                : state.context.t('game_maker.preview_no_version');
        }
        studio.setButton(state, 'revisions', true);
        studio.setButton(state, 'knowledge', Boolean(window.AuraGoLearnings));
        studio.setButton(state, 'rename', Boolean(state.capabilities.allow_edit), 'game_maker.readonly_notice');
        studio.setButton(state, 'export', revisionReady, 'game_maker.no_revision_yet');
        studio.setButton(state, 'reload', revisionReady, 'game_maker.no_revision_yet');
        studio.setButton(state, 'fullscreen', revisionReady, 'game_maker.no_revision_yet');
        studio.setButton(state, 'open_tab', revisionReady, 'game_maker.no_revision_yet');
        studio.setButton(state, 'code', Boolean(state.capabilities.code_studio && revisionReady),
            revisionReady ? '' : 'game_maker.no_revision_yet');
        studio.syncJobControls(state);
        studio.updateStatus(state, state.job?.status || project.status || 'draft');
    }

    async function reloadProjectRecord(state) {
        if (!state.project) return false;
        const projectID = state.project.id;
        const request = state.recordRequest = {};
        const current = currentView(state);
        try {
            const body = await state.api.getProject(projectID);
            if (!current() || request !== state.recordRequest || body.project?.id !== projectID) return false;
            state.project = body.project;
            if (body.messages) {
                const first = body.messages[0]?.id;
                const older = first ? state.messages.filter(item => item.id < first) : [];
                state.messages = older.concat(body.messages);
                if (!older.length) state.hasOlder = Boolean(body.has_older);
            }
            if (body.latest_job) state.latestJob = body.latest_job;
            if (body.plan_summary) state.planSummary = body.plan_summary;
            const index = state.projects.findIndex(item => item.id === state.project.id);
            if (index >= 0) state.projects[index] = state.project;
            renderProjects(state);
            if (state.jobActive && !studio.terminalStatuses.has(state.job?.status)) renderProjectMeta(state);
            else renderProject(state);
            return true;
        } catch (error) {
            if (current() && request === state.recordRequest) studio.fail(state, error);
            return false;
        }
    }

    async function renameProject(state) {
        if (!state.project || !state.capabilities.allow_edit || typeof state.context.promptDialog !== 'function') return;
        const current = currentView(state);
        const name = await state.context.promptDialog(state.context.t('game_maker.rename_title'), state.project.name);
        if (!current() || !name || !String(name).trim()) return;
        try {
            await state.api.renameProject(state.project.id, String(name).trim());
            if (!current()) return;
            await reloadProjectRecord(state);
        } catch (error) {
            if (current()) studio.fail(state, error);
        }
    }

    async function deleteProject(state, projectID) {
        // The library deletes a chosen game; the toolbar deletes the open one.
        const current = currentView(state);
        const target = projectID ? state.projects.find(item => item.id === projectID) : state.project;
        if (!target || !state.capabilities || !state.capabilities.allow_delete) return;
        const confirmed = await confirmAction(state, state.context.t('game_maker.delete_title'),
            state.context.t('game_maker.delete_confirm', { name: target.name }));
        if (!confirmed || !current() || !state.capabilities?.allow_delete) return;
        try {
            const removedID = target.id;
            await state.api.deleteProject(removedID);
            if (state.disposed) return;
            if (window.GameMakerStudioAssets?.forgetAssetSelection) window.GameMakerStudioAssets.forgetAssetSelection(removedID);
            state.projects = state.projects.filter(item => item.id !== removedID);
            if (state.project && state.project.id === removedID) {
                if (state.knowledgeClose) state.knowledgeClose();
                studio.setButton(state, 'knowledge', false);
                state.projectRequestID = (state.projectRequestID || 0) + 1;
                releaseView(state);
                state.project = null;
                state.activity?.dispose();
                state.container.innerHTML = studio.shell(state);
                state.activity = window.GameMakerStudioActivity?.create(state);
                studio.bindShell(state);
                studio.clearDiagnostics(state);
                studio.applyCapabilities(state);
                renderProjects(state);
                studio.syncJobControls(state);
                studio.updateStatus(state, state.capabilities.enabled ? 'ready' : 'disabled');
            } else {
                renderProjects(state);
            }
            studio.showNotice(state, state.context.t('game_maker.deleted_notice', { name: target.name }), 'success');
        } catch (error) {
            if (current()) studio.fail(state, error);
        }
    }

    function driftCount(drift) {
        if (!drift || !Array.isArray(drift.changed) || !Array.isArray(drift.added) || !Array.isArray(drift.removed)) return 0;
        const count = Number(drift.changed_count) + Number(drift.added_count) + Number(drift.removed_count);
        return Number.isFinite(count) && count > 0 ? count : 0;
    }

    function renderDrift(state) {
        const badge = state.container.querySelector('[data-gm-drift]');
        const hint = state.container.querySelector('[data-gm-drift-hint]');
        const count = driftCount(state.drift);
        if (badge) {
            badge.hidden = count <= 0;
            const text = badge.querySelector('[data-gm-drift-text]');
            if (text) text.textContent = count > 0 ? state.context.t('game_maker.workspace_drift', { count }) : '';
            const adopt = badge.querySelector('[data-gm-action="adopt"]');
            if (adopt) {
                const allowed = count > 0 && !state.jobActive && !studio.otherProjectBusy(state) && Boolean(state.capabilities?.allow_edit);
                adopt.hidden = !allowed;
            }
        }
        if (hint) {
            hint.hidden = count <= 0;
            hint.textContent = count > 0 ? state.context.t('game_maker.drift_inherits', { count }) : '';
        }
    }

    async function refreshWorkspaceDrift(state) {
        const projectID = state.project?.id;
        if (!projectID || !state.api.workspaceDrift) return;
        const requestID = state.driftRequestID = (state.driftRequestID || 0) + 1;
        let drift = null;
        try {
            drift = await state.api.workspaceDrift(projectID);
        } catch (_) {
            drift = null;
        }
        if (state.disposed || state.project?.id !== projectID || state.driftRequestID !== requestID) return;
        state.drift = drift;
        renderDrift(state);
    }

    async function adoptWorkspace(state) {
        if (state.adoptPending || state.jobActive || !state.project || !state.capabilities?.allow_edit) return;
        if (driftCount(state.drift) <= 0 || studio.otherProjectBusy(state)) return;
        const current = currentView(state);
        let request;
        state.adoptPending = true;
        try {
            const confirmed = await confirmAction(state, state.context.t('game_maker.adopt_title'), state.context.t('game_maker.adopt_confirm'));
            if (!confirmed || !current() || state.jobActive || !state.capabilities?.allow_edit) return;
            if (state.project?.variant === 'voxel' && state.preparePreviewReplacement && !await state.preparePreviewReplacement()) return;
            if (!current() || state.jobActive || driftCount(state.drift) <= 0) return;
            request = studio.beginJobRequest(state);
            state.container.querySelector('[data-gm-outcome]')?.remove();
            studio.syncJobControls(state);
            const job = await state.api.startJob(state.project.id, { adopt_workspace: true });
            if (request.accept(job)) studio.applyStartedJob(state, state.job);
        } catch (error) {
            if (!current() || (request && !request.valid())) return;
            state.pendingStart = null;
            state.jobActive = false;
            studio.syncJobControls(state);
            if (current()) studio.fail(state, error);
        } finally {
            if (current()) state.adoptPending = false;
        }
    }

    Object.assign(studio, {
        adoptWorkspace, currentView, deleteProject, openProject, refreshWorkspaceDrift,
        releaseView, reloadProjectRecord, renameProject, renderDrift, renderMobileSelect,
        renderProjectMeta, renderProjects,
    });
})();
