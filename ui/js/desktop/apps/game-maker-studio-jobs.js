(function () {
    'use strict';

    const studio = window.GameMakerStudioParts ||= {};
    function applyStartedJob(state, job) {
        state.jobStartedAt = studio.jobStartMillis(job) || Date.now();
        state.lastPhase = '';
        state.gameplayStatus = '';
        state.previewStale = true;
        state.activeJob = { job_id: job.id, project_id: state.project.id, status: job.status, phase: job.phase, started_at: job.started_at };
        studio.syncJobControls(state);
    }

    // The generation also distinguishes A -> B -> A and overlapping retries.
    function beginJobRequest(state) {
        const current = studio.currentView(state);
        const previous = state.job;
        const request = {};
        state.pendingStart = request;
        state.jobActive = true;
        state.recordRequest = null;
        state.pollRequest = null;
        return {
            valid: () => current() && state.pendingStart === request,
            accept(job) {
                if (!this.valid()) return false;
                state.pendingStart = null;
                if (!job || (job.project_id && job.project_id !== state.project.id)) {
                    studio.syncJobControls(state);
                    return false;
                }
                // A faster stream may already have advanced or finished this job.
                if (state.job !== previous && state.job?.id !== job.id) {
                    studio.syncJobControls(state);
                    return false;
                }
                if (state.job?.id === job.id && studio.terminalStatuses.has(state.job.status)) {
                    studio.syncJobControls(state);
                    return false;
                }
                if (state.job?.id !== job.id) state.job = job;
                return true;
            }
        };
    }

    function postedSelection(state, resume, dimension) {
        if (window.GameMakerStudioAssets?.jobSelection) {
            return window.GameMakerStudioAssets.jobSelection(state, resume, dimension);
        }
        const dim = dimension || state.project?.dimension;
        return {
            asset_pack_ids: state.selectedAssetPackIDs || [],
            model_asset_ids: dim === '3d' ? state.selectedModelAssetIDs || [] : [],
            asset_selections: state.selectedAssetSelections || [],
            presentation: state.selectedPresentation
        };
    }

    async function submitChange(state, resume = false, customPrompt = '', route = null) {
        const form = state.container.querySelector('[data-gm-change-form]');
        const input = form.querySelector('textarea');
        const hasCustomPrompt = !resume && Boolean(String(customPrompt || '').trim());
        const prompt = resume ? '' : (hasCustomPrompt ? String(customPrompt).trim() : input.value.trim());
        const otherBusy = studio.otherProjectBusy(state);
        const editable = Boolean(state.project && !state.jobActive &&
            state.capabilities && state.capabilities.allow_edit && !otherBusy);
        if ((!resume && !prompt) || !state.project || state.jobActive || (!hasCustomPrompt && input.disabled) || (hasCustomPrompt && !editable)) return;
        const selectionError=window.GameMakerStudioAssets?.selectionError(state,state.project.dimension);
        if(selectionError){studio.fail(state,new Error(selectionError));return;}
        if (state.project.dimension !== '3d' && state.selectedModelAssetIDs?.length) {
            studio.fail(state, new Error(state.context.t('game_maker.model_requires_3d')));
            return;
        }
        // Lock the form immediately so a double click / double Enter cannot
        // fire a second request while startJob is still in flight.
        const request = beginJobRequest(state);
        state.container.querySelector('[data-gm-outcome]')?.remove();
        input.disabled = true;
        const dictateBtn = form.querySelector('button[data-vd-dictate]');
        if (dictateBtn) dictateBtn.disabled = true;
        form.querySelector('button[type="submit"]').disabled = true;
        studio.syncDiagnosticsControls(state);
        if (!resume) {
            if (!hasCustomPrompt) {
                input.value = '';
                studio.autoGrow(input);
            }
            state.messages.push({ role: 'user', content: prompt });
            studio.renderConversation(state);
            studio.scrollConversation(state, true);
        }
        try {
            const selection = postedSelection(state, resume);
            const projectID = state.project.id;
            const body = {
                prompt,
                resume,
                asset_pack_ids: selection.asset_pack_ids,
                model_asset_ids: selection.model_asset_ids,
                asset_selections: selection.asset_selections,
                ...(selection.forma_models && { forma_models: selection.forma_models }),
                presentation: selection.presentation,
                provider_id: state.project.provider_id,
                model: state.project.model,
                ...route
            };
            body.preview_diagnostics = studio.currentPreviewDiagnostics(state, body);
            const job = await state.api.startJob(projectID, body);
            if (!request.accept(job)) return false;
            if (route) {
                state.project.provider_id = route.provider_id;
                state.project.model = route.model;
                const index = state.projects?.findIndex(item => item.id === projectID);
                if (index >= 0) state.projects[index] = state.project;
            }
            if (selection.forma_models && state.project?.id === projectID) {
                state.selectedFormaModels = (state.selectedFormaModels || []).filter(item =>
                    !selection.forma_models.some(sent => sent.model_id === item.model_id && sent.version === item.version));
                window.GameMakerStudioAssets?.updateSelection(state);
            }
            if (resume && state.job.prompt) {
                state.messages.push({ role: 'user', content: state.job.prompt, continuation: true });
                studio.renderConversation(state);
                studio.scrollConversation(state);
            }
            applyStartedJob(state, state.job);
            return true;
        } catch (error) {
            if (!request.valid()) return false;
            state.pendingStart = null;
            if (!resume) {
                if (!hasCustomPrompt) {
                    input.value = prompt;
                    studio.autoGrow(input);
                }
                state.messages.pop();
                studio.renderConversation(state);
            }
            state.jobActive = false;
            input.disabled = false;
            if (dictateBtn) dictateBtn.disabled = false;
            form.querySelector('button[type="submit"]').disabled = false;
            studio.syncDiagnosticsControls(state);
            studio.fail(state, error);
        }
    }

    async function fixDiagnostics(state) {
        const otherBusy = studio.otherProjectBusy(state);
        if (!state.project || state.jobActive || !state.capabilities?.allow_edit || otherBusy) return;
        if (!studio.errorDiagnostics(state).length) return;
        const prompt = state.context.t('game_maker.fix_diagnostics_prompt');
        const current = studio.currentView(state);
        if (studio.stepBarShown(state)) await studio.setStudioStep(state, 'agent');
        if (current()) return submitChange(state, false, prompt);
    }

    async function stopJob(state) {
        if (!state.job || state.job.status === 'cancelling' || !studio.activeStatuses.has(state.job.status)) return;
        const current = studio.currentView(state), job = state.job;
        try {
            await state.api.cancelJob(job.id);
            if (!current() || state.job !== job || studio.terminalStatuses.has(job.status)) return;
            state.job.status = 'cancelling';
            studio.syncJobControls(state);
        } catch (error) {
            if (current() && state.job === job) studio.fail(state, error);
        }
    }

    Object.assign(studio, {
        applyStartedJob, beginJobRequest, fixDiagnostics, postedSelection, stopJob,
        submitChange,
    });
})();
