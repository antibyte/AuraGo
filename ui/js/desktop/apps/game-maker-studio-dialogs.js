(function () {
    'use strict';

    const studio = window.GameMakerStudioParts ||= {};
    const { showModal, closeModal, setModalBusy, modalError, confirmAction, mediaToggle } = window.GameMakerStudioModals;

    // Passive model-limit line for the start and retry dialogs. Only a known
    // route inside the local catalog produces text; unknown models stay silent
    // and are never blocked (the server keeps the same rule).
    function modelLimitText(state, limits) {
        if (!limits || !Number(limits.context_window)) return '';
        return state.context.t('game_maker.model_limits_line', {
            context: Number(limits.context_window),
            output: Number(limits.max_output_tokens) || 0
        });
    }

    function applyModelLimits(state, layer, limits) {
        const line = layer.querySelector('[data-gm-model-limits]');
        if (line) { line.textContent = modelLimitText(state, limits); line.hidden = !line.textContent; }
    }

    // Provider limits are informational; model selection has no Studio floor.
    function bindModelLimits(state, layer, form, limitsState) {
        const provider = form.querySelector('[name="provider_id"]');
        const model = form.querySelector('[name="model"]');
        if (!provider || !model) return;
        let timer = null;
        let requestID = 0;
        const refresh = async () => {
            const current = ++requestID;
            const providerID = String(provider.value || '');
            const modelID = String(model.value || '').trim();
            if (!providerID && !modelID) {
                limitsState.limits = null;
                applyModelLimits(state, layer, null);
                return;
            }
            try {
                const limits = await state.api.modelLimits(providerID, modelID);
                if (current !== requestID || state.disposed) return;
                limitsState.limits = limits || null;
            } catch (error) {
                if (current !== requestID || state.disposed) return;
                limitsState.limits = null;
            }
            applyModelLimits(state, layer, limitsState.limits);
        };
        const schedule = () => {
            if (timer) clearTimeout(timer);
            timer = setTimeout(() => { timer = null; refresh(); }, 350);
        };
        provider.addEventListener('change', schedule);
        model.addEventListener('input', schedule);
        state.modalCleanup = () => {
            if (timer) clearTimeout(timer);
            timer = null;
            requestID += 1;
        };
        refresh();
    }

    function availableProviders(cap) {
        return (cap.providers || []).filter(item => item?.id && item.usage !== 'decisions');
    }

    function showRetryModelModal(state) {
        if (!state.project || state.jobActive) return;
        const current = studio.currentView(state);
        const cap = state.capabilities || {};
        const { esc, t } = state.context;
        const eligibleProviders = availableProviders(cap);
        const currentProvider = String(state.project.provider_id || cap.default_provider_id || '');
        const currentModel = String(state.project.model || cap.default_model || '');
        const missing = currentProvider && !eligibleProviders.some(item => item.id === currentProvider);
        const providers = (missing ? `<option value="" disabled selected>${esc(currentProvider)}</option>` : '') + eligibleProviders.map(provider =>
            `<option value="${esc(provider.id)}" data-model="${esc(provider.model || '')}"
                ${provider.id === currentProvider ? 'selected' : ''}>${esc(provider.name || provider.id)}</option>`
        ).join('');
        const limitsState = { limits: null };
        showModal(state, `
            <form class="gm-modal gm-retry-model-modal" data-gm-retry-model-form>
                <header><div><h2>${esc(t('game_maker.retry_model_title'))}</h2></div>
                    <button type="button" data-modal-close aria-label="${esc(t('game_maker.close'))}">×</button></header>
                <p class="gm-field-help">${esc(t('game_maker.retry_model_note'))}</p>
                <div class="gm-form-grid" data-gm-model-state>
                    <label>${esc(t('game_maker.provider'))}<select name="provider_id" required>${providers}</select></label>
                    <label>${esc(t('game_maker.model'))}<input name="model" value="${esc(currentModel)}" required></label>
                </div>
                <p class="gm-field-help" data-gm-model-limits hidden></p>

                <footer><button type="button" data-modal-close>${esc(t('game_maker.cancel'))}</button>
                    <button type="submit" class="gm-primary">${esc(t('game_maker.retry_model_start'))}</button></footer>
            </form>`, layer => {
            const form = layer.querySelector('[data-gm-retry-model-form]');
            form.querySelector('select[name="provider_id"]').addEventListener('change', event => {
                const model = event.target.selectedOptions[0]?.dataset.model;
                if (model) form.elements.model.value = model;
            });
            bindModelLimits(state, layer, form, limitsState);
            let submitting = false;
            form.addEventListener('submit', async event => {
                event.preventDefault();
                if (submitting) return;
                submitting = true;
                if (!current()) {
                    submitting = false;
                    return;
                }
                closeModal(state);
                const started = await studio.submitChange(state, true, '', {
                    provider_id: String(form.elements.provider_id.value || ''),
                    model: String(form.elements.model.value || '').trim()
                });
                if (!started) submitting = false;
            });
            form.elements.model?.focus();
        });
    }

    function showCreateModal(state) {
        const current = studio.currentView(state);
        const cap = state.capabilities;
        if (studio.capabilityState(cap).status !== 'ready') return;
        if (!state.selectionHold) window.GameMakerStudioAssets?.holdSelection(state);
        const { esc, t } = state.context;
        const prefer3D=state.selectedFormaModels?.length || state.selectedModelAssetIDs?.length || state.selectedAssetSelections?.some(a=>state.selectedAssetDimensions[a.pack_id]==='3d');
        const formaAvailable = cap.forma_models && window.GameMakerStudioForma;
        const eligibleProviders = availableProviders(cap);
        const selectedProvider = String(cap.default_provider_id || '');
        const missingProvider = selectedProvider && !eligibleProviders.some(provider => String(provider.id) === selectedProvider)
            ? `<option value="${esc(selectedProvider)}" disabled selected>${esc(selectedProvider)} — ${esc(t('game_maker.provider_unavailable'))}</option>` : '';
        const providers = missingProvider + eligibleProviders.map(provider =>
            `<option value="${esc(provider.id)}" data-model="${esc(provider.model || '')}"
                ${provider.id === cap.default_provider_id ? 'selected' : ''}>${esc(provider.name || provider.id)}</option>`
        ).join('');
        const examples = [['2d', [1, 2, 4, 5, 6, 7, 8]], ['3d', [3, 9, 10, 11, 12, 13]], ['voxel', [14, 15]]];
        const startDimension = prefer3D ? '3d' : '2d';
        const chips = examples.map(([dimension, ideas]) => `
            <div class="gm-idea-chips" data-idea-group="${dimension}" ${dimension === startDimension ? '' : 'hidden'} role="group" aria-label="${esc(dimension === 'voxel' ? t('game_maker.voxel') : dimension.toUpperCase())}">
                ${ideas.map(n =>
                    `<button type="button" data-idea="${n}" data-dimension="${dimension}">${esc(t('game_maker.example_idea_' + n))}</button>`
                ).join('')}
            </div>`).join('');
        showModal(state, `
            <form class="gm-modal gm-create-modal" data-gm-create>
                <header><div><span>${esc(t('game_maker.create_kicker'))}</span><h2>${esc(t('game_maker.create_title'))}</h2></div>
                    <button type="button" data-modal-close aria-label="${esc(t('game_maker.close'))}">×</button></header>
                <label>${esc(t('game_maker.project_name'))}<input name="name" maxlength="120" required autofocus></label>
                <fieldset><legend>${esc(t('game_maker.dimension'))}</legend>
                    <label class="gm-dimension-card"><input type="radio" name="dimension" value="2d" ${prefer3D ? '' : 'checked'}><strong>2D</strong><span>${esc(t('game_maker.dimension_2d_hint'))}</span></label>
                    <label class="gm-dimension-card"><input type="radio" name="dimension" value="3d" ${prefer3D ? 'checked' : ''}><strong>3D</strong><span>${esc(t('game_maker.dimension_3d_hint'))}</span></label>
                    <label class="gm-dimension-card"><input type="radio" name="dimension" value="voxel"><strong>${esc(t('game_maker.voxel'))}</strong><span>${esc(t('game_maker.voxel_description'))}</span></label>
                </fieldset>
                <label>${esc(t('game_maker.description'))}<textarea name="description" rows="5" maxlength="12000" required
                    placeholder="${esc(t('game_maker.description_placeholder'))}"></textarea></label>
                <small class="gm-field-help">${esc(t('game_maker.description_help'))}</small>
                ${window.AuraDictation ? `<div class="gm-dictate-row">${window.AuraDictation.buttonMarkup({ target: 'textarea[name="description"]', scope: '[data-gm-create]' })}</div>` : ''}
                <div class="gm-idea-examples" role="group" aria-label="${esc(t('game_maker.example_ideas_label'))}">
                    <span class="gm-field-help">${esc(t('game_maker.example_ideas_label'))}</span>${chips}
                </div>
                <div class="gm-form-grid" data-gm-model-state>
                    <label>${esc(t('game_maker.provider'))}<select name="provider_id">${providers}</select></label>
                    <label>${esc(t('game_maker.model'))}<input name="model" value="${esc(cap.default_model || '')}" required></label>
                </div>
                <p class="gm-field-help" data-gm-model-limits hidden></p>

                <div class="gm-media-options">
                    ${mediaToggle(state, 'use_image_generation', 'image_generation', 'image_assets')}
                    ${mediaToggle(state, 'use_music_generation', 'music_generation', 'music_assets')}
                </div>
                ${formaAvailable ? `<details data-gm-create-forma ${startDimension === '3d' ? '' : 'hidden'}>
                    <summary>${esc(t('forma.title'))}</summary><div class="gm-forma-picker" data-gm-forma-picker></div>
                </details>` : ''}
                ${window.GameMakerStudioAssets ? window.GameMakerStudioAssets.selectionMarkup(state) : ''}
                <footer><button type="button" data-modal-close>${esc(t('game_maker.cancel'))}</button>
                    <button type="submit" class="gm-primary">${esc(t('game_maker.start_creating'))}</button></footer>
            </form>`, layer => {
            const form = layer.querySelector('[data-gm-create]');
            const limitsState = { limits: null };
            form.querySelector('select[name="provider_id"]').addEventListener('change', event => {
                const model = event.target.selectedOptions[0]?.dataset.model;
                if (model) form.elements.model.value = model;
            });
            bindModelLimits(state, layer, form, limitsState);
            const formaPicker = form.querySelector('[data-gm-create-forma]');
            let disposeForma;
            if (formaPicker) {
                formaPicker.ontoggle = () => {
                    if (formaPicker.open && !disposeForma) disposeForma = window.GameMakerStudioForma.mount(state,
                        formaPicker.querySelector('[data-gm-forma-picker]'), () => window.GameMakerStudioAssets.updateSelection(state));
                };
                const cleanupModelLimits = state.modalCleanup;
                state.modalCleanup = () => { cleanupModelLimits?.(); disposeForma?.(); };
            }
            // Only the idea group of the chosen type is shown.
            const showIdeaGroup = dimension => {
                layer.querySelectorAll('[data-idea-group]').forEach(group => { group.hidden = group.dataset.ideaGroup !== dimension; });
                if (formaPicker) {
                    const show = dimension === '3d' || dimension === 'voxel';
                    formaPicker.hidden = !show;
                    if (!show && state.selectedFormaModels?.length) {
                        state.selectedFormaModels = [];
                        disposeForma?.();
                        disposeForma = null;
                        formaPicker.open = false;
                        window.GameMakerStudioAssets.updateSelection(state);
                    }
                }
            };
            layer.querySelectorAll('input[name="dimension"]').forEach(radio =>
                radio.addEventListener('change', () => { if (radio.checked) showIdeaGroup(radio.value); }));
            layer.querySelectorAll('[data-idea]').forEach(chip => chip.addEventListener('click', async () => {
                const idea = t('game_maker.example_idea_' + chip.dataset.idea);
                const target = form.elements.description;
                if (target.value.trim()) {
                    const overwrite = await confirmAction(state, t('game_maker.idea_overwrite_title'),
                        t('game_maker.idea_overwrite_confirm'));
                    if (!overwrite) return;
                }
                target.value = idea;
                form.querySelector(`input[name="dimension"][value="${chip.dataset.dimension}"]`).checked = true;
                showIdeaGroup(chip.dataset.dimension);
                target.focus();
            }));
            let creating = false;
            form.addEventListener('submit', async event => {
                event.preventDefault();
                if (creating) return;
                creating = true;
                const data = new FormData(form);
                const variant = data.get('dimension') === 'voxel' ? 'voxel' : '';
                const dimension = variant ? '3d' : String(data.get('dimension') || '2d');
                const selectionError=window.GameMakerStudioAssets?.selectionError(state,dimension);
                if(selectionError){creating=false;modalError(layer,selectionError);return;}
                if (dimension !== '3d' && state.selectedModelAssetIDs?.length) {
                    creating = false;
                    modalError(layer, t('game_maker.model_requires_3d'));
                    return;
                }
                const request = {
                    name: String(data.get('name') || '').trim(),
                    dimension, variant,
                    description: String(data.get('description') || '').trim(),
                    provider_id: String(data.get('provider_id') || ''),
                    model: String(data.get('model') || ''),
                    use_image_generation: data.get('use_image_generation') === 'on',
                    use_music_generation: data.get('use_music_generation') === 'on'
                };
                setModalBusy(layer, true);
                let createdProject = null;
                try {
                    createdProject = await state.api.createProject(request);
                    if (!current()) return;
                    if (window.GameMakerStudioAssets?.rememberAssetSelection) {
                        state.selectionHold = false;
                        state.selectionStash = null;
                        state.selectionHoldProject = '';
                        window.GameMakerStudioAssets.rememberAssetSelection(state, createdProject.id);
                    }
                    const selection = studio.postedSelection(state, false, request.dimension);
                    const job = await state.api.startJob(createdProject.id, {
                        prompt: request.description,
                        asset_pack_ids: selection.asset_pack_ids,
                        model_asset_ids: selection.model_asset_ids,
                        asset_selections: selection.asset_selections,
                        ...(selection.forma_models && { forma_models: selection.forma_models }),
                        presentation: selection.presentation,
                        provider_id: request.provider_id,
                        model: request.model,
                        image_generation: request.use_image_generation,
                        music_generation: request.use_music_generation
                    });
                    if (!current()) return;
                    state.selectedFormaModels = [];
                    state.formaSelectionStash = null;
                    closeModal(state);
                    state.projects.unshift(createdProject);
                    state.jobStartedAt = studio.jobStartMillis(job) || Date.now();
                    state.activeJob = { job_id: job.id, project_id: createdProject.id, status: job.status, phase: job.phase, started_at: job.started_at };
                    await studio.openProject(state, createdProject.id);
                    if (state.disposed || state.project?.id !== createdProject.id) return;
                    if (!state.job) state.job = job;
                    studio.syncJobControls(state);
                } catch (error) {
                    creating = false;
                    if (!current()) return;
                    if (createdProject) {
                        state.formaSelectionProject = createdProject.id;
                        state.formaSelectionStash = null;
                        closeModal(state);
                        state.projects.unshift(createdProject);
                        await studio.openProject(state, createdProject.id);
                        if (state.project?.id === createdProject.id) studio.fail(state, error);
                    } else {
                        setModalBusy(layer, false);
                        modalError(layer, error.message || String(error));
                    }
                }
            });
        });
    }

    Object.assign(studio, {
        showCreateModal, showRetryModelModal,
    });
})();
